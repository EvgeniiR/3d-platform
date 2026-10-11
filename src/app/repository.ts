import { tr } from '../i18n/messages';
import type { AppLocale } from '../i18n/locale';
import { copyDocument, envelopeDocument, type DocumentEnvelope, type DocumentState } from './document';
import type { DraftHistoryRecord } from './history';
import { validateDocumentState } from './persist';

/**
 * The check at the read boundary.
 *
 * The storage outlives the format: a record made by an earlier version lies in it as is.
 * Applying it silently is impossible — the result would be a task the user never saved.
 * Deleting it is impossible too: it is their work. So the record is returned with a mark.
 */
/**
 * Storage outlives the format, so every record is read through the parser rather than
 * trusted. What comes back is the parsed document, not the stored bytes: a record of an
 * older version is migrated on the way in (`parseDocument`), and handing the caller the
 * raw payload would hand it the shape the current app no longer speaks. A record the
 * parser cannot read at all stays visible and marked, to be exported as a file.
 */
function checkFormat(envelope: DocumentEnvelope | null): DocumentEnvelope | null {
  if (!envelope) return null;
  const document = validateDocumentState(envelope.payload);
  return document ? { ...envelope, payload: document } : { ...envelope, incompatible: true };
}

export interface ScenePage {
  items: DocumentEnvelope[];
  cursor: string | null;
}

export interface StorageUsage {
  usage: number;
  quota: number;
  ratio: number;
  warning: boolean;
}

export class RevisionConflictError extends Error {
  constructor() {
    super(tr("Задача была изменена в другой вкладке"));
    this.name = 'RevisionConflictError';
  }
}

export interface SceneOverwriteToken {
  documentId: string;
  revision: number;
}

export class SceneTitleConflictError extends Error {
  constructor(readonly scene: DocumentEnvelope) {
    super(tr("Задача «{{0}}» уже существует", [scene.title]));
    this.name = 'SceneTitleConflictError';
  }
}

