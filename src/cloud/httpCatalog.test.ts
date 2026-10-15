import { describe, expect, it, vi } from 'vitest';
import type { CatalogDetail, TaskbookDiscussion } from '../app/catalog';
import { createInitialState, toDocumentState } from '../app/store';
import { subscribeAuthUser } from '../auth/authService';
import { CatalogError, HttpCatalogBackend } from './httpCatalog';

const publicationId = 'AbCdEfGhIjKlMnOp';
const target = { source: 'builtin', id: 'cube-angle' } as const;

function publication(): CatalogDetail {
  const payload = toDocumentState(createInitialState());
  return {
    publicationId,
    title: 'Cube lesson',
    description: 'A prepared lesson',
    authorName: 'Teacher One',
    publishedAt: '2026-09-10T12:00:00.000Z',
    taskKind: payload.taskKind,
    templateId: 'cube',
    views: 0,
    status: 'published',
    payload,
  };
}

function backend(body: unknown, status = 200) {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
  return { client: new HttpCatalogBackend(request), request };
}

function discussion(): TaskbookDiscussion {
  return {
    summary: { likes: 2, dislikes: 1, myVote: 0, commentCount: 1 },
    comments: [
      {
        commentId: publicationId,
        authorName: 'Teacher One',
        text: '<b>Plain text</b>',
        createdAt: '2026-09-10T12:00:00Z',
        canDelete: false,
      },
    ],
    nextCursor: null,
  };
}

