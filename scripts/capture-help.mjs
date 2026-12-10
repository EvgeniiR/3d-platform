/** Regenerate the built-in guide's real UI crops through visible controls. */
import { chromium, expect } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const captureMode = process.env.HELP_CAPTURE ?? 'guide';
const baseURL = process.env.HELP_BASE_URL ?? 'http://127.0.0.1:5173';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const locale = process.env.HELP_LOCALE ?? 'ru';
if (!['ru', 'en'].includes(locale)) throw new Error('HELP_LOCALE must be ru or en');
const translations = JSON.parse(readFileSync('src/i18n/en.json', 'utf8'));
const t = (source, values = []) =>
  (locale === 'en' ? translations[source] || source : source).replace(/\{\{(\d+)\}\}/g, (_, index) => String(values[Number(index)] ?? ''));
const output = resolve('src/ui/help/assets', locale === 'en' ? 'en' : '.');
mkdirSync(output, { recursive: true });
const temporary = mkdtempSync(join(tmpdir(), 'stereometry-help-'));
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1.5,
  locale: locale === 'en' ? 'en-GB' : 'ru-RU',
});
page.setDefaultTimeout(30000);
const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function capture(name, clip) {
  await frames();
  const png = join(temporary, `${name}.png`);
  await page.screenshot({ path: png, clip });
  const encoded = spawnSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-lossless', '1', join(output, `${name}.webp`)],
    { encoding: 'utf8' },
  );
  if (encoded.error || encoded.status !== 0) throw new Error(`Cannot encode ${name}: ${encoded.error ?? encoded.stderr}`);
  console.log(`Captured ${name}.webp`);
}

async function cropElements(name, locator, padding = 20) {
  await frames();
  const clip = await locator.evaluateAll((elements) => {
    const boxes = elements.map((element) => element.getBoundingClientRect()).filter((box) => box.width && box.height);
    if (!boxes.length) throw new Error('No visible capture elements');
    const x = Math.min(...boxes.map((box) => box.x));
    const y = Math.min(...boxes.map((box) => box.y));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    return { x, y, width: right - x, height: bottom - y };
  });
  const viewport = page.viewportSize();
  const x = Math.max(0, clip.x - padding);
  const y = Math.max(0, clip.y - padding);
  await capture(name, {
    x,
    y,
    width: Math.min(viewport.width - x, clip.width + 2 * padding),
    height: Math.min(viewport.height - y, clip.height + 2 * padding),
  });
}