export function cleanSceneTitle(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * The uniqueness key of a title.
 *
 * Case folding is deliberately locale-independent: `toLocaleLowerCase('ru-RU')` would mean
 * that the same title is unique for one user and repeats for another — and the key is also
 * stored (an index here, a lock document in the cloud), so the rule can no longer be changed
 * retroactively. `toLowerCase` is the Unicode rule common to all, identical in any browser and
 * in any interface language.
 */
export function sceneTitleKey(title: string): string {
  return cleanSceneTitle(title).toLowerCase();
}

function nextUniqueTitle(baseTitle: string, usedKeys: ReadonlySet<string>, forceSuffix = false): string {
  const base = cleanSceneTitle(baseTitle) || tr("Без названия");
  if (!forceSuffix && !usedKeys.has(sceneTitleKey(base))) return base;
  let suffix = 2;
  while (usedKeys.has(sceneTitleKey(`${base} (${suffix})`))) suffix += 1;
  return `${base} (${suffix})`;
}

/**
 * The queue of outgoing changes.
 *
 * A write to the cloud cannot be part of the same action as a write to disk: the network may
 * be absent, and the teacher's work must not wait. So every save and delete of a named scene
 * goes here in the same transaction as the scene itself — and stays here until the send is
 * confirmed. Order is kept: the queue is read in ascending key order.
 */
export type OutboxOperation = (
  | { id: number; operation: 'put'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
  /**
   * A deletion carries away the row's `seq` that the cloud had confirmed at the time of the
   * deletion: by then the scene itself is already deleted locally, and there will be nowhere to
   * ask it for the write precondition. Without it, sending the deletion would present "has not
   * seen the row" and run into a conflict out of nowhere.
   */
  | { id: number; operation: 'delete'; documentId: string; seq: number | null; createdAt: string }
  | { id: number; operation: 'put-draft'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
) & { lastError?: string };

/**
 * What the cloud confirmed for a row: its `seq` — the precondition of the next write
 * (`If-Match`) — and which revision of which document lies in that row.
 *
 * `seq` took the place of the confirmed revision as the arbiter of divergence: from a common
 * ancestor both sides give the same revision number, while `seq` is moved only by a write. The
 * revision remained a property of the document and is stored alongside for exactly one thing:
 * to show whether the **currently open** revision has arrived (`documentDurability`), not the
 * row in general.
 */
export interface CloudSyncPoint {
  documentId: string;
  revision: number;
  seq: number;
}

export type DurableKind = 'draft' | 'scene';
export type DurableLocation = 'device' | 'queued' | 'synced' | 'failed';

/**
 * An operation the cloud rejected for good.
 *
 * The server refused in a way that makes a repeat of the same body give the same answer: the
 * work does not fit the limit, the quota is exhausted, the write is malformed. Keeping such an
 * operation in the queue is impossible — nothing behind it would be sent. But silently
 * discarding it is impossible too: the local copy is intact, and the teacher must see in the
 * account window exactly what did not go through and why.
 */
export interface RejectedOperation {
  id: number;
  operation: 'put' | 'delete' | 'put-draft';
  documentId: string;
  /** The revision the server rejected; a deletion has none. */
  revision: number | null;
  /** The title at the moment of rejection: work is recognised by name, not by identifier. */
  title: string;
  /** Original server text, retained for diagnosis and shown in its original language. */
  reason: string;
  /** Product errors keep their meaning when the interface language changes. */
  code?: string;
  locale?: AppLocale;
  rejectedAt: string;
}

/** The state of exactly one written revision, not of the whole cloud exchange. */
export interface DocumentDurability {
  kind: DurableKind;
  documentId: string;
  revision: number;
  location: DurableLocation;
  error: string | null;
}

export type PersistenceScope = 'device' | `account:${string}`;

export function accountPersistenceScope(uid: string): PersistenceScope {
  return `account:${uid}`;
}

export function isAccountPersistenceScope(scope: PersistenceScope): boolean {
  return scope.startsWith('account:');
}

export interface SceneRepository {
  /** Device data and each account's cache lie in non-overlapping namespaces. */
  readonly scope: PersistenceScope;
  getDraft(): Promise<DocumentEnvelope | null>;
  /** Local undo companion; it never enters envelopes, exports, recovery, or cloud. */
  getDraftHistory(): Promise<DraftHistoryRecord | null>;
  saveDraftHistory(history: DraftHistoryRecord): Promise<void>;
  saveDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /** One transaction: the current draft → recovery, the new document → draft, recovery ≤ 5. */
  replaceDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /**
   * Drafts put aside on read: this version did not open them, but did not lose them either.
   * They cannot be opened — only exported as a file or removed at the teacher's decision.
   */
  listUnreadableDrafts(): Promise<DocumentEnvelope[]>;
  discardUnreadableDraft(documentId: string): Promise<void>;
  getScene(documentId: string): Promise<DocumentEnvelope | null>;
  findSceneByTitle(title: string): Promise<DocumentEnvelope | null>;
  suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix?: boolean): Promise<string>;
  saveScene(
    document: DocumentState,
    expectedRevision: number | null,
    overwrite?: SceneOverwriteToken,
    /** Automatic import and recovery retain empty titles; ordinary Save requires a name. */
    options?: { preserveGeneratedTitle: boolean },
  ): Promise<DocumentEnvelope>;
  deleteScene(documentId: string): Promise<void>;
  listScenes(cursor?: string | null, limit?: number): Promise<ScenePage>;
  /** A complete scoped snapshot for local search; no repeated payload reads per page. */
  listAllScenes(): Promise<DocumentEnvelope[]>;
  listRecovery(limit?: number): Promise<DocumentEnvelope[]>;
  storageUsage(): Promise<StorageUsage | null>;
  /** Changes not yet sent to the cloud, in the order they appeared. */
  pendingOperations(limit?: number): Promise<OutboxOperation[]>;
  /** The send is confirmed — the record is removed from the queue. */
  completeOperation(id: number): Promise<void>;
  /** The last attempt to send exactly this operation failed. */
  markOperationFailed(id: number, error: string): Promise<void>;
  /** A permanent refusal: the operation leaves the queue for the visible «not sent» list. */
  rejectOperation(id: number, reason: string, code?: string, locale?: AppLocale): Promise<void>;
  /** What the cloud rejected for good — the work's title and the reason, for the account window. */
  listRejectedOperations(): Promise<RejectedOperation[]>;
  /**
   * «Отправить заново» (Send again). Without this action some reasons cannot be remedied: the
   * teacher freed up space, but the scene has not changed since, so no new operation will arise
   * — and the work would stay outside the cloud forever. What is queued is the current local
   * copy, not the rejected one: the queue must remain the history of what lies on disk.
   */
  retryRejectedOperation(id: number): Promise<void>;
  /** Which scenes are waiting to be sent — for the badge next to the title. */
  pendingDocumentIds(): Promise<Set<string>>;
  /** Accepting a scene from the cloud: a write without queueing, so as not to send it back. */
  acceptRemoteScene(envelope: DocumentEnvelope, seq: number): Promise<void>;
  /** A deletion accepted from the cloud does not create a reverse operation in the outbox. */
  removeRemoteScene(documentId: string): Promise<void>;
  /** The cloud draft is a separate account document, not a named scene. */
  acceptRemoteDraft(envelope: DocumentEnvelope, seq: number): Promise<void>;
  preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void>;
  /**
   * The cloud branch of a **named** scene that a local deletion caught up with. The deletion
   * is carried out — it is the teacher's decision — but someone else's edit does not vanish
   * without a trace.
   */
  preserveSceneRecovery(envelope: DocumentEnvelope): Promise<void>;
  draftSyncedPoint(): Promise<CloudSyncPoint | null>;
  markDraftSynced(point: CloudSyncPoint): Promise<void>;
  /**
   * The row whose state the cloud confirmed. The precondition of the next write is assembled
   * from its `seq`, and divergence is determined by the server: the local check of "did it
   * move there" remained an optimisation that saves a download.
   */
  syncedPoint(documentId: string): Promise<CloudSyncPoint | null>;
  markSynced(point: CloudSyncPoint): Promise<void>;
  /** The cursor of the incremental list: the last `seq` fully applied by the device. */
  cloudCursor(): Promise<number>;
  setCloudCursor(seq: number): Promise<void>;
  /** The durable state of a specific documentId+revision in the draft or a named scene. */
  documentDurability(kind: DurableKind, documentId: string, revision: number): Promise<DocumentDurability | null>;
}

/**
 * Explicitly adds a device document to the account library as an independent work.
 * The source is neither changed nor deleted; a new id and a free name rule out merging the
 * two namespaces even on a repeated transfer.
 */
export async function copyEnvelopeToAccount(
  source: DocumentEnvelope,
  target: SceneRepository,
): Promise<DocumentEnvelope> {
  if (!isAccountPersistenceScope(target.scope)) throw new Error(tr("Копию можно добавить только в аккаунт"));
  if (source.incompatible) throw new Error(tr("Задача записана в прежнем формате — сначала выгрузите её файлом"));
  const desired = cleanSceneTitle(source.title || source.payload.scene.title);
  const title = desired ? await target.suggestUniqueSceneTitle(desired) : '';
  const document = copyDocument({
    ...source.payload,
    scene: { ...source.payload.scene, title },
  }, 'user');
  return target.saveScene(document, null, undefined, { preserveGeneratedTitle: true });
}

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
const UNREADABLE_LIMIT = 5;
const OLD_LOCAL_KEY = 'coordinate-vector-platform:last';

function unreadableKey(documentId: string): string {
  return `${UNREADABLE_PREFIX}${documentId}`;
}

function unreadableRange(scope: PersistenceScope): IDBKeyRange {
  return IDBKeyRange.bound([scope, UNREADABLE_PREFIX], [scope, `${UNREADABLE_PREFIX}\uffff`]);
}

function byShelved(a: StoredUnreadable, b: StoredUnreadable): number {
  return b.shelvedAt.localeCompare(a.shelvedAt) || a.key.localeCompare(b.key);
}

type StoredDraft = { scope: PersistenceScope; key: string; value: DocumentEnvelope; synced?: CloudSyncPoint };
type StoredUnreadable = { scope: PersistenceScope; key: string; value: DocumentEnvelope; shelvedAt: string };
type StoredDraftHistory = { scope: PersistenceScope; key: string; value: DraftHistoryRecord };
type StoredRecovery = DocumentEnvelope & { scope: PersistenceScope; recoveryId: string };
type StoredOutbox = OutboxOperation & { scope: PersistenceScope };
type StoredRejected = RejectedOperation & { scope: PersistenceScope };
type StoredCursor = { scope: PersistenceScope; seq: number };
/**
 * `titleKey` — the uniqueness index, `synced` — the row state confirmed by the cloud. Both
 * fields are derived and local: they are not part of the document or the envelope and do not
 * leave the device.
 */
type StoredScene = DocumentEnvelope & { scope: PersistenceScope; titleKey: string; synced?: CloudSyncPoint };

function toStoredScene(scope: PersistenceScope, envelope: DocumentEnvelope, synced?: CloudSyncPoint): StoredScene {
  return {
    ...envelope,
    scope,
    titleKey: envelope.title ? sceneTitleKey(envelope.title) : `\u0000${envelope.documentId}`,
    ...(synced === undefined ? {} : { synced }),
  };
}

function fromStoredScene(scene: StoredScene | DocumentEnvelope): DocumentEnvelope {
  const { scope: _scope, titleKey: _titleKey, synced: _synced, ...envelope } = scene as StoredScene;
  return envelope;
}

function fromStoredRecovery(recovery: StoredRecovery): DocumentEnvelope {
  const { scope: _scope, recoveryId: _recoveryId, ...envelope } = recovery;
  return envelope;
}

/**
 * Whether this snapshot is the one its work should keep — see `shelveRecovery`.
 *
 * A shelf entry made later than the arriving snapshot already describes that work better,
 * so the arrival is dropped instead of taking a second slot beside it.
 */
function supersedesShelved(envelope: DocumentEnvelope, shelved: readonly DocumentEnvelope[]): boolean {
  return !shelved.some((item) => item.documentId === envelope.documentId && item.updatedAt.localeCompare(envelope.updatedAt) > 0);
}

function recoveryKey(envelope: DocumentEnvelope): string {
  return `${envelope.updatedAt}:${envelope.documentId}:${envelope.revision}`;
}

/**
 * Five recovery slots hold five different works, not five snapshots of one.
 *
 * Every replacement stamps a fresh `updatedAt`, so moving between two scenes used to shelve
 * the same two documents again and again under new keys: the list offered one scene several
 * times in an identical state and evicted the works that really had nowhere else to live.
 * A document now occupies a single slot holding its latest shelved state — the same rule
 * for a draft put aside on open and for a remote branch preserved by cloud exchange.
 */
async function shelveRecovery(
  store: IDBObjectStore, scope: PersistenceScope, envelope: DocumentEnvelope,
): Promise<void> {
  const scoped = (await request(store.getAll() as IDBRequest<StoredRecovery[]>)).filter((item) => item.scope === scope);
  if (!supersedesShelved(envelope, scoped)) return;
  for (const stale of scoped.filter((item) => item.documentId === envelope.documentId)) {
    store.delete([scope, stale.recoveryId]);
  }
  const saved: StoredRecovery = { ...envelope, scope, source: 'recovery', recoveryId: recoveryKey(envelope) };
  store.put(saved);
  const kept = [...scoped.filter((item) => item.documentId !== envelope.documentId), saved]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const extra of kept.slice(5)) store.delete([scope, extra.recoveryId]);
}

/**
 * A draft the parser refused is put aside the moment it is read.
 *
 * The draft is one row, and autosave writes over it. Nothing waits for the teacher to
 * touch anything: a clean document opens, the autosave timer fires a fraction of a second
 * later, and the row that could not be read is gone — while the notice on screen is still
 * promising it is safe. So the copy is taken inside the reading transaction, before
 * anything else can reach that row. The autosave path itself is left alone: saving the
 * old work must not cost the teacher the new.
 *
 * What is put aside follows the rule of the saved scenes, not the five-slot recovery
 * shelf: it appears through an event the teacher did not cause, and leaves through their
 * own «Удалить». The limit keeps the space finite. It can only be reached where a teacher
 * loses work week after week — a situation a shelf is the wrong cure for anyway.
 */
async function shelveUnreadableDraft(
  store: IDBObjectStore, scope: PersistenceScope, envelope: DocumentEnvelope, now: string,
): Promise<void> {
  const key = unreadableKey(envelope.documentId);
  // Reading the same unreadable row again neither refreshes it nor adds a second copy.
  const existing = await request(store.get([scope, key]) as IDBRequest<StoredUnreadable | undefined>);
  if (existing) return;
  store.put({ scope, key, value: envelope, shelvedAt: now } satisfies StoredUnreadable);
  const all = await request(store.getAll(unreadableRange(scope)) as IDBRequest<StoredUnreadable[]>);
  for (const extra of all.sort(byShelved).slice(UNREADABLE_LIMIT)) store.delete([scope, extra.key]);
}

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error ?? new Error(tr("Ошибка IndexedDB")));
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
    tx.onabort = () => reject(tx.error ?? new Error(tr("Транзакция IndexedDB отменена")));
    tx.onerror = () => reject(tx.error ?? new Error(tr("Ошибка транзакции IndexedDB")));
  });
  return { tx, done };
}

