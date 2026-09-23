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

/**
 * The migrations that started each record. A table counts from the first whole day after its
 * migration ran, so a comparison never sets a full period against one the record only half
 * saw; `0010` also changed who counts as a visitor, so earlier rows are not comparable.
 */
const EVENTS_RECORDED_BY = '0008_telemetry.sql';
const VISITORS_RECORDED_BY = '0010_telemetry_visitors.sql';

/**
 * Crawlers, link previews, and headless browsers that run the page begin with empty storage,
 * so each visit would add a new visitor. A missing agent is a script, not a browser. `cubot`
 * is a phone brand whose Android agents otherwise read as a bot.
 */
const AUTOMATED_AGENT = /(?<!cu)bot\b|crawl|spider|slurp|externalhit|headless|lighthouse|inspectiontool|preview/i;

export function isAutomatedAgent(userAgent: string | undefined): boolean {
  return userAgent === undefined || userAgent.trim() === '' || AUTOMATED_AGENT.test(userAgent);
}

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

export type ComparedMetric = 'visitors' | TelemetryEvent;

export interface ComparedValue {
  readonly metric: ComparedMetric;
  readonly current: number;
  /** `null` when the record does not cover the whole previous period. */
  readonly previous: number | null;
}

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

/**
 * The last `days` whole UTC days, ending yesterday, against the `days` before them. Today is
 * left out on both sides because it has not ended: a partial day would read as a decline.
 */
export interface PeriodComparison {
  readonly current: DayRange;
  readonly previous: DayRange;
  /** Visitors appear only when both periods fit inside the retained hashes. */
  readonly values: readonly ComparedValue[];
}

export interface TelemetryReport {
  readonly days: number;
  readonly rows: readonly TelemetryReportRow[];
  /** Every window in `VISITOR_WINDOWS`, whatever period `days` selects. */
  readonly visitorWindows: readonly VisitorWindow[];
  readonly dailyVisitors: readonly DailyVisitors[];
  /** Each visitor of the period once, at the latest location known for them. */
  readonly places: readonly VisitorPlace[];
  readonly comparison: PeriodComparison;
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

async function recordCoversPrevious(db: Queryable, migration: string, days: number): Promise<boolean> {
  const result = await db.query<{ covered: boolean | null }>(
    `select (select applied_at::date + 1 from schema_migrations where version = $1)
              <= current_date - 2 * $2::integer as covered`,
    [migration, days],
  );
  return result.rows[0]?.covered === true;
}

async function comparePeriods(db: Queryable, days: number): Promise<PeriodComparison> {
  const ranges = await db.query<{ current_from: string; current_to: string; previous_from: string; previous_to: string }>(
    `select (current_date - $1::integer)::text as current_from,
            (current_date - 1)::text as current_to,
            (current_date - 2 * $1::integer)::text as previous_from,
            (current_date - $1::integer - 1)::text as previous_to`,
    [days],
  );
  const range = ranges.rows[0];
  const totals = await db.query<{ event: TelemetryEvent; current: number; previous: number }>(
    `select event,
            coalesce(sum(count) filter (where day >= current_date - $1::integer), 0)::bigint as current,
            coalesce(sum(count) filter (where day < current_date - $1::integer), 0)::bigint as previous
       from telemetry_daily
      where day >= current_date - 2 * $1::integer and day < current_date
      group by event`,
    [days],
  );
  const eventsCovered = await recordCoversPrevious(db, EVENTS_RECORDED_BY, days);
  const values: ComparedValue[] = [];
  // Both periods lie in days 1..2·days ago, and the oldest retained hash is from `retention - 1` days ago.
  if (2 * days <= VISITOR_RETENTION_DAYS - 1) {
    const visitors = await db.query<{ current: number; previous: number }>(
      `select count(distinct browser_hash) filter (where day >= current_date - $1::integer) as current,
              count(distinct browser_hash) filter (where day < current_date - $1::integer) as previous
         from telemetry_visitors
        where day >= current_date - 2 * $1::integer and day < current_date`,
      [days],
    );
    const row = visitors.rows[0];
    const covered = await recordCoversPrevious(db, VISITORS_RECORDED_BY, days);
    values.push({ metric: 'visitors', current: row?.current ?? 0, previous: covered ? row?.previous ?? 0 : null });
  }
  for (const event of TELEMETRY_EVENTS) {
    const row = totals.rows.find((total) => total.event === event);
    values.push({ metric: event, current: row?.current ?? 0, previous: eventsCovered ? row?.previous ?? 0 : null });
  }
  return {
    current: { from: range.current_from, to: range.current_to },
    previous: { from: range.previous_from, to: range.previous_to },
    values,
  };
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
  return {
    days,
    rows: rows.rows,
    visitorWindows,
    dailyVisitors: daily.rows,
    places: places.rows,
    comparison: await comparePeriods(db, days),
  };
}

/** Public, origin-checked, credential-free endpoint for daily totals and visitor hashes. */
export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: unknown }>('/', {
    // A whole school shares one address, and several classes may open a link in the same
    // minute; a refused report is silently lost, so the limit only stops a flood.
    config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const telemetry = parseTelemetry(request.body);
    reply.header('cache-control', 'no-store');
    // Accepted and dropped alike, so a crawler learns nothing from the answer.
    if (isAutomatedAgent(request.headers['user-agent'])) return reply.code(204).send();
    const visitor = telemetry.browserId === null
      ? null
      : { browserId: telemetry.browserId, location: app.locate(request.ip) };
    await recordTelemetry(app.db, telemetry.event, visitor);
    return reply.code(204).send();
  });
};
