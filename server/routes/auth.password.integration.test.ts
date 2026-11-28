import { describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import {
  SAME_ORIGIN,
  TEACHER_EMAIL,
  appWithMail,
  cookieMap,
  countRows,
  post,
  signIn,
  tokenFrom,
  useFakeProviders,
} from '../testing/authFlow';
import { collectingMailer, createTestApp, useTestDatabase, type CollectedMail } from '../testing/harness';

/**
 * Password sign-in, registration by a confirmed address, a password next to providers, and the
 * rate limits of sign-in. Letters are collected in memory (`testing/harness.ts`): the link from
 * the letter is the only way to get the token, so the test goes by the same path as the teacher.
 */

const database = useTestDatabase();
useFakeProviders();

/**
 * Password sign-in as a whole: creating an account, confirming the address, signing in, recovery.
 *
 * Letters are collected in memory — not for isolation from the network (there is none in the
 * run anyway), but because the link from the letter is the only way to get the token: it goes
 * outward nowhere else, and the test goes by the same path as the teacher.
 */
describe('password sign-in', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'ivanova@example.com';

  /** Creating an account as a whole: the address, the letter, the password by the link. Returns the session. */
  async function register(app: FastifyInstance, mail: CollectedMail, email = EMAIL, password = PASSWORD): Promise<string> {
    await post(app, '/api/auth/send-link', { email });
    const done = await post(app, '/api/auth/reset', { token: tokenFrom(mail, '#reset=', email), password });
    return cookieMap(done).get('session')?.value ?? '';
  }

  it('creates an account by an address, and the password is set by the link from the letter', async () => {
    const { app, mail } = await appWithMail(database.db);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: задайте пароль');
    // Until the link is followed the account exists, but one cannot sign in with it by any means.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);

    const done = await post(app, '/api/auth/reset', { token: tokenFrom(mail, '#reset=', EMAIL), password: PASSWORD });
    expect(done.statusCode).toBe(204);

    const session = cookieMap(done).get('session')?.value ?? '';
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json()).toEqual({
      uid: expect.any(String),
      email: EMAIL,
      emailVerified: true,
      hasPassword: true,
      providers: [],
    });
  });

  it('answers the same for a taken address, creates no second account and does not touch the password', async () => {
    const { app, mail } = await appWithMail(database.db);
    await register(app, mail);

    const second = await post(app, '/api/auth/send-link', { email: EMAIL });
    // The answer is indistinguishable from what a new address gets: otherwise the form shows
    // whether there is such an account here. The only difference is the subject of the letter, which the mailbox owner sees.
    expect(second.statusCode).toBe(204);
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: восстановление доступа');
    expect(await countRows(database.db, 'users')).toBe(1);
    // Until the new link is followed, the previous password works.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
  });

  it('changes the password only for the account selected by the tab when its UID is supplied', async () => {
    const { app, mail } = await appWithMail(database.db);
    const firstSession = await register(app, mail);
    const secondEmail = 'colleague@example.com';
    const secondSession = await register(app, mail, secondEmail);
    const account = async (session: string) => (await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).json();
    const firstUid = (await account(firstSession)).uid;
    const secondUid = (await account(secondSession)).uid;
    const next = 'a new password';

    const refused = await post(
      app,
      '/api/auth/password',
      { current: PASSWORD, next },
      { session: secondSession },
      {
        'x-expected-account': firstUid,
      },
    );
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('account-mismatch');
    expect(refused.headers['x-auth-account']).toBeUndefined();
    expect((await post(app, '/api/auth/login', { email: secondEmail, password: PASSWORD })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: secondEmail, password: next })).statusCode).toBe(401);

    const changed = await post(
      app,
      '/api/auth/password',
      { current: PASSWORD, next },
      { session: secondSession },
      {
        'x-expected-account': secondUid,
      },
    );
    expect(changed.statusCode).toBe(204);
    expect(changed.body).toBe('');
    expect(changed.headers['x-auth-account']).toBe(secondUid);
    expect((await account(cookieMap(changed).get('session')!.value)).uid).toBe(secondUid);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: secondEmail, password: next })).statusCode).toBe(204);
  });

  it('a wrong password and a nonexistent address answer the same', async () => {
    const { app, mail } = await appWithMail(database.db);
    await register(app, mail);

    const wrongPassword = await post(app, '/api/auth/login', { email: EMAIL, password: 'не тот пароль совсем' });
    const noAccount = await post(app, '/api/auth/login', { email: 'никого@example.com', password: PASSWORD });

    expect(wrongPassword.statusCode).toBe(401);
    expect(noAccount.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(noAccount.json());
  });

  it('rejects a malformed address before any sending, and a short password at setting', async () => {
    const { app, mail } = await appWithMail(database.db);

    expect((await post(app, '/api/auth/send-link', { email: 'не адрес' })).json().error.code).toBe('bad-email');
    expect(mail.letters).toHaveLength(0);
    expect(await countRows(database.db, 'users')).toBe(0);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    const token = tokenFrom(mail, '#reset=', EMAIL);
    expect((await post(app, '/api/auth/reset', { token, password: 'слово' })).json().error.code).toBe('weak-password');
    // The link did not burn from a failed attempt: the password is checked before the token is consumed.
    expect((await post(app, '/api/auth/reset', { token, password: PASSWORD })).statusCode).toBe(204);
  });

  it('recovery: a letter, a new password and the death of all previous sessions', async () => {
    const { app, mail } = await appWithMail(database.db);
    const oldSession = await register(app, mail);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: восстановление доступа');
    const token = tokenFrom(mail, '#reset=', EMAIL);

    const reset = await post(app, '/api/auth/reset', { token, password: 'новый длинный пароль' });
    expect(reset.statusCode).toBe(204);

    // The previous session is dead: a password is recovered exactly when a stranger got into the account.
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: oldSession } })).statusCode).toBe(401);
    // A new one is issued at once, a repeated sign-in is not needed.
    expect(cookieMap(reset).get('session')?.value).toBeTruthy();
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'новый длинный пароль' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('for an unfamiliar address creates an account and sends the same link — no difference from outside', async () => {
    const { app, mail } = await appWithMail(database.db);
    const response = await post(app, '/api/auth/send-link', { email: 'никого@example.com' });
    expect(response.statusCode).toBe(204);
    expect(mail.lastTo('никого@example.com')?.subject).toBe('MathPlatform · Стереометрия: задайте пароль');
    // One cannot sign in with this account until the link is followed: it has no password.
    expect((await post(app, '/api/auth/login', { email: 'никого@example.com', password: PASSWORD })).statusCode).toBe(401);
  });

  it('the recovery link is one-time', async () => {
    const { app, mail } = await appWithMail(database.db);
    await register(app, mail);
    await post(app, '/api/auth/send-link', { email: EMAIL });
    const token = tokenFrom(mail, '#reset=', EMAIL);

    expect((await post(app, '/api/auth/reset', { token, password: 'первый новый пароль' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/reset', { token, password: 'второй новый пароль' })).json().error.code).toBe('reset-token');
  });

  it('changing the password from inside a session requires the previous one', async () => {
    const { app, mail } = await appWithMail(database.db);
    const session = await register(app, mail);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { current: 'не тот пароль совсем', next: 'какой-то новый пароль' },
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(wrong.statusCode).toBe(403);

    const right = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { current: PASSWORD, next: 'какой-то новый пароль' },
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(right.statusCode).toBe(204);
    // The work is not interrupted: a new cookie is issued in exchange right away. And the
    // previous token is dead — a password is changed exactly when the session leaked to someone else's computer.
    const renewed = cookieMap(right).get('session')?.value ?? '';
    expect(renewed).not.toBe(session);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: renewed } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
  });
});

/**
 * Registration with a password: the typed password waits in the token and takes effect only in
 * the browser that submitted the form (D-029, D-065).
 */
describe('registration', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'novikova@example.com';
  const CONFIRM_SUBJECT = 'MathPlatform · Стереометрия: подтвердите адрес';
  const EXISTS_SUBJECT = 'MathPlatform · Стереометрия: аккаунт уже существует';

  function bindingOf(response: LightMyRequestResponse): string {
    return cookieMap(response).get('register_binding')?.value ?? '';
  }

  async function pendingRows(): Promise<number> {
    const result = await database.db.query<{ n: number }>(
      'select count(*)::int as n from email_tokens where pending_password_hash is not null',
    );
    return result.rows[0].n;
  }

  it('sends a confirmation letter, sets the browser binding and leaves the account without a password', async () => {
    const { app, mail } = await appWithMail(database.db);

    const response = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    expect(response.statusCode).toBe(204);
    expect(mail.lastTo(EMAIL)?.subject).toBe(CONFIRM_SUBJECT);
    expect(mail.linkTo(EMAIL)).toContain('#confirm=');

    const binding = cookieMap(response).get('register_binding');
    expect(binding).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/api/auth', maxAge: 3600 });
    expect(binding?.value.length).toBeGreaterThanOrEqual(43);

    // Until the link is opened the typed password works nowhere, and the account row holds no hash.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
    const stored = await database.db.query<{ password_hash: string | null; email_verified: boolean }>(
      'select password_hash, email_verified from users',
    );
    expect(stored.rows).toEqual([{ password_hash: null, email_verified: false }]);
  });

  it('English requests get the English confirmation letter with the language in the link', async () => {
    const { app, mail } = await appWithMail(database.db);
    await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD }, {}, { 'accept-language': 'en' });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Solid geometry: confirm your email address');
    expect(mail.linkTo(EMAIL)).toContain('?lang=en#confirm=');
  });

  it('the link in the same browser verifies the address and signs in with the typed password', async () => {
    const { app, mail } = await appWithMail(database.db);
    const registered = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=', EMAIL);

    const confirmed = await post(app, '/api/auth/confirm', { token }, { register_binding: bindingOf(registered) });
    expect(confirmed.statusCode).toBe(204);
    const session = cookieMap(confirmed).get('session')?.value ?? '';
    expect(session).toBeTruthy();
    // The binding is spent with the token.
    expect(cookieMap(confirmed).get('register_binding')?.value).toBe('');

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json()).toMatchObject({ email: EMAIL, emailVerified: true, hasPassword: true });
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
    expect(await pendingRows()).toBe(0);
  });

  it('the confirmation link is one-time', async () => {
    const { app, mail } = await appWithMail(database.db);
    const registered = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=', EMAIL);
    const cookies = { register_binding: bindingOf(registered) };

    expect((await post(app, '/api/auth/confirm', { token }, cookies)).statusCode).toBe(204);
    const again = await post(app, '/api/auth/confirm', { token }, cookies);
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('reset-token');
  });

  it('rejects an unknown token and a request without one', async () => {
    const { app } = await appWithMail(database.db);
    for (const payload of [{ token: 'unknown' }, {}, { token: 7 }]) {
      const response = await post(app, '/api/auth/confirm', payload, { register_binding: 'whatever' });
      expect([response.statusCode, response.json().error.code]).toEqual([400, 'reset-token']);
    }
  });

  it('opened elsewhere it keeps the token and the typed password is never applied; a password set by the link wins', async () => {
    const { app, mail } = await appWithMail(database.db);
    await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=', EMAIL);

    // Another browser: no cookie at all, and a cookie that does not match.
    for (const cookies of [{}, { register_binding: 'a-secret-of-some-other-browser' }] as Record<string, string>[]) {
      const elsewhere = await post(app, '/api/auth/confirm', { token }, cookies);
      expect([elsewhere.statusCode, elsewhere.json().error.code]).toEqual([409, 'confirm-elsewhere']);
      expect(cookieMap(elsewhere).get('session')).toBeUndefined();
    }
    // Nothing was consumed or applied.
    expect(await pendingRows()).toBe(1);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);

    // The mailbox owner sets their own password by the same token.
    const reset = await post(app, '/api/auth/reset', { token, password: 'пароль владельца ящика' });
    expect(reset.statusCode).toBe(204);
    expect(await pendingRows()).toBe(0);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'пароль владельца ящика' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('an address that is already verified: same answer, no pending password, a letter that offers recovery', async () => {
    const { app, mail } = await appWithMail(database.db);
    const fresh = await post(app, '/api/auth/register', { email: 'fresh@example.com', password: PASSWORD });

    // An account with a password and a verified address.
    await post(app, '/api/auth/send-link', { email: EMAIL });
    await post(app, '/api/auth/reset', { token: tokenFrom(mail, '#reset=', EMAIL), password: 'прежний пароль хозяина' });

    const again = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    expect(mail.lastTo(EMAIL)?.subject).toBe(EXISTS_SUBJECT);
    expect(mail.linkTo(EMAIL)).toContain('#reset=');

    // The response for an existing address is indistinguishable from that for a new one.
    expect(again.statusCode).toBe(fresh.statusCode);
    expect(again.body).toBe(fresh.body);
    const shape = (response: LightMyRequestResponse) => {
      const cookie = cookieMap(response).get('register_binding');
      return [cookie?.httpOnly, cookie?.sameSite, cookie?.path, cookie?.maxAge, cookie?.value.length];
    };
    expect(shape(again)).toEqual(shape(fresh));

    // The typed password is nowhere: not applied and not stored. Only the unverified fresh
    // address keeps a pending hash.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'прежний пароль хозяина' })).statusCode).toBe(204);
    expect(await pendingRows()).toBe(1);

    // Even with the cookie it came with, the letter's token does not confirm anything.
    const token = tokenFrom(mail, '#reset=', EMAIL);
    const confirm = await post(app, '/api/auth/confirm', { token }, { register_binding: bindingOf(again) });
    expect([confirm.statusCode, confirm.json().error.code]).toEqual([409, 'confirm-elsewhere']);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('an address held by an unverified account is registered again with a new token', async () => {
    const { app, mail } = await appWithMail(database.db);
    const first = await post(app, '/api/auth/register', { email: EMAIL, password: 'первый пароль' });
    const firstToken = tokenFrom(mail, '#confirm=', EMAIL);
    const second = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const secondToken = tokenFrom(mail, '#confirm=', EMAIL);

    expect(await countRows(database.db, 'users')).toBe(1);
    // Issuing a token replaces the earlier one.
    expect((await post(app, '/api/auth/confirm', { token: firstToken }, { register_binding: bindingOf(first) })).statusCode).toBe(400);
    expect((await post(app, '/api/auth/confirm', { token: secondToken }, { register_binding: bindingOf(second) })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
  });

  it('the pending password is not applied if the address became verified in the meantime', async () => {
    const { app, mail } = await appWithMail(database.db);
    const registered = await post(app, '/api/auth/register', { email: TEACHER_EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=', TEACHER_EMAIL);

    // The real owner signs in with a provider that verified the address and takes it over.
    expect((await signIn(app)).session).toBeTruthy();

    const confirm = await post(app, '/api/auth/confirm', { token }, { register_binding: bindingOf(registered) });
    expect([confirm.statusCode, confirm.json().error.code]).toEqual([409, 'confirm-elsewhere']);
    expect((await post(app, '/api/auth/login', { email: TEACHER_EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('checks the address and the length of the password before any account or letter', async () => {
    const { app, mail } = await appWithMail(database.db);

    expect((await post(app, '/api/auth/register', { email: 'не адрес', password: PASSWORD })).json().error.code).toBe('bad-email');
    const short = await post(app, '/api/auth/register', { email: EMAIL, password: 'пять5' });
    expect([short.statusCode, short.json().error.code]).toEqual([400, 'weak-password']);
    expect(short.json().error.message).toBe('Пароль должен быть не короче 6 символов.');
    const english = await post(app, '/api/auth/register', { email: EMAIL, password: 'пять5' }, {}, { 'accept-language': 'en' });
    expect(english.json().error.message).toBe('Use a password of 6 to 200 characters.');
    expect(mail.letters).toHaveLength(0);
    expect(await countRows(database.db, 'users')).toBe(0);

    // Six characters of any kind are enough.
    expect((await post(app, '/api/auth/register', { email: EMAIL, password: 'шесть6' })).statusCode).toBe(204);
  });

  it('sign-in never checks the strength: an old long password works and a short wrong one is just wrong', async () => {
    const { app, mail } = await appWithMail(database.db);
    await post(app, '/api/auth/send-link', { email: EMAIL });
    await post(app, '/api/auth/reset', { token: tokenFrom(mail, '#reset=', EMAIL), password: 'старый пароль из десяти и более знаков' });

    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'старый пароль из десяти и более знаков' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'ab' })).statusCode).toBe(401);
  });

  it('registration and confirmation are under the common ceiling', async () => {
    const { app } = await appWithMail(database.db);
    const codes: number[] = [];
    // A weak password is refused before `scrypt`, so many requests fit into an ordinary test; the
    // ceiling counts them all the same, since it stands before the body is read.
    for (let i = 0; i < 59; i += 1) {
      codes.push((await post(app, '/api/auth/register', { email: `teacher-${i}@example.com`, password: 'x' })).statusCode);
    }
    expect(new Set(codes)).toEqual(new Set([400]));
    // The 60th still passes, the 61st meets the ceiling — counted over both paths together.
    expect((await post(app, '/api/auth/confirm', { token: 'unknown' })).statusCode).toBe(400);
    const refused = await post(app, '/api/auth/confirm', { token: 'unknown' });
    expect([refused.statusCode, refused.json().error.code]).toEqual([429, 'rate-limited']);
    expect(refused.json().error.message).toBe('Слишком много попыток входа. Попробуйте через несколько минут.');
  });
});

describe('password email return subjects', () => {
  const email = 'teacher@example.com';
  const password = 'original password';
  const newPassword = 'updated password';

  it.each([
    {
      locale: 'ru',
      search: '',
      title: 'Движение',
      newPasswordTitle: 'задайте пароль',
      confirm: 'подтвердите адрес',
      exists: 'аккаунт уже существует',
      recover: 'восстановление доступа',
    },
    {
      locale: 'en',
      search: '?lang=en',
      title: 'Motion',
      newPasswordTitle: 'set your password',
      confirm: 'confirm your email address',
      exists: 'you already have an account',
      recover: 'reset your password',
    },
  ])('keeps the one shared account when the $locale emails return to Motion', async (copy) => {
    const { app, mail } = await appWithMail(database.db);
    const headers = { 'accept-language': copy.locale };
    const send = (route: 'register' | 'send-link', form: object) =>
      post(app, `/api/auth/${route}`, { email, subject: 'motion', ...form }, {}, headers);

    function readLetter(action: '#confirm=' | '#reset=', title: string): string {
      expect(mail.lastTo(email)?.subject).toBe(`MathPlatform · ${copy.title}: ${title}`);
      const link = new URL(mail.linkTo(email)!);
      expect(link.origin).toBe(SAME_ORIGIN.origin);
      expect(link.pathname).toBe('/motion/');
      expect(link.search).toBe(copy.search);
      expect(link.hash).toMatch(new RegExp(`^${action}[A-Za-z0-9_-]+$`));
      return tokenFrom(mail, action, email);
    }

    expect((await send('send-link', {})).statusCode).toBe(204);
    const setup = readLetter('#reset=', copy.newPasswordTitle);

    const registered = await send('register', { password, next: 'https://example.com/' });
    expect(registered.statusCode).toBe(204);
    const token = readLetter('#confirm=', copy.confirm);
    const elsewhere = await post(app, '/api/auth/confirm', { token });
    expect(elsewhere.json().error.code).toBe('confirm-elsewhere');
    expect(elsewhere.headers['x-auth-account']).toBeUndefined();
    const confirm = await post(
      app,
      '/api/auth/confirm',
      { token },
      {
        register_binding: cookieMap(registered).get('register_binding')!.value,
      },
    );
    expect(confirm.statusCode).toBe(204);
    const session = cookieMap(confirm).get('session')!.value;
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    const uid: string = me.json().uid;
    expect(confirm.headers['x-auth-account']).toBe(uid);
    expect((await post(app, '/api/auth/reset', { token: setup, password: newPassword })).statusCode).toBe(400);

    expect((await send('register', { password: newPassword })).statusCode).toBe(204);
    const existing = readLetter('#reset=', copy.exists);
    expect((await post(app, '/api/auth/login', { email, password: newPassword })).statusCode).toBe(401);
    const login = await post(app, '/api/auth/login', { email, password });
    expect(login.statusCode).toBe(204);
    expect(login.headers['x-auth-account']).toBe(uid);
    const recovered = await post(app, '/api/auth/reset', { token: existing, password: newPassword });
    expect(recovered.statusCode).toBe(204);
    expect(recovered.headers['x-auth-account']).toBe(uid);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
    expect((await post(app, '/api/auth/login', { email, password: newPassword })).statusCode).toBe(204);

    expect((await send('send-link', {})).statusCode).toBe(204);
    readLetter('#reset=', copy.recover);
    expect(await countRows(database.db, 'users')).toBe(1);
  });

  it('keeps sign-in available when mail delivery is unconfigured and issues no email tokens', async () => {
    const setup = await appWithMail(database.db);
    await post(setup.app, '/api/auth/send-link', { email });
    const token = tokenFrom(setup.mail, '#reset=', email);
    expect((await post(setup.app, '/api/auth/reset', { token, password })).statusCode).toBe(204);

    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      config: { nodeEnv: 'production' },
      logger: { level: 'info', stream: { write: (line: string) => void logged.push(line) } },
    });
    const capabilities = await app.inject({ method: 'GET', url: '/api/auth/capabilities' });
    expect(capabilities.json()).toEqual({
      emailReturnSubjects: [],
      providers: ['google', 'yandex'],
      passwordAccountScope: true,
      authAccountResponse: true,
    });
    const freshEmail = 'colleague@example.com';
    for (const subject of [undefined, 'motion']) {
      for (const route of ['register', 'send-link']) {
        const response = await post(app, `/api/auth/${route}`, { email: freshEmail, password, subject });
        expect(response.statusCode).toBe(503);
        expect(response.json().error.code).toBe('email-unavailable');
        expect(response.headers['set-cookie']).toBeUndefined();
      }
    }
    expect(await countRows(database.db, 'users')).toBe(1);
    expect((await database.db.query('select 1 from email_tokens')).rows).toHaveLength(0);
    expect((await post(app, '/api/auth/login', { email, password })).statusCode).toBe(204);
    expect(logged.join('')).not.toContain(freshEmail);
    expect(logged.join('')).not.toContain(password);
    expect(logged.join('')).not.toContain(token);
  });

  it('keeps a delivery failure neutral and logs neither the email address nor the link', async () => {
    const logged: string[] = [];
    let link = '';
    const app = await createTestApp(database.db, {
      mailer: {
        async send(letter) {
          link = /https?:\/\/\S+/.exec(letter.text)?.[0] ?? '';
          throw new Error(`Delivery failed for ${letter.to} with link ${link}`);
        },
      },
      logger: { level: 'error', stream: { write: (line: string) => void logged.push(line) } },
    });
    const response = await post(app, '/api/auth/register', { email, password, subject: 'motion' });
    expect(response.statusCode).toBe(204);
    expect(link).toContain('/motion/#confirm=');
    expect(logged.join('')).toContain('authentication email delivery failed');
    expect(logged.join('')).not.toContain(email);
    expect(logged.join('')).not.toContain(new URL(link).hash);
  });

  it.each(['register', 'send-link'])('rejects unsupported %s subjects before creating an account or sending an email', async (route) => {
    const { app, mail } = await appWithMail(database.db);

    for (const subject of ['unknown', 'https://example.com/', '/motion/', '__proto__', null, { name: 'motion' }]) {
      const response = await post(app, `/api/auth/${route}`, { email, password, subject });
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('unknown-auth-subject');
      expect(response.headers['set-cookie']).toBeUndefined();
    }
    expect(mail.letters).toHaveLength(0);
    expect(await countRows(database.db, 'users')).toBe(0);
  });
});

describe('password and providers together', () => {
  const PASSWORD = 'сорок два кузнечика';

  /** An account with a verified address and a password: the address, the letter, the password by the link. */
  async function registerWithLetter(app: FastifyInstance, mail: CollectedMail, email: string, password: string): Promise<void> {
    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email } });
    const token = decodeURIComponent((mail.linkTo(email) ?? '').split('#reset=')[1] ?? '');
    await app.inject({
      method: 'POST',
      url: '/api/auth/reset',
      headers: SAME_ORIGIN,
      payload: { token, password },
    });
  }

  it('signing in by a provider leads to the account with the same verified address', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await registerWithLetter(app, mail, TEACHER_EMAIL, PASSWORD);

    const google = await signIn(app, { code: 'code-g' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });

    expect(await countRows(database.db, 'users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, hasPassword: true, providers: ['google'] });
  });

  it('the address is taken by whoever proved ownership: the password on an unverified address is reset', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    // Someone created an account on another person's address — and did not see the letter
    // further, so could not set a password: the record hangs with no way to sign in.
    await app.inject({
      method: 'POST',
      url: '/api/auth/send-link',
      headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL },
    });

    // The real owner signs in through Google, which verified the address.
    const google = await signIn(app, { code: 'code-g' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });

    expect(await countRows(database.db, 'users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, emailVerified: true, hasPassword: false });
    // The other person's password ceased to exist together with the attempt to take the address.
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL, password: PASSWORD },
    });
    expect(login.statusCode).toBe(401);
  });

  it("a provider with an unverified address does not enter someone else's account", async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await registerWithLetter(app, mail, TEACHER_EMAIL, PASSWORD);

    // Google did not vouch for the address — so it cannot be merged with someone else's account.
    const attempt = await signIn(app, { code: 'code-unverified' });
    expect(attempt.session).toBe('');
    expect(attempt.response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows(database.db, 'users')).toBe(1);
    expect(await countRows(database.db, 'identities')).toBe(0);
  });
});

