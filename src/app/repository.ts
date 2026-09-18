import { copyDocument, envelopeDocument, type DocumentEnvelope, type DocumentState } from './document';
import type { DraftHistoryRecord } from './history';
import { validateDocumentState } from './persist';

/**
 * Проверка на границе чтения.
 *
 * Хранилище живёт дольше формата: запись, сделанная прежней версией, лежит в нём как
 * есть. Молча применить её нельзя — получится задача, которой пользователь не сохранял.
 * Удалить тоже нельзя: это его работа. Поэтому запись возвращается с пометкой.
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
    super('Сцена была изменена в другой вкладке');
    this.name = 'RevisionConflictError';
  }
}

export interface SceneOverwriteToken {
  documentId: string;
  revision: number;
}

export class SceneTitleConflictError extends Error {
  constructor(readonly scene: DocumentEnvelope) {
    super(`Сцена «${scene.title}» уже существует`);
    this.name = 'SceneTitleConflictError';
  }
}

export function cleanSceneTitle(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * Ключ уникальности названия.
 *
 * Приведение регистра намеренно не зависит от локали: `toLocaleLowerCase('ru-RU')`
 * означал бы, что одно и то же название уникально у одного пользователя и повторяется
 * у другого, — а ключ ещё и хранится (индекс здесь, документ-замок в облаке), так что
 * менять правило задним числом уже нельзя. `toLowerCase` — общее для всех правило
 * Unicode, одинаковое в любом браузере и на любом языке интерфейса.
 */
export function sceneTitleKey(title: string): string {
  return cleanSceneTitle(title).toLowerCase();
}

function nextUniqueTitle(baseTitle: string, usedKeys: ReadonlySet<string>, forceSuffix = false): string {
  const base = cleanSceneTitle(baseTitle) || 'Без названия';
  if (!forceSuffix && !usedKeys.has(sceneTitleKey(base))) return base;
  let suffix = 2;
  while (usedKeys.has(sceneTitleKey(`${base} (${suffix})`))) suffix += 1;
  return `${base} (${suffix})`;
}

/**
 * Очередь исходящих изменений.
 *
 * Запись в облако не может быть частью того же действия, что и запись на диск: сети
 * может не быть, а работа учителя ждать не должна. Поэтому каждое сохранение и удаление
 * именованной сцены ложится сюда в той же транзакции, что и сама сцена, — и остаётся
 * здесь, пока не подтвердится отправка. Порядок сохраняется: очередь читается по
 * возрастанию ключа.
 */
