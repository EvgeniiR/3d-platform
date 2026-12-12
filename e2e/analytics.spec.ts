import { readFile } from 'node:fs/promises';
import type { Page, Route } from '@playwright/test';
import { shiftDay } from '../src/analytics/calendar';
import {
  ANALYTICS_PERIODS,
  ANALYTICS_PROJECTS,
  LESSON_EVENTS,
  PROJECT_EVENTS,
  type AnalyticsDays,
  type AnalyticsReport,
  type DailyEvent,
  type UsageEvent,
} from '../src/analytics/contract';
import { expect, test } from './fixtures';
import { waitForScene } from './helpers';

const TODAY = '2026-11-30';
const API = '**/api/admin/telemetry/projects?*';

function exampleReport(days: AnalyticsDays, to = TODAY): AnalyticsReport {
  const from = shiftDay(to, 1 - days);
  const lastComplete = to === TODAY ? shiftDay(to, -1) : to;
  const inRange = (day: string) => day >= from && day <= to;
  const started = '2026-11-13';
  const lessons = new Set<UsageEvent>(LESSON_EVENTS);
  const events: DailyEvent[] = [
    { day: TODAY, event: 'application-opened', count: '6', browsers: 2 },
    { day: TODAY, event: 'solution-prepared', count: '2', browsers: 1 },
    { day: TODAY, event: 'lesson-saved', count: '3', browsers: 1 },
    { day: '2026-11-29', event: 'application-opened', count: '13', browsers: 3 },
    { day: '2026-11-29', event: 'solution-prepared', count: '2', browsers: 2 },
    { day: '2026-11-29', event: 'guide-completed', count: '3', browsers: 1 },
    { day: '2026-11-29', event: 'guide-workspace-opened', count: '5', browsers: 4 },
    { day: '2026-11-22', event: 'application-opened', count: '8', browsers: 6 },
    { day: '2026-11-22', event: 'solution-prepared', count: '8', browsers: 2 },
  ];
  return {
    days,
    range: { from, to },
    generatedAt: TODAY + 'T13:42:15Z',
    projects: ANALYTICS_PROJECTS.map((project) => {
      const motion = project === 'motion';
      const supported = new Set<UsageEvent>(PROJECT_EVENTS[project]);
      const rows = events
        .filter((item) => inRange(item.day) && supported.has(item.event))
        .map((item) => (motion && item.browsers! > 3 ? { ...item, browsers: 3 } : item));
      const dailyVisitors = [
        { day: TODAY, visitors: motion ? 2 : 4 },
        { day: '2026-11-29', visitors: motion ? 3 : 8 },
        { day: '2026-11-22', visitors: motion ? 3 : 6 },
      ];
      const windowTotal = (period: AnalyticsDays) =>
        Math.min(
          motion ? 3 : 12,
          dailyVisitors.reduce((n, item) => (item.day >= shiftDay(to, 1 - period) && item.day <= to ? n + item.visitors : n), 0),
        );
      return {
        project,
        visitorsFrom: started,
        visitorWindows: ANALYTICS_PERIODS.filter((size) => days !== 1 || size === 1).map((period) => ({
          days: period,
          visitors: windowTotal(period),
        })),
        returningVisitors: days === 1 ? null : 2,
        dailyVisitors: dailyVisitors.filter(({ day }) => inRange(day)),
        rows,
        actions: PROJECT_EVENTS[project].map((event) => {
          const values = rows.filter((item) => item.event === event);
          const since = lessons.has(event) ? TODAY : started;
          return {
            event,
            count: values.reduce((n, item) => n + Number(item.count), 0),
            browsers: since > to ? null : Math.max(0, ...values.map((item) => item.browsers ?? 0)),
            countsFrom: since,
            browsersFrom: since,
          };
        }),
        languages: motion
          ? undefined
          : {
              openings:
                days > 7
                  ? [
                      { locale: 'ru', browsers: 6 },
                      { locale: 'en', browsers: 3 },
                      { locale: null, browsers: 1 },
                    ]
                  : [{ locale: 'ru', browsers: 2 }],
              changedBrowsers: days > 7 ? 3 : 1,
            },
        places: [{ country: 'RU', region: 'Moscow', visitors: windowTotal(days) }],
        comparison: {
          current: { from: shiftDay(lastComplete, 1 - days), to: lastComplete },
          previous: { from: shiftDay(lastComplete, 1 - days * 2), to: shiftDay(lastComplete, -days) },
          values: [{ metric: 'visitors', current: 8, previous: days > 7 ? null : 4 }],
        },
        historical: motion || days === 1 ? null : { edits: 3, solutions: 7, shares: 5 },
      };
    }),
  };
}

