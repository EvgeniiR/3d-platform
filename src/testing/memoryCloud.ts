/**
 * Модель собственного бэкенда в памяти — общая для unit-тестов `CloudSync` и для
 * браузерного прогона (`cloudE2e.ts`).
 *
 * Она существует ровно затем, чтобы поддельная сторона умела **отказывать**. Бэкенд,
 * который принимает любую запись, перестаёт быть честной моделью именно в том месте,
 * ради которого затевалась миграция: расхождение определяет сервер, а не клиент. Поэтому
 * здесь воспроизведены условная запись по `seq`, tombstone, инкрементальный список,
 * идемпотентный повтор и вся матрица `409` из `docs/backend-api.md`.
 *
 * Сообщения об отказе намеренно совпадают с серверными: они показываются учителю
 * дословно, и тест, который их читает, проверяет тот же текст, что увидит человек.
 */

import {
  CloudConflictError,
  type CloudBackend,
  type CloudDraftSnapshot,
  type CloudPrecondition,
  type CloudSceneChange,
  type CloudSceneList,
  type CloudSceneTombstone,
  type CloudWriteAck,
} from '../app/cloud';
import type { DocumentEnvelope } from '../app/document';
import {
  sortPublishedShares,
  type PublishedShare,
  type ShareFetchOutcome,
  type ShareRecord,
} from '../app/share';

interface SceneRow {
  seq: number;
  /** Tombstone: строка остаётся, содержимое вычищено. */
  deleted: boolean;
  envelope: DocumentEnvelope | null;
}

interface DraftRow {
  seq: number;
  envelope: DocumentEnvelope;
}

export interface MemoryCloudAccount {
  /** Счётчик изменений библиотеки: ETag строки и курсор инкрементального списка. */
  seq: number;
  scenes: Map<string, SceneRow>;
  draft: DraftRow | null;
  /**
   * Докуда собраны tombstone. Устройство с курсором старше этой отметки уже не может
   * узнать об удалениях по частям, поэтому получает полный список.
   */
  collectedSeq: number;
}

export type MemoryCloudShares = Map<string, { owner: string; record: ShareRecord }>;

/** Имя вызова передаётся наблюдателю: тест изображает обрыв сети или задержку в ответе. */
export type MemoryCloudCall =
  | 'putScene'
  | 'deleteScene'
  | 'listScenes'
  | 'putDraft'
  | 'getDraft'
  | 'publishShare'
  | 'fetchShare'
  | 'listPublishedShares';

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function emptyMemoryCloudAccount(): MemoryCloudAccount {
  return { seq: 0, scenes: new Map(), draft: null, collectedSeq: 0 };
}

/**
 * Сборка tombstone: строки исчезают, а отметка горизонта двигается. С этого момента
 * устройство с прежним курсором обязано получить полный список — иначе для него
 * «ничего не удалялось» навсегда.
 */
export function collectTombstones(account: MemoryCloudAccount): void {
  for (const [documentId, row] of account.scenes) {
    if (row.deleted) account.scenes.delete(documentId);
  }
  account.collectedSeq = account.seq;
}

const CONFLICT_DELETED = 'Сцена удалена на другом устройстве. Ваша работа не потеряна: она останется отдельной сценой.';
const CONFLICT_SCENE = 'Сцена изменена на другом устройстве. Обе версии сохранены: облачная ляжет рядом отдельной сценой.';
const CONFLICT_DRAFT = 'Черновик изменён на другом устройстве. Обе версии сохранены: чужая доступна для восстановления.';
const CONFLICT_ABSENT = 'Работы больше нет в облаке. Она сохранена локально и будет отправлена заново.';

/**
 * Повтор той же операции после потерянного ответа — обычный ход событий, а не редкость:
 * очередь снимает операцию только после ответа. Без этого сравнения он давал бы `409`, то
 * есть вторую копию работы учителя из-за одного потерянного пакета.
 */
