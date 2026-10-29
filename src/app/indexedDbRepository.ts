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

// The new scoped schema is created separately. There is no user data in the earlier schema yet,
// so there is deliberately neither an implicit transfer of device data into an account nor a
// migration.
const DB_NAME = 'stereometry-documents-scoped';
/** 2 — the `rejected` store (the «not sent» list) and `sync` (the library cursor). */
const DB_VERSION = 3;
const DRAFT_KEY = 'current';
/**
 * A draft this version could not read waits under its own key in the same store: the
 * keyPath is `['scope', 'key']`, so a second kind of row needs neither a new store nor a
 * schema version.
 */
const UNREADABLE_PREFIX = 'unreadable:';

function unreadableKey(documentId: string): string {
  return `${UNREADABLE_PREFIX}${documentId}`;
}

function unreadableRange(scope: PersistenceScope): IDBKeyRange {
  return IDBKeyRange.bound([scope, UNREADABLE_PREFIX], [scope, `${UNREADABLE_PREFIX}￿`]);
}

type StoredDraft = { scope: PersistenceScope; key: string; value: DocumentEnvelope<unknown>; synced?: CloudSyncPoint };
type StoredUnreadable = { scope: PersistenceScope; key: string; value: DocumentEnvelope<unknown>; shelvedAt: string };
type StoredDraftHistory = { scope: PersistenceScope; key: string; value: DraftHistoryRecord };
type StoredRecovery = DocumentEnvelope<unknown> & { scope: PersistenceScope; recoveryId: string };
type StoredOutbox = OutboxOperation<DocumentEnvelope<unknown>> & { scope: PersistenceScope };
type StoredRejected = RejectedOperation & { scope: PersistenceScope };
type StoredCursor = { scope: PersistenceScope; seq: number };
/**
 * `titleKey` — the uniqueness index, `synced` — the row state confirmed by the cloud. Both
 * fields are derived and local: they are not part of the document or the envelope and do not
 * leave the device.
 */
type StoredScene = DocumentEnvelope<unknown> & { scope: PersistenceScope; titleKey: string; synced?: CloudSyncPoint };

function toStoredScene(scope: PersistenceScope, envelope: DocumentEnvelope, synced?: CloudSyncPoint): StoredScene {
  return { ...storedEnvelope(envelope), scope, titleKey: storedTitleKey(envelope), ...(synced === undefined ? {} : { synced }) };
}

function fromStoredScene(scene: StoredScene | DocumentEnvelope<unknown>): DocumentEnvelope<unknown> {
  const { scope: _scope, titleKey: _titleKey, synced: _synced, ...envelope } = scene as StoredScene;
  return envelope;
}

function fromStoredRecovery(recovery: StoredRecovery): DocumentEnvelope<unknown> {
  const { scope: _scope, recoveryId: _recoveryId, ...envelope } = recovery;
  return envelope;
}

function recoveryKey(envelope: DocumentEnvelope<unknown>): string {
  return `${envelope.updatedAt}:${envelope.documentId}:${envelope.revision}`;
}

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error ?? new Error(tr('Ошибка IndexedDB')));
  });
}

/**
 * A transaction whose end can be joined.
 *
 * Handlers are installed immediately when the transaction is created, not after the reads: the
 * browser completes a transaction by itself as soon as it has no requests left, and a handler
 * installed after that will never be called. The promise is then never fulfilled — the record
 * is on disk, while the code that waits for it stands forever. So creating the transaction and
 * waiting for its end are one action.
 */
function openTransaction(
  db: IDBDatabase,
  stores: string | string[],
  mode: IDBTransactionMode,
): { tx: IDBTransaction; done: Promise<void> } {
  const tx = db.transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error(tr('Транзакция IndexedDB отменена')));
    tx.onerror = () => reject(tx.error ?? new Error(tr('Ошибка транзакции IndexedDB')));
  });
  return { tx, done };
}

/** Puts a document on the recovery shelf by the rules of `planRecoveryShelving`. */
async function shelveRecovery(store: IDBObjectStore, scope: PersistenceScope, envelope: DocumentEnvelope<unknown>): Promise<void> {
  const scoped = (await request(store.getAll() as IDBRequest<StoredRecovery[]>)).filter((item) => item.scope === scope);
  const plan = planRecoveryShelving(scoped, envelope);
  if (!plan) return;
  for (const stale of plan.remove) store.delete([scope, stale.recoveryId]);
  if (plan.saved) store.put({ ...storedEnvelope(plan.saved), scope, recoveryId: recoveryKey(plan.saved) } satisfies StoredRecovery);
}

