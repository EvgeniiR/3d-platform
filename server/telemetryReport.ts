import { isReportDay, shiftDay, VISITOR_RETENTION_DAYS } from '../src/analytics/calendar';
import {
  ANALYTICS_PERIODS,
  ANALYTICS_PROJECTS,
  LESSON_EVENTS,
  PROJECT_EVENTS,
  type ActionTotal,
  type AnalyticsDays,
  type AnalyticsProject,
  type AnalyticsReport,
  type BrowsersByLanguage,
  type ComparedValue,
  type DailyEvent,
  type DailyVisitors,
  type DayRange,
  type LanguageAnalytics,
  type ProjectReport,
  type UsageEvent,
  type VisitorPlace,
  type VisitorWindow,
} from '../src/analytics/contract';
import type { Database, Queryable } from './db/database';
import { ApiError } from './errors';
import { LEGACY_EVENTS, legacySeries, type LegacyEvent } from './telemetry';

const EVENTS_MIGRATION = '0008_telemetry.sql';
const VISITORS_MIGRATION = '0010_telemetry_visitors.sql';
const ACTION_BROWSERS_MIGRATION = '0012_project_analytics.sql';
const LANGUAGE_MIGRATION = '0013_language_analytics.sql';
const lessonEvents: ReadonlySet<UsageEvent> = new Set(LESSON_EVENTS);

type Series = UsageEvent | ReturnType<typeof legacySeries>;
type SeriesRow = Omit<DailyEvent, 'event' | 'browsers'> & { readonly event: Series };

interface Calendar {
  readonly generatedAt: string;
  readonly today: string;
  readonly range: DayRange;
  readonly current: DayRange;
  readonly previous: DayRange;
}

interface Coverage {
  readonly eventsFrom: string | null;
  readonly visitorsFrom: string | null;
  readonly browsersFrom: string | null;
  readonly languagesFrom: string | null;
  readonly currentClientFrom: ReadonlyMap<AnalyticsProject, string>;
}

/** Use one snapshot for the calendar, counts and all distinct-browser slices. */
async function readSnapshot<T>(
  db: Database,
  days: AnalyticsDays,
  date: unknown,
  read: (tx: Queryable, calendar: Calendar, coverage: Coverage) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set transaction isolation level repeatable read, read only');
    const {
      rows: [{ generated_at: generatedAt }],
    } = await tx.query<{ generated_at: string }>(`select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as generated_at`);
    const today = generatedAt.slice(0, 10);
    if (date !== undefined && (days !== 1 || !isReportDay(date, today))) {
      throw new ApiError(400, 'invalid-telemetry', 'Для дневного отчёта выберите дату за последние 90 дней.');
    }
    const to = date ?? today;
    const lastFullDay = to === today ? shiftDay(to, -1) : to;
    const { rows: migrations } = await tx.query<{ version: string; day: string }>(
      `select version, ((applied_at at time zone 'UTC')::date)::text as day
         from schema_migrations where version = any($1::text[])`,
      [[EVENTS_MIGRATION, VISITORS_MIGRATION, ACTION_BROWSERS_MIGRATION, LANGUAGE_MIGRATION]],
    );
    const { rows: projects } = await tx.query<{ project: AnalyticsProject; day: string }>(
      'select project, day::text as day from telemetry_project_started',
    );
    const migrationDay = (version: string) => migrations.find((row) => row.version === version)?.day ?? null;
    return read(
      tx,
      {
        generatedAt,
        today,
        range: { from: shiftDay(to, 1 - days), to },
        current: { from: shiftDay(lastFullDay, 1 - days), to: lastFullDay },
        previous: { from: shiftDay(lastFullDay, 1 - 2 * days), to: shiftDay(lastFullDay, -days) },
      },
      {
        eventsFrom: migrationDay(EVENTS_MIGRATION),
        visitorsFrom: migrationDay(VISITORS_MIGRATION),
        browsersFrom: migrationDay(ACTION_BROWSERS_MIGRATION),
        languagesFrom: migrationDay(LANGUAGE_MIGRATION),
        currentClientFrom: new Map(projects.map(({ project, day }) => [project, day])),
      },
    );
  });
}

function inRange(day: string, range: DayRange): boolean {
  return day >= range.from && day <= range.to;
}

function sum(rows: readonly SeriesRow[], event: Series, range: DayRange): number {
  return rows.reduce((total, row) => (row.event === event && inRange(row.day, range) ? total + Number(row.count) : total), 0);
}

/** Recording can start partway through a UTC day, so that day does not qualify for period comparisons. */
function covers(from: string | null, range: DayRange): boolean {
  return from !== null && from < range.from;
}

function compare<Metric>(
  metric: Metric,
  counts: { current: number; previous: number },
  since: string | null,
  calendar: Calendar,
): ComparedValue<Metric> {
  return { metric, current: counts.current, previous: covers(since, calendar.previous) ? counts.previous : null };
}

