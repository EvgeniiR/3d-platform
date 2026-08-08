/**
 * Облачный слой поверх локального хранилища.
 *
 * Правило одно и оно определяет всё остальное: **пишем всегда сначала на диск**.
 * Сеть может отсутствовать, аккаунт может быть не подключён, а работа учителя ждать
 * не должна — поэтому облако никогда не стоит на пути сохранения. Каждая запись
 * ложится в локальную очередь в той же транзакции, что и сама сцена, а отправка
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
import { cleanSceneTitle } from './repository';
import type { ShareRecord } from './share';

export interface CloudBackend {
  /** Чей это аккаунт — чтобы не смешать данные при смене пользователя. */
  readonly accountId: string;
  putScene(envelope: DocumentEnvelope): Promise<void>;
  deleteScene(documentId: string): Promise<void>;
  listScenes(): Promise<DocumentEnvelope[]>;
  publishShare(record: ShareRecord): Promise<void>;
  fetchShare(shareId: string): Promise<ShareRecord | null>;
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
  /** Сколько сцен ждут отправки. */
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
  private status: CloudStatus = { state: 'pending', pending: 0, lastSyncedAt: null, error: null };

  constructor(
    private readonly repository: SceneRepository,
    private readonly backend: CloudBackend,
    private readonly onStatus: (status: CloudStatus) => void,
  ) {}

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

  /** Обмен целиком. Параллельные вызовы разделяют один проход. */
  run(): Promise<CloudStatus> {
    if (this.running) return this.running;
    this.running = this.exchange().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async exchange(): Promise<CloudStatus> {
    this.emit({ state: 'syncing', error: null });
    try {
      // Сначала приём, потом отправка. В обратном порядке местная правка успевала бы
      // затереть чужую до того, как мы о ней узнаем, и расхождение осталось бы незамеченным.
      await this.pull();
      await this.push();
      const pending = await this.repository.pendingDocumentIds();
      return this.emit({
        state: pending.size > 0 ? 'pending' : 'synced',
        pending: pending.size,
        lastSyncedAt: new Date().toISOString(),
        error: null,
      });
    } catch (error) {
      const pending = await this.repository.pendingDocumentIds().catch(() => new Set<string>());
      return this.emit({ state: 'error', pending: pending.size, error: message(error) });
    }
  }

  /** Отправка накопленного. Порядок операций сохраняется: он и есть история изменений. */
  private async push(): Promise<void> {
    for (;;) {
      const batch = await this.repository.pendingOperations(25);
      if (batch.length === 0) return;
      for (const operation of batch) {
        if (operation.operation === 'delete') {
          await this.backend.deleteScene(operation.documentId);
        } else {
          await this.backend.putScene(operation.envelope);
          await this.repository.markSynced(operation.documentId, operation.envelope.revision);
        }
        await this.repository.completeOperation(operation.id);
      }
      if (batch.length < 25) return;
    }
  }

  /** Приём того, что появилось или изменилось на другом устройстве. */
  private async pull(): Promise<void> {
    const remote = await this.backend.listScenes();
    const pending = await this.repository.pendingDocumentIds();
    const remoteIds = new Set(remote.map((item) => item.documentId));

    for (const incoming of remote) {
      const local = await this.repository.getScene(incoming.documentId);
      if (!local) {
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
    let cursor: string | null = null;
    do {
      const page: { items: DocumentEnvelope[]; cursor: string | null } = await this.repository.listScenes(cursor, 50);
      for (const local of page.items) {
        if (remoteIds.has(local.documentId) || pending.has(local.documentId)) continue;
        if ((await this.repository.syncedRevision(local.documentId)) === null) continue;
        await this.repository.deleteScene(local.documentId);
        // Удаление отражает облако, отправлять его обратно не нужно.
        for (const item of await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER)) {
          if (item.operation === 'delete' && item.documentId === local.documentId) {
            await this.repository.completeOperation(item.id);
          }
        }
      }
      cursor = page.cursor;
    } while (cursor);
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

  async fetchShare(shareId: string): Promise<ShareRecord | null> {
    return this.backend.fetchShare(shareId);
  }
}
