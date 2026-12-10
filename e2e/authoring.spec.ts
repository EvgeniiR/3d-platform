import {
  closeMore,
  chooseWalkthroughAction,
  inspectorAction,
  languageSelect,
  openConstructionForm,
  openFigureEditor,
  openMethodChoice,
  openStatementEditor,
  openTaskFields,
  openWalkthrough,
  openWorkPanel,
  nextFrames,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  pointLabelAnchors,
  openObjectCatalog,
  displaySwitch,
  fillTaskField,
  touchDrag,
  viewMenuButton,
  walkthroughCard,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

for (const profile of [
  { name: 'desktop', width: 1920, height: 1080, coarse: false },
  { name: 'laptop', width: 1366, height: 768, coarse: false },
  { name: 'board', width: 1920, height: 1080, coarse: true },
]) {
  test.describe(`authoring on ${profile.name}`, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.coarse,
      deviceScaleFactor: profile.coarse ? 2 : 1,
    });
    test('keeps canonical fields explicit and construction drafts available beside the live drawing', async ({ page }, testInfo) => {
      test.skip(
        test.info().project.name === 'board' ? !profile.coarse : profile.coarse,
        'Each input profile belongs to one browser project.',
      );
      test.setTimeout(Math.max(testInfo.timeout, 120_000));
      if (profile.coarse) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      const inputProfile = await page.evaluate(() => ({
        coarse: matchMedia('(pointer: coarse)').matches,
        noHover: matchMedia('(hover: none)').matches,
        maxTouchPoints: navigator.maxTouchPoints,
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
      }));
      expect(inputProfile.coarse).toBe(profile.coarse);
      expect(inputProfile.noHover).toBe(profile.coarse);
      if (profile.coarse) expect(inputProfile.maxTouchPoints).toBeGreaterThan(0);
      await test.info().attach('input-profile', { body: JSON.stringify(inputProfile), contentType: 'application/json' });
      const capture = async (name: string) => {
        const path = testInfo.outputPath(`${name}.png`);
        expect(await page.locator('.topbar').evaluate((header) => header.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
        await page.screenshot({ path });
        await testInfo.attach(name, { path, contentType: 'image/png' });
      };
      const press = async (locator: ReturnType<typeof page.locator>) => (profile.coarse ? locator.tap() : locator.click());
      await press(page.getByRole('tab', { name: 'Задача', exact: true }));
      const first = page.locator('[data-slot-key="l1"]');
      const second = page.locator('[data-slot-key="l2"]');
      await expect(first).toContainText('Первая прямая');
      await expect(second).toContainText('Вторая прямая');
      await press(first.getByRole('button', { name: 'Выбрать по имени: Первая прямая', exact: true }));
      await expect(first.locator('input')).toBeFocused();
      await press(first.getByRole('button', { name: 'Точка A', exact: true }));
      await expect(first.locator('.slot__count')).toHaveText('1/2');
      await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
      await press(second.getByRole('button', { name: 'Выбрать по имени: Вторая прямая', exact: true }));
      await expect(first.locator('.question-operand-picker')).toHaveCount(0);
      await press(second.getByRole('button', { name: 'Прямая AB', exact: true }));
      await expect(second.locator('.question-field__value')).toHaveText('AB');
      await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
      await expect(first.locator('.question-operand-picker')).toBeVisible();
      await expect(first.locator('.slot__count')).toHaveText('1/2');
      await press(page.locator('.capture-bar').getByRole('button', { name: 'Остановить выбор', exact: true }));
      await expect(page.locator('.capture-bar')).toHaveCount(0);
      await nextFrames(page, 2);
      await page.locator('.column--right .column__scroll').evaluate((panel) => {
        panel.scrollTop = 0;
      });
      await capture('canonical-question');
      await press(page.getByRole('tab', { name: 'Построение', exact: true }));
      await press(page.getByRole('button', { name: 'Добавить построение', exact: true }));
      await expect(page.locator('.construction-choice strong')).toHaveText([
        'Точка',
        'Отрезок',
        'Многоугольник',
        'Длина на луче',
        'Треугольник по длинам',
        'Окружность',
        'Сечение',
        'Плоскость',
        'Тело',
        'Маршрут по поверхности',
        'Отметка',
      ]);
      await press(page.locator('.construction-choice').filter({ has: page.locator('strong', { hasText: /^Точка$/ }) }));
      const method = page.getByLabel('Способ задания точки');
      await method.selectOption('coords');
      const x = page.getByLabel('Координата x новой точки', { exact: true });
      await x.fill('sqrt(');
      await expect(x.locator('..').locator('.field__label')).toHaveText('x');
      await expect(page.locator('.derived-form:visible .field__error')).not.toHaveCount(0);
      await press(page.getByRole('button', { name: 'Другое построение', exact: true }));
      await press(page.locator('.construction-choice').filter({ has: page.locator('strong', { hasText: /^Сечение$/ }) }));
      await expect(page.getByLabel('Как задана плоскость', { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(page.locator('.construction-form__submit:visible')).toHaveCount(1);
      await nextFrames(page, 2);
      await capture('section-form');
      await press(page.getByRole('button', { name: 'Другое построение', exact: true }));
      await press(page.locator('.construction-choice').filter({ has: page.locator('strong', { hasText: /^Точка$/ }) }));
      await expect(x).toHaveValue('sqrt(');
      await expect(page.locator('.viewport canvas')).toBeVisible();
      const overflow = await page
        .locator('.work-panel__body:visible .column__scroll')
        .evaluate((panel) => panel.scrollWidth > panel.clientWidth);
      expect(overflow).toBe(false);
      const expectedTarget = profile.coarse ? 48 : 40;
      expect(await x.evaluate((input) => parseFloat(getComputedStyle(input).fontSize))).toBe(profile.coarse ? 18 : 15);
      const targets = await page
        .locator('.work-panel button:visible, .work-panel select:visible, .work-panel input:visible')
        .evaluateAll((nodes) =>
          nodes.map((node) => ({
            label: node.getAttribute('aria-label') ?? node.textContent,
            height: node.getBoundingClientRect().height,
          })),
        );
      expect(
        targets.filter((target) => target.height + 0.5 < expectedTarget),
        JSON.stringify(targets),
      ).toEqual([]);
      await capture('point-draft');
      await x.fill('1');
      await page.getByLabel('Координата y новой точки', { exact: true }).fill('1');
      await page.getByLabel('Координата z новой точки', { exact: true }).fill('1');
      await press(page.getByRole('button', { name: 'Добавить точку', exact: true }));
      const receipt = page.locator('.created-object-notice');
      await expect(receipt.getByRole('status')).toContainText('Построено: Точка M');
      await expect(method).toBeVisible();
      await expect(page.locator('.object-inspector:visible')).toHaveCount(0);
      await press(receipt.getByRole('button', { name: 'Открыть свойства', exact: true }));
      await expect(page.locator('.object-inspector:visible')).toHaveAttribute('data-inspects', 'point');
      await press(page.locator('.object-inspector:visible .context-panel__head .btn').first());
      await expect(method).toBeVisible();
      await expect(method).toHaveValue('coords');
      await expect(receipt).toBeVisible();
      await press(receipt.getByRole('button', { name: 'Открыть свойства', exact: true }));
      const inspector = page.locator('.object-inspector:visible');
      await expect(inspector).toHaveAttribute('data-inspects', 'point');
      await expect(inspector.locator('.object-appearance__body')).toBeHidden();
      await press(inspector.locator('[data-practice-target="section-points"]'));
      const operation = page.locator('.construction-operation');
      await expect(operation).toContainText('Сечение по трём точкам');
      await press(operation.getByRole('button', { name: 'Выбрать по имени', exact: true }));
      await capture('construction-operands');
      await press(operation.getByRole('button', { name: /^A ·/ }));
      await expect(operation.locator('.construction-operation__objects > li > span')).toHaveText(['Точка M', 'Вершина A']);
      await expect(page.locator('.capture-bar__progress')).toHaveText('2 из 3');
      await press(operation.getByRole('button', { name: /^B ·/ }));
      await expect(operation).toHaveCount(0);
      await expect(inspector).toHaveAttribute('data-inspects', 'section');
      await expect(inspector.locator('.measure-list')).toHaveCount(0);
      await capture('section-inspector');
      await press(inspector.getByRole('button', { name: 'Другой объект', exact: true }));
      await expect(page.locator('.construction-navigator')).toBeVisible();
      await expect(page.locator('.construction-navigator .object-row')).toHaveCount(28);
      await capture('object-navigation');
      await press(page.getByRole('tab', { name: 'Задача', exact: true }));
      await press(first.getByRole('button', { name: 'Выбрать по имени: Первая прямая', exact: true }));
      await press(first.getByRole('button', { name: 'Прямая AA₁', exact: true }));
      await expect(first.locator('.question-field__value')).toHaveText('AA₁');
      await expect(page.locator('.capture-bar')).toHaveCount(0);
      await page.locator('.statement-mode').evaluate((element) => {
        const panel = element.closest('.column__scroll');
        if (panel) panel.scrollTop += element.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      });
      const readingLinks = await page.locator('.statement-editor__surface--reading .statement-token__value').evaluateAll((nodes) =>
        nodes.flatMap((node) =>
          [...node.getClientRects()].map((rect) => ({
            label: node.textContent,
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            height: rect.height,
          })),
        ),
      );
      const overlaps = readingLinks.flatMap((a, i) =>
        readingLinks
          .slice(i + 1)
          .filter(
            (b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
          )
          .map((b) => `${a.label} / ${b.label}`),
      );
      expect(overlaps).toEqual([]);
      await testInfo.attach('reading-link-rectangles', { body: JSON.stringify(readingLinks), contentType: 'application/json' });
      await capture('complete-question-statement');
      await page.locator('.solution-setup').evaluate((element) => {
        const panel = element.closest('.column__scroll');
        if (panel) panel.scrollTop += element.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      });
      await expect(page.locator('#work-problem .method-option')).toHaveCount(0);
      await expect(page.locator('#work-problem .method-line__change')).toHaveText('Сменить метод');
      await expect(page.locator('#work-problem .method-line__choice')).toHaveAttribute('aria-expanded', 'false');
      await capture('solution-setup-summary');
      await press(page.locator('#work-problem .method-line__choice'));
      await openMethodChoice(page);
      await expect(page.locator('#work-problem .method-option')).not.toHaveCount(0);
      await capture('solution-setup');
      await press(page.getByRole('tab', { name: 'Построение', exact: true }));
      await press(inspector.locator('.context-panel__head .btn').first());
      await expect(method).toBeVisible();
      await expect(method).toHaveValue('coords');
      await press(page.getByRole('button', { name: 'Другое построение', exact: true }));
      await page.locator('.column--left .column__scroll').evaluate((panel) => {
        panel.scrollTop = panel.scrollHeight;
      });
      await press(page.locator('[data-add-choice="body"]'));
      await expect(page.locator('.construction-form__head h3')).toBeFocused();
      const headingBox = await page.locator('.construction-form__head h3').boundingBox();
      const scrollBox = await page.locator('.column--left .column__scroll').boundingBox();
      expect(headingBox!.y).toBeGreaterThanOrEqual(scrollBox!.y);
      await expect(page.getByLabel('Вид тела', { exact: true })).toBeVisible();
      await capture('last-result-solid-form');
    });
  });
}

/** Inspect rendered text fragments too: a fitting button can still clip a no-wrap label. */
async function expectReferencesToFit(surface: Locator, minimumTarget: number): Promise<void> {
  await expect(surface).toBeVisible();
  const measured = await surface.evaluate((element, target) => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll<HTMLElement>('.statement-token')].map((token) => {
      const button = token.querySelector<HTMLElement>('.statement-token__value')!;
      const rect = token.getBoundingClientRect();
      const value = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button);
      const fragments = [...range.getClientRects()];
      const label = button.querySelector('.statement-token__label');
      const ending = button.querySelector('.statement-reference-ending');
      let punctuationFollowsText = true;
      if (label && ending) {
        range.selectNodeContents(label);
        const last = [...range.getClientRects()].at(-1)!;
        const punctuation = ending.getBoundingClientRect();
        punctuationFollowsText = Math.abs(last.right - punctuation.left) < 2 && Math.abs(last.top - punctuation.top) < 2;
      }
      return {
        text: button.textContent,
        fits:
          rect.left >= bounds.left - 1 &&
          rect.right <= bounds.right + 1 &&
          token.scrollWidth <= token.clientWidth + 1 &&
          button.scrollWidth <= button.clientWidth + 1 &&
          fragments.every((fragment) => fragment.left >= value.left - 1 && fragment.right <= value.right + 1) &&
          punctuationFollowsText,
        targetsFit: [...token.querySelectorAll('button')].every((control) => {
          const box = control.getBoundingClientRect();
          return box.height + 0.5 >= target && box.width + 0.5 >= target;
        }),
        lines: new Set(fragments.map((fragment) => Math.round(fragment.top))).size,
      };
    });
  }, minimumTarget);
  expect(measured.length).toBeGreaterThan(0);
  expect(measured.filter((token) => !token.fits || !token.targetsFit)).toEqual([]);
  expect(measured.some((token) => (token.text?.length ?? 0) > 80 && token.lines > 1)).toBe(true);
}

async function buildSmallCube(page: Page, press: (control: Locator) => Promise<void>): Promise<void> {
  await openFigureEditor(page, false);
  await page.getByLabel('Длина ребра', { exact: true }).fill('6');
  await openConstructionForm(page, 'point');
  await page.getByLabel('Способ задания точки').selectOption('ratio');
  for (const end of ['B', 'C', 'D']) {
    await page.getByLabel('Первая точка', { exact: true }).selectOption('A');
    await page.getByLabel('Вторая точка', { exact: true }).selectOption(end);
    await page.getByLabel('Первая часть отношения', { exact: true }).fill('1');
    await page.getByLabel('Вторая часть отношения', { exact: true }).fill('2');
    await press(page.getByRole('button', { name: 'Добавить точку', exact: true }));
    await expect(page.getByLabel('Первая точка', { exact: true })).toHaveValue('');
  }
  await openConstructionForm(page, 'body');
  await page.getByLabel('Вид тела', { exact: true }).selectOption('cube');
  await page.getByLabel('Основание', { exact: true }).selectOption('points');
  for (const [at, point] of ['A', 'M', 'N', 'K'].entries()) {
    await page.getByLabel(`Вершина основания ${at + 1}`, { exact: true }).selectOption(point);
  }
  await page.getByLabel('Точка, задающая сторону', { exact: true }).selectOption('A1');
  await press(page.getByRole('button', { name: 'Построить тело', exact: true }));
  await press(page.locator('.created-object-notice').getByRole('button', { name: 'Открыть свойства', exact: true }));
}

for (const coarse of [false, true]) {
  test.describe(`long constructed references with a ${coarse ? 'coarse' : 'fine'} pointer`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: coarse, deviceScaleFactor: coarse ? 2 : 1 });
    test('wraps long constructed references in both languages across reading, editing, solution and reload', async ({ page }, testInfo) => {
      test.skip((testInfo.project.name === 'board') !== coarse, 'Each pointer profile belongs to one browser project.');
      test.setTimeout(Math.max(testInfo.timeout, 180_000));
      const press = async (control: Locator) => (coarse ? control.tap() : control.click());
      await page.goto('/');
      await waitForScene(page);
      await buildSmallCube(page, press);
      await press(await inspectorAction(page, 'Найти объём этого многогранника'));
      await openWorkPanel(page, 'problem');
      const chooser = await openMethodChoice(page);
      await press(chooser.locator('.method-option:has(input[value="coordinate"])'));
      await openWalkthrough(page, { tap: coarse });

      for (const locale of ['ru', 'en'] as const) {
        await (await languageSelect(page)).selectOption(locale);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await waitForScene(page);
        await expect(walkthroughCard(page)).toBeVisible();
        await closeMore(page);
        await openWalkthrough(page, { tap: coarse });
        for (const width of [900, 1100, 1366, 1680, 1920, 2560]) {
          await page.setViewportSize({ width, height: 1080 });
          await expectReferencesToFit(walkthroughCard(page).locator('.statement--linked-view'), coarse ? 48 : 0);
        }
        await page.setViewportSize({ width: 1920, height: 1080 });
        const firstLink = walkthroughCard(page)
          .locator('.statement-token__value')
          .filter({ hasText: /перпендикуляр|perpendicular/ })
          .first();
        if (coarse) await press(firstLink);
        else await firstLink.focus();
        await expect(firstLink).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath(`constructed-statement-${locale}.png`) });
        await chooseWalkthroughAction(page, locale === 'ru' ? 'Вернуться к задаче' : 'Back to the problem', { exact: true, tap: coarse });
        const reading = page.locator('.statement-editor__surface--reading');
        await expectReferencesToFit(reading, coarse ? 48 : 0);
        await openTaskFields(page);
        await openStatementEditor(page);
        const editor = page.locator('.statement-editor__surface[contenteditable="true"]');
        for (const width of [900, 1366, 1920]) {
          await page.setViewportSize({ width, height: 1080 });
          await expectReferencesToFit(editor, coarse ? 48 : 40);
        }
        const longToken = editor
          .locator('.statement-token')
          .filter({ hasText: /перпендикуляр|perpendicular/ })
          .first();
        await press(longToken.locator('.statement-token__value'));
        await expect(page.locator('.statement-picker')).toBeVisible();
        await press(page.getByRole('button', { name: locale === 'ru' ? 'Закрыть выбор' : 'Close selection', exact: true }));
        await expect(page.locator('.statement-picker')).toHaveCount(0);
        const remove = longToken.locator('.statement-token__remove');
        await expect(remove).toBeVisible();
        const references = await editor.locator('.statement-token').count();
        await press(remove);
        const confirmation = page.getByRole('dialog', {
          name: locale === 'ru' ? 'Удалить объект из условия?' : 'Remove object from statement?',
          exact: true,
        });
        await expect(confirmation).toBeVisible();
        await press(confirmation.getByRole('button', { name: locale === 'ru' ? 'Удалить' : 'Delete', exact: true }));
        await expect(editor.locator('.statement-token')).toHaveCount(references - 1);
        // Restore the authored reference through the same explicit history control on the board.
        await press(page.locator('.topbar__history').getByRole('button', { name: locale === 'ru' ? 'Отменить' : 'Undo', exact: true }));
        await expectReferencesToFit(editor, coarse ? 48 : 40);
        await press(page.locator('.statement-mode__actions button'));
        await page.setViewportSize({ width: 1920, height: 1080 });
        await openWalkthrough(page, { tap: coarse });
      }
      await waitForStoredWork(page);
      await page.reload();
      await waitForScene(page);
      await expect(walkthroughCard(page)).toBeVisible();
      await openWalkthrough(page, { tap: coarse });
      await expectReferencesToFit(walkthroughCard(page).locator('.statement--linked-view'), coarse ? 48 : 0);
      await walkthroughCard(page)
        .locator('.statement-token__value')
        .filter({ hasText: /perpendicular/ })
        .first()
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('constructed-statement-reopened.png') });
    });
  });
}

