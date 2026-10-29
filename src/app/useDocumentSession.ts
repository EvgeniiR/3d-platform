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
import { workKey, type LocalStage } from './saveState';
import { documentDisplayTitle } from './displayTitle';
import {
  copyDocument,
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
  type DurableKind,
  type SceneRepository,
  type SceneOverwriteToken,
} from './repository';
import { createSceneRepository } from './indexedDbRepository';
import { MemorySceneRepository } from './memoryRepository';
import { cleanSceneTitle } from './repositoryPolicy';
import { type AuthState } from '../auth/useAuth';

/**
 * Whether exactly this record is in the send queue.
 *
 * `documentDurability` reports `queued` both for a record waiting to be sent and for one that
 * the cloud has not confirmed and no longer will: after a divergence the local edit stays on the
 * device, the cloud branch becomes the confirmed one for the row, and the queue is empty.
 * The top status line must tell these two states apart, so it asks the queue directly.
 */
async function isQueuedRevision(repository: SceneRepository, kind: DurableKind, documentId: string, revision: number): Promise<boolean> {
  const wanted = kind === 'draft' ? 'put-draft' : 'put';
  const operations = await repository.pendingOperations(Number.MAX_SAFE_INTEGER);
  return operations.some((operation) => {
    // A deletion carries no revision, so it is filtered out before the operation kind is
    // compared: after narrowing by `wanted` it is no longer in the union.
    if (operation.operation === 'delete') return false;
    return operation.operation === wanted && operation.documentId === documentId && operation.envelope.revision === revision;
  });
}

export type SaveRequest = {
  document: DocumentState;
  sourceDocumentId: string;
  /**
   * The revision on screen at the moment the save took its version. A copy has its own
   * numbering from one, so the saved document itself cannot be asked about this.
   */
  sourceRevision: number;
  copy: boolean;
  initialTitle: string;
  returnToScenes: boolean;
};

export type PendingDocument = {
  document: DocumentState;
  named: boolean;
  /** What caused the replacement: the dialog names the action to the teacher with this same word. */
  kind: ReplaceDocumentKind;
  incomingTitle?: string;
  currentTitle?: string;
  publication?: CatalogDetail;
};

