/**
 * Cloud-first библиотека с локальной устойчивостью.
 *
 * Правило одно и оно определяет всё остальное: **пишем всегда сначала на диск**.
 * Для account-namespace владельцем данных является аккаунт, но сеть может отсутствовать,
 * а работа учителя ждать не должна. Поэтому облако не стоит на пути сохранения: запись
 * ложится в scoped локальную очередь в той же транзакции, что и draft/сцена, а отправка
 * происходит потом и может повториться сколько угодно раз.
 *
 * **Расхождения определяет сервер.** Каждая запись предъявляет `seq` строки, который
 * подтвердило облако (`If-Match`), либо заявляет, что строки нет вовсе. Не выполненное
 * предусловие — это `409` с текущим состоянием строки, и разрешается он по матрице из
 * `docs/backend-api.md`. Прежняя чисто местная детекция (по подтверждённой ревизии)
 * пропускала гонку «pull прошёл, чужая запись успела раньше нашей» и молча затирала чужую
 * работу; ветка разрешения в `pull` осталась, но теперь она оптимизация, а не арбитр.
 *
 * Правило D-022 не изменилось: если работа ушла от общего предка с обеих сторон,
 * сохраняются обе версии. Молча выбрать одну из двух учительских работ нельзя.
 */

import type { DocumentEnvelope, SceneSyncState } from './document';
import { copyDocument } from './document';
import type { SceneRepository } from './repository';
import { accountPersistenceScope, cleanSceneTitle } from './repository';
import type { PublishedShare, ShareFetchOutcome, ShareRecord } from './share';

/**
 * Предусловие записи. Число — `seq` строки, которую мы видели (`If-Match`); `null` —
 * «строки нет, я её создаю» (`If-None-Match: *`). Третьего варианта нет: безусловная
 * перезапись и есть та дыра в детекции, ради которой заведён `seq`.
 */
export type CloudPrecondition = number | null;

/** Подтверждение записи: строка получила новый `seq`, он же предусловие следующей. */
export interface CloudWriteAck {
  documentId: string;
  seq: number;
}

/** Изменившаяся строка вместе с её собственным `seq`: `seq` идёт рядом с записью, а не внутри. */
export interface CloudSceneChange {
  seq: number;
  envelope: DocumentEnvelope;
}

/** Удаление приезжает явным фактом (tombstone), а не выводится из отсутствия в списке. */
export interface CloudSceneTombstone {
  seq: number;
  documentId: string;
}

export interface CloudSceneList {
  /**
   * Новый курсор — значение счётчика библиотеки на момент чтения. Сохраняется только
   * после того, как весь ответ применён: при обрыве часть изменений приедет повторно,
   * и это дешевле, чем потерять изменение.
   */
  seq: number;
  /**
   * Ответ является полным списком библиотеки. Только в этом случае отсутствие сцены —
   * доказательство удаления. Понятия «запрос удался целиком» здесь нет: неуспешный
   * запрос не возвращается значением, он бросает.
   */
  full: boolean;
  changes: readonly CloudSceneChange[];
  deleted: readonly CloudSceneTombstone[];
  /** Все пришедшие documentId, включая записи, чей payload разобрать не удалось. */
  seenIds: ReadonlySet<string>;
  /**
   * Результат клиентского разбора, а не поле протокола: запись могла лечь до ужесточения
   * валидатора, и «непонятная запись» не должна выглядеть удалением.
   */
  unreadable?: readonly { documentId: string; raw?: unknown }[];
}

export interface CloudDraftSnapshot {
  /** `seq` строки draft для последующего `If-Match`; `null` — draft в облаке нет. */
  seq: number | null;
  document: DocumentEnvelope | null;
  seen: boolean;
  unreadable?: unknown;
}

/** Состояние строки на сервере в момент отказа предусловия. */
export interface CloudConflictState {
  seq: number;
  /** На сервере tombstone; тогда `document` равен `null`. */
  deleted: boolean;
  document: DocumentEnvelope | null;
}

/**
 * Предусловие не выполнено. Это не отказ, а сообщение о расхождении: разрешается по
 * матрице `409` за конечное число шагов. `current === null` означает, что строки нет
 * вовсе, — курсор устарел или базу восстановили из копии.
 */
export class CloudConflictError extends Error {
  constructor(message: string, readonly current: CloudConflictState | null) {
    super(message);
    this.name = 'CloudConflictError';
  }
}

/**
 * Постоянный отказ (`400`, `403`, `413`): то же тело даст тот же ответ. Операция
 * снимается с очереди навсегда, работа остаётся на диске, а причина показывается
 * учителю в списке «не отправлено». Иначе одна такая операция заклинила бы всю очередь.
 */
export class CloudRejectedError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'CloudRejectedError';
  }
}

