import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CloudConflictError,
  CloudRejectedError,
  CloudUnauthenticatedError,
} from '../app/cloud';
import { envelopeDocument, type DocumentEnvelope } from '../app/document';
import { createInitialState, reducer, toDocumentState } from '../app/store';
import { HttpBackend } from './httpBackend';

function envelope(title: string): DocumentEnvelope {
  return envelopeDocument(toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title })));
}

/** Тело записи в том виде, в каком его отдаёт сервер: оболочка без маркеров формата. */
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

/** Ответ собирается на каждый вызов заново: тело `Response` читается только один раз. */
function respond(status: number, payload: unknown, headers: Record<string, string> = {}): () => Response {
  return () => new Response(status === 204 ? null : JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

function fails(error: Error): () => never {
  return () => { throw error; };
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

/** Проверяется именно отказ: успешный ответ на этих ветках сам по себе является падением. */
async function failureOf(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
  } catch (error) {
    return error;
  }
  throw new Error('ожидался отказ, а вызов завершился успешно');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('условные заголовки записи', () => {
  it('предъявляет If-Match при обновлении и If-None-Match при создании', async () => {
    const calls = stubFetch(respond(200, { documentId: 'x', seq: 12 }));
    const backend = new HttpBackend('teacher');
    const scene = envelope('Сцена');

    await backend.putScene(scene, 7);
    await backend.putScene(scene, null);

    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].url).toBe(`/api/scenes/${scene.documentId}`);
    expect(calls[0].init.credentials).toBe('same-origin');
    expect(calls[0].init.headers['if-match']).toBe('7');
    expect(calls[0].init.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(calls[1].init.headers['if-none-match']).toBe('*');
    expect(calls[1].init.headers['if-match']).toBeUndefined();
  });

  it('возвращает новый seq как подтверждение записи', async () => {
    stubFetch(respond(200, { documentId: 'x', seq: 12 }));
    await expect(new HttpBackend('teacher').putDraft(envelope('Черновик'), null)).resolves.toEqual({
      documentId: 'x',
      seq: 12,
    });
  });

  it('удаление предъявляет If-Match и не имеет тела', async () => {
    const calls = stubFetch(respond(200, { documentId: 'x', seq: 13 }));
    await new HttpBackend('teacher').deleteScene('x', 5);
    expect(calls[0].init.method).toBe('DELETE');
    expect(calls[0].init.headers['if-match']).toBe('5');
    expect(calls[0].init.body).toBeUndefined();
  });
});

describe('инкрементальный список', () => {
  it('разбирает изменения, удаления и признак полноты', async () => {
    const scene = envelope('Сцена');
    stubFetch(respond(200, {
      seq: 131,
      full: false,
      changes: [{ seq: 129, ...body(scene) }, { seq: 130, documentId: 'broken', revision: 1, createdAt: scene.createdAt, updatedAt: scene.updatedAt, source: 'user', title: 'x', payload: { format: 'что-то другое' } }],
      deleted: [{ seq: 131, documentId: 'gone' }],
    }));

    const list = await new HttpBackend('teacher').listScenes(120);

    expect(list.seq).toBe(131);
    expect(list.full).toBe(false);
    expect(list.changes).toHaveLength(1);
    expect(list.changes[0]).toMatchObject({ seq: 129, envelope: { documentId: scene.documentId } });
    expect(list.deleted).toEqual([{ seq: 131, documentId: 'gone' }]);
    // Непонятная этой версии запись остаётся увиденной: она не должна выглядеть удалением.
    expect([...list.seenIds].sort()).toEqual([scene.documentId, 'broken', 'gone'].sort());
    expect(list.unreadable?.map((item) => item.documentId)).toEqual(['broken']);
  });

  it('отсутствующий draft — это не отказ и не непонятная запись', async () => {
    stubFetch(respond(200, { seq: null, document: null }));
    await expect(new HttpBackend('teacher').getDraft()).resolves.toEqual({ seq: null, document: null, seen: false });
  });
});

describe('таблица кодов ответа', () => {
  const scene = envelope('Сцена');

  it('409 приезжает состоянием строки, а не отказом', async () => {
    const other = envelope('Другая ветка');
    stubFetch(respond(409, {
      error: { code: 'conflict', message: 'Сцена изменена на другом устройстве.' },
      current: { seq: 133, deleted: false, document: body(other) },
    }));

    const failure = await new HttpBackend('teacher').putScene(scene, 7).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(CloudConflictError);
    expect((failure as CloudConflictError).message).toBe('Сцена изменена на другом устройстве.');
    expect((failure as CloudConflictError).current).toMatchObject({ seq: 133, deleted: false });
    expect((failure as CloudConflictError).current?.document?.documentId).toBe(other.documentId);
  });

  it('409 поверх tombstone не отдаёт документа, а отсутствие строки — вовсе не отдаёт current', async () => {
    stubFetch(
      respond(409, { error: { code: 'conflict', message: 'Сцена удалена на другом устройстве.' }, current: { seq: 9, deleted: true, document: null } }),
      respond(409, { error: { code: 'conflict', message: 'Работы больше нет в облаке.' }, current: null }),
    );
    const backend = new HttpBackend('teacher');

    const deleted = await failureOf(() => backend.putScene(scene, 7)) as CloudConflictError;
    const absent = await failureOf(() => backend.putScene(scene, 7)) as CloudConflictError;

    expect(deleted.current).toEqual({ seq: 9, deleted: true, document: null });
    expect(absent.current).toBeNull();
  });

  it.each([
    [400, 'invalid-document'],
    [403, 'quota-bytes'],
    [413, 'payload-too-large'],
  ])('%i снимает операцию с очереди навсегда', async (status, code) => {
    stubFetch(respond(status, { error: { code, message: 'Работа сохранена локально.' } }));
    const failure = await new HttpBackend('teacher').putScene(scene, 7).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CloudRejectedError);
    expect((failure as CloudRejectedError).code).toBe(code);
    expect((failure as Error).message).toBe('Работа сохранена локально.');
  });

  it('401 — временный отказ, требующий входа', async () => {
    stubFetch(respond(401, { error: { code: 'unauthenticated', message: 'Чтобы работать с облаком, войдите в аккаунт.' } }));
    const failure = await new HttpBackend('teacher').putScene(scene, 7).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CloudUnauthenticatedError);
    expect(failure).not.toBeInstanceOf(CloudRejectedError);
  });

  it('429 остаётся временным и называет срок из Retry-After', async () => {
    stubFetch(respond(429, { error: { code: 'rate-limited', message: 'Слишком много обращений подряд.' } }, { 'retry-after': '30' }));
    const failure = await failureOf(() => new HttpBackend('teacher').putScene(scene, 7));
    expect(failure).not.toBeInstanceOf(CloudRejectedError);
    expect((failure as Error).message).toContain('30');
  });

  it('500 и обрыв связи одинаково временны и не называют причину', async () => {
    stubFetch(respond(500, { error: { code: 'internal', message: 'Не удалось связаться с облаком.' } }), fails(new TypeError('network error')));
    const backend = new HttpBackend('teacher');
    const server = await failureOf(() => backend.putScene(scene, 7));
    const offline = await failureOf(() => backend.putScene(scene, 7));
    expect(server).not.toBeInstanceOf(CloudRejectedError);
    expect(offline).not.toBeInstanceOf(CloudRejectedError);
    expect((offline as Error).message).toContain('Работа сохранена локально');
  });

  it('своя проверка предела отказывает до отправки и не блокирует очередь', async () => {
    const calls = stubFetch(respond(200, { documentId: 'x', seq: 1 }));
    const huge = envelope('Слишком большая');
    const failure = await new HttpBackend('teacher')
      .putScene({ ...huge, title: 'т'.repeat(3000), payload: { ...huge.payload, scene: { ...huge.payload.scene, title: 'т'.repeat(3000) } } }, null)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CloudRejectedError);
    expect(calls).toHaveLength(0);
  });
});

describe('чтение снимка по ссылке', () => {
  const shareId = 'kZ3rQ1pAbCdEfGhI';

  it('404 — единственная причина отсутствия снимка', async () => {
    stubFetch(respond(404, { error: { code: 'not-found', message: 'Такой ссылки не существует.' } }));
    await expect(new HttpBackend('anonymous').fetchShare(shareId)).resolves.toEqual({ kind: 'not-found' });
  });

  it('непонятная запись отличается от отсутствующей', async () => {
    stubFetch(respond(200, { format: 'что-то другое' }));
    await expect(new HttpBackend('anonymous').fetchShare(shareId)).resolves.toEqual({ kind: 'invalid' });
  });

  it('временный отказ не выдаётся за отсутствие снимка', async () => {
    stubFetch(respond(500, { error: { code: 'internal', message: 'Не удалось связаться с облаком.' } }));
    await expect(new HttpBackend('anonymous').fetchShare(shareId)).rejects.toThrow();
  });

  it('повреждённый адрес отсекается до запроса', async () => {
    const calls = stubFetch(respond(200, {}));
    await expect(new HttpBackend('anonymous').fetchShare('сломано')).resolves.toEqual({ kind: 'invalid' });
    expect(calls).toHaveLength(0);
  });
});
