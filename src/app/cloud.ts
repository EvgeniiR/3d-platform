/**
 * Cloud-first библиотека с локальной устойчивостью.
 *
 * Правило одно и оно определяет всё остальное: **пишем всегда сначала на диск**.
 * Для account-namespace владельцем данных является аккаунт, но сеть может отсутствовать,
 * а работа учителя ждать не должна. Поэтому облако не стоит на пути сохранения: запись
 * ложится в scoped локальную очередь в той же транзакции, что и draft/сцена, а отправка
 * происходит потом и может повториться сколько угодно раз.
 *
 * Разрешение расхождений опирается на подтверждённую ревизию: по ней видно, двигалась
 * ли сцена там, а по очереди — двигалась ли она здесь. Если только там — принимаем;
 * если только здесь — отправляем; если с обеих сторон, сохраняются обе версии, и
 * облачная приходит отдельной сценой со свободным названием. Молча выбрать одну из
 * двух учительских работ нельзя.
 */

import type { DocumentEnvelope, SceneSyncState } from './document';
import { copyDocument } from './document';
import type { SceneRepository } from './repository';
import { accountPersistenceScope, cleanSceneTitle } from './repository';
import type { PublishedShare, ShareFetchOutcome, ShareRecord } from './share';

export interface CloudSceneList {
  documents: DocumentEnvelope[];
  /** Все path id записываются до разбора payload, включая повреждённые записи. */
  seenIds: ReadonlySet<string>;
  /** Отсутствие означает удаление только при `true`. */
  complete: boolean;
  unreadable?: readonly { documentId: string; raw?: unknown }[];
}

export interface CloudDraftSnapshot {
  document: DocumentEnvelope | null;
  seen: boolean;
  complete: boolean;
  unreadable?: unknown;
}

export interface CloudBackend {
  /** Чей это аккаунт — чтобы не смешать данные при смене пользователя. */
  readonly accountId: string;
  putScene(envelope: DocumentEnvelope): Promise<void>;
  deleteScene(documentId: string): Promise<void>;
  listScenes(): Promise<CloudSceneList>;
  putDraft(envelope: DocumentEnvelope): Promise<void>;
  getDraft(): Promise<CloudDraftSnapshot>;
  publishShare(record: ShareRecord): Promise<void>;
  fetchShare(shareId: string): Promise<ShareFetchOutcome>;
  /** Запрос обязан быть ограничен owner текущего аккаунта на backend-границе. */
  listPublishedShares(): Promise<PublishedShare[]>;
  deletePublishedShare(shareId: string): Promise<void>;
}

export type CloudState =
  /** Аккаунт не подключён: сцены живут только в этом браузере. */
  | 'off'
  /** Идёт обмен. */
  | 'syncing'
  /** Всё отправлено и получено. */
  | 'synced'
  /** Есть неотправленное: нет сети или обмен ещё не запускался. */
  | 'pending'
  /** Последняя попытка не удалась. */
  | 'error';

export interface CloudStatus {
  state: CloudState;
  /** Сколько операций (включая account draft) ждут отправки. */
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
}

export const OFFLINE_STATUS: CloudStatus = { state: 'off', pending: 0, lastSyncedAt: null, error: null };

/** Значок синхронизации у конкретной сцены. */
export function sceneSyncState(
  documentId: string,
  { connected, pending, failed }: { connected: boolean; pending: ReadonlySet<string>; failed: boolean },
): SceneSyncState {
  if (!connected) return 'local';
  if (!pending.has(documentId)) return 'synced';
  return failed ? 'failed' : 'pending';
}

export function withSyncState(
  envelopes: readonly DocumentEnvelope[],
  context: { connected: boolean; pending: ReadonlySet<string>; failed: boolean },
): DocumentEnvelope[] {
  return envelopes.map((envelope) => ({ ...envelope, sync: sceneSyncState(envelope.documentId, context) }));
}

function message(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Не удалось связаться с облаком';
}

