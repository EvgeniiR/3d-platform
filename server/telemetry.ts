import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';

import type { Database, Queryable } from './db/database';
import { ApiError } from './errors';

/** Event names are fixed so a request cannot carry a task, scene, account, or free-form value. */
export const TELEMETRY_EVENTS = [
  'application-opened',
  'scene-edited',
  'solution-prepared',
  'share-created',
] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

const ACTIVE_EVENTS = new Set<TelemetryEvent>(['scene-edited', 'solution-prepared', 'share-created']);
const BROWSER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ACTIVE_BROWSER_RETENTION_DAYS = 90;

export interface TelemetryReportRow {
  readonly day: string;
  readonly event: TelemetryEvent;
  readonly count: string;
}

export interface TelemetryReport {
  readonly days: number;
  readonly rows: readonly TelemetryReportRow[];
  readonly activeBrowsers: number;
}

interface TelemetryPayload {
  readonly event: TelemetryEvent;
  readonly browserId: string | null;
}

function isTelemetryEvent(value: unknown): value is TelemetryEvent {
  return typeof value === 'string' && (TELEMETRY_EVENTS as readonly string[]).includes(value);
}

function parseTelemetry(body: unknown): TelemetryPayload {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw invalidTelemetry();
  const record = body as Record<string, unknown>;
  if (!isTelemetryEvent(record.event)) throw invalidTelemetry();
  const hasBrowserId = Object.hasOwn(record, 'browserId');
  const expectedKeys = hasBrowserId ? 2 : 1;
  if (Object.keys(record).length !== expectedKeys) throw invalidTelemetry();
  if (!hasBrowserId) return { event: record.event, browserId: null };
  if (!ACTIVE_EVENTS.has(record.event) || typeof record.browserId !== 'string' || !BROWSER_ID.test(record.browserId)) {
    throw invalidTelemetry();
  }
  return { event: record.event, browserId: record.browserId };
}

function invalidTelemetry(): ApiError {
  return new ApiError(400, 'invalid-telemetry', 'Событие телеметрии не распознано.');
}

function browserHash(browserId: string): Buffer {
  return createHash('sha256').update(browserId, 'utf8').digest();
}

export async function recordTelemetry(db: Database, event: TelemetryEvent, browserId: string | null = null): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into telemetry_daily (day, event, count)
       values (current_date, $1, 1)
       on conflict (day, event) do update set count = telemetry_daily.count + 1`,
      [event],
    );
    if (browserId !== null && ACTIVE_EVENTS.has(event)) {
      await tx.query(
        `insert into telemetry_active_browsers (day, browser_hash)
         values (current_date, $1)
         on conflict do nothing`,
        [browserHash(browserId)],
      );
    }
  });
}

/** Retained hashes identify active browsers only within the dashboard's longest period. */
export async function deleteExpiredActiveBrowsers(db: Queryable): Promise<number> {
  const result = await db.query(
    'delete from telemetry_active_browsers where day < current_date - ($1::integer - 1)',
    [ACTIVE_BROWSER_RETENTION_DAYS],
  );
  return result.rowCount;
}

export async function readTelemetryReport(db: Database, days: number): Promise<TelemetryReport> {
  const rows = await db.query<TelemetryReportRow>(
    `select day::text as day, event, count::text as count
       from telemetry_daily
      where day >= current_date - ($1::integer - 1)
      order by day, event`,
    [days],
  );
  const active = await db.query<{ count: number }>(
    `select count(distinct browser_hash) as count
       from telemetry_active_browsers
      where day >= current_date - ($1::integer - 1)`,
    [days],
  );
  return { days, rows: rows.rows, activeBrowsers: active.rows[0]?.count ?? 0 };
}

/** Public, origin-checked, credential-free endpoint for daily totals and active-browser hashes. */
export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: unknown }>('/', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const telemetry = parseTelemetry(request.body);
    await recordTelemetry(app.db, telemetry.event, telemetry.browserId);
    reply.header('cache-control', 'no-store');
    return reply.code(204).send();
  });
};
