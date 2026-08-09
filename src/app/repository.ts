import { copyDocument, envelopeDocument, type DocumentEnvelope, type DocumentState } from './document';
import { validateDocumentState } from './persist';

/**
 * Проверка на границе чтения.
 *
 * Хранилище живёт дольше формата: запись, сделанная прежней версией, лежит в нём как
 * есть. Молча применить её нельзя — получится задача, которой пользователь не сохранял.
 * Удалить тоже нельзя: это его работа. Поэтому запись возвращается с пометкой.
 */
function checkFormat(envelope: DocumentEnvelope | null): DocumentEnvelope | null {
  if (!envelope) return null;
  return validateDocumentState(envelope.payload) ? envelope : { ...envelope, incompatible: true };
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
  | { id: number; operation: 'delete'; documentId: string; createdAt: string }
  | { id: number; operation: 'put-draft'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
) & { lastError?: string };

export type DurableKind = 'draft' | 'scene';
export type DurableLocation = 'device' | 'queued' | 'synced' | 'failed';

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
  saveDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /** Одна транзакция: текущий draft → recovery, новый документ → draft, recovery ≤ 5. */
  replaceDraft(document: DocumentState): Promise<DocumentEnvelope>;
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
  listRecovery(limit?: number): Promise<DocumentEnvelope[]>;
  storageUsage(): Promise<StorageUsage | null>;
  /** Изменения, ещё не отправленные в облако, в порядке появления. */
  pendingOperations(limit?: number): Promise<OutboxOperation[]>;
  /** Отправка подтверждена — запись из очереди убирается. */
  completeOperation(id: number): Promise<void>;
  /** Последняя попытка отправить именно эту операцию не удалась. */
  markOperationFailed(id: number, error: string): Promise<void>;
  /** Какие сцены ждут отправки — для значка рядом с названием. */
  pendingDocumentIds(): Promise<Set<string>>;
  /** Приём сцены из облака: запись без постановки в очередь, чтобы не отправить её обратно. */
  acceptRemoteScene(envelope: DocumentEnvelope): Promise<void>;
  /** Удаление, принятое из облака, не создаёт обратную операцию в outbox. */
  removeRemoteScene(documentId: string): Promise<void>;
  /** Облачный draft — отдельный документ аккаунта, а не именованная сцена. */
  acceptRemoteDraft(envelope: DocumentEnvelope): Promise<void>;
  preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void>;
  draftSyncedRevision(): Promise<number | null>;
  markDraftSynced(revision: number): Promise<void>;
  /**
   * Ревизия, приём которой подтвердило облако. По ней отличается «изменили только здесь»
   * от «изменили и там»: одних номеров ревизий для этого мало — с общего предка обе
   * стороны получают одинаковый номер.
   */
  syncedRevision(documentId: string): Promise<number | null>;
  markSynced(documentId: string, revision: number): Promise<void>;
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
const DB_VERSION = 1;
const DRAFT_KEY = 'current';
const OLD_LOCAL_KEY = 'coordinate-vector-platform:last';

type StoredDraft = { scope: PersistenceScope; key: string; value: DocumentEnvelope; syncedRevision?: number };
type StoredRecovery = DocumentEnvelope & { scope: PersistenceScope; recoveryId: string };
type StoredOutbox = OutboxOperation & { scope: PersistenceScope };
/**
 * `titleKey` — индекс уникальности, `syncedRevision` — последняя ревизия, приём которой
 * подтвердило облако. Оба поля производные и местные: в документ и в оболочку они не
 * входят и наружу не уезжают.
 */
type StoredScene = DocumentEnvelope & { scope: PersistenceScope; titleKey: string; syncedRevision?: number };

function toStoredScene(scope: PersistenceScope, envelope: DocumentEnvelope, syncedRevision?: number): StoredScene {
  return {
    ...envelope,
    scope,
    titleKey: sceneTitleKey(envelope.title),
    ...(syncedRevision === undefined ? {} : { syncedRevision }),
  };
}

function fromStoredScene(scene: StoredScene | DocumentEnvelope): DocumentEnvelope {
  const { scope: _scope, titleKey: _titleKey, syncedRevision: _syncedRevision, ...envelope } = scene as StoredScene;
  return envelope;
}

function fromStoredRecovery(recovery: StoredRecovery): DocumentEnvelope {
  const { scope: _scope, recoveryId: _recoveryId, ...envelope } = recovery;
  return envelope;
}

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error ?? new Error('Ошибка IndexedDB'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Транзакция IndexedDB отменена'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Ошибка транзакции IndexedDB'));
  });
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
        if (!db.objectStoreNames.contains('scenes')) {
          const scenes = db.createObjectStore('scenes', { keyPath: ['scope', 'documentId'] });
          scenes.createIndex('scopeTitleKey', ['scope', 'titleKey'], { unique: true });
        }
        if (!db.objectStoreNames.contains('recovery')) {
          db.createObjectStore('recovery', { keyPath: ['scope', 'recoveryId'] });
        }
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
      };
      opening.onsuccess = () => {
        try { localStorage.removeItem(OLD_LOCAL_KEY); } catch { /* storage can be unavailable */ }
        resolve(opening.result);
      };
      opening.onerror = () => reject(opening.error ?? new Error('IndexedDB недоступна'));
    });
    return this.database;
  }

  async getDraft(): Promise<DocumentEnvelope | null> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readonly');
    const stored = await request(tx.objectStore('draft').get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    return checkFormat(stored?.value ?? null);
  }

  async saveDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const stores = isAccountPersistenceScope(this.scope) ? ['draft', 'outbox'] : ['draft'];
    const tx = db.transaction(stores, 'readwrite');
    const store = tx.objectStore('draft');
    const current = await request(store.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    const envelope = envelopeDocument(document, current?.value);
    store.put({ scope: this.scope, key: DRAFT_KEY, value: envelope, syncedRevision: current?.syncedRevision } satisfies StoredDraft);
    if (isAccountPersistenceScope(this.scope)) {
      await replacePendingDraftOperation(tx.objectStore('outbox'), this.scope, envelope);
    }
    await transactionDone(tx);
    return envelope;
  }

  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const stores = isAccountPersistenceScope(this.scope) ? ['draft', 'recovery', 'outbox'] : ['draft', 'recovery'];
    const tx = db.transaction(stores, 'readwrite');
    const drafts = tx.objectStore('draft');
    const recovery = tx.objectStore('recovery');
    const current = await request(drafts.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    if (current) {
      const saved: StoredRecovery = {
        ...current.value,
        scope: this.scope,
        recoveryId: `${current.value.updatedAt}:${current.value.documentId}:${current.value.revision}`,
        source: 'recovery',
      };
      recovery.put(saved);
      const all = await request(recovery.getAll() as IDBRequest<StoredRecovery[]>);
      const scoped = all.filter((item) => item.scope === this.scope).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      for (const extra of scoped.slice(5)) recovery.delete([this.scope, extra.recoveryId]);
    }
    const envelope = envelopeDocument(document);
    drafts.put({ scope: this.scope, key: DRAFT_KEY, value: envelope } satisfies StoredDraft);
    if (isAccountPersistenceScope(this.scope)) {
      await replacePendingDraftOperation(tx.objectStore('outbox'), this.scope, envelope);
    }
    await transactionDone(tx);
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
    const tx = db.transaction(['scenes', 'outbox'], 'readwrite');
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
      if (isAccountPersistenceScope(this.scope)) tx.objectStore('outbox').add({ scope: this.scope, operation: 'delete', documentId: match.documentId, createdAt: new Date().toISOString() });
    }
    const envelope = envelopeDocument(titledDocument, current ? fromStoredScene(current) : undefined);
    // A local edit advances the document but not the last revision confirmed by cloud.
    // Keep that common ancestor alongside the new envelope so the next pull can tell a
    // stale remote snapshot from a genuinely concurrent remote edit.
    scenes.put(toStoredScene(this.scope, envelope, current?.syncedRevision));
    if (isAccountPersistenceScope(this.scope)) tx.objectStore('outbox').add({ scope: this.scope, operation: 'put', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt });
    await transactionDone(tx);
    return envelope;
  }

  async deleteScene(documentId: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(['scenes', 'outbox'], 'readwrite');
    tx.objectStore('scenes').delete([this.scope, documentId]);
    if (isAccountPersistenceScope(this.scope)) tx.objectStore('outbox').add({ scope: this.scope, operation: 'delete', documentId, createdAt: new Date().toISOString() });
    await transactionDone(tx);
  }

  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readonly');
    const all = await request(tx.objectStore('outbox').getAll() as IDBRequest<StoredOutbox[]>);
    return all.filter((item) => item.scope === this.scope).sort((a, b) => a.id - b.id).slice(0, Math.max(1, limit));
  }

  async completeOperation(id: number): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').delete(id);
    await transactionDone(tx);
  }

  async markOperationFailed(id: number, error: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    const operation = await request(store.get(id) as IDBRequest<StoredOutbox | undefined>);
    if (operation && operation.scope === this.scope) store.put({ ...operation, lastError: error });
    await transactionDone(tx);
  }

  async pendingDocumentIds(): Promise<Set<string>> {
    const all = await this.pendingOperations(Number.MAX_SAFE_INTEGER);
    return new Set(all.filter((item) => item.operation !== 'put-draft').map((item) => item.documentId));
  }

  async acceptRemoteScene(envelope: DocumentEnvelope): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readwrite');
    tx.objectStore('scenes').put(toStoredScene(this.scope, envelope, envelope.revision));
    await transactionDone(tx);
  }

  async removeRemoteScene(documentId: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readwrite');
    tx.objectStore('scenes').delete([this.scope, documentId]);
    await transactionDone(tx);
  }

  async acceptRemoteDraft(envelope: DocumentEnvelope): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readwrite');
    tx.objectStore('draft').put({ scope: this.scope, key: DRAFT_KEY, value: envelope, syncedRevision: envelope.revision } satisfies StoredDraft);
    await transactionDone(tx);
  }

  async preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('recovery', 'readwrite');
    const store = tx.objectStore('recovery');
    store.put({ ...envelope, scope: this.scope, source: 'recovery', recoveryId: `${envelope.updatedAt}:${envelope.documentId}:${envelope.revision}` } satisfies StoredRecovery);
    const all = (await request(store.getAll() as IDBRequest<StoredRecovery[]>))
      .filter((item) => item.scope === this.scope)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    for (const extra of all.slice(5)) store.delete([this.scope, extra.recoveryId]);
    await transactionDone(tx);
  }

  async draftSyncedRevision(): Promise<number | null> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readonly');
    const draft = await request(tx.objectStore('draft').get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    return draft?.syncedRevision ?? null;
  }

  async markDraftSynced(revision: number): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readwrite');
    const store = tx.objectStore('draft');
    const draft = await request(store.get([this.scope, DRAFT_KEY]) as IDBRequest<StoredDraft | undefined>);
    if (draft) store.put({ ...draft, syncedRevision: revision });
    await transactionDone(tx);
  }

  async syncedRevision(documentId: string): Promise<number | null> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    return scene?.syncedRevision ?? null;
  }

  async markSynced(documentId: string, revision: number): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readwrite');
    const store = tx.objectStore('scenes');
    const scene = await request(store.get([this.scope, documentId]) as IDBRequest<StoredScene | undefined>);
    if (scene) store.put({ ...scene, syncedRevision: revision });
    await transactionDone(tx);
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
    const synced = kind === 'draft' ? await this.draftSyncedRevision() : await this.syncedRevision(documentId);
    return { kind, documentId, revision, location: synced === revision ? 'synced' : 'queued', error: null };
  }

  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const stored = await request(tx.objectStore('scenes').getAll() as IDBRequest<StoredScene[]>);
    const all = stored.filter((scene) => scene.scope === this.scope).map((scene) => checkFormat(fromStoredScene(scene))!);
    all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
  draftSyncedRevision: number | null;
  scenes: Map<string, DocumentEnvelope>;
  recovery: DocumentEnvelope[];
  outbox: OutboxOperation[];
  outboxSequence: number;
  synced: Map<string, number>;
}