/**
 * Сессии нет или она истекла. Временный отказ, но сам собой он не проходит: очередь
 * сохраняется целиком, а повтор становится возможен после входа.
 */
export class CloudUnauthenticatedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudUnauthenticatedError';
  }
}

export interface CloudBackend {
  /** Чей это аккаунт — чтобы не смешать данные при смене пользователя. */
  readonly accountId: string;
  putScene(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck>;
  /** Удаление идемпотентно: повтор по уже удалённой строке — успех, а не конфликт. */
  deleteScene(documentId: string, seq: number): Promise<CloudWriteAck>;
  /** `since` — последний целиком применённый курсор; `0` запрашивает полный список. */
  listScenes(since: number): Promise<CloudSceneList>;
  putDraft(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck>;
  getDraft(): Promise<CloudDraftSnapshot>;
  publishShare(record: ShareRecord): Promise<void>;
  fetchShare(shareId: string): Promise<ShareFetchOutcome>;
  /** Запрос обязан быть ограничен owner текущего аккаунта на backend-границе. */
  listPublishedShares(): Promise<PublishedShare[]>;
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

/** Тот же признак «это тот же факт», по которому сервер отличает повтор от расхождения. */
function sameDocument(local: DocumentEnvelope, incoming: DocumentEnvelope): boolean {
  return local.revision === incoming.revision
    && local.updatedAt === incoming.updatedAt
    && JSON.stringify(local.payload) === JSON.stringify(incoming.payload);
}

/**
 * Сколько разрешений `409` с повтором позволено на весь обмен. Счёт идёт не по операции:
 * два одновременно открытых устройства иначе разрешали бы конфликты друг друга по кругу
 * и не расходились бы никогда. Исчерпанный бюджет означает «ждём следующего повода».
 */
class RetryBudget {
  constructor(private left: number) {}

  spend(): boolean {
    if (this.left <= 0) return false;
    this.left -= 1;
    return true;
  }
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
    // «Один повтор за обмен» считается на весь обмен, а не на операцию, и счётчик живёт
    // здесь: без этого ограничения два открытых устройства встают в livelock на
    // автосохранениях draft — каждое разрешает чужой 409 и тут же получает следующий.
    const retries = new RetryBudget(1);
    try {
      // Сначала приём, потом отправка. В обратном порядке местная правка успевала бы
      // затереть чужую до того, как мы о ней узнаем, и расхождение осталось бы незамеченным.
      await this.pull(replaceRemoteDraft);
      await this.push(retries);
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

  /**
   * Отправка накопленного. Порядок операций сохраняется: он и есть история изменений.
   *
   * Каждая отвергнутая операция либо повторяется, либо снимается с очереди навсегда —
   * третьего поведения нет. Постоянный отказ (`400`, `403`, `413`) уходит в список
   * «не отправлено» и очередь не блокирует; временный оставляет её нетронутой и
   * прекращает обмен до следующего повода.
   */
  private async push(retries: RetryBudget): Promise<void> {
    let head: number | null = null;
    for (;;) {
      const batch = await this.repository.pendingOperations(25);
      if (batch.length === 0) return;
      // Очередь не сдвинулась после целого прохода — дальше идти некуда: лучше закончить
      // обмен, чем крутиться на одной и той же операции.
      if (batch[0].id === head) return;
      head = batch[0].id;
      for (const operation of batch) {
        try {
          if (operation.operation === 'delete') await this.pushDelete(operation, retries);
          else if (operation.operation === 'put-draft') await this.pushDraft(operation.envelope, retries);
          else await this.pushScene(operation.envelope);
        } catch (error) {
          if (error instanceof CloudRejectedError) {
            // Работа цела и лежит на диске; в облако она не поедет, пока учитель не
            // отправит её заново из списка «не отправлено».
            await this.repository.rejectOperation(operation.id, error.message);
            continue;
          }
          await this.repository.markOperationFailed(operation.id, message(error));
          throw error;
        }
        await this.repository.completeOperation(operation.id);
      }
      // Очередь перечитывается целиком: разрешение расхождения могло само поставить в
      // неё работу (копию облачной ветки или местную правку под новым documentId), и
      // остановиться сейчас значило бы оставить её ждать следующего повода.
    }
  }

  /**
   * Запись именованной сцены. Три исхода `409` из матрицы контракта разрешаются здесь,
   * и ни один из них не оставляет работу без владельца.
   */
  private async pushScene(envelope: DocumentEnvelope): Promise<void> {
    const synced = await this.repository.syncedPoint(envelope.documentId);
    let precondition: CloudPrecondition = synced?.seq ?? null;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const ack = await this.backend.putScene(envelope, precondition);
        await this.repository.markSynced({
          documentId: envelope.documentId,
          revision: envelope.revision,
          seq: ack.seq,
        });
        return;
      } catch (error) {
        if (!(error instanceof CloudConflictError)) throw error;
        const current = error.current;
        // Строки нет вовсе: наш курсор устарел или базу восстановили из копии.
        if (current === null) {
          if (attempt > 0) throw error;
          precondition = null;
          continue;
        }
        if (current.deleted) {
          // Удаление побеждает: воскресить строку нельзя, поэтому местная правка
          // сохраняется отдельной сценой с новым documentId и свободным названием.
          await this.keepLocalAfterRemoteDelete(envelope.documentId);
          return;
        }
        // Сцену изменили на другом устройстве после нашего pull. Облачная ложится рядом
        // отдельной сценой, местная остаётся на месте и поверх чужой не отправляется.
        // Подтверждённой для строки становится облачная точка: без этого следующая
        // отправка снова упёрлась бы в тот же 409 и завела бы вторую копию.
        if (current.document) await this.acceptAsCopy(current.document);
        await this.repository.markSynced({
          documentId: envelope.documentId,
          revision: current.document?.revision ?? envelope.revision,
          seq: current.seq,
        });
        return;
      }
    }
  }

  /**
   * Удаление исполняется в любом случае: явное подтверждённое удаление — решение
   * учителя, а правка — нет. Но чужая правка, которую удаление застало, уходит в
   * recovery, а не исчезает.
   */
  private async pushDelete(
    operation: { documentId: string; seq: number | null },
    retries: RetryBudget,
  ): Promise<void> {
    // Сцены, которую ни разу не подтвердило облако, там может не быть вовсе: удаление
    // никогда не отвечает `404`, поэтому предъявленный `seq` в этом случае безразличен.
    try {
      await this.backend.deleteScene(operation.documentId, operation.seq ?? 0);
    } catch (error) {
      if (!(error instanceof CloudConflictError) || !error.current || !retries.spend()) throw error;
      if (error.current.document) await this.repository.preserveSceneRecovery(error.current.document);
      await this.backend.deleteScene(operation.documentId, error.current.seq);
    }
  }

  /**
   * Account draft. Один повтор за обмен: чужая ветка уходит в recovery, местный draft и
   * его очередь остаются на месте, и повторно тот же 409 в этом обмене не разрешается.
   */
  private async pushDraft(envelope: DocumentEnvelope, retries: RetryBudget): Promise<void> {
    const synced = await this.repository.draftSyncedPoint();
    let precondition: CloudPrecondition = synced?.seq ?? null;
    for (;;) {
      try {
        const ack = await this.backend.putDraft(envelope, precondition);
        await this.repository.markDraftSynced({
          documentId: envelope.documentId,
          revision: envelope.revision,
          seq: ack.seq,
        });
        return;
      } catch (error) {
        if (!(error instanceof CloudConflictError)) throw error;
        const current = error.current;
        if (current?.document) await this.repository.preserveDraftRecovery(current.document);
        if (!retries.spend()) throw error;
        precondition = current === null || current.deleted ? null : current.seq;
      }
    }
  }

  /** Приём того, что появилось или изменилось на другом устройстве. */
  private async pull(replaceRemoteDraft: boolean): Promise<void> {
    await this.pullDraft(replaceRemoteDraft);
    const remote = await this.backend.listScenes(await this.repository.cloudCursor());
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

    for (const { seq, envelope: incoming } of remote.changes) {
      const local = await this.repository.getScene(incoming.documentId);
      if (!local) {
        // Offline delete is represented by absence locally plus an outbox tombstone.
        // The still-present remote snapshot is stale until push applies that tombstone.
        if (pendingDeletes.has(incoming.documentId)) continue;
        await this.accept(incoming, seq);
        continue;
      }
      const synced = await this.repository.syncedPoint(incoming.documentId);
      // Наша же запись, доехавшая раньше своего ответа: обрыв между записью на сервере и
      // подтверждением — обычный ход событий, а не расхождение. То же сравнение делает
      // сервер перед выдачей `409`; без него один потерянный пакет заводил бы вторую
      // копию работы учителя.
      if (sameDocument(local, incoming)) {
        await this.repository.markSynced({ documentId: incoming.documentId, revision: incoming.revision, seq });
        continue;
      }
      const movedThere = synced === null || synced.seq !== seq;
      const movedHere = pending.has(incoming.documentId);

      // Обе стороны ушли от общего предка. Здешняя работа остаётся на месте, облачная
      // приходит рядом: выбирать за учителя, какую из двух потерять, нельзя.
      //
      // Эта ветка — оптимизация: она экономит выгрузку сотен килобайт, которые сервер
      // всё равно отклонит. Авторитет принадлежит ответу `409` в `pushScene`, и обе
      // ветки разрешают расхождение одинаково — иначе исход зависел бы от того, кто
      // успел первым. Подтверждённой точкой становится облачная, поэтому ждущая в
      // очереди местная правка отправляется следующим шагом уже законно.
      if (movedHere && movedThere) {
        await this.acceptAsCopy(incoming);
        await this.repository.markSynced({ documentId: incoming.documentId, revision: incoming.revision, seq });
      } else if (movedThere) {
        await this.accept(incoming, seq);
      }
    }

    for (const tombstone of remote.deleted) {
      // Местная правка той же сцены разрешается авторитетно на отправке (`409` с
      // `current.deleted`), где она сохраняется отдельной сценой. Забрать её здесь
      // значило бы принять решение раньше, чем сервер подтвердил удаление.
      if (pending.has(tombstone.documentId)) continue;
      await this.repository.removeRemoteScene(tombstone.documentId);
    }

    // Полный список — единственный случай, когда отсутствие сцены доказывает удаление.
    // При инкрементальном ответе удаление приезжает tombstone'ом и уже применено выше.
    if (remote.full) {
      let cursor: string | null = null;
      do {
        const page: { items: DocumentEnvelope[]; cursor: string | null } = await this.repository.listScenes(cursor, 50);
        for (const local of page.items) {
          if (remote.seenIds.has(local.documentId) || pending.has(local.documentId)) continue;
          if ((await this.repository.syncedPoint(local.documentId)) === null) continue;
          await this.repository.removeRemoteScene(local.documentId);
        }
        cursor = page.cursor;
      } while (cursor);
    }

    // Курсор двигается только после того, как весь ответ применён: при обрыве часть
    // изменений приедет ещё раз, и это дешевле, чем не узнать о них никогда.
    await this.repository.setCloudCursor(remote.seq);
  }

  private async pullDraft(replaceRemoteDraft: boolean): Promise<void> {
    const remote = await this.backend.getDraft();
    // Отсутствующий или неразбираемый draft не доказывает, что исправный локальный
    // draft надо удалить. Удаление draft не входит в текущий продуктовый контракт.
    if (!remote.seen || !remote.document || remote.seq === null) return;
    const incoming = remote.document;
    const local = await this.repository.getDraft();
    if (!local) {
      await this.repository.acceptRemoteDraft(incoming, remote.seq);
      return;
    }
    // Наш же draft, доехавший раньше своего ответа: он не чужая ветка и в recovery ему
    // делать нечего.
    if (sameDocument(local, incoming)) {
      await this.repository.markDraftSynced({
        documentId: incoming.documentId,
        revision: incoming.revision,
        seq: remote.seq,
      });
      return;
    }
    const pending = (await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER))
      .some((item) => item.operation === 'put-draft');
    const synced = await this.repository.draftSyncedPoint();
    // Строка draft одна, но её documentId меняется, поэтому сравнивается `seq` строки, а
    // не номер ревизии: с общего предка обе стороны дают одинаковый номер.
    const movedThere = synced === null || synced.seq !== remote.seq;
    if (!movedThere) return;
    if (pending || !replaceRemoteDraft) {
      // Активный локальный draft и его очередь остаются на месте, а удалённая ветка —
      // доступной в recovery. Только стартовая гидрация до выбора React-документа
      // вправе заменить чистый кэш на месте.
      await this.repository.preserveDraftRecovery(incoming);
    } else {
      await this.repository.acceptRemoteDraft(incoming, remote.seq);
    }
  }

  /**
   * Удаление приехало навстречу местной правке. Прежняя строка остаётся tombstone, а
   * работа, которую удаление застало, ложится отдельной сценой: удаление побеждает, но
   * ничего не уносит с собой.
   */
  private async keepLocalAfterRemoteDelete(documentId: string): Promise<void> {
    const local = await this.repository.getScene(documentId);
    if (!local) return;
    // Сначала уходит прежняя строка — вместе с ней освобождается название, поэтому
    // работа обычно сохраняет своё имя, а не получает суффикс на ровном месте.
    await this.repository.removeRemoteScene(documentId);
    const title = await this.repository.suggestUniqueSceneTitle(cleanSceneTitle(local.payload.scene.title));
    const copy = copyDocument(local.payload, 'user');
    await this.repository.saveScene({ ...copy, scene: { ...copy.scene, title } }, null);
  }

  /** Название уникально и локально: пришедшая сцена не должна занять чужое имя. */
  private async accept(incoming: DocumentEnvelope, seq: number): Promise<void> {
    const title = cleanSceneTitle(incoming.payload.scene.title);
    const clash = title ? await this.repository.findSceneByTitle(title) : null;
    if (clash && clash.documentId !== incoming.documentId) {
      await this.acceptAsCopy(incoming);
      return;
    }
    await this.repository.acceptRemoteScene(incoming, seq);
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
}
