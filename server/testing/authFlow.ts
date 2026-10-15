import { afterEach, beforeEach } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';

import { setOAuthProviders, type OAuthProvider, type ProviderName, type ProviderProfile } from '../auth/oauthProviders';
import type { Database } from '../db/database';
import { collectingMailer, createTestApp, type CollectedMail } from './harness';

/**
 * What the sign-in tests of the auth routes share: a fake identity provider in the provider
 * registry, the cookie reading and the full sign-in round trip, and the mail and request helpers
 * of the password and registration flows. The tests themselves are in
 * `routes/auth.oauth.test.ts`, `auth.password.test.ts` and `auth.session.test.ts`.
 */

export const TEACHER_EMAIL = 'teacher@example.com';

const GOOGLE_TEACHER: ProviderProfile = {
  providerUserId: 'google-1',
  email: TEACHER_EMAIL,
  emailVerified: true,
};

/** Another provider and another person: a different address, nothing to merge with. */
const YANDEX_TEACHER: ProviderProfile = {
  providerUserId: 'yandex-1',
  email: 'another@example.com',
  emailVerified: true,
};

/** The same Google account on a repeated sign-in: the code is one-time, the profile is the same. */
const GOOGLE_TEACHER_AGAIN: ProviderProfile = GOOGLE_TEACHER;

/** The same address as the teacher with a password, but the provider did not verify it. */
const GOOGLE_UNVERIFIED: ProviderProfile = {
  providerUserId: 'google-2',
  email: TEACHER_EMAIL,
  emailVerified: false,
};

/** Yandex with the teacher's address: a check of merging verified with verified. */
const YANDEX_SAME_ADDRESS: ProviderProfile = {
  providerUserId: 'yandex-2',
  email: TEACHER_EMAIL,
  emailVerified: true,
};

function fakeProvider(name: ProviderName, profiles: Record<string, ProviderProfile>): OAuthProvider {
  const used = new Set<string>();
  return {
    name,
    authorizationUrl: ({ state, codeChallenge, redirectUri }) => {
      const url = new URL(`https://provider.test/${name}/authorize`);
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('redirect_uri', redirectUri);
      return url.toString();
    },
    fetchProfile: async ({ code, codeVerifier }) => {
      if (codeVerifier.length < 43) throw new Error('PKCE: code_verifier did not reach the exchange');
      // A real provider exchanges a code exactly once: a repeat is a refusal, not a second sign-in.
      if (used.has(code)) throw new Error('the code has already been exchanged');
      used.add(code);
      const profile = profiles[code];
      if (!profile) throw new Error('unknown code');
      return profile;
    },
  };
}

/**
 * Puts the fake providers into the registry before each test and removes them after. The
 * registry is built once per test: the provider must remember already exchanged codes, while
 * one rebuilt on every call would forget them and let a repeat through.
 */
export function useFakeProviders(): void {
  beforeEach(() => {
    const providers: Record<ProviderName, OAuthProvider | null> = {
      google: fakeProvider('google', {
        'code-g': GOOGLE_TEACHER,
        'code-g2': GOOGLE_TEACHER_AGAIN,
        'code-unverified': GOOGLE_UNVERIFIED,
        'code-unverified-again': GOOGLE_UNVERIFIED,
        'code-second-google': { providerUserId: 'google-9', email: 'personal@example.com', emailVerified: true },
      }),
      yandex: fakeProvider('yandex', { 'code-y': YANDEX_TEACHER, 'code-y-same': YANDEX_SAME_ADDRESS }),
    };
    setOAuthProviders({ get: (name) => providers[name] });
  });

  afterEach(() => {
    setOAuthProviders(null);
  });
}

export interface InjectedCookie {
  readonly name: string;
  readonly value: string;
  readonly path?: string;
  readonly maxAge?: number;
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: string;
  readonly expires?: Date;
}

export function cookieMap(response: LightMyRequestResponse): Map<string, InjectedCookie> {
  const map = new Map<string, InjectedCookie>();
  for (const cookie of response.cookies as unknown as InjectedCookie[]) map.set(cookie.name, cookie);
  return map;
}

export interface StartedLogin {
  readonly response: LightMyRequestResponse;
  readonly state: string;
  readonly verifier: string;
  readonly cookies: Record<string, string>;
}

export async function startLogin(app: FastifyInstance, provider = 'google', query = ''): Promise<StartedLogin> {
  const response = await app.inject({ method: 'GET', url: `/api/auth/${provider}${query}` });
  const jar = cookieMap(response);
  const cookies: Record<string, string> = {};
  for (const [name, cookie] of jar) {
    if (cookie.value !== '') cookies[name] = cookie.value;
  }
  return {
    response,
    state: jar.get('oauth_state')?.value ?? '',
    verifier: jar.get('oauth_verifier')?.value ?? '',
    cookies,
  };
}

/** A full sign-in: the start, the return from the provider, the received session cookie. */
export async function signIn(
  app: FastifyInstance,
  options: { provider?: string; code?: string; session?: string } = {},
): Promise<{ response: LightMyRequestResponse; session: string }> {
  const provider = options.provider ?? 'google';
  const started = await startLogin(app, provider);
  const cookies = { ...started.cookies };
  if (options.session) cookies.session = options.session;
  const response = await app.inject({
    method: 'GET',
    url: `/api/auth/${provider}/callback?code=${options.code ?? 'code-g'}&state=${encodeURIComponent(started.state)}`,
    cookies,
  });
  return { response, session: cookieMap(response).get('session')?.value ?? '' };
}

export async function countRows(db: Database, table: 'users' | 'sessions' | 'identities'): Promise<number> {
  const result = await db.query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return result.rows[0].n;
}

/** The origin the browser sends with a state-changing request; without it the server refuses. */
export const SAME_ORIGIN = { origin: 'http://localhost:5173' };

/** An application whose letters are collected in memory. */
export async function appWithMail(db: Database): Promise<{ app: FastifyInstance; mail: CollectedMail }> {
  const mail = collectingMailer();
  return { app: await createTestApp(db, { mailer: mail }), mail };
}

/** A same-origin POST with a JSON body, with cookies and extra headers when the case needs them. */
export function post(
  app: FastifyInstance,
  url: string,
  payload: unknown,
  cookies: Record<string, string> = {},
  headers: Record<string, string> = {},
): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'POST', url, payload: payload as object, headers: { ...SAME_ORIGIN, ...headers }, cookies });
}

/** The token from the last letter to the address: it comes only in the link and nowhere else. */
export function tokenFrom(mail: CollectedMail, marker: '#confirm=' | '#reset=', email: string): string {
  return decodeURIComponent((mail.linkTo(email) ?? '').split(marker)[1] ?? '');
}
