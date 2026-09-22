import { CLOUD_API_BASE, cloudConfigured } from '../cloud/config';

/** Event names are closed: analytics never accepts a task, scene, account, or free-form value. */
export const TELEMETRY_EVENTS = [
  'application-opened',
  'scene-edited',
  'solution-prepared',
  'share-created',
] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

// The key predates counting every visitor; renaming it would count each returning browser twice.
const VISITOR_ID_KEY = 'stereometry-active-browser-v1';

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type VisitorId = () => string | null;
type Clock = () => Date;

function createVisitorId(): string | null {
  if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') return null;
  return crypto.randomUUID();
}

/** A random local token identifies a browser for aggregate counts only; it is never an account id. */
export function visitorId(): string | null {
  try {
    const stored = localStorage.getItem(VISITOR_ID_KEY);
    if (stored && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(stored)) return stored;
    const created = createVisitorId();
    if (created === null) return null;
    localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    // A browser that refuses local storage still adds to event totals, not to the visitor count.
    return null;
  }
}

/**
 * A page reports each event once per UTC day, so a board left open overnight still counts as
 * a visitor on the day it is used again. Failures never affect the lesson.
 */
export function createTelemetryReporter(
  enabled: boolean,
  request: Request = fetch,
  browserId: VisitorId = visitorId,
  now: Clock = () => new Date(),
) {
  const sent = new Set<string>();

  return (event: TelemetryEvent): void => {
    if (!enabled) return;
    const key = `${now().toISOString().slice(0, 10)} ${event}`;
    if (sent.has(key)) return;
    sent.add(key);
    const id = browserId();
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
