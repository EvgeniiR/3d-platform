import { expect, type Page } from '@playwright/test';
import { nextFrames } from './helpers';

/**
 * Walking the fixed introduction, for the specs that need to be somewhere inside it.
 *
 * Two of them start their own subject downstream of the lesson — the taskbook chapter,
 * the layout of the instruction over a flat view — and both would otherwise keep their own
 * copy of the route. One copy also means one place to change when a chapter is added.
 */
export const practiceGuide = (page: Page) => page.getByRole('region', { name: 'Практическое знакомство' });
export const practiceTool = (page: Page, name: string) => page.locator(`.tool[aria-label^="${name}"]`);

const press = (page: Page, name: string, touch: boolean) => touch
  ? page.getByRole('button', { name, exact: true }).tap()
  : page.getByRole('button', { name, exact: true }).click();
const useTool = async (page: Page, name: string, touch: boolean) => {
  const tool = practiceTool(page, name);
  if (touch) await tool.tap(); else await tool.click();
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

/**
 * Press whatever the lesson has ringed on the drawing — a vertex, or the middle of a line.
 *
 * `expected` is the object the ring must be on before the press. The ring travels between
 * objects within one step, so a press aimed at where it used to be is a race; naming the
 * object waits for the move and, in passing, asserts that the lesson marks what it says.
 */
export async function targetPoint(page: Page, touch = false, expected?: string | RegExp): Promise<void> {
  const marker = page.locator('.practice-point-target');
  await expect(marker).toBeVisible();
  if (expected) await expect(marker).toHaveAttribute('data-point', expected);
  await nextFrames(page, 2);
  await expectCardFits(page);
  const box = (await marker.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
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
export async function buildSection(page: Page, touch = false): Promise<void> {
  await useTool(page, 'Выбрать —', touch);
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '3');
  await expectCardFits(page);
  await targetPoint(page, touch, 'l:B:B1');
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
  await targetPoint(page, touch, /^l:A:/);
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
  await targetPoint(page, touch, /^l:A:/);
  await expectCardFits(page);
  await press(page, 'Построить сечение через эту прямую и точку…', touch);
  await targetPoint(page, touch, 'p:D1');
  await expect(practiceGuide(page)).toHaveAttribute('data-phase', '10');
}