export class CloudSync {
  private running: Promise<CloudStatus> | null = null;
  private rerunRequested = false;
  private replaceRemoteDraftRequested = false;
  private status: CloudStatus = { state: 'pending', pending: 0, lastSyncedAt: null, error: null };

  constructor(
    private readonly repository: SceneRepository,
    private readonly backend: CloudBackend,
    private readonly onStatus: (status: CloudStatus) => void,
  ) {
    const expectedScope = accountPersistenceScope(backend.accountId);
    if (repository.scope !== expectedScope) {
      throw new Error(`CloudSync requires ${expectedScope}, got ${repository.scope}`);
    }
  }

  get accountId(): string {
    return this.backend.accountId;
  }

  current(): CloudStatus {
    return this.status;
  }

  private emit(patch: Partial<CloudStatus>): CloudStatus {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
    return this.status;
  }

  /**
   * Обмен целиком. Параллельные вызовы разделяют promise, но не теряют новый повод:
   * успешный активный проход повторится после них. Ошибка завершает drain, чтобы offline
   * очередь не превратилась в бесконечный цикл без внешнего события retry.
   */
  run(options: { replaceRemoteDraft?: boolean } = {}): Promise<CloudStatus> {
    const replaceRemoteDraft = options.replaceRemoteDraft === true;
    if (this.running) {
      this.rerunRequested = true;
      this.replaceRemoteDraftRequested ||= replaceRemoteDraft;
      return this.running;
    }
    this.running = this.drain(replaceRemoteDraft).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async drain(initialReplaceRemoteDraft: boolean): Promise<CloudStatus> {
    let replaceRemoteDraft = initialReplaceRemoteDraft;
    for (;;) {
      this.rerunRequested = false;
      replaceRemoteDraft ||= this.replaceRemoteDraftRequested;
      this.replaceRemoteDraftRequested = false;
      const status = await this.exchange(replaceRemoteDraft);
      if (status.state === 'error' || !this.rerunRequested) return status;
      replaceRemoteDraft = false;
    }
  }

  private async exchange(replaceRemoteDraft: boolean): Promise<CloudStatus> {
    this.emit({ state: 'syncing', error: null });
    try {
      // Сначала приём, потом отправка. В обратном порядке местная правка успевала бы
      // затереть чужую до того, как мы о ней узнаем, и расхождение осталось бы незамеченным.
      await this.pull(replaceRemoteDraft);
      await this.push();
      const pending = await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER);
      return this.emit({
        state: pending.length > 0 ? 'pending' : 'synced',
        pending: pending.length,
        lastSyncedAt: new Date().toISOString(),
        error: null,
      });
    } catch (error) {
      const pending = await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER).catch(() => []);
      return this.emit({ state: 'error', pending: pending.length, error: message(error) });
    }
  }

  /** Отправка накопленного. Порядок операций сохраняется: он и есть история изменений. */
  private async push(): Promise<void> {
    for (;;) {
      const batch = await this.repository.pendingOperations(25);
      if (batch.length === 0) return;
      for (const operation of batch) {
        try {
          if (operation.operation === 'delete') {
            await this.backend.deleteScene(operation.documentId);
          } else if (operation.operation === 'put-draft') {
            await this.backend.putDraft(operation.envelope);
            await this.repository.markDraftSynced(operation.envelope.revision);
          } else {
            await this.backend.putScene(operation.envelope);
            await this.repository.markSynced(operation.documentId, operation.envelope.revision);
          }
        } catch (error) {
          await this.repository.markOperationFailed(operation.id, message(error));
          throw error;
        }
        await this.repository.completeOperation(operation.id);
      }
      if (batch.length < 25) return;
    }
  }

  /** Приём того, что появилось или изменилось на другом устройстве. */
  private async pull(replaceRemoteDraft: boolean): Promise<void> {
    await this.pullDraft(replaceRemoteDraft);
    const remote = await this.backend.listScenes();
    const pendingOperations = await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER);
    const pending = new Set(
      pendingOperations
        .filter((operation) => operation.operation !== 'put-draft')
        .map((operation) => operation.documentId),
    );
    const pendingDeletes = new Set(
      pendingOperations
        .filter((operation) => operation.operation === 'delete')
        .map((operation) => operation.documentId),
    );

    for (const incoming of remote.documents) {
      const local = await this.repository.getScene(incoming.documentId);
      if (!local) {
        // Offline delete is represented by absence locally plus an outbox tombstone.
        // The still-present remote snapshot is stale until push applies that tombstone.
        if (pendingDeletes.has(incoming.documentId)) continue;
        await this.accept(incoming);
        continue;
      }
      const synced = await this.repository.syncedRevision(incoming.documentId);
      const movedThere = synced === null || incoming.revision !== synced;
      const movedHere = pending.has(incoming.documentId);

      // Обе стороны ушли от общего предка. Здешняя работа остаётся на месте, облачная
      // приходит рядом: выбирать за учителя, какую из двух потерять, нельзя.
      if (movedHere && movedThere) await this.acceptAsCopy(incoming);
      else if (movedThere) await this.accept(incoming);
    }

    // Сцена, которой нет в облаке, но приём которой когда-то подтверждался и которая
    // сейчас ничего не ждёт в очереди, была удалена на другом устройстве.
    if (!remote.complete) return;
    let cursor: string | null = null;
    do {
      const page: { items: DocumentEnvelope[]; cursor: string | null } = await this.repository.listScenes(cursor, 50);
      for (const local of page.items) {
        if (remote.seenIds.has(local.documentId) || pending.has(local.documentId)) continue;
        if ((await this.repository.syncedRevision(local.documentId)) === null) continue;
        await this.repository.removeRemoteScene(local.documentId);
      }
      cursor = page.cursor;
    } while (cursor);
  }

  private async pullDraft(replaceRemoteDraft: boolean): Promise<void> {
    const remote = await this.backend.getDraft();
    // Отсутствующий или неразбираемый draft не доказывает, что исправный локальный
    // draft надо удалить. Удаление draft не входит в текущий продуктовый контракт.
    if (!remote.complete || !remote.seen || !remote.document) return;
    const incoming = remote.document;
    const local = await this.repository.getDraft();
    if (!local) {
      await this.repository.acceptRemoteDraft(incoming);
      return;
    }
    const pending = (await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER))
      .some((item) => item.operation === 'put-draft');
    const synced = await this.repository.draftSyncedRevision();
    const movedThere = synced === null
      || incoming.documentId !== local.documentId
      || incoming.revision !== synced;
    if (!movedThere) return;
    if (pending || !replaceRemoteDraft) {
      // Активный локальный draft и его очередь остаются на месте, а удалённая ветка —
      // доступной в recovery. Только стартовая гидрация до выбора React-документа
      // вправе заменить чистый кэш на месте.
      await this.repository.preserveDraftRecovery(incoming);
    } else {
      await this.repository.acceptRemoteDraft(incoming);
    }
  }

  /** Название уникально и локально: пришедшая сцена не должна занять чужое имя. */
  private async accept(incoming: DocumentEnvelope): Promise<void> {
    const title = cleanSceneTitle(incoming.payload.scene.title);
    const clash = title ? await this.repository.findSceneByTitle(title) : null;
    if (clash && clash.documentId !== incoming.documentId) {
      await this.acceptAsCopy(incoming);
      return;
    }
    await this.repository.acceptRemoteScene(incoming);
  }

  private async acceptAsCopy(incoming: DocumentEnvelope): Promise<void> {
    const desired = cleanSceneTitle(incoming.payload.scene.title);
    const unique = await this.repository.suggestUniqueSceneTitle(desired, undefined, true);
    const copy = copyDocument(incoming.payload, 'user');
    await this.repository.saveScene({ ...copy, scene: { ...copy.scene, title: unique } }, null);
  }

  async publishShare(record: ShareRecord): Promise<void> {
    await this.backend.publishShare(record);
  }

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    return this.backend.fetchShare(shareId);
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    return this.backend.listPublishedShares();
  }

  async deletePublishedShare(shareId: string): Promise<void> {
    await this.backend.deletePublishedShare(shareId);
  }
}