async function polygonCenter(polygon: Locator): Promise<{ x: number; y: number }> {
  return polygon.evaluate((element) => {
    const polygon = element as SVGPolygonElement;
    const matrix = polygon.getScreenCTM();
    if (!matrix || !polygon.points.numberOfItems) throw Error('No projected face');
    let x = 0,
      y = 0;
    for (let i = 0; i < polygon.points.numberOfItems; i++) {
      x += polygon.points.getItem(i).x;
      y += polygon.points.getItem(i).y;
    }
    const point = new DOMPoint(x / polygon.points.numberOfItems, y / polygon.points.numberOfItems).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  });
}
for (const coarse of [false, true]) {
  test.describe(`secondary polyhedron faces with a ${coarse ? 'coarse' : 'fine'} pointer`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: coarse, deviceScaleFactor: coarse ? 2 : 1 });
    test('selects the owning face through the outer figure, disambiguates owners and reopens the geometry', async ({ page }, testInfo) => {
      test.skip((testInfo.project.name === 'board') !== coarse, 'Each pointer profile belongs to one browser project.');
      test.setTimeout(Math.max(testInfo.timeout, 150_000));
      const press = async (control: Locator) => (coarse ? control.tap() : control.click());
      const tap = async (point: { x: number; y: number }) =>
        coarse ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y);
      await page.goto('/');
      await waitForScene(page);
      await buildSmallCube(page, press);
      await expect(page.locator('.viewport-labels [data-point-label]')).toHaveCount(15);
      await nextFrames(page, 2);
      const anchors = (await pointLabelAnchors(page)).filter((point) => ['P', 'Q', 'R', 'T'].includes(point.id));
      expect(anchors).toHaveLength(4);
      const canvas = await page.locator('.viewport canvas').boundingBox();
      if (!canvas) throw Error('No cube drawing');
      // On the board, the far vertical edge crosses this face's centre; aim in its clear left interior.
      await tap(
        coarse
          ? { x: canvas.x + 0.32 * canvas.width, y: canvas.y + 0.585 * canvas.height }
          : {
              x: canvas.x + anchors.reduce((sum, point) => sum + point.x, 0) / 4,
              y: canvas.y + anchors.reduce((sum, point) => sum + point.y, 0) / 4,
            },
      );
      const faceInspector = page.locator('.object-inspector[data-inspects="polyhedron-face"]');
      await expect(faceInspector).toBeVisible();
      await expect(faceInspector).toContainText('многогранника AMNKPQRT');
      await expect(faceInspector.locator('.measure-list')).toHaveCount(0);
      await press(faceInspector.getByRole('button', { name: 'Показать размеры', exact: true }));
      await expect(faceInspector.locator('.measure-list')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('polyhedron-face-interior.png') });
      await press(faceInspector.getByRole('button', { name: 'Свойства многогранника', exact: true }));
      await press(page.getByRole('button', { name: 'Грани многогранника', exact: true }));
      await press(page.getByRole('button', { name: /^грань AKNM многогранника AMNKPQRT$/ }));
      await press(page.getByRole('button', { name: 'Грани в этой плоскости', exact: true }));
      await press(page.getByRole('button', { name: /грань .* основной фигуры/ }));
      await expect(page.locator('.object-inspector[data-inspects="face"]')).toBeVisible();
      await press(page.getByRole('button', { name: 'Грани в этой плоскости', exact: true }));
      await press(page.getByRole('button', { name: /^грань AKNM многогранника AMNKPQRT$/ }));
      await expect(faceInspector).toBeVisible();
      await press(page.getByRole('button', { name: 'Грани в этой плоскости', exact: true }));
      await page.screenshot({ path: testInfo.outputPath('polyhedron-face-owner-choices.png') });
      await press(faceInspector.getByRole('button', { name: 'Свойства многогранника', exact: true }));
      await press(page.getByRole('button', { name: 'Проекция', exact: true }));
      const front = page.locator('.proj-polyhedron-fill[data-front="true"]').first();
      await expect(front).toBeVisible();
      const ids = await front.getAttribute('data-face-ids');
      const point = await polygonCenter(front);
      await tap(point);
      await expect(faceInspector).toBeVisible();
      await expect(front).toHaveAttribute('data-selected', 'true');
      await press(await displaySwitch(page, 'Заливка поверхностей'));
      await press(viewMenuButton(page));
      await expect(page.locator('.proj-polyhedron-fill')).toHaveCount(0);
      await tap(point);
      await expect(faceInspector).toHaveCount(0);
      await press(await displaySwitch(page, 'Заливка поверхностей'));
      await press(viewMenuButton(page));
      await expect(page.locator('.proj-polyhedron-fill')).toHaveCount(6);
      await openObjectCatalog(page);
      const row = page.getByTestId('polyhedron-row').filter({ hasText: 'AMNKPQRT' }).locator('..');
      await press(row.getByTestId('visibility-toggle'));
      await expect(page.locator('.proj-polyhedron-fill')).toHaveCount(0);
      await tap(point);
      await expect(faceInspector).toHaveCount(0);
      await openObjectCatalog(page);
      await press(row.getByTestId('visibility-toggle'));
      await expect(page.locator('.proj-polyhedron-fill')).toHaveCount(6);
      await waitForStoredWork(page);
      await page.reload();
      await waitForScene(page);
      await expect(faceInspector).toHaveCount(0);
      const reopened = page.locator(`.proj-polyhedron-fill[data-face-ids="${ids}"]`);
      await expect(reopened).toBeVisible();
      await tap(await polygonCenter(reopened));
      await expect(faceInspector).toBeVisible();
      await expect(reopened).toHaveAttribute('data-selected', 'true');
      await (await languageSelect(page)).selectOption('en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await waitForScene(page);
      await expect(reopened).toBeVisible();
      await tap(await polygonCenter(reopened));
      await expect(faceInspector).toContainText('of polyhedron AMNKPQRT');
      const undersized = await faceInspector
        .locator('button:visible')
        .evaluateAll(
          (nodes, minimum) => nodes.filter((node) => node.getBoundingClientRect().height + 0.5 < minimum).map((node) => node.textContent),
          coarse ? 48 : 40,
        );
      expect(undersized).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath('polyhedron-face-reopened.png') });
    });
  });
}

