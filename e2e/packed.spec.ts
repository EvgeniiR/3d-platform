import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';
import { ON_FACE_SNAPPED, SPOT, clickScene, openObjectCatalog, pointDefs, waitForScene } from './helpers';

/**
 * Упакованная страница обязана работать так же, как обычная, и главное —
 * открываться двойным кликом, то есть по file://, без сервера и интернета.
 * Это единственная проверка самораспаковки: в модуле её не сделать.
 */

const BUILD_DIR = process.env.E2E_BUILD_DIR || 'dist';
const PLAIN = resolve(BUILD_DIR, 'index.html');
const PACKED = resolve(BUILD_DIR, 'app.html');

test.describe('упакованная страница', () => {
  test('весит заметно меньше и не показывает исходников', () => {
    const packed = statSync(PACKED).size;
    const plain = statSync(PLAIN).size;
    expect(packed).toBeLessThan(plain * 0.75);

    // В файле не должно остаться читаемого кода: ни исходных имён, ни разметки стилей.
    const text = readFileSync(PACKED, 'utf8');
    expect(text).not.toContain('toolrail');
    expect(text).not.toContain('WebGLRenderer');
    expect(text).toContain('DecompressionStream');
  });

  test('распаковывается и работает по file://', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.goto(pathToFileURL(PACKED).href);

    // Сцена собралась — значит, распаковка прошла и модуль исполнился.
    await waitForScene(page);
    expect(errors).toEqual([]);

    // Заглушка загрузки убрана, стили применились.
    await expect(page.locator('#loading')).toHaveCount(0);
    await expect(page.locator('.toolrail')).toBeVisible();

    // И интерактив живой: точка ставится щелчком по грани.
    await openObjectCatalog(page);
    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await clickScene(page, SPOT.faceFree);
    await expect(pointDefs(page)).toHaveText([ON_FACE_SNAPPED]);
  });
});

for (const width of [1366, 1680]) {
  for (const storageBlocked of [false, true]) {
    test(`packed first visit offers guidance at ${width}px with storage ${storageBlocked ? 'blocked' : 'available'}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      if (storageBlocked) {
        await page.addInitScript(() => {
          IDBFactory.prototype.open = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
        });
      }
      await page.goto(pathToFileURL(PACKED).href);
      await waitForScene(page, false);
      const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
      await expect(welcome).toBeVisible();
      if (storageBlocked) await expect(page.locator('.save-status__detail')).toHaveText('не записано на устройстве');
      await welcome.getByRole('button', { name: 'Начать знакомство', exact: true }).click();
      const guide = page.getByRole('region', { name: 'Практическое знакомство' });
      await expect(guide).toBeVisible();
      await expect(guide).toHaveAttribute('data-phase', '0');
      await expect(welcome).toHaveCount(0);
      await page.getByRole('button', { name: 'Вернуться к работе', exact: true }).click();
      await expect(guide).toHaveCount(0);
      await page.reload();
      await waitForScene(page, false);
      await expect(welcome).toHaveCount(0);
      await expect(guide).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
    });
  }
}
