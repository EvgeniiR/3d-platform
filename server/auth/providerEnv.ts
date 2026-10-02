/**
 * Application secrets at the providers — from the environment.
 *
 * Why not in `config.ts`. The general configuration is checked once at startup and brings
 * the server down on the first gap: without `DATABASE_URL` it cannot work at all. With the
 * sign-in providers that rule does not fit. There are two of them, each is configured
 * separately and in its own time (registering an application with Yandex is a slow external
 * procedure), and a server without a configured Google must still come up and serve
 * everything else: reading publications, syncing those already signed in, the liveness check.
 * So the absence of secrets is not a startup failure but the absence of one way of signing
 * in, and it is checked at the moment a route is called, not in `loadConfig`.
 *
 * Name format: `OAUTH_<PROVIDER>_CLIENT_ID` and `OAUTH_<PROVIDER>_CLIENT_SECRET`.
 */

import type { ProviderName } from './oauthProviders';

export interface ProviderCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

function envNames(provider: ProviderName): { id: string; secret: string } {
  const prefix = `OAUTH_${provider.toUpperCase()}`;
  return { id: `${prefix}_CLIENT_ID`, secret: `${prefix}_CLIENT_SECRET` };
}

/** `null` — the provider is not configured: the "identifier + secret" pair is not in the environment. */
export function credentialsFromEnv(
  provider: ProviderName,
  env: NodeJS.ProcessEnv = process.env,
): ProviderCredentials | null {
  const names = envNames(provider);
  const clientId = env[names.id]?.trim();
  const clientSecret = env[names.secret]?.trim();
  // Half a setting is a configuration error, not a half-configured provider: exchanging a code
  // without a secret will not succeed anyway, so such a provider is considered absent.
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/**
 * Exactly which variables are missing. The log needs it: an administrator who sees a sign-in
 * refusal must read the name of the missing variable rather than guess it. These names do not
 * go outward — the response says only that this way of signing in is not configured.
 */
export function missingEnvNames(
  provider: ProviderName,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const names = envNames(provider);
  return [names.id, names.secret].filter((name) => !env[name]?.trim());
}
