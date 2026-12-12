/** The document session: draft, library, autosave, replacement, saving and incoming links. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { tr } from '../i18n/messages';
import type { ReplaceDocumentKind, ShareOutcome } from '../ui/Modals';
import { describeIssues, downloadJson, DocumentImportError, readDocumentFile } from './persist';
import { createDocumentArchive } from './exportArchive';
import {
  assessEmbeddedLink,
  consumeShareHash,
  LONG_LINK_LIMIT,
  initialIncomingShareState,
  isMeaningfulDocument,
  readShare,
  shareRecord,
  shareUrlById,
  shareUrlEmbedded,
  stateFromShareApplyFailure,
  stateFromShareFetch,
  type IncomingShareState,
  type ShareKind,
} from './share';
import type { Action, AppState } from './store';
import {
  emptyDraftHistoryRecord,
  reducer,
  restoreDraftHistory,
  restoredPristineRevision,
  toDocumentState,
  toDraftHistoryRecord,
} from './store';
import { useCloud } from './useCloud';
import { reportTelemetry } from './telemetry';
import { consumeCleanStart, sessionStore } from './crashRecovery';
import { publishShownWork } from './lastGoodWork';
import { DraftSession, awaitScopeDeparture, departureBackup } from './sessionHandoff';
import { CloudConflictError } from './cloud';
import { isPublicationId, type CatalogBackend, type CatalogDetail } from './catalog';
import { recordAcceptedPublication } from './catalogViews';
import { jsonIdentity } from './jsonIdentity';
import { workKey, type LocalStage } from './saveState';
import { documentDisplayTitle } from './displayTitle';
import {
  copyDocument,
  envelopeDocument,
  type ReadDocumentEnvelope as DocumentEnvelope,
  type DocumentEnvelope as NormalizedDocumentEnvelope,
  type DocumentState,
} from './document';
import {
  copyEnvelopeToAccount,
  RevisionConflictError,
  SceneTitleConflictError,
  type PersistenceScope,
  type DocumentDurability,
  type SceneRepository,
  type SceneOverwriteToken,
  type ArchiveImport,
} from './repository';
import { createSceneRepository } from './indexedDbRepository';
import { MemorySceneRepository } from './memoryRepository';
import { cleanSceneTitle } from './repositoryPolicy';
import { type AuthState } from '../auth/useAuth';

export type SaveRequest = {
  document: DocumentState;
  sourceDocumentId: string;
  /**
   * The revision on screen at the moment the save took its version. A copy has its own
   * numbering from one, so the saved document itself cannot be asked about this.
   */
  sourceRevision: number;
  sourceTitle: string;
  expectedRevision: number | null;
  expectedScene?: DocumentEnvelope;
  mode: 'save' | 'copy' | 'rename';
  copy: boolean;
  initialTitle: string;
  returnToScenes: boolean;
};

export type PendingDocument = {
  document: DocumentState;
  named: DocumentEnvelope | null;
  /** What caused the replacement: the dialog names the action to the teacher with this same word. */
  kind: ReplaceDocumentKind;
  incomingTitle?: string;
  currentTitle?: string;
  publication?: CatalogDetail;
  onCommitted?: () => void;
};

export type PersistenceModal =
  | { kind: 'scenes' }
  | { kind: 'save'; request: SaveRequest }
  | { kind: 'import-archive'; archive: ArchiveImport; details: string }
  | { kind: 'import-file'; document: DocumentState; existing: DocumentEnvelope; confirmReplace: boolean }
  | { kind: 'delete'; scene: DocumentEnvelope; unreadable?: boolean }
  | { kind: 'export' }
  | { kind: 'share' }
  | { kind: 'publish'; document: DocumentState }
  | { kind: 'account' }
  | null;

async function listAllScenes(repository: SceneRepository | null): Promise<DocumentEnvelope[]> {
  return repository ? repository.listAllScenes() : [];
}

/** A finished lesson handed to the ordinary session, and whether it displaces work there. */
export interface AdoptedDocument {
  document: DocumentState;
  replacing: boolean;
}

/** Why the workspace around the document is being reset: the document on screen was just replaced. */
export type DocumentApplication = 'hydration' | 'adoption' | 'replacement';

export interface DocumentSessionInput {
  scope: PersistenceScope;
  auth: AuthState;
  /** The practice workspace keeps its work in memory and never reads or writes the draft. */
  practice: boolean;
  state: AppState;
  dispatch: (action: Action) => void;
  catalog: CatalogBackend | null;
  /** Which dialog of the persistence family is open; the workspace owns it because the lesson reads it too. */
  persistenceModal: PersistenceModal;
  setPersistenceModal: Dispatch<SetStateAction<PersistenceModal>>;
  adopted?: AdoptedDocument | null;
  onUnavailable?: (unavailable: boolean) => void;
  /** The workspace state that belongs to a document (notes, selection, menus) is dropped here. */
  onDocumentApplied: (application: DocumentApplication, document: DocumentState, previousDocumentId: string) => void;
}

export type DocumentSession = ReturnType<typeof useDocumentSession>;

/**
 * Everything that keeps the document on screen and the storage in step: opening the draft, the
 * library lists, autosave, replacing and saving work, incoming scene and publication links, and
 * the cloud exchange. The workspace sees only the values and commands it returns.
 */
