import { describe, expect, it } from 'vitest';
import type { AuthUser } from './authRequest';
import {
  REMEMBERED_AUTH_KEY,
  SIGN_IN_ATTEMPT_KEY,
  answerOfUser,
  clearSignInAttempt,
  markSignInAttempt,
  readRemembered,
  rememberedAfter,
  returningFromSignIn,
  settleAuth,
  startingAuthState,
  writeRemembered,
  type AuthAnswer,
  type AuthState,
  type RememberedAuth,
} from './rememberedAuth';

const ANNA: AuthUser = { uid: 'u-anna', email: 'anna@example.test', emailVerified: true, hasPassword: true, providers: ['google'] };
const BORIS: AuthUser = { uid: 'u-boris', email: 'boris@example.test', emailVerified: true, hasPassword: false, providers: ['yandex'] };

const SIGNED_IN: AuthState = { user: ANNA, status: 'signed-in' };
const SIGNED_OUT: AuthState = { user: null, status: 'signed-out' };
const LOADING: AuthState = { user: null, status: 'loading' };

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
}

describe('the state the application opens with', () => {
  const start = (remembered: RememberedAuth | null, extra: { available?: boolean; returningFromSignIn?: boolean } = {}) =>
    startingAuthState({ available: true, returningFromSignIn: false, ...extra, remembered });

  it('opens at once in the remembered account, with no loading surface', () => {
    expect(start({ user: ANNA })).toEqual(SIGNED_IN);
  });

  it('opens at once on the device when "signed out" is what was remembered', () => {
    expect(start({ user: null })).toEqual(SIGNED_OUT);
  });

  it('waits for the answer on a first visit, when nothing is remembered', () => {
    expect(start(null)).toEqual(LOADING);
  });

  it('does not trust the record on the return from a sign-in: it waits for the answer', () => {
    // Otherwise a fresh sign-in would open the device library first and remount a moment later.
    expect(start({ user: null }, { returningFromSignIn: true })).toEqual(LOADING);
    expect(start({ user: ANNA }, { returningFromSignIn: true })).toEqual(LOADING);
    expect(start(null, { returningFromSignIn: true })).toEqual(LOADING);
  });

  it('is unavailable in a build without a cloud, whatever is remembered', () => {
    expect(start({ user: ANNA }, { available: false })).toEqual({ user: null, status: 'unavailable' });
  });
});

describe('the state after an answer', () => {
  const user = (value: AuthUser): AuthAnswer => ({ kind: 'user', user: value });
  const signedOut: AuthAnswer = { kind: 'signed-out' };
  const failed: AuthAnswer = { kind: 'failed' };

  describe('started from the remembered account', () => {
    it('the same user: the board stays and the same object is kept', () => {
      expect(settleAuth(SIGNED_IN, user({ ...ANNA }), { user: ANNA })).toBe(SIGNED_IN);
    });

    it('the same user with a changed flag: the object is refreshed, the account is the same', () => {
      const next = settleAuth(SIGNED_IN, user({ ...ANNA, hasPassword: false }), { user: ANNA });
      expect(next.status).toBe('signed-in');
      expect(next.user?.uid).toBe(ANNA.uid);
      expect(next.user?.hasPassword).toBe(false);
    });

    it('a lost session (401): signed out', () => {
      expect(settleAuth(SIGNED_IN, signedOut, { user: ANNA })).toEqual(SIGNED_OUT);
    });

    it('another user: the state switches to theirs', () => {
      expect(settleAuth(SIGNED_IN, user(BORIS), { user: ANNA })).toEqual({ user: BORIS, status: 'signed-in' });
    });

    it('no network: the remembered account stays', () => {
      expect(settleAuth(SIGNED_IN, failed, { user: ANNA })).toBe(SIGNED_IN);
    });
  });

  describe('started from the remembered "signed out"', () => {
    it('a newly signed-in user: the state switches to the account', () => {
      expect(settleAuth(SIGNED_OUT, user(ANNA), { user: null })).toEqual(SIGNED_IN);
    });

    it('still no session: nothing changes', () => {
      expect(settleAuth(SIGNED_OUT, signedOut, { user: null })).toBe(SIGNED_OUT);
    });

    it('no network: stays on the device', () => {
      expect(settleAuth(SIGNED_OUT, failed, { user: null })).toBe(SIGNED_OUT);
    });
  });

  describe('started waiting, with nothing remembered (the first visit)', () => {
    it('a user: signed in', () => {
      expect(settleAuth(LOADING, user(ANNA), null)).toEqual(SIGNED_IN);
    });

    it('401: signed out', () => {
      expect(settleAuth(LOADING, signedOut, null)).toEqual(SIGNED_OUT);
    });

    it('no network: signed out, as before the record existed', () => {
      expect(settleAuth(LOADING, failed, null)).toEqual(SIGNED_OUT);
    });
  });

  describe('started waiting for the return from a sign-in, with a record on the device', () => {
    it('follows the answer, not the record', () => {
      expect(settleAuth(LOADING, user(BORIS), { user: ANNA })).toEqual({ user: BORIS, status: 'signed-in' });
      expect(settleAuth(LOADING, signedOut, { user: ANNA })).toEqual(SIGNED_OUT);
    });

    it('with no answer at all, falls back to the record rather than to "signed out"', () => {
      expect(settleAuth(LOADING, failed, { user: ANNA })).toEqual(SIGNED_IN);
      expect(settleAuth(LOADING, failed, { user: null })).toEqual(SIGNED_OUT);
    });
  });

  it('an explicit sign-out and a lost session mid-session end in "signed out"', () => {
    expect(settleAuth(SIGNED_IN, answerOfUser(null), { user: ANNA })).toEqual(SIGNED_OUT);
  });

  it('leaves a build without a cloud alone', () => {
    const unavailable: AuthState = { user: null, status: 'unavailable' };
    expect(settleAuth(unavailable, user(ANNA), null)).toBe(unavailable);
  });
});

