/**
 * The path under which the platform is served.
 *
 * The value is the same as in `infra/Caddyfile` and it does not change: links to publications
 * were issued under this path, and publications are irrevocable.
 *
 * Account flows return directly here so the outcome does not depend on a root redirect.
 */
export const APP_PATH = '/stereometry/';

/** An address inside the platform: `appPath('?auth=verified')`; `appPath()` simply opens it. */
export function appPath(suffix = ''): string {
  return `${APP_PATH}${suffix}`;
}
