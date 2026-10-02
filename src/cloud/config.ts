/**
 * Offline-build safeguard.
 *
 * The platform is designed to be self-contained: the built `dist/app.html` opens with a double
 * click through `file://`, with no server and no internet. The cloud is an optional online layer,
 * not a foundation, so it is switched on by an **explicit** build flag rather than by the presence
 * of some key in the environment.
 *
 * Without `VITE_CLOUD_ENABLED=true` the sign-in interface is hidden, “Online” in sharing is
 * disabled, and no request to `/api` is made: under `file://` there would be nowhere to address it.
 */
export const cloudConfigured = import.meta.env.VITE_CLOUD_ENABLED === 'true';

/**
 * API address. The same origin as the static files (Caddy serves `dist/` and proxies `/api/*`),
 * so the path is relative: there are no cross-origin requests, hence no CORS, no preflight and
 * no token in the browser.
 */
export const CLOUD_API_BASE = '/api';
