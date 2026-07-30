import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Общие приёмы работы со страницей. Главное здесь — щелчки по сцене:
 * координаты задаются долями от размера канваса, чтобы не зависеть от разрешения.
 */

/** Точки на грани куба в изометрии — доли ширины и высоты канваса. */
export const SPOT = {
  /** Левая грань, в стороне от вершин, середин рёбер и центра. */
  faceFree: [0.32, 0.62],
  /** Левая грань, другое место — чтобы получилась вторая точка. */
  faceFreeOther: [0.29, 0.5],
  /** Ещё одно место на левой грани. */
  faceThird: [0.36, 0.56],
  /** Правая грань. */
  rightFace: [0.62, 0.55],
} as const;

/**
 * Точное место щелчка зависит от кадра камеры и размера окна, поэтому проверяется
 * форма результата: точка на грани с параметрами, кратными четверти.
 * После сокращения дроби знаменатель бывает только 1, 2 или 4.
 */
export const ON_FACE_SNAPPED = /^на грани [A-Z0-9]+, u = -?\d+(\/[24])?, v = -?\d+(\/[24])?$/;

/** То же, но с приближёнными значениями — так выглядит выключенная привязка. */
export const ON_FACE_FREE = /^на грани [A-Z0-9]+, u = -?\d+\.\d+, v = -?\d+\.\d+$/;

export function canvas(page: Page): Locator {
  return page.locator('.viewport canvas');
}

/** Переключатель под сценой: щёлкать нужно по подписи, сам чекбокс скрыт оформлением. */
export function sceneSwitch(page: Page, label: string): Locator {
  return page.locator('label.switch').filter({ hasText: label });
}

/** Щелчок по сцене в долях от размеров канваса. */
export async function clickScene(page: Page, [fx, fy]: readonly [number, number]): Promise<void> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  // Состояние обновляется синхронно, но кадр рисуется в requestAnimationFrame.
  await page.waitForTimeout(120);
}

/**
 * Раздел «Дополнительные точки» свёрнут, пока точек нет: defaultOpen вычисляется
 * один раз при монтировании. Поэтому раскрываем не щелчком вслепую, а по состоянию.
 */
export async function openExtraPoints(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Дополнительные точки' });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Описания дополнительных точек — по ним видно, каким способом задана каждая. */
export function pointDefs(page: Page): Locator {
  return page.getByTestId('point-def');
}

/** Ждём, пока сцена соберётся: канвас есть и вершины куба посчитаны. */
export async function waitForScene(page: Page): Promise<void> {
  await expect(canvas(page)).toBeVisible();
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
}

export async function addPointByCoords(page: Page, x: string, y: string, z: string): Promise<void> {
  await page.getByLabel('Способ задания точки').selectOption('coords');
  await page.getByLabel('Координата x новой точки').fill(x);
  await page.getByLabel('Координата y новой точки').fill(y);
  await page.getByLabel('Координата z новой точки').fill(z);
  await page.getByRole('button', { name: 'Добавить точку' }).click();
}
