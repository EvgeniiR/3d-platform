/**
 * External sign-in providers: Google and Yandex ID.
 *
 * The sign-in routes know exactly two things about a provider: how to build the address of the
 * consent page and how to turn the received `code` into a profile. Everything else — the
 * concrete addresses, the shape of the token endpoint's response, the names of the profile
 * fields — is locked in here, behind the narrow `OAuthProvider` interface. There are two
 * reasons.
 *
 * First: the sign-in test must not go to the network. By putting a fake provider into the
 * registry, an integration test checks the whole path — `state`, PKCE, session rotation,
 * account creation — without depending on the availability of Google or on secrets in the
 * environment.
 *
 * Second: providers share only the skeleton (authorization code + PKCE), while the details
 * diverge — down to where in the response the email address lies. When the flow has to be
 * checked against the live documentation, one function needs to be fixed, not the sign-in logic.
 */

import type { ProviderCredentials } from './providerEnv';
import { credentialsFromEnv } from './providerEnv';

const OAUTH_PROVIDERS = ['google', 'yandex'] as const;

export type ProviderName = (typeof OAUTH_PROVIDERS)[number];

export function configuredProviderNames(): ProviderName[] {
  const registry = oauthProviders();
  return OAUTH_PROVIDERS.filter((name) => registry.get(name) !== null);
}

