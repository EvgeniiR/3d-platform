import { existsSync, readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';
import { ON_FACE_SNAPPED, SPOT, clickScene, openObjectCatalog, pointDefs, waitForScene } from './helpers';

/**
 * Упакованная страница обязана работать так же, как обычная, и главное —
 * открываться двойным кликом, то есть по file://, без сервера и интернета.
 * Это единственная проверка самораспаковки: в модуле её не сделать.
 */

const PLAIN = resolve('dist/index.html');
const PACKED = resolve('dist/app.html');

test.describe('упакованная страница', () => {
  test.skip(!existsSync(PACKED), 'нет dist/app.html — соберите проект');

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
