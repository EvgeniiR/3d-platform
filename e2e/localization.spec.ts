import {
  chooseMethod,
  openMethodChoice,
  closeMore,
  languageSelect,
  nextFrames,
  openFigureRoute,
  openMore,
  openStatementEditor,
  openStep,
  openTaskField,
  openWorkPanel,
  readDraft,
  stepRows,
  useCoarsePointer,
  waitForSavedDraft,
} from './helpers';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import english from '../src/i18n/en.json' with { type: 'json' };

test.use({ locale: 'en-GB' });
const catalog: Record<string, string> = english;
const t = (source: string) => catalog[source];
async function draftDocument(page: Page) {
  const rows = JSON.parse(await readDraft(page));
  return rows.find((row: { key: string }) => row.key === 'current').value.payload;
}
async function openEnglish(page: Page) {
  await page.goto('/');
  await expect(page.locator('.viewport canvas')).toBeVisible();
  const welcome = page.getByRole('dialog', { name: t('Знакомство с площадкой'), exact: true });
  if (await welcome.isVisible()) await welcome.getByRole('button', { name: t('Сразу к работе'), exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await openWorkPanel(page, 'problem');
}
async function settled(page: Page) {
  await expect(page.getByLabel(/^(Language|Язык)$/)).toBeEnabled();
  await expect
    .poll(async () => {
      const draft = await readDraft(page);
      return draft.includes(`"revision":${await page.locator('.save-status').getAttribute('data-revision')}`);
    })
    .toBe(true);
}

test('opens directly in English, including help and built-in problems, and resumes after reload', async ({ page }) => {
  const api: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url());
  });
  await openEnglish(page);
  await expect(page).toHaveTitle('Solid Geometry Drawing Tool – 3D Shapes and Cross Sections');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /mathematics teachers/);
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /[А-Яа-яЁё]|\bEGE\b|Unified State Exam/i);
  await expect(page.getByLabel(/^(Language|Язык)$/)).toHaveValue('en');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.statement-editor__surface')).not.toContainText(/[А-Яа-яЁё]/);
  await page.getByRole('button', { name: t('Справка'), exact: true }).click();
  const help = page.getByRole('dialog', { name: t('Как работать с площадкой') });
  await expect(help).toBeVisible();
  await expect(help).not.toContainText(/[А-Яа-яЁё]/);
  await help.getByRole('tab', { name: t('Построить и изменить'), exact: true }).click();
  const image = help.locator('img').first();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await help.getByRole('button', { name: t('Закрыть'), exact: true }).click();
  await page.getByRole('button', { name: t('Библиотека'), exact: true }).click();
  const library = page.locator('.tasks-workspace');
  await library.getByLabel(t('Поиск по задачнику')).fill('cube');
  await expect(library.locator('.library-item').first()).toBeVisible();
  await library.locator('.library-item').first().click();
  await expect(library.locator('.school-task-preview')).not.toContainText(/[А-Яа-яЁё]/);
  await library.getByRole('button', { name: t('Открыть копию'), exact: true }).click();
  await openWorkPanel(page, 'problem');
  await settled(page);
  expect((await draftDocument(page)).statement.mode).toBe('generated');
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await openWorkPanel(page, 'problem');
  await expect(page.locator('.statement-editor__surface')).not.toContainText(/[А-Яа-яЁё]/);
  await page.getByRole('button', { name: t('Разбор решения'), exact: true }).click();
  await expect(page.locator('.solution__question')).toBeVisible();
  await page.getByRole('button', { name: t('Показать все шаги'), exact: true }).click();
  await expect(page.locator('.steps')).not.toContainText(/[А-Яа-яЁё]/);
  expect(api).toEqual([]);
});

async function openEnglishTask(page: Page, ru: string): Promise<void> {
  await page.getByRole('button', { name: t('Библиотека'), exact: true }).click();
  const library = page.locator('.tasks-workspace');
  await library.getByRole('tab', { name: t('Задачник'), exact: true }).click();
  await library.getByRole('button', { name: t('Готовые задачи'), exact: true }).click();
  const title = t(ru);
  await library.getByLabel(t('Поиск по задачнику')).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: t('Открыть копию'), exact: true }).click();
  await openWorkPanel(page, 'problem');
}

