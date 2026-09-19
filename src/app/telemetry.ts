import { CLOUD_API_BASE, cloudConfigured } from '../cloud/config';

/** The closed set is the privacy boundary: events carry no arbitrary fields or identifiers. */
export const TELEMETRY_EVENTS = [
  'application-opened',
  'scene-edited',
  'solution-prepared',
  'share-created',
] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** A page reports each aggregate event at most once; failures never affect the lesson. */
export function createTelemetryReporter(enabled: boolean, request: Request = fetch) {
  const sent = new Set<TelemetryEvent>();

  return (event: TelemetryEvent): void => {
    if (!enabled || sent.has(event)) return;
    sent.add(event);
    void request(`${CLOUD_API_BASE}/telemetry`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ event }),
      cache: 'no-store',
      credentials: 'omit',
      keepalive: true,
    }).catch(() => {});
  };
}

/** The offline build makes no request, including for telemetry. */
export const reportTelemetry = createTelemetryReporter(cloudConfigured);
