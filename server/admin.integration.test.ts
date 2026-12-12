import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { shiftDay } from '../src/analytics/calendar';
import { ANALYTICS_PERIODS, LANGUAGE_CHANGE_EVENT, LESSON_EVENTS, type AnalyticsReport } from '../src/analytics/contract';
import { recordTelemetry, UTC_DAY } from './telemetry';
import { createTestApp, useTestDatabase } from './testing/harness';

const database = useTestDatabase();
const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';

async function signedIn(email: string): Promise<string> {
  const user = await database.db.query<{ id: string }>('insert into users (email, email_verified) values ($1, true) returning id', [email]);
  const token = `session-${email}`;
  await database.db.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [
    createHash('sha256').update(token, 'utf8').digest(),
    user.rows[0].id,
  ]);
  return token;
}

async function visitor(name: string, daysAgo: number, country: string | null, region: string | null): Promise<void> {
  await database.db.query(
    'insert into telemetry_visitors (day, browser_hash, country, region) values (current_date - $1::integer, $2, $3, $4)',
    [daysAgo, createHash('sha256').update(name, 'utf8').digest(), country, region],
  );
}

describe('private analytics report', () => {
  it('keeps UTC day boundaries, distinct participation and action coverage across all four windows', async () => {
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');
    const read = async (query: string) => {
      const response = await app.inject({ url: `/api/admin/telemetry/projects?${query}`, cookies: { session } });
      expect(response.statusCode).toBe(200);
      expect(response.body).not.toContain(BROWSER_ID);
      expect(response.body).not.toContain('browser_hash');
      return response.json<AnalyticsReport>();
    };
    // The same visitor on the first and last day of each window, plus one only on its first day.
    const ages = [0, 1, 2, 6, 7, 29, 30, 89, 90];
    await database.db.query(`insert into telemetry_project_started values ('motion', ${UTC_DAY} - 200)`);
    for (const age of ages) {
      await database.db.query(
        `insert into telemetry_daily (project, day, event, count) values ('motion', ${UTC_DAY} - $1::integer, 'playback-started', $2)`,
        [age, age + 3],
      );
      for (const name of [BROWSER_ID, `once-${age}`]) {
        await database.db.query(
          `insert into telemetry_visitors (project, day, browser_hash, country)
           values ('motion', ${UTC_DAY} - $1::integer, sha256($2::text::bytea), $3)`,
          [age, name, age ? 'GB' : 'RU'],
        );
        await database.db.query(
          `insert into telemetry_action_browsers (project, day, browser_hash, event)
           values ('motion', ${UTC_DAY} - $1::integer, sha256($2::text::bytea), 'playback-started')`,
          [age, `action-${name}`],
        );
      }
    }
    for (const days of ANALYTICS_PERIODS) {
      const {
        generatedAt,
        range,
        projects: [, motion],
      } = await read(`days=${days}`);
      const today = generatedAt.slice(0, 10);
      expect(range).toEqual({ from: shiftDay(today, 1 - days), to: today });
      expect(motion.visitorWindows).toEqual(
        ANALYTICS_PERIODS.filter((size) => days !== 1 || size === 1).map((size) => ({
          days: size,
          visitors: 1 + ages.filter((age) => age < size).length,
        })),
      );
      expect(motion.returningVisitors).toBe(days === 1 ? null : 1);
      const selected = ages.filter((age) => age < days);
      expect(motion.rows).toEqual(
        selected
          .map((age) => ({
            day: shiftDay(today, -age),
            event: 'playback-started',
            count: String(age + 3),
            browsers: 2,
          }))
          .reverse(),
      );
      expect(motion.actions.find(({ event }) => event === 'playback-started')).toMatchObject({
        count: selected.reduce((total, age) => total + age + 3, 0),
        browsers: 1 + selected.length,
      });
      expect(motion.comparison.current).toEqual({ from: shiftDay(today, -days), to: shiftDay(today, -1) });
      expect(motion.comparison.previous).toEqual({ from: shiftDay(today, -days * 2), to: shiftDay(today, -days - 1) });
      if (days === 1) {
        expect(motion.comparison.values).toContainEqual({ metric: 'playback-started', current: 4, previous: 5 });
        expect(motion.places).toEqual([{ country: 'RU', region: null, visitors: 2 }]);
      }
    }
    const {
      range: { to: today },
    } = await read('days=1');
    for (const age of ages.filter((n) => n > 0 && n < 90)) {
      const date = shiftDay(today, -age);
      const {
        range,
        projects: [, day],
      } = await read(`days=1&date=${date}`);
      expect(range).toEqual({ from: date, to: date });
      expect(day.dailyVisitors).toEqual([{ day: date, visitors: 2 }]);
      expect(day.visitorWindows).toEqual([{ days: 1, visitors: 2 }]);
      expect(day.places).toEqual([{ country: 'GB', region: null, visitors: 2 }]);
      expect(day.comparison.current).toEqual(range);
      expect(day.comparison.values.some(({ metric }) => metric === 'visitors')).toBe(age < 89);
      expect(day.rows).toEqual([{ day: date, event: 'playback-started', count: String(age + 3), browsers: 2 }]);
    }
    for (const query of [
      'days=1&date=',
      'days=1&date=invalid',
      `days=1&date=${shiftDay(today, -90)}`,
      `days=1&date=${shiftDay(today, 1)}`,
      `days=7&date=${today}`,
      'days=01',
      'days=1&days=7',
    ]) {
      const response = await app.inject({ url: `/api/admin/telemetry/projects?${query}`, cookies: { session } });
      expect(response.statusCode, query).toBe(400);
      expect(response.json().error.code).toBe('invalid-telemetry');
    }
  });

  it('keeps the new lesson actions unavailable until their rollout and separates repeated actions from participating browsers', async () => {
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');
    const read = async () => (await app.inject({ url: '/api/admin/telemetry/projects', cookies: { session } })).json<AnalyticsReport>();
    const visitor = { browserId: BROWSER_ID, location: null };
    await recordTelemetry(database.db, 'application-opened', visitor, 'stereometry');
    const before = await read();
    expect(before.days).toBe(30);
    for (const event of LESSON_EVENTS) {
      expect(before.projects[0].actions.find((item) => item.event === event)).toMatchObject({
        count: 0,
        countsFrom: null,
        browsersFrom: null,
        browsers: null,
      });
      expect(before.projects[1].actions.find((item) => item.event === event)).toBeUndefined();
    }
    await recordTelemetry(database.db, 'lesson-saved', visitor, 'stereometry');
    await recordTelemetry(database.db, 'lesson-saved', visitor, 'stereometry');
    await recordTelemetry(database.db, 'lesson-saved', null, 'stereometry');
    const {
      range,
      projects: [project],
    } = await read();
    expect(project.rows).toContainEqual({ event: 'lesson-saved', day: range.to, count: '3', browsers: 1 });
    const earlier = await app.inject({ url: `/api/admin/telemetry/projects?days=1&date=${shiftDay(range.to, -1)}`, cookies: { session } });
    const previousDay = earlier.json<AnalyticsReport>().projects[0];
    expect(previousDay.languages).toBeUndefined();
    expect(previousDay.rows).toEqual([]);
    for (const event of LESSON_EVENTS) {
      expect(previousDay.actions.find((item) => item.event === event)).toMatchObject({
        count: 0,
        countsFrom: range.to,
        browsers: null,
      });
      expect(project.actions.find((item) => item.event === event)).toEqual({
        event,
        count: event === 'lesson-saved' ? 3 : 0,
        countsFrom: range.to,
        browsersFrom: range.to,
        browsers: event === 'lesson-saved' ? 1 : 0,
      });
      expect(project.comparison.values.find(({ metric }) => metric === event)?.previous).toBeNull();
    }
  });

  it('returns only daily aggregate rows to the configured signed-in account', async () => {
    await recordTelemetry(database.db, 'application-opened');
    await recordTelemetry(database.db, 'application-opened');
    await recordTelemetry(database.db, 'scene-edited', { browserId: BROWSER_ID, location: { country: 'RU', region: 'Moscow' } });
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const response = await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=30', cookies: { session } });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json()).toEqual({
      days: 30,
      rows: expect.arrayContaining([
        expect.objectContaining({ event: 'application-opened', count: '2' }),
        expect.objectContaining({ event: 'scene-edited', count: '1' }),
      ]),
      visitorWindows: [
        { days: 7, visitors: 1 },
        { days: 30, visitors: 1 },
        { days: 90, visitors: 1 },
      ],
      dailyVisitors: [{ day: expect.any(String), visitors: 1 }],
      places: [{ country: 'RU', region: 'Moscow', visitors: 1 }],
      comparison: {
        current: { from: expect.any(String), to: expect.any(String) },
        previous: { from: expect.any(String), to: expect.any(String) },
        // Everything above happened today, which no comparison includes, and the record began today.
        values: [
          { metric: 'visitors', current: 0, previous: null },
          { metric: 'application-opened', current: 0, previous: null },
          { metric: 'scene-edited', current: 0, previous: null },
          { metric: 'solution-prepared', current: 0, previous: null },
          { metric: 'share-created', current: 0, previous: null },
        ],
      },
    });
    expect(response.body).not.toContain('admin@example.test');
    expect(response.body).not.toContain('session-');
    expect(response.body).not.toContain(BROWSER_ID);
  });

  it('counts distinct visitors per day, per rolling window, and once per place', async () => {
    await visitor('a', 0, 'RU', 'Moscow');
    await visitor('a', 10, 'NL', 'North Holland');
    await visitor('b', 20, 'RU', 'Tatarstan Republic');
    await visitor('c', 40, null, null);
    await visitor('d', 0, null, null);
    await visitor('d', 3, 'US', 'California');
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const month = (await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=30', cookies: { session } })).json();
    const quarter = (await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=90', cookies: { session } })).json();

    expect(month.visitorWindows).toEqual([
      { days: 7, visitors: 2 },
      { days: 30, visitors: 3 },
      { days: 90, visitors: 4 },
    ]);
    expect(quarter.visitorWindows).toEqual(month.visitorWindows);
    expect(month.dailyVisitors.map((row: { visitors: number }) => row.visitors)).toEqual([1, 1, 1, 2]);
    expect(month.places).toEqual([
      { country: 'RU', region: 'Moscow', visitors: 1 },
      { country: 'RU', region: 'Tatarstan Republic', visitors: 1 },
      { country: 'US', region: 'California', visitors: 1 },
    ]);
    expect(quarter.places).toContainEqual({ country: null, region: null, visitors: 1 });
    expect(quarter.places.reduce((sum: number, place: { visitors: number }) => sum + place.visitors, 0)).toBe(4);
  });

  it('compares whole days before today with the same number of days before them', async () => {
    for (const [name, daysAgo] of [
      ['a', 0],
      ['a', 1],
      ['a', 2],
      ['e', 3],
      ['b', 7],
      ['b', 8],
      ['c', 14],
      ['d', 15],
    ] as const) {
      await visitor(name, daysAgo, null, null);
    }
    for (const [daysAgo, event, count] of [
      [0, 'application-opened', 100],
      [1, 'application-opened', 5],
      [7, 'application-opened', 3],
      [8, 'application-opened', 4],
      [14, 'legacy-scene-edited', 2],
      [15, 'application-opened', 50],
    ] as const) {
      await database.db.query('insert into telemetry_daily (day, event, count) values (current_date - $1::integer, $2, $3)', [
        daysAgo,
        event,
        count,
      ]);
    }
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');
    const comparison = async (days: number) =>
      (await app.inject({ method: 'GET', url: `/api/admin/telemetry?days=${days}`, cookies: { session } })).json().comparison;
    const recordingBegan = (daysAgo: number) =>
      database.db.query(
        `update schema_migrations set applied_at = now() - make_interval(days => $1::integer)
        where version in ('0008_telemetry.sql', '0010_telemetry_visitors.sql')`,
        [daysAgo],
      );

    try {
      await recordingBegan(15);
      const week = await comparison(7);
      const day = (daysAgo: number) =>
        database.db
          .query<{ day: string }>('select (current_date - $1::integer)::text as day', [daysAgo])
          .then((result) => result.rows[0].day);
      expect(week.current).toEqual({ from: await day(7), to: await day(1) });
      expect(week.previous).toEqual({ from: await day(14), to: await day(8) });
      expect(week.values).toEqual([
        { metric: 'visitors', current: 3, previous: 2 },
        { metric: 'application-opened', current: 8, previous: 4 },
        { metric: 'scene-edited', current: 0, previous: 2 },
        { metric: 'solution-prepared', current: 0, previous: 0 },
        { metric: 'share-created', current: 0, previous: 0 },
      ]);

      // Recording that began on the previous period's first day saw only part of it.
      await recordingBegan(14);
      expect((await comparison(7)).values.map((value: { previous: number | null }) => value.previous)).toEqual([
        null,
        null,
        null,
        null,
        null,
      ]);

      // Ninety days before the last ninety are past the hashes' retention.
      await recordingBegan(400);
      expect((await comparison(90)).values.map((value: { metric: string }) => value.metric)).not.toContain('visitors');
      expect((await comparison(30)).values[0]).toEqual({ metric: 'visitors', current: 5, previous: 0 });
    } finally {
      await recordingBegan(0);
    }
  });

  it('does not reveal the report to another account or an unconfigured server', async () => {
    const otherSession = await signedIn('other@example.test');
    const configured = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const disabled = await createTestApp(database.db);

    expect((await configured.inject({ method: 'GET', url: '/api/admin/telemetry', cookies: { session: otherSession } })).statusCode).toBe(
      404,
    );
    expect((await disabled.inject({ method: 'GET', url: '/api/admin/telemetry', cookies: { session: otherSession } })).statusCode).toBe(
      404,
    );
  });

  it('rejects unsupported reporting periods', async () => {
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const response = await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=31', cookies: { session } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'invalid-telemetry' } });
  });

  it('reports genuine action totals and period-wide browser counts for each project', async () => {
    const browser = { browserId: BROWSER_ID, location: { country: 'RU', region: 'Moscow' } };
    await recordTelemetry(database.db, 'solution-prepared', browser);
    await recordTelemetry(database.db, 'guide-started', browser, 'stereometry');
    await recordTelemetry(database.db, 'guide-started', browser, 'stereometry');
    await recordTelemetry(database.db, 'guide-completed', browser, 'stereometry');
    await recordTelemetry(database.db, 'guide-workspace-opened', browser, 'stereometry');
    await database.db.query("update telemetry_project_started set day = current_date - 70 where project = 'stereometry'");
    await recordTelemetry(database.db, 'solution-prepared', browser, 'motion');
    await recordTelemetry(database.db, 'solution-prepared', null, 'motion');
    await recordTelemetry(database.db, 'solution-prepared', { ...browser, browserId: crypto.randomUUID() }, 'motion');
    // Put the same browser and event seven days earlier, outside the 7-day selection.
    await database.db.query(`
      insert into telemetry_daily (project, day, event, count) values ('motion', current_date - 7, 'solution-prepared', 1)
    `);
    await database.db.query(`
      insert into telemetry_action_browsers (project, day, event, browser_hash)
      select project, day - 7, event, browser_hash from telemetry_action_browsers
       where project = 'motion' and event = 'solution-prepared' and day = current_date
       order by browser_hash limit 1
    `);
    await database.db.query("update telemetry_project_started set day = current_date - 7 where project = 'motion'");

    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');
    const read = (days: 7 | 30) => app.inject({ url: `/api/admin/telemetry/projects?days=${days}`, cookies: { session } });
    const month = await read(30);
    expect(month.statusCode).toBe(200);
    expect(month.headers['cache-control']).toBe('private, no-store');
    expect(month.body).not.toContain(BROWSER_ID);
    expect(month.body).not.toContain('browser_hash');
    const {
      projects: [stereometry, motion],
      range,
    } = month.json<AnalyticsReport>();
    expect(stereometry.project).toBe('stereometry');
    expect(stereometry.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: 'solution-prepared', count: 0, browsers: 0 }),
        expect.objectContaining({ event: 'guide-started', count: 2, browsers: 1 }),
        expect.objectContaining({ event: 'guide-completed', count: 1, browsers: 1 }),
        { event: 'guide-workspace-opened', count: 1, browsers: 1, countsFrom: range.to, browsersFrom: range.to },
      ]),
    );
    expect(stereometry.comparison.values.find(({ metric }) => metric === 'guide-workspace-opened')?.previous).toBeNull();
    expect(stereometry.historical).toEqual({ edits: 0, solutions: 1, shares: 0 });
    expect(motion.project).toBe('motion');
    expect(motion.actions.find(({ event }) => event === 'solution-prepared')).toMatchObject({ count: 4, browsers: 2 });
    expect(motion.actions.map(({ event }) => event)).not.toContain('guide-completed');
    expect(motion.visitorWindows.find(({ days }) => days === 30)?.visitors).toBe(2);
    const week = (await read(7)).json<AnalyticsReport>().projects[1];
    expect(week.actions.find(({ event }) => event === 'solution-prepared')).toMatchObject({ count: 3, browsers: 2 });
    expect(week.comparison.values.every(({ previous }) => previous === null)).toBe(true);
  });

  it('distinguishes an unlaunched project from observed zero activity and keeps the report private', async () => {
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const url = '/api/admin/telemetry/projects';
    const admin = await signedIn('admin@example.test');
    const guest = await signedIn('other@example.test');
    expect((await app.inject({ url })).statusCode).toBe(401);
    expect((await app.inject({ url, cookies: { session: guest } })).statusCode).toBe(404);
    const response = await app.inject({ url, cookies: { session: admin } });
    const [, motion] = response.json<AnalyticsReport>().projects;
    expect(motion.visitorsFrom).toBeNull();
    expect(motion.actions.every(({ count, browsers, countsFrom }) => count === 0 && browsers === null && countsFrom === null)).toBe(true);
  });

  it('counts distinct browsers by latest opening language and counts manual switches independently', async () => {
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const send = async (payload: object, path = '/api/telemetry/stereometry') => {
      const response = await app.inject({
        method: 'POST',
        url: path,
        headers: { origin: 'http://localhost:5173', 'user-agent': 'Mozilla/5.0' },
        payload,
      });
      expect(response.statusCode).toBe(204);
    };
    const returning = crypto.randomUUID();
    const unknown = crypto.randomUUID();
    const older = crypto.randomUUID();
    const hash = (event: string, id: string) => createHash('sha256').update(`stereometry:action:${event}:${id}`).digest();
    for (const locale of ['en', 'ru', 'ru', undefined]) {
      await send({ event: 'application-opened', browserId: BROWSER_ID, locale });
    }
    await send({ event: 'application-opened', browserId: returning }, '/api/telemetry');
    await send({ event: 'application-opened', browserId: unknown });
    await send({ event: 'application-opened', locale: 'en' });
    await send({ event: 'application-opened', browserId: BROWSER_ID }, '/api/telemetry/motion');
    await send({ event: LANGUAGE_CHANGE_EVENT, browserId: BROWSER_ID });
    await send({ event: LANGUAGE_CHANGE_EVENT, browserId: BROWSER_ID });
    await send({ event: LANGUAGE_CHANGE_EVENT });

    await database.db.exec(`
      insert into telemetry_daily (project, day, event, count)
      values ('stereometry', ${UTC_DAY} - 1, 'application-opened', 2),
             ('stereometry', ${UTC_DAY} - 7, 'application-opened', 1);
    `);
    await database.db.query(
      `insert into telemetry_action_browsers (project, day, event, browser_hash, locale)
       values ('stereometry', ${UTC_DAY} - 1, 'application-opened', $1, 'en'),
              ('stereometry', ${UTC_DAY} - 1, 'application-opened', $2, 'en'),
              ('stereometry', ${UTC_DAY} - 7, 'application-opened', $3, 'en')`,
      [BROWSER_ID, returning, older].map((id) => hash('application-opened', id)),
    );
    await database.db.query(
      `insert into telemetry_language_change_browsers (day, browser_hash)
       values (${UTC_DAY} - 1, $1), (${UTC_DAY} - 7, $2)`,
      [BROWSER_ID, older].map((id) => hash(LANGUAGE_CHANGE_EVENT, id)),
    );
    const session = await signedIn('admin@example.test');
    const read = async (days: 7 | 30) => {
      const response = await app.inject({ url: `/api/admin/telemetry/projects?days=${days}`, cookies: { session } });
      expect(response.statusCode).toBe(200);
      return response.json<AnalyticsReport>().projects;
    };

    const [week, motion] = await read(7);
    expect(week.languages).toEqual({
      openings: [
        { locale: 'en', browsers: 1 },
        { locale: 'ru', browsers: 1 },
        { locale: null, browsers: 1 },
      ],
      changedBrowsers: 1,
    });
    expect(week.actions.find(({ event }) => event === 'application-opened')).toMatchObject({ count: 9, browsers: 3 });
    expect(motion.languages).toBeUndefined();
    const [month] = await read(30);
    expect(month.languages).toEqual({
      openings: [
        { locale: 'en', browsers: 2 },
        { locale: 'ru', browsers: 1 },
        { locale: null, browsers: 1 },
      ],
      changedBrowsers: 2,
    });
  });
});
