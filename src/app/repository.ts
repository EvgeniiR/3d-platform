import { envelopeDocument, type DocumentEnvelope, type DocumentState } from './document';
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
export type OutboxOperation =
  | { id: number; operation: 'put'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
  | { id: number; operation: 'delete'; documentId: string; createdAt: string };

export interface SceneRepository {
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
  /** Какие сцены ждут отправки — для значка рядом с названием. */
  pendingDocumentIds(): Promise<Set<string>>;
  /** Приём сцены из облака: запись без постановки в очередь, чтобы не отправить её обратно. */
  acceptRemoteScene(envelope: DocumentEnvelope): Promise<void>;
  /**
   * Ревизия, приём которой подтвердило облако. По ней отличается «изменили только здесь»
   * от «изменили и там»: одних номеров ревизий для этого мало — с общего предка обе
   * стороны получают одинаковый номер.
   */
  syncedRevision(documentId: string): Promise<number | null>;
  markSynced(documentId: string, revision: number): Promise<void>;
  /**
   * Забыть связь локальных сцен с облаком: очередь и отметки об отправке.
   *
   * Нужно при смене пользователя на общем компьютере. Сцены предыдущего учителя
   * остаются лежать здесь, но в чужой аккаунт не уезжают и из него не удаляются.
   */
  forgetSyncState(): Promise<void>;
}

const DB_NAME = 'stereometry-documents';
const DB_VERSION = 2;
const DRAFT_KEY = 'current';
const OLD_LOCAL_KEY = 'coordinate-vector-platform:last';

type StoredDraft = { key: string; value: DocumentEnvelope };
type StoredRecovery = DocumentEnvelope & { recoveryId: string };
/**
 * `titleKey` — индекс уникальности, `syncedRevision` — последняя ревизия, приём которой
 * подтвердило облако. Оба поля производные и местные: в документ и в оболочку они не
 * входят и наружу не уезжают.
 */
type StoredScene = DocumentEnvelope & { titleKey: string; syncedRevision?: number };

function toStoredScene(envelope: DocumentEnvelope, syncedRevision?: number): StoredScene {
  return {
    ...envelope,
    titleKey: sceneTitleKey(envelope.title),
    ...(syncedRevision === undefined ? {} : { syncedRevision }),
  };
}

function fromStoredScene(scene: StoredScene | DocumentEnvelope): DocumentEnvelope {
  const { titleKey: _titleKey, syncedRevision: _syncedRevision, ...envelope } = scene as StoredScene;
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

export class IndexedDbSceneRepository implements SceneRepository {
  private database: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private open(): Promise<IDBDatabase> {
    if (this.database) return this.database;
    this.database = new Promise((resolve, reject) => {
      const opening = this.factory.open(DB_NAME, DB_VERSION);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        if (!db.objectStoreNames.contains('draft')) db.createObjectStore('draft', { keyPath: 'key' });
        let scenes: IDBObjectStore;
        if (!db.objectStoreNames.contains('scenes')) {
          scenes = db.createObjectStore('scenes', { keyPath: 'documentId' });
          scenes.createIndex('updatedAt', 'updatedAt');
        } else scenes = opening.transaction!.objectStore('scenes');
        if (!scenes.indexNames.contains('titleKey')) scenes.createIndex('titleKey', 'titleKey');
        if (!db.objectStoreNames.contains('recovery')) {
          const recovery = db.createObjectStore('recovery', { keyPath: 'recoveryId' });
          recovery.createIndex('updatedAt', 'updatedAt');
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
    const stored = await request(tx.objectStore('draft').get(DRAFT_KEY) as IDBRequest<StoredDraft | undefined>);
    return checkFormat(stored?.value ?? null);
  }

  async saveDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const tx = db.transaction('draft', 'readwrite');
    const store = tx.objectStore('draft');
    const current = await request(store.get(DRAFT_KEY) as IDBRequest<StoredDraft | undefined>);
    const envelope = envelopeDocument(document, current?.value);
    store.put({ key: DRAFT_KEY, value: envelope } satisfies StoredDraft);
    await transactionDone(tx);
    return envelope;
  }

  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    const db = await this.open();
    const tx = db.transaction(['draft', 'recovery'], 'readwrite');
    const drafts = tx.objectStore('draft');
    const recovery = tx.objectStore('recovery');
    const current = await request(drafts.get(DRAFT_KEY) as IDBRequest<StoredDraft | undefined>);
    if (current) {
      const saved: StoredRecovery = {
        ...current.value,
        recoveryId: `${current.value.updatedAt}:${current.value.documentId}:${current.value.revision}`,
        source: 'recovery',
      };
      recovery.put(saved);
      const all = await request(recovery.getAll() as IDBRequest<StoredRecovery[]>);
      all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      for (const extra of all.slice(5)) recovery.delete(extra.recoveryId);
    }
    const envelope = envelopeDocument(document);
    drafts.put({ key: DRAFT_KEY, value: envelope } satisfies StoredDraft);
    await transactionDone(tx);
    return envelope;
  }

  async getScene(documentId: string): Promise<DocumentEnvelope | null> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').get(documentId) as IDBRequest<StoredScene | undefined>);
    return checkFormat(scene ? fromStoredScene(scene) : null);
  }

  async findSceneByTitle(title: string): Promise<DocumentEnvelope | null> {
    const key = sceneTitleKey(title);
    if (!key) return null;
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').index('titleKey').get(key) as IDBRequest<StoredScene | undefined>);
    return scene ? fromStoredScene(scene) : null;
  }

  async suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix = false): Promise<string> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const all = await request(tx.objectStore('scenes').getAll() as IDBRequest<StoredScene[]>);
    const used = new Set(all.filter((item) => item.documentId !== excludeDocumentId).map((item) => item.titleKey));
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
    const current = await request(scenes.get(document.documentId) as IDBRequest<StoredScene | undefined>);
    const match = await request(scenes.index('titleKey').get(sceneTitleKey(title)) as IDBRequest<StoredScene | undefined>);
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) {
      tx.abort();
      throw new RevisionConflictError();
    }
    if (match && match.documentId !== document.documentId) {
      if (!overwrite || overwrite.documentId !== match.documentId || overwrite.revision !== match.revision) {
        tx.abort();
        throw new SceneTitleConflictError(fromStoredScene(match));
      }
      scenes.delete(match.documentId);
      tx.objectStore('outbox').add({ operation: 'delete', documentId: match.documentId, createdAt: new Date().toISOString() });
    }
    const envelope = envelopeDocument(titledDocument, current ? fromStoredScene(current) : undefined);
    scenes.put(toStoredScene(envelope));
    tx.objectStore('outbox').add({ operation: 'put', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt });
    await transactionDone(tx);
    return envelope;
  }

  async deleteScene(documentId: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(['scenes', 'outbox'], 'readwrite');
    tx.objectStore('scenes').delete(documentId);
    tx.objectStore('outbox').add({ operation: 'delete', documentId, createdAt: new Date().toISOString() });
    await transactionDone(tx);
  }

  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readonly');
    const all = await request(tx.objectStore('outbox').getAll() as IDBRequest<OutboxOperation[]>);
    return all.sort((a, b) => a.id - b.id).slice(0, Math.max(1, limit));
  }

  async completeOperation(id: number): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').delete(id);
    await transactionDone(tx);
  }

  async pendingDocumentIds(): Promise<Set<string>> {
    const all = await this.pendingOperations(Number.MAX_SAFE_INTEGER);
    return new Set(all.map((item) => item.documentId));
  }

  async acceptRemoteScene(envelope: DocumentEnvelope): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readwrite');
    tx.objectStore('scenes').put(toStoredScene(envelope, envelope.revision));
    await transactionDone(tx);
  }

  async syncedRevision(documentId: string): Promise<number | null> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const scene = await request(tx.objectStore('scenes').get(documentId) as IDBRequest<StoredScene | undefined>);
    return scene?.syncedRevision ?? null;
  }

  async markSynced(documentId: string, revision: number): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readwrite');
    const store = tx.objectStore('scenes');
    const scene = await request(store.get(documentId) as IDBRequest<StoredScene | undefined>);
    if (scene) store.put({ ...scene, syncedRevision: revision });
    await transactionDone(tx);
  }

  async forgetSyncState(): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(['scenes', 'outbox'], 'readwrite');
    const scenes = tx.objectStore('scenes');
    tx.objectStore('outbox').clear();
    const all = await request(scenes.getAll() as IDBRequest<StoredScene[]>);
    for (const scene of all) scenes.put(toStoredScene(fromStoredScene(scene)));
    await transactionDone(tx);
  }

  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    const db = await this.open();
    const tx = db.transaction('scenes', 'readonly');
    const stored = await request(tx.objectStore('scenes').getAll() as IDBRequest<StoredScene[]>);
    const all = stored.map((scene) => checkFormat(fromStoredScene(scene))!);
    all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const start = cursor ? Math.max(0, all.findIndex((item) => item.documentId === cursor) + 1) : 0;
    const items = all.slice(start, start + Math.max(1, Math.min(limit, 50)));
    return { items, cursor: start + items.length < all.length ? items.at(-1)?.documentId ?? null : null };
  }

  async listRecovery(limit = 5): Promise<DocumentEnvelope[]> {
    const db = await this.open();
    const tx = db.transaction('recovery', 'readonly');
    const all = await request(tx.objectStore('recovery').getAll() as IDBRequest<StoredRecovery[]>);
    return all
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.min(5, limit))
      .map((item) => checkFormat(item)!);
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