export function isProviderName(value: string): value is ProviderName {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Names for the text a teacher reads: “Sign in with Yandex ID”, not "via yandex". */
export const PROVIDER_TITLES: Readonly<Record<ProviderName, string>> = {
  google: 'Google',
  yandex: 'Яндекс ID',
};

/**
 * What the platform takes from a provider: its account identifier and the email address.
 *
 * The email is needed not for display but so that signing in through a provider leads to the
 * same account as signing in with a password: the address is the common point of all three
 * ways. That is why `emailVerified` matters too. Merging on an unverified address would mean
 * that a provider that does not check email opens someone else's library — a known way of
 * taking over an account. A provider that cannot call the address verified is only good for
 * creating a new account.
 *
 * `scope` for both is the smallest one that yields these two fields: the platform requests
 * neither a name nor an avatar and cannot store them.
 */
export interface ProviderProfile {
  readonly providerUserId: string;
  readonly email: string;
  readonly emailVerified: boolean;
}

interface AuthorizationRequest {
  readonly state: string;
  /** base64url(sha256(code_verifier)); the verifier itself never goes out. */
  readonly codeChallenge: string;
  readonly redirectUri: string;
}

interface ExchangeRequest {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
}

export interface OAuthProvider {
  readonly name: ProviderName;
  authorizationUrl(request: AuthorizationRequest): string;
  /** Exchange of the code for a token and a profile. Any failure is an exception; a partial profile is not allowed. */
  fetchProfile(request: ExchangeRequest): Promise<ProviderProfile>;
}

export interface ProviderRegistry {
  /** `null` — the provider is not configured in the environment: a server fault, not a request fault. */
  get(name: ProviderName): OAuthProvider | null;
}

interface ProviderSpec {
  readonly name: ProviderName;
  readonly authorizationEndpoint: string;
  readonly tokenEndpoint: string;
  readonly scope: string;
  /** Parameters beyond those common to authorization code + PKCE. */
  readonly authorizationExtras?: Readonly<Record<string, string>>;
  readProfile(tokens: TokenResponse, credentials: ProviderCredentials): Promise<ProviderProfile>;
}

interface TokenResponse {
  readonly access_token?: string;
  readonly [key: string]: unknown;
}

const GOOGLE: ProviderSpec = {
  name: 'google',
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  // `profile` is not requested: the platform has nowhere to store a name and avatar and no reason to show them.
  scope: 'openid email',
  readProfile: async (tokens) => {
    const info = await getJson('https://openidconnect.googleapis.com/v1/userinfo', {
      authorization: `Bearer ${requireAccessToken(tokens)}`,
    });
    return {
      providerUserId: requireString(info.sub, 'google.sub'),
      email: requireString(info.email, 'google.email'),
      // Google reports the flag honestly, including `false` for Workspace accounts with an
      // unverified address. The value is coerced strictly: anything that is not `true` means "no".
      emailVerified: info.email_verified === true,
    };
  },
};

const YANDEX: ProviderSpec = {
  name: 'yandex',
  authorizationEndpoint: 'https://oauth.yandex.ru/authorize',
  tokenEndpoint: 'https://oauth.yandex.ru/token',
  // `login:avatar` is not needed: there is nowhere to show an avatar.
  scope: 'login:email login:info',
  readProfile: async (tokens) => {
    const info = await getJson('https://login.yandex.ru/info?format=json', {
      authorization: `OAuth ${requireAccessToken(tokens)}`,
    });
    return {
      providerUserId: requireString(info.id, 'yandex.id'),
      email: requireString(info.default_email, 'yandex.default_email'),
      // Yandex gives no separate flag: the address is bound to its own account and is verified
      // on its side when added. Refusing to merge for want of a formal flag would mean a second
      // account for everyone who signed in with Yandex.
      emailVerified: true,
    };
  },
};

const SPECS: Readonly<Record<ProviderName, ProviderSpec>> = { google: GOOGLE, yandex: YANDEX };

function httpProvider(spec: ProviderSpec, credentials: ProviderCredentials): OAuthProvider {
  return {
    name: spec.name,
    authorizationUrl: (request) => {
      const url = new URL(spec.authorizationEndpoint);
      const params: Record<string, string> = {
        response_type: 'code',
        client_id: credentials.clientId,
        redirect_uri: request.redirectUri,
        scope: spec.scope,
        state: request.state,
        code_challenge: request.codeChallenge,
        code_challenge_method: 'S256',
        ...spec.authorizationExtras,
      };
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      return url.toString();
    },
    fetchProfile: async (request) => {
      const tokens = await postForm(spec.tokenEndpoint, {
        grant_type: 'authorization_code',
        code: request.code,
        code_verifier: request.codeVerifier,
        redirect_uri: request.redirectUri,
        client_id: credentials.clientId,
        // The secret goes out only from here, server to server: it is never in the browser.
        client_secret: credentials.clientSecret,
      });
      return spec.readProfile(tokens, credentials);
    },
  };
}

/**
 * The registry from the environment. Built lazily and not rebuilt on every request to an
 * unfamiliar provider: the process configuration does not change on the fly.
 */
function envRegistry(): ProviderRegistry {
  const built = new Map<ProviderName, OAuthProvider | null>();
  return {
    get(name) {
      if (!built.has(name)) {
        const credentials = credentialsFromEnv(name);
        built.set(name, credentials === null ? null : httpProvider(SPECS[name], credentials));
      }
      return built.get(name) ?? null;
    },
  };
}

let registry: ProviderRegistry | null = null;

export function oauthProviders(): ProviderRegistry {
  registry ??= envRegistry();
  return registry;
}

/**
 * Replacing the registry. It exists for the tests: the network is unavailable and not needed in
 * them, and the whole point of testing sign-in is what our server does around the provider's
 * response. `null` restores the registry built from the environment.
 */
export function setOAuthProviders(next: ProviderRegistry | null): void {
  registry = next;
}

async function getJson(url: string, headers: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`provider responded ${response.status} to ${url}`);
  return asRecord(await response.json());
}

async function postForm(url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  if (!response.ok) throw new Error(`provider responded ${response.status} to ${url}`);
  return asRecord(await response.json());
}

function requireAccessToken(tokens: TokenResponse): string {
  return requireString(tokens.access_token, 'access_token');
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('provider returned a non-object');
  return value as Record<string, unknown>;
}

/** The identifier may be a number (Yandex) or a string (Google): it is coerced to a string. */
function requireString(value: unknown, what: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  throw new Error(`the provider response has no required field ${what}`);
}
