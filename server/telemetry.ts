import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';

import type { Database, Queryable } from './db/database';
import { ApiError } from './errors';
import type { VisitorLocation } from './geo';

/** Event names are fixed so a request cannot carry a task, scene, account, or free-form value. */
export const TELEMETRY_EVENTS = [
  'application-opened',
  'scene-edited',
  'solution-prepared',
  'share-created',
] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

const BROWSER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Visitor hashes live exactly as long as the dashboard's longest window. */
export const VISITOR_RETENTION_DAYS = 90;
/** Rolling windows of distinct visitors, in UTC days including today. */
export const VISITOR_WINDOWS = [7, 30, VISITOR_RETENTION_DAYS] as const;

export interface TelemetryReportRow {
  readonly day: string;
  readonly event: TelemetryEvent;
  readonly count: string;
}

export interface VisitorWindow {
  readonly days: number;
  readonly visitors: number;
}

export interface DailyVisitors {
  readonly day: string;
  readonly visitors: number;
}

export interface VisitorPlace {
  readonly country: string | null;
  readonly region: string | null;
  readonly visitors: number;
}

export interface TelemetryReport {
  readonly days: number;
  readonly rows: readonly TelemetryReportRow[];
  /** Every window in `VISITOR_WINDOWS`, whatever period `days` selects. */
  readonly visitorWindows: readonly VisitorWindow[];
  readonly dailyVisitors: readonly DailyVisitors[];
  /** Each visitor of the period once, at the latest location known for them. */
  readonly places: readonly VisitorPlace[];
}

export interface Visitor {
  readonly browserId: string;
  readonly location: VisitorLocation | null;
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
  if (typeof record.browserId !== 'string' || !BROWSER_ID.test(record.browserId)) throw invalidTelemetry();
  return { event: record.event, browserId: record.browserId };
}

function invalidTelemetry(): ApiError {
  return new ApiError(400, 'invalid-telemetry', 'Событие телеметрии не распознано.');
}

function browserHash(browserId: string): Buffer {
  return createHash('sha256').update(browserId, 'utf8').digest();
}

export async function recordTelemetry(db: Database, event: TelemetryEvent, visitor: Visitor | null = null): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into telemetry_daily (day, event, count)
       values (current_date, $1, 1)
       on conflict (day, event) do update set count = telemetry_daily.count + 1`,
      [event],
    );
    if (visitor === null) return;
    // The first known location of the day stays; a later one only fills a gap.
    await tx.query(
      `insert into telemetry_visitors (day, browser_hash, country, region)
       values (current_date, $1, $2, $3)
       on conflict (day, browser_hash) do update
         set country = excluded.country, region = excluded.region
         where telemetry_visitors.country is null and excluded.country is not null`,
      [browserHash(visitor.browserId), visitor.location?.country ?? null, visitor.location?.region ?? null],
    );
  });
}

/** Retained hashes identify visitors only within the dashboard's longest window. */
export async function deleteExpiredVisitors(db: Queryable): Promise<number> {
  const result = await db.query(
    'delete from telemetry_visitors where day < current_date - ($1::integer - 1)',
    [VISITOR_RETENTION_DAYS],
  );
  return result.rowCount;
}

async function countVisitors(db: Queryable, days: number): Promise<number> {
  const result = await db.query<{ visitors: number }>(
    `select count(distinct browser_hash) as visitors
       from telemetry_visitors
      where day >= current_date - ($1::integer - 1)`,
    [days],
  );
  return result.rows[0]?.visitors ?? 0;
}

export async function readTelemetryReport(db: Database, days: number): Promise<TelemetryReport> {
  const rows = await db.query<TelemetryReportRow>(
    `select day::text as day, event, count::text as count
       from telemetry_daily
      where day >= current_date - ($1::integer - 1)
      order by day, event`,
    [days],
  );
  const visitorWindows: VisitorWindow[] = [];
  for (const windowDays of VISITOR_WINDOWS) {
    visitorWindows.push({ days: windowDays, visitors: await countVisitors(db, windowDays) });
  }
  const daily = await db.query<DailyVisitors>(
    `select day::text as day, count(*) as visitors
       from telemetry_visitors
      where day >= current_date - ($1::integer - 1)
      group by day
      order by day`,
    [days],
  );
  // A visitor seen in two places within the period is counted once, where last located.
  const places = await db.query<VisitorPlace>(
    `select country, region, count(*) as visitors
       from (select distinct on (browser_hash) country, region
               from telemetry_visitors
              where day >= current_date - ($1::integer - 1)
              order by browser_hash, country is null, day desc) latest
      group by country, region
      order by visitors desc, country nulls last, region nulls last`,
    [days],
  );
  return { days, rows: rows.rows, visitorWindows, dailyVisitors: daily.rows, places: places.rows };
}

/** Public, origin-checked, credential-free endpoint for daily totals and visitor hashes. */
export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: unknown }>('/', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const telemetry = parseTelemetry(request.body);
    const visitor = telemetry.browserId === null
      ? null
      : { browserId: telemetry.browserId, location: app.locate(request.ip) };
    await recordTelemetry(app.db, telemetry.event, visitor);
    reply.header('cache-control', 'no-store');
    return reply.code(204).send();
  });
};
