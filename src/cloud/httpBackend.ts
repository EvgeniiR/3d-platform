import { encodeDocumentPayload, encodeReadableEnvelope } from '../app/documentPayload';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * `CloudBackend` over `fetch` — the only place in the client that knows about HTTP.
 *
 * The layer is deliberately thin: the queue, the ordering and conflict resolution live in
 * `src/app/cloud.ts`. Here there is only the translation of the document envelope into a request
 * body and back, conditional headers, and parsing the response by the code table of
 * `docs/backend-api.md`.
 *
 * The session is an `HttpOnly` cookie of the same origin, so the client has neither a token nor
 * token-refresh logic: `credentials: 'same-origin'` is the entire authorization of a request.
 * There are no cross-origin requests, hence no CORS headers and no preflight.
 *
 * Response parsing holds to one rule of the contract: a decision is made only by the pair
 * "HTTP status + `code`", while `error.message` is shown to the teacher verbatim. The
 * "permanent/temporary" axis has no intermediate degree — every rejected operation is either
 * retried or removed from the queue for good.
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
import { envelopeDocument, type DocumentEnvelope, type ReadDocumentEnvelope } from '../app/document';
import { parseDocument } from '../app/persist';
import {
  isShareId,
  parseShareRecord,
  sortPublishedShares,
  type PublishedShare,
  type ShareFetchOutcome,
  type ShareRecord,
} from '../app/share';
import { refreshAuthUser, reportSignedOut } from '../auth/authService';
import { CLOUD_API_BASE } from './config';

/** Neutral text for everything that is not a trustworthy server response. */
const OFFLINE_MESSAGE = tr('Не удалось связаться с облаком. Работа сохранена локально, попробуйте повторить позже.');

interface ErrorBody {
  error?: { code?: unknown; message?: unknown };
  current?: unknown;
}

/** A document record in the request and response body: envelope fields without format markers. */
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
 * The client-side limit check is a courtesy, not protection: the server `413` is authoritative.
 * But giving the reason before sending is cheaper than uploading a megabyte for the same answer.
 */
function toBody(envelope: ReadDocumentEnvelope): DocumentBody {
  try {
    // The size is measured on the compact form, but an object is what goes out: the payload was a
    // string only because Firestore does not store an array inside an array.
    const payload = encodeReadableEnvelope(envelope).payload;
    checkedCloudPayload(payload);
    return {
      documentId: checkedCloudDocumentId(envelope.documentId),
      revision: checkedCloudRevision(envelope.revision),
      createdAt: checkedCloudTimestamp(envelope.createdAt, 'createdAt'),
      updatedAt: checkedCloudTimestamp(envelope.updatedAt, 'updatedAt'),
      source: envelope.source,
      title: checkedCloudTitle(envelope.title),
      payload,
    };
  } catch (error) {
    // A retry is pointless: the same body gives the same answer. The work stays on disk and the
    // reason lands in the "not sent" list.
    throw new CloudRejectedError(
      error instanceof Error ? error.message : tr('Работа не подходит для облака и сохранена локально.'),
      'payload-too-large',
    );
  }
}

/**
 * The reverse translation. The server has already validated the record, but the client must
 * read it itself: the row could have been written before the validator was tightened, and an
 * "unintelligible record" must look neither like a deletion nor like a healthy document.
 */
function fromBody(raw: unknown, expectedDocumentId?: string): DocumentEnvelope | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.documentId !== 'string' || (expectedDocumentId && raw.documentId !== expectedDocumentId)) return null;
  if (!isCloudRevision(raw.revision)) return null;
  if (!isCloudTimestamp(raw.createdAt) || !isCloudTimestamp(raw.updatedAt)) return null;
  if (typeof raw.source !== 'string' || typeof raw.title !== 'string') return null;
  const parsed = parseDocument(raw.payload);
  if (!parsed.ok) return null;
  // The same four checks the server makes: the envelope is denormalized for the sake of the
  // list, and a diverged envelope would mean a list that lies.
  if (
    parsed.document.documentId !== raw.documentId ||
    parsed.document.revision !== raw.revision ||
    parsed.document.provenance.source !== raw.source ||
    parsed.document.scene.title !== raw.title
  )
    return null;
  return envelopeDocument(parsed.document, { createdAt: raw.createdAt }, raw.updatedAt);
}

function conflictState(raw: unknown): CloudConflictState | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.seq !== 'number') return null;
  const deleted = raw.deleted === true;
  const document = deleted ? null : fromBody(raw.document);
  return { seq: raw.seq, deleted, document, ...(!deleted && !document ? { unreadable: raw.document } : {}) };
}