describe('what an answer leaves on the device', () => {
  it('a user is remembered, a 401 is remembered as "signed out", a failure changes nothing', () => {
    expect(rememberedAfter({ kind: 'user', user: ANNA }, null)).toEqual({ user: ANNA });
    expect(rememberedAfter({ kind: 'signed-out' }, { user: ANNA })).toEqual({ user: null });
    expect(rememberedAfter({ kind: 'failed' }, { user: ANNA })).toEqual({ user: ANNA });
    expect(rememberedAfter({ kind: 'failed' }, null)).toBeNull();
  });
});

describe('the record on the device', () => {
  it('round-trips a user and "signed out"', () => {
    const storage = memoryStorage();
    writeRemembered({ user: ANNA }, storage);
    expect(readRemembered(storage)).toEqual({ user: ANNA });
    writeRemembered({ user: null }, storage);
    expect(readRemembered(storage)).toEqual({ user: null });
    writeRemembered(null, storage);
    expect(storage.items.has(REMEMBERED_AUTH_KEY)).toBe(false);
    expect(readRemembered(storage)).toBeNull();
  });

  it('treats anything that is not an AuthUser as nothing remembered', () => {
    for (const text of [
      '',
      'not json',
      '42',
      'null',
      '{}',
      '{"user":"anna"}',
      '{"user":{"uid":"","email":"a@b"}}',
      '{"user":{"uid":"u"}}',
    ]) {
      expect(readRemembered(memoryStorage({ [REMEMBERED_AUTH_KEY]: text })), text).toBeNull();
    }
  });

  it('survives a denied storage in both directions', () => {
    const denied = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    expect(readRemembered(denied)).toBeNull();
    expect(() => writeRemembered({ user: ANNA }, denied)).not.toThrow();
    expect(readRemembered(null)).toBeNull();
    expect(() => writeRemembered({ user: ANNA }, null)).not.toThrow();
  });

  it('writes only the fields of an AuthUser, whatever object it is handed', () => {
    const storage = memoryStorage();
    writeRemembered({ user: { ...ANNA, token: 'secret', name: 'Anna' } as AuthUser }, storage);
    expect(JSON.parse(storage.items.get(REMEMBERED_AUTH_KEY)!)).toEqual({ user: ANNA });
    // A user that is not one is not written at all, and in particular is not written as "signed out".
    writeRemembered({ user: ANNA }, storage);
    writeRemembered({ user: { uid: '' } as AuthUser }, storage);
    expect(readRemembered(storage)).toEqual({ user: ANNA });
  });
});

describe('the return from a sign-in', () => {
  it('is recognised by the outcome mark in the address', () => {
    for (const search of ['?auth=failed', '?auth=cancelled', '?lang=ru&auth=verified']) {
      expect(returningFromSignIn(search, memoryStorage()), search).toBe(true);
    }
    expect(returningFromSignIn('', memoryStorage())).toBe(false);
    expect(returningFromSignIn('?lang=ru', memoryStorage())).toBe(false);
  });

  it('is recognised by the mark left before the redirect, which a successful return lacks in its address', () => {
    const storage = memoryStorage();
    markSignInAttempt(storage);
    expect(storage.items.get(SIGN_IN_ATTEMPT_KEY)).toBe('1');
    expect(returningFromSignIn('', storage)).toBe(true);
    clearSignInAttempt(storage);
    expect(returningFromSignIn('', storage)).toBe(false);
  });

  it('survives a denied storage', () => {
    const denied = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    expect(returningFromSignIn('', denied)).toBe(false);
    expect(() => markSignInAttempt(denied)).not.toThrow();
    expect(() => clearSignInAttempt(denied)).not.toThrow();
  });
});