/**
 * The outbox needs only the last draft snapshot: intermediate autosaves are not user history.
 * Deletion and addition happen in the same transaction as the draft write, and touch only the
 * current account namespace.
 */
async function replacePendingDraftOperation(
  outbox: IDBObjectStore,
  scope: PersistenceScope,
  envelope: DocumentEnvelope,
): Promise<void> {
  const all = await request(outbox.getAll() as IDBRequest<StoredOutbox[]>);
  for (const operation of all) {
    if (operation.scope === scope && operation.operation === 'put-draft') outbox.delete(operation.id);
  }
  outbox.add({
    scope,
    operation: 'put-draft',
    documentId: envelope.documentId,
    envelope,
    createdAt: envelope.updatedAt,
  });
}

/** A rejected operation remembers the work's title: a person reads the list, not a machine. */
function toRejectedEntry(
  scope: PersistenceScope,
  operation: OutboxOperation,
  reason: string,
  code?: string,
  locale?: AppLocale,
): Omit<StoredRejected, 'id'> {
  return {
    scope,
    operation: operation.operation,
    documentId: operation.documentId,
    revision: operation.operation === 'delete' ? null : operation.envelope.revision,
    title: operation.operation === 'delete' ? '' : operation.envelope.title,
    reason,
    ...(code ? { code } : {}),
    ...(locale ? { locale } : {}),
    rejectedAt: new Date().toISOString(),
  };
}

