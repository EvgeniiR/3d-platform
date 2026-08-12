/**
 * `CloudBackend` поверх `fetch` — единственное место клиента, знающее про HTTP.
 *
 * Слой намеренно тонкий: очередь, порядок и разрешение расхождений живут в
 * `src/app/cloud.ts`. Здесь только перевод оболочки документа в тело запроса и обратно,
 * условные заголовки и разбор ответа по таблице кодов `docs/backend-api.md`.
 *
 * Сессия — `HttpOnly` cookie того же origin, поэтому у клиента нет ни токена, ни логики
 * его обновления: `credentials: 'same-origin'` — вся авторизация запроса целиком.
 * Кросс-доменных запросов нет, поэтому нет ни CORS-заголовков, ни preflight.
 *
 * Разбор ответа держится одного правила из контракта: решение принимается только по паре
 * «HTTP-статус + `code`», а `error.message` показывается учителю дословно. Ось
 * «постоянный/временный» не имеет промежуточной степени — каждая отвергнутая операция
 * либо повторяется, либо снимается с очереди навсегда.
 */

import {
  CloudConflictError,
  CloudRejectedError,
  CloudUnauthenticatedError,
  type CloudBackend,
  type CloudConflictState,
  type CloudDraftSnapshot,
  type CloudPrecondition,
  type CloudSceneChange,
  type CloudSceneList,
  type CloudSceneTombstone,
  type CloudWriteAck,
} from '../app/cloud';
import {
  checkedCloudDocumentId,
  checkedCloudPayload,
  checkedCloudRevision,
  checkedCloudShareId,
  checkedCloudTimestamp,
  checkedCloudTitle,
  isCloudRevision,
  isCloudTimestamp,
} from '../app/cloudLimits';
import { envelopeDocument, type DocumentEnvelope } from '../app/document';
import { parseDocument } from '../app/persist';
import {
  isShareId,
  parseShareRecord,
  sortPublishedShares,
  type PublishedShare,
  type ShareFetchOutcome,
  type ShareRecord,
} from '../app/share';
import { reportSignedOut } from '../auth/authService';
import { CLOUD_API_BASE } from './config';

/** Нейтральный текст для всего, что не является достоверным ответом сервера. */
const OFFLINE_MESSAGE = 'Не удалось связаться с облаком. Работа сохранена локально, попробуйте повторить позже.';

interface ErrorBody {
  error?: { code?: unknown; message?: unknown };
  current?: unknown;
}

/** Запись документа в теле запроса и ответа: те же поля оболочки без маркеров формата. */
interface DocumentBody {
  documentId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: string;
  title: string;
  payload: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Клиентская проверка пределов — вежливость, а не защита: авторитет у серверного `413`.
 * Но выдать причину до отправки дешевле, чем выгрузить мегабайт ради того же ответа.
 */
function toBody(envelope: DocumentEnvelope): DocumentBody {
  try {
    // Размер меряется по компактной записи, а уезжает объект: строкой payload был только
    // потому, что Firestore не хранит массив внутри массива.
    checkedCloudPayload(envelope.payload);
    return {
      documentId: checkedCloudDocumentId(envelope.documentId),
      revision: checkedCloudRevision(envelope.revision),
      createdAt: checkedCloudTimestamp(envelope.createdAt, 'createdAt'),
      updatedAt: checkedCloudTimestamp(envelope.updatedAt, 'updatedAt'),
      source: envelope.source,
      title: checkedCloudTitle(envelope.title),
      payload: envelope.payload,
    };
  } catch (error) {
    // Повтор бессмыслен: то же тело даст тот же ответ. Работа остаётся на диске, а
    // причина попадёт в список «не отправлено».
    throw new CloudRejectedError(
      error instanceof Error ? error.message : 'Работа не подходит для облака и сохранена локально.',
      'payload-too-large',
    );
  }
}

/**
 * Обратный перевод. Сервер уже проверил запись, но клиент обязан прочитать её сам:
 * строка могла лечь до ужесточения валидатора, и «непонятная запись» не должна
 * выглядеть ни удалением, ни исправным документом.
 */
function fromBody(raw: unknown, expectedDocumentId?: string): DocumentEnvelope | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.documentId !== 'string' || (expectedDocumentId && raw.documentId !== expectedDocumentId)) return null;
  if (!isCloudRevision(raw.revision)) return null;
  if (!isCloudTimestamp(raw.createdAt) || !isCloudTimestamp(raw.updatedAt)) return null;
  if (typeof raw.source !== 'string' || typeof raw.title !== 'string') return null;
  const parsed = parseDocument(raw.payload);
  if (!parsed.ok) return null;
  // Те же четыре сверки, что делает сервер: оболочка денормализована ради списка, и
  // разъехавшаяся оболочка означала бы список, который врёт.
  if (parsed.document.documentId !== raw.documentId
    || parsed.document.revision !== raw.revision
    || parsed.document.provenance.source !== raw.source
    || parsed.document.scene.title !== raw.title) return null;
  return envelopeDocument(parsed.document, { createdAt: raw.createdAt }, raw.updatedAt);
}

