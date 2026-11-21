import { afterEach, describe, expect, it, vi } from 'vitest';
import { CloudConflictError, CloudRejectedError, CloudUnauthenticatedError } from '../app/cloud';
import { envelopeDocument, type DocumentEnvelope } from '../app/document';
import { createInitialState, reducer, toDocumentState } from '../app/store';
import { HttpBackend } from './httpBackend';

function envelope(title: string): DocumentEnvelope {
  return envelopeDocument(toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title })));
}

/** A record body as the server returns it: the envelope without format markers. */
function body(item: DocumentEnvelope): Record<string, unknown> {
  return {
    documentId: item.documentId,
    revision: item.revision,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    source: item.source,
    title: item.title,
    payload: item.payload,
  };
}

interface Call {
  url: string;
  init: RequestInit & { headers: Record<string, string> };
}

/** The response is built anew on every call: a `Response` body can be read only once. */
function respond(status: number, payload: unknown, headers: Record<string, string> = {}): () => Response {
  return () =>
    new Response(status === 204 ? null : JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    });
}

function fails(error: Error): () => never {
  return () => {
    throw error;
  };
}

function stubFetch(...answers: (() => Response)[]): Call[] {
  const calls: Call[] = [];
  let index = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init: init as Call['init'] });
    const answer = answers[Math.min(index, answers.length - 1)];
    index += 1;
    return answer();
  });
  return calls;
}

/** A rejection is what is checked: a successful answer on these branches is itself a failure. */
async function failureOf(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
  } catch (error) {
    return error;
  }
  throw new Error('a rejection was expected, but the call succeeded');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('conditional write headers', () => {
  it('sends If-Match on update and If-None-Match on create', async () => {
    const scene = envelope('Сцена');
    const calls = stubFetch(respond(200, { documentId: scene.documentId, seq: 12 }));
    const backend = new HttpBackend('teacher');

    await backend.putScene(scene, 7);
    await backend.putScene(scene, null);

    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].url).toBe(`/api/scenes/${scene.documentId}`);
    expect(calls[0].init.credentials).toBe('same-origin');
    expect(calls[0].init.headers['if-match']).toBe('7');
    expect(calls[0].init.headers['x-expected-account']).toBe('teacher');
    expect(calls[0].init.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(calls[1].init.headers['if-none-match']).toBe('*');
    expect(calls[1].init.headers['if-match']).toBeUndefined();
  });

  it('returns the new seq as the write confirmation', async () => {
    const draft = envelope('Черновик');
    stubFetch(respond(200, { documentId: draft.documentId, seq: 12 }));
    await expect(new HttpBackend('teacher').putDraft(draft, null)).resolves.toEqual({
      documentId: draft.documentId,
      seq: 12,
    });
  });

  it('deletion sends If-Match and has no body', async () => {
    const calls = stubFetch(respond(200, { documentId: 'x', seq: 13 }));
    await new HttpBackend('teacher').deleteScene('x', 5);
    expect(calls[0].init.method).toBe('DELETE');
    expect(calls[0].init.headers['if-match']).toBe('5');
    expect(calls[0].init.body).toBeUndefined();
  });
});

describe('incremental list', () => {
  it('parses changes, deletions and the completeness flag', async () => {
    const scene = envelope('Сцена');
    stubFetch(
      respond(200, {
        seq: 131,
        full: false,
        changes: [
          { seq: 129, ...body(scene) },
          {
            seq: 130,
            documentId: 'broken',
            revision: 1,
            createdAt: scene.createdAt,
            updatedAt: scene.updatedAt,
            source: 'user',
            title: 'x',
            payload: { format: 'что-то другое' },
          },
        ],
        deleted: [{ seq: 131, documentId: 'gone' }],
      }),
    );

    const list = await new HttpBackend('teacher').listScenes(120);

    expect(list.seq).toBe(131);
    expect(list.full).toBe(false);
    expect(list.changes).toHaveLength(1);
    expect(list.changes[0]).toMatchObject({ seq: 129, envelope: { documentId: scene.documentId } });
    expect(list.deleted).toEqual([{ seq: 131, documentId: 'gone' }]);
    // A record this version does not understand stays seen: it must not look like a deletion.
    expect([...list.seenIds].sort()).toEqual([scene.documentId, 'broken', 'gone'].sort());
    expect(list.unreadable?.map((item) => item.documentId)).toEqual(['broken']);
  });

  it('a missing draft is neither a rejection nor an unintelligible record', async () => {
    stubFetch(respond(200, { seq: null, document: null }));
    await expect(new HttpBackend('teacher').getDraft()).resolves.toEqual({ seq: null, document: null, seen: false });
  });
});

