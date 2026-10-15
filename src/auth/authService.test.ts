import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER = { uid: 'u1', email: 'anna@example.test', emailVerified: true, hasPassword: true, providers: ['google'] };

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

/** A fresh module with the cloud switched on, and the browser pieces the service touches. */
async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_CLOUD_ENABLED', 'true');
  const replaceState = vi.fn();
  vi.stubGlobal('location', { pathname: '/stereometry/', search: '?lang=ru', hash: '#reset=abc' });
  vi.stubGlobal('history', { replaceState });
  const service = await import('./authService');
  return { ...service, replaceState };
}

/** Answers by path: the form post, then whatever `/auth/me` should say. */
function host(form: () => Response, me: () => Response | Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      return url.endsWith('/auth/me') ? me() : form();
    }),
  );
  return calls;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('a sign-in by form reaches the interface without a reload', () => {
  it('a password sign-in re-reads the user and tells the listeners', async () => {
    const calls = host(
      () => reply(204),
      () => reply(200, USER),
    );
    const { signInWithPassword, subscribeAuthUser } = await load();
    const heard = vi.fn();
    subscribeAuthUser(heard);

    await signInWithPassword('anna@example.test', 'secret');

    expect(calls).toEqual(['/api/auth/login', '/api/auth/me']);
    expect(heard).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ uid: 'u1', email: 'anna@example.test' }));
  });

  it('a refused password changes nothing and does not ask who is signed in', async () => {
    const calls = host(
      () => reply(401, { error: { code: 'invalid-credentials', message: 'Неверный пароль.' } }),
      () => reply(200, USER),
    );
    const { signInWithPassword, subscribeAuthUser } = await load();
    const heard = vi.fn();
    subscribeAuthUser(heard);

    await expect(signInWithPassword('anna@example.test', 'wrong')).rejects.toMatchObject({ name: 'AuthFormError' });

    expect(calls).toEqual(['/api/auth/login']);
    expect(heard).not.toHaveBeenCalled();
  });

  it('a successful login whose re-read fails is an error, not a quiet "still signed out"', async () => {
    host(
      () => reply(204),
      () => {
        throw new TypeError('offline');
      },
    );
    const { signInWithPassword, subscribeAuthUser } = await load();
    const heard = vi.fn();
    subscribeAuthUser(heard);

    await expect(signInWithPassword('anna@example.test', 'secret')).rejects.toMatchObject({ name: 'AuthFormError', code: 'check-failed' });
    expect(heard).not.toHaveBeenCalled();

    // Server errors of the re-read count the same.
    host(
      () => reply(204),
      () => reply(500),
    );
    await expect(signInWithPassword('anna@example.test', 'secret')).rejects.toMatchObject({ code: 'check-failed' });
  });

  it('the emailed link signs in too, and the spent token leaves the address before the state changes', async () => {
    host(
      () => reply(204),
      () => reply(200, USER),
    );
    const { resetPassword, subscribeAuthUser, replaceState } = await load();
    const order: string[] = [];
    replaceState.mockImplementation(() => order.push('address'));
    subscribeAuthUser(() => order.push('state'));

    await resetPassword('abc', 'a new password');

    expect(replaceState).toHaveBeenCalledWith(null, '', '/stereometry/?lang=ru');
    expect(order).toEqual(['address', 'state']);
  });

  it('a reset whose re-read says 401 reports signed out', async () => {
    host(
      () => reply(204),
      () => reply(401),
    );
    const { resetPassword, subscribeAuthUser } = await load();
    const heard = vi.fn();
    subscribeAuthUser(heard);

    await resetPassword('abc', 'a new password');

    expect(heard).toHaveBeenCalledExactlyOnceWith(null);
  });
});

describe('registration', () => {
  it('sends the address and the password to the register route and signs nobody in', async () => {
    const bodies: unknown[] = [];
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(url);
        bodies.push(JSON.parse(String(init?.body)));
        return reply(204);
      }),
    );
    const { registerWithPassword, subscribeAuthUser } = await load();
    const heard = vi.fn();
    subscribeAuthUser(heard);

    await registerWithPassword('anna@example.test', 'secret6');

    expect(calls).toEqual(['/api/auth/register']);
    expect(bodies).toEqual([{ email: 'anna@example.test', password: 'secret6' }]);
    expect(heard).not.toHaveBeenCalled();
  });

  it('a confirmed link signs in, and the spent token leaves the address before the state changes', async () => {
    const calls = host(
      () => reply(204),
      () => reply(200, USER),
    );
    const { confirmRegistration, subscribeAuthUser, replaceState } = await load();
    const order: string[] = [];
    replaceState.mockImplementation(() => order.push('address'));
    subscribeAuthUser(() => order.push('state'));

    await expect(confirmRegistration('abc')).resolves.toBe('confirmed');

    expect(calls).toEqual(['/api/auth/confirm', '/api/auth/me']);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/stereometry/?lang=ru');
    expect(order).toEqual(['address', 'state']);
  });

  it('a link opened elsewhere asks for a password: nothing is read, the address keeps the token', async () => {
    const calls = host(
      () => reply(409, { error: { code: 'confirm-elsewhere', message: 'Другой браузер.' } }),
      () => reply(200, USER),
    );
    const { confirmRegistration, subscribeAuthUser, replaceState } = await load();
    const heard = vi.fn();
    subscribeAuthUser(heard);

    await expect(confirmRegistration('abc')).resolves.toBe('needs-password');

    expect(calls).toEqual(['/api/auth/confirm']);
    expect(replaceState).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
  });

  it('an invalid link is an error with the server text', async () => {
    host(
      () => reply(400, { error: { code: 'reset-token', message: 'Ссылка недействительна.' } }),
      () => reply(200, USER),
    );
    const { confirmRegistration } = await load();

    await expect(confirmRegistration('abc')).rejects.toMatchObject({ code: 'reset-token', message: 'Ссылка недействительна.' });
  });
});
