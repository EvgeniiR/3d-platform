import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** The press of the project: a finger on the board, the mouse at the PC. */
export async function press(target: Locator): Promise<void> {
  if (test.info().project.name === 'board') await target.tap();
  else await target.click();
}

export interface Hand {
  down(x: number, y: number): Promise<void>;
  move(x: number, y: number): Promise<void>;
  up(): Promise<void>;
}

/** The hand of the project: a finger on the board, led through CDP as Playwright can only tap, and the mouse at the PC. */
export async function handOf(page: Page): Promise<Hand> {
  if (test.info().project.name !== 'board') {
    return {
      down: async (x, y) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
      },
      move: (x, y) => page.mouse.move(x, y),
      up: () => page.mouse.up(),
    };
  }
  const cdp = await page.context().newCDPSession(page);
  const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point) => ({ ...point, id: 1 })) });
  };
  return { down: (x, y) => send('touchStart', [{ x, y }]), move: (x, y) => send('touchMove', [{ x, y }]), up: () => send('touchEnd', []) };
}

export async function loadedScripts(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name).pathname)
      .filter((path) => path.endsWith('.js')),
  );
}

/** The text can overflow a fixed band even when scroll dimensions report that it fits. */
export async function expectDiagramCaptionsToFit(page: Page): Promise<void> {
  const cropped = await page.locator('.present').evaluate((room) => {
    const title = room.querySelector('.present__title')!;
    const titleBox = title.getBoundingClientRect();
    const rail = room.querySelector('.present__rail')!;
    const railBox = rail.getBoundingClientRect();
    const railStyle = getComputedStyle(rail);
    const textOutside = (elements: NodeListOf<Element>, left: number, right: number, bottom: number) =>
      [...elements].flatMap((element) => {
        const style = getComputedStyle(element);
        if (!element.textContent?.trim() || element.closest('[hidden]') || Number(style.opacity) < 0.05) return [];
        const range = document.createRange();
        range.selectNodeContents(element);
        const outside = [...range.getClientRects()].some((ink) => ink.bottom > bottom + 2 || ink.right > right + 2 || ink.left < left - 2);
        return outside ? [element.textContent] : [];
      });
    return {
      title: textOutside(
        title.querySelectorAll('.present__part, .present__question, .present__answer'),
        titleBox.left,
        titleBox.right,
        titleBox.bottom,
      ),
      rail: textOutside(
        rail.querySelectorAll('.present__condition, .present__column-title, .present__row-name, .present__diagram-reading'),
        railBox.left + parseFloat(railStyle.paddingLeft),
        railBox.right - parseFloat(railStyle.paddingRight),
        /auto|scroll/.test(railStyle.overflowY) ? Infinity : railBox.bottom,
      ),
    };
  });
  expect(cropped).toEqual({ title: [], rail: [] });
}

export async function dragDiagramHandle(page: Page, handle: Locator, dx: number, dy: number): Promise<void> {
  const centre = async () => {
    const bounds = (await handle.boundingBox())!;
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  };
  const at = await centre();
  const hand = await handOf(page);
  await hand.down(at.x, at.y);
  await hand.move(at.x + dx, at.y + dy);
  await expect
    .poll(async () => {
      const current = await centre();
      return Math.hypot(current.x - at.x, current.y - at.y);
    })
    .toBeGreaterThan(5);
  await hand.up();
  await expect(page.locator('.present__diagram-handle--held')).toHaveCount(0);
}