/**
 * A draft the parser refused is put aside the moment it is read.
 *
 * The draft is one row, and autosave writes over it. Nothing waits for the teacher to touch
 * anything: a clean document opens, the autosave timer fires a fraction of a second later, and
 * the row that could not be read is gone — while the notice on screen is still promising it is
 * safe. So the copy is taken inside the reading transaction, before anything else can reach
 * that row. The autosave path itself is left alone: saving the old work must not cost the
 * teacher the new.
 */
async function shelveUnreadableDraft(
  store: IDBObjectStore,
  scope: PersistenceScope,
  envelope: DocumentEnvelope<unknown>,
  now: string,
): Promise<void> {
  const rows = await request(store.getAll(unreadableRange(scope)) as IDBRequest<StoredUnreadable[]>);
  const shelved = rows.map((row) => ({ row, envelope: row.value, shelvedAt: row.shelvedAt }));
  const plan = planUnreadableShelving(shelved, { envelope, shelvedAt: now });
  if (!plan) return;
  store.put({ scope, key: unreadableKey(envelope.documentId), value: storedEnvelope(envelope), shelvedAt: now } satisfies StoredUnreadable);
  for (const extra of plan.remove) store.delete([scope, extra.row.key]);
}

/** Queues an operation; a draft operation first replaces the draft operation already queued. */
async function queue(outbox: IDBObjectStore, scope: PersistenceScope, operation: NewOutboxOperation): Promise<void> {
  if (operation.operation === 'put-draft') {
    const all = await request(outbox.getAll() as IDBRequest<StoredOutbox[]>);
    for (const queued of all) {
      if (queued.scope === scope && isSupersededByDraft(queued)) outbox.delete(queued.id);
    }
  }
  outbox.add({ scope, ...encodeOutboxOperation(operation) });
}

export class IndexedDbSceneRepository implements SceneRepository {
  private database: Promise<IDBDatabase> | null = null;

  constructor(
    readonly scope: PersistenceScope,
    private readonly factory: IDBFactory = indexedDB,
  ) {}