function emptyMemoryNamespace(): MemoryNamespace {
  return {
    draft: null,
    draftSyncedRevision: null,
    scenes: new Map(),
    recovery: [],
    outbox: [],
    outboxSequence: 0,
    synced: new Map(),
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

  async getDraft(): Promise<DocumentEnvelope | null> { return checkFormat(this.data.draft); }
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
    if (this.data.draft) this.data.recovery = [{ ...this.data.draft, source: 'recovery' as const }, ...this.data.recovery].slice(0, 5);
    this.data.draft = envelopeDocument(document);
    this.data.draftSyncedRevision = null;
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
      if (isAccountPersistenceScope(this.scope)) this.enqueue({ operation: 'delete', documentId: match.documentId, createdAt: new Date().toISOString() });
    }
    const envelope = envelopeDocument(titledDocument, current);
    this.data.scenes.set(document.documentId, envelope);
    if (isAccountPersistenceScope(this.scope)) this.enqueue({ operation: 'put', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt });
    return envelope;
  }
  async deleteScene(documentId: string): Promise<void> {
    this.writable();
    this.data.scenes.delete(documentId);
    if (isAccountPersistenceScope(this.scope)) this.enqueue({ operation: 'delete', documentId, createdAt: new Date().toISOString() });
  }

  private enqueue(
    entry:
      | { operation: 'put'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
      | { operation: 'delete'; documentId: string; createdAt: string }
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
  async pendingDocumentIds(): Promise<Set<string>> {
    return new Set(this.data.outbox.filter((item) => item.operation !== 'put-draft').map((item) => item.documentId));
  }
  async acceptRemoteScene(envelope: DocumentEnvelope): Promise<void> {
    this.data.scenes.set(envelope.documentId, envelope);
    this.data.synced.set(envelope.documentId, envelope.revision);
  }
  async removeRemoteScene(documentId: string): Promise<void> {
    this.data.scenes.delete(documentId);
    this.data.synced.delete(documentId);
  }
  async acceptRemoteDraft(envelope: DocumentEnvelope): Promise<void> {
    this.data.draft = envelope;
    this.data.draftSyncedRevision = envelope.revision;
  }
  async preserveDraftRecovery(envelope: DocumentEnvelope): Promise<void> {
    const duplicate = this.data.recovery.some((item) => item.documentId === envelope.documentId && item.revision === envelope.revision && item.updatedAt === envelope.updatedAt);
    if (!duplicate) this.data.recovery = [{ ...envelope, source: 'recovery' as const }, ...this.data.recovery].slice(0, 5);
  }
  async draftSyncedRevision(): Promise<number | null> {
    return this.data.draftSyncedRevision;
  }
  async markDraftSynced(revision: number): Promise<void> {
    this.data.draftSyncedRevision = revision;
  }
  async syncedRevision(documentId: string): Promise<number | null> {
    return this.data.synced.get(documentId) ?? null;
  }
  async markSynced(documentId: string, revision: number): Promise<void> {
    this.data.synced.set(documentId, revision);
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
    const synced = kind === 'draft' ? this.data.draftSyncedRevision : this.data.synced.get(documentId) ?? null;
    return { kind, documentId, revision, location: synced === revision ? 'synced' : 'queued', error: null };
  }
  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    const all = [...this.data.scenes.values()]
      .map((scene) => checkFormat(scene)!)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const start = cursor ? Math.max(0, all.findIndex((item) => item.documentId === cursor) + 1) : 0;
    const items = all.slice(start, start + Math.min(50, limit));
    return { items, cursor: start + items.length < all.length ? items.at(-1)?.documentId ?? null : null };
  }
  async listRecovery(limit = 5): Promise<DocumentEnvelope[]> {
    return this.data.recovery.slice(0, Math.min(5, limit)).map((item) => checkFormat(item)!);
  }
  async storageUsage(): Promise<StorageUsage | null> {
    const quota = this.options.quota ?? 0;
    if (quota <= 0) return null;
    const usage = this.options.usage ?? 0;
    const ratio = usage / quota;
    return { usage, quota, ratio, warning: ratio >= 0.8 };
  }
}