function findRejection(
  rejected: readonly RejectedOperation[],
  kind: DurableKind,
  documentId: string,
  revision: number,
): RejectedOperation | undefined {
  const operation = kind === 'draft' ? 'put-draft' : 'put';
  return rejected.find((item) =>
    item.operation === operation && item.documentId === documentId && item.revision === revision);
}

/** A revision has arrived only if the cloud confirmed it for exactly this document. */
function isSyncedPoint(point: CloudSyncPoint | null, documentId: string, revision: number): boolean {
  return point !== null && point.documentId === documentId && point.revision === revision;
}

export class IndexedDbSceneRepository implements SceneRepository {
  private database: Promise<IDBDatabase> | null = null;

  constructor(readonly scope: PersistenceScope, private readonly factory: IDBFactory = indexedDB) {}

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
      opening.onsuccess = () => {
        try { localStorage.removeItem(OLD_LOCAL_KEY); } catch { /* storage can be unavailable */ }
        resolve(opening.result);
      };
      opening.onerror = () => reject(opening.error ?? new Error(tr("IndexedDB недоступна")));
    });
    return this.database;
  }

  /**
   * The read is `readwrite` because it may have to rescue what it just read. A storage
   * that cannot take the copy fails the read, and a failed read stops autosave — so the
   * row survives a full disk instead of being overwritten by the work that follows it.
   */
  async getDraft(): Promise<DocumentEnvelope | null> {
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

  async listUnreadableDrafts(): Promise<DocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readonly');
    const all = await request(tx.objectStore('draft').getAll(unreadableRange(this.scope)) as IDBRequest<StoredUnreadable[]>);
    return all.sort(byShelved).map((item) => ({ ...item.value, incompatible: true as const }));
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
    const stores = isAccountPersistenceScope(this.scope) ? ['draft', 'outbox'] : ['draft'];
    const { tx, done } = openTransaction(db, stores, 'readwrite');
    const store = tx.objectStore('draft');
    const current = await request(store.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    const envelope = envelopeDocument(document, current?.value);
    store.put({ scope: this.scope, key: DRAFT_KEY, value: envelope, synced: current?.synced } satisfies StoredDraft);
    if (isAccountPersistenceScope(this.scope)) {
      await replacePendingDraftOperation(tx.objectStore('outbox'), this.scope, envelope);
    }
    await done;
    return envelope;
  }

  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const stores = isAccountPersistenceScope(this.scope) ? ['draft', 'recovery', 'outbox'] : ['draft', 'recovery'];
    const { tx, done } = openTransaction(db, stores, 'readwrite');
    const drafts = tx.objectStore('draft');
    const recovery = tx.objectStore('recovery');
    const current = await request(drafts.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    if (current) await shelveRecovery(recovery, this.scope, current.value);
    const envelope = envelopeDocument(document);
    // The confirmed point belongs to the **row** of the cloud draft, not to the document in it:
    // opening another document replaces the content of the same row with one write and one `seq`
    // shift. Resetting it here would declare one's own edit someone else's.
    drafts.put({ scope: this.scope, key: DRAFT_KEY, value: envelope, synced: current?.synced } satisfies StoredDraft);
    if (isAccountPersistenceScope(this.scope)) {
      await replacePendingDraftOperation(tx.objectStore('outbox'), this.scope, envelope);
    }
    await done;
    return envelope;
  }

  async getScene(documentId: string): Promise<DocumentEnvelope | null> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    return checkFormat(scene ? fromStoredScene(scene) : null);
  }

  async findSceneByTitle(title: string): Promise<DocumentEnvelope | null> {
    const key = sceneTitleKey(title);
    if (!key) return null;
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').index('scopeTitleKey').get([this.scope, key]) as IDBRequest<StoredScene | undefined>);
    return scene ? fromStoredScene(scene) : null;
  }

  async suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix = false): Promise<string> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const all = await request(tx.objectStore('scenes').getAll() as IDBRequest<StoredScene[]>);
    const used = new Set(all.filter((item) => item.scope === this.scope && item.documentId !== excludeDocumentId).map((item) => item.titleKey));
    return nextUniqueTitle(title, used, forceSuffix);
  }

  async saveScene(
    document: DocumentState,
    expectedRevision: number | null,
    overwrite?: SceneOverwriteToken,
    /** Automatic import and recovery retain empty titles; ordinary Save requires a name. */
    options?: { preserveGeneratedTitle: boolean },
  ): Promise<DocumentEnvelope> {
    const title = cleanSceneTitle(document.scene.title);
    if (!title && !options?.preserveGeneratedTitle) throw new Error(tr("Введите название задачи"));
    const titledDocument = title === document.scene.title
      ? document
      : { ...document, scene: { ...document.scene, title } };
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['scenes', 'outbox'], 'readwrite');
    const scenes = tx.objectStore('scenes');
    const current = await request(scenes.get([this.scope, document.documentId]) as IDBRequest<StoredScene | undefined>);
    const match = title ? await request(scenes.index('scopeTitleKey').get([this.scope, sceneTitleKey(title)]) as IDBRequest<StoredScene | undefined>) : undefined;
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) {
      tx.abort();
      throw new RevisionConflictError();
    }
    if (match && match.documentId !== document.documentId) {
      if (!overwrite || overwrite.documentId !== match.documentId || overwrite.revision !== match.revision) {
        tx.abort();
        throw new SceneTitleConflictError(fromStoredScene(match));
      }
      scenes.delete([this.scope, match.documentId]);
      if (isAccountPersistenceScope(this.scope)) tx.objectStore('outbox').add({ scope: this.scope, operation: 'delete', documentId: match.documentId, seq: match.synced?.seq ?? null, createdAt: new Date().toISOString() });
    }
    const envelope = envelopeDocument(titledDocument, current ? fromStoredScene(current) : undefined);
    // A local edit advances the document but not the row state confirmed by cloud. Keep
    // that common ancestor alongside the new envelope: its `seq` is the precondition the
    // next upload must present, and losing it would turn the upload into a blind overwrite.
    scenes.put(toStoredScene(this.scope, envelope, current?.synced));
    if (isAccountPersistenceScope(this.scope)) tx.objectStore('outbox').add({ scope: this.scope, operation: 'put', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt });
    await done;
    return envelope;
  }

  async deleteScene(documentId: string): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['scenes', 'outbox'], 'readwrite');
    const scenes = tx.objectStore('scenes');
    const current = await request(scenes.get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    scenes.delete([this.scope, documentId]);
    if (isAccountPersistenceScope(this.scope)) tx.objectStore('outbox').add({ scope: this.scope, operation: 'delete', documentId, seq: current?.synced?.seq ?? null, createdAt: new Date().toISOString() });
    await done;
  }

  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readonly');
    const all = await request(tx.objectStore('outbox').getAll() as IDBRequest<StoredOutbox[]>);
    return all.filter((item) => item.scope === this.scope).sort((a, b) => a.id - b.id).slice(0, Math.max(1, limit));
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
      tx.objectStore('rejected').add(toRejectedEntry(this.scope, operation, reason, code, locale));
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
    if (entry.operation === 'delete') {
      tx.objectStore('outbox').add({ scope: this.scope, operation: 'delete', documentId: entry.documentId, seq: null, createdAt: new Date().toISOString() });
    } else if (entry.operation === 'put-draft') {
      const draft = await request(tx.objectStore('draft').get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
      if (draft) await replacePendingDraftOperation(tx.objectStore('outbox'), this.scope, draft.value);
    } else {
      const scene = await request(tx.objectStore('scenes').get([this.scope, entry.documentId]) as IDBRequest<StoredScene | undefined>);
      // The work may no longer exist: it was deleted after the refusal. Then there is nothing
      // to send, and the record leaves the list anyway — it no longer says anything.
      if (scene) tx.objectStore('outbox').add({ scope: this.scope, operation: 'put', documentId: scene.documentId, envelope: fromStoredScene(scene), createdAt: new Date().toISOString() });
    }
    await done;
  }

  async pendingDocumentIds(): Promise<Set<string>> {
    const all = await this.pendingOperations(Number.MAX_SAFE_INTEGER);
    return new Set(all.filter((item) => item.operation !== 'put-draft').map((item) => item.documentId));
  }

  async acceptRemoteScene(envelope: DocumentEnvelope, seq: number): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, 'scenes', 'readwrite');
    tx.objectStore('scenes').put(toStoredScene(this.scope, envelope, {
      documentId: envelope.documentId,
      revision: envelope.revision,
      seq,
    }));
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
    tx.objectStore('draft').put({ scope: this.scope, key: DRAFT_KEY, value: envelope, synced } satisfies StoredDraft);
    await done;
  }

  async preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void> {
    await this.preserveRecovery(envelope);
  }

  async preserveSceneRecovery(envelope: DocumentEnvelope): Promise<void> {
    await this.preserveRecovery(envelope);
  }

  /** Recovery is a shared shelf of five records: a deleted draft branch and a scene are equal. */
  private async preserveRecovery(envelope: DocumentEnvelope): Promise<void> {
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
    const envelope = kind === 'draft' ? await this.getDraft() : await this.getScene(documentId);
    if (!envelope || envelope.documentId !== documentId || envelope.revision !== revision) return null;
    if (!isAccountPersistenceScope(this.scope)) {
      return { kind, documentId, revision, location: 'device', error: null };
    }
    const pending = (await this.pendingOperations(Number.MAX_SAFE_INTEGER)).find((operation) =>
      operation.documentId === documentId
      && operation.operation === (kind === 'draft' ? 'put-draft' : 'put')
      && operation.envelope.revision === revision,
    );
    if (pending) {
      return {
        kind,
        documentId,
        revision,
        location: pending.lastError ? 'failed' : 'queued',
        error: pending.lastError ?? null,
      };
    }
    const rejected = findRejection(await this.listRejectedOperations(), kind, documentId, revision);
    if (rejected) return { kind, documentId, revision, location: 'failed', error: rejected.reason };
    const synced = kind === 'draft' ? await this.draftSyncedPoint() : await this.syncedPoint(documentId);
    return { kind, documentId, revision, location: isSyncedPoint(synced, documentId, revision) ? 'synced' : 'queued', error: null };
  }

  async listAllScenes(): Promise<DocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const range = IDBKeyRange.bound([this.scope], [this.scope, []]);
    const stored = await request(tx.objectStore('scenes').getAll(range) as IDBRequest<StoredScene[]>);
    return stored.map((scene) => checkFormat(fromStoredScene(scene))!)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.documentId.localeCompare(b.documentId));
  }

  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    const all = await this.listAllScenes();
    const start = cursor ? Math.max(0, all.findIndex((item) => item.documentId === cursor) + 1) : 0;
    const items = all.slice(start, start + Math.max(1, Math.min(limit, 50)));
    return { items, cursor: start + items.length < all.length ? items.at(-1)?.documentId ?? null : null };
  }

  async listRecovery(limit = 5): Promise<DocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('recovery', 'readonly');
    const all = (await request(tx.objectStore('recovery').getAll() as IDBRequest<StoredRecovery[]>)).filter((item) => item.scope === this.scope);
    return all
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.min(5, limit))
      .map((item) => checkFormat(fromStoredRecovery(item))!);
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