async function audience(db: Queryable, project: AnalyticsProject, calendar: Calendar, visitorsFrom: string | null) {
  const { range, current, previous, today } = calendar;
  const oldest = shiftDay(today, 1 - VISITOR_RETENTION_DAYS);
  // Opening a single day needs only that day and its complete-day comparison.
  // In particular, paging through dates must not scan the entire 90-day audience each time.
  const daily = range.from === range.to;
  const start = daily && previous.from > oldest ? previous.from : oldest;
  // A browser belongs to every rolling window that includes its last visit. Aggregate once
  // in PostgreSQL and return at most one row per day, never an individual browser's history.
  const windows = daily ? ([1] as const) : ANALYTICS_PERIODS;
  const { rows } = await db.query<{
    latest: string;
    visitors: number;
    returning: number;
    current: number;
    previous: number;
  }>(
    `select latest::text, count(*) as visitors,
            count(*) filter (where active_days > 1) as returning,
            count(*) filter (where in_current) as current,
            count(*) filter (where in_previous) as previous
       from (
         select max(day) as latest,
                count(*) filter (where day >= $4) as active_days,
                bool_or(day between $5 and $6) as in_current,
                bool_or(day between $7 and $8) as in_previous
           from telemetry_visitors
          where project = $1 and day between $2 and $3
          group by browser_hash
       ) visits group by latest`,
    [project, start, range.to, range.from, current.from, current.to, previous.from, previous.to],
  );
  const visitorWindows: VisitorWindow[] = windows.map((days) => {
    const start = shiftDay(range.to, 1 - days);
    return { days, visitors: rows.reduce((total, row) => total + (row.latest >= start ? row.visitors : 0), 0) };
  });
  const returningVisitors =
    daily || visitorsFrom === null || visitorsFrom >= range.to ? null : rows.reduce((total, row) => total + row.returning, 0);
  const visitorComparison =
    previous.from < oldest
      ? null
      : compare(
          'visitors' as const,
          {
            current: rows.reduce((total, row) => total + row.current, 0),
            previous: rows.reduce((total, row) => total + row.previous, 0),
          },
          visitorsFrom,
          calendar,
        );
  return { visitorWindows, returningVisitors, visitorComparison };
}

async function readProject(db: Queryable, project: AnalyticsProject, calendar: Calendar, visitorsFrom: string | null) {
  const { rows } = await db.query<SeriesRow>(
    `select day::text as day, event, count::text as count from telemetry_daily
      where project = $1 and day between $2 and $3 order by day, event`,
    [project, calendar.previous.from, calendar.range.to],
  );
  const visitors = await audience(db, project, calendar, visitorsFrom);
  const params = [project, calendar.range.from, calendar.range.to];
  const { rows: dailyVisitors } = await db.query<DailyVisitors>(
    `select day::text as day, count(*) as visitors from telemetry_visitors
      where project = $1 and day between $2 and $3 group by day order by day`,
    params,
  );
  // Each browser is counted once, at its latest known location during this period.
  const { rows: places } = await db.query<VisitorPlace>(
    `select country, region, count(*) as visitors
       from (select distinct on (browser_hash) country, region
               from telemetry_visitors
              where project = $1 and day between $2 and $3
              order by browser_hash, country is null, day desc) latest
      group by country, region order by visitors desc, country nulls last, region nulls last`,
    params,
  );
  return { rows, ...visitors, dailyVisitors, places };
}

function compareSeries<Metric>(metric: Metric, series: Series, rows: readonly SeriesRow[], since: string | null, calendar: Calendar) {
  return compare(
    metric,
    {
      current: sum(rows, series, calendar.current),
      previous: sum(rows, series, calendar.previous),
    },
    since,
    calendar,
  );
}

async function readLanguageAnalytics(db: Queryable, range: DayRange): Promise<LanguageAnalytics> {
  const { rows: openings } = await db.query<BrowsersByLanguage>(
    `select locale, count(*) as browsers
       from (select distinct on (browser_hash) locale
               from telemetry_action_browsers
              where project = 'stereometry' and event = 'application-opened' and day between $1 and $2
              order by browser_hash, locale is null, day desc) latest
      group by locale order by locale is null, browsers desc, locale`,
    [range.from, range.to],
  );
  const {
    rows: [changes],
  } = await db.query<{ browsers: number }>(
    `select count(distinct browser_hash) as browsers
       from telemetry_language_change_browsers where day between $1 and $2`,
    [range.from, range.to],
  );
  return { openings, changedBrowsers: changes.browsers };
}