describe('response code table', () => {
  const scene = envelope('Сцена');

  it('409 arrives as a row state, not as a rejection', async () => {
    const other = envelope('Другая ветка');
    stubFetch(
      respond(409, {
        error: { code: 'conflict', message: 'Сцена изменена на другом устройстве.' },
        current: { seq: 133, deleted: false, document: body(other) },
      }),
    );

    const failure = await new HttpBackend('teacher').putScene(scene, 7).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(CloudConflictError);
    expect((failure as CloudConflictError).message).toBe('Сцена изменена на другом устройстве.');
    expect((failure as CloudConflictError).current).toMatchObject({ seq: 133, deleted: false });
    expect((failure as CloudConflictError).current?.document?.documentId).toBe(other.documentId);
  });

  it('409 over a tombstone returns no document, and a missing row returns no current at all', async () => {
    stubFetch(
      respond(409, {
        error: { code: 'conflict', message: 'Сцена удалена на другом устройстве.' },
        current: { seq: 9, deleted: true, document: null },
      }),
      respond(409, { error: { code: 'conflict', message: 'Работы больше нет в облаке.' }, current: null }),
    );
    const backend = new HttpBackend('teacher');

    const deleted = (await failureOf(() => backend.putScene(scene, 7))) as CloudConflictError;
    const absent = (await failureOf(() => backend.putScene(scene, 7))) as CloudConflictError;

    expect(deleted.current).toEqual({ seq: 9, deleted: true, document: null });
    expect(absent.current).toBeNull();
  });

  it.each([
    [400, 'invalid-document'],
    [403, 'quota-bytes'],
    [413, 'payload-too-large'],
  ])('%i removes the operation from the queue for good', async (status, code) => {
    stubFetch(respond(status, { error: { code, message: 'Работа сохранена локально.' } }));
    const failure = await new HttpBackend('teacher').putScene(scene, 7).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CloudRejectedError);
    expect((failure as CloudRejectedError).code).toBe(code);
    expect((failure as Error).message).toBe('Работа сохранена локально.');
  });

  it('401 is a temporary rejection that requires signing in', async () => {
    stubFetch(respond(401, { error: { code: 'unauthenticated', message: 'Чтобы работать с облаком, войдите в аккаунт.' } }));
    const failure = await new HttpBackend('teacher').putScene(scene, 7).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CloudUnauthenticatedError);
    expect(failure).not.toBeInstanceOf(CloudRejectedError);
  });

  it('429 stays temporary and names the delay from Retry-After', async () => {
    stubFetch(respond(429, { error: { code: 'rate-limited', message: 'Слишком много обращений подряд.' } }, { 'retry-after': '30' }));
    const failure = await failureOf(() => new HttpBackend('teacher').putScene(scene, 7));
    expect(failure).not.toBeInstanceOf(CloudRejectedError);
    expect((failure as Error).message).toContain('30');
  });

  it('500 and a connection break are equally temporary and name no reason', async () => {
    stubFetch(
      respond(500, { error: { code: 'internal', message: 'Не удалось связаться с облаком.' } }),
      fails(new TypeError('network error')),
    );
    const backend = new HttpBackend('teacher');
    const server = await failureOf(() => backend.putScene(scene, 7));
    const offline = await failureOf(() => backend.putScene(scene, 7));
    expect(server).not.toBeInstanceOf(CloudRejectedError);
    expect(offline).not.toBeInstanceOf(CloudRejectedError);
    expect((offline as Error).message).toContain('Работа сохранена локально');
  });

  it('the own limit check rejects before sending and does not block the queue', async () => {
    const calls = stubFetch(respond(200, { documentId: 'x', seq: 1 }));
    const huge = envelope('Слишком большая');
    const failure = await new HttpBackend('teacher')
      .putScene(
        { ...huge, title: 'т'.repeat(3000), payload: { ...huge.payload, scene: { ...huge.payload.scene, title: 'т'.repeat(3000) } } },
        null,
      )
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CloudRejectedError);
    expect(calls).toHaveLength(0);
  });
});

describe('reading a snapshot by link', () => {
  const shareId = 'kZ3rQ1pAbCdEfGhI';

  it('404 is the only reason for a missing snapshot', async () => {
    stubFetch(respond(404, { error: { code: 'not-found', message: 'Такой ссылки не существует.' } }));
    await expect(new HttpBackend('anonymous').fetchShare(shareId)).resolves.toEqual({ kind: 'not-found' });
  });

  it('an unintelligible record differs from a missing one', async () => {
    stubFetch(respond(200, { format: 'что-то другое' }));
    await expect(new HttpBackend('anonymous').fetchShare(shareId)).resolves.toEqual({ kind: 'invalid' });
  });

  it('a temporary rejection is not passed off as a missing snapshot', async () => {
    stubFetch(respond(500, { error: { code: 'internal', message: 'Не удалось связаться с облаком.' } }));
    await expect(new HttpBackend('anonymous').fetchShare(shareId)).rejects.toThrow();
  });

  it('a corrupted address is cut off before the request', async () => {
    const calls = stubFetch(respond(200, {}));
    await expect(new HttpBackend('anonymous').fetchShare('сломано')).resolves.toEqual({ kind: 'invalid' });
    expect(calls).toHaveLength(0);
  });
});

it('stops a stale private exchange at account mismatch and leaves public links available', async () => {
  const requests = stubFetch(
    respond(409, { error: { code: 'account-mismatch', message: 'Active account changed' } }),
    respond(404, { error: { code: 'not-found', message: 'Link missing' } }),
  );
  const backend = new HttpBackend('old-account');
  await expect(backend.getDraft()).rejects.toBeInstanceOf(CloudUnauthenticatedError);
  await expect(backend.listScenes(0)).rejects.toBeInstanceOf(CloudUnauthenticatedError);
  expect(requests).toHaveLength(1);
  expect(requests[0].init.headers['x-expected-account']).toBe('old-account');
  await expect(backend.fetchShare('kZ3rQ1pXbN7fH2sV')).resolves.toEqual({ kind: 'not-found' });
  expect(requests[1].init.headers['x-expected-account']).toBeUndefined();
});

it('keeps the raw unreadable draft from a write conflict', async () => {
  const raw = { title: 'Future draft', payload: { version: 1000 } };
  stubFetch(respond(409, { error: { code: 'conflict' }, current: { seq: 9, deleted: false, document: raw } }));
  await expect(new HttpBackend('teacher').putDraft(envelope('Draft'), 8)).rejects.toMatchObject({
    name: 'CloudConflictError',
    current: { seq: 9, document: null, unreadable: raw },
  });
});
