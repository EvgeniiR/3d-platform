/**
 * The path under which the platform is served.
 *
 * The value is the same as in `infra/Caddyfile` and it does not change: links to publications
 * were issued under this path, and publications are irrevocable.
 *
 * It is kept here, rather than in two places, because of a non-obvious property of how the
 * root is served: Caddy answers the root with `redir * /stereometry/ 308`, that is with a
 * static address, and the query string is lost in such a redirect. So a server that sends a
 * person to `/?auth=failed` sends them nowhere: the flag never reaches the application. Every
 * return after sign-in is built from here, with the full path from the start.
 */
export const APP_PATH = '/stereometry/';

/** An address inside the platform: `appPath('?auth=verified')`; `appPath()` simply opens it. */
export function appPath(suffix = ''): string {
  return `${APP_PATH}${suffix}`;
}
