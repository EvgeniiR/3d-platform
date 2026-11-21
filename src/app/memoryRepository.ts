import { jsonIdentity } from './jsonIdentity';
import { encodeOutboxOperation } from './documentPayload';
import { tr } from '../i18n/messages';
import type { AppLocale } from '../i18n/locale';
import { envelopeDocument, type DocumentEnvelope, type ReadDocumentEnvelope, type DocumentState } from './document';
import type { DraftHistoryRecord } from './history';
import {
  isAccountPersistenceScope,
  RevisionConflictError,
  SceneTitleConflictError,
  type ArchiveImport,
  type ArchiveImportResult,
  type CloudSyncPoint,
  type DraftCommit,
  type DraftSnapshot,
  type DraftWrite,
  type DocumentDurability,
  type DurableKind,
  type OutboxOperation,
  type PersistenceScope,
  type RejectedOperation,
  type SceneOverwriteToken,
  type SceneRepository,
  type SceneSaveOptions,
  type ScenePage,
  type StorageUsage,
} from './repository';
import {
  byRecency,
  checkFormat,
  cleanSceneTitle,
  confirmsEnvelope,
  deleteOperation,
  draftToken,
  localSceneCopy,
  planArchiveImport,
  planDraftCommit,
  sceneWithStatus,
  firstOperations,
  isSupersededByDraft,
  nextUniqueTitle,
  pageOf,
  planRecoveryShelving,
  planUnreadableShelving,
  putDraftOperation,
  putOperation,
  recoveryView,
  readOutboxOperation,
  rejectedEntry,
  resolveDurability,
  retryOperation,
  sceneTitleKey,
  storedTitleKey,
  storedEnvelope,
  unreadableOrder,
  usedTitleKeys,
  type NewOutboxOperation,
  type ShelvedUnreadable,
} from './repositoryPolicy';

/**
 * The contract over plain memory: the storage of practice mode and the deterministic adapter of
 * the unit tests (lifecycle, quota errors). Every rule is the one `IndexedDbSceneRepository`
 * obeys, taken from `repositoryPolicy.ts`.
 */
interface MemoryNamespace {
  draft: DocumentEnvelope<unknown> | null;
  draftHistory: DraftHistoryRecord | null;
  draftToken?: string;
  draftWriter?: string;
  receipts: Set<string>;
  draftSynced: CloudSyncPoint | null;
  draftConfirmed: boolean;
  confirmed: Set<string>;
  scenes: Map<string, DocumentEnvelope<unknown>>;
  recovery: DocumentEnvelope<unknown>[];
  unreadable: ShelvedUnreadable[];
  outbox: OutboxOperation<DocumentEnvelope<unknown>>[];
  outboxSequence: number;
  rejected: RejectedOperation[];
  synced: Map<string, CloudSyncPoint>;
  cursor: number;
}

function emptyMemoryNamespace(): MemoryNamespace {
  return {
    draft: null,
    draftHistory: null,
    receipts: new Set(),
    draftSynced: null,
    draftConfirmed: false,
    confirmed: new Set(),
    scenes: new Map(),
    recovery: [],
    unreadable: [],
    outbox: [],
    outboxSequence: 0,
    rejected: [],
    synced: new Map(),
    cursor: 0,
  };
}

export class MemorySceneRepository implements SceneRepository {
  constructor(
    private options: { failWrites?: boolean; usage?: number; quota?: number } = {},
    readonly scope: PersistenceScope = 'device',
    private readonly namespaces = new Map<PersistenceScope, MemoryNamespace>(),
  ) {}

  /** Another scope of the same device — for checking account isolation. */
  inScope(scope: PersistenceScope): MemorySceneRepository {
    return new MemorySceneRepository(this.options, scope, this.namespaces);
  }

  private get data(): MemoryNamespace {
    let data = this.namespaces.get(this.scope);
    if (!data) {
      data = emptyMemoryNamespace();
      this.namespaces.set(this.scope, data);
    }
    return data;
  }

  private get isAccount(): boolean {
    return isAccountPersistenceScope(this.scope);
  }