describe('catalog HTTP trust boundary', () => {
  it('returns only public metadata and parses the independent scene snapshot', async () => {
    const supplied = { ...publication(), ownerId: 'private-owner', email: 'private@example.test' };
    const { client } = backend(supplied);
    const result = await client.getPublication(publicationId);
    const { ownerId: _ownerId, email: _email, ...expected } = supplied;
    expect(result).toEqual(expected);
    expect(result).not.toHaveProperty('ownerId');
    expect(result).not.toHaveProperty('email');
  });

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '3', null])('rejects an invalid public view count %s', async (views) => {
    const { client } = backend({ ...publication(), views });
    await expect(client.getPublication(publicationId)).rejects.toBeInstanceOf(CatalogError);
  });

  it('rejects unsupported snapshots while preserving withdrawn publication reads', async () => {
    const valid = backend({ ...publication(), status: 'withdrawn' });
    await expect(valid.client.getPublication(publicationId)).resolves.toHaveProperty('status', 'withdrawn');
    const invalid = backend({ ...publication(), payload: { format: 'unknown', version: 900 } });
    await expect(invalid.client.getPublication(publicationId)).rejects.toMatchObject({ code: 'invalid-document' });
  });

  it('encodes query state without putting the author identity into a public request', async () => {
    const { client, request } = backend({ publications: [], nextCursor: null });
    await client.listCatalog({ q: 'A & B', cursor: 'page/+next=', limit: 24 });
    const url = new URL(String(request.mock.calls[0][0]), 'https://example.test');
    expect(url.pathname).toBe('/api/catalog');
    expect(url.searchParams.get('q')).toBe('A & B');
    expect(url.searchParams.get('cursor')).toBe('page/+next=');
    expect(request.mock.calls[0][1]).toMatchObject({ method: 'GET', cache: 'no-store' });
    expect(request.mock.calls[0][1]?.body).toBeUndefined();
  });

  it.each([-2, 2, '1', '0', null, true])('rejects a malformed viewer vote %s', async (myVote) => {
    const response = discussion();
    const { client } = backend({ ...response, summary: { ...response.summary, myVote } });
    await expect(client.getDiscussion(target)).rejects.toBeInstanceOf(CatalogError);
  });

  it('keeps comment text literal and accepts neutral deleted-author attribution', async () => {
    const response = discussion();
    response.comments[0].authorName = null;
    const { client } = backend(response);
    await expect(client.getDiscussion(target)).resolves.toEqual(response);
  });

  it('reports view errors without emitting a sign-out event', async () => {
    const changed = vi.fn();
    const unsubscribe = subscribeAuthUser(changed);
    try {
      const { client } = backend({ error: { code: 'unauthenticated', message: 'Нет сессии' } }, 401);
      await expect(client.recordView(publicationId, 'QrStUvWxYz012345')).rejects.toMatchObject({
        status: 401,
        code: 'unauthenticated',
        message: 'Нет сессии',
      });
      expect(changed).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it('reports expired authentication for a profile write', async () => {
    const changed = vi.fn();
    const unsubscribe = subscribeAuthUser(changed);
    try {
      const { client } = backend({ error: { code: 'unauthenticated', message: 'Нет сессии' } }, 401);
      await expect(client.updateProfile('Teacher One')).rejects.toMatchObject({ status: 401 });
      expect(changed).toHaveBeenCalledOnce();
      expect(changed).toHaveBeenCalledWith(null);
    } finally {
      unsubscribe();
    }
  });

  it('marks and clears one address through its own idempotent routes', async () => {
    const entry = { source: 'builtin' as const, id: 'cube-angle', addedAt: '2026-09-13T10:00:00.000Z' };
    const marking = backend(entry);
    await expect(marking.client.setFavorite(target, true)).resolves.toBeUndefined();
    expect(String(marking.request.mock.calls[0][0])).toMatch(/\/favorites\/builtin\/cube-angle$/);
    expect(marking.request.mock.calls[0][1]?.method).toBe('PUT');
    const clearing = backend({ deleted: true });
    await clearing.client.setFavorite({ source: 'publication', id: publicationId }, false);
    expect(String(clearing.request.mock.calls[0][0])).toMatch(new RegExp(`/favorites/publication/${publicationId}$`));
    expect(clearing.request.mock.calls[0][1]?.method).toBe('DELETE');
  });

  it('reads the whole marked set and refuses an entry it cannot trust', async () => {
    const entry = { source: 'builtin' as const, id: 'cube-angle', addedAt: '2026-09-13T10:00:00.000Z' };
    const { client, request } = backend({ favorites: [entry] });
    await expect(client.listFavorites()).resolves.toEqual([entry]);
    expect(String(request.mock.calls[0][0])).toMatch(/\/favorites$/);
    for (const broken of [
      { ...entry, source: 'scene' },
      { ...entry, id: '' },
      { ...entry, addedAt: 'вчера' },
      { ...entry, id: 'x'.repeat(129) },
    ]) {
      await expect(backend({ favorites: [broken] }).client.listFavorites()).rejects.toBeInstanceOf(CatalogError);
    }
    await expect(backend({ favorites: 'нет' }).client.listFavorites()).rejects.toBeInstanceOf(CatalogError);
  });

  it('asks for marked publications on their own list and reports an expired session', async () => {
    const { client, request } = backend({ publications: [], nextCursor: null });
    await expect(client.listFavoritePublications({ q: 'куб' })).resolves.toEqual({ publications: [], nextCursor: null });
    expect(String(request.mock.calls[0][0])).toContain('/catalog/favorites?q=');
    const changed = vi.fn();
    const unsubscribe = subscribeAuthUser(changed);
    try {
      const expired = backend({ error: { code: 'unauthenticated', message: 'Нет сессии' } }, 401);
      await expect(expired.client.listFavorites()).rejects.toMatchObject({ status: 401 });
      expect(changed).toHaveBeenCalledWith(null);
    } finally {
      unsubscribe();
    }
  });

  it('sends a stable comment identifier and text on a transient retry', async () => {
    const response = discussion().comments[0];
    const { client, request } = backend(response);
    const input = { commentId: publicationId, text: 'Teacher comment' };
    await client.addComment(target, input);
    await client.addComment(target, input);
    expect(request.mock.calls.map((call) => call[1]?.body)).toEqual([JSON.stringify(input), JSON.stringify(input)]);
  });
});

describe('default sender', () => {
  // Every other test injects its own sender, so the constructor default — the one the
  // product actually ships — went unexercised. In a browser `fetch` is a method of the
  // window and refuses any other receiver; Node's does not check, so the stub checks in
  // its place and the sweep covers every call the backend can make.
  const unreachable = 'Не удалось связаться с задачником. Проверьте сеть и повторите попытку.';

  it('calls the global fetch with a receiver a browser accepts', async () => {
    const seen: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = function (this: unknown, input: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      seen.push(String(input));
      return Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    } as typeof fetch;
    try {
      const client = new HttpCatalogBackend();
      const comment = { commentId: publicationId, text: 'Teacher comment' };
      const attempts = [
        client.getProfile(),
        client.updateProfile('Teacher One'),
        client.listCatalog(),
        client.listOwnPublications(),
        client.publish({ publicationId, title: 'Cube lesson', description: '', payload: toDocumentState(createInitialState()) }),
        client.getPublication(publicationId),
        client.setListed(publicationId, true),
        client.recordView(publicationId, 'QrStUvWxYz012345'),
        client.getDiscussion(target),
        client.vote(target, 1),
        client.addComment(target, comment),
        client.deleteComment(target, publicationId),
      ];
      const results = await Promise.allSettled(attempts);
      for (const result of results) {
        if (result.status === 'rejected') expect((result.reason as Error).message).not.toBe(unreachable);
      }
      expect(seen).toHaveLength(attempts.length);
    } finally {
      globalThis.fetch = original;
    }
  });
});