  private open(): Promise<IDBDatabase> {
    if (this.database) return this.database;
    this.database = new Promise((resolve, reject) => {
      const opening = this.factory.open(DB_NAME, DB_VERSION);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        if (!db.objectStoreNames.contains('draft')) db.createObjectStore('draft', { keyPath: ['scope', 'key'] });
        if (!db.objectStoreNames.contains('draftHistory')) db.createObjectStore('draftHistory', { keyPath: ['scope', 'key'] });
        if (!db.objectStoreNames.contains('scenes')) {
          const scenes = db.createObjectStore('scenes', { keyPath: ['scope', 'documentId'] });
          scenes.createIndex('scopeTitleKey', ['scope', 'titleKey'], { unique: true });
        }
        if (!db.objectStoreNames.contains('recovery')) {
          db.createObjectStore('recovery', { keyPath: ['scope', 'recoveryId'] });
        }
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('rejected')) db.createObjectStore('rejected', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('sync')) db.createObjectStore('sync', { keyPath: 'scope' });
      };
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error ?? new Error(tr('IndexedDB недоступна')));
    });
    return this.database;
  }

  private get isAccount(): boolean {
    return isAccountPersistenceScope(this.scope);
  }

  /**
   * The read is `readwrite` because it may have to rescue what it just read. A storage
   * that cannot take the copy fails the read, and a failed read stops autosave — so the
   * row survives a full disk instead of being overwritten by the work that follows it.
   */
  async getDraft(): Promise<ReadDocumentEnvelope | null> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'draft', 'readwrite');
    const store = tx.objectStore('draft');
    const stored = await request(store.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    const checked = checkFormat(stored?.value ?? null);
    if (stored && checked?.incompatible) {
      await shelveUnreadableDraft(store, this.scope, stored.value, new Date().toISOString());
    }
    await done;
    return checked;
  }

  async listUnreadableDrafts(): Promise<ReadDocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readonly');
    const all = await request(tx.objectStore('draft').getAll(unreadableRange(this.scope)) as IDBRequest<StoredUnreadable[]>);
    const shelved: ShelvedUnreadable[] = all.map((row) => ({ envelope: row.value, shelvedAt: row.shelvedAt }));
    return shelved.sort(unreadableOrder).map((item) => ({ ...item.envelope, incompatible: true as const }));
  }

  async discardUnreadableDraft(documentId: string): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'draft', 'readwrite');
    tx.objectStore('draft').delete([this.scope, unreadableKey(documentId)]);
    await done;
  }

  async getDraftHistory(): Promise<DraftHistoryRecord | null> {
    const db = await this.open();
    const tx = db.transaction('draftHistory', 'readonly');
    const stored = await request(tx.objectStore('draftHistory').get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraftHistory | undefined>);
    return stored?.value ?? null;
  }

  async saveDraftHistory(history: DraftHistoryRecord): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'draftHistory', 'readwrite');
    tx.objectStore('draftHistory').put({ scope: this.scope, key: DRAFT_KEY, value: history } satisfies StoredDraftHistory);
    await done;
  }

  async saveDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, this.isAccount ? ['draft', 'outbox'] : ['draft'], 'readwrite');
    const store = tx.objectStore('draft');
    const current = await request(store.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    const envelope = envelopeDocument(document, current?.value);
    store.put({
      scope: this.scope,
      key: DRAFT_KEY,
      value: storedEnvelope(envelope),
      synced: current?.synced,
    } satisfies StoredDraft);
    if (this.isAccount) await queue(tx.objectStore('outbox'), this.scope, putDraftOperation(envelope));
    await done;
    return envelope;
  }

  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, this.isAccount ? ['draft', 'recovery', 'outbox'] : ['draft', 'recovery'], 'readwrite');
    const drafts = tx.objectStore('draft');
    const recovery = tx.objectStore('recovery');
    const current = await request(drafts.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    if (current) await shelveRecovery(recovery, this.scope, current.value);
    const envelope = envelopeDocument(document);
    // The confirmed point belongs to the **row** of the cloud draft, not to the document in it:
    // opening another document replaces the content of the same row with one write and one `seq`
    // shift. Resetting it here would declare one's own edit someone else's.
    drafts.put({
      scope: this.scope,
      key: DRAFT_KEY,
      value: storedEnvelope(envelope),
      synced: current?.synced,
    } satisfies StoredDraft);
    if (this.isAccount) await queue(tx.objectStore('outbox'), this.scope, putDraftOperation(envelope));
    await done;
    return envelope;
  }

  async getScene(documentId: string): Promise<ReadDocumentEnvelope | null> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    return checkFormat(scene ? fromStoredScene(scene) : null);
  }

  async findSceneByTitle(title: string): Promise<ReadDocumentEnvelope | null> {
    const key = sceneTitleKey(title);
    if (!key) return null;
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(
      tx.objectStore('scenes').index('scopeTitleKey').get([this.scope, key]) as IDBRequest<StoredScene | undefined>,
    );
    return checkFormat(scene ? fromStoredScene(scene) : null);
  }

  async suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix = false): Promise<string> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const all = await request(tx.objectStore('scenes').getAll() as IDBRequest<StoredScene[]>);
    const scoped = all.filter((item) => item.scope === this.scope).map(fromStoredScene);
    return nextUniqueTitle(title, usedTitleKeys(scoped, excludeDocumentId), forceSuffix);
  }

  async saveScene(
    document: DocumentState,
    expectedRevision: number | null,
    overwrite?: SceneOverwriteToken,
    /** Automatic import and recovery retain empty titles; ordinary Save requires a name. */
    options?: { preserveGeneratedTitle: boolean },
  ): Promise<DocumentEnvelope> {
    const title = cleanSceneTitle(document.scene.title);
    if (!title && !options?.preserveGeneratedTitle) throw new Error(tr('Введите название задачи'));
    const titledDocument = title === document.scene.title ? document : { ...document, scene: { ...document.scene, title } };
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['scenes', 'outbox'], 'readwrite');
    const scenes = tx.objectStore('scenes');
    const current = await request(scenes.get([this.scope, document.documentId]) as IDBRequest<StoredScene | undefined>);
    const match = title
      ? await request(scenes.index('scopeTitleKey').get([this.scope, sceneTitleKey(title)]) as IDBRequest<StoredScene | undefined>)
      : undefined;
    // An abort rejects `done`, which nobody awaits past this point; the caller gets the thrown error.
    void done.catch(() => undefined);
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) {
      tx.abort();
      throw new RevisionConflictError();
    }
    if (match && match.documentId !== document.documentId) {
      if (!overwrite || overwrite.documentId !== match.documentId || overwrite.revision !== match.revision) {
        tx.abort();
        throw new SceneTitleConflictError(checkFormat(fromStoredScene(match)));
      }
      scenes.delete([this.scope, match.documentId]);
      if (this.isAccount) await queue(tx.objectStore('outbox'), this.scope, deleteOperation(match.documentId, match.synced?.seq ?? null));
    }
    const envelope = envelopeDocument(titledDocument, current ? fromStoredScene(current) : undefined);
    // A local edit advances the document but not the row state confirmed by cloud. Keep
    // that common ancestor alongside the new envelope: its `seq` is the precondition the
    // next upload must present, and losing it would turn the upload into a blind overwrite.
    scenes.put(toStoredScene(this.scope, envelope, current?.synced));
    if (this.isAccount) await queue(tx.objectStore('outbox'), this.scope, putOperation(envelope));
    await done;
    return envelope;
  }

  async deleteScene(documentId: string): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['scenes', 'outbox'], 'readwrite');
    const scenes = tx.objectStore('scenes');
    const current = await request(scenes.get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    scenes.delete([this.scope, documentId]);
    if (this.isAccount) await queue(tx.objectStore('outbox'), this.scope, deleteOperation(documentId, current?.synced?.seq ?? null));
    await done;
  }

  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readonly');
    const all = await request(tx.objectStore('outbox').getAll() as IDBRequest<StoredOutbox[]>);
    return firstOperations(
      all.filter((item) => item.scope === this.scope),
      limit,
    ).map(readOutboxOperation);
  }

  async completeOperation(id: number): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'outbox', 'readwrite');
    tx.objectStore('outbox').delete(id);
    await done;
  }

  async markOperationFailed(id: number, error: string): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    const operation = await request(store.get(id) as IDBRequest<StoredOutbox | undefined>);
    if (operation && operation.scope === this.scope) store.put({ ...operation, lastError: error });
    await done;
  }

  async rejectOperation(id: number, reason: string, code?: string, locale?: AppLocale): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['outbox', 'rejected'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const operation = await request(outbox.get(id) as IDBRequest<StoredOutbox | undefined>);
    if (operation && operation.scope === this.scope) {
      // Taking off the queue and recording the reason are one transaction: the operation must
      // neither vanish silently nor be left jamming the queue.
      outbox.delete(id);
      tx.objectStore('rejected').add({ scope: this.scope, ...rejectedEntry(operation, reason, code, locale) });
    }
    await done;
  }

  async listRejectedOperations(): Promise<RejectedOperation[]> {
    const db = await this.open();
    const tx = db.transaction('rejected', 'readonly');
    const all = await request(tx.objectStore('rejected').getAll() as IDBRequest<StoredRejected[]>);
    return all
      .filter((item) => item.scope === this.scope)
      .sort((a, b) => a.id - b.id)
      .map(({ scope: _scope, ...entry }) => entry);
  }

  async retryRejectedOperation(id: number): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['rejected', 'outbox', 'scenes', 'draft'], 'readwrite');
    const rejected = tx.objectStore('rejected');
    const entry = await request(rejected.get(id) as IDBRequest<StoredRejected | undefined>);
    if (!entry || entry.scope !== this.scope) {
      await done;
      return;
    }
    rejected.delete(id);
    const draft = await request(tx.objectStore('draft').get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    const scene = await request(tx.objectStore('scenes').get([this.scope, entry.documentId]) as IDBRequest<StoredScene | undefined>);
    const operation = retryOperation(entry, {
      draft: checkFormat(draft?.value ?? null),
      scene: checkFormat(scene ? fromStoredScene(scene) : null),
    });
    if (operation) await queue(tx.objectStore('outbox'), this.scope, operation);
    await done;
  }

  async pendingDocumentIds(): Promise<Set<string>> {
    const all = await this.pendingOperations(Number.MAX_SAFE_INTEGER);
    return new Set(all.filter((item) => item.operation !== 'put-draft').map((item) => item.documentId));
  }

  async acceptRemoteScene(envelope: DocumentEnvelope, seq: number): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'scenes', 'readwrite');
    tx.objectStore('scenes').put(
      toStoredScene(this.scope, envelope, {
        documentId: envelope.documentId,
        revision: envelope.revision,
        seq,
      }),
    );
    await done;
  }

  async removeRemoteScene(documentId: string): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'scenes', 'readwrite');
    tx.objectStore('scenes').delete([this.scope, documentId]);
    await done;
  }

  async acceptRemoteDraft(envelope: DocumentEnvelope, seq: number): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'draft', 'readwrite');
    const synced: CloudSyncPoint = { documentId: envelope.documentId, revision: envelope.revision, seq };
    tx.objectStore('draft').put({
      scope: this.scope,
      key: DRAFT_KEY,
      value: storedEnvelope(envelope),
      synced,
    } satisfies StoredDraft);
    await done;
  }

  async preserveDraftRecovery(envelope: ReadDocumentEnvelope): Promise<void> {
    await this.preserveRecovery(envelope);
  }

  async preserveSceneRecovery(envelope: ReadDocumentEnvelope): Promise<void> {
    await this.preserveRecovery(envelope);
  }

  /** Recovery is a shared shelf: a deleted draft branch and a scene are equal. */
  private async preserveRecovery(envelope: ReadDocumentEnvelope): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'recovery', 'readwrite');
    await shelveRecovery(tx.objectStore('recovery'), this.scope, envelope);
    await done;
  }

  async draftSyncedPoint(): Promise<CloudSyncPoint | null> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readonly');
    const draft = await request(tx.objectStore('draft').get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    return draft?.synced ?? null;
  }

  async markDraftSynced(point: CloudSyncPoint): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'draft', 'readwrite');
    const store = tx.objectStore('draft');
    const draft = await request(store.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    if (draft) store.put({ ...draft, synced: point });
    await done;
  }

  async syncedPoint(documentId: string): Promise<CloudSyncPoint | null> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    return scene?.synced ?? null;
  }

  async markSynced(point: CloudSyncPoint): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'scenes', 'readwrite');
    const store = tx.objectStore('scenes');
    const scene = await request(store.get([this.scope, point.documentId]) as IDBRequest<StoredScene | undefined>);
    if (scene) store.put({ ...scene, synced: point });
    await done;
  }

  async cloudCursor(): Promise<number> {
    const db = await this.open();
    const tx = db.transaction('sync', 'readonly');
    const stored = await request(tx.objectStore('sync').get(this.scope) as IDBRequest<StoredCursor | undefined>);
    return stored?.seq ?? 0;
  }

  async setCloudCursor(seq: number): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'sync', 'readwrite');
    tx.objectStore('sync').put({ scope: this.scope, seq } satisfies StoredCursor);
    await done;
  }

  async documentDurability(kind: DurableKind, documentId: string, revision: number): Promise<DocumentDurability | null> {
    const current = kind === 'draft' ? await this.getDraft() : await this.getScene(documentId);
    return resolveDurability(
      kind,
      documentId,
      revision,
      current,
      this.isAccount
        ? async () => ({
            pending: await this.pendingOperations(Number.MAX_SAFE_INTEGER),
            rejected: await this.listRejectedOperations(),
            synced: kind === 'draft' ? await this.draftSyncedPoint() : await this.syncedPoint(documentId),
          })
        : null,
    );
  }

  async listAllScenes(): Promise<ReadDocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const range = IDBKeyRange.bound([this.scope], [this.scope, []]);
    const stored = await request(tx.objectStore('scenes').getAll(range) as IDBRequest<StoredScene[]>);
    return stored.map((scene) => checkFormat(fromStoredScene(scene))!).sort(byRecency);
  }

  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    return pageOf(await this.listAllScenes(), cursor, limit);
  }

  async listRecovery(limit = 5): Promise<ReadDocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('recovery', 'readonly');
    const all = (await request(tx.objectStore('recovery').getAll() as IDBRequest<StoredRecovery[]>)).filter(
      (item) => item.scope === this.scope,
    );
    return recoveryView(all.map(fromStoredRecovery), limit).map((item) => checkFormat(item)!);
  }

  async storageUsage(): Promise<StorageUsage | null> {
    if (!navigator.storage?.estimate) return null;
    const estimate = await navigator.storage.estimate();
    if (!estimate.quota) return null;
    const usage = estimate.usage ?? 0;
    const ratio = usage / estimate.quota;
    return { usage, quota: estimate.quota, ratio, warning: ratio >= 0.8 };
  }
}

export function createSceneRepository(scope: PersistenceScope): SceneRepository {
  return new IndexedDbSceneRepository(scope);
}