  private writable(): void {
    if (this.options.failWrites) throw new DOMException('Quota exceeded', 'QuotaExceededError');
  }

  /** Queues an operation; a draft operation first replaces the draft operation already queued. */
  private enqueue(operation: NewOutboxOperation): void {
    if (operation.operation === 'put-draft') this.data.outbox = this.data.outbox.filter((queued) => !isSupersededByDraft(queued));
    this.data.outboxSequence += 1;
    this.data.outbox.push(encodeOutboxOperation({ ...operation, id: this.data.outboxSequence } as OutboxOperation));
  }

  private shelve(envelope: DocumentEnvelope<unknown>): void {
    const plan = planRecoveryShelving(this.data.recovery, envelope);
    if (!plan) return;
    const kept = this.data.recovery.filter((item) => !plan.remove.includes(item));
    this.data.recovery = plan.saved ? [...kept, storedEnvelope(plan.saved)] : kept;
  }

  async getDraft(): Promise<ReadDocumentEnvelope | null> {
    return (await this.readDraft()).envelope;
  }

  async readDraft(): Promise<DraftSnapshot> {
    const data = this.data;
    const envelope = checkFormat(data.draft);
    if (envelope?.incompatible) this.shelveUnreadable(envelope);
    return { envelope, history: data.draftHistory, token: draftToken(data.draft, data.draftToken), writer: data.draftWriter ?? null };
  }

  async commitDraft(write: DraftWrite): Promise<DraftCommit> {
    this.writable();
    const data = this.data;
    const plan = planDraftCommit(
      {
        envelope: checkFormat(data.draft),
        history: data.draftHistory,
        token: draftToken(data.draft, data.draftToken),
        writer: data.draftWriter ?? null,
      },
      write,
    );
    if (plan.displaced?.incompatible) this.shelveUnreadable(plan.displaced);
    else if (plan.displaced) this.shelve(plan.displaced);
    if (plan.envelope) {
      data.draft = storedEnvelope(plan.envelope);
      data.draftConfirmed = false;
      data.draftToken = plan.token;
      data.draftWriter = write.writer;
      if (this.isAccount) this.enqueue(putDraftOperation(plan.envelope));
    }
    if (plan.updateHistory) data.draftHistory = structuredClone(write.history);
    return { token: plan.token, conflict: plan.conflict };
  }

  private shelveUnreadable(envelope: ReadDocumentEnvelope, pinned = false): void {
    const incoming = { envelope, shelvedAt: new Date().toISOString(), pinned };
    const plan = planUnreadableShelving(this.data.unreadable, incoming);
    if (plan) this.data.unreadable = [...this.data.unreadable.filter((item) => !plan.remove.includes(item)), incoming];
  }

  async preserveUnreadable(envelope: ReadDocumentEnvelope): Promise<void> {
    this.writable();
    this.shelveUnreadable(envelope, true);
  }

