import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER = { uid: 'u1', email: 'anna@example.test', emailVerified: true, hasPassword: false, providers: ['google', 'facebook'] };

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

/** A fresh module each time: the early answer is module state, and so is `cloudConfigured`. */
async function load(cloud: boolean) {
  vi.resetModules();
  vi.stubEnv('VITE_CLOUD_ENABLED', cloud ? 'true' : 'false');
  return import('./authRequest');
}

beforeEach(() => {
  vi.unstubAllGlobals();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the auth request', () => {
  it('reads a user, dropping an unknown provider but not the user', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(200, USER)),
    );
    const { requestAuthUser } = await load(true);
    expect(await requestAuthUser()).toEqual({ ...USER, providers: ['google'] });
  });

  it('treats 401 as "not signed in" and everything else that is not a user as a failure', async () => {
    const { requestAuthUser } = await load(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(401)),
    );
    expect(await requestAuthUser()).toBeNull();
    for (const response of [() => reply(500), () => reply(200, { uid: 'u1' }), () => reply(200)]) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => response()),
      );
      await expect(requestAuthUser()).rejects.toThrow();
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    await expect(requestAuthUser()).rejects.toThrow();
  });

  it('finishes the guest request without waiting for the error body to decide the session', async () => {
    const { requestAuthUser } = await load(true);
    const stream = new TransformStream<Uint8Array, Uint8Array>();
    const response = new Response(stream.readable, { status: 401 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response),
    );
    expect(await requestAuthUser()).toBeNull();
    expect(response.bodyUsed).toBe(true);
    await stream.writable.abort(new Error('body interrupted'));
  });

  it('is the one request of the page: started at once, handed over exactly once', async () => {
    const fetchSpy = vi.fn(async () => reply(200, USER));
    vi.stubGlobal('fetch', fetchSpy);
    const { startAuthCheck, takeAuthCheck } = await load(true);
    startAuthCheck();
    startAuthCheck();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ credentials: 'same-origin' }));
    const taken = takeAuthCheck();
    expect(taken).not.toBeNull();
    expect((await taken)?.uid).toBe('u1');
    // A second mount asks for itself instead of reusing an answer that is old by now.
    expect(takeAuthCheck()).toBeNull();
  });

  it('asks nobody in a build without a cloud', async () => {
    const fetchSpy = vi.fn(async () => reply(200, USER));
    vi.stubGlobal('fetch', fetchSpy);
    const { startAuthCheck, takeAuthCheck } = await load(false);
    startAuthCheck();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(takeAuthCheck()).toBeNull();
  });

  it('keeps a failed early answer from surfacing as an unhandled rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    const { startAuthCheck } = await load(true);
    startAuthCheck();
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
