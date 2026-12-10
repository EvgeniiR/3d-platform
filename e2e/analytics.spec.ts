import {
  ANALYTICS_PERIODS,
  ANALYTICS_PROJECTS,
  PROJECT_EVENTS,
  type AnalyticsDays,
  type AnalyticsReport,
  type UsageEvent,
} from '../src/analytics/contract';
import { expect, test } from './fixtures';

function exampleReport(days: AnalyticsDays): AnalyticsReport {
  const today = '2026-11-30';
  const measurements: Partial<Record<UsageEvent, { count: number; browsers: number }>> = {
    'application-opened': { count: 27, browsers: 10 },
    'solution-prepared': { count: days === 7 ? 4 : 12, browsers: 2 },
    'guide-completed': { count: 3, browsers: 1 },
    'guide-workspace-opened': { count: 5, browsers: 4 },
  };
  return {
    days,
    range: { from: days === 7 ? '2026-11-24' : '2026-11-01', to: today },
    projects: ANALYTICS_PROJECTS.map((project) => ({
      project,
      visitorsFrom: '2026-11-13',
      visitorWindows: ANALYTICS_PERIODS.map((period) => ({ days: period, visitors: project === 'motion' ? 3 : 12 })),
      dailyVisitors: [{ day: today, visitors: project === 'motion' ? 2 : 4 }],
      rows: [{ day: today, event: 'solution-prepared', count: '2' }],
      actions: PROJECT_EVENTS[project].map((event) => ({
        event,
        ...(measurements[event] ?? { count: 0, browsers: 0 }),
        countsFrom: '2026-11-13',
        browsersFrom: '2026-11-13',
      })),
      languages:
        project === 'stereometry'
          ? {
              openings: [
                { locale: 'ru', browsers: 6 },
                { locale: 'en', browsers: 3 },
                { locale: null, browsers: 1 },
              ],
              changedBrowsers: days === 7 ? 1 : 3,
            }
          : undefined,
      places: [{ country: 'RU', region: 'Moscow', visitors: project === 'motion' ? 3 : 9 }],
      comparison: {
        current: { from: '2026-10-31', to: '2026-11-29' },
        previous: { from: '2026-10-01', to: '2026-10-30' },
        values: [{ metric: 'visitors', current: 2, previous: null }],
      },
      historical: project === 'stereometry' ? { edits: 3, solutions: 7, shares: 5 } : null,
    })),
  };
}

test('the operator switches projects and periods and sees both measures for each action', async ({ page }) => {
  await page.route('**/api/admin/telemetry/projects?*', (route) => {
    const days = Number(new URL(route.request().url()).searchParams.get('days')) as AnalyticsDays;
    return route.fulfill({ json: exampleReport(days) });
  });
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
  await expect(actions.getByRole('row', { name: /Переход из знакомства в рабочую область/ }).getByRole('cell')).toHaveText(['5', '4']);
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
  await expect(solutions.last()).toContainText('2');
  await page.getByRole('button', { name: '7 дней', exact: true }).click();
  await expect(solutions.first()).toHaveText('4');
  await expect(solutions.last()).toHaveText('2');
  await page.getByText('География браузеров', { exact: true }).click();
  await expect(page.getByRole('rowheader', { name: 'Москва', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('stereometry-analytics-operator-v1'))).toBe('1');

  await page.setViewportSize({ width: 390, height: 844 });
  await solutions.last().scrollIntoViewIfNeeded();
  await expect(solutions.last()).toBeInViewport();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(fits).toBe(true);
});

test('a refusal from the shared report sends the visitor back to the workspace', async ({ page }) => {
  await page.route('**/api/admin/telemetry/projects?*', (route) => route.fulfill({ status: 404 }));
  await page.goto('/?lang=ru#analytics');
  await expect(page).not.toHaveURL(/#analytics$/);
  await expect(page.getByRole('table', { name: 'Действия за выбранный период' })).toHaveCount(0);
});