export type PersistenceModal =
  | { kind: 'scenes' }
  | { kind: 'save'; request: SaveRequest }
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
    setNamedRevision(null);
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
  const [namedRevision, setNamedRevision] = useState<number | null>(null);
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
  const refreshLibrary = useCallback(async () => {
    const request = ++libraryRequest.current;
    setLibraryLoading(true);
    setLibraryError(null);
    try {
      await awaitScopeDeparture();
      const [all, recent, unread, localDeviceScenes, localDeviceDraft] = await Promise.all([
        repository.listAllScenes(),
        repository.listRecovery(5),
        repository.listUnreadableDrafts(),
        listAllScenes(deviceRepository),
        deviceRepository?.getDraft() ?? Promise.resolve(null),
      ]);
      const durableScenes = await Promise.all(
        all.map(async (item) => {
          const value = await repository.documentDurability('scene', item.documentId, item.revision);
          const sync =
            value?.location === 'device'
              ? 'local'
              : value?.location === 'synced'
                ? 'synced'
                : value?.location === 'failed'
                  ? 'failed'
                  : 'pending';
          return { ...item, sync } as DocumentEnvelope;
        }),
      );
      if (request !== libraryRequest.current) return;
      setScenes(durableScenes);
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
        localDeviceScenes.some((item) => item.documentId === localDeviceDraft.documentId && item.revision >= localDeviceDraft.revision);
      setDeviceDraft(coveredByNamed ? null : localDeviceDraft);
    } catch (error) {
      if (request === libraryRequest.current)
        setLibraryError(error instanceof Error ? error.message : tr('Не удалось прочитать ваши задачи.'));
    } finally {
      if (request === libraryRequest.current) setLibraryLoading(false);
    }
  }, [deviceRepository, repository]);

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
    const kind = namedRevision === state.revision ? 'scene' : 'draft';
    void (async () => {
      const value = await repository.documentDurability(kind, state.documentId, state.revision);
      // Queue membership distinguishes a pending upload from a branch outside the
      // queue, and a retryable error from a rejected operation in account recovery.
      const queued =
        value?.location === 'queued' || value?.location === 'failed'
          ? await isQueuedRevision(repository, kind, state.documentId, state.revision)
          : false;
      if (!active) return;
      setDurability(value);
      setQueuedRevision(queued);
    })().catch(() => {
      if (active) {
        setDurability(null);
        setQueuedRevision(false);
      }
    });
    return () => {
      active = false;
    };
  }, [cloud.status, namedRevision, repository, saveStatus, state.documentId, state.revision, storedToken]);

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
        // For an account namespace the cloud cache is accepted first and only then is the
        // document chosen. Auth has already been hydrated outside, so a device or someone
        // else's uid cannot win this startup race.
        // The wait is bounded: on a network that hangs, the cached library opens and the exchange
        // finishes behind it (`CloudSync.runAtStart`, D-098).
        if (cloud.sync) {
          const start = await cloud.sync.runAtStart();
          if (!start.inTime) {
            void start.done.then((status) => {
              if (active && status.state !== 'error') void refreshLibrary().catch(() => {});
            });
          }
        }
        if (!active) return;
        const draft = await repository.getDraft();
        if (!active) return;
        const readable = draft && !draft.incompatible ? draft : null;
        // Retain known draft eligibility even if a later history or library read fails:
        // without its local companion a draft past its first revision counts as work.
        eligibleForWelcome = !draft || (readable !== null && !isMeaningfulDocument(readable.payload, null));
        // The companion is the one witness that a fresh board past its first revision was
        // only looked at — the drawing on show, its switches — and never changed.
        const companion = readable ? await repository.getDraftHistory() : null;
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
            setStoredDraftKey(`${workKey(clean)}:${draftToken}`);
          }
        } else if (draft) {
          const localHistory = restoreDraftHistory(draft.payload, companion);
          const named = await repository.getScene(draft.documentId);
          if (!active) return;
          applied.current('hydration', draft.payload, state.documentId);
          dispatch({ type: 'apply-document', document: draft.payload, history: localHistory, pristineRevision });
          setNamedRevision(named?.revision ?? null);
          setSaveStatus('saved');
          // What was just read is what the first commit shows: the draft holds it from that
          // commit on, before the autosave that follows writes it once more.
          setStoredDraftKey(`${workKey(draft.payload)}:${draftToken}`);
        }
        await refreshLibrary();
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
  }, [cloud.sync, draftSession, refreshLibrary, repository]);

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
   * The draft holds exactly the work on screen: hydration has just read it, or both writes
   * for this work key and draft token have completed. A reload for an update waits for it,
   * and the crash screen tells the teacher by it whether the work they saw is kept.
   */
  const workStored =
    hydrated && saveStatus === 'saved' && storedDraftKey === `${openWorkKey}:${draftToken}` && incomingShareState.kind !== 'ready';

  // The auto-draft does not update a named scene.
  useEffect(() => {
    // A ready incoming link is settled first. Otherwise the timer of a clean starting scene,
    // set in the same commit, could overwrite the copy that has just been accepted.
    if (practice || !hydrated || saveStatus === 'unavailable' || incomingShareState.kind === 'ready') return undefined;
    setSaveStatus('saving');
    const save = draftSession.autosave(() => ({ document: toDocumentState(state), history: toDraftHistoryRecord(state) }));
    let active = true;
    const timer = setTimeout(() => {
      void save()
        .then(async (saved) => {
          if (!active || !saved) return;
          setStoredDraftKey(`${openWorkKey}:${draftToken}`);
          setSaveStatus('saved');
          setStoredToken((token) => token + 1);
          const usage = await repository.storageUsage();
          if (!active) return;
          setQuotaWarning(usage?.warning ?? false);
          if (cloud.sync) cloud.refresh();
        })
        .catch(() => {
          if (active) setSaveStatus('unavailable');
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cloud.refresh, cloud.sync, draftSession, draftToken, hydrated, incomingShareState.kind, openWorkKey, repository]);

  useLayoutEffect(() => {
    if (practice || !hydrated || documentReplacing.current || incomingShareState.kind === 'ready') return undefined;
    draftSession.publish(
      () => ({ document: toDocumentState(state), history: toDraftHistoryRecord(state) }),
      `${openWorkKey}:${draftToken}`,
    );
  });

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
      file: () => ({ document: toDocumentState(state), title: documentDisplayTitle(state) }),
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
    named: boolean,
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
      setNamedRevision(named ? document.revision : null);
      setSaveStatus('saved');
      setStoredToken((token) => token + 1);
      if (document.documentId === offerCopyId.current) setCloudDraftOffer(null);
      await refreshLibrary();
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
    const done = await replaceDocument(copy, false, preserveCurrent, () => {
      if (epoch !== publicationRequest.current) return;
      consumed = true;
      setPublicationSource({ documentId: copy.documentId, detail: publication });
      publicationRequest.current++;
      setPublicationPreview(null);
      if (location.hash === `#p=${publication.publicationId}`) consumeShareHash();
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
      setPendingDocument({ document: publication.payload, named: false, kind: 'scene', publication });
    } else void applyPublication(publication, false);
  };

  const requestDocument = (document: DocumentState, named = false, kind: ReplaceDocumentKind = 'scene'): void => {
    if (meaningfulWork()) setPendingDocument({ document, named, kind });
    else void replaceDocument(document, named, false);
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
    const done = await replaceDocument(copy, false, preserveCurrent, () => finishIncomingShare(acceptedHash));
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
        named: false,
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
      if (imported.warnings.length > 0) {
        dispatch({ type: 'set-message', message: tr('Файл открыт с замечаниями — {{0}}', [describeIssues(imported.warnings)]) });
      }
      if (imported.kind === 'document') {
        setPersistenceModal(null);
        requestDocument(imported.document);
        return;
      }
      let renamed = 0;
      for (const item of imported.archive.scenes) {
        const conflict = await repository.getScene(item.documentId);
        let document = conflict
          ? copyDocument(item.payload, 'import')
          : { ...item.payload, provenance: { ...item.payload.provenance, source: 'import' as const } };
        const desiredTitle = cleanSceneTitle(document.scene.title);
        const uniqueTitle = desiredTitle ? await repository.suggestUniqueSceneTitle(desiredTitle) : '';
        if (uniqueTitle !== desiredTitle || desiredTitle !== document.scene.title) {
          renamed += 1;
          document = {
            ...document,
            revision: document.revision + 1,
            scene: { ...document.scene, title: uniqueTitle },
          };
        }
        await repository.saveScene(document, null, undefined, { preserveGeneratedTitle: true });
      }
      await refreshLibrary();
      if (imported.archive.draft) {
        setPersistenceModal(null);
        requestDocument(copyDocument(imported.archive.draft.payload, 'import'));
      }
      dispatch({
        type: 'set-message',
        message: tr('Импортировано задач: {{0}}{{1}}', [
          imported.archive.scenes.length,
          renamed > 0 ? tr('; переименовано: {{0}}', [renamed]) : '',
        ]),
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

  /** The type chosen by the user determines the action; the callback substitutes nothing. */
  const createShareLink = async (kind: ShareKind): Promise<ShareOutcome> => {
    const document = toDocumentState(state);
    if (kind === 'embedded') {
      const url = shareUrlEmbedded(document);
      const assessment = assessEmbeddedLink(url, LONG_LINK_LIMIT);
      if (assessment.kind === 'too-long') return { ok: false, ...assessment };
      reportTelemetry('share-created');
      return { ok: true, link: { kind: 'embedded', url } };
    }
    if (!cloud.publishShare || !cloud.online) {
      return { ok: false, kind: 'error', message: tr('Онлайн-публикация сейчас недоступна. Проверьте вход и сеть.') };
    }
    try {
      const record = (shareAttempt.current ??= shareRecord(document, documentDisplayTitle(document)));
      await cloud.publishShare(record);
      reportTelemetry('share-created');
      return { ok: true, link: { kind: 'id', url: shareUrlById(record.shareId) } };
    } catch (error) {
      if (error instanceof CloudConflictError) shareAttempt.current = null;
      return {
        ok: false,
        kind: 'error',
        message:
          error instanceof Error ? tr('Не удалось опубликовать снимок: {{0}}', [error.message]) : tr('Не удалось опубликовать снимок'),
      };
    }
  };

  const openSaveDialog = async (document: DocumentState, copy: boolean, returnToScenes = false): Promise<void> => {
    try {
      const savingDocument = copy
        ? copyDocument(document, 'user')
        : { ...document, provenance: { ...document.provenance, source: 'user' as const } };
      // An empty title is not a title but «not entered yet»: the dialog is offered the same
      // thing the person sees in the heading, otherwise they would get «Без названия» (Untitled).
      const suggested = documentDisplayTitle(savingDocument);
      const initialTitle = copy ? await repository.suggestUniqueSceneTitle(suggested, undefined, true) : cleanSceneTitle(suggested);
      setPersistenceModal({
        kind: 'save',
        request: {
          document: savingDocument,
          sourceDocumentId: document.documentId,
          sourceRevision: document.revision,
          copy,
          initialTitle,
          returnToScenes,
        },
      });
    } catch (error) {
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr('Не удалось открыть сохранение') });
    }
  };

  const findTitleConflict = useCallback((title: string) => repository.findSceneByTitle(title), [repository]);

  const saveFromDialog = async (request: SaveRequest, title: string, overwrite?: SceneOverwriteToken) => {
    const workspaceAtStart = liveWorkspace.current;
    const cleanedTitle = cleanSceneTitle(title);
    if (!cleanedTitle) return { kind: 'error' as const, message: tr('Введите название задачи') };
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
        saved = await repository.saveScene(document, request.copy ? null : namedRevision, overwrite);
      } catch (error) {
        if (!(error instanceof RevisionConflictError)) throw error;
        const conflictTitle = await repository.suggestUniqueSceneTitle(cleanedTitle, undefined, true);
        const conflictCopy = copyDocument({ ...document, scene: { ...document.scene, title: conflictTitle } }, 'user');
        saved = await repository.saveScene(conflictCopy, null);
        revisionConflictCopy = true;
      }
      if (navigator.storage?.persist) void navigator.storage.persist();
      await refreshLibrary();
      cloud.refresh();
      // Saving may finish after another document or dialog has been opened.
      if (liveWorkspace.current.documentId !== workspaceAtStart.documentId) return { kind: 'saved' as const };
      setPersistenceModal((current) => (current?.kind === 'save' && current.request === request ? null : current));
      if (request.sourceDocumentId === liveWorkspace.current.documentId) {
        // The reducer checks the current document identity after this asynchronous save.
        // Acknowledgment adopts saved metadata while preserving the live workspace.
        dispatch({
          type: 'apply-saved',
          document: saved.payload,
          base: request.sourceRevision,
          sourceDocumentId: request.sourceDocumentId,
        });
        setNamedRevision(saved.revision);
        setDraftToken((token) => token + 1);
      } else if (
        liveWorkspace.current.revision === workspaceAtStart.revision &&
        liveWorkspace.current.persistenceModal?.kind === 'save' &&
        liveWorkspace.current.persistenceModal.request === request
      ) {
        // Opening a library copy still belongs to the original, unchanged workspace.
        requestDocument(saved.payload, true);
      }
      dispatch({
        type: 'set-message',
        message: revisionConflictCopy
          ? tr('Обнаружен конфликт изменений — сохранена отдельная копия')
          : request.copy
            ? tr('Копия сохранена')
            : tr('Задача сохранена'),
      });
      return { kind: 'saved' as const };
    } catch (error) {
      if (error instanceof SceneTitleConflictError) return { kind: 'conflict' as const, scene: error.scene };
      return {
        kind: 'error' as const,
        message: error instanceof Error ? error.message : tr('Не удалось сохранить задачу'),
      };
    }
  };

  /** The main save: asks for a name the first time, an open named task is updated at once. */
  const saveCurrent = async (): Promise<void> => {
    const document = toDocumentState(state);
    if (namedRevision === null || !cleanSceneTitle(document.scene.title)) {
      await openSaveDialog(document, false);
      return;
    }
    const request: SaveRequest = {
      document: { ...document, provenance: { ...document.provenance, source: 'user' } },
      sourceDocumentId: document.documentId,
      sourceRevision: document.revision,
      copy: false,
      initialTitle: cleanSceneTitle(document.scene.title),
      returnToScenes: false,
    };
    const result = await saveFromDialog(request, request.initialTitle);
    if (liveWorkspace.current.documentId !== request.sourceDocumentId || liveWorkspace.current.persistenceModal !== null) return;
    if (result.kind === 'conflict') {
      // An ordinary update stays one-step; the question appears only on an attempt to take
      // the name of another task, because it cannot be silently deleted.
      setPersistenceModal({ kind: 'save', request });
    } else if (result.kind === 'error') {
      dispatch({ type: 'set-message', message: result.message });
    }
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
    requestDocument(toDocumentState(fresh), false, 'new-task');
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
      if (!unreadable && scene.documentId === state.documentId) setNamedRevision(null);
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
    deviceRepository,
    cloud,
    hydrated,
    welcomeEligible,
    saveStatus,
    quotaWarning,
    durability,
    queuedRevision,
    namedRevision,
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
