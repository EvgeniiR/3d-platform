import {
  ANALYTICS_PERIODS,
  ANALYTICS_PROJECTS,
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
import { LEGACY_EVENTS, UTC_DAY, VISITOR_RETENTION_DAYS, legacySeries, type LegacyEvent } from './telemetry';

const EVENTS_MIGRATION = '0008_telemetry.sql';
const VISITORS_MIGRATION = '0010_telemetry_visitors.sql';
const ACTION_BROWSERS_MIGRATION = '0012_project_analytics.sql';

type Series = UsageEvent | ReturnType<typeof legacySeries>;
type SeriesRow = Omit<DailyEvent, 'event'> & { readonly event: Series };

interface Calendar {
  readonly range: DayRange;
  readonly current: DayRange;
  readonly previous: DayRange;
}

interface Coverage {
  readonly eventsFrom: string | null;
  readonly visitorsFrom: string | null;
  readonly browsersFrom: string | null;
  readonly currentClientFrom: ReadonlyMap<AnalyticsProject, string>;
}

/** Use one snapshot for the calendar, counts and all distinct-browser slices. */
async function readSnapshot<T>(
  db: Database,
  days: AnalyticsDays,
  read: (tx: Queryable, calendar: Calendar, coverage: Coverage) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set transaction isolation level repeatable read, read only');
    const {
      rows: [bounds],
    } = await tx.query<{
      today: string;
      range_from: string;
      yesterday: string;
      current_from: string;
      previous_from: string;
      previous_to: string;
    }>(
      `select (${UTC_DAY})::text as today,
              (${UTC_DAY} - ($1::integer - 1))::text as range_from,
              (${UTC_DAY} - 1)::text as yesterday,
              (${UTC_DAY} - $1::integer)::text as current_from,
              (${UTC_DAY} - 2 * $1::integer)::text as previous_from,
              (${UTC_DAY} - $1::integer - 1)::text as previous_to`,
      [days],
    );
    const { rows: migrations } = await tx.query<{ version: string; day: string }>(
      `select version, ((applied_at at time zone 'UTC')::date)::text as day
         from schema_migrations where version = any($1::text[])`,
      [[EVENTS_MIGRATION, VISITORS_MIGRATION, ACTION_BROWSERS_MIGRATION]],
    );
    const { rows: projects } = await tx.query<{ project: AnalyticsProject; day: string }>(
      'select project, day::text as day from telemetry_project_started',
    );
    const migrationDay = (version: string) => migrations.find((row) => row.version === version)?.day ?? null;
    return read(
      tx,
      {
        range: { from: bounds.range_from, to: bounds.today },
        current: { from: bounds.current_from, to: bounds.yesterday },
        previous: { from: bounds.previous_from, to: bounds.previous_to },
      },
      {
        eventsFrom: migrationDay(EVENTS_MIGRATION),
        visitorsFrom: migrationDay(VISITORS_MIGRATION),
        browsersFrom: migrationDay(ACTION_BROWSERS_MIGRATION),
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

async function readProject(db: Queryable, project: AnalyticsProject, calendar: Calendar, days: AnalyticsDays, visitorsFrom: string | null) {
  const { rows } = await db.query<SeriesRow>(
    `select day::text as day, event, count::text as count from telemetry_daily
      where project = $1 and day between $2 and $3 order by day, event`,
    [project, calendar.previous.from, calendar.range.to],
  );
  const { rows: visitorWindows } = await db.query<VisitorWindow>(
    `select days, count(distinct browser_hash) as visitors
       from unnest($3::integer[]) as periods(days)
       left join telemetry_visitors v on v.project = $1 and v.day between $2::date - (days - 1) and $2::date
      group by days order by days`,
    [project, calendar.range.to, ANALYTICS_PERIODS],
  );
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
  let visitorComparison: ComparedValue<'visitors'> | null = null;
  if (2 * days < VISITOR_RETENTION_DAYS) {
    const {
      rows: [counts],
    } = await db.query<{ current: number; previous: number }>(
      `select count(distinct browser_hash) filter (where day >= $3) as current,
              count(distinct browser_hash) filter (where day < $3) as previous
         from telemetry_visitors where project = $1 and day between $2 and $4`,
      [project, calendar.previous.from, calendar.current.from, calendar.current.to],
    );
    visitorComparison = compare('visitors', counts, visitorsFrom, calendar);
  }
  return { rows, visitorWindows, dailyVisitors, places, visitorComparison };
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

async function currentReport(
  db: Queryable,
  project: AnalyticsProject,
  days: AnalyticsDays,
  calendar: Calendar,
  coverage: Coverage,
): Promise<ProjectReport> {
  const stereometry = project === 'stereometry';
  const started = coverage.currentClientFrom.get(project) ?? null;
  // This action can start recording after the other events from the same client.
  const guideWorkspaceFrom = stereometry
    ? (
        await db.query<{ day: string | null }>(
          "select min(day)::text as day from telemetry_daily where project = 'stereometry' and event = 'guide-workspace-opened'",
        )
      ).rows[0].day
    : null;
  const visitorsFrom = stereometry ? coverage.visitorsFrom : started;
  const { rows, visitorWindows, dailyVisitors, places, visitorComparison } = await readProject(db, project, calendar, days, visitorsFrom);
  const { rows: browserCounts } = await db.query<{ event: UsageEvent; browsers: number }>(
    `select event, count(distinct browser_hash) as browsers from telemetry_action_browsers
      where project = $1 and day between $2 and $3 group by event`,
    [project, calendar.range.from, calendar.range.to],
  );
  const actions = PROJECT_EVENTS[project].map((event): ActionTotal => {
    const original = stereometry && event === 'application-opened';
    const actionStarted = event === 'guide-workspace-opened' ? guideWorkspaceFrom : started;
    const countsFrom = original ? coverage.eventsFrom : actionStarted;
    const browsersFrom = original ? coverage.browsersFrom : actionStarted;
    return {
      event,
      count: sum(rows, event, calendar.range),
      browsers: browsersFrom === null ? null : (browserCounts.find((row) => row.event === event)?.browsers ?? 0),
      countsFrom,
      browsersFrom,
    };
  });
  const values: ComparedValue<'visitors' | UsageEvent>[] = visitorComparison ? [visitorComparison] : [];
  for (const action of actions) values.push(compareSeries(action.event, action.event, rows, action.countsFrom, calendar));
  const events: ReadonlySet<string> = new Set(PROJECT_EVENTS[project]);
  return {
    project,
    visitorsFrom,
    visitorWindows,
    dailyVisitors,
    places,
    actions,
    languages: stereometry ? await readLanguageAnalytics(db, calendar.range) : undefined,
    rows: rows.filter((row): row is DailyEvent => events.has(row.event) && inRange(row.day, calendar.range)),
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

export async function readAnalyticsReport(db: Database, days: AnalyticsDays): Promise<AnalyticsReport> {
  return readSnapshot(db, days, async (tx, calendar, coverage) => {
    const projects: ProjectReport[] = [];
    for (const project of ANALYTICS_PROJECTS) projects.push(await currentReport(tx, project, days, calendar, coverage));
    return { days, range: calendar.range, projects };
  });
}

/** Installed Stereometry builds still expect only the original four event names. */
export async function readLegacyReport(db: Database, days: AnalyticsDays) {
  return readSnapshot(db, days, async (tx, calendar, coverage) => {
    const { rows, visitorWindows, dailyVisitors, places, visitorComparison } = await readProject(
      tx,
      'stereometry',
      calendar,
      days,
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
      visitorWindows,
      dailyVisitors,
      places,
      comparison: { current: calendar.current, previous: calendar.previous, values },
    };
  });
}
