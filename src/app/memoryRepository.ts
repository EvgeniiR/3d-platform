import { encodeOutboxOperation } from './documentPayload';
import { tr } from '../i18n/messages';
import type { AppLocale } from '../i18n/locale';
import { envelopeDocument, type DocumentEnvelope, type ReadDocumentEnvelope, type DocumentState } from './document';
import type { DraftHistoryRecord } from './history';
import {
  isAccountPersistenceScope,
  RevisionConflictError,
  SceneTitleConflictError,
  type CloudSyncPoint,
  type DocumentDurability,
  type DurableKind,
  type OutboxOperation,
  type PersistenceScope,
  type RejectedOperation,
  type SceneOverwriteToken,
  type SceneRepository,
  type ScenePage,
  type StorageUsage,
} from './repository';
import {
  byRecency,
  checkFormat,
  cleanSceneTitle,
  deleteOperation,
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
  draftSynced: CloudSyncPoint | null;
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
    draftSynced: null,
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
    const draft = this.data.draft;
    const checked = checkFormat(draft);
    if (draft && checked?.incompatible) {
      const incoming = { envelope: draft, shelvedAt: new Date().toISOString() };
      const plan = planUnreadableShelving(this.data.unreadable, incoming);
      if (plan) this.data.unreadable = [...this.data.unreadable.filter((item) => !plan.remove.includes(item)), incoming];
    }
    return checked;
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
    if (this.isAccount) this.enqueue(putDraftOperation(envelope));
    return envelope;
  }
  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    if (this.data.draft) this.shelve(this.data.draft);
    const envelope = envelopeDocument(document);
    this.data.draft = storedEnvelope(envelope);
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
    options?: { preserveGeneratedTitle: boolean },
  ): Promise<DocumentEnvelope> {
    this.writable();
    const title = cleanSceneTitle(document.scene.title);
    if (!title && !options?.preserveGeneratedTitle) throw new Error(tr('Введите название задачи'));
    const titledDocument = title === document.scene.title ? document : { ...document, scene: { ...document.scene, title } };
    const current = this.data.scenes.get(document.documentId);
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) throw new RevisionConflictError();
    const match = title ? [...this.data.scenes.values()].find((item) => storedTitleKey(item) === sceneTitleKey(title)) : undefined;
    if (match && match.documentId !== document.documentId) {
      if (!overwrite || overwrite.documentId !== match.documentId || overwrite.revision !== match.revision) {
        throw new SceneTitleConflictError(checkFormat(match));
      }
      this.data.scenes.delete(match.documentId);
      if (this.isAccount) this.enqueue(deleteOperation(match.documentId, this.data.synced.get(match.documentId)?.seq ?? null));
    }
    const envelope = envelopeDocument(titledDocument, current);
    this.data.scenes.set(document.documentId, storedEnvelope(envelope));
    if (this.isAccount) this.enqueue(putOperation(envelope));
    return envelope;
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
  async markOperationFailed(id: number, error: string): Promise<void> {
    this.data.outbox = this.data.outbox.map((item) => (item.id === id ? { ...item, lastError: error } : item));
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
  async acceptRemoteScene(envelope: DocumentEnvelope, seq: number): Promise<void> {
    this.data.scenes.set(envelope.documentId, storedEnvelope(envelope));
    this.data.synced.set(envelope.documentId, { documentId: envelope.documentId, revision: envelope.revision, seq });
  }
  async removeRemoteScene(documentId: string): Promise<void> {
    this.data.scenes.delete(documentId);
    this.data.synced.delete(documentId);
  }
  async acceptRemoteDraft(envelope: DocumentEnvelope, seq: number): Promise<void> {
    this.data.draft = storedEnvelope(envelope);
    this.data.draftSynced = { documentId: envelope.documentId, revision: envelope.revision, seq };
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
  async markDraftSynced(point: CloudSyncPoint): Promise<void> {
    this.data.draftSynced = point;
  }
  async syncedPoint(documentId: string): Promise<CloudSyncPoint | null> {
    return this.data.synced.get(documentId) ?? null;
  }
  async markSynced(point: CloudSyncPoint): Promise<void> {
    this.data.synced.set(point.documentId, point);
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
        ? async () => ({
            pending: this.data.outbox,
            rejected: this.data.rejected,
            synced: kind === 'draft' ? this.data.draftSynced : (this.data.synced.get(documentId) ?? null),
          })
        : null,
    );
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
