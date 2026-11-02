import { defaultPanelWidth } from '../src/app/panelWidth';
import {
  openMethodChoice,
  chooseDrawingTool,
  closeDrawingTools,
  drawingTools,
  openWorkPanel,
  canvas,
  drawerSettled,
  nextFrames,
  openFigureEditor,
  sceneSwitch,
  stopsOffScreen,
  tabRoute,
  waitForScene,
  openTaskFields,
  armTaskField,
  fillTaskField,
  pointLabelAnchors,
  openViewMenu,
  viewMenuButton,
  walkthroughEntry,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Layout. Checks what the module does not see: that the working drawing is not squeezed
 * to an unusable width, that the page does not turn into a long document and that
 * crossing the threshold does not change the flow abruptly.
 */

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await waitForScene(page);
  await nextFrames(page);
}

/** A visible active command must itself receive the press, above every drawing layer. */
async function expectReceivingControl(control: Locator): Promise<void> {
  await expect(control).toBeVisible();
  expect(
    await control.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }),
    `the command receives a press at its centre`,
  ).toBe(true);
}

/** The width of a flat drawing beside the figure. */
async function flatWidth(page: Page): Promise<number> {
  const box = await page.getByTestId('net').boundingBox();
  return box?.width ?? 0;
}

/** How much wider than the window the page is: 0 — there is no horizontal scroll. */
async function horizontalOverflow(page: Page): Promise<number> {
  return await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * Text noticeably wider than computed — but the same on any machine.
 *
 * Label width is set by the system font, and every machine has its own: the same words
 * on the runner measure wider than on a working laptop, and a layout that fitted
 * tightly broke where nobody saw it. Letter-spacing adds the same width
 * but predictably, so the margin is checked here and not found out in someone else's CI.
 */
const WIDE_TEXT = 'body, button, input, select, textarea { letter-spacing: 1px; }';

/** Pairs of top-bar groups that ran over each other. */
async function topbarOverlaps(page: Page): Promise<string[]> {
  return await page.evaluate(() => {
    const boxes = ['.topbar__scene', '.topbar__history', '.topbar__navigation', '.topbar__save', '.topbar__workspace']
      .map((selector) => ({ selector, box: document.querySelector(selector)?.getBoundingClientRect() }))
      .filter((group): group is { selector: string; box: DOMRect } => group.box !== undefined);

    const hits: string[] = [];
    for (let first = 0; first < boxes.length; first += 1) {
      for (let second = first + 1; second < boxes.length; second += 1) {
        const a = boxes[first].box;
        const b = boxes[second].box;
        if (a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top + 0.5 && b.bottom > a.top + 0.5) {
          hits.push(`${boxes[first].selector} × ${boxes[second].selector}`);
        }
      }
    }
    return hits;
  });
}

test('at 1280 the scene is seen first, and both drawings get a working width', async ({ page }) => {
  await open(page, 1280, 800);
  await expect(page.locator('#work-construction')).toBeVisible();
  await expect(page.locator('#work-problem')).toBeHidden();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();

  const scene = await canvas(page).boundingBox();
  expect(scene?.width ?? 0).toBeGreaterThanOrEqual(380);
  expect(await flatWidth(page)).toBeGreaterThanOrEqual(380);

  expect(await horizontalOverflow(page)).toBe(0);

  // The same with text noticeably wider than computed.
  await page.addStyleTag({ content: WIDE_TEXT });
  await nextFrames(page);
  expect(await horizontalOverflow(page), 'page with a wide font').toBe(0);
});

/*
 * The page does not become wider than the window, so a row that ran out of room has nowhere
 * to go: unless it shrinks, it runs over its neighbour and hides a button under a button. The press
 * then goes to the wrong one, and no error is visible — exactly this is checked:
 * that the top-bar groups do not intersect.
 */
test('the top bar does not hide a button under a button', async ({ page }) => {
  // Exercise both wide and laptop header groups with ordinary and expanded text.
  for (const width of [1680, 1440]) {
    await open(page, width, 1000);
    expect(await topbarOverlaps(page), `${width}px`).toEqual([]);

    await page.addStyleTag({ content: WIDE_TEXT });
    await nextFrames(page);
    expect(await topbarOverlaps(page), `${width}px, wide font`).toEqual([]);
  }
});

for (const storage of ['available', 'blocked'] as const) {
  test(`document commands remain reachable across header breakpoints with storage ${storage}`, async ({ page }) => {
    if (storage === 'blocked')
      await page.addInitScript(() => {
        Object.defineProperty(window, 'indexedDB', {
          configurable: true,
          value: {
            open() {
              throw new DOMException('blocked', 'InvalidStateError');
            },
          },
        });
      });
    await open(page, 1920, 1080);
    const topbar = page.locator('.topbar');
    // On a wide bar these stay on the bar; the narrow bar keeps only the first and the
    // rest wait in «Ещё» next to the commands that are never on the bar.
    const barCommands = ['Библиотека', 'Ещё'];
    const wideCommands = ['Сохранить', 'Поделиться', 'Справка', 'Отменить', 'Вернуть'];
    const moreCommands = ['Новая задача', 'Открыть файл…', 'Сохранить в файл…'];
    if (storage === 'blocked') await expect(topbar.getByRole('button', { name: 'Экспортировать' })).toBeVisible();
    const measure = (host: Locator, selector: string) =>
      host.locator(selector).evaluateAll((nodes) =>
        nodes.map((node) => {
          const box = node.getBoundingClientRect();
          return {
            interactive: node.matches('button, input, select'),
            text: node.textContent?.trim() || 'title',
            x: box.x,
            y: box.y,
            right: box.right,
            bottom: box.bottom,
            height: box.height,
          };
        }),
      );
    for (const wideText of [false, true]) {
      if (wideText) await page.addStyleTag({ content: WIDE_TEXT });
      for (const width of [1920, 1851, 1850, 1701, 1700, 1680, 1440, 1400, 1366, 1280, 1001, 1000, 768, 601, 600, 390]) {
        await page.setViewportSize({ width, height: 1080 });
        await nextFrames(page);
        expect(await horizontalOverflow(page), `${width}px page overflow, wide text ${wideText}`).toBe(0);
        const more = topbar.getByRole('button', { name: 'Ещё', exact: true });
        const compact = await topbar.evaluate((node) => node.classList.contains('topbar--narrow'));
        // The closed header owns its background controls. An open disclosure may cover
        // those controls, but its own active commands must remain unobscured and reachable.
        for (const command of compact ? [...barCommands, 'Сохранить'] : [...barCommands, ...wideCommands]) {
          await expect(topbar.getByRole('button', { name: command, exact: true }), `${width}px ${command}`).toBeVisible();
        }
        await expect(topbar.locator('.save-status__line')).toHaveText('Черновик');
        const items = await measure(topbar, 'button:visible, input:visible, select:visible, .save-status:visible');
        for (const [index, item] of items.entries()) {
          if (item.interactive) expect(item.height, `${width}px ${item.text}`).toBeGreaterThanOrEqual(40);
          expect(item.x, `${width}px ${item.text} left`).toBeGreaterThanOrEqual(0);
          expect(item.right, `${width}px ${item.text} right`).toBeLessThanOrEqual(width);
          for (const other of items.slice(index + 1)) {
            const overlap =
              item.right > other.x + 0.5 && other.right > item.x + 0.5 && item.bottom > other.y + 0.5 && other.bottom > item.y + 0.5;
            expect(overlap, `${width}px ${item.text} overlaps ${other.text}`).toBe(false);
          }
        }
        for (const command of await topbar.locator('button:visible, input:visible, select:visible').all()) {
          if (await command.isEnabled()) await expectReceivingControl(command);
        }
        await more.click();
        const menu = page.getByRole('group', { name: 'Дополнительные команды', exact: true });
        await expect(menu).toBeVisible();
        for (const command of compact ? [...wideCommands.filter((name) => name !== 'Сохранить'), ...moreCommands] : moreCommands) {
          await expect(menu.getByRole('button', { name: command, exact: true }), `${width}px ${command}`).toBeVisible();
        }
        const frame = (await menu.boundingBox())!;
        expect(frame.x).toBeGreaterThanOrEqual(0);
        expect(frame.y).toBeGreaterThanOrEqual(0);
        expect(frame.x + frame.width).toBeLessThanOrEqual(width);
        expect(frame.y + frame.height).toBeLessThanOrEqual(1080);
        const activeItems = await measure(menu, 'button:visible, input:visible, select:visible');
        for (const [index, item] of activeItems.entries()) {
          expect(item.height, `${width}px ${item.text}`).toBeGreaterThanOrEqual(40);
          for (const other of activeItems.slice(index + 1)) {
            const overlap =
              item.right > other.x + 0.5 && other.right > item.x + 0.5 && item.bottom > other.y + 0.5 && other.bottom > item.y + 0.5;
            expect(overlap, `${width}px menu ${item.text} overlaps ${other.text}`).toBe(false);
          }
        }
        const pageScroll = await page.evaluate(() => [scrollX, scrollY]);
        for (const command of await menu.locator('button:visible, input:visible, select:visible').all()) {
          await command.scrollIntoViewIfNeeded();
          const box = (await command.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(frame.x);
          expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
          expect(box.y).toBeGreaterThanOrEqual(frame.y);
          expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
          await expect(command).toBeInViewport({ ratio: 1 });
          if (await command.isEnabled()) await expectReceivingControl(command);
          expect(await page.evaluate(() => [scrollX, scrollY]), 'the disclosure scrolls independently').toEqual(pageScroll);
        }
        await more.click();
        await expect(menu).toBeHidden();
        if (storage === 'blocked') {
          const issue = topbar.locator('.topbar__issue');
          await expect(issue).toContainText('Экспортируйте задачу файлом');
          expect(await issue.evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true);
        }
      }
    }
  });
}

test('current document and frequent commands fit the desktop header while save stays beside its status', async ({ page }) => {
  for (const width of [1920, 1280]) {
    await open(page, width, 1080);
    const topbar = page.locator('.topbar');
    const box = async (selector: string) => (await topbar.locator(selector).boundingBox())!;
    const title = await box('.topbar__scene');
    const navigation = await box('.topbar__navigation');
    const save = await box('.topbar__save');
    const history = await box('.topbar__history');
    const workspace = await box('.topbar__workspace');
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    expect(Math.abs(title.y - navigation.y)).toBeLessThanOrEqual(4);
    expect(Math.abs(title.y - save.y)).toBeLessThanOrEqual(4);
    // Mouse desktops trade some title width for a complete single row of direct commands.
    expect(title.width).toBeGreaterThanOrEqual(width === 1280 && !coarse ? 200 : 260);
    if (width === 1920 || !coarse) {
      expect(Math.abs(title.y - history.y)).toBeLessThanOrEqual(4);
      expect(Math.abs(title.y - workspace.y)).toBeLessThanOrEqual(4);
    } else {
      expect(history.y).toBeGreaterThan(title.y + title.height);
      expect(Math.abs(history.y - workspace.y)).toBeLessThanOrEqual(4);
    }
    expect(await topbarOverlaps(page)).toEqual([]);
    expect(await horizontalOverflow(page)).toBe(0);
    for (const name of ['Сохранить', 'Отменить', 'Вернуть', 'Поделиться', 'Справка']) {
      const command = topbar.getByRole('button', { name, exact: true });
      await expect(command).toBeVisible();
      const bounds = (await command.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.height).toBeGreaterThanOrEqual(coarse ? 48 : 40);
    }
  }
});

test('narrow More supports keyboard, modal return, outside dismissal and breakpoint focus', async ({ page }) => {
  await open(page, 390, 700);
  const topbar = page.locator('.topbar');
  const trigger = topbar.getByRole('button', { name: 'Ещё', exact: true });
  const menu = page.getByRole('group', { name: 'Дополнительные команды', exact: true });
  const save = topbar.getByRole('button', { name: 'Сохранить', exact: true });
  await expect(save).toBeInViewport({ ratio: 1 });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('button', { name: 'Поделиться', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  // Save stays directly available; secondary modal commands return to More.
  await save.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(save).toBeFocused();
  for (const command of ['Поделиться', 'Справка']) {
    await trigger.click();
    await expectReceivingControl(menu.getByRole('button', { name: command, exact: true }));
    await menu.getByRole('button', { name: command, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  await trigger.click();
  await page.getByLabel('Название задачи').click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await menu.getByRole('button', { name: 'Новая задача', exact: true }).focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByLabel('Название задачи')).toBeFocused();
  await expect(topbar.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
});

test('authoring stays beside the drawing across its 900 px stacking boundary', async ({ page }) => {
  for (const width of [899, 900, 1199, 1200, 1400, 1401]) {
    await open(page, width, 900);
    await openWorkPanel(page, 'problem');
    const box = (await canvas(page).boundingBox())!;
    expect(box.y + box.height, `${width}px canvas bottom`).toBeLessThanOrEqual(900);
    await expect(page.locator('#task-data-slots')).toBeVisible();
    expect(await page.locator('.workspace').evaluate((node) => node.classList.contains('workspace--work-stacked'))).toBe(width < 900);
    const panel = (await page.locator('.work-panel').boundingBox())!;
    if (width >= 900) expect(panel.x).toBeGreaterThanOrEqual(box.x + box.width - 1);
    else expect(panel.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(await horizontalOverflow(page)).toBe(0);
  }
});

test('exactly one retained authoring body is visible and hidden bodies are inert', async ({ page }) => {
  await open(page, 1280, 800);
  for (const tab of ['construction', 'problem', 'construction'] as const) {
    await openWorkPanel(page, tab);
    await expect(page.locator(`#work-${tab}`)).toBeVisible();
    await expect(page.locator(`#work-${tab}`)).not.toHaveAttribute('inert', '');
    const hidden = page.locator(`#work-${tab === 'construction' ? 'problem' : 'construction'}`);
    await expect(hidden).toBeHidden();
    await expect(hidden).toHaveAttribute('inert', '');
    await expect(page.locator('.work-panel')).toHaveCount(1);
  }
});

test('the permanent panel has no collapse action and only its selected body enters the keyboard route', async ({ page }) => {
  await open(page, 1680, 1000);
  await expect(page.getByRole('button', { name: /^(Скрыть рабочую панель|Показать панель)$/ })).toHaveCount(0);
  for (const [tab, side] of [
    ['construction', 'left'],
    ['problem', 'right'],
  ] as const) {
    await openWorkPanel(page, tab);
    const route = await tabRoute(page);
    expect(route.filter((stop) => stop.column === side).length).toBeGreaterThan(0);
    expect(route.filter((stop) => stop.column !== null && stop.column !== side)).toEqual([]);
    expect(await stopsOffScreen(page, route)).toEqual([]);
  }
});

/*
 * Solution occupies the retained panel: adjacent from 900 px and stacked below the drawing on narrower screens. What is
 * checked is the geometry the card promises — the drawing keeps most of the width, the card
 * and its controls stand whole inside the window, nothing scrolls the page sideways, and the
 * rail keeps every tool, because nothing in the walkthrough is read-only.
 */
for (const [width, height] of [
  [1920, 1080],
  [1280, 800],
  [1200, 900],
  [1199, 900],
  [700, 900],
] as const) {
  test(`the walkthrough card takes the problem column's place at ${width}px and keeps the rail whole`, async ({ page }) => {
    await open(page, width, height);
    const tools = await (await drawingTools(page)).getByRole('button').count();
    await closeDrawingTools(page);
    await openWorkPanel(page, 'problem');
    await openTaskFields(page);
    await fillTaskField(page, 'Первая прямая', ['A', 'B']);
    await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
    await walkthroughEntry(page).click();
    const card = page.getByTestId('walkthrough');
    await expect(card, `${width}px card`).toBeVisible();
    await nextFrames(page, 4);

    const workspace = (await page.locator('.workspace').boundingBox())!;
    const scene = (await page.locator('.column--center').boundingBox())!;
    const box = (await card.boundingBox())!;
    expect(box.x, `${width}px card left`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}px card right`).toBeLessThanOrEqual(width + 0.5);
    expect(box.y + box.height, `${width}px card bottom`).toBeLessThanOrEqual(height + 0.5);
    if (width >= 900) {
      expect(box.x, `${width}px panel beside drawing`).toBeGreaterThanOrEqual(scene.x + scene.width - 1);
      expect(scene.width / workspace.width, `${width}px drawing share`).toBeGreaterThan(0.45);
      const panel = (await page.locator('.work-panel').boundingBox())!;
      const shell = await page.locator('.work-panel').evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          inset:
            parseFloat(style.borderLeftWidth) +
            parseFloat(style.borderRightWidth) +
            parseFloat(style.paddingLeft) +
            parseFloat(style.paddingRight),
          coarse: matchMedia('(pointer: coarse)').matches,
        };
      });
      expect(panel.width).toBe(defaultPanelWidth('solutionWide', width, shell.coarse));
      expect(panel.width).toBeGreaterThanOrEqual(520);
      expect(box.width).toBeCloseTo(panel.width - shell.inset, 3);
    } else {
      await expect(page.locator('.workspace')).toHaveClass(/workspace--work-stacked/);
      const header = (await page.locator('.center-tabs').boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
      expect(box.width).toBeLessThanOrEqual(width);
      expect(scene.width).toBeCloseTo(width, 0);
    }
    // The controls under the step are whole inside the window, whichever the width.
    for (const button of await card.locator('.walkthrough__nav').getByRole('button').all()) {
      await expect(button, `${width}px nav`).toBeInViewport({ ratio: 1 });
    }
    // The rail has every tool it had, and the page does not scroll sideways.
    expect(await (await drawingTools(page)).getByRole('button').count(), `${width}px rail`).toBe(tools);
    await closeDrawingTools(page);
    expect(await horizontalOverflow(page), `${width}px overflow`).toBe(0);
    await expect(page.locator('#work-problem')).toBeHidden();
    await expect(page.locator('#work-problem')).toHaveAttribute('inert', '');
    for (const name of ['Построение', 'Задача', 'Решение']) await expect(page.getByRole('tab', { name, exact: true })).toBeVisible();
  });
}

test('the capture prompt keeps its full explanation in a narrow centre', async ({ page }) => {
  await open(page, 520, 900);
  await openWorkPanel(page, 'problem');
  // Arm the explicit canonical field, then keep the drawing free while choosing it.
  await openTaskFields(page);
  await armTaskField(page, 'Первая прямая');

  const prompt = page.locator('.capture-bar');
  const copy = prompt.locator('.capture-bar__copy');
  const message = copy.locator('span');
  await expect(prompt).toBeVisible();
  await expect(message).toBeVisible();
  await expect(message).not.toHaveText('');

  const clipped = await copy.locator('strong, span').evaluateAll((elements) =>
    elements.map((element) => ({
      text: element.textContent,
      horizontal: element.scrollWidth > element.clientWidth + 1,
      vertical: element.scrollHeight > element.clientHeight + 1,
      whiteSpace: getComputedStyle(element).whiteSpace,
      textOverflow: getComputedStyle(element).textOverflow,
    })),
  );
  expect(clipped).toEqual(
    clipped.map(({ text }) => ({
      text,
      horizontal: false,
      vertical: false,
      whiteSpace: 'normal',
      textOverflow: 'clip',
    })),
  );
});

test('at the authoring boundary the drawing and the labeled Problem tab are available immediately', async ({ page }) => {
  await open(page, 899, 1100);
  const scene = (await canvas(page).boundingBox())!;
  expect(scene.y).toBeLessThan(1100 * 0.4);
  const tab = page.getByRole('tab', { name: 'Задача', exact: true });
  expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await tab.click();
  await expect(page.locator('#task-data-slots')).toBeVisible();
  expect(await canvas(page).boundingBox()).toEqual(scene);
});

test('a wide screen has one authoring panel beside the drawing and direct view controls', async ({ page }) => {
  await open(page, 1680, 1000);
  const workPanelBounds = (await page.locator('.work-panel').boundingBox())!;
  const left = (await page.locator('.column--left').boundingBox())!;
  const expected = await page.evaluate(() => (matchMedia('(pointer: coarse)').matches ? 600 : 560));
  expect(workPanelBounds.width).toBe(expected);
  const insets = await page.locator('.work-panel').evaluate((element) => {
    const style = getComputedStyle(element);
    return (
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.borderRightWidth) +
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight)
    );
  });
  // The resize gutter belongs inside the same outer panel width, beside its content.
  expect(left.width).toBeCloseTo(workPanelBounds.width - insets, 3);
  await expect(page.locator('#work-problem')).toBeHidden();
  await expect(page.locator('.work-panel')).toHaveCount(1);
  await expect(canvas(page)).toBeVisible();

  // The tab belongs to the drawing, so it begins above the canvas,
  // not above the separate tool rail.
  const viewTabs = await page.locator('.center-tabs__views').boundingBox();
  const scene = await canvas(page).boundingBox();
  expect(viewTabs!.x).toBeGreaterThanOrEqual(scene!.x);
  expect(viewTabs!.x + viewTabs!.width).toBeLessThanOrEqual(scene!.x + scene!.width);

  // The display strip fits on one line: the tabs and the camera views stand side by side,
  // not one under the other — otherwise a second row would take height from the drawing.
  // The tab itself is the measure: under a coarse pointer the touch zone is larger.
  const strip = await page.locator('.center-tabs').boundingBox();
  const active = await page.locator('.center-tabs__views .segmented__item.is-active').boundingBox();
  expect(strip!.height).toBeLessThan(active!.height * 1.6);

  // The selected view remains wholly inside the strip above the persistent question.
  expect(active!.y).toBeGreaterThanOrEqual(strip!.y);
  expect(active!.y + active!.height).toBeLessThanOrEqual(strip!.y + strip!.height);

  // The camera and the look live behind «Вид» at the right of the strip, not in the strip itself:
  // Five viewpoints and the four presets stay on one list; Fit is directly available.
  await expect(page.locator('.center-tabs__camera')).toHaveCount(0);
  await expect(viewMenuButton(page)).toBeVisible();
  const panel = await openViewMenu(page);
  await expect(page.locator('.center-tabs').getByRole('button', { name: 'Вписать фигуру', exact: true })).toBeVisible();
  for (const name of ['изометрия', 'сверху', 'снизу', 'спереди', 'сбоку']) {
    await expect(panel.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');

  // History belongs to the whole open document and stands beside its title.
  await expect(page.locator('.topbar > .topbar__history')).toHaveCount(1);
  await expect(page.locator('.topbar__document .save-status')).toHaveCount(1);
});

test('the selected drawing tab has an unambiguous accent and underline in either representation', async ({ page }) => {
  await open(page, 1680, 1000);
  const tabs = page.locator('.center-tabs__views');
  const assertSelected = async (name: string) => {
    const active = tabs.getByRole('button', { name, exact: true });
    await expect(active).toHaveAttribute('aria-pressed', 'true');
    await expect(tabs.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect
      .poll(async () =>
        active.evaluate((element) => {
          const active = getComputedStyle(element);
          const other = getComputedStyle(element.parentElement!.querySelector('[aria-pressed="false"]')!);
          return (
            active.backgroundColor !== other.backgroundColor &&
            active.color !== other.color &&
            parseFloat(active.borderBottomWidth) >= 3 &&
            active.borderBottomStyle === 'solid'
          );
        }),
      )
      .toBe(true);
    await expectReceivingControl(active);
  };
  await assertSelected('Фигура');
  await tabs.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await sceneSwitch(page, 'фигура рядом').click();
  await expect(canvas(page)).toBeHidden();
  await expect(page.getByTestId('net')).toBeVisible();
  await assertSelected('Развёртка');
});

test('changing the mode does not shift the drawing', async ({ page }) => {
  await open(page, 1400, 900);
  const before = await canvas(page).boundingBox();

  for (const mode of ['Поставить точку', 'Двигать точки', 'Выбор объектов']) {
    await chooseDrawingTool(page, mode);
    await nextFrames(page);
    const after = await canvas(page).boundingBox();
    expect(after?.y, mode).toBeCloseTo(before?.y ?? 0, 0);
  }
});

test("the Construction editor's scroll position survives retained-tab navigation", async ({ page }) => {
  // Short enough that the figure editor (its table of vertices) overflows the column.
  await open(page, 900, 800);
  await openWorkPanel(page, 'construction');
  await openFigureEditor(page);

  const scroll = page.locator('.column--left .column__scroll');
  await scroll.evaluate((node) => node.scrollTo(0, 200));
  const before = await scroll.evaluate((node) => node.scrollTop);
  expect(before).toBeGreaterThan(0);

  await openWorkPanel(page, 'problem');
  await openWorkPanel(page, 'construction');
  expect(await scroll.evaluate((node) => node.scrollTop)).toBe(before);
});

test('a template input error remains visible after leaving the construction tab', async ({ page }) => {
  await open(page, 1280, 800);
  await openWorkPanel(page, 'construction');
  await openFigureEditor(page);

  await page.getByLabel('Длина ребра', { exact: true }).fill('0');
  const exactError = 'Длина ребра: нужно положительное число';
  await expect(page.locator('.column--left .callout--error')).toHaveText(exactError);

  await openWorkPanel(page, 'problem');
  await expect(page.locator('.center-status .status--error')).toContainText(exactError);
});

test('on a tablet two drawings stack one under the other rather than split the width in half', async ({ page }) => {
  await open(page, 899, 1100);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const scene = await canvas(page).boundingBox();
  const net = await page.getByTestId('net').boundingBox();
  expect(scene).not.toBeNull();
  expect(net).not.toBeNull();
  // Both panels get the full width of the centre, not half of it each.
  expect(scene!.width).toBeGreaterThanOrEqual(380);
  expect(net!.width).toBeGreaterThanOrEqual(380);
});

test('a very narrow centre gets one drawing, and the “figure alongside” setting is kept', async ({ page }) => {
  // A phone: the centre lacks the width even for a stack of two drawings.
  await open(page, 359, 1000);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  // Even a stack lacks the width: the drawing chosen by the ribbon remains.
  await expect(page.getByTestId('net')).toBeVisible();
  await expect(page.locator('.center-views__note')).toBeVisible();
  await expect(canvas(page)).toBeHidden();

  // The setting itself is untouched — on a wide screen the figure returns.
  await page.setViewportSize({ width: 1680, height: 1000 });
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('net')).toBeVisible();
});

/**
 * Layers over the canvas.
 *
 * Vertex labels are drawn by CSS2DRenderer, and it sets the order among them by its own
 * `z-index` on each label — the larger, the nearer the point is to the camera. While the labels'
 * layer had no stacking context of its own, these numbers leaked out and, for a figure
 * with a dozen vertices, overrode everything that lies over the drawing: the «Оформление» list
 * read as «пун[C]иром».
 *
 * A pointer cannot catch this — labels do not accept it, and `elementFromPoint`
 * skips them regardless of what is drawn on top. So for the time of the check
 * the labels are made tangible: pointer hit-testing goes in the same order as
 * drawing, and "who is on top" becomes a question with an answer.
 */
test('vertex labels do not break through what lies over the drawing', async ({ page }) => {
  await open(page, 1680, 1000);
  await page.addStyleTag({
    content: '.viewport-labels, .viewport-labels > div { pointer-events: auto !important; }',
  });

  await openViewMenu(page);

  const pierced = await page.evaluate(() => {
    const box = document.querySelector('.popover__panel')!.getBoundingClientRect();
    const found = new Set<string>();
    for (let y = box.top + 4; y < box.bottom - 4; y += 6) {
      for (let x = box.left + 4; x < box.right - 4; x += 6) {
        const top = document.elementFromPoint(x, y);
        if (top?.closest('.viewport-labels')) found.add(top.textContent?.trim() ?? '?');
      }
    }
    return [...found];
  });
  expect(pierced, 'labels over the «Вид» list').toEqual([]);
});

/**
 * The floating groups «+ − вписать» and the label toggles stand at the corners of the drawing —
 * where the labels of the extreme vertices land. «Вписать» promises to show the
 * whole drawing, while a label under the button reads as «B(B₁» without the closing parenthesis.
 *
 * Checked by sweeping: the drawing's proportions change with both the blank and the base, and
 * the former fit set aside a margin of fractions of the drawing size and matched the screen
 * size of the buttons only with lucky window proportions.
 */
test("the drawing's floating buttons do not cover its labels", async ({ page }) => {
  const covered = async (panel: '.net-panel' | '.proj-panel'): Promise<string[]> =>
    await page.evaluate((selector) => {
      const root = document.querySelector(selector);
      const svg = root?.querySelector('svg');
      if (!svg) return [];
      const groups = [...root!.querySelectorAll('.overlay-group')]
        .map((group) => ({ text: group.textContent?.trim().slice(0, 20) ?? '', box: group.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 1 && box.height > 1);
      const hits = new Set<string>();
      for (const label of svg.querySelectorAll('text')) {
        const at = label.getBoundingClientRect();
        if (at.width === 0) continue;
        for (const group of groups) {
          if (at.right > group.box.left && at.left < group.box.right && at.bottom > group.box.top && at.top < group.box.bottom) {
            hits.add(`«${label.textContent}» under «${group.text}»`);
          }
        }
      }
      return [...hits];
    }, panel);

  for (const [width, height] of [
    [1680, 1000],
    [1366, 768],
  ]) {
    await open(page, width, height);
    for (const [tab, panel] of [
      ['Развёртка', '.net-panel'],
      ['Проекция', '.proj-panel'],
    ] as const) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await expect(page.locator(`${panel} svg`)).toBeVisible();
      await nextFrames(page);
      expect(await covered(panel), `${width}px, ${tab}`).toEqual([]);
    }

    // Changing the base changes the drawing's proportions: the fit must survive each one.
    const base = page.getByLabel('Относительно чего строить чертёж');
    for (const option of await base.locator('option').allTextContents()) {
      await base.selectOption({ label: option });
      await nextFrames(page);
      expect(await covered('.proj-panel'), `${width}px, base «${option}»`).toEqual([]);
    }

    // And a repeated «вписать» after a manual zoom returns exactly the same order.
    const controls = page.locator('.proj-panel .canvas-overlay--top .overlay-group').last();
    await controls.getByRole('button', { name: 'Приблизить чертёж' }).click();
    await controls.getByRole('button', { name: 'вписать' }).click();
    await nextFrames(page);
    expect(await covered('.proj-panel'), `${width}px, after «вписать»`).toEqual([]);
  }
});

/**
 * On a narrow screen the columns become overlay drawers and cover the edge of the drawing.
 * The grab strip was centred on the whole central area and went under the drawer
 * together with the «Остановить выбор» button: leaving the pick was left only to the Esc key.
 */
test('the capture strip remains reachable through compatible work-panel navigation', async ({ page }) => {
  await open(page, 1366, 768);
  await openWorkPanel(page, 'problem');
  await armTaskField(page, 'Первая прямая');

  const stop = page.locator('.capture-bar').getByRole('button', { name: 'Остановить выбор' });
  await expect(stop).toBeVisible();

  /** What ends up under the pointer in the middle of the button — the button itself or the drawer over it. */
  const reachable = async (): Promise<boolean> =>
    await stop.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });

  await expect.poll(reachable, { message: 'the «Остановить выбор» button is reachable from under the task panel' }).toBe(true);

  // Compatible navigation to Construction keeps the explicit question capture reachable.
  await openWorkPanel(page, 'construction');
  await expect.poll(reachable, { message: 'the «Остановить выбор» button is reachable from under the construction panel' }).toBe(true);
});

/**
 * Drawing actions remain separate targets across the adjacent/stacking boundary.
 */
test('the annotations and view buttons keep clear of the drawing tabs and the task drawer', async ({ page }) => {
  await open(page, 1100, 800);
  const rect = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('an element of the header strip has no box');
    return box;
  };
  const meets = (a: { x: number; y: number; width: number; height: number }, b: typeof a): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  // Sweep both sides of the authoring boundary and ordinary laptop/desktop widths.
  for (const width of [760, 820, 900, 1000, 1100, 1199, 1400, 1680]) {
    await page.setViewportSize({ width, height: 800 });
    await openWorkPanel(page, 'problem');
    await drawerSettled(page.locator('.work-panel'));

    const actions = page.locator('.center-tabs__actions .btn, .center-tabs__actions button');
    await expect.poll(async () => await actions.count(), { message: `the header buttons exist at ${width}` }).toBeGreaterThanOrEqual(2);
    const buttons = await actions.all();
    const tabs = await page.locator('.center-tabs__views .segmented__item').all();
    const drawer = await rect(page.locator('.work-panel'));
    for (const button of buttons) {
      const box = await rect(button);
      const name = (await button.textContent())?.trim() ?? '?';
      expect(box.height, `«${name}» is at least 40 px tall at ${width}`).toBeGreaterThanOrEqual(40 - 0.5);
      for (const tab of tabs) {
        expect(meets(box, await rect(tab)), `«${name}» does not sit on the tab «${(await tab.textContent())?.trim()}» at ${width}`).toBe(
          false,
        );
      }
      // At the wide width the task column is a column beside the centre, which the check also covers.
      expect(meets(box, drawer), `«${name}» is not under the task drawer at ${width}`).toBe(false);
    }
  }
});

/**
 * Real tool controls retain complete labels in either the row or its explicit disclosure.
 */
test('tool labels remain whole words and fit their real row or disclosure targets', async ({ page }) => {
  await open(page, 1680, 1000);

  const controls = await drawingTools(page);
  expect(await controls.locator('.tool').count()).toBeGreaterThanOrEqual(4);

  /** Places where a new line began not after a space — that is, the word is torn. */
  const brokenWords = async (): Promise<string[]> =>
    await controls.locator('.tool__label').evaluateAll((labels) =>
      labels.flatMap((label) => {
        const text = label.textContent ?? '';
        const node = label.firstChild;
        if (!node) return [];
        const range = document.createRange();
        const problems: string[] = [];
        let previousTop: number | null = null;
        for (let at = 0; at < text.length; at += 1) {
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          const box = range.getBoundingClientRect();
          if (box.width === 0 && box.height === 0) continue;
          if (previousTop !== null && box.top > previousTop + 1 && !/\s/.test(text[at - 1] ?? '')) {
            problems.push(`«${text}» torn before «${text.slice(at, at + 4)}»`);
          }
          previousTop = box.top;
        }
        return problems;
      }),
    );

  expect(await brokenWords()).toEqual([]);

  for (const tool of await controls.locator('.tool').all()) {
    await tool.scrollIntoViewIfNeeded();
    await expect(tool).toBeInViewport({ ratio: 1 });
    await expect(tool.locator('.tool__label')).not.toHaveText('');
  }
  const clipped = await controls
    .locator('.tool__label')
    .evaluateAll((labels) => labels.filter((label) => label.scrollWidth > label.clientWidth + 1).map((label) => label.textContent ?? ''));
  expect(clipped).toEqual([]);
  const rail = page.locator('.toolrail');
  expect(await rail.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);

  /*
   * And the ban on a break inside a word itself. The check above is genuine, but not every machine can see
   * a tear: a browser can hyphenate by syllables only with a language
   * dictionary, and a headless build usually has none, so `hyphens: auto` simply does
   * nothing there. Yet the defect lives exactly on the machines where the dictionary exists — so
   * the rule is also asked directly.
   */
  const hyphenation = await controls
    .locator('.tool__label, .tool')
    .evaluateAll((nodes) => [...new Set(nodes.map((node) => getComputedStyle(node).hyphens))]);
  expect(hyphenation, 'hyphenation in a tool label').toEqual(['manual']);
  await closeDrawingTools(page);
});

/**
 * Vertex names that ended up outside the drawing, together with the name each one carries.
 *
 * The labels live in their own layer over the canvas and are placed after projection, so
 * this is the same thing the teacher sees: a name outside the canvas box is a name that is
 * not on the drawing at all.
 */
async function namesOutsideCanvas(page: Page): Promise<string[]> {
  return await page.evaluate(() => {
    const surface = document.querySelector('.viewport canvas');
    if (!surface) return ['the scene canvas is missing'];
    const frame = surface.getBoundingClientRect();
    const outside: string[] = [];
    for (const label of document.querySelectorAll<HTMLElement>('.viewport-labels [data-point-label]')) {
      const box = label.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      const name = label.querySelector('.scene-label__name')?.textContent ?? '?';
      if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5 || box.top < frame.top - 0.5 || box.bottom > frame.bottom + 0.5) {
        outside.push(name);
      }
    }
    return outside;
  });
}

/** Figure extent uses stable point-label anchors, independently of screen-space offsets. */
async function figureSpread(page: Page): Promise<number> {
  const points = await pointLabelAnchors(page);
  if (points.length < 2) return 0;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/**
 * A panel that narrows under the figure must keep showing the whole figure.
 *
 * The camera holds its vertical angle and derives the horizontal one from the shape of the
 * container. So the drawing kept its height on screen and lost its sides whenever the panel
 * became narrower: opening a flat drawing beside the figure — which is what the three
 * companion tabs do by default — pushed half of the vertex names of a plain cube outside
 * the panel, and the teacher had to press «вписать» to see the figure they had just built.
 *
 * The sweep runs over window sizes and over every companion drawing, because the defect
 * lived in the proportion rather than in one panel: it hides at the width its author
 * happened to try.
 */
test('the figure stays whole when a flat drawing takes half the panel', async ({ page }) => {
  // Wide windows are where the pair stands side by side and the 3D panel loses its
  // width; narrower ones stack the drawings and take height away instead. The frame has
  // to survive both, so the sweep covers both.
  for (const [width, height] of [
    [1920, 1080],
    [2560, 1440],
    [1680, 1000],
    [1280, 800],
  ]) {
    await open(page, width, height);
    expect(await namesOutsideCanvas(page), `${width}×${height}, the figure alone`).toEqual([]);

    for (const tab of ['Развёртка', 'Проекция', 'Набросок']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await expect(canvas(page)).toBeVisible();
      await nextFrames(page);
      await expect.poll(() => namesOutsideCanvas(page), { message: `${width}×${height}, «${tab}» beside the figure` }).toEqual([]);
    }

    // And the window itself: the same narrowing arrives from a resized browser window.
    await page.getByRole('button', { name: 'Фигура', exact: true }).click();
    await page.setViewportSize({ width: 900, height });
    await nextFrames(page);
    await expect.poll(() => namesOutsideCanvas(page), { message: 'the window narrowed to 900 px' }).toEqual([]);
  }
});

/**
 * Reframing keeps the reach of the camera, not the default view.
 *
 * A teacher who has zoomed in on a corner is working; a panel that changes width must not
 * throw that work away and return the figure to its opening isometry. So the same panel
 * width has to give back the same picture after a round trip through another width — and
 * a picture zoomed in stays zoomed in.
 */
test('a panel that comes back to its width comes back to the same picture', async ({ page }) => {
  await open(page, 1920, 1080);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(canvas(page)).toBeVisible();
  await nextFrames(page);
  const fitted = await figureSpread(page);
  expect(fitted).toBeGreaterThan(0);

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  // The dolly is damped: it eases over frames, so the zoomed size is what it settles on.
  await expect.poll(() => figureSpread(page), { message: 'the zoom taken with the wheel' }).toBeGreaterThan(fitted * 1.2);
  await nextFrames(page, 40);
  const zoomed = await figureSpread(page);

  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await nextFrames(page, 10);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(canvas(page)).toBeVisible();
  await nextFrames(page, 10);

  const returned = await figureSpread(page);
  expect(returned, 'the zoom survived the reshaping').toBeGreaterThan(fitted * 1.2);
  expect(Math.abs(returned - zoomed), 'the frame came back the same').toBeLessThan(zoomed * 0.02);
});

/**
 * The «Вид» list carries five viewpoints, Fit stands directly in the header, and the strip that
 * holds its button must not wrap onto a second line and take that height from the drawing.
 * Every command is a target for a hand at a board, and none is cut by the edge of the list.
 * Wider letters stand in for the system font, which differs on every machine.
 */
for (const width of [1366, 1920]) {
  test(`every camera command stays whole in the «Вид» list at ${width}`, async ({ page }) => {
    await open(page, width, width === 1366 ? 768 : 1080);
    await page.addStyleTag({ content: WIDE_TEXT });
    await nextFrames(page);

    const header = page.locator('.center-tabs');
    const strip = (await header.boundingBox())!;
    // The header may wrap at the actual drawing width; each whole command remains reachable.
    for (const command of await header.getByRole('button').all()) {
      await command.scrollIntoViewIfNeeded();
      const box = (await command.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(40);
      expect(box.x).toBeGreaterThanOrEqual(strip.x);
      expect(box.x + box.width).toBeLessThanOrEqual(strip.x + strip.width);
      expect(box.y).toBeGreaterThanOrEqual(strip.y);
      expect(box.y + box.height).toBeLessThanOrEqual(strip.y + strip.height);
      await expect(command).toBeInViewport({ ratio: 1 });
      if (await command.isEnabled()) await expectReceivingControl(command);
    }

    const panel = await openViewMenu(page);
    const row = panel.locator('.view-menu__views');
    await expect(row.getByRole('button')).toHaveCount(5);
    const fit = page.locator('.center-tabs').getByRole('button', { name: 'Вписать фигуру', exact: true });
    await expect(fit).toBeVisible();
    expect((await fit.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    const clipped = await row.locator('button').evaluateAll((buttons) => {
      const group = buttons[0].closest('.view-menu__views')!.getBoundingClientRect();
      return buttons
        .filter((button) => {
          const box = button.getBoundingClientRect();
          return box.width < 1 || box.left < group.left - 0.5 || box.right > group.right + 0.5;
        })
        .map((button) => button.textContent ?? '?');
    });
    expect(clipped, 'words cut off by the edge of the list').toEqual([]);
    for (const command of await row.getByRole('button').all()) await expectReceivingControl(command);
    const heights = await row
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().height)));
    expect(
      heights.every((height) => height >= 40),
      `button heights: ${heights.join(', ')}`,
    ).toBe(true);
    const frame = (await panel.boundingBox())!;
    expect(frame.x, 'list left edge').toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width, 'list right edge').toBeLessThanOrEqual(width);
    expect(frame.y + frame.height, 'list bottom edge').toBeLessThanOrEqual(page.viewportSize()!.height);
  });
}

test('every method and the local solution action are reachable without scrolling the document', async ({ page }) => {
  await open(page, 1680, 1000);
  await openTaskFields(page);
  const solve = walkthroughEntry(page);
  for (const height of [720, 900, 1080]) {
    await page.setViewportSize({ width: 1680, height });
    await openMethodChoice(page);
    const methods = page.locator('#work-problem .method-option');
    expect(await methods.count()).toBeGreaterThan(0);
    for (const method of await methods.all()) {
      await method.evaluate((element) => {
        const scroll = element.closest<HTMLElement>('.column__scroll');
        if (!scroll) throw new Error('Method choice must belong to the authoring scroll container');
        const bounds = element.getBoundingClientRect();
        const frame = scroll.getBoundingClientRect();
        scroll.scrollBy({
          top: bounds.top + bounds.height / 2 - (frame.top + scroll.clientTop + scroll.clientHeight / 2),
          behavior: 'instant',
        });
      });
      await expect(method).toBeInViewport({ ratio: 1 });
      await expect
        .poll(
          () =>
            method.evaluate((element) => {
              const scroll = element.closest<HTMLElement>('.column__scroll');
              if (!scroll) throw new Error('Method choice must belong to the authoring scroll container');
              const bounds = element.getBoundingClientRect();
              const frame = scroll.getBoundingClientRect();
              const left = frame.left + scroll.clientLeft;
              const top = frame.top + scroll.clientTop;
              return (
                bounds.left >= left &&
                bounds.right <= left + scroll.clientWidth &&
                bounds.top >= top &&
                bounds.bottom <= top + scroll.clientHeight
              );
            }),
          'the complete method border fits inside the authoring scroll viewport',
        )
        .toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
      await method.click({ trial: true });
    }
    await solve.scrollIntoViewIfNeeded();
    await expect(solve).toBeInViewport({ ratio: 1 });
    const methodBox = (await page.locator('#work-problem .solution-method').boundingBox())!;
    const solveBox = (await solve.boundingBox())!;
    expect(solveBox.y).toBeGreaterThanOrEqual(methodBox.y + methodBox.height);
    expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
    expect((await page.locator('.topbar').boundingBox())!.y).toBeGreaterThanOrEqual(0);
  }
});

/**
 * Printing lays the page out at the paper's width, and the layout reacts to a window that is not
 * there. The browser's own print dialog cannot be driven here, so its sequence is replayed: the
 * events, the narrow layout and the return.
 */
async function printSequence(page: Page, width: number, height: number): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.setViewportSize({ width: 800, height: 1100 });
  await nextFrames(page);
  await page.setViewportSize({ width, height });
  await nextFrames(page);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await nextFrames(page);
}

test('printing preserves the selected authoring tab and real narrowing stacks the mounted panel', async ({ page }) => {
  await open(page, 1680, 1000);
  await openWorkPanel(page, 'problem');
  await printSequence(page, 1680, 1000);
  await expect(page.locator('#work-problem')).toBeVisible();
  await expect(page.locator('#work-problem')).not.toHaveAttribute('inert', '');
  await expect(page.locator('#work-construction')).toHaveAttribute('inert', '');
  await page.setViewportSize({ width: 899, height: 900 });
  await expect(page.locator('.workspace')).toHaveClass(/workspace--work-stacked/);
  await expect(page.locator('#work-problem')).toBeVisible();
});

test('printing preserves the permanent panel and its selected tab', async ({ page }) => {
  await open(page, 1680, 1000);
  await openWorkPanel(page, 'problem');
  await printSequence(page, 1680, 1000);
  await expect(page.locator('.work-panel')).toBeVisible();
  await expect(page.locator('#work-problem')).toBeVisible();
  await expect(page.locator('#work-construction')).toBeHidden();
});

test('paired drawings follow the available drawing width at both layout boundaries', async ({ page }) => {
  await open(page, 1680, 1000);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  for (const target of [359, 360, 779, 780]) {
    await page.setViewportSize({ width: 1680, height: 1000 });
    const handle = page.getByRole('separator');
    await handle.focus();
    await page.keyboard.press('Home');
    const rail = (await page.locator('.drawing-tools').boundingBox())!.width;
    const panel = (await page.locator('.work-panel').boundingBox())!.width;
    await page.setViewportSize({ width: Math.round(target + rail + (target >= 779 ? panel : 0)), height: 1000 });
    await nextFrames(page);
    const surface = page.locator('.drawing-surface');
    const width = (await surface.boundingBox())!.width;
    if (Math.abs(width - target) > 0.5) {
      const viewport = page.viewportSize()!;
      await page.setViewportSize({ width: Math.round(viewport.width + target - width), height: viewport.height });
      await nextFrames(page);
    }
    expect((await surface.boundingBox())!.width).toBeCloseTo(target, 0);
    const net = (await page.getByTestId('net').boundingBox())!;
    if (target < 360) {
      await expect(canvas(page)).toBeHidden();
      await expect(page.locator('.center-views__note')).toBeVisible();
    } else {
      await expect(canvas(page)).toBeVisible();
      const scene = (await canvas(page).boundingBox())!;
      if (target < 780) {
        expect(net.y).toBeGreaterThanOrEqual(scene.y + scene.height - 1);
        expect(net.width).toBeCloseTo(scene.width, 0);
      } else {
        expect(net.x).toBeGreaterThanOrEqual(scene.x + scene.width - 1);
        expect(net.y).toBeCloseTo(scene.y, 0);
      }
    }
    expect(await horizontalOverflow(page)).toBe(0);
  }
});