async function captureReferences() {
  await page.goto(baseURL);
  await page.waitForSelector('.viewport canvas');
  await expect(page.locator('.viewport-labels .scene-label__name')).toHaveCount(8);
  const dismiss = page.getByRole('button', { name: t('Сразу к работе'), exact: true });
  if (await dismiss.isVisible()) await dismiss.click();
  await page.getByRole('button', { name: t('Изменить'), exact: true }).click();
  await page.getByLabel(t('Длина ребра'), { exact: true }).fill('4');
  const template = await page.getByLabel(t('Заготовка фигуры')).boundingBox();
  const unit = await page.getByText(t('Единица длины: «'), { exact: false }).boundingBox();
  if (!template || !unit) throw new Error('The refreshed cube editor is not visible');
  await capture('figure', { x: 14, y: template.y - 22, width: 344, height: unit.y + unit.height + 10 - (template.y - 22) });
  await page.getByRole('button', { name: new RegExp(t('К обзору')) }).click();

  if (captureMode !== 'controls') {
    // The comparison shows one cube, with axes/grid suppressed through the real preset.
    await page.getByRole('button', { name: t('Оформление'), exact: false }).click();
    await page.getByRole('button', { name: t('Чистый чертёж'), exact: true }).click();
    await expect(page.getByRole('checkbox', { name: t('Оси'), exact: true })).not.toBeChecked();
    await expect(page.locator('[data-axis-label="x"]')).toBeHidden();
    await page.getByRole('button', { name: t('Оформление'), exact: false }).click();
    await page.mouse.move(20, 70);
    await frames();
    const scene = await page.locator('.viewport').boundingBox();
    if (!scene) throw new Error('The cube drawing is missing');
    await capture('view-figure', { x: scene.x + 130, y: scene.y + 95, width: scene.width - 230, height: scene.height - 155 });
    if (captureMode === 'view') return;

    await page.getByRole('button', { name: t('Развёртка'), exact: true }).click();
    await page.getByTitle(t('Показывать объёмную фигуру рядом с плоским чертежом'), { exact: true }).click();
    await expect(page.getByRole('checkbox', { name: t('фигура рядом'), exact: true })).not.toBeChecked();
    await expect(page.getByTestId('net-face')).toHaveCount(6);
    await page.getByRole('button', { name: t('Отдалить развёртку'), exact: true }).click();
    await page.mouse.move(20, 70);
    await cropElements('view-net', page.locator('[data-testid="net-face"], [data-testid="net-name"], [data-testid="net-length"]'), 30);
    await page.getByRole('button', { name: t('Проекция'), exact: true }).click();
    await expect(page.getByTestId('projection-face').first()).toBeVisible();
    await page.getByRole('button', { name: t('Отдалить чертёж'), exact: true }).click();
    await cropElements(
      'view-projection',
      page.locator('[data-testid="projection-face"], [data-testid="projection-name"], [data-testid="projection-length"]'),
      34,
    );

    await page.getByRole('button', { name: t('Набросок'), exact: true }).click();
    const sketch = page.getByTestId('sketch');
    await expect(sketch).toBeVisible();
    const box = await sketch.boundingBox();
    if (!box) throw new Error('The sketch drawing is missing');
    const vertices = [
      ['A', 0.23, 0.65],
      ['B', 0.6, 0.78],
      ['C', 0.82, 0.55],
      ['D', 0.45, 0.42],
      ['A1', 0.23, 0.31],
      ['B1', 0.6, 0.44],
      ['C1', 0.82, 0.21],
      ['D1', 0.45, 0.08],
    ];
    const positions = vertices.map(([, x, y]) => ({ x: box.x + box.width * x, y: box.y + box.height * y }));
    const edges = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
    await page
      .locator('.toolrail')
      .getByRole('button', { name: t('Карандаш'), exact: false })
      .click();
    // A genuine schematic is drawn with the pencil, without inventing an exact cube model.
    // Rear edges are manually dashed; slight hand motion keeps its grammar visibly schematic.
    for (const [index, [from, to]] of edges.entries()) {
      const segments = [2, 3, 11].includes(index) ? 9 : 1;
      for (let part = 0; part < segments; part += 1) {
        const start = part / segments;
        const end = segments === 1 ? 1 : (part + 0.6) / segments;
        const position = (t) => ({
          x: positions[from].x + (positions[to].x - positions[from].x) * t,
          y: positions[from].y + (positions[to].y - positions[from].y) * t,
        });
        const first = position(start);
        await page.mouse.move(first.x, first.y);
        await page.mouse.down();
        for (let sample = 1; sample <= 16; sample += 1) {
          const point = position(start + ((end - start) * sample) / 16);
          const wobble = segments === 1 ? Math.sin(sample * 1.7) * 0.65 : 0;
          await page.mouse.move(point.x + wobble, point.y - wobble);
        }
        await page.mouse.up();
      }
    }
    await page
      .locator('.toolrail')
      .getByRole('button', { name: t('Обзор'), exact: false })
      .click();
    await page.mouse.move(20, 70);
    await page.getByRole('button', { name: t('Отдалить набросок'), exact: true }).click();
    await cropElements('view-sketch', page.getByTestId('sketch-stroke'), 30);
  }
  // Return to the real cube and construct the same midpoint as the guide.
  await page.getByRole('button', { name: t('Фигура'), exact: true }).click();
  await page.waitForSelector('.viewport canvas');
  await page
    .locator('.toolrail')
    .getByRole('button', { name: t('Выбрать'), exact: false })
    .click();
  await page.mouse.click(855, 830);
  await page.getByRole('button', { name: t('Добавить середину'), exact: true }).click();
  await page.getByLabel(t('Что найти'), { exact: true }).selectOption({ label: t('Расстояние от точки до прямой') });
  await page.getByRole('button', { name: t('Показать поля'), exact: true }).click();
  const point = page.getByLabel(t('Добавить точку: {{0}}', [t('Точка')]), { exact: true });
  await page.locator('.slot').last().scrollIntoViewIfNeeded();
  await point.focus();
  await cropElements('task-picker', page.locator('.slot'), 10);
  await point.selectOption('M');
  await page.getByLabel(t('Добавить точку: {{0}}', [t('Прямая')]), { exact: true }).selectOption('C');
  await page.getByLabel(t('Добавить точку: {{0}}', [t('Прямая')]), { exact: true }).selectOption('C1');
  await page.getByRole('button', { name: t('Сохранить'), exact: true }).click();
  const save = page.getByRole('dialog', { name: t('Сохранить сцену'), exact: true });
  await save
    .getByRole('textbox', { name: t('Название сцены'), exact: true })
    .fill(locale === 'en' ? 'Cube: distance from an edge midpoint to a line' : 'Куб — расстояние от середины ребра до прямой');
  await cropElements('save', save, 0);
  await save.getByRole('button', { name: t('Отмена'), exact: true }).click();
  await page.getByRole('button', { name: t('Поделиться'), exact: true }).click();
  const share = page.getByRole('dialog', { name: t('Поделиться сценой'), exact: true });
  await cropElements('transfer', share.locator('.confirm__actions'), 14);
  console.log('Reference control captures complete.');
}
try {
  if (['reference', 'controls', 'view'].includes(captureMode)) {
    await captureReferences();
  } else {
    await page.goto(baseURL);
    await page.waitForSelector('.viewport canvas');
    await expect(page.locator('.viewport-labels .scene-label__name')).toHaveCount(8);
    const dismiss = page.getByRole('button', { name: t('Сразу к работе'), exact: true });
    if (await dismiss.isVisible()) await dismiss.click();
    await page.getByRole('button', { name: t('Изменить'), exact: true }).click();
    // Capture just the picker and edge field, excluding the contextual help link above.
    const template = await page.getByLabel(t('Заготовка фигуры')).boundingBox();
    const size = await page.getByLabel(t('Длина ребра'), { exact: true }).boundingBox();
    if (!template || !size) throw new Error('The cube editor is not visible');
    await capture('figure', { x: 14, y: template.y - 22, width: 344, height: size.y + size.height + 54 - (template.y - 22) });
    await page.getByRole('button', { name: new RegExp(t('К обзору')) }).click();
    await frames();
    // AB is the front lower edge in the default cube's isometric view.
    await page.mouse.click(855, 830);
    await page.getByRole('button', { name: t('Добавить середину'), exact: true }).waitFor();
    const midpointAction = await page.getByRole('button', { name: t('Добавить середину'), exact: true }).boundingBox();
    if (!midpointAction) throw new Error('The midpoint action is not visible');
    await capture('midpoint', { x: 14, y: 135, width: 344, height: midpointAction.y + midpointAction.height + 4 - 135 });
    await page.getByRole('button', { name: t('Добавить середину'), exact: true }).click();
    await capture('midpoint-result', { x: 650, y: 570, width: 630, height: 390 });
    await page.getByLabel(t('Что найти'), { exact: true }).selectOption({ label: t('Расстояние от точки до прямой') });
    await page.getByRole('button', { name: t('Показать поля'), exact: true }).click();
    await page.getByLabel(t('Добавить точку: {{0}}', [t('Точка')]), { exact: true }).selectOption('M');
    await page.getByLabel(t('Добавить точку: {{0}}', [t('Прямая')]), { exact: true }).selectOption('C');
    await page.getByLabel(t('Добавить точку: {{0}}', [t('Прямая')]), { exact: true }).selectOption('C1');
    await page.locator('.slot').first().scrollIntoViewIfNeeded();
    // The pointer rests away from the fields, so that no control of the crop shows its hover.
    await page.mouse.move(1000, 1070);
    await cropElements('task', page.locator('.slot'), 10);
    // The walkthrough card, answer and steps still hidden. A shorter window keeps the card from
    // being mostly empty paper under its few lines.
    await page.setViewportSize({ width: 1920, height: 800 });
    await page.getByRole('button', { name: t('Разбор решения'), exact: true }).click();
    const card = page.getByTestId('walkthrough');
    await card.waitFor();
    await cropElements('solution', card, 0);
    // The same card at a revealed step, in a window tall enough that nothing of it scrolls away.
    await page.setViewportSize({ width: 1920, height: 1040 });
    await page.getByRole('button', { name: t('Показать первый шаг'), exact: true }).click();
    await page.getByRole('button', { name: t('Следующий шаг'), exact: true }).click();
    await cropElements('walkthrough', card, 0);
    await page.setViewportSize({ width: 1920, height: 1080 });
    // The drawing at the last step: the line CC₁ and the perpendicular MC are highlighted.
    await page.getByRole('button', { name: t('Показать все шаги'), exact: true }).click();
    await cropElements('result', page.locator('.viewport'), 0);
  }
  console.log(`Help assets written to ${output}. Inspect every crop before use.`);
} finally {
  await browser.close();
  rmSync(temporary, { recursive: true, force: true });
}