function sameWrite(current: DocumentEnvelope, incoming: DocumentEnvelope): boolean {
  return current.documentId === incoming.documentId
    && current.revision === incoming.revision
    && current.updatedAt === incoming.updatedAt
    && JSON.stringify(current.payload) === JSON.stringify(incoming.payload);
}

export class MemoryCloudBackend implements CloudBackend {
  constructor(
    readonly accountId: string,
    private readonly account: MemoryCloudAccount,
    private readonly shares: MemoryCloudShares,
    /** Наблюдатель вызова: бросив отсюда, тест изображает недоступную сеть. */
    private readonly before: (call: MemoryCloudCall) => void | Promise<void> = () => {},
  ) {}

  async putScene(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck> {
    await this.before('putScene');
    const current = this.account.scenes.get(envelope.documentId) ?? null;
    if (current && !current.deleted && current.envelope && sameWrite(current.envelope, envelope)) {
      return { documentId: envelope.documentId, seq: current.seq };
    }
    this.assertPrecondition(current, precondition, 'scene');
    const seq = (this.account.seq += 1);
    this.account.scenes.set(envelope.documentId, { seq, deleted: false, envelope: clone(envelope) });
    return { documentId: envelope.documentId, seq };
  }

  async deleteScene(documentId: string, seq: number): Promise<CloudWriteAck> {
    await this.before('deleteScene');
    const current = this.account.scenes.get(documentId);
    // Удаление идемпотентно и никогда не отвечает «нет такой строки»: потерянный ответ не
    // должен превращаться в конфликт.
    if (!current) return { documentId, seq: this.account.seq };
    if (current.deleted) return { documentId, seq: current.seq };
    if (current.seq !== seq) throw this.conflict(current, 'scene');
    const next = (this.account.seq += 1);
    this.account.scenes.set(documentId, { seq: next, deleted: true, envelope: null });
    return { documentId, seq: next };
  }

  async listScenes(since: number): Promise<CloudSceneList> {
    await this.before('listScenes');
    const cursor = this.account.seq;
    const full = since <= 0 || since > cursor || since < this.account.collectedSeq;
    const changes: CloudSceneChange[] = [];
    const deleted: CloudSceneTombstone[] = [];
    const seenIds = new Set<string>();
    const rows = [...this.account.scenes.entries()].sort((a, b) => a[1].seq - b[1].seq);
    for (const [documentId, row] of rows) {
      if (full) {
        if (row.deleted || !row.envelope) continue;
        seenIds.add(documentId);
        changes.push({ seq: row.seq, envelope: clone(row.envelope) });
        continue;
      }
      if (row.seq <= since) continue;
      seenIds.add(documentId);
      if (row.deleted || !row.envelope) deleted.push({ seq: row.seq, documentId });
      else changes.push({ seq: row.seq, envelope: clone(row.envelope) });
    }
    return { seq: cursor, full, changes, deleted, seenIds };
  }

  async putDraft(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck> {
    await this.before('putDraft');
    const current = this.account.draft;
    if (current && sameWrite(current.envelope, envelope)) {
      return { documentId: current.envelope.documentId, seq: current.seq };
    }
    this.assertPrecondition(current ? { seq: current.seq, deleted: false, envelope: current.envelope } : null, precondition, 'draft');
    // Замена draft целиком — одна операция и один сдвиг счётчика: промежуточного
    // состояния, в котором живого draft нет или их два, не существует.
    const seq = (this.account.seq += 1);
    this.account.draft = { seq, envelope: clone(envelope) };
    return { documentId: envelope.documentId, seq };
  }

  async getDraft(): Promise<CloudDraftSnapshot> {
    await this.before('getDraft');
    const draft = this.account.draft;
    return draft
      ? { seq: draft.seq, document: clone(draft.envelope), seen: true }
      : { seq: null, document: null, seen: false };
  }

  async publishShare(record: ShareRecord): Promise<void> {
    await this.before('publishShare');
    const existing = this.shares.get(record.shareId);
    if (existing) {
      // Точный повтор того же владельца — тот же факт: запись неизменяема.
      const same = existing.owner === this.accountId
        && existing.record.title === record.title
        && existing.record.createdAt === record.createdAt
        && JSON.stringify(existing.record.payload) === JSON.stringify(record.payload);
      if (same) return;
      throw new Error('Ссылку не удалось создать: такой адрес уже занят. Опубликуйте работу ещё раз, ссылка получит новый адрес.');
    }
    this.shares.set(record.shareId, { owner: this.accountId, record: clone(record) });
  }

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    await this.before('fetchShare');
    return readMemoryCloudShare(this.shares, shareId);
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    await this.before('listPublishedShares');
    return sortPublishedShares(
      [...this.shares.values()]
        .filter((item) => item.owner === this.accountId)
        .map(({ record }) => ({ shareId: record.shareId, title: record.title, createdAt: record.createdAt })),
    );
  }

  private assertPrecondition(current: SceneRow | null, precondition: CloudPrecondition, kind: 'scene' | 'draft'): void {
    if (precondition === null) {
      // Tombstone — не отсутствие строки, а зафиксированное удаление: воскресить сцену
      // заголовком «строки нет» нельзя, иначе «удаление побеждает» обходилось бы даром.
      if (current) throw this.conflict(current, kind);
      return;
    }
    if (!current) throw new CloudConflictError(CONFLICT_ABSENT, null);
    if (current.deleted || current.seq !== precondition) throw this.conflict(current, kind);
  }

  private conflict(current: SceneRow, kind: 'scene' | 'draft'): CloudConflictError {
    const message = current.deleted ? CONFLICT_DELETED : kind === 'draft' ? CONFLICT_DRAFT : CONFLICT_SCENE;
    return new CloudConflictError(message, {
      seq: current.seq,
      deleted: current.deleted,
      document: current.envelope ? clone(current.envelope) : null,
    });
  }
}

/** Чтение снимка по ссылке входа не требует: получатель ссылки может быть кем угодно. */
export function readMemoryCloudShare(shares: MemoryCloudShares, shareId: string): ShareFetchOutcome {
  const item = shares.get(shareId);
  return item ? { kind: 'ready', record: clone(item.record) } : { kind: 'not-found' };
}

/** Запись, сделанная другим устройством: тот же сдвиг счётчика, что и у обычной. */
export function writeSceneElsewhere(account: MemoryCloudAccount, envelope: DocumentEnvelope): number {
  const seq = (account.seq += 1);
  account.scenes.set(envelope.documentId, { seq, deleted: false, envelope: clone(envelope) });
  return seq;
}

export function deleteSceneElsewhere(account: MemoryCloudAccount, documentId: string): number {
  const seq = (account.seq += 1);
  account.scenes.set(documentId, { seq, deleted: true, envelope: null });
  return seq;
}

/** Строка исчезла бесследно: её удалили, а tombstone успел собраться. */
export function forgetSceneElsewhere(account: MemoryCloudAccount, documentId: string): void {
  deleteSceneElsewhere(account, documentId);
  collectTombstones(account);
}

export function writeDraftElsewhere(account: MemoryCloudAccount, envelope: DocumentEnvelope): number {
  const seq = (account.seq += 1);
  account.draft = { seq, envelope: clone(envelope) };
  return seq;
}

/** Живые сцены облака — для утверждений теста и для диагностики браузерного прогона. */
export function cloudScenes(account: MemoryCloudAccount): DocumentEnvelope[] {
  return [...account.scenes.values()]
    .filter((row): row is SceneRow & { envelope: DocumentEnvelope } => !row.deleted && row.envelope !== null)
    .map((row) => clone(row.envelope));
}

export function cloudScene(account: MemoryCloudAccount, documentId: string): DocumentEnvelope | null {
  const row = account.scenes.get(documentId);
  return row && !row.deleted && row.envelope ? clone(row.envelope) : null;
}

export function cloudDraft(account: MemoryCloudAccount): DocumentEnvelope | null {
  return account.draft ? clone(account.draft.envelope) : null;
}