export function useDocumentSession({
  scope,
  auth,
  practice,
  state,
  dispatch,
  catalog,
  persistenceModal,
  setPersistenceModal,
  adopted,
  onUnavailable,
  onDocumentApplied,
}: DocumentSessionInput) {
  const liveWorkspace = useRef({ documentId: state.documentId, revision: state.revision, persistenceModal });
  liveWorkspace.current = { documentId: state.documentId, revision: state.revision, persistenceModal };
  const applied = useRef(onDocumentApplied);
  applied.current = onDocumentApplied;
  const [welcomeEligible, setWelcomeEligible] = useState(false);

  const repository = useMemo(() => (practice ? new MemorySceneRepository() : createSceneRepository(scope)), [scope, Boolean(practice)]);
  const draftSession = useMemo(() => new DraftSession(scope, repository), [scope, repository]);
  useLayoutEffect(() => (practice ? undefined : draftSession.attach()), [draftSession, Boolean(practice)]);
  const [publicationPreview, setPublicationPreview] = useState<{
    id: string;
    detail?: CatalogDetail;
    error?: string;
    loading: boolean;
  } | null>(null);
  const publicationRequest = useRef(0);
  const publicationApplying = useRef(false);
  const documentReplacing = useRef(false);
  const [replacementBusy, setReplacementBusy] = useState(false);
  const deferredHashChange = useRef(false);
  const [publicationSource, setPublicationSource] = useState<{ documentId: string; detail: CatalogDetail } | null>(null);
  useEffect(
    () => () => {
      publicationRequest.current++;
    },
    [],
  );
  const deviceRepository = useMemo(() => (scope === 'device' ? null : createSceneRepository('device')), [scope]);
  const [hydrated, setHydrated] = useState(false);
  /**
   * A clean board asked for on the crash screen, taken from the tab once, at mount.
   *
   * The draft it replaces is moved aside by hydration below; the ref marks the request as
   * spent only when a hydration pass actually acts on it, so a pass abandoned mid-read
   * leaves it to the pass that replaces it. The practice workspace never takes it.
   */
  const [cleanStartRequested] = useState(() => !practice && consumeCleanStart(sessionStore()));
  const cleanStartPending = useRef(cleanStartRequested);
  // The clean board the previous work made room for; the notice lasts while it is on screen.
  const [cleanStartBoard, setCleanStartBoard] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<LocalStage>('saving');
  const [quotaWarning, setQuotaWarning] = useState(false);
  useEffect(() => {
    onUnavailable?.(saveStatus === 'unavailable');
  }, [onUnavailable, saveStatus]);
  useLayoutEffect(() => {
    if (!adopted) return;
    // Displacing the teacher's own work is their decision, asked and answered by the ordinary
    // replacement route, which also preserves what leaves the board.
    if (adopted.replacing) {
      requestDocument(adopted.document);
      return;
    }
    applied.current('adoption', adopted.document, state.documentId);
    dispatch({ type: 'apply-document', document: adopted.document });
    dispatch({
      type: 'set-message',
      message: tr('Задача из знакомства теперь ваша работа. Нажмите «Сохранить», чтобы вернуться к ней на следующем уроке.'),
    });
    setNamed(null);
    // An adopted document carries its own revision, and a freshly opened exercise starts
    // from the first one — the same number this workspace is already showing. The draft is
    // rewritten because the document changed, not because its revision grew.
    setDraftToken((token) => token + 1);
  }, [adopted]);
  /**
   * A counter of reasons to rewrite the draft that have no revision of their own.
   *
   * The draft is written by one place — the autosave below — and it writes what is on screen
   * right now. Saving a task under a name does not write the draft itself: otherwise it would
   * write a version taken before its waits, over what the teacher typed in the meantime.
   */
  const [draftToken, setDraftToken] = useState(0);
  /**
   * How many writes have already finished.
   *
   * The status line asks the storage about durability, and has to ask again after every write.
   * `saveStatus` alone is not enough for that: it holds the same value both before and after a
   * write, and React treats a value set again as no change — the question is not asked, and the
   * screen keeps the former answer «don't know», that is “Saving on this device…” (saving on
   * the device…) above work that has already been written.
   */
  const [storedToken, setStoredToken] = useState(0);
  // An older in-flight write can report 'saved'; reload needs the current draft's identity.
  const [storedDraftKey, setStoredDraftKey] = useState<string | null>(null);
  const [named, setNamed] = useState<DocumentEnvelope | null>(null);
  const namedRevision = named?.documentId === state.documentId ? named.revision : null;
  const saveAsCopy = named?.documentId === state.documentId && cleanSceneTitle(state.scene.title) !== cleanSceneTitle(named.title);
  const namedMatches = useMemo(
    () => namedRevision === state.revision && jsonIdentity(named?.payload) === jsonIdentity(toDocumentState(state)),
    [named, namedRevision, state.documentId, state.revision],
  );
  const saveBusy = useRef(false);
  const [durability, setDurability] = useState<DocumentDurability | null>(null);
  const [queuedRevision, setQueuedRevision] = useState(false);
  const [scenes, setScenes] = useState<DocumentEnvelope[]>([]);
  const [recovery, setRecovery] = useState<DocumentEnvelope[]>([]);
  const [unreadableDrafts, setUnreadableDrafts] = useState<DocumentEnvelope[]>([]);
  const [deviceDraft, setDeviceDraft] = useState<DocumentEnvelope | null>(null);
  const [deviceScenes, setDeviceScenes] = useState<DocumentEnvelope[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const libraryRequest = useRef(0);
  const libraryLoaded = useRef(false);
  useEffect(
    () => () => {
      libraryRequest.current++;
    },
    [],
  );
  const [pendingDocument, setPendingDocument] = useState<PendingDocument | null>(null);
  const incomingShare = useRef(practice ? null : readShare(location.hash));
  const [incomingShareState, setIncomingShareState] = useState<IncomingShareState>(() => initialIncomingShareState(incomingShare.current));
  const acceptingShare = useRef(false);
  const [incompatibleDraft, setIncompatibleDraft] = useState<DocumentEnvelope | null>(null);
  const shareAttempt = useRef<ReturnType<typeof shareRecord> | null>(null);
  useEffect(() => {
    if (persistenceModal?.kind !== 'share') shareAttempt.current = null;
  }, [persistenceModal?.kind]);
  const readLibrary = useCallback(async () => {
    const request = ++libraryRequest.current;
    if (!libraryLoaded.current) setLibraryLoading(true);
    setLibraryError(null);
    try {
      await awaitScopeDeparture();
      const [all, recent, unread, localDeviceScenes, localDeviceDraft] = await Promise.all([
        repository.listSceneStatuses(),
        repository.listRecovery(5),
        repository.listUnreadableDrafts(),
        listAllScenes(deviceRepository),
        deviceRepository?.getDraft() ?? Promise.resolve(null),
      ]);
      if (request !== libraryRequest.current) return;
      libraryLoaded.current = true;
      setScenes(all);
      setRecovery(recent);
      setUnreadableDrafts(unread);
      setDeviceScenes(localDeviceScenes);
      // Saving a named scene also updates the draft of the same document, so
      // «На этом устройстве» («On this device») showed one work as two indistinguishable cards —
      // with two «Добавить в аккаунт» (Add to the account) buttons, i.e. it offered to move it
      // twice and get «Название (2)» (Title (2)). A draft stays as a separate row only when it
      // carries what the named scene does not have yet: an edit over a saved one, or work with no
      // name at all.
      const coveredByNamed =
        localDeviceDraft !== null &&
        localDeviceScenes.some(
          (item) =>
            item.documentId === localDeviceDraft.documentId &&
            (item.revision > localDeviceDraft.revision ||
              (item.revision === localDeviceDraft.revision && jsonIdentity(item.payload) === jsonIdentity(localDeviceDraft.payload))),
        );
      setDeviceDraft(coveredByNamed ? null : localDeviceDraft);
    } catch (error) {
      if (request === libraryRequest.current)
        setLibraryError(error instanceof Error ? error.message : tr('Не удалось прочитать ваши задачи.'));
    } finally {
      if (request === libraryRequest.current) setLibraryLoading(false);
    }
  }, [deviceRepository, repository]);

  const libraryRead = useRef<{ promise: Promise<void>; rerun: boolean } | null>(null);
  const refreshLibrary = useCallback(
    (afterChange = true): Promise<void> => {
      if (libraryRead.current) {
        if (afterChange) libraryRead.current.rerun = true;
        return libraryRead.current.promise;
      }
      const read = { promise: Promise.resolve(), rerun: false };
      libraryRead.current = read;
      read.promise = (async () => {
        do {
          read.rerun = false;
          await readLibrary();
        } while (read.rerun);
      })().finally(() => {
        if (libraryRead.current === read) libraryRead.current = null;
      });
      return read.promise;
    },
    [readLibrary],
  );

  /**
   * Another device's draft that the exchange set aside into recovery instead of replacing the
   * open work (D-078). The newest one wins the notice; the scope's remount (sign-out) drops it
   * with the rest of this component's state. `offerCopyId` names the copy made when the teacher
   * pressed «Открыть другую версию»: the notice goes away only when that copy really replaces
   * the board, not when the replace confirmation is cancelled.
   */
  const [cloudDraftOffer, setCloudDraftOffer] = useState<NormalizedDocumentEnvelope | null>(null);
  const offerCopyId = useRef<string | null>(null);
  const cloud = useCloud(
    repository,
    auth,
    () => {
      void refreshLibrary();
    },
    setCloudDraftOffer,
  );

  useEffect(() => {
    if (practice || !hydrated) return;
    void refreshLibrary(false);
  }, [hydrated, practice, refreshLibrary]);

  useEffect(() => {
    if (practice || !hydrated || persistenceModal?.kind !== 'scenes') return;
    void refreshLibrary(false);
    if (cloud.sync) cloud.refresh();
  }, [cloud.refresh, cloud.sync, hydrated, persistenceModal?.kind, practice, refreshLibrary]);

  const openPublicationPreview = useCallback(
    async (id: string) => {
      if (documentReplacing.current) {
        deferredHashChange.current = true;
        return;
      }
      const request = ++publicationRequest.current;
      setPendingDocument((pending) => (pending?.publication ? null : pending));
      setPersistenceModal(null);
      setPublicationPreview({ id, loading: true });
      if (!catalog || !cloud.online || !isPublicationId(id)) {
        setPublicationPreview({
          id,
          loading: false,
          error: !catalog
            ? tr('Общий задачник доступен в веб-версии площадки. В этой сборке можно открыть встроенные задачи или файл.')
            : !isPublicationId(id)
              ? tr('Адрес публикации повреждён.')
              : tr('Нет сети. Подключитесь и повторите попытку.'),
        });
        return;
      }
      try {
        const detail = await catalog.getPublication(id);
        if (request === publicationRequest.current) setPublicationPreview({ id, detail, loading: false });
      } catch (error) {
        if (request === publicationRequest.current)
          setPublicationPreview({
            id,
            loading: false,
            error: error instanceof Error ? error.message : tr('Не удалось открыть публикацию.'),
          });
      }
    },
    [catalog, cloud.online],
  );

  useEffect(() => {
    if (!hydrated || practice) return;
    const read = () => {
      if (documentReplacing.current) {
        deferredHashChange.current = true;
        return;
      }
      setPendingDocument((pending) => (pending?.publication ? null : pending));
      const match = /^#p=(.*)$/.exec(location.hash);
      if (match) void openPublicationPreview(match[1]);
      else {
        publicationRequest.current++;
        setPublicationPreview(null);
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [hydrated, openPublicationPreview]);

  const closePublicationPreview = () => {
    publicationRequest.current++;
    setPublicationPreview(null);
    if (location.hash.startsWith('#p=')) consumeShareHash();
  };

  const listRejectedOperations = useCallback(() => repository.listRejectedOperations(), [repository]);
  /**
   * «Отправить заново» (Send again) puts the current local copy into the queue — and starts a
   * sync at once: the teacher pressed the button in order to send, not to write to the queue.
   */
  const retryRejectedOperation = useCallback(
    async (id: number): Promise<void> => {
      await repository.retryRejectedOperation(id);
      await refreshLibrary();
      cloud.refresh();
    },
    [cloud.refresh, refreshLibrary, repository],
  );

  // The top line asks the repository about a specific record of the open revision.
  // The global CloudStatus is not mixed in here: someone else's scene in the queue does not
  // change the fate of the current task.
  useEffect(() => {
    let active = true;
    if (saveStatus !== 'saved') {
      setDurability(null);
      return () => {
        active = false;
      };
    }
    const kind = namedMatches ? 'scene' : 'draft';
    void (async () => {
      const value = await repository.documentDurability(kind, state.documentId, state.revision);
      if (!active) return;
      setDurability(value);
      setQueuedRevision(value?.queued === true);
    })().catch(() => {
      if (active) {
        setDurability(null);
        setQueuedRevision(false);
      }
    });
    return () => {
      active = false;
    };
  }, [cloud.status, namedMatches, repository, saveStatus, state.documentId, state.revision, storedToken]);

  // A local draft has priority over the hash. The hash remains an immutable import snapshot.
  useEffect(() => {
    let active = true;
    // An unavailable draft store must not hide guidance on an otherwise fresh board.
    let eligibleForWelcome = true;
    void (async () => {
      try {
        await awaitScopeDeparture();
        if (!active) return;
        const backup = practice ? null : departureBackup(scope);
        if (backup) {
          try {
            await draftSession.recover(backup);
          } catch {
            // A failed write must still reopen this namespace's retained work for export.
            if (!active) return;
            dispatch({
              type: 'apply-document',
              document: backup.document,
              history: restoreDraftHistory(backup.document, backup.history),
              pristineRevision: restoredPristineRevision(backup.document, backup.history),
            });
            eligibleForWelcome = false;
            setSaveStatus('unavailable');
            return;
          }
        }
        let snapshot = await repository.readDraft();
        if (cloud.sync && navigator.onLine !== false && !snapshot.envelope) {
          // A first visit can adopt the cloud draft while the reading board is still blank.
          // Cached work opens independently of network latency.
          const start = await cloud.sync.runAtStart();
          if (!start.inTime)
            void start.done.then(() => {
              if (active) void refreshLibrary();
            });
          if (!active) return;
          snapshot = await repository.readDraft();
        } else if (cloud.sync && !backup && !cleanStartPending.current) {
          cloud.refresh();
        }
        if (!active) return;
        draftSession.observe(snapshot.token);
        const draft = snapshot.envelope;
        const readable = draft && !draft.incompatible ? draft : null;
        // Retain known draft eligibility even if a later history or library read fails:
        // without its local companion a draft past its first revision counts as work.
        eligibleForWelcome = !draft || (readable !== null && !isMeaningfulDocument(readable.payload, null));
        // The companion is the one witness that a fresh board past its first revision was
        // only looked at — the drawing on show, its switches — and never changed.
        const companion = readable ? snapshot.history : null;
        if (!active) return;
        const pristineRevision = readable ? restoredPristineRevision(readable.payload, companion) : null;
        const meaningfulDraft = readable !== null && isMeaningfulDocument(readable.payload, pristineRevision);
        eligibleForWelcome = !draft || (readable !== null && !meaningfulDraft);
        const cleanStart = cleanStartPending.current;
        cleanStartPending.current = false;
        if (draft?.incompatible) {
          // A draft that the parser did not accept has already been set aside under its own key
          // at read time: the `current` row is about to go to the autosave of a clean document.
          // The strip shows exactly this record, so that the file can be taken without a trip
          // to the library.
          setIncompatibleDraft(draft);
        } else if (draft && cleanStart) {
          // The clean board is the one already on screen. Work on the stored draft leaves
          // through the ordinary replacement, in one transaction, and so lands in
          // «Восстановление» like any displaced lesson; a failed write keeps the draft where
          // it was and stops autosave through the catch below. A draft that is not work
          // needs no shelf — the autosave of the clean board simply writes over it.
          if (meaningfulDraft) {
            const clean = toDocumentState(state);
            await draftSession.replace(
              { document: clean, history: emptyDraftHistoryRecord(clean) },
              { document: draft.payload, history: companion ?? emptyDraftHistoryRecord(draft.payload) },
            );
            setCleanStartBoard(clean.documentId);
            if (!active) return;
            setSaveStatus('saved');
            draftSession.markObserved(`${workKey(clean)}:${draftToken}`);
            setStoredDraftKey(`${workKey(clean)}:${draftToken}`);
            if (cloud.sync) cloud.refresh();
          }
        } else if (draft) {
          const localHistory = restoreDraftHistory(draft.payload, companion);
          const named = await repository.getScene(draft.documentId);
          if (!active) return;
          applied.current('hydration', draft.payload, state.documentId);
          dispatch({ type: 'apply-document', document: draft.payload, history: localHistory, pristineRevision });
          setNamed(named && !named.incompatible ? named : null);
          setSaveStatus('saved');
          // The first commit shows what is already on disk. No autosave is due until an edit.
          draftSession.markObserved(`${workKey(draft.payload)}:${draftToken}`);
          setStoredDraftKey(`${workKey(draft.payload)}:${draftToken}`);
        }
      } catch {
        if (active) setSaveStatus('unavailable');
      } finally {
        if (active) {
          setWelcomeEligible(eligibleForWelcome);
          setHydrated(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [cloud.refresh, cloud.sync, draftSession, refreshLibrary, repository]);

  /**
   * A link has arrived.
   *
   * The recipient always gets an **independent copy**: a new documentId and the provenance
   * «share». Otherwise their scene would be the same document as the author's and on saving
   * would compete with it for one place in the storage.
   *
   * Open windows are closed: the user is about to be asked to replace their work, and a
   * «Поделиться» (Share) window left on top would cover that question.
   */
  const fetchShare = cloud.fetchShare;
  const openSharedById = useCallback(
    async (shareId: string) => {
      if (!cloud.available) {
        setIncomingShareState({ kind: 'unavailable-client', shareId });
        return;
      }
      if (!cloud.online) {
        setIncomingShareState({ kind: 'offline', shareId });
        return;
      }
      setIncomingShareState({ kind: 'loading', shareId });
      try {
        const outcome = await fetchShare(shareId);
        setIncomingShareState(stateFromShareFetch(shareId, outcome));
      } catch {
        setIncomingShareState({ kind: navigator.onLine === false ? 'offline' : 'temporary-error', shareId });
      }
    },
    [cloud.available, cloud.online, fetchShare],
  );

  useEffect(() => {
    if (!hydrated) return;
    const shared = incomingShare.current;
    if (shared?.kind === 'id') void openSharedById(shared.shareId);
  }, [hydrated, openSharedById]);

  // Following a link in an already open tab changes only the hash and does not reload the SPA.
  // Such a snapshot is handled by the same confirmed import as the incoming URL at startup.
  useEffect(() => {
    if (practice) return;
    const onHashChange = () => {
      if (documentReplacing.current) {
        deferredHashChange.current = true;
        return;
      }
      const shared = readShare(location.hash);
      incomingShare.current = shared;
      acceptingShare.current = false;
      setPendingDocument((current) => (current?.kind === 'share' ? null : current));
      if (!shared) {
        setIncomingShareState({ kind: 'idle' });
        return;
      }
      if (shared.kind === 'broken') {
        setIncomingShareState({ kind: 'invalid', errors: shared.errors });
        return;
      }
      if (shared.kind === 'embedded') setIncomingShareState(initialIncomingShareState(shared));
      else void openSharedById(shared.shareId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [openSharedById]);
  const openWorkKey = workKey(state);
  /**
   * The draft holds exactly the work on screen after hydration or after the transaction
   * for this work key and draft token completes. A reload for an update waits for it,
   * and the crash screen tells the teacher by it whether the work they saw is kept.
   */
  const workStored =
    hydrated && saveStatus === 'saved' && storedDraftKey === `${openWorkKey}:${draftToken}` && incomingShareState.kind !== 'ready';

  const dirtySince = useRef<number | null>(null);
  const flushDraft = useCallback(async () => {
    try {
      const result = await draftSession.autosave();
      if (!result || !draftSession.isAttached()) return;
      setStoredDraftKey(result.key ?? null);
      setSaveStatus('saved');
      setStoredToken((token) => token + 1);
      if (result.conflict) {
        dispatch({ type: 'set-message', message: tr('Изменения из другой вкладки сохранены в разделе «Восстановление».') });
        void refreshLibrary();
      }
      if (cloud.sync) cloud.refresh();
      void repository
        .storageUsage()
        .then((usage) => setQuotaWarning(usage?.warning ?? false))
        .catch(() => {});
    } catch {
      if (draftSession.isAttached()) setSaveStatus('unavailable');
    }
  }, [cloud.refresh, cloud.sync, dispatch, draftSession, refreshLibrary, repository]);

  useLayoutEffect(() => {
    if (practice || !hydrated || documentReplacing.current || incomingShareState.kind === 'ready') return;
    const key = `${openWorkKey}:${draftToken}`;
    draftSession.publish(() => ({ document: toDocumentState(state), history: toDraftHistoryRecord(state) }), key);
  });

  // Keep the debounce for short bursts and checkpoint long input at least once a second.
  useEffect(() => {
    if (practice || !hydrated || saveStatus === 'unavailable' || incomingShareState.kind === 'ready') return;
    if (!draftSession.dirty) {
      dirtySince.current = null;
      return;
    }
    setSaveStatus('saving');
    dirtySince.current ??= Date.now();
    const remaining = Math.max(0, 1000 - (Date.now() - dirtySince.current));
    const timer = window.setTimeout(
      () => {
        dirtySince.current = null;
        void flushDraft();
      },
      Math.min(300, remaining),
    );
    return () => window.clearTimeout(timer);
  }, [draftSession, draftToken, flushDraft, hydrated, incomingShareState.kind, openWorkKey, practice]);

  useEffect(() => {
    if (practice || !hydrated) return;
    const checkpoint = () => {
      if (!draftSession.dirty) return;
      draftSession.checkpoint();
      void flushDraft();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') checkpoint();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (draftSession.dirty) {
        draftSession.checkpoint();
        event.preventDefault();
        event.returnValue = '';
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', checkpoint);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', checkpoint);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [draftSession, flushDraft, hydrated, practice]);

  /**
   * What the crash screen may hand over (`lastGoodWork.ts`), reported after every commit.
   *
   * A render that throws never commits, so what stands here is the last state the teacher
   * saw. The same failure unmounts this session, and the cleanup of the autosave above
   * cancels its pending write, so the failing state never becomes the draft either. Until
   * hydration the board shows a placeholder document, not the teacher's work, and the
   * practice workspace is never the work.
   */
  useLayoutEffect(() => {
    if (practice || !hydrated) return undefined;
    return publishShownWork({
      download: () => downloadJson(toDocumentState(state), documentDisplayTitle(state)),
      stored: workStored,
    });
  });

  useEffect(() => {
    if (saveStatus !== 'unavailable') return undefined;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [saveStatus]);
  /**
   * `onCommitted` runs in the same task as the dispatch that puts the document on screen, before any
   * further wait. The address of an incoming link is consumed there: a person who sees the opened
   * copy may follow the same link again, and a link still in the address bar is the same URL, which
   * the browser treats as no navigation at all.
   */
  const replaceDocument = async (
    document: DocumentState,
    named: DocumentEnvelope | null,
    preserveCurrent = true,
    onCommitted?: () => void,
  ): Promise<boolean> => {
    if (documentReplacing.current) return false;
    documentReplacing.current = true;
    setReplacementBusy(true);
    try {
      await draftSession.replace(
        { document, history: emptyDraftHistoryRecord(document) },
        preserveCurrent ? { document: toDocumentState(state), history: toDraftHistoryRecord(state) } : undefined,
      );
      dispatch({ type: 'apply-document', document });
      applied.current('replacement', document, state.documentId);
      onCommitted?.();
      setNamed(named);
      draftSession.markObserved(`${workKey(document)}:${draftToken}`);
      setStoredDraftKey(`${workKey(document)}:${draftToken}`);
      setSaveStatus('saved');
      setStoredToken((token) => token + 1);
      if (document.documentId === offerCopyId.current) setCloudDraftOffer(null);
      await refreshLibrary();
      if (cloud.sync) cloud.refresh();
      return true;
    } catch (error) {
      setSaveStatus('unavailable');
      dispatch({
        type: 'set-message',
        message: error instanceof Error ? error.message : tr('Не удалось заменить текущую работу'),
      });
      return false;
    } finally {
      documentReplacing.current = false;
      setReplacementBusy(false);
      if (deferredHashChange.current) {
        deferredHashChange.current = false;
        // Resume navigation after the caller has acknowledged the committed document.
        window.setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 0);
      }
    }
  };

  const applyPublication = async (publication: CatalogDetail, preserveCurrent: boolean) => {
    if (publicationApplying.current) return;
    publicationApplying.current = true;
    const epoch = publicationRequest.current;
    const copy = { ...copyDocument(publication.payload, 'share'), scene: { ...publication.payload.scene, title: publication.title } };
    let consumed = false;
    const done = await replaceDocument(copy, null, preserveCurrent, () => {
      if (epoch !== publicationRequest.current) return;
      consumed = true;
      setPublicationSource({ documentId: copy.documentId, detail: publication });
      publicationRequest.current++;
      setPublicationPreview(null);
      if (location.hash === `#p=${publication.publicationId}`) consumeShareHash();
      if (!practice) reportTelemetry('published-task-opened');
      if (catalog) void recordAcceptedPublication(catalog, publication.publicationId);
    });
    publicationApplying.current = false;
    if (!consumed && !done && epoch === publicationRequest.current) {
      setPublicationPreview({
        id: publication.publicationId,
        detail: publication,
        loading: false,
        error: tr('Не удалось сохранить копию на устройстве. Повторите открытие; публикация уже загружена.'),
      });
    }
  };

  /** The one question every replacement, the Save accent and the welcome ask of the board. */
  const meaningfulWork = (): boolean => isMeaningfulDocument(toDocumentState(state), state.pristineRevision);

  const requestPublication = (publication: CatalogDetail) => {
    setPersistenceModal(null);
    setPublicationPreview(null);
    if (meaningfulWork()) {
      setPendingDocument({ document: publication.payload, named: null, kind: 'scene', publication });
    } else void applyPublication(publication, false);
  };

  const requestDocument = (
    document: DocumentState,
    named: DocumentEnvelope | null = null,
    kind: ReplaceDocumentKind = 'scene',
    onCommitted?: () => void,
  ): void => {
    if (meaningfulWork()) setPendingDocument({ document, named, kind, onCommitted });
    else void replaceDocument(document, named, false, onCommitted);
  };

  /**
   * What «Восстановить» in Recovery does, and what the cloud-draft notice does with the version it
   * names: a copy with a new identity goes through the ordinary replace confirmation, so the
   * current work is never dropped silently.
   */
  const restoreFromRecovery = (document: DocumentState, fromCloudOffer = false): void => {
    setPersistenceModal(null);
    const copy = copyDocument(document, 'recovery');
    if (fromCloudOffer) offerCopyId.current = copy.documentId;
    requestDocument(copy);
  };

  const finishIncomingShare = (acceptedHash?: string): void => {
    if (acceptedHash === undefined || location.hash === acceptedHash) consumeShareHash();
    incomingShare.current = null;
    acceptingShare.current = false;
    setIncomingShareState({ kind: 'idle' });
    setPendingDocument((current) => (current?.kind === 'share' ? null : current));
  };

  const acceptIncomingShare = async (document: DocumentState, title: string, preserveCurrent: boolean): Promise<void> => {
    const acceptedHash = location.hash;
    const copy = copyDocument(document, 'share');
    const done = await replaceDocument(copy, null, preserveCurrent, () => {
      finishIncomingShare(acceptedHash);
      if (!practice) reportTelemetry('share-opened');
    });
    if (!done) {
      acceptingShare.current = false;
      setPendingDocument((current) => (current?.kind === 'share' ? null : current));
      setIncomingShareState(stateFromShareApplyFailure(document, title));
    }
  };

  useEffect(() => {
    if (!hydrated || incomingShareState.kind !== 'ready' || acceptingShare.current) return;
    const current = toDocumentState(state);
    // Publication metadata names the sender's link; the incoming lesson uses the recipient's language.
    const incomingTitle = documentDisplayTitle(incomingShareState.document);
    if (isMeaningfulDocument(current, state.pristineRevision)) {
      acceptingShare.current = true;
      setPersistenceModal(null);
      setPendingDocument({
        document: incomingShareState.document,
        named: null,
        kind: 'share',
        incomingTitle,
        currentTitle: documentDisplayTitle(current),
      });
      return;
    }
    acceptingShare.current = true;
    void acceptIncomingShare(incomingShareState.document, incomingTitle, false);
  }, [hydrated, incomingShareState]);

  const openFile = async (file: File) => {
    try {
      const imported = await readDocumentFile(file);
      // The remarks do not prevent opening the file, but they cannot be kept silent either: they
      // are exactly the places where what was written by hand diverged from what the platform can do.
      if (imported.kind === 'document' && imported.warnings.length > 0) {
        dispatch({ type: 'set-message', message: tr('Файл открыт с замечаниями — {{0}}', [describeIssues(imported.warnings)]) });
      }
      if (imported.kind === 'document') {
        const existing = await repository.getScene(imported.document.documentId);
        if (existing) {
          setPersistenceModal({ kind: 'import-file', document: imported.document, existing, confirmReplace: false });
        } else {
          setPersistenceModal(null);
          requestDocument(imported.document);
        }
        return;
      }
      const { scenes, draft, unreadable } = imported.archive;
      setPersistenceModal({
        kind: 'import-archive',
        archive: { key: imported.key, scenes, draft, unreadable },
        details: describeIssues(imported.warnings),
      });
    } catch (error) {
      const message =
        error instanceof DocumentImportError
          ? tr('Файл не открыт. {{0}}', [describeIssues(error.issues)])
          : error instanceof Error
            ? error.message
            : tr('Не удалось импортировать файл');
      dispatch({ type: 'set-message', message });
    }
  };

  const importArchive = async (archive: ArchiveImport): Promise<string | null> => {
    try {
      const recovered = archive.draft ? copyDocument(archive.draft.payload, 'import') : null;
      const result = await repository.importArchive({
        ...archive,
        draft: recovered ? envelopeDocument(recovered) : null,
      });
      setPersistenceModal(null);
      if (!result.alreadyImported) {
        void refreshLibrary();
        cloud.refresh();
        if (recovered) requestDocument(recovered);
      }
      dispatch({
        type: 'set-message',
        message: result.alreadyImported
          ? tr('Этот архив уже импортирован.')
          : tr('Из архива импортировано задач: {{0}}. Переименовано: {{1}}. Черновиков: {{2}}. Файлов для восстановления: {{3}}.', [
              result.imported,
              result.renamed,
              archive.draft ? 1 : 0,
              archive.unreadable.length,
            ]),
      });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : tr('Не удалось импортировать файл');
    }
  };

  const openImportedCopy = (document: DocumentState) => {
    setPersistenceModal(null);
    requestDocument(copyDocument(document, 'import'));
  };

  const replaceImportedScene = async (document: DocumentState, existing: DocumentEnvelope): Promise<string | null> => {
    try {
      const replacement: DocumentState = {
        ...document,
        documentId: existing.documentId,
        revision: Math.max(document.revision, existing.revision) + 1,
        scene: { ...document.scene, title: existing.title },
      };
      const saved = await repository.saveScene(replacement, existing.revision, undefined, {
        preserveGeneratedTitle: true,
        expectedScene: existing,
      });
      setPersistenceModal(null);
      requestDocument(saved.payload, saved);
      void refreshLibrary();
      cloud.refresh();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : tr('Не удалось заменить сохранённую задачу.');
    }
  };

  /** The type chosen by the user determines the action; the callback substitutes nothing. */
  const createShareLink = async (kind: ShareKind): Promise<ShareOutcome> => {
    const document = toDocumentState(state);
    if (kind === 'embedded') {
      const url = shareUrlEmbedded(document);
      const assessment = assessEmbeddedLink(url, LONG_LINK_LIMIT);
      if (assessment.kind === 'too-long') return { ok: false, ...assessment };
      if (!practice) reportTelemetry('share-created');
      return { ok: true, link: { kind: 'embedded', url } };
    }
    if (!cloud.publishShare || !cloud.online) {
      return { ok: false, kind: 'error', message: tr('Онлайн-публикация сейчас недоступна. Проверьте вход и сеть.') };
    }
    try {
      const record = (shareAttempt.current ??= shareRecord(document, documentDisplayTitle(document)));
      await cloud.publishShare(record);
      if (!practice) reportTelemetry('share-created');
      return { ok: true, link: { kind: 'id', url: shareUrlById(record.shareId) } };
    } catch (error) {
      if (error instanceof CloudConflictError) shareAttempt.current = null;
      return {
        ok: false,
        kind: 'error',
        message:
          error instanceof Error ? tr('Не удалось опубликовать задачу: {{0}}', [error.message]) : tr('Не удалось опубликовать задачу'),
      };
    }
  };

  const saveRequest = (document: DocumentState, mode: SaveRequest['mode'], returnToScenes = false): SaveRequest => ({
    document:
      mode === 'copy'
        ? copyDocument(document, 'user')
        : mode === 'save'
          ? { ...document, provenance: { ...document.provenance, source: 'user' } }
          : document,
    sourceDocumentId: document.documentId,
    sourceRevision: document.revision,
    sourceTitle: document.scene.title,
    expectedRevision: mode === 'save' && document.documentId === named?.documentId ? named.revision : null,
    expectedScene: mode === 'save' && document.documentId === named?.documentId ? named : undefined,
    mode,
    copy: mode === 'copy',
    initialTitle: cleanSceneTitle(documentDisplayTitle(document)),
    returnToScenes,
  });

  const openSaveDialog = async (document: DocumentState, copy: boolean, returnToScenes = false): Promise<void> => {
    const request = saveRequest(document, copy ? 'copy' : 'save', returnToScenes);
    const started = liveWorkspace.current;
    try {
      if (copy) request.initialTitle = await repository.suggestUniqueSceneTitle(request.initialTitle, undefined, true);
      if (liveWorkspace.current.documentId === started.documentId && liveWorkspace.current.persistenceModal === started.persistenceModal) {
        setPersistenceModal({ kind: 'save', request });
      }
    } catch (error) {
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr('Не удалось открыть сохранение') });
    }
  };

  const renameStoredScene = (scene: DocumentEnvelope): void => {
    if (scene.incompatible) return;
    const request = saveRequest(scene.payload, 'rename', true);
    request.expectedRevision = scene.revision;
    request.expectedScene = scene;
    setPersistenceModal({ kind: 'save', request });
  };

  const findTitleConflict = useCallback((title: string) => repository.findSceneByTitle(title), [repository]);

  const saveFromDialog = async (request: SaveRequest, title: string, overwrite?: SceneOverwriteToken) => {
    const cleanedTitle = cleanSceneTitle(title);
    const preserveGeneratedTitle =
      !cleanedTitle && request.mode === 'save' && request.expectedRevision !== null && !cleanSceneTitle(named?.title ?? '');
    if (!cleanedTitle && !preserveGeneratedTitle) return { kind: 'error' as const, message: tr('Введите название задачи') };
    if (saveBusy.current) return { kind: 'error' as const, message: tr('Сохраняем…') };
    saveBusy.current = true;
    const workspaceAtStart = liveWorkspace.current;
    const titleChanged = cleanedTitle !== request.document.scene.title;
    const document: DocumentState = {
      ...request.document,
      revision: request.document.revision + (titleChanged ? 1 : 0),
      scene: { ...request.document.scene, title: cleanedTitle },
    };

    try {
      let saved: DocumentEnvelope;
      let revisionConflictCopy = false;
      try {
        saved = await repository.saveScene(document, request.expectedRevision, overwrite, {
          preserveGeneratedTitle,
          expectedScene: request.expectedScene,
        });
      } catch (error) {
        if (!(error instanceof RevisionConflictError) || request.mode === 'rename') throw error;
        const conflictTitle = await repository.suggestUniqueSceneTitle(cleanedTitle, undefined, true);
        const conflictCopy = copyDocument({ ...document, scene: { ...document.scene, title: conflictTitle } }, 'user');
        saved = await repository.saveScene(conflictCopy, null);
        revisionConflictCopy = true;
      }
      if (!practice && request.mode !== 'rename') reportTelemetry('lesson-saved');
      void navigator.storage?.persist?.().catch(() => {});
      void refreshLibrary();
      cloud.refresh();
      // An acknowledgement may move the current workspace to the copied id, while retaining
      // every edit made since the snapshot. A different workspace is never modified.
      if (liveWorkspace.current.documentId !== workspaceAtStart.documentId) return { kind: 'saved' as const };
      setPersistenceModal((current) =>
        current?.kind === 'save' && current.request === request ? (request.mode === 'rename' ? { kind: 'scenes' } : null) : current,
      );
      if (request.sourceDocumentId === liveWorkspace.current.documentId) {
        dispatch({
          type: 'apply-saved',
          document: saved.payload,
          base: request.sourceRevision,
          sourceDocumentId: request.sourceDocumentId,
          sourceTitle: request.sourceTitle,
        });
        setNamed(saved);
        setDraftToken((token) => token + 1);
      } else if (
        request.mode !== 'rename' &&
        liveWorkspace.current.revision === workspaceAtStart.revision &&
        liveWorkspace.current.persistenceModal?.kind === 'save' &&
        liveWorkspace.current.persistenceModal.request === request
      ) {
        requestDocument(saved.payload, saved);
      }
      dispatch({
        type: 'set-message',
        message: revisionConflictCopy
          ? tr('Обнаружен конфликт изменений — сохранена отдельная копия')
          : request.mode === 'rename'
            ? tr('Задача переименована')
            : request.copy
              ? tr('Копия сохранена')
              : tr('Задача сохранена'),
      });
      return { kind: 'saved' as const };
    } catch (error) {
      if (error instanceof SceneTitleConflictError) return { kind: 'conflict' as const, scene: error.scene };
      return { kind: 'error' as const, message: error instanceof Error ? error.message : tr('Не удалось сохранить задачу') };
    } finally {
      saveBusy.current = false;
    }
  };

  /** The same command serves the toolbar, library and keyboard. */
  const saveCurrent = async (forceCopy = false): Promise<void> => {
    if (saveBusy.current) return;
    const document = toDocumentState(state);
    if (forceCopy || namedRevision === null) {
      await openSaveDialog(document, forceCopy);
      return;
    }
    const request = saveRequest(document, saveAsCopy ? 'copy' : 'save');
    const title = cleanSceneTitle(document.scene.title);
    const owner = liveWorkspace.current.persistenceModal;
    if (!title && request.copy) {
      request.initialTitle = await repository
        .suggestUniqueSceneTitle(request.initialTitle, undefined, true)
        .catch(() => request.initialTitle);
      if (liveWorkspace.current.documentId === request.sourceDocumentId && liveWorkspace.current.persistenceModal === owner) {
        setPersistenceModal({ kind: 'save', request });
      }
      return;
    }
    const result = await saveFromDialog(request, title);
    if (liveWorkspace.current.documentId !== request.sourceDocumentId || liveWorkspace.current.persistenceModal !== owner) return;
    if (result.kind === 'conflict') {
      request.initialTitle = await repository.suggestUniqueSceneTitle(title).catch(() => title);
      if (liveWorkspace.current.documentId === request.sourceDocumentId && liveWorkspace.current.persistenceModal === owner) {
        setPersistenceModal({ kind: 'save', request });
      }
    } else if (result.kind === 'error') dispatch({ type: 'set-message', message: result.message });
    else if (owner?.kind === 'scenes') setPersistenceModal((current) => (current === owner ? null : current));
  };
  const addDeviceToAccount = async (source: DocumentEnvelope): Promise<void> => {
    try {
      const saved = await copyEnvelopeToAccount(source, repository);
      await refreshLibrary();
      cloud.refresh();
      dispatch({ type: 'set-message', message: tr('Задача «{{0}}» добавлена в аккаунт; оригинал остался на устройстве', [saved.title]) });
    } catch (error) {
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr('Не удалось добавить задачу в аккаунт') });
    }
  };

  const exportArchive = async (): Promise<void> => {
    // Capture what the teacher sees before any repository read or autosave completion.
    const current = toDocumentState(state);
    const archive = await createDocumentArchive(current, repository);
    downloadJson(archive, tr('задачи'));
  };

  /**
   * «Новая задача» (New task) — the blank stays, everything built on it goes. We ask only if
   * there is something to lose: on a clean scene the press passes silently.
   */
  const startNewTask = (): void => {
    const fresh = reducer(state, { type: 'reset-figure' });
    requestDocument(toDocumentState(fresh), null, 'new-task');
  };

  /** "Try again" of the incoming-link status window: apply the fetched lesson again, or fetch the link again. */
  const retryIncomingShare = (status: Exclude<IncomingShareState, { kind: 'idle' | 'ready' }>): void => {
    if (status.kind === 'apply-error') {
      acceptingShare.current = true;
      void acceptIncomingShare(status.document, status.title, meaningfulWork());
    } else if ('shareId' in status && status.shareId) {
      void openSharedById(status.shareId);
    }
  };

  /** Deleting a named scene, or discarding the unreadable draft that was set aside under its own key. */
  const deleteStoredScene = (scene: DocumentEnvelope, unreadable: boolean) => {
    const removed = unreadable ? repository.discardUnreadableDraft(scene.documentId) : repository.deleteScene(scene.documentId);
    return removed.then(async () => {
      if (!unreadable && scene.documentId === state.documentId) setNamed(null);
      if (unreadable) setIncompatibleDraft((shown) => (shown?.documentId === scene.documentId ? null : shown));
      await refreshLibrary();
      cloud.refresh();
    });
  };

  /** Leaving the publication preview for the sign-in window; the address keeps the link for the return. */
  const signInFromPublicationPreview = (id: string): void => {
    history.replaceState(null, '', `${location.pathname}${location.search}#p=${id}`);
    publicationRequest.current++;
    setPublicationPreview(null);
    setPersistenceModal({ kind: 'account' });
  };

  return {
    repository,
    draftSession,
    retryDraftSave: flushDraft,
    deviceRepository,
    cloud,
    hydrated,
    welcomeEligible,
    saveStatus,
    quotaWarning,
    durability,
    queuedRevision,
    namedRevision,
    namedMatches,
    saveAsCopy,
    workStored,
    openWorkKey,
    scenes,
    recovery,
    unreadableDrafts,
    deviceDraft,
    deviceScenes,
    libraryLoading,
    libraryError,
    refreshLibrary,
    listRejectedOperations,
    retryRejectedOperation,
    incompatibleDraft,
    cleanStartBoard,
    cloudDraftOffer,
    incomingShareState,
    publicationPreview,
    publicationSource,
    pendingDocument,
    setPendingDocument,
    replacementBusy,
    openPublicationPreview,
    closePublicationPreview,
    requestPublication,
    requestDocument,
    replaceDocument,
    applyPublication,
    restoreFromRecovery,
    finishIncomingShare,
    acceptIncomingShare,
    meaningfulWork,
    openFile,
    importArchive,
    openImportedCopy,
    replaceImportedScene,
    renameStoredScene,
    createShareLink,
    openSaveDialog,
    findTitleConflict,
    saveFromDialog,
    saveCurrent,
    addDeviceToAccount,
    exportArchive,
    startNewTask,
    retryIncomingShare,
    deleteStoredScene,
    signInFromPublicationPreview,
    dismissIncompatibleDraft: () => setIncompatibleDraft(null),
    dismissCleanStartBoard: () => setCleanStartBoard(null),
    dismissCloudDraftOffer: () => setCloudDraftOffer(null),
  };
}
