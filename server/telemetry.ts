import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';

import { ANALYTICS_PROJECTS, PROJECT_EVENTS, type AnalyticsProject, type UsageEvent } from '../src/analytics/contract';
import type { Database, Queryable } from './db/database';
import { ApiError } from './errors';
import type { VisitorLocation } from './geo';

export const LEGACY_EVENTS = ['application-opened', 'scene-edited', 'solution-prepared', 'share-created'] as const;
export type LegacyEvent = (typeof LEGACY_EVENTS)[number];
const LEGACY_SERIES = {
  'application-opened': 'application-opened',
  'scene-edited': 'legacy-scene-edited',
  'solution-prepared': 'legacy-solution-prepared',
  'share-created': 'legacy-share-created',
} as const satisfies Record<LegacyEvent, string>;

export function legacySeries(event: LegacyEvent) {
  return LEGACY_SERIES[event];
}

const BROWSER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const VISITOR_RETENTION_DAYS = 90;
export const UTC_DAY = "(now() at time zone 'UTC')::date";

// `cubot` is a phone brand whose Android user agent otherwise resembles a crawler.
const AUTOMATED_AGENT = /(?<!cu)bot\b|crawl|spider|slurp|externalhit|headless|lighthouse|inspectiontool|preview/i;

function isAutomatedAgent(userAgent: string | undefined): boolean {
  return userAgent === undefined || userAgent.trim() === '' || AUTOMATED_AGENT.test(userAgent);
}

interface Visitor {
  readonly browserId: string;
  readonly location: VisitorLocation | null;
}

function parseTelemetry(body: unknown, allowed: readonly UsageEvent[]) {
  const invalid = () => new ApiError(400, 'invalid-telemetry', 'Событие телеметрии не распознано.');
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const record = body as Record<string, unknown>;
  if (typeof record.event !== 'string' || !allowed.includes(record.event as UsageEvent)) throw invalid();
  const hasBrowserId = Object.hasOwn(record, 'browserId');
  if (Object.keys(record).length !== (hasBrowserId ? 2 : 1)) throw invalid();
  const event = record.event as UsageEvent;
  if (!hasBrowserId) return { event, browserId: null };
  if (typeof record.browserId !== 'string' || !BROWSER_ID.test(record.browserId)) throw invalid();
  return { event, browserId: record.browserId.toLowerCase() };
}

function browserHash(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export async function recordTelemetry(
  db: Database,
  event: UsageEvent,
  visitor: Visitor | null = null,
  product: AnalyticsProject | null = null,
): Promise<void> {
  const project = product ?? 'stereometry';
  const series = product === null ? legacySeries(event as LegacyEvent) : event;
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into telemetry_daily (project, day, event, count)
       values ($1, ${UTC_DAY}, $2, 1)
       on conflict (project, day, event) do update set count = telemetry_daily.count + 1`,
      [project, series],
    );
    if (product !== null) {
      await tx.query(
        `insert into telemetry_project_started (project, day)
         select $1, ${UTC_DAY} where not exists (
           select 1 from telemetry_project_started where project = $1 and day <= ${UTC_DAY}
         )
         on conflict (project) do update set day = excluded.day
         where excluded.day < telemetry_project_started.day`,
        [project],
      );
    }
    if (visitor === null) return;
    const { browserId, location } = visitor;
    // Retain the original namespace for Stereometry's existing visitor history.
    const hash = browserHash(project === 'stereometry' ? browserId : `${project}:visitor:${browserId}`);
    await tx.query(
      `insert into telemetry_visitors (project, day, browser_hash, country, region)
       values ($1, ${UTC_DAY}, $2, $3, $4)
       on conflict (project, day, browser_hash) do update
         set country = excluded.country, region = excluded.region
         where telemetry_visitors.country is null and excluded.country is not null`,
      [project, hash, location?.country ?? null, location?.region ?? null],
    );
    if (series === event) {
      await tx.query(
        `insert into telemetry_action_browsers (project, day, event, browser_hash)
         values ($1, ${UTC_DAY}, $2, $3) on conflict do nothing`,
        [project, event, browserHash(`${project}:action:${event}:${browserId}`)],
      );
    }
  });
}

/** Keep the daily totals after the hashes used for distinct counts expire. */
export async function deleteExpiredVisitors(db: Queryable): Promise<number> {
  const oldest = `${UTC_DAY} - ($1::integer - 1)`;
  const { rows: [result] } = await db.query<{ removed: number }>(
    `with actions as (delete from telemetry_action_browsers where day < ${oldest} returning 1),
          visitors as (delete from telemetry_visitors where day < ${oldest} returning 1)
     select (select count(*) from actions) + (select count(*) from visitors) as removed`,
    [VISITOR_RETENTION_DAYS],
  );
  return result?.removed ?? 0;
}

/** Public, origin-checked, credential-free endpoints. Paths select the project. */
export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  function register(path: string, product: AnalyticsProject | null) {
    const events = product === null ? LEGACY_EVENTS : PROJECT_EVENTS[product];
    app.post(
      path,
      {
        bodyLimit: 512,
        // Allow a whole school behind one address to use the application at once.
        config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
      },
      async (request, reply) => {
        const { event, browserId } = parseTelemetry(request.body, events);
        reply.header('cache-control', 'no-store');
        if (isAutomatedAgent(request.headers['user-agent'])) return reply.code(204).send();
        const visitor = browserId === null ? null : { browserId, location: app.locate(request.ip) };
        await recordTelemetry(app.db, event, visitor, product);
        return reply.code(204).send();
      },
    );
  }
  register('/', null);
  for (const project of ANALYTICS_PROJECTS) register(`/${project}`, project);
};