function respond(route: Route) {
  const query = new URL(route.request().url()).searchParams;
  const days = Number(query.get('days')) as AnalyticsDays;
  return route.fulfill({ json: exampleReport(days, query.get('date') ?? undefined) });
}

async function csvFrom(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать CSV' }).click()]);
  const csv = await readFile(await download.path(), 'utf8');
  return { name: download.suggestedFilename(), lines: csv.trimEnd().split('\r\n') };
}

test.describe('direct dashboard access', () => {
  test.use({ serviceWorkers: 'block' });

  test('the report loads without the workspace and the operator can return to the board', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(new URL(request.url()).pathname));
    await page.route(API, respond);
    await page.goto('/?lang=ru#analytics');
    await expect(page.getByRole('table', { name: /^Ежедневные итоги/ })).toBeVisible();
    expect(requested.some((path) => path.includes('/AnalyticsPage-'))).toBe(true);
    expect(requested.filter((path) => /\/(App|three|katex|exact|solve|persist|taskbook)-/.test(path))).toEqual([]);
    expect(requested).not.toContain('/api/auth/me');
    await page.getByRole('link', { name: 'К стереометрии' }).click();
    await waitForScene(page);
    expect(requested.some((path) => path.includes('/App-'))).toBe(true);
    await expect(page).not.toHaveTitle('Аналитика платформы');
  });
});