for (const coarse of [false, true]) {
  test.describe(`short statement references with a ${coarse ? 'coarse' : 'fine'} pointer`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: coarse, deviceScaleFactor: coarse ? 2 : 1 });
    test('keeps short statement references on one line across panel widths and languages', async ({ page }, testInfo) => {
      test.skip((testInfo.project.name === 'board') !== coarse, 'Each pointer profile belongs to one browser project.');
      test.setTimeout(Math.max(testInfo.timeout, 90_000));
      const press = async (control: Locator) => (coarse ? control.tap() : control.click());
      await page.goto('/');
      await waitForScene(page);
      await openConstructionForm(page, 'point');
      await page.getByLabel('Способ задания точки').selectOption('midpoint');
      for (const [a, b] of [
        ['A', 'A1'],
        ['C', 'D'],
      ]) {
        await page.getByLabel('Первая точка', { exact: true }).selectOption(a);
        await page.getByLabel('Вторая точка', { exact: true }).selectOption(b);
        await press(page.getByRole('button', { name: 'Добавить точку', exact: true }));
        await expect(page.getByLabel('Первая точка', { exact: true })).toHaveValue('');
      }
      await openTaskFields(page);
      await page.getByLabel('Что найти', { exact: true }).selectOption('angle-line-plane');
      await fillTaskField(page, 'Прямая', ['M', 'N']);
      await fillTaskField(page, 'Плоскость', ['A', 'B', 'D']);
      await press(page.locator('.task-edit-footer').getByRole('button', { name: 'Готово', exact: true }));
      for (const locale of ['ru', 'en'] as const) {
        await (await languageSelect(page)).selectOption(locale);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await waitForScene(page);
        await closeMore(page);
        await openWorkPanel(page, 'problem');
        const reading = page.locator('.statement-editor__surface--reading');
        await expect(reading).toContainText('MN');
        await expect(reading).toContainText('ABD');
        for (const width of [360, 400, 500, 640]) {
          const handle = page.getByRole('separator');
          const current = Number(await handle.getAttribute('aria-valuenow'));
          const box = (await handle.boundingBox())!;
          const x = box.x + box.width / 2,
            y = box.y + box.height / 2;
          if (coarse) await touchDrag(page, { x, y }, current - width, 0);
          else {
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + current - width, y, { steps: 8 });
            await page.mouse.up();
          }
          await expect(handle).toHaveAttribute('aria-valuenow', String(width));
          await nextFrames(page);
          const references = await reading.locator('.statement-token__value').evaluateAll((buttons) =>
            buttons.map((button) => {
              const range = document.createRange();
              range.selectNodeContents(button);
              return {
                text: button.textContent,
                lines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size,
                clipped: button.scrollWidth > button.clientWidth + 1,
              };
            }),
          );
          expect(references.length).toBeGreaterThanOrEqual(6);
          expect(
            references.filter((reference) => reference.lines !== 1 || reference.clipped),
            JSON.stringify(references),
          ).toEqual([]);
          if (width === 500) await page.screenshot({ path: testInfo.outputPath(`short-statement-${locale}.png`) });
        }
      }
    });
  });
}