  async listUnreadableDrafts(): Promise<ReadDocumentEnvelope[]> {
    return [...this.data.unreadable].sort(unreadableOrder).map((item) => ({ ...item.envelope, incompatible: true as const }));
  }
  async discardUnreadableDraft(documentId: string): Promise<void> {
    this.data.unreadable = this.data.unreadable.filter((item) => item.envelope.documentId !== documentId);
  }
  async getDraftHistory(): Promise<DraftHistoryRecord | null> {
    return this.data.draftHistory;
  }
  async saveDraftHistory(history: DraftHistoryRecord): Promise<void> {
    this.writable();
    this.data.draftHistory = structuredClone(history);
  }
  async saveDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    const envelope = envelopeDocument(document, this.data.draft ?? undefined);
    this.data.draft = storedEnvelope(envelope);
    this.data.draftConfirmed = false;
    delete this.data.draftToken;
    delete this.data.draftWriter;
    if (this.isAccount) this.enqueue(putDraftOperation(envelope));
    return envelope;
  }
  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    if (this.data.draft) this.shelve(this.data.draft);
    const envelope = envelopeDocument(document);
    this.data.draft = storedEnvelope(envelope);
    this.data.draftConfirmed = false;
    delete this.data.draftToken;
    delete this.data.draftWriter;
    // `draftSynced` describes the row of the cloud draft, and replacing it with another
    // document's content is an ordinary write to the same row; there is nothing to reset.
    if (this.isAccount) this.enqueue(putDraftOperation(envelope));
    return envelope;
  }
  async getScene(documentId: string): Promise<ReadDocumentEnvelope | null> {
    return checkFormat(this.data.scenes.get(documentId) ?? null);
  }
  async findSceneByTitle(title: string): Promise<ReadDocumentEnvelope | null> {
    const key = sceneTitleKey(title);
    if (!key) return null;
    return checkFormat([...this.data.scenes.values()].find((item) => storedTitleKey(item) === key) ?? null);
  }
  async suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix = false): Promise<string> {
    return nextUniqueTitle(title, usedTitleKeys([...this.data.scenes.values()], excludeDocumentId), forceSuffix);
  }
  async saveScene(
    document: DocumentState,
    expectedRevision: number | null,
    overwrite?: SceneOverwriteToken,
    /** Automatic import and recovery retain empty titles; ordinary Save requires a name. */
    options?: SceneSaveOptions,
  ): Promise<DocumentEnvelope> {
    this.writable();
    const title = cleanSceneTitle(document.scene.title);
    if (!title && !options?.preserveGeneratedTitle) throw new Error(tr('Введите название задачи'));
    const titledDocument = title === document.scene.title ? document : { ...document, scene: { ...document.scene, title } };
    const current = this.data.scenes.get(document.documentId);
    if (
      (expectedRevision === null ? Boolean(current) : !current || current.revision !== expectedRevision) ||
      (options?.expectedScene &&
        current &&
        (current.updatedAt !== options.expectedScene.updatedAt ||
          jsonIdentity(checkFormat(current).payload) !== jsonIdentity(options.expectedScene.payload)))
    )
      throw new RevisionConflictError();
    const match = title ? [...this.data.scenes.values()].find((item) => storedTitleKey(item) === sceneTitleKey(title)) : undefined;
    if (match && match.documentId !== document.documentId) {
      if (
        !overwrite ||
        overwrite.documentId !== match.documentId ||
        overwrite.revision !== match.revision ||
        (overwrite.updatedAt !== undefined && overwrite.updatedAt !== match.updatedAt) ||
        (overwrite.payloadKey !== undefined && overwrite.payloadKey !== jsonIdentity(checkFormat(match).payload))
      ) {
        throw new SceneTitleConflictError(checkFormat(match));
      }
      this.data.scenes.delete(match.documentId);
      if (this.isAccount) this.enqueue(deleteOperation(match.documentId, this.data.synced.get(match.documentId)?.seq ?? null));
    }
    const envelope = envelopeDocument(titledDocument, current);
    this.data.scenes.set(document.documentId, storedEnvelope(envelope));
    this.data.confirmed.delete(document.documentId);
    if (this.isAccount) this.enqueue(putOperation(envelope));
    return envelope;
  }
  async importArchive(archive: ArchiveImport): Promise<ArchiveImportResult> {
    this.writable();
    const key = `import:${archive.key}`;
    if (this.data.receipts.has(key)) return { alreadyImported: true, imported: 0, renamed: 0 };
    const plan = planArchiveImport(archive, [...this.data.scenes.values()]);
    for (const envelope of plan.scenes) {
      this.data.scenes.set(envelope.documentId, storedEnvelope(envelope));
      if (this.isAccount) this.enqueue(putOperation(envelope));
    }
    for (const envelope of archive.unreadable) this.data.unreadable.push({ envelope, shelvedAt: new Date().toISOString(), pinned: true });
    if (archive.draft) this.shelve(archive.draft);
    this.data.receipts.add(key);
    return plan.result;
  }
  async deleteScene(documentId: string): Promise<void> {
    this.writable();
    const synced = this.data.synced.get(documentId) ?? null;
    this.data.scenes.delete(documentId);
    if (this.isAccount) this.enqueue(deleteOperation(documentId, synced?.seq ?? null));
  }
  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    return firstOperations(this.data.outbox, limit).map(readOutboxOperation);
  }
  async completeOperation(id: number): Promise<void> {
    this.data.outbox = this.data.outbox.filter((item) => item.id !== id);
  }
  async markOperationFailed(id: number, error: string, code?: string): Promise<void> {
    this.data.outbox = this.data.outbox.map((item) => (item.id === id ? { ...item, lastError: error, lastErrorCode: code } : item));
  }
  async rejectOperation(id: number, reason: string, code?: string, locale?: AppLocale): Promise<void> {
    const operation = this.data.outbox.find((item) => item.id === id);
    if (!operation) return;
    this.data.outbox = this.data.outbox.filter((item) => item.id !== id);
    this.data.rejected = [...this.data.rejected, { id, ...rejectedEntry(operation, reason, code, locale) }];
  }
  async listRejectedOperations(): Promise<RejectedOperation[]> {
    return [...this.data.rejected].sort((a, b) => a.id - b.id);
  }
  async retryRejectedOperation(id: number): Promise<void> {
    const entry = this.data.rejected.find((item) => item.id === id);
    if (!entry) return;
    this.data.rejected = this.data.rejected.filter((item) => item.id !== id);
    const operation = retryOperation(entry, {
      draft: checkFormat(this.data.draft),
      scene: checkFormat(this.data.scenes.get(entry.documentId) ?? null),
    });
    if (operation) this.enqueue(operation);
  }
  async pendingDocumentIds(): Promise<Set<string>> {
    return new Set(this.data.outbox.filter((item) => item.operation !== 'put-draft').map((item) => item.documentId));
  }
  async acceptRemoteScene(envelope: DocumentEnvelope, seq: number, expected?: ReadDocumentEnvelope | null): Promise<boolean> {
    const current = this.data.scenes.get(envelope.documentId);
    if (expected !== undefined && (expected === null ? Boolean(current) : !current || !confirmsEnvelope(current, expected))) return false;
    this.writable();
    this.data.scenes.set(envelope.documentId, storedEnvelope(envelope));
    this.data.synced.set(envelope.documentId, {
      documentId: envelope.documentId,
      revision: envelope.revision,
      seq,
      updatedAt: envelope.updatedAt,
    });
    this.data.confirmed.add(envelope.documentId);
    return true;
  }
  async forkRemoteScene(envelope: DocumentEnvelope, seq: number, advancePrecondition: boolean): Promise<void> {
    this.writable();
    const key = `fork:${envelope.documentId}:${seq}`;
    if (!this.data.receipts.has(key)) {
      const copy = localSceneCopy(envelope, [...this.data.scenes.values()], true);
      this.data.scenes.set(copy.documentId, storedEnvelope(copy));
      this.enqueue(putOperation(copy));
      this.data.receipts.add(key);
    }
    if (advancePrecondition && (this.data.synced.get(envelope.documentId)?.seq ?? -1) < seq) {
      this.data.confirmed.delete(envelope.documentId);
      this.data.synced.set(envelope.documentId, {
        documentId: envelope.documentId,
        revision: envelope.revision,
        seq,
        updatedAt: envelope.updatedAt,
      });
    }
  }
  async keepSceneAfterRemoteDelete(documentId: string): Promise<void> {
    this.writable();
    const local = checkFormat(this.data.scenes.get(documentId) ?? null);
    if (!local) return;
    if (local.incompatible) this.shelveUnreadable(local);
    else {
      const copy = localSceneCopy(
        local,
        [...this.data.scenes.values()].filter((row) => row.documentId !== documentId),
        false,
      );
      this.data.scenes.set(copy.documentId, storedEnvelope(copy));
      this.enqueue(putOperation(copy));
    }
    this.data.scenes.delete(documentId);
    this.data.synced.delete(documentId);
  }
  async removeRemoteScene(documentId: string): Promise<void> {
    if (this.data.outbox.some((item) => item.operation === 'put' && item.documentId === documentId)) return;
    this.data.confirmed.delete(documentId);
    this.data.scenes.delete(documentId);
    this.data.synced.delete(documentId);
  }
  async acceptRemoteDraft(envelope: DocumentEnvelope, seq: number, expected?: string | null): Promise<boolean> {
    if (expected !== undefined && draftToken(this.data.draft, this.data.draftToken) !== expected) return false;
    this.writable();
    this.data.draft = storedEnvelope(envelope);
    this.data.draftConfirmed = false;
    delete this.data.draftToken;
    delete this.data.draftWriter;
    this.data.draftSynced = { documentId: envelope.documentId, revision: envelope.revision, seq, updatedAt: envelope.updatedAt };
    this.data.draftHistory = null;
    this.data.draftConfirmed = true;
    return true;
  }
  async preserveDraftRecovery(envelope: ReadDocumentEnvelope): Promise<void> {
    this.shelve(envelope);
  }
  async preserveSceneRecovery(envelope: ReadDocumentEnvelope): Promise<void> {
    this.shelve(envelope);
  }
  async draftSyncedPoint(): Promise<CloudSyncPoint | null> {
    return this.data.draftSynced;
  }
  async markDraftSynced(point: CloudSyncPoint, confirmed?: DocumentEnvelope): Promise<void> {
    if ((this.data.draftSynced?.seq ?? -1) > point.seq) return;
    this.data.draftSynced = point;
    const draft = this.data.draft;
    this.data.draftConfirmed = Boolean(draft && confirmed && confirmsEnvelope(draft, confirmed));
  }
  async syncedPoint(documentId: string): Promise<CloudSyncPoint | null> {
    return this.data.synced.get(documentId) ?? null;
  }
  async markSynced(point: CloudSyncPoint, confirmed?: DocumentEnvelope): Promise<void> {
    if ((this.data.synced.get(point.documentId)?.seq ?? -1) > point.seq) return;
    this.data.synced.set(point.documentId, point);
    const scene = this.data.scenes.get(point.documentId);
    if (scene && confirmed && confirmsEnvelope(scene, confirmed)) this.data.confirmed.add(point.documentId);
    else this.data.confirmed.delete(point.documentId);
  }
  async cloudCursor(): Promise<number> {
    return this.data.cursor;
  }
  async setCloudCursor(seq: number): Promise<void> {
    this.data.cursor = seq;
  }
  async documentDurability(kind: DurableKind, documentId: string, revision: number): Promise<DocumentDurability | null> {
    const current = kind === 'draft' ? this.data.draft : (this.data.scenes.get(documentId) ?? null);
    return resolveDurability(
      kind,
      documentId,
      revision,
      current,
      this.isAccount
        ? {
            pending: this.data.outbox,
            rejected: this.data.rejected,
            confirmed: kind === 'draft' ? this.data.draftConfirmed : this.data.confirmed.has(documentId),
            synced: kind === 'draft' ? this.data.draftSynced : (this.data.synced.get(documentId) ?? null),
          }
        : null,
    );
  }

  async listSceneStatuses(): Promise<ReadDocumentEnvelope[]> {
    return [...this.data.scenes.values()]
      .map((scene) =>
        sceneWithStatus(
          scene,
          this.isAccount
            ? {
                pending: this.data.outbox,
                rejected: this.data.rejected,
                synced: this.data.synced.get(scene.documentId) ?? null,
                confirmed: this.data.confirmed.has(scene.documentId),
              }
            : null,
        ),
      )
      .sort(byRecency);
  }

  async listAllScenes(): Promise<ReadDocumentEnvelope[]> {
    return [...this.data.scenes.values()].map((scene) => checkFormat(scene)!).sort(byRecency);
  }
  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    return pageOf(await this.listAllScenes(), cursor, limit);
  }
  async listRecovery(limit = 5): Promise<ReadDocumentEnvelope[]> {
    return recoveryView(this.data.recovery, limit).map((item) => checkFormat(item)!);
  }
  async storageUsage(): Promise<StorageUsage | null> {
    const quota = this.options.quota ?? 0;
    if (quota <= 0) return null;
    const usage = this.options.usage ?? 0;
    const ratio = usage / quota;
    return { usage, quota, ratio, warning: ratio >= 0.8 };
  }
}
