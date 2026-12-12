import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';

import { VISITOR_RETENTION_DAYS } from '../src/analytics/calendar';
import {
  ANALYTICS_PROJECTS,
  LANGUAGE_CHANGE_EVENT,
  PROJECT_EVENTS,
  type AnalyticsProject,
  type UsageEvent,
} from '../src/analytics/contract';
import type { AppLocale } from '../src/i18n/locale';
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
export { VISITOR_RETENTION_DAYS };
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

function parseTelemetry(body: unknown, product: AnalyticsProject | null) {
  const invalid = () => new ApiError(400, 'invalid-telemetry', 'Событие телеметрии не распознано.');
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const record = body as Record<string, unknown>;
  const allowed: readonly UsageEvent[] = product === null ? LEGACY_EVENTS : PROJECT_EVENTS[product];
  const event = record.event;
  if (event === LANGUAGE_CHANGE_EVENT) {
    if (product !== 'stereometry') throw invalid();
  } else if (typeof event !== 'string' || !allowed.includes(event as UsageEvent)) throw invalid();
  const hasBrowserId = Object.hasOwn(record, 'browserId');
  const hasLocale = Object.hasOwn(record, 'locale');
  if (Object.keys(record).length !== 1 + Number(hasBrowserId) + Number(hasLocale)) throw invalid();
  let browserId: string | null = null;
  if (hasBrowserId) {
    if (typeof record.browserId !== 'string' || !BROWSER_ID.test(record.browserId)) throw invalid();
    browserId = record.browserId.toLowerCase();
  }
  let locale: AppLocale | null = null;
  if (hasLocale) {
    if (product !== 'stereometry' || event !== 'application-opened') throw invalid();
    if (record.locale !== 'ru' && record.locale !== 'en') throw invalid();
    locale = record.locale;
  }
  return { event: event as UsageEvent | typeof LANGUAGE_CHANGE_EVENT, browserId, locale };
}

function browserHash(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export async function recordTelemetry(
  db: Database,
  event: UsageEvent,
  visitor: Visitor | null = null,
  product: AnalyticsProject | null = null,
  openingLocale: AppLocale | null = null,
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
        `insert into telemetry_action_browsers (project, day, event, browser_hash, locale)
         values ($1, ${UTC_DAY}, $2, $3, $4)
         on conflict (project, day, event, browser_hash) do update set locale = excluded.locale
         where excluded.locale is not null and telemetry_action_browsers.locale is distinct from excluded.locale`,
        [project, event, browserHash(`${project}:action:${event}:${browserId}`), openingLocale],
      );
    }
  });
}

/** Keep the daily totals after the hashes used for distinct counts expire. */
export async function deleteExpiredVisitors(db: Queryable): Promise<number> {
  const oldest = `${UTC_DAY} - ($1::integer - 1)`;
  const {
    rows: [result],
  } = await db.query<{ removed: number }>(
    `with actions as (delete from telemetry_action_browsers where day < ${oldest} returning 1),
          visitors as (delete from telemetry_visitors where day < ${oldest} returning 1),
          language_changes as (delete from telemetry_language_change_browsers where day < ${oldest} returning 1)
     select (select count(*) from actions) + (select count(*) from visitors) +
            (select count(*) from language_changes) as removed`,
    [VISITOR_RETENTION_DAYS],
  );
  return result?.removed ?? 0;
}

/** Public, origin-checked, credential-free endpoints. Paths select the project. */
export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  function register(path: string, product: AnalyticsProject | null) {
    app.post(
      path,
      {
        bodyLimit: 512,
        // Allow a whole school behind one address to use the application at once.
        config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
      },
      async (request, reply) => {
        const { event, browserId, locale } = parseTelemetry(request.body, product);
        reply.header('cache-control', 'no-store');
        if (isAutomatedAgent(request.headers['user-agent'])) return reply.code(204).send();
        if (event === LANGUAGE_CHANGE_EVENT) {
          if (browserId !== null) {
            await app.db.query(
              `insert into telemetry_language_change_browsers (day, browser_hash)
               values (${UTC_DAY}, $1) on conflict do nothing`,
              [browserHash(`stereometry:action:${event}:${browserId}`)],
            );
          }
          return reply.code(204).send();
        }
        const visitor = browserId === null ? null : { browserId, location: app.locate(request.ip) };
        await recordTelemetry(app.db, event, visitor, product, locale);
        return reply.code(204).send();
      },
    );
  }
  register('/', null);
  for (const project of ANALYTICS_PROJECTS) register(`/${project}`, project);
};