export function createSceneRepository(): SceneRepository {
  return new IndexedDbSceneRepository();
}

/** Детерминированный адаптер того же контракта для unit-тестов lifecycle и ошибок квоты. */
export class MemorySceneRepository implements SceneRepository {
  private draft: DocumentEnvelope | null = null;
  private scenes = new Map<string, DocumentEnvelope>();
  private recovery: DocumentEnvelope[] = [];
  private outbox: OutboxOperation[] = [];
  private outboxSequence = 0;
  private synced = new Map<string, number>();

  constructor(private options: { failWrites?: boolean; usage?: number; quota?: number } = {}) {}

  private writable(): void {
    if (this.options.failWrites) throw new DOMException('Quota exceeded', 'QuotaExceededError');
  }

  async getDraft(): Promise<DocumentEnvelope | null> { return checkFormat(this.draft); }
  async saveDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    this.draft = envelopeDocument(document, this.draft ?? undefined);
    return this.draft;
  }
  async replaceDraft(document: DocumentState): Promise<DocumentEnvelope> {
    this.writable();
    if (this.draft) this.recovery = [{ ...this.draft, source: 'recovery' as const }, ...this.recovery].slice(0, 5);
    this.draft = envelopeDocument(document);
    return this.draft;
  }
  async getScene(documentId: string): Promise<DocumentEnvelope | null> { return checkFormat(this.scenes.get(documentId) ?? null); }
  async findSceneByTitle(title: string): Promise<DocumentEnvelope | null> {
    const key = sceneTitleKey(title);
    return [...this.scenes.values()].find((item) => sceneTitleKey(item.title) === key) ?? null;
  }
  async suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix = false): Promise<string> {
    const used = new Set(
      [...this.scenes.values()]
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
    const current = this.scenes.get(document.documentId);
    if (expectedRevision !== null && (!current || current.revision !== expectedRevision)) throw new RevisionConflictError();
    const match = [...this.scenes.values()].find(
      (item) => item.documentId !== document.documentId && sceneTitleKey(item.title) === sceneTitleKey(title),
    );
    if (match) {
      if (!overwrite || overwrite.documentId !== match.documentId || overwrite.revision !== match.revision) {
        throw new SceneTitleConflictError(match);
      }
      this.scenes.delete(match.documentId);
      this.enqueue({ operation: 'delete', documentId: match.documentId, createdAt: new Date().toISOString() });
    }
    const envelope = envelopeDocument(titledDocument, current);
    this.scenes.set(document.documentId, envelope);
    this.enqueue({ operation: 'put', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt });
    return envelope;
  }
  async deleteScene(documentId: string): Promise<void> {
    this.writable();
    this.scenes.delete(documentId);
    this.enqueue({ operation: 'delete', documentId, createdAt: new Date().toISOString() });
  }

  private enqueue(
    entry:
      | { operation: 'put'; documentId: string; envelope: DocumentEnvelope; createdAt: string }
      | { operation: 'delete'; documentId: string; createdAt: string },
  ): void {
    this.outboxSequence += 1;
    this.outbox.push({ ...entry, id: this.outboxSequence } as OutboxOperation);
  }

  async pendingOperations(limit = 50): Promise<OutboxOperation[]> {
    return this.outbox.slice(0, Math.max(1, limit));
  }
  async completeOperation(id: number): Promise<void> {
    this.outbox = this.outbox.filter((item) => item.id !== id);
  }
  async pendingDocumentIds(): Promise<Set<string>> {
    return new Set(this.outbox.map((item) => item.documentId));
  }
  async acceptRemoteScene(envelope: DocumentEnvelope): Promise<void> {
    this.scenes.set(envelope.documentId, envelope);
    this.synced.set(envelope.documentId, envelope.revision);
  }
  async syncedRevision(documentId: string): Promise<number | null> {
    return this.synced.get(documentId) ?? null;
  }
  async markSynced(documentId: string, revision: number): Promise<void> {
    this.synced.set(documentId, revision);
  }
  async forgetSyncState(): Promise<void> {
    this.synced.clear();
    this.outbox = [];
  }
  async listScenes(cursor: string | null = null, limit = 50): Promise<ScenePage> {
    const all = [...this.scenes.values()]
      .map((scene) => checkFormat(scene)!)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const start = cursor ? Math.max(0, all.findIndex((item) => item.documentId === cursor) + 1) : 0;
    const items = all.slice(start, start + Math.min(50, limit));
    return { items, cursor: start + items.length < all.length ? items.at(-1)?.documentId ?? null : null };
  }
  async listRecovery(limit = 5): Promise<DocumentEnvelope[]> {
    return this.recovery.slice(0, Math.min(5, limit)).map((item) => checkFormat(item)!);
  }
  async storageUsage(): Promise<StorageUsage | null> {
    const quota = this.options.quota ?? 0;
    if (quota <= 0) return null;
    const usage = this.options.usage ?? 0;
    const ratio = usage / quota;
    return { usage, quota, ratio, warning: ratio >= 0.8 };
  }
}
