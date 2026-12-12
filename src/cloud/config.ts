/**
 * Cloud-less build safeguard.
 *
 * The platform is designed to work locally: lesson preparation needs no server and no account.
 * The cloud is an optional online layer, not a foundation, so it is switched on by an
 * **explicit** build flag rather than by the presence of some key in the environment.
 *
 * Without `VITE_CLOUD_ENABLED=true` the sign-in interface is hidden, “Online” in sharing is
 * disabled, and no request to `/api` is made: a build served without the platform's server
 * (the browser tests, `npm run preview`) would have nowhere to address it.
 */
export const cloudConfigured = import.meta.env.VITE_CLOUD_ENABLED === 'true';

/** Read the test switch without loading the in-memory workspace backend on the analytics page. */
export const cloudE2eEnabled = import.meta.env.MODE === 'cloud-e2e' && import.meta.env.VITE_CLOUD_E2E === 'true';

/**
 * API address. The same origin as the static files (Caddy serves `dist/` and proxies `/api/*`),
 * so the path is relative: there are no cross-origin requests, hence no CORS, no preflight and
 * no token in the browser.
 */
export const CLOUD_API_BASE = '/api';
