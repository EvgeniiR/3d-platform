import {
  chooseDrawingTool,
  nextFrames,
} from './helpers';
import { expect, type Page } from '@playwright/test';

/**
 * Walking the fixed introduction, for the specs that need to be somewhere inside it.
 *
 * Two of them start their own subject downstream of the lesson — the taskbook chapter,
 * the layout of the instruction over a flat view — and both would otherwise keep their own
 * copy of the route. One copy also means one place to change when a chapter is added.
 */
const practiceGuide = (page: Page) => page.getByRole('region', { name: 'Практическое знакомство' });

const press = (page: Page, name: string, touch: boolean) =>
  touch ? page.getByRole('button', { name, exact: true }).tap() : page.getByRole('button', { name, exact: true }).click();
const useTool = async (page: Page, name: string, touch: boolean) => {
  await chooseDrawingTool(page, name, { tap: touch });
};

/**
 * The instruction card shows its whole instruction.
 *
 * The card's height is fixed by the row it stands in, and its text is not: a sentence one
 * line too long is simply cut off, and the teacher loses the half of the step that says
 * what to press. Two of the lesson's cards were clipped at 768 px and nobody noticed,
 * because the layout spec measured one step of the chapter and the rest were never
 * measured at all. So the measurement travels with the walk: every press the lesson asks
 * for is a state some spec walks through, and each of them is checked where it stands.
 */
export async function expectCardFits(page: Page): Promise<void> {
  const report = await page.locator('.practice-guide').evaluate((card) => {
    // Only the step's own instruction. The card that ends the lesson is a long summary and
    // is allowed to scroll; an instruction a teacher has to scroll to read is not.
    const text = card.querySelector('.practice-callout');
    if (!text) return null;
    const inside = text.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    return {
      over: Math.max(0, inside.bottom - box.bottom) + Math.max(0, box.top - inside.top),
      step: text.getAttribute('data-subaction') ?? 'шаг',
    };
  });
  if (!report) return;
  // A pixel of rounding is not a clipped sentence.
  expect(report.over, `the card «${report.step}» does not fit at ${page.viewportSize()?.width} px`).toBeLessThanOrEqual(1);
}

/** Selects the current named object without performing the construction the lesson asks next. */
async function selectNamedObject(page: Page, touch: boolean): Promise<void> {
  const guide = practiceGuide(page);
  const phase = await guide.getAttribute('data-phase');
  expect(['3', '7', '9']).toContain(phase);
  const line = phase === '3' ? 'BB₁' : 'AM';
  const action = phase === '3' ? 'midpoint' : phase === '7' ? 'intersect-lines' : 'section-pair';
  const button = guide.getByRole('button', { name: `Выбрать ${line} по имени`, exact: true });
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(button).toBeInViewport({ ratio: 1 });
  const minimum = touch ? 48 : 40;
  const bounds = (await button.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(minimum);
  expect(bounds.height).toBeGreaterThanOrEqual(minimum);
  await expectCardFits(page);
  const names = page.locator('.scene-panel:visible .viewport-labels [data-point-label] .scene-label__name');
  const before = await names.allTextContents();
  expect(before.length).toBeGreaterThanOrEqual(8);
  if (touch) await button.tap();
  else await button.click();
  await expect(guide).toHaveAttribute('data-phase', phase!);
  await expect(page.locator('.practice-callout')).toHaveAttribute('data-subaction', `${phase}:${action}:`);
  await expect(button).toHaveCount(0);
  await expect(names).toHaveText(before);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  const inspector = page.locator('.object-inspector:visible');
  await expect(inspector).toHaveAttribute('data-inspects', phase === '3' ? 'edge' : 'segment');
  await expect(inspector.locator('.context-panel__head strong')).toHaveText(
    phase === '3' ? 'Ребро BB₁' : phase === '7' ? 'Отрезок AM' : 'Прямая AM',
  );
  const nextAction = inspector.locator(`[data-practice-target="${action}"]`);
  await expect(nextAction).toBeVisible();
  await expect(nextAction).toBeEnabled();
  await expect(nextAction).toBeFocused();
}

/**
 * Press the lesson's verified drawing target — a vertex or a pickable position on a line.
 *
 * `expected` is the object the ring must be on before the press. The ring travels between
 * objects within one step, so a press aimed at where it used to be is a race; naming the
 * object waits for the move and, in passing, asserts that the lesson marks what it says.
 */
export async function targetPoint(page: Page, touch = false, expected?: string | RegExp): Promise<void> {
  const marker = page.locator('.practice-point-target');
  // The named button is always available at object waits; let the verified ring settle before choosing it.
  await nextFrames(page, 3);
  const phase = await practiceGuide(page).getAttribute('data-phase');
  const named = practiceGuide(page).locator('[data-practice-target="name-object"]');
  if (['3', '7', '9'].includes(phase ?? '') && (await named.isVisible()) && !(await marker.isVisible())) {
    await expect(marker).toBeHidden();
    await selectNamedObject(page, touch);
    return;
  }
  await expect(marker).toBeVisible();
  if (expected) await expect(marker).toHaveAttribute('data-point', expected);
  await nextFrames(page, 2);
  await expectCardFits(page);
  const box = (await marker.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/**
 * The chapters that build a section: the midpoint of an edge and the cut through it, the
 * figure laid out flat and folded back with both segments on it, the trace of the cutting
 * plane on the plane of the top face, the trace line drawn from a vertex to that point, and
 * the section itself, which lands on that line.
 *
 * Two of the constructions are over two objects, and a browser is the only place that
 * can answer whether they are reachable the way the lesson describes them — press the
 * object on the drawing, press the action in its properties, then press the second object.
 * It begins where the drawing chapter leaves off, with the segment tool still in hand.
 */
export async function buildSection(page: Page, touch = false, objectRoute: 'drawing' | 'name' = 'drawing'): Promise<void> {
  const objectTarget = (expected: string | RegExp) =>
    objectRoute === 'name' ? selectNamedObject(page, touch) : targetPoint(page, touch, expected);
  await useTool(page, 'Выбрать —', touch);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '3');
  await expectCardFits(page);
  await objectTarget('l:B:B1');
  await expectCardFits(page);
  await press(page, 'Добавить середину', touch);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '4');
  await expectCardFits(page);
  await useTool(page, 'Построить отрезок', touch);
  await targetPoint(page, touch, 'p:A');
  await targetPoint(page, touch, /^p:(?!A$)/);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '5');
  await expectCardFits(page);
  await useTool(page, 'Разложить фигуру на плоскость', touch);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '6');
  await expectCardFits(page);
  await useTool(page, 'Сложить фигуру обратно', touch);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '7');
  await expectCardFits(page);
  await useTool(page, 'Выбрать —', touch);
  await objectTarget(/^l:A:/);
  await expectCardFits(page);
  await press(page, 'Построить точку пересечения с другой прямой…', touch);
  await targetPoint(page, touch, 'l:A1:B1');
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '8');
  // The trace line itself: drawn, so that the section can be seen landing on it.
  await expectCardFits(page);
  await useTool(page, 'Построить отрезок', touch);
  await targetPoint(page, touch, 'p:D1');
  await targetPoint(page, touch, /^p:(?!D1$)/);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '9');
  await expectCardFits(page);
  await useTool(page, 'Выбрать —', touch);
  await objectTarget(/^l:A:/);
  await expectCardFits(page);
  await press(page, 'Построить сечение через эту прямую и точку…', touch);
  await targetPoint(page, touch, 'p:D1');
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '10');
}