function conflictState(raw: unknown): CloudConflictState | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.seq !== 'number') return null;
  const deleted = raw.deleted === true;
  return { seq: raw.seq, deleted, document: deleted ? null : fromBody(raw.document) };
}

function seqOf(raw: unknown, documentId: string): CloudWriteAck {
  if (!isRecord(raw) || typeof raw.seq !== 'number') {
    // Ответ без нового `seq` нельзя записать как подтверждение: следующая запись
    // предъявила бы неизвестно что. Для очереди это временный сбой.
    throw new Error(OFFLINE_MESSAGE);
  }
  return { documentId: typeof raw.documentId === 'string' ? raw.documentId : documentId, seq: raw.seq };
}

/** Условные заголовки. Ровно один из двух обязателен на каждой записи. */
function precondition(value: CloudPrecondition): Record<string, string> {
  return value === null ? { 'if-none-match': '*' } : { 'if-match': String(value) };
}

export class HttpBackend implements CloudBackend {
  constructor(readonly accountId: string, private readonly base: string = CLOUD_API_BASE) {}

  async putScene(envelope: DocumentEnvelope, expected: CloudPrecondition): Promise<CloudWriteAck> {
    const body = toBody(envelope);
    const answer = await this.send(`/scenes/${encodeURIComponent(body.documentId)}`, {
      method: 'PUT',
      headers: precondition(expected),
      body,
    });
    return seqOf(answer, body.documentId);
  }