export type OutboxOperation = (
  | { id: number; operation: 'put'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
  /**
   * Удаление уносит с собой `seq` строки, который облако подтверждало на момент
   * удаления: сама сцена к тому времени уже удалена локально, а спросить у неё
   * предусловие записи будет негде. Без него отправка удаления предъявляла бы «строки
   * не видел» и упиралась бы в конфликт на ровном месте.
   */
  | { id: number; operation: 'delete'; documentId: string; seq: number | null; createdAt: string }
  | { id: number; operation: 'put-draft'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
) & { lastError?: string };

/**
 * Что облако подтвердило по строке: её `seq` — предусловие следующей записи (`If-Match`) —
 * и то, какая ревизия какого документа в этой строке лежит.
 *
 * `seq` заменил собой подтверждённую ревизию в роли арбитра расхождений: с общего предка
 * обе стороны дают одинаковый номер ревизии, а `seq` двигает только запись. Ревизия
 * осталась свойством документа и хранится рядом ровно для одного: чтобы показать, доехала
 * ли **открытая сейчас** ревизия (`documentDurability`), а не строка вообще.
 */
export interface CloudSyncPoint {
  documentId: string;
  revision: number;
  seq: number;
}

export type DurableKind = 'draft' | 'scene';
export type DurableLocation = 'device' | 'queued' | 'synced' | 'failed';

/**
 * Операция, отвергнутая облаком навсегда.
 *
 * Сервер отказал так, что повтор того же тела даст тот же ответ: работа не помещается в
 * предел, исчерпана квота, запись собрана неверно. Держать такую операцию в очереди
 * нельзя — за ней не отправится ничего. Но и молча выбросить нельзя: локальная копия цела,
 * и учитель должен увидеть в окне аккаунта, что именно не уехало и почему.
 */
export interface RejectedOperation {
  id: number;
  operation: 'put' | 'delete' | 'put-draft';
  documentId: string;
  /** Ревизия, которую отверг сервер; у удаления её нет. */
  revision: number | null;
  /** Название на момент отказа: работу узнают по имени, а не по идентификатору. */
  title: string;
  /** Текст сервера, показываемый учителю дословно. */
  reason: string;
  rejectedAt: string;
}

/** Состояние ровно одной записанной ревизии, а не всего облачного обмена. */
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
  /** Данные устройства и кэш каждого аккаунта лежат в непересекающихся namespace. */
  readonly scope: PersistenceScope;
  getDraft(): Promise<DocumentEnvelope | null>;
  /** Local undo companion; it never enters envelopes, exports, recovery, or cloud. */
  getDraftHistory(): Promise<DraftHistoryRecord | null>;
  saveDraftHistory(history: DraftHistoryRecord): Promise<void>;
  saveDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /** Одна транзакция: текущий draft → recovery, новый документ → draft, recovery ≤ 5. */
  replaceDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /**
   * Черновики, отложенные при чтении: эта версия их не открыла, но и не потеряла.
   * Открыть их нельзя — только выгрузить файлом или убрать по решению учителя.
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
  ): Promise<DocumentEnvelope>;
  deleteScene(documentId: string): Promise<void>;
  listScenes(cursor?: string | null, limit?: number): Promise<ScenePage>;
  /** A complete scoped snapshot for local search; no repeated payload reads per page. */
  listAllScenes(): Promise<DocumentEnvelope[]>;
  listRecovery(limit?: number): Promise<DocumentEnvelope[]>;
  storageUsage(): Promise<StorageUsage | null>;
  /** Изменения, ещё не отправленные в облако, в порядке появления. */
  pendingOperations(limit?: number): Promise<OutboxOperation[]>;
  /** Отправка подтверждена — запись из очереди убирается. */
  completeOperation(id: number): Promise<void>;
  /** Последняя попытка отправить именно эту операцию не удалась. */
  markOperationFailed(id: number, error: string): Promise<void>;
  /** Постоянный отказ: операция уходит из очереди в видимый список «не отправлено». */
  rejectOperation(id: number, reason: string): Promise<void>;
  /** Что облако отвергло навсегда — с названием работы и причиной, для окна аккаунта. */
  listRejectedOperations(): Promise<RejectedOperation[]>;
  /**
   * «Отправить заново». Без этого действия часть причин неустранима: учитель освободил
   * место, но сцена с тех пор не менялась, новой операции не возникнет — и работа осталась
   * бы вне облака навсегда. В очередь встаёт текущая местная копия, а не отвергнутая:
   * очередь обязана оставаться историей того, что лежит на диске.
   */
  retryRejectedOperation(id: number): Promise<void>;
  /** Какие сцены ждут отправки — для значка рядом с названием. */
  pendingDocumentIds(): Promise<Set<string>>;
  /** Приём сцены из облака: запись без постановки в очередь, чтобы не отправить её обратно. */
  acceptRemoteScene(envelope: DocumentEnvelope, seq: number): Promise<void>;
  /** Удаление, принятое из облака, не создаёт обратную операцию в outbox. */
  removeRemoteScene(documentId: string): Promise<void>;
  /** Облачный draft — отдельный документ аккаунта, а не именованная сцена. */
  acceptRemoteDraft(envelope: DocumentEnvelope, seq: number): Promise<void>;
  preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void>;
  /**
   * Облачная ветка **именованной** сцены, которую застало здешнее удаление. Удаление
   * исполняется — это решение учителя, — но чужая правка не исчезает бесследно.
   */
  preserveSceneRecovery(envelope: DocumentEnvelope): Promise<void>;
  draftSyncedPoint(): Promise<CloudSyncPoint | null>;
  markDraftSynced(point: CloudSyncPoint): Promise<void>;
  /**
   * Строка, состояние которой подтвердило облако. По её `seq` собирается предусловие
   * следующей записи, а расхождение определяет сервер: местная проверка «двигалось ли
   * там» осталась оптимизацией, экономящей выгрузку.
   */
  syncedPoint(documentId: string): Promise<CloudSyncPoint | null>;
  markSynced(point: CloudSyncPoint): Promise<void>;
  /** Курсор инкрементального списка: последний `seq`, целиком применённый устройством. */
  cloudCursor(): Promise<number>;
  setCloudCursor(seq: number): Promise<void>;
  /** Durable state конкретного documentId+revision в draft либо именованной сцене. */
  documentDurability(kind: DurableKind, documentId: string, revision: number): Promise<DocumentDurability | null>;
}

/**
 * Явно добавляет device-документ в account-библиотеку как независимую работу.
 * Исходник не меняется и не удаляется; новый id и свободное имя исключают склейку
 * двух namespace даже при повторном переносе.
 */
export async function copyEnvelopeToAccount(
  source: DocumentEnvelope,
  target: SceneRepository,
  fallbackTitle: string,
): Promise<DocumentEnvelope> {
  if (!isAccountPersistenceScope(target.scope)) throw new Error('Копию можно добавить только в аккаунт');
  if (source.incompatible) throw new Error('Задача записана в прежнем формате — сначала выгрузите её файлом');
  const desired = cleanSceneTitle(source.title || source.payload.scene.title || fallbackTitle) || 'Без названия';
  const title = await target.suggestUniqueSceneTitle(desired);
  const document = copyDocument({
    ...source.payload,
    scene: { ...source.payload.scene, title },
  }, 'user');
  return target.saveScene(document, null);
}

// Новая scoped-схема создаётся отдельно. Пользовательских данных в прежней схеме ещё
// нет, поэтому намеренно нет ни неявного переноса device-данных в аккаунт, ни миграции.
const DB_NAME = 'stereometry-documents-scoped';
/** 2 — хранилища `rejected` (список «не отправлено») и `sync` (курсор библиотеки). */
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
 * `titleKey` — индекс уникальности, `synced` — состояние строки, подтверждённое облаком.
 * Оба поля производные и местные: в документ и в оболочку они не входят и наружу не
 * уезжают.
 */
type StoredScene = DocumentEnvelope & { scope: PersistenceScope; titleKey: string; synced?: CloudSyncPoint };

function toStoredScene(scope: PersistenceScope, envelope: DocumentEnvelope, synced?: CloudSyncPoint): StoredScene {
  return {
    ...envelope,
    scope,
    titleKey: sceneTitleKey(envelope.title),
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
    value.onerror = () => reject(value.error ?? new Error('Ошибка IndexedDB'));
  });
}