/**
 * Rate limits on sign-in: two different ones, and each closes what the other does not.
 */
describe('sign-in attempt limits', () => {
  it('guessing one account is cut off while a neighbor on the shared network keeps working', async () => {
    const app = await createTestApp(database.db);
    const attempt = (email: string): Promise<LightMyRequestResponse> =>
      app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: SAME_ORIGIN,
        payload: { email, password: 'какой-то неверный пароль' },
      });

    const codes: number[] = [];
    for (let i = 0; i < 12; i += 1) codes.push((await attempt('one@example.com')).statusCode);
    expect(codes.slice(0, 10).every((code) => code === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);

    // The same request address, another account: a whole classroom sits behind a school NAT,
    // and one teacher's misses must not close sign-in to the rest.
    expect((await attempt('two@example.com')).statusCode).toBe(401);
  });

  it("the common ceiling by request address stops guessing across a list of other people's addresses", async () => {
    const { app } = await appWithMail(database.db);
    const codes: number[] = [];
    // Each time a new address — the per-account limit does not see such guessing by construction.
    // It is checked on `/forgot`: it is under the same ceiling but does not compute `scrypt`, so
    // six dozen requests fit into an ordinary test, not into a minute of waiting.
    for (let i = 0; i < 62; i += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/send-link',
        headers: SAME_ORIGIN,
        payload: { email: `teacher-${i}@example.com` },
      });
      codes.push(response.statusCode);
    }
    expect(codes.slice(0, 60).every((code) => code === 204)).toBe(true);
    expect(codes.slice(60)).toEqual([429, 429]);
  });
});