for (const coarse of [false, true]) {
  test.describe(`coincident cube refusal with a ${coarse ? 'coarse' : 'fine'} pointer`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: coarse, deviceScaleFactor: coarse ? 2 : 1 });
    test('refuses a cube with every face coincident while allowing an adjacent cube and a smaller corner cube', async ({
      page,
    }, testInfo) => {
      test.skip((testInfo.project.name === 'board') !== coarse, 'Each pointer profile belongs to one browser project.');
      test.setTimeout(Math.max(testInfo.timeout, 90_000));
      const press = async (control: Locator) => (coarse ? control.tap() : control.click());
      await page.goto('/');
      await waitForScene(page);
      await openConstructionForm(page, 'body');
      await page.getByLabel('Вид тела', { exact: true }).selectOption('cube');
      await page.getByLabel('Основание', { exact: true }).selectOption({ label: 'грань ABCD' });
      await page.getByLabel('Сторона', { exact: true }).selectOption('in');
      const build = page.getByRole('button', { name: 'Построить тело', exact: true });
      await expect(build).toBeDisabled();
      await expect(page.locator('.add-object-panel')).toContainText('Все грани нового тела совпадают с гранями основной фигуры.');
      await expect(page.locator('.viewport-labels [data-point-label]')).toHaveCount(8);
      await page.screenshot({ path: testInfo.outputPath('coincident-cube-refused-ru.png') });
      await waitForStoredWork(page);
      await page.reload();
      await waitForScene(page);
      await openObjectCatalog(page);
      await expect(page.getByTestId('polyhedron-row')).toHaveCount(0);
      await expect(page.locator('.viewport-labels [data-point-label]')).toHaveCount(8);
      await (await languageSelect(page)).selectOption('en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await closeMore(page);
      await openConstructionForm(page, 'body');
      await page.getByLabel('Solid type', { exact: true }).selectOption('cube');
      await page.getByLabel('Base', { exact: true }).selectOption({ label: 'face ABCD' });
      await page.getByLabel('Side', { exact: true }).selectOption('in');
      await expect(page.getByRole('button', { name: 'Construct solid', exact: true })).toBeDisabled();
      await expect(page.locator('.add-object-panel')).toContainText(
        'All faces of the new solid coincide with the faces of the main figure.',
      );
      await page.screenshot({ path: testInfo.outputPath('coincident-cube-refused-en.png') });
      await page.getByLabel('Side', { exact: true }).selectOption('out');
      await expect(page.getByRole('button', { name: 'Construct solid', exact: true })).toBeEnabled();
      await press(page.getByRole('button', { name: 'Construct solid', exact: true }));
      await expect(page.locator('.created-object-notice')).toContainText('Constructed: Cube');
      await openObjectCatalog(page);
      await expect(page.getByTestId('polyhedron-row')).toHaveCount(1);
      await press(page.locator('.topbar__history').getByRole('button', { name: 'Undo', exact: true }));
      await expect(page.getByTestId('polyhedron-row')).toHaveCount(0);
      await (await languageSelect(page)).selectOption('ru');
      await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
      await closeMore(page);
      await buildSmallCube(page, press);
      await expect(page.locator('.object-inspector[data-inspects="polyhedron"]')).toBeVisible();
      await openObjectCatalog(page);
      await expect(page.getByTestId('polyhedron-row')).toHaveCount(1);
      await page.screenshot({ path: testInfo.outputPath('smaller-corner-cube-allowed.png') });
    });
  });
}
