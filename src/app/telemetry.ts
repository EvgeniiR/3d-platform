import { CLOUD_API_BASE, cloudConfigured } from '../cloud/config';

/** Event names are closed: analytics never accepts a task, scene, account, or free-form value. */
export const TELEMETRY_EVENTS = [
  'application-opened',
  'scene-edited',
  'solution-prepared',
  'share-created',
] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

const ACTIVE_EVENTS = new Set<TelemetryEvent>(['scene-edited', 'solution-prepared', 'share-created']);
const BROWSER_ID_KEY = 'stereometry-active-browser-v1';

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type BrowserId = () => string | null;

function createBrowserId(): string | null {
  if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') return null;
  return crypto.randomUUID();
}

/** A random local token identifies a browser for aggregate activity only; it is never an account id. */
export function activeBrowserId(): string | null {
  try {
    const stored = localStorage.getItem(BROWSER_ID_KEY);
    if (stored && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(stored)) return stored;
    const created = createBrowserId();
    if (created === null) return null;
    localStorage.setItem(BROWSER_ID_KEY, created);
    return created;
  } catch {
    // A browser that refuses local storage remains outside the distinct-browser estimate.
    return null;
  }
}

/** A page reports each aggregate event once; failures never affect the lesson. */
export function createTelemetryReporter(enabled: boolean, request: Request = fetch, browserId: BrowserId = activeBrowserId) {
  const sent = new Set<TelemetryEvent>();

  return (event: TelemetryEvent): void => {
    if (!enabled || sent.has(event)) return;
    sent.add(event);
    const id = ACTIVE_EVENTS.has(event) ? browserId() : null;
    const body = id === null ? { event } : { event, browserId: id };
    void request(`${CLOUD_API_BASE}/telemetry`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      keepalive: true,
    }).catch(() => {});
  };
}

/** The offline build makes no request, including for telemetry. */
export const reportTelemetry = createTelemetryReporter(cloudConfigured);