test('the operator switches projects and periods and sees both measures for each action', async ({ page }) => {
  await page.route(API, respond);
  // The report is authoritative even before the workspace has seen the shared session.
  await page.goto('/?lang=ru#analytics');

  await expect(page.getByRole('heading', { name: 'Аналитика платформы' })).toBeVisible();
  const projects = page.getByRole('group', { name: 'Проекты' });
  await expect(projects.getByRole('button', { name: /^Стереометрия/ })).toHaveAttribute('aria-pressed', 'true');
  const actions = page.getByRole('table', { name: 'Действия за выбранный период' });
  await expect(
    actions
      .getByRole('row', { name: /Первый шаг разбора в знакомстве/ })
      .getByRole('cell')
      .first(),
  ).toHaveText('3');
  await expect(actions.getByRole('row', { name: /Переход из знакомства в рабочую область/ }).getByRole('cell')).toHaveText(['5', '4', '—']);
  const languageSection = page.locator('summary').filter({ hasText: /^Язык интерфейса$/ });
  await languageSection.click();
  const languages = page.getByRole('table', { name: 'Язык при открытии' });
  await expect(languages.getByRole('columnheader', { name: 'Уникальные браузеры' })).toBeVisible();
  await expect(languages.getByRole('row', { name: /^Русский/ }).getByRole('cell')).toHaveText(['6', /60\s*%/]);
  await expect(languages.getByRole('row', { name: /^Английский/ }).getByRole('cell')).toHaveText(['3', /30\s*%/]);
  await expect(languages.getByRole('row', { name: /^Язык не записан/ }).getByRole('cell')).toHaveText(['1', /10\s*%/]);
  const changedBrowsers = page.getByText('Браузеры, сменившие язык вручную', { exact: true }).locator('..').locator('dd');
  await expect(changedBrowsers).toHaveText('3');
  await page.getByRole('button', { name: '7 дней', exact: true }).click();
  await expect(changedBrowsers).toHaveText('1');
  await page.getByRole('button', { name: '30 дней', exact: true }).click();
  await expect(changedBrowsers).toHaveText('3');
  await page.getByText('Исторические счётчики', { exact: true }).click();
  await expect(page.getByText('Исторические счётчики', { exact: true }).locator('..')).toContainText('7');

  await projects.getByRole('button', { name: /^Движение и работа/ }).click();
  await expect(projects.getByRole('button', { name: /^Движение и работа/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(actions.getByRole('row', { name: /Запуск анимации/ })).toBeVisible();
  await expect(actions.getByRole('row', { name: /Первый шаг разбора в знакомстве/ })).toHaveCount(0);
  await expect(actions.getByRole('row', { name: /Переход из знакомства в рабочую область/ })).toHaveCount(0);
  await expect(languageSection).toHaveCount(0);
  const solutions = actions.getByRole('row', { name: /Подготовка разборов/ }).getByRole('cell');
  await expect(solutions.first()).toHaveText('12');
  await expect(solutions.nth(1)).toContainText('2');
  await page.getByRole('button', { name: '7 дней', exact: true }).click();
  await expect(solutions.first()).toHaveText('4');
  await expect(solutions.nth(1)).toHaveText('2');
  await page.getByText('География браузеров', { exact: true }).click();
  await expect(page.getByRole('rowheader', { name: 'Москва', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('stereometry-analytics-operator-v1'))).toBe('1');

  await page.setViewportSize({ width: 390, height: 844 });
  await solutions.nth(1).scrollIntoViewIfNeeded();
  await expect(solutions.nth(1)).toBeInViewport();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(fits).toBe(true);
});

test('the daily table, chart, export and date picker use one UTC calendar', async ({ page }) => {
  await page.route(API, respond);
  await page.goto('/?lang=ru#analytics');
  const table = page.getByRole('table', { name: /^Ежедневные итоги/ });
  const rows = table.locator('tbody tr');
  await expect(page.getByRole('heading', { name: 'Ежедневные итоги' })).toBeInViewport();
  await expect(page.getByText(/Браузеры учитываются с 13 нояб/)).toBeVisible();
  await expect(rows).toHaveCount(7);
  await expect(rows.first()).toContainText('Сегодня');
  await expect(rows.first().getByRole('cell')).toHaveText(['4', '6', '0', '2', '0']);
  await expect(rows.nth(2).getByRole('cell')).toHaveText(['0', '0', '0', '0', '0']);
  await page.getByRole('combobox', { name: 'Группа действий' }).selectOption({ label: 'Задачи и уроки' });
  await expect(rows.first().getByRole('cell')).toHaveText(['4', '0', '0', '0', '3', '0', '0']);
  await expect(rows.nth(1).getByRole('cell')).toHaveText(['8', '—', '—', '—', '—', '—', '—']);
  await page.getByRole('combobox', { name: 'Показатель на графике' }).selectOption({ label: 'Сохранение задач вручную' });
  await expect(page.getByText('Дни без данных заштрихованы.')).toBeVisible();
  const chart = page.getByRole('slider');
  await expect(chart).toHaveAttribute('aria-valuetext', /30 нояб.*· 3$/);
  await page.getByRole('button', { name: 'Браузеры', exact: true }).click();
  await expect(rows.first().getByRole('cell')).toHaveText(['4', '0', '0', '0', '1', '0', '0']);
  await expect(chart).toHaveAttribute('aria-valuetext', /30 нояб.*· 1$/);
  await chart.press('ArrowLeft');
  await expect(chart).toHaveAttribute('aria-valuetext', /29 нояб.*· Нет данных за день$/);
  await page.getByRole('button', { name: '90 дней', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все 90 дней' }).click();
  await expect(rows).toHaveCount(90);
  await expect(rows.last().getByRole('cell')).toHaveText(['—', '—', '—', '—', '—', '—', '—']);
  await page.getByRole('button', { name: 'Свернуть до 7 дней' }).click();
  const csv = await csvFrom(page);
  await expect(rows).toHaveCount(7);
  expect(csv.name).toBe('stereometry-2026-09-02-2026-11-30.csv');
  expect(csv.lines).toHaveLength(91);
  expect(csv.lines[0]).toContain('Сохранение задач вручную (Уникальные браузеры)');
  expect(csv.lines[1]).toMatch(/^2026-11-30,4,6,2,0,0,2,1,/);
  expect(csv.lines.at(-1)).toMatch(/^2026-09-02,+$/);
  await rows.nth(1).getByRole('button').click();
  await expect(page.getByRole('button', { name: '1 день', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const date = page.getByLabel('Дата отчёта по UTC', { exact: true }).and(page.locator('input'));
  await expect(date).toHaveValue('2026-11-29');
  await expect(page.getByRole('button', { name: /Дата отчёта по UTC · 29 нояб/ })).toBeVisible();
  await expect(page.getByText('Полные сутки по UTC')).toBeVisible();
  const actions = page.getByRole('table', { name: 'Действия за выбранный период' });
  await expect(actions.getByRole('row', { name: /Подготовка разборов/ }).getByRole('cell')).toHaveText(['2', '2', /25\s*%/]);
  await expect(actions.getByRole('row', { name: /Сохранение задач вручную/ }).getByRole('cell')).toHaveText(['—', '—', '—']);
  await expect(table).toHaveCount(0);
  await expect(chart).toHaveCount(0);
  await page.getByRole('button', { name: 'Сравнить периоды' }).click();
  await expect(page.getByRole('table', { name: 'Сравнение с предыдущим периодом' })).toContainText(/29 нояб.*28 нояб/);
  await page.getByRole('button', { name: 'К действиям' }).click();
  const previous = page.getByRole('button', { name: 'Предыдущий день' });
  const previousBox = await previous.boundingBox();
  await previous.click();
  await expect(date).toHaveValue('2026-11-28');
  await expect(actions.getByRole('row', { name: /Подготовка разборов/ }).getByRole('cell')).toHaveText(['0', '0', '—']);
  await page.getByRole('button', { name: /Дата отчёта по UTC · 28 нояб/ }).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(date).toHaveValue('2026-11-29');
  await page.getByRole('button', { name: 'Сегодня', exact: true }).click();
  await expect(date).toHaveValue(TODAY);
  await expect(page.getByRole('button', { name: 'Следующий день' })).toBeDisabled();
  await expect(actions.getByRole('row', { name: /Сохранение задач вручную/ }).getByRole('cell')).toHaveText(['3', '1', /25\s*%/]);
  expect(await previous.boundingBox()).toEqual(previousBox);
  const day = await csvFrom(page);
  expect(day.name).toBe('stereometry-2026-11-30.csv');
  expect(day.lines).toEqual([csv.lines[0], csv.lines[1]]);
});

test('the native date field remains usable if the browser refuses to launch its calendar', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLInputElement.prototype.showPicker = () => {
      throw new DOMException('Unavailable', 'NotAllowedError');
    };
  });
  await page.route(API, respond);
  await page.goto('/?lang=ru#analytics');
  await page.getByRole('button', { name: '1 день' }).click();
  await page.getByRole('button', { name: /Дата отчёта по UTC · 30 нояб/ }).click();
  const date = page.getByLabel('Дата отчёта по UTC', { exact: true }).and(page.locator('input'));
  await expect(date).toHaveCSS('opacity', '1');
  await date.fill('2026-09-02');
  await expect(page.getByRole('button', { name: 'Предыдущий день' })).toBeDisabled();
  await expect(page.getByText('Нет данных за период', { exact: true })).toBeVisible();
});

test('the English one-day report fits on a phone and exposes the complete comparison', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route(API, respond);
  await page.goto('/?lang=en#analytics');
  await expect(page.getByRole('heading', { name: 'Daily totals' })).toBeInViewport();
  const forward = page.getByRole('button', { name: 'Next columns' });
  const back = page.getByRole('button', { name: 'Previous columns' });
  await expect(back).toBeDisabled();
  await forward.click();
  await expect(back).toBeEnabled();
  await back.click();
  await expect(back).toBeDisabled();
  const day = page.getByRole('button', { name: '1 day', exact: true });
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  const controls = page.getByRole('group', { name: 'Period' }).getByRole('button');
  await expect(controls).toHaveText(['1 day', '7 days', '30 days', '90 days']);
  for (const control of await controls.all()) {
    const size = (await control.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(40);
  }
  await expect(page.getByRole('row', { name: /Problems saved manually/ })).toBeVisible();
  await page.getByRole('button', { name: 'Compare periods' }).click();
  await expect(page.getByRole('table', { name: /Comparison/ })).toContainText(/Nov 29.*Nov 28/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test.describe('touch chart navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('each tap selects the rendered day even at the ends of a dense chart', async ({ page }) => {
    await page.route(API, respond);
    await page.goto('/?lang=en#analytics');
    const chart = page.getByRole('slider');
    for (const days of [7, 30, 90]) {
      await page.getByRole('button', { name: `${days} days`, exact: true }).click();
      await expect(chart).toHaveAttribute('max', String(days - 1));
      await chart.scrollIntoViewIfNeeded();
      const columns = page.locator('.analytics-chart__columns > div');
      const centres = await columns.evaluateAll((items) =>
        items.map((item) => {
          const box = item.getBoundingClientRect();
          return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        }),
      );
      expect(centres).toHaveLength(days);
      for (const [index, { x, y }] of centres.entries()) {
        await page.touchscreen.tap(x, y);
        await expect(columns.nth(index)).toHaveAttribute('data-selected', 'true');
      }
    }
  });
});

test('a failed refresh keeps only a matching snapshot and a retry loads the chosen period', async ({ page }) => {
  let fail = false;
  await page.route(API, (route) => (fail ? route.fulfill({ status: 503 }) : respond(route)));
  await page.goto('/?lang=ru#analytics');
  const table = page.getByRole('table', { name: /^Ежедневные итоги/ });
  await expect(table).toBeVisible();
  fail = true;
  await page.getByRole('button', { name: 'Обновить' }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось получить статистику.');
  await expect(table).toBeVisible();
  await page.getByRole('button', { name: '1 день', exact: true }).click();
  await expect(table).toHaveCount(0);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Стереометрия/ })).not.toContainText('12');
  fail = false;
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Действия за выбранный период' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Стереометрия/ })).toContainText('4');
});

for (const status of [401, 403, 404]) {
  test(`a refusal (${status}) from the shared report sends the visitor back to the workspace`, async ({ page }) => {
    await page.route(API, (route) => route.fulfill({ status }));
    await page.goto('/?lang=ru#analytics');
    await expect(page).not.toHaveURL(/#analytics$/);
    await expect(page.getByRole('table', { name: 'Действия за выбранный период' })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('stereometry-analytics-operator-v1'))).toBeNull();
  });
}