/**
 * Транзакция, к концу которой можно присоединиться.
 *
 * Обработчики ставятся сразу при создании транзакции, а не после чтений: браузер
 * завершает транзакцию сам, как только у неё не осталось запросов, и обработчик,
 * поставленный после этого, не вызовется никогда. Обещание тогда не исполняется вовсе —
 * запись на диске есть, а код, который её ждёт, стоит навсегда. Поэтому создание
 * транзакции и ожидание её конца — одно действие.
 */
function openTransaction(
  db: IDBDatabase,
  stores: string | string[],
  mode: IDBTransactionMode,
): { tx: IDBTransaction; done: Promise<void> } {
  const tx = db.transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция IndexedDB отменена'));
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка транзакции IndexedDB'));
  });
  return { tx, done };
}

/**
 * В outbox достаточно последнего снимка draft: промежуточные автосохранения не являются
 * пользовательской историей. Удаление и добавление происходят в той же транзакции, что
 * и запись draft, и затрагивают только текущий account namespace.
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

/** Отвергнутая операция запоминает название работы: список читает человек, а не машина. */
function toRejectedEntry(
  scope: PersistenceScope,
  operation: OutboxOperation,
  reason: string,
): Omit<StoredRejected, 'id'> {
  return {
    scope,
    operation: operation.operation,
    documentId: operation.documentId,
    revision: operation.operation === 'delete' ? null : operation.envelope.revision,
    title: operation.operation === 'delete' ? '' : operation.envelope.title,
    reason,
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

/** Ревизия доехала, только если облако подтвердило её именно у этого документа. */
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
      opening.onerror = () => reject(opening.error ?? new Error('IndexedDB недоступна'));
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
    // Подтверждённая точка принадлежит **строке** облачного draft, а не документу в ней:
    // открытие другого документа заменяет содержимое той же строки одной записью с одним
    // сдвигом `seq`. Сбросить её здесь значило бы объявить чужой правкой собственную.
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
  ): Promise<DocumentEnvelope> {
    const title = cleanSceneTitle(document.scene.title);
    if (!title) throw new Error('Введите название сцены');
    const titledDocument = title === document.scene.title
      ? document
      : { ...document, scene: { ...document.scene, title } };
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['scenes', 'outbox'], 'readwrite');
    const scenes = tx.objectStore('scenes');
    const current = await request(scenes.get([this.scope, document.documentId]) as IDBRequest<StoredScene | undefined>);
    const match = await request(scenes.index('scopeTitleKey').get([this.scope, sceneTitleKey(title)]) as IDBRequest<StoredScene | undefined>);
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

  async rejectOperation(id: number, reason: string): Promise<void> {
    const db = await this.open();
    const { tx, done } = openTransaction(db, ['outbox', 'rejected'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const operation = await request(outbox.get(id) as IDBRequest<StoredOutbox | undefined>);
    if (operation && operation.scope === this.scope) {
      // Снятие с очереди и запись причины — одна транзакция: операция не должна ни
      // исчезнуть молча, ни остаться заклинившей очередь.
      outbox.delete(id);
      tx.objectStore('rejected').add(toRejectedEntry(this.scope, operation, reason));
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
      // Работы может уже не быть: её удалили после отказа. Тогда отправлять нечего, а
      // запись из списка всё равно уходит — она больше ни о чём не говорит.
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

  /** Recovery — общая полка на пять записей: удалённая ветка draft и сцены равноценны. */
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

/** Детерминированный адаптер того же контракта для unit-тестов lifecycle и ошибок квоты. */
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

  /** Другой scope того же устройства — для проверки изоляции аккаунтов. */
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
    // `draftSynced` описывает строку облачного draft, а её замена содержимым другого
    // документа — обычная запись в ту же строку; сбрасывать подтверждение нечему.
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
  ): Promise<DocumentEnvelope> {
    this.writable();
    const title = cleanSceneTitle(document.scene.title);
    if (!title) throw new Error('Введите название сцены');
    const titledDocument = title === document.scene.title
      ? document
      : { ...document, scene: { ...document.scene, title } };
    const current = this.data.scenes.get(document.documentId);
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) throw new RevisionConflictError();
    const match = [...this.data.scenes.values()].find(
      (item) => item.documentId !== document.documentId && sceneTitleKey(item.title) === sceneTitleKey(title),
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
  async rejectOperation(id: number, reason: string): Promise<void> {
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