/** A deterministic adapter of the same contract for unit tests of the lifecycle and quota errors. */
interface MemoryNamespace {
  draft: DocumentEnvelope | null;
  draftHistory: DraftHistoryRecord | null;
  draftSynced: CloudSyncPoint | null;
  scenes: Map<string, DocumentEnvelope>;
  recovery: DocumentEnvelope[];
  unreadable: DocumentEnvelope[];
  outbox: OutboxOperation[];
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

  private writable(): void {
    if (this.options.failWrites) throw new DOMException('Quota exceeded', 'QuotaExceededError');
  }

  async getDraft(): Promise<DocumentEnvelope | null> {
    const draft = this.data.draft;
    const checked = checkFormat(draft);
    if (draft && checked?.incompatible && !this.data.unreadable.some((item) => item.documentId === draft.documentId)) {
      this.data.unreadable = [draft, ...this.data.unreadable].slice(0, UNREADABLE_LIMIT);
    }
    return checked;
  }
  async listUnreadableDrafts(): Promise<DocumentEnvelope[]> {
    return this.data.unreadable.map((item) => ({ ...item, incompatible: true as const }));
  }
  async discardUnreadableDraft(documentId: string): Promise<void> {
    this.data.unreadable = this.data.unreadable.filter((item) => item.documentId !== documentId);
  }
  async getDraftHistory(): Promise<DraftHistoryRecord | null> { return this.data.draftHistory; }
  async saveDraftHistory(history: DraftHistoryRecord): Promise<void> {
    this.writable();
    this.data.draftHistory = structuredClone(history);
  }
  async saveDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    this.data.draft = envelopeDocument(document, this.data.draft ?? undefined);
    if (isAccountPersistenceScope(this.scope)) {
      this.data.outbox = this.data.outbox.filter((operation) => operation.operation !== 'put-draft');
      this.enqueue({ operation: 'put-draft', documentId: this.data.draft.documentId, envelope: this.data.draft, createdAt: this.data.draft.updatedAt });
    }
    return this.data.draft;
  }
  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    if (this.data.draft) this.shelve(this.data.draft);
    this.data.draft = envelopeDocument(document);
    // `draftSynced` describes the row of the cloud draft, and replacing it with another
    // document's content is an ordinary write to the same row; there is nothing to reset.
    if (isAccountPersistenceScope(this.scope)) {
      this.data.outbox = this.data.outbox.filter((operation) => operation.operation !== 'put-draft');
      this.enqueue({ operation: 'put-draft', documentId: this.data.draft.documentId, envelope: this.data.draft, createdAt: this.data.draft.updatedAt });
    }
    return this.data.draft;
  }
  async getScene(documentId: string): Promise<DocumentEnvelope | null> { return checkFormat(this.data.scenes.get(documentId) ?? null); }
  async findSceneByTitle(title: string): Promise<DocumentEnvelope | null> {
    const key = sceneTitleKey(title);
    return [...this.data.scenes.values()].find((item) => sceneTitleKey(item.title) === key) ?? null;
  }
  async suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix = false): Promise<string> {
    const used = new Set(
      [...this.data.scenes.values()]
        .filter((item) => item.documentId !== excludeDocumentId)
        .map((item) => sceneTitleKey(item.title)),
    );
    return nextUniqueTitle(title, used, forceSuffix);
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
    if (!title && !options?.preserveGeneratedTitle) throw new Error(tr("Введите название задачи"));
    const titledDocument = title === document.scene.title
      ? document
      : { ...document, scene: { ...document.scene, title } };
    const current = this.data.scenes.get(document.documentId);
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) throw new RevisionConflictError();
    const match = [...this.data.scenes.values()].find(
      (item) => Boolean(title) && item.documentId !== document.documentId && sceneTitleKey(item.title) === sceneTitleKey(title),
    );
    if (match) {
      if (!overwrite || overwrite.documentId !== match.documentId || overwrite.revision !== match.revision) {
        throw new SceneTitleConflictError(match);
      }
      this.data.scenes.delete(match.documentId);
      if (isAccountPersistenceScope(this.scope)) this.enqueue({ operation: 'delete', documentId: match.documentId, seq: this.data.synced.get(match.documentId)?.seq ?? null, createdAt: new Date().toISOString() });
    }
    const envelope = envelopeDocument(titledDocument, current);
    this.data.scenes.set(document.documentId, envelope);
    if (isAccountPersistenceScope(this.scope)) this.enqueue({ operation: 'put', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt });
    return envelope;
  }
  async deleteScene(documentId: string): Promise<void> {
    this.writable();
    const synced = this.data.synced.get(documentId) ?? null;
    this.data.scenes.delete(documentId);
    if (isAccountPersistenceScope(this.scope)) this.enqueue({ operation: 'delete', documentId, seq: synced?.seq ?? null, createdAt: new Date().toISOString() });
  }

  private enqueue(
    entry:
      | { operation: 'put'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
      | { operation: 'delete'; documentId: string; seq: number | null; createdAt: string }
      | { operation: 'put-draft'; documentId: string; envelope: DocumentEnvelope; createdAt: string },
  ): void {
    this.data.outboxSequence += 1;
    this.data.outbox.push({ ...entry, id: this.data.outboxSequence } as OutboxOperation);
  }

  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    return this.data.outbox.slice(0, Math.max(1, limit));
  }
  async completeOperation(id: number): Promise<void> {
    this.data.outbox = this.data.outbox.filter((item) => item.id !== id);
  }
  async markOperationFailed(id: number, error: string): Promise<void> {
    this.data.outbox = this.data.outbox.map((item) => item.id === id ? { ...item, lastError: error } : item);
  }
  async rejectOperation(id: number, reason: string, code?: string, locale?: AppLocale): Promise<void> {
    const operation = this.data.outbox.find((item) => item.id === id);
    if (!operation) return;
    this.data.outbox = this.data.outbox.filter((item) => item.id !== id);
    this.data.rejected = [...this.data.rejected, {
      id,
      operation: operation.operation,
      documentId: operation.documentId,
      revision: operation.operation === 'delete' ? null : operation.envelope.revision,
      title: operation.operation === 'delete' ? '' : operation.envelope.title,
      reason,
      ...(code ? { code } : {}),
      ...(locale ? { locale } : {}),
      rejectedAt: new Date().toISOString(),
    }];
  }
  async listRejectedOperations(): Promise<RejectedOperation[]> {
    return [...this.data.rejected];
  }
  async retryRejectedOperation(id: number): Promise<void> {
    const entry = this.data.rejected.find((item) => item.id === id);
    if (!entry) return;
    this.data.rejected = this.data.rejected.filter((item) => item.id !== id);
    if (entry.operation === 'delete') {
      this.enqueue({ operation: 'delete', documentId: entry.documentId, seq: null, createdAt: new Date().toISOString() });
      return;
    }
    if (entry.operation === 'put-draft') {
      const draft = this.data.draft;
      if (!draft) return;
      this.data.outbox = this.data.outbox.filter((operation) => operation.operation !== 'put-draft');
      this.enqueue({ operation: 'put-draft', documentId: draft.documentId, envelope: draft, createdAt: draft.updatedAt });
      return;
    }
    const scene = this.data.scenes.get(entry.documentId);
    if (scene) this.enqueue({ operation: 'put', documentId: scene.documentId, envelope: scene, createdAt: new Date().toISOString() });
  }
  async pendingDocumentIds(): Promise<Set<string>> {
    return new Set(this.data.outbox.filter((item) => item.operation !== 'put-draft').map((item) => item.documentId));
  }
  async acceptRemoteScene(envelope: DocumentEnvelope, seq: number): Promise<void> {
    this.data.scenes.set(envelope.documentId, envelope);
    this.data.synced.set(envelope.documentId, { documentId: envelope.documentId, revision: envelope.revision, seq });
  }
  async removeRemoteScene(documentId: string): Promise<void> {
    this.data.scenes.delete(documentId);
    this.data.synced.delete(documentId);
  }
  async acceptRemoteDraft(envelope: DocumentEnvelope, seq: number): Promise<void> {
    this.data.draft = envelope;
    this.data.draftSynced = { documentId: envelope.documentId, revision: envelope.revision, seq };
  }
  async preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void> {
    this.shelve(envelope);
  }
  private shelve(envelope: DocumentEnvelope): void {
    if (!supersedesShelved(envelope, this.data.recovery)) return;
    this.data.recovery = [
      { ...envelope, source: 'recovery' as const },
      ...this.data.recovery.filter((item) => item.documentId !== envelope.documentId),
    ].slice(0, 5);
  }
  async preserveSceneRecovery(envelope: DocumentEnvelope): Promise<void> {
    await this.preserveDraftRecovery(envelope);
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
    const envelope = kind === 'draft' ? this.data.draft : this.data.scenes.get(documentId) ?? null;
    if (!envelope || envelope.documentId !== documentId || envelope.revision !== revision) return null;
    if (!isAccountPersistenceScope(this.scope)) {
      return { kind, documentId, revision, location: 'device', error: null };
    }
    const pending = this.data.outbox.find((operation) =>
      operation.documentId === documentId
      && operation.operation === (kind === 'draft' ? 'put-draft' : 'put')
      && operation.envelope.revision === revision,
    );
    if (pending) {
      return { kind, documentId, revision, location: pending.lastError ? 'failed' : 'queued', error: pending.lastError ?? null };
    }
    const rejected = findRejection(this.data.rejected, kind, documentId, revision);
    if (rejected) return { kind, documentId, revision, location: 'failed', error: rejected.reason };
    const synced = kind === 'draft' ? this.data.draftSynced : this.data.synced.get(documentId) ?? null;
    return { kind, documentId, revision, location: isSyncedPoint(synced, documentId, revision) ? 'synced' : 'queued', error: null };
  }
  async listAllScenes(): Promise<DocumentEnvelope[]> {
    return [...this.data.scenes.values()].map((scene) => checkFormat(scene)!)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.documentId.localeCompare(b.documentId));
  }
  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    const all = await this.listAllScenes();
    const start = cursor ? Math.max(0, all.findIndex((item) => item.documentId === cursor) + 1) : 0;
    const items = all.slice(start, start + Math.min(50, limit));
    return { items, cursor: start + items.length < all.length ? items.at(-1)?.documentId ?? null : null };
  }
  async listRecovery(limit = 5): Promise<DocumentEnvelope[]> {
    // The browser store is read back in `updatedAt` order; a stable sort keeps entries
    // shelved within the same millisecond in the order they arrived, newest first.
    return [...this.data.recovery]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.min(5, limit))
      .map((item) => checkFormat(item)!);
  }
  async storageUsage(): Promise<StorageUsage | null> {
    const quota = this.options.quota ?? 0;
    if (quota <= 0) return null;
    const usage = this.options.usage ?? 0;
    const ratio = usage / quota;
    return { usage, quota, ratio, warning: ratio >= 0.8 };
  }
}