  async deleteScene(documentId: string, seq: number): Promise<CloudWriteAck> {
    const answer = await this.send(`/scenes/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      headers: { 'if-match': String(seq) },
    });
    return seqOf(answer, documentId);
  }

  async listScenes(since: number): Promise<CloudSceneList> {
    const answer = await this.send(`/scenes?since=${since > 0 ? since : 0}`, { method: 'GET' });
    if (!isRecord(answer) || typeof answer.seq !== 'number') throw new Error(OFFLINE_MESSAGE);
    const changes: CloudSceneChange[] = [];
    const deleted: CloudSceneTombstone[] = [];
    const seenIds = new Set<string>();
    const unreadable: { documentId: string; raw?: unknown }[] = [];
    for (const raw of Array.isArray(answer.changes) ? answer.changes : []) {
      if (!isRecord(raw) || typeof raw.documentId !== 'string' || typeof raw.seq !== 'number') continue;
      // Идентификатор остаётся свидетельством записи, даже если содержимое непонятно.
      seenIds.add(raw.documentId);
      const envelope = fromBody(raw, raw.documentId);
      if (envelope) changes.push({ seq: raw.seq, envelope });
      else unreadable.push({ documentId: raw.documentId, raw });
    }
    for (const raw of Array.isArray(answer.deleted) ? answer.deleted : []) {
      if (!isRecord(raw) || typeof raw.documentId !== 'string' || typeof raw.seq !== 'number') continue;
      seenIds.add(raw.documentId);
      deleted.push({ seq: raw.seq, documentId: raw.documentId });
    }
    return { seq: answer.seq, full: answer.full === true, changes, deleted, seenIds, unreadable };
  }

  async putDraft(envelope: DocumentEnvelope, expected: CloudPrecondition): Promise<CloudWriteAck> {
    const body = toBody(envelope);
    const answer = await this.send('/draft', { method: 'PUT', headers: precondition(expected), body });
    return seqOf(answer, body.documentId);
  }

  async getDraft(): Promise<CloudDraftSnapshot> {
    const answer = await this.send('/draft', { method: 'GET' });
    if (!isRecord(answer)) throw new Error(OFFLINE_MESSAGE);
    if (answer.document === null || answer.document === undefined || typeof answer.seq !== 'number') {
      return { seq: null, document: null, seen: false };
    }
    const document = fromBody(answer.document);
    return document
      ? { seq: answer.seq, document, seen: true }
      : { seq: answer.seq, document: null, seen: true, unreadable: answer.document };
  }

  async publishShare(record: ShareRecord): Promise<void> {
    const shareId = checkedCloudShareId(record.shareId);
    checkedCloudPayload(record.payload);
    await this.send('/shares', {
      method: 'POST',
      body: {
        format: 'stereometry-share',
        version: 1,
        shareId,
        createdAt: checkedCloudTimestamp(record.createdAt, 'createdAt'),
        title: checkedCloudTitle(record.title),
        payload: record.payload,
      },
    });
  }

  /**
   * Публичное чтение снимка. Оно единственное отвечает состоянием, а не исключением, —
   * и ровно поэтому обязано бросать на всём, что не является достоверным ответом о
   * снимке: отсутствие сети или временный отказ сервера не имеют права выглядеть как
   * «такой ссылки не существует».
   */
  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    if (!isShareId(shareId)) return { kind: 'invalid' };
    let answer: unknown;
    try {
      answer = await this.send(`/shares/${encodeURIComponent(shareId)}`, { method: 'GET' });
    } catch (error) {
      if (error instanceof CloudRejectedError && error.code === 'not-found') return { kind: 'not-found' };
      if (error instanceof CloudRejectedError && error.code === 'invalid-share-id') return { kind: 'invalid' };
      throw error;
    }
    const record = parseShareRecord(answer);
    return record ? { kind: 'ready', record } : { kind: 'invalid' };
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    const answer = await this.send('/shares', { method: 'GET' });
    const raw = isRecord(answer) && Array.isArray(answer.shares) ? answer.shares : [];
    const shares: PublishedShare[] = [];
    for (const item of raw) {
      if (!isRecord(item) || !isShareId(item.shareId)) continue;
      if (typeof item.title !== 'string' || !isCloudTimestamp(item.createdAt)) continue;
      shares.push({ shareId: item.shareId, title: item.title, createdAt: item.createdAt });
    }
    return sortPublishedShares(shares);
  }

  private async send(
    path: string,
    options: { method: string; headers?: Record<string, string>; body?: unknown },
  ): Promise<unknown> {
    const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
    if (options.body !== undefined) headers['content-type'] = 'application/json; charset=utf-8';
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method: options.method,
        // Сессия живёт в cookie того же origin: другой авторизации у запроса нет.
        credentials: 'same-origin',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      // Обрыв связи разбирается так же, как `500`: работа на месте, повтор произойдёт.
      throw new Error(OFFLINE_MESSAGE);
    }
    if (response.status === 204) return null;
    const payload = await readJson(response);
    if (response.ok) return payload;
    throw this.failure(response, payload);
  }

  private failure(response: Response, payload: unknown): Error {
    const body = isRecord(payload) ? payload as ErrorBody : {};
    const code = typeof body.error?.code === 'string' ? body.error.code : '';
    const text = typeof body.error?.message === 'string' && body.error.message
      ? body.error.message
      : OFFLINE_MESSAGE;

    switch (response.status) {
      case 401:
        // Сам собой этот отказ не пройдёт: нужен вход. Очередь сохраняется целиком, а
        // состояние входа перепроверяется — там `401` переводит хук в `signed-out`.
        reportSignedOut();
        return new CloudUnauthenticatedError(text);
      case 409:
        return new CloudConflictError(text, conflictState(body.current));
      case 400:
      case 403:
      case 404:
      case 413:
        // Постоянный отказ: повтор того же тела бессмыслен. `404` на путях документов не
        // бывает, а для ссылки это достоверный ответ «такого снимка нет».
        return new CloudRejectedError(text, code || String(response.status));
      case 429: {
        const retry = response.headers.get('retry-after');
        return new Error(retry ? `${text} Повторить можно через ${retry} с.` : text);
      }
      default:
        // `500`, `502`, `503`, `504` и всё неопознанное — временный сбой.
        return new Error(response.status >= 400 && response.status < 500 ? text : OFFLINE_MESSAGE);
    }
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    // Сервер не отдаёт под `/api` ни HTML, ни пустоту вместо JSON; если это случилось,
    // ответ недостоверен, и решать по нему судьбу работы нельзя.
    return null;
  }
}