async function currentReport(db: Queryable, project: AnalyticsProject, calendar: Calendar, coverage: Coverage): Promise<ProjectReport> {
  const stereometry = project === 'stereometry';
  const started = coverage.currentClientFrom.get(project) ?? null;
  // The first event of each rollout proves that a supporting client reached the server.
  // A rare action in the same rollout can then have a genuine count of zero.
  const laterStarts = stereometry
    ? (
        await db.query<{ guide: string | null; lessons: string | null }>(
          `select (min(day) filter (where event = 'guide-workspace-opened'))::text as guide,
                  (min(day) filter (where event = any($1::text[])))::text as lessons
             from telemetry_daily where project = 'stereometry'`,
          [LESSON_EVENTS],
        )
      ).rows[0]
    : null;
  const visitorsFrom = stereometry ? coverage.visitorsFrom : started;
  const { rows, visitorWindows, returningVisitors, dailyVisitors, places, visitorComparison } = await readProject(
    db,
    project,
    calendar,
    visitorsFrom,
  );
  // Period counts must de-duplicate across days, even when the individual days are also requested.
  const { rows: browserCounts } = await db.query<{ event: UsageEvent; day: string | null; browsers: number }>(
    `select event, day::text as day, count(distinct browser_hash) as browsers from telemetry_action_browsers
      where project = $1 and day between $2 and $3 group by grouping sets ((event), (event, day))`,
    [project, calendar.range.from, calendar.range.to],
  );
  const browsers = new Map(browserCounts.map((row) => [`${row.event}:${row.day ?? ''}`, row.browsers]));
  const actions = PROJECT_EVENTS[project].map((event): ActionTotal => {
    const original = stereometry && event === 'application-opened';
    const actionStarted =
      event === 'guide-workspace-opened'
        ? (laterStarts?.guide ?? null)
        : lessonEvents.has(event)
          ? (laterStarts?.lessons ?? null)
          : started;
    const countsFrom = original ? coverage.eventsFrom : actionStarted;
    const browsersFrom = original ? coverage.browsersFrom : actionStarted;
    return {
      event,
      count: sum(rows, event, calendar.range),
      browsers: browsersFrom === null || browsersFrom > calendar.range.to ? null : (browsers.get(`${event}:`) ?? 0),
      countsFrom,
      browsersFrom,
    };
  });
  const values: ComparedValue<'visitors' | UsageEvent>[] = visitorComparison ? [visitorComparison] : [];
  for (const action of actions) values.push(compareSeries(action.event, action.event, rows, action.countsFrom, calendar));
  const events = new Map<Series, ActionTotal>(actions.map((action) => [action.event, action]));
  const daily: DailyEvent[] = [];
  for (const { day, event, count } of rows) {
    const action = events.get(event);
    if (!action || !inRange(day, calendar.range)) continue;
    daily.push({
      day,
      event: action.event,
      count,
      browsers: action.browsersFrom !== null && day >= action.browsersFrom ? (browsers.get(`${event}:${day}`) ?? 0) : null,
    });
  }
  return {
    project,
    visitorsFrom,
    visitorWindows,
    returningVisitors,
    dailyVisitors,
    places,
    actions,
    languages:
      stereometry && coverage.languagesFrom !== null && coverage.languagesFrom <= calendar.range.to
        ? await readLanguageAnalytics(db, calendar.range)
        : undefined,
    rows: daily,
    comparison: { current: calendar.current, previous: calendar.previous, values },
    historical: stereometry
      ? {
          edits: sum(rows, legacySeries('scene-edited'), calendar.range),
          solutions: sum(rows, legacySeries('solution-prepared'), calendar.range),
          shares: sum(rows, legacySeries('share-created'), calendar.range),
        }
      : null,
  };
}

export async function readAnalyticsReport(db: Database, days: AnalyticsDays, date?: unknown): Promise<AnalyticsReport> {
  return readSnapshot(db, days, date, async (tx, calendar, coverage) => {
    const projects: ProjectReport[] = [];
    for (const project of ANALYTICS_PROJECTS) projects.push(await currentReport(tx, project, calendar, coverage));
    return { days, range: calendar.range, generatedAt: calendar.generatedAt, projects };
  });
}

/** Installed Stereometry builds still expect only the original four event names. */
export async function readLegacyReport(db: Database, days: AnalyticsDays) {
  return readSnapshot(db, days, undefined, async (tx, calendar, coverage) => {
    const { rows, visitorWindows, dailyVisitors, places, visitorComparison } = await readProject(
      tx,
      'stereometry',
      calendar,
      coverage.visitorsFrom,
    );
    const events = new Map<Series, LegacyEvent>(LEGACY_EVENTS.map((event) => [legacySeries(event), event]));
    const legacyRows = rows.flatMap((row) => {
      const event = events.get(row.event);
      return event !== undefined && inRange(row.day, calendar.range) ? [{ ...row, event }] : [];
    });
    const values: ComparedValue<'visitors' | LegacyEvent>[] = visitorComparison ? [visitorComparison] : [];
    for (const event of LEGACY_EVENTS) values.push(compareSeries(event, legacySeries(event), rows, coverage.eventsFrom, calendar));
    return {
      days,
      rows: legacyRows,
      visitorWindows: visitorWindows.filter((window) => window.days !== 1 || days === 1),
      dailyVisitors,
      places,
      comparison: { current: calendar.current, previous: calendar.previous, values },
    };
  });
}