test('the English coordinate method proves the intersection of a prism face diagonals', async ({ page }) => {
  await openEnglish(page);
  await openEnglishTask(page, 'Призма: диагонали боковой грани');
  // The geometric argument does not answer this kind, so choose coordinates from the visible authoring list.
  await chooseMethod(page, 'coordinate');
  await page.getByRole('button', { name: t('Разбор решения'), exact: true }).click();
  await expect(page.locator('.solution__question')).toBeVisible();
  await page.getByRole('button', { name: t('Показать все шаги'), exact: true }).click();
  await expect(page.locator('.steps')).not.toContainText(/[А-Яа-яЁё]/);
  await page.getByRole('button', { name: t('Показать ответ'), exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText('intersect');
});

test('the English geometric method proves the angle between a cube edge and a plane', async ({ page }) => {
  await openEnglish(page);
  await openEnglishTask(page, 'Куб: угол между AA₁ и плоскостью BDC₁');
  await page.getByRole('button', { name: t('Разбор решения'), exact: true }).click();
  await expect(page.locator('.solution__question')).toBeVisible();
  await page.getByRole('button', { name: t('Показать все шаги'), exact: true }).click();
  await expect(page.locator('.steps')).not.toContainText(/[А-Яа-яЁё]/);
  await page.getByRole('button', { name: t('Показать ответ'), exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText('arctan');
});

test('the English problem bank recognizes cuboid and rectangular prism as synonyms for rectangular box', async ({ page }) => {
  await openEnglish(page);
  await page.getByRole('button', { name: t('Библиотека'), exact: true }).click();
  const library = page.locator('.tasks-workspace');
  await library.getByRole('tab', { name: t('Задачник'), exact: true }).click();
  await library.getByRole('button', { name: t('Готовые задачи'), exact: true }).click();
  const search = library.getByLabel(t('Поиск по задачнику'));
  const results = library.locator('.library-item');
  await search.fill('cuboid');
  await expect(results.first()).toBeVisible();
  const titles = await results.allTextContents();
  await search.fill('rectangular prism');
  await expect(results.first()).toBeVisible();
  await expect.poll(() => results.allTextContents()).toEqual(titles);
  await results.first().click();
  await expect(library.locator('.school-task-preview')).toContainText(/rectangular box/i);
  await library.getByRole('button', { name: t('Открыть копию'), exact: true }).click();
  await openWorkPanel(page, 'problem');
  await expect(page.locator('.statement-editor__surface')).toContainText(/rectangular box/i);
  await page.getByRole('button', { name: t('Разбор решения'), exact: true }).click();
  await expect(page.locator('.solution__question')).toBeVisible();
});

for (const locale of ['ru', 'en'] as const) {
  const label = (source: string) => (locale === 'en' ? t(source) : source);
  async function openLocalizedProblem(page: Page, title: string) {
    await page.goto(`/?lang=${locale}`);
    await expect(page.locator('.viewport canvas')).toBeVisible();
    const welcome = page.getByRole('dialog', { name: label('Знакомство с площадкой'), exact: true });
    if (await welcome.isVisible()) await welcome.getByRole('button', { name: label('Сразу к работе'), exact: true }).click();
    await page.getByRole('button', { name: label('Библиотека'), exact: true }).click();
    const library = page.locator('.tasks-workspace');
    await library.getByRole('tab', { name: label('Задачник'), exact: true }).click();
    await library.getByRole('button', { name: label('Готовые задачи'), exact: true }).click();
    await library.getByLabel(label('Поиск по задачнику')).fill(label(title));
    await library
      .locator('.library-item')
      .filter({ hasText: label(title) })
      .click();
    await library.getByRole('button', { name: label('Открыть копию'), exact: true }).click();
    await openWorkPanel(page, 'problem');
  }

  test(`given cylinder dimensions lead directly to its volume formula in ${locale}`, async ({ page }) => {
    await openLocalizedProblem(page, 'Цилиндр: объём по радиусу и высоте');
    if (locale === 'en') await expect(page.locator('.statement-editor__surface')).toContainText(/with radius 2 and height 5/);
    await page.getByRole('button', { name: label('Разбор решения'), exact: true }).click();
    if (locale === 'en') await expect(page.locator('.solution__question')).toHaveText(/Volume of cylinder/);
    await page.getByRole('button', { name: label('Показать все шаги'), exact: true }).click();
    // The radius and the height are given, so the very first step is the formula already
    // written with them: no step recovers the dimensions first.
    await expect(stepRows(page)).toHaveCount(1);
    await expect((await openStep(page, /./)).locator('annotation')).toHaveText(['V=\\pi r^2h', 'V=\\pi\\cdot 4\\cdot 5=20\\pi']);
    await page.getByRole('button', { name: label('Показать ответ'), exact: true }).click();
    await expect(page.locator('.answer__value annotation')).toContainText('20\\pi');
  });

  test(`the section trace method explains where the section's vertices and area come from before solving in ${locale}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await useCoarsePointer(page);
    await openLocalizedProblem(page, 'Куб: сечение плоскостью BDA₁');
    // The explicit method chooser explains the mathematical scope before solving.
    await openMethodChoice(page);
    const row = page.locator('.method-option:visible').filter({ has: page.locator('input[value="traces"]') });
    const details = row.locator('.method-option__details');
    await expect(details).not.toHaveAttribute('open');
    await details.locator('summary').click();
    await expect(details).toHaveAttribute('open', '');
    const description = details.locator(':scope > p').first();
    await expect(description).toHaveText(locale === 'en' ? /^Construct the section by traces/ : /^Сечение строим по следам/);
    // Both the construction by similarity and the two ways to compute the area must be visible.
    await expect(description).toContainText(
      locale === 'en'
        ? 'Use similarity to locate its vertices on the edges, then find its area using plane geometry or coordinates and vectors.'
        : 'Положение вершин на рёбрах находим подобием, площадь — по формулам планиметрии или координатно-векторным методом.',
    );
    await description.scrollIntoViewIfNeeded();
    // The start of the explanation must be readable above the fixed Solve strip on a board,
    // even when the rest of it continues below the fold.
    await expect
      .poll(() =>
        description.evaluate((element) => {
          const node = element.firstChild;
          if (!node) return false;
          const range = document.createRange();
          range.setStart(node, 0);
          range.setEnd(node, (node.textContent ?? '').indexOf('.') + 1);
          const box = range.getBoundingClientRect();
          const footer = document.querySelector('.task-panel .solution-setup .solve-row')!.getBoundingClientRect();
          return box.top >= 0 && box.bottom <= footer.top + 1;
        }),
      )
      .toBe(true);
    await row.locator('input').click();
    await page.getByRole('button', { name: label('Разбор решения'), exact: true }).click();
    await page.getByRole('button', { name: label('Показать все шаги'), exact: true }).click();
    if (locale === 'en') await expect(page.locator('.steps')).not.toContainText(/[А-Яа-яЁё]/);
    await page.getByRole('button', { name: label('Показать ответ'), exact: true }).click();
    await expect(page.locator('.answer__value annotation')).toContainText('8\\sqrt{3}');
  });
}

test('manual language choice preserves authored text, exact geometry and local undo history', async ({ page }) => {
  await openEnglish(page);
  await openFigureRoute(page, 'editor');
  await page.getByLabel(t('Длина ребра'), { exact: true }).fill('6');
  await page.getByRole('combobox', { name: t('Единица длины'), exact: true }).selectOption('unit:cm');
  await openFigureRoute(page, 'overview');
  await page.getByLabel(t('Название задачи')).fill('Мой урок / My lesson');
  await openStatementEditor(page);
  await page.locator('.statement-text-options summary').click();
  await page.getByRole('button', { name: t('Обычный текст'), exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: t('Заменить связанный текст'), exact: true })
    .click();
  const previousText = await page.getByLabel(t('Обычный текст условия')).inputValue();
  const text = 'Моё условие: Find the length of AB.';
  await page.getByLabel(t('Обычный текст условия')).fill(text);
  await waitForSavedDraft(page, text);
  await settled(page);
  const original = await draftDocument(page);
  await (await languageSelect(page)).selectOption('ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Мой урок / My lesson');
  await openStatementEditor(page);
  await expect(page.getByLabel('Обычный текст условия')).toHaveValue(text);
  const reopened = await draftDocument(page);
  expect(reopened.scene).toEqual(original.scene);
  expect(reopened.scale).toEqual({ kind: 'unit', unit: 'cm' });
  expect(reopened.scale).toEqual(original.scale);
  expect(reopened.statement).toEqual(original.statement);
  expect(reopened.documentId).toBe(original.documentId);
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  await openStatementEditor(page);
  await expect(page.getByLabel('Обычный текст условия')).toHaveValue(previousText);
  await page.getByRole('button', { name: 'Вернуть', exact: true }).click();
  await openStatementEditor(page);
  await expect(page.getByLabel('Обычный текст условия')).toHaveValue(text);
  await settled(page);
  await (await languageSelect(page)).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await openStatementEditor(page);
  await expect(page.getByLabel(t('Обычный текст условия'))).toHaveValue(text);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel(/^(Language|Язык)$/)).toHaveValue('en');
});

test('Russian anywhere in browser preferences selects Russian without a language prompt', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['en-GB', 'ru-RU'] }));
  await page.goto('/');
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByLabel(/^(Language|Язык)$/)).toHaveValue('ru');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Знакомство с площадкой');
  await page.getByRole('button', { name: 'Сразу к работе', exact: true }).click();
  await settled(page);
  await (await languageSelect(page)).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('English controls remain visible and usable across desktop and whiteboard widths', async ({ page }) => {
  await openEnglish(page);
  for (const width of [1920, 1536, 1366, 1024, 800]) {
    await page.setViewportSize({ width, height: 1080 });
    await nextFrames(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Language and Help remain reachable through the visible top bar and its compact disclosure.
    await expect(page.getByRole('button', { name: t('Ещё'), exact: true })).toBeInViewport();
    const language = await languageSelect(page);
    await expect(language).toBeInViewport();
    const box = await language.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(40);
    await closeMore(page);
    const help = page.getByRole('button', { name: t('Справка'), exact: true });
    if (!(await help.isVisible())) await openMore(page);
    await expect(help).toBeInViewport();
    expect((await help.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await closeMore(page);
  }
});

test('English exact solutions use decimal points for their numerical approximations', async ({ page }) => {
  await openEnglish(page);
  await page.getByLabel(t('Что найти'), { exact: true }).selectOption('distance-point-line');
  for (const [field, names] of [
    [t('Точка'), ['A']],
    [t('Прямая'), ['B', 'D']],
  ] as const) {
    for (const name of names) {
      const row = await openTaskField(page, field);
      await row.getByRole('button', { name: t('Точка {{0}}').replace('{{0}}', name), exact: true }).click();
    }
  }
  await page.getByRole('button', { name: t('Разбор решения'), exact: true }).click();
  await page.getByRole('button', { name: t('Показать ответ'), exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText('2.8284');
});

test('remembered language falls back to the URL when preference storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException('Storage blocked', 'SecurityError');
        },
      });
    }
  });
  await openEnglish(page);
  await settled(page);
  await (await languageSelect(page)).selectOption('ru');
  await expect(page).toHaveURL(/\?lang=ru/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});

test('a manual switch explains loss of existing annotations and cancellation keeps them', async ({ page }) => {
  await openEnglish(page);
  await page.getByRole('button', { name: t('Рисовать поверх'), exact: true }).click();
  const stage = await page.locator('.scene-ink__stage').boundingBox();
  expect(stage).not.toBeNull();
  await page.mouse.move(stage!.x + stage!.width * 0.3, stage!.y + stage!.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(stage!.x + stage!.width * 0.6, stage!.y + stage!.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: t('К фигуре'), exact: true }).click();
  await expect(page.locator('.scene-ink__strokes path')).toHaveCount(1);
  await settled(page);
  await (await languageSelect(page)).selectOption('ru');
  const confirmation = page.getByRole('dialog', { name: t('Сменить язык интерфейса?') });
  await expect(confirmation).toContainText('annotations will be cleared');
  await confirmation.getByRole('button', { name: t('Оставить как есть'), exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.scene-ink__strokes path')).toHaveCount(1);
  await (await languageSelect(page)).selectOption('ru');
  await confirmation.getByRole('button', { name: t('Сменить язык'), exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(page.locator('.scene-ink__strokes path')).toHaveCount(0);
});