function seqOf(raw: unknown, documentId: string): CloudWriteAck {
  if (!isRecord(raw) || typeof raw.seq !== 'number') {
    // A response without a new `seq` cannot be recorded as a confirmation: the next write would
    // present who knows what. For the queue this is a temporary failure.
    throw new Error(OFFLINE_MESSAGE);
  }
  if (raw.documentId !== documentId) throw new Error(OFFLINE_MESSAGE);
  return { documentId, seq: raw.seq };
}

/** Conditional headers. Exactly one of the two is required on every write. */
function precondition(value: CloudPrecondition): Record<string, string> {
  return value === null ? { 'if-none-match': '*' } : { 'if-match': String(value) };
}

export class HttpBackend implements CloudBackend {
  private accountChanged: string | null = null;
  constructor(
    readonly accountId: string,
    private readonly base: string = CLOUD_API_BASE,
  ) {}

  async putScene(envelope: ReadDocumentEnvelope, expected: CloudPrecondition): Promise<CloudWriteAck> {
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
      // The identifier remains evidence of the record even if the content is unintelligible.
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

  async putDraft(envelope: ReadDocumentEnvelope, expected: CloudPrecondition): Promise<CloudWriteAck> {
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
    checkedCloudPayload(encodeDocumentPayload(record.payload));
    await this.send('/shares', {
      method: 'POST',
      body: {
        format: 'stereometry-share',
        version: 1,
        shareId,
        createdAt: checkedCloudTimestamp(record.createdAt, 'createdAt'),
        title: checkedCloudTitle(record.title),
        payload: encodeDocumentPayload(record.payload),
      },
    });
  }

  /**
   * Public read of a snapshot. It is the only one that answers with a state rather than an
   * exception — and precisely for that reason it must throw on everything that is not a
   * trustworthy answer about the snapshot: the absence of a network or a temporary server refusal
   * has no right to look like "no such link exists".
   */
  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    if (!isShareId(shareId)) return { kind: 'invalid' };
    let answer: unknown;
    try {
      answer = await this.send(`/shares/${encodeURIComponent(shareId)}`, { method: 'GET', publicRead: true });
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
    options: { method: string; headers?: Record<string, string>; body?: unknown; publicRead?: boolean },
  ): Promise<unknown> {
    const headers: Record<string, string> = { accept: 'application/json', 'accept-language': appLocale(), ...options.headers };
    if (!options.publicRead) {
      if (this.accountChanged !== null) throw new CloudUnauthenticatedError(this.accountChanged);
      headers['x-expected-account'] = this.accountId;
    }
    if (options.body !== undefined) headers['content-type'] = 'application/json; charset=utf-8';
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method: options.method,
        // The session lives in a cookie of the same origin: the request has no other authorization.
        credentials: 'same-origin',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      // A connection break is handled the same way as `500`: the work is in place, a retry will happen.
      throw new Error(OFFLINE_MESSAGE);
    }
    if (response.status === 204) return null;
    const payload = await readJson(response);
    if (response.ok) return payload;
    throw this.failure(response, payload);
  }

  private failure(response: Response, payload: unknown): Error {
    const body = isRecord(payload) ? (payload as ErrorBody) : {};
    const code = typeof body.error?.code === 'string' ? body.error.code : '';
    const text = typeof body.error?.message === 'string' && body.error.message ? body.error.message : OFFLINE_MESSAGE;

    switch (response.status) {
      case 401:
        // This refusal will not pass by itself: a sign-in is needed. The queue is kept whole, and the
        // sign-in state is re-checked — there `401` moves the hook to `signed-out`.
        reportSignedOut();
        return new CloudUnauthenticatedError(text);
      case 409:
        if (code === 'account-mismatch') {
          this.accountChanged = text;
          void refreshAuthUser().catch(() => {});
          return new CloudUnauthenticatedError(text);
        }
        return new CloudConflictError(text, conflictState(body.current));
      case 400:
      case 403:
      case 404:
      case 413:
        // A permanent refusal: retrying the same body is pointless. `404` does not occur on document
        // paths, while for a link it is a trustworthy answer "there is no such snapshot".
        return new CloudRejectedError(text, code || String(response.status));
      case 429: {
        const retry = response.headers.get('retry-after');
        return new Error(retry ? tr('{{0}} Повторить можно через {{1}} с.', [text, retry]) : text);
      }
      default:
        // `500`, `502`, `503`, `504` and everything unrecognized are a temporary failure.
        return new Error(response.status >= 400 && response.status < 500 ? text : OFFLINE_MESSAGE);
    }
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    // The server does not return HTML or emptiness instead of JSON under `/api`; if that happened,
    // the response is untrustworthy, and the fate of the work cannot be decided by it.
    return null;
  }
}
