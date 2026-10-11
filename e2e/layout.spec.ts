import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  canvas,
  drawerSettled,
  nextFrames,
  openFigureEditor,
  sceneSwitch,
  stopsOffScreen,
  tabRoute,
  waitForScene,
  openTaskFields,
  pointLabelAnchors,
} from './helpers';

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

/** The width of a flat drawing beside the figure. */
async function flatWidth(page: Page): Promise<number> {
  const box = await page.getByTestId('net').boundingBox();
  return box?.width ?? 0;
}

/** How much wider than the window the page is: 0 — there is no horizontal scroll. */
async function horizontalOverflow(page: Page): Promise<number> {
  return await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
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
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();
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
  // 1680 is a PC workplace, 1440 a laptop: here the platform's name is still on screen,
  // and the row is tightest. Below 1400 the name is removed, and from 1180 the row wraps.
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
    if (storage === 'blocked') await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { configurable: true, value: { open() { throw new DOMException('blocked', 'InvalidStateError'); } } });
    });
    await open(page, 1920, 1080);
    const topbar = page.locator('.topbar');
    const commands = ['Новая задача', 'Библиотека', 'Сохранить', 'Поделиться', 'Режим показа', 'Справка', 'Отменить', 'Вернуть'];
    if (storage === 'blocked') await expect(topbar.getByRole('button', { name: 'Экспортировать' })).toBeVisible();
    for (const wideText of [false, true]) {
      if (wideText) await page.addStyleTag({ content: WIDE_TEXT });
      for (const width of [1920, 1851, 1850, 1701, 1700, 1680, 1440, 1400, 1366, 1280, 1001, 1000, 768, 601, 600, 390]) {
        await page.setViewportSize({ width, height: 1080 });
        await nextFrames(page);
        expect(await horizontalOverflow(page), `${width}px page overflow, wide text ${wideText}`).toBe(0);
        const actions = topbar.getByRole('button', { name: 'Действия', exact: true });
        const compact = await actions.isVisible();
        if (compact) await actions.click();
        for (const command of commands) await expect(topbar.getByRole('button', { name: command, exact: true })).toBeVisible();
        await expect(topbar.locator('.save-status__line')).toHaveText('Черновик');
        const items = await topbar.locator('button:visible, input:visible, select:visible, .save-status:visible').evaluateAll((nodes) => nodes.map((node) => {
          const box = node.getBoundingClientRect();
          return { interactive: node.matches('button, input, select'), text: node.textContent?.trim() || 'title', x: box.x, y: box.y, right: box.right, bottom: box.bottom, height: box.height };
        }));
        for (const [index, item] of items.entries()) {
          if (item.interactive) expect(item.height, `${width}px ${item.text}`).toBeGreaterThanOrEqual(40);
          expect(item.x, `${width}px ${item.text} left`).toBeGreaterThanOrEqual(0);
          expect(item.right, `${width}px ${item.text} right`).toBeLessThanOrEqual(width);
          for (const other of items.slice(index + 1)) {
            const overlap = item.right > other.x + 0.5 && other.right > item.x + 0.5 && item.bottom > other.y + 0.5 && other.bottom > item.y + 0.5;
            expect(overlap, `${width}px ${item.text} overlaps ${other.text}`).toBe(false);
          }
        }
        if (compact) await actions.click();
        if (storage === 'blocked') {
          const issue = topbar.locator('.topbar__issue');
          await expect(issue).toContainText('Экспортируйте задачу файлом');
          expect(await issue.evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true);
        }
      }
    }
  });
}

test('current document owns the first row and save stays beside its status', async ({ page }) => {
  for (const width of [1920, 1280]) {
    await open(page, width, 1080);
    const topbar = page.locator('.topbar');
    const box = async (selector: string) => (await topbar.locator(selector).boundingBox())!;
    const title = await box('.topbar__scene');
    const navigation = await box('.topbar__navigation');
    const save = await box('.topbar__save');
    const history = await box('.topbar__history');
    const workspace = await box('.topbar__workspace');
    expect(Math.abs(title.y - navigation.y)).toBeLessThanOrEqual(4);
    expect(Math.abs(title.y - save.y)).toBeLessThanOrEqual(4);
    expect(title.width).toBeGreaterThanOrEqual(260);
    if (width === 1920) expect(Math.abs(title.y - workspace.y)).toBeLessThanOrEqual(4);
    else {
      expect(history.y).toBeGreaterThan(title.y + title.height);
      expect(Math.abs(history.y - workspace.y)).toBeLessThanOrEqual(4);
    }
  }
});

test('narrow Actions supports keyboard, modal return, outside dismissal and breakpoint focus', async ({ page }) => {
  await open(page, 390, 700);
  const topbar = page.locator('.topbar');
  const trigger = topbar.getByRole('button', { name: 'Действия', exact: true });
  await expect(topbar.getByRole('button', { name: 'Сохранить', exact: true })).toBeHidden();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(topbar.getByRole('button', { name: 'Новая задача', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  for (const command of ['Сохранить', 'Поделиться', 'Справка']) {
    await trigger.click();
    await topbar.getByRole('button', { name: command, exact: true }).click();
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
  await topbar.getByRole('button', { name: 'Новая задача', exact: true }).focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByLabel('Название задачи')).toBeFocused();
  await expect(topbar.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
});

test('the 1400 threshold does not change the flow abruptly', async ({ page }) => {
  for (const width of [1401, 1400]) {
    await open(page, width, 800);
    // The scene is in place and fits whole into the first screen — on both sides of the threshold.
    const box = await canvas(page).boundingBox();
    expect(box, `${width}px`).not.toBeNull();
    expect(box!.y + box!.height, `${width}px`).toBeLessThanOrEqual(800);
    // The statement is available, and has not moved off to the second thousand pixels.
    await expect(page.getByRole('button', { name: 'Решить' })).toBeVisible();
  }
});

test('in the compact workspace only one side panel is open', async ({ page }) => {
  await open(page, 1280, 800);
  const tabs = page.locator('.workspace__tabs');

  await tabs.getByRole('button', { name: 'Построение' }).click();
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();

  await tabs.getByRole('button', { name: 'Задача и решение' }).click();
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).toBeInViewport();
});

/*
 * A compact drawer slides past the edge when it closes and keeps its contents mounted.
 * What cannot be seen must not be reachable either: the route that Tab walks stays on
 * the screen with both drawers closed, and takes in a drawer again once it is open.
 */
test('closed compact drawers are out of the keyboard route and an open one is in it', async ({ page }) => {
  await open(page, 1280, 800);
  const tabs = page.locator('.workspace__tabs');
  const figure = tabs.getByRole('button', { name: 'Построение', exact: true });
  const task = tabs.getByRole('button', { name: 'Задача и решение', exact: true });
  await expect(figure).toHaveAttribute('aria-expanded', 'false');
  await expect(task).toHaveAttribute('aria-expanded', 'false');

  const closed = await tabRoute(page);
  expect(await stopsOffScreen(page, closed)).toEqual([]);
  expect(closed.filter((stop) => stop.column !== null).map((stop) => stop.label)).toEqual([]);

  for (const [toggle, side, collapse] of [
    [figure, 'left', 'Скрыть колонку «Построение»'],
    [task, 'right', 'Скрыть колонку «Задача и решение»'],
  ] as const) {
    await toggle.click();
    await drawerSettled(page.locator(`.column--${side}`));
    const route = await tabRoute(page);
    expect(route.filter((stop) => stop.column === side).map((stop) => stop.label), side).toContain(collapse);
    expect(route.filter((stop) => stop.column !== null && stop.column !== side).map((stop) => stop.label), side).toEqual([]);
    expect(await stopsOffScreen(page, route), side).toEqual([]);

    // Closing the drawer from inside hands the keyboard back to the button that opens it.
    await page.getByRole('button', { name: collapse }).focus();
    await page.keyboard.press('Enter');
    await expect(toggle, side).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle, side).toBeFocused();
  }
});

test('a wide column folded from inside hands the keyboard to its stub', async ({ page }) => {
  await open(page, 1680, 1000);
  await page.getByRole('button', { name: 'Скрыть колонку «Построение»' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.column--left')).toBeHidden();
  await expect(page.locator('.column-stub--left')).toBeFocused();
  // And back: the stub vanishes as the column stands, so the keyboard lands on the
  // column's own «Скрыть» instead of dropping to the page.
  await page.keyboard.press('Enter');
  await expect(page.locator('.column--left')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Скрыть колонку «Построение»' })).toBeFocused();

  await page.getByRole('button', { name: 'Скрыть колонку «Задача и решение»' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.column-stub--right')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Скрыть колонку «Задача и решение»' })).toBeFocused();
});

test('presentation gives the scene the workspace and keeps read-only inspection and an explicit exit', async ({ page }) => {
  await open(page, 1680, 1000);
  await page.getByRole('button', { name: 'Режим показа' }).click();

  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  // Construction is forbidden in a presentation, so the construction tools are not there
  // at all: a greyed-out button is a control that can do nothing, and «Выбрать» without
  // them stops being a choice. «Разложить» stays: showing the net changes no lesson.
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' })).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' })).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' })).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбрать' })).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Разложить' })).toBeEnabled();
  const scene = await canvas(page).boundingBox();
  expect(scene?.width ?? 0).toBeGreaterThan(1400);

  await page.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.column--right')).toBeInViewport();
  await expect(page.getByLabel('Что найти')).toHaveCount(0);
  await expect(page.locator('.task-summary')).toBeVisible();
  await expect(page.locator('.statement-editor')).toHaveCount(0);

  await page.getByRole('button', { name: 'Построение', exact: true }).click();
  const overview = page.locator('.column--left .figure-overview');
  await expect(overview).toBeVisible();
  // What the overview leaves out in a presentation is checked in `presentation.spec.ts`.
  await expect(overview.getByRole('button', { name: 'Все объекты' })).toBeEnabled();
  await overview.getByRole('button', { name: 'Все объекты' }).click();
  const catalog = page.locator('[data-figure-route="catalog"]');
  await expect(catalog).toBeVisible();
  await expect(catalog.getByTestId('visibility-toggle')).toHaveCount(0);
  const vertices = catalog.locator('[data-catalog-group="vertices"]');
  await vertices.locator('.catalog-group__toggle').click();
  await vertices.locator('.object-row').first().click();
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-read-only', 'true');
  await expect(inspector.locator('input, select, textarea')).toHaveCount(0);
  // Actions over several objects are a construction route, so a presentation shows
  // neither their group nor any button that would open one.
  await expect(inspector.locator('[data-action-group="several"]')).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: /^(Построить|Найти|Провести) / })).toHaveCount(0);
  await inspector.getByRole('button', { name: 'Показать размеры' }).click();
  await expect(inspector.getByRole('button', { name: 'Скрыть размеры' })).toBeVisible();

  await page.getByRole('button', { name: 'Задача и решение', exact: true }).click();

  // The drawer overlays the drawing by design, but whatever the drawing puts in its top
  // corners must stay in the remaining canvas strip instead of under that drawer.
  const coveredTopGroups = await page.evaluate(() => {
    const panel = document.querySelector('.column--right')?.getBoundingClientRect();
    if (!panel) return ['right panel is missing'];
    return [...document.querySelectorAll<HTMLElement>('.scene-panel .canvas-overlay--top .overlay-group')]
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden';
      })
      .map((element) => ({ label: element.textContent?.trim() || element.className, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.left < panel.right && box.right > panel.left && box.top < panel.bottom && box.bottom > panel.top)
      .map(({ label }) => label);
  });
  expect(coveredTopGroups).toEqual([]);

  // The corner is empty until a point is under the pointer, so the guarantee is checked
  // on the strip itself: the row where that readout appears ends before the drawer does.
  const strip = await page.evaluate(() => {
    const overlay = document.querySelector('.scene-panel .canvas-overlay--top');
    const panel = document.querySelector('.column--right');
    if (!overlay || !panel) return null;
    const box = overlay.getBoundingClientRect();
    const padding = getComputedStyle(overlay);
    return {
      usableRight: box.right - parseFloat(padding.paddingRight),
      usableLeft: box.left + parseFloat(padding.paddingLeft),
      drawerLeft: panel.getBoundingClientRect().left,
    };
  });
  expect(strip).not.toBeNull();
  expect(strip!.usableRight).toBeLessThanOrEqual(strip!.drawerLeft);
  expect(strip!.usableRight - strip!.usableLeft).toBeGreaterThan(200);

  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(page.locator('.column--left')).toBeVisible();
  await expect(page.locator('.column--right')).toBeVisible();
});

/*
 * The rail during a presentation. What is checked is exactly what it was trimmed for: not
 * one control that can do nothing — and the drawing does not move, because the layout
 * holds the rail's width regardless of what stands in it.
 */
test('the rail drops what it cannot do in a presentation but keeps its width', async ({ page }) => {
  const box = async (selector: string) => {
    const value = await page.locator(selector).boundingBox();
    expect(value).not.toBeNull();
    return { x: Math.round(value!.x), y: Math.round(value!.y), width: Math.round(value!.width), height: Math.round(value!.height) };
  };

  for (const [width, height] of [[1680, 1000], [1366, 768]] as const) {
    await open(page, width, height);
    const railBefore = await box('.toolrail');
    const canvasBefore = await box('.viewport canvas');

    await page.getByRole('button', { name: 'Режим показа' }).click();
    await nextFrames(page);

    const rail = page.locator('.toolrail');
    await expect(rail.getByRole('button', { name: 'Разложить' })).toBeEnabled();
    // One button in the whole rail, and it works.
    await expect(rail.getByRole('button')).toHaveCount(1);
    expect((await box('.toolrail')).width, `${width}px rail width in presentation`).toBe(railBefore.width);

    // The view tabs stay aligned to the drawing: they are measured off the rail's width.
    const tabs = await box('.center-tabs__views');
    const stage = await box('.viewport canvas');
    expect(Math.abs(tabs.x - stage.x), `${width}px tabs over the drawing`).toBeLessThanOrEqual(2);

    await page.getByRole('button', { name: 'Завершить показ' }).click();
    await nextFrames(page);
    expect(await box('.toolrail'), `${width}px rail after the presentation`).toEqual(railBefore);
    expect(await box('.viewport canvas'), `${width}px drawing after the presentation`).toEqual(canvasBefore);
  }
});

test('presentation task drawer keeps camera and drawing fit controls in the visible strip', async ({ page }, testInfo) => {
  type Box = { x: number; y: number; width: number; height: number };
  const overlap = (first: Box, second: Box) => (
    first.x < second.x + second.width
    && first.x + first.width > second.x
    && first.y < second.y + second.height
    && first.y + first.height > second.y
  );
  const expectSameBox = (before: Box | null, after: Box | null, label: string) => {
    expect(before, `${label} before opening the drawer`).not.toBeNull();
    expect(after, `${label} after opening the drawer`).not.toBeNull();
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(after![key], `${label} ${key}`).toBeCloseTo(before![key], 1);
    }
  };
  const labelPositions = () => page.locator('.viewport-labels .scene-label__name').evaluateAll((labels) => (
    labels.slice(0, 4).map((label) => {
      const box = label.parentElement?.getBoundingClientRect();
      return { text: label.textContent, x: box?.x ?? 0, y: box?.y ?? 0 };
    })
  ));
  const expectOutsideDrawer = async (selector: string, drawer: Box, label: string) => {
    const controls = page.locator(selector);
    expect(await controls.count(), label).toBeGreaterThan(0);
    for (let index = 0; index < await controls.count(); index += 1) {
      const box = await controls.nth(index).boundingBox();
      expect(box, `${label} ${index}`).not.toBeNull();
      expect(
        overlap(box!, drawer),
        `${label} ${index} intersects the task drawer: control=${JSON.stringify(box)}, drawer=${JSON.stringify(drawer)}`,
      ).toBe(false);
      expect(box!.x, `${label} ${index} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${label} ${index} right edge`).toBeLessThanOrEqual(
        (await page.viewportSize())?.width ?? 0,
      );
    }
  };

  for (const width of [1680, 900]) {
    await open(page, width, width === 1680 ? 1000 : 1100);
    await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
    await page.getByRole('button', { name: 'Режим показа' }).click();
    await nextFrames(page);

    const sceneBefore = await canvas(page).boundingBox();
    const netBefore = await page.getByTestId('net').boundingBox();
    const labelsBefore = await labelPositions();

    await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение' }).click();
    await expect(page.locator('.column--right')).toBeInViewport();
    // The drawer has a short transform transition. Wait for its stated final edge rather
    // than measuring a machine-dependent intermediate frame.
    await expect.poll(async () => {
      const [drawerBox, workspaceBox] = await Promise.all([
        page.locator('.column--right').boundingBox(),
        page.locator('.workspace').boundingBox(),
      ]);
      if (!drawerBox || !workspaceBox) return Number.POSITIVE_INFINITY;
      return Math.abs(
        drawerBox.x + drawerBox.width - (workspaceBox.x + workspaceBox.width - 12),
      );
    }).toBeLessThanOrEqual(1);
    await nextFrames(page);

    const drawer = await page.locator('.column--right').boundingBox();
    expect(drawer).not.toBeNull();
    expectSameBox(sceneBefore, await canvas(page).boundingBox(), `${width}px scene canvas`);
    expectSameBox(netBefore, await page.getByTestId('net').boundingBox(), `${width}px net drawing`);
    // The scene's camera here is the untouched automatic frame, which follows the drawer
    // (`AutoFrame`); that it stays put once the teacher has moved it is checked in solution-panel.spec.ts.
    expect(await labelPositions()).toHaveLength(labelsBefore.length);
    await expectOutsideDrawer(
      '.center-tabs__camera :is(.btn, .center-tabs__camera-select):visible',
      drawer!,
      `${width}px camera control`,
    );
    await expectOutsideDrawer(
      '.net-panel .canvas-overlay--top .overlay-group:last-child .btn',
      drawer!,
      `${width}px net control`,
    );
    await expectOutsideDrawer(
      '.net-panel .net-control-group .switch',
      drawer!,
      `${width}px net length control`,
    );

    await page.getByRole('button', { name: 'Проекция', exact: true }).click();
    await expect(page.getByTestId('projection')).toBeVisible();
    await expectOutsideDrawer(
      '.proj-panel .canvas-overlay--top .overlay-group:last-child .btn',
      drawer!,
      `${width}px projection control`,
    );
    await expectOutsideDrawer(
      '.proj-panel .canvas-overlay--bottom .overlay-group:last-child .switch',
      drawer!,
      `${width}px projection length control`,
    );

    await testInfo.attach(`presentation-task-drawer-${width}`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }
});

test('the capture prompt keeps its full explanation in a narrow centre', async ({ page }) => {
  await open(page, 520, 900);
  const taskTab = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение' });
  await taskTab.click();
  // The statement names both fields, so the rows are folded: open them to click the row
  // itself rather than its place in the text.
  await openTaskFields(page);
  await page.locator('.slot__select').first().click();
  await taskTab.click();

  const prompt = page.locator('.capture-bar');
  const copy = prompt.locator('.capture-bar__copy');
  const message = copy.locator('span');
  await expect(prompt).toBeVisible();
  await expect(message).toBeVisible();
  await expect(message).not.toHaveText('');

  const clipped = await copy.locator('strong, span').evaluateAll((elements) => elements.map((element) => ({
    text: element.textContent,
    horizontal: element.scrollWidth > element.clientWidth + 1,
    vertical: element.scrollHeight > element.clientHeight + 1,
    whiteSpace: getComputedStyle(element).whiteSpace,
    textOverflow: getComputedStyle(element).textOverflow,
  })));
  expect(clipped).toEqual(clipped.map(({ text }) => ({
    text,
    horizontal: false,
    vertical: false,
    whiteSpace: 'normal',
    textOverflow: 'clip',
  })));
});

test('on a tablet the scene is visible at once, and the task opens with one press', async ({ page }) => {
  await open(page, 900, 1100);

  const scene = await canvas(page).boundingBox();
  expect(scene).not.toBeNull();
  // The scene begins in the top third of the screen: under a coarse pointer the toolbar
  // is taller, and a hard number would mean nothing here.
  expect(scene!.y).toBeLessThan(1100 * 0.4);

  // The task panel is collapsed off the edge by default and opens by a tab.
  const tab = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение' });
  const box = await tab.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);

  await tab.click();
  await expect(page.getByRole('button', { name: 'Решить' })).toBeVisible();
});

test('on a wide screen there are three columns and the left one is exactly 348 px', async ({ page }) => {
  await open(page, 1680, 1000);
  const left = await page.locator('.column--left').boundingBox();
  expect(left?.width).toBe(348);
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(canvas(page)).toBeVisible();

  // The tab belongs to the drawing, so it begins above the canvas,
  // not above the separate tool rail.
  const viewTabs = await page.locator('.center-tabs__views').boundingBox();
  const scene = await canvas(page).boundingBox();
  expect(Math.abs((viewTabs?.x ?? 0) - (scene?.x ?? 0))).toBeLessThanOrEqual(2);

  // The display strip fits on one line: the tabs and the camera views stand side by side,
  // not one under the other — otherwise a second row would take height from the drawing.
  // The tab itself is the measure: under a coarse pointer the touch zone is larger.
  const strip = await page.locator('.center-tabs').boundingBox();
  const active = await page.locator('.center-tabs__views .segmented__item.is-active').boundingBox();
  expect(strip!.height).toBeLessThan(active!.height * 1.6);

  // The selected tab reaches the bottom of the strip: it continues into the drawing.
  expect(Math.abs(active!.y + active!.height - (strip!.y + strip!.height))).toBeLessThanOrEqual(1);

  // There is no label over the views, but the group stays named for the screen reader.
  await expect(page.getByRole('group', { name: 'Вид камеры' })).toHaveCount(1);

  // The fourth drawing tab leaves the full row of camera words in its compact form at
  // this width. All commands remain visibly reachable without hover or a keyboard.
  const camera = page.getByRole('combobox', { name: 'Вид камеры' });
  await expect(camera).toBeVisible();
  // Five viewpoints, «вписать» and the name of the list itself.
  await expect(camera.locator('option')).toHaveCount(7);
  await expect(camera.locator('option'))
    .toContainText(['Вид камеры…', 'изометрия', 'сверху', 'снизу', 'спереди', 'сбоку', 'вписать']);

  // Presentation mode removes the chrome entirely, so it stands in the top bar beside
  // the other actions over the window, not in the strip over the canvas.
  await expect(page.locator('.topbar__workspace').getByRole('button', { name: 'Режим показа' })).toBeVisible();
  await expect(page.locator('.center-tabs').getByRole('button', { name: 'Режим показа' })).toHaveCount(0);

  // History belongs to the whole open document and stands beside its title.
  await expect(page.locator('.topbar > .topbar__history')).toHaveCount(1);
  await expect(page.locator('.topbar__document .save-status')).toHaveCount(1);
});

test('the selected tab merges with the drawing under it', async ({ page }) => {
  await open(page, 1680, 1000);
  const colour = (selector: string) =>
    page.locator(selector).evaluate((node) => getComputedStyle(node).backgroundColor);
  const tab = '.center-tabs__views .segmented__item.is-active';

  // Under the strip is the 3D scene — a tab of its colour, not white.
  expect(await colour(tab)).toBe(await colour('.viewport'));

  // The figure is removed, under the strip is a white flat drawing — the tab is white.
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await sceneSwitch(page, 'фигура рядом').click();
  await expect(canvas(page)).toBeHidden();
  expect(await colour(tab)).toBe(await colour('.net-panel'));
});

test('changing the mode does not shift the drawing', async ({ page }) => {
  await open(page, 1400, 900);
  const before = await canvas(page).boundingBox();

  for (const mode of ['Поставить точку', 'Двигать точки', 'Выбор объектов']) {
    await page.locator('.toolrail').getByRole('button', { name: mode }).click();
    await nextFrames(page);
    const after = await canvas(page).boundingBox();
    expect(after?.y, mode).toBeCloseTo(before?.y ?? 0, 0);
  }
});

test("the column's scroll position survives collapsing", async ({ page }) => {
  // Short enough that the figure editor (its table of vertices) overflows the column.
  await open(page, 900, 800);
  const tab = page.locator('.workspace__tabs').getByRole('button', { name: 'Построение' });
  await tab.click();
  await openFigureEditor(page);

  const scroll = page.locator('.column--left .column__scroll');
  await scroll.evaluate((node) => node.scrollTo(0, 200));
  const before = await scroll.evaluate((node) => node.scrollTop);
  expect(before).toBeGreaterThan(0);

  await tab.click();
  await tab.click();
  expect(await scroll.evaluate((node) => node.scrollTop)).toBe(before);
});

test('a template input error remains visible after closing the figure drawer', async ({ page }) => {
  await open(page, 1280, 800);
  const tab = page.locator('.workspace__tabs').getByRole('button', { name: 'Построение' });
  await tab.click();
  await openFigureEditor(page);

  await page.getByLabel('Длина ребра').fill('0');
  const exactError = 'Длина ребра: нужно положительное число';
  await expect(page.locator('.column--left .callout--error')).toHaveText(exactError);

  await tab.click();
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.center-status .status--error')).toContainText(exactError);
});

test('on a tablet two drawings stack one under the other rather than split the width in half', async ({ page }) => {
  await open(page, 900, 1100);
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
  await open(page, 360, 1000);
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

  await page.locator('.center-status').getByRole('button', { name: 'Оформление' }).click();
  const panel = page.locator('.popover__panel');
  await expect(panel).toBeVisible();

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
  expect(pierced, 'labels over the «Оформление» list').toEqual([]);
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
          if (at.right > group.box.left && at.left < group.box.right
            && at.bottom > group.box.top && at.top < group.box.bottom) {
            hits.add(`«${label.textContent}» under «${group.text}»`);
          }
        }
      }
      return [...hits];
    }, panel);

  for (const [width, height] of [[1680, 1000], [1366, 768]]) {
    await open(page, width, height);
    for (const [tab, panel] of [['Развёртка', '.net-panel'], ['Проекция', '.proj-panel']] as const) {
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
test('the grab strip stays in the part of the drawing that the drawer left', async ({ page }) => {
  await open(page, 1366, 768);
  const tabs = page.locator('.workspace__tabs');
  await tabs.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  await page.getByRole('button', { name: 'Выбрать на чертеже' }).first().click();

  const stop = page.locator('.capture-bar').getByRole('button', { name: 'Остановить выбор' });
  await expect(stop).toBeVisible();

  /** What ends up under the pointer in the middle of the button — the button itself or the drawer over it. */
  const reachable = async (): Promise<boolean> => await stop.evaluate((button) => {
    const box = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  });

  await expect.poll(reachable, { message: 'the «Остановить выбор» button is reachable from under the task panel' }).toBe(true);

  // The same with the left drawer: it comes from the other side and covers the other edge.
  await tabs.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await tabs.getByRole('button', { name: 'Построение', exact: true }).click();
  await expect.poll(reachable, { message: 'the «Остановить выбор» button is reachable from under the construction panel' }).toBe(true);
});

/**
 * A tool label wraps between words. `hyphens: auto` tore it in the middle of a
 * word — «Разло-жить» — and this was visible only with a mouse: under a coarse pointer
 * the rail is wider, and the word fitted whole.
 *
 * A word's width depends on the system font, and every machine has its own, so
 * a break inside a word is checked not by a label happening not to fit, but by
 * a deliberately narrowed rail: at such a width no font fits.
 */
test('tool labels wrap between words and are not clipped', async ({ page }) => {
  await open(page, 1680, 1000);

  /** Places where a new line began not after a space — that is, the word is torn. */
  const brokenWords = async (): Promise<string[]> =>
    await page.locator('.toolrail .tool__label').evaluateAll((labels) => labels.flatMap((label) => {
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
    }));

  expect(await brokenWords()).toEqual([]);

  // Two-word labels in this case do wrap, rather than squeeze into one line.
  const lines = await page.locator('.toolrail .tool__label').evaluateAll((labels) => labels.map((label) => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return { text: label.textContent, lines: [...range.getClientRects()].filter((box) => box.width > 0).length };
  }));
  expect(lines.filter(({ text }) => (text ?? '').includes(' ')).map(({ lines: count }) => count >= 2))
    .toEqual(lines.filter(({ text }) => (text ?? '').includes(' ')).map(() => true));

  // A label fits in width: the rail scrolls only vertically, and a word
  // that did not fit would be cut off.
  const clipped = await page.locator('.toolrail .tool__label').evaluateAll((labels) => labels
    .filter((label) => label.scrollWidth > label.clientWidth + 1)
    .map((label) => label.textContent ?? ''));
  expect(clipped).toEqual([]);
  const rail = page.locator('.toolrail');
  expect(await rail.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);

  /*
   * And the ban on a break inside a word itself. The check above is genuine, but not every machine can see
   * a tear: a browser can hyphenate by syllables only with a language
   * dictionary, and a headless build usually has none, so `hyphens: auto` simply does
   * nothing there. Yet the defect lives exactly on the machines where the dictionary exists — so
   * the rule is also asked directly.
   */
  const hyphenation = await page.locator('.toolrail .tool__label, .toolrail .tool')
    .evaluateAll((nodes) => [...new Set(nodes.map((node) => getComputedStyle(node).hyphens))]);
  expect(hyphenation, 'hyphenation in a tool label').toEqual(['manual']);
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
      if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5
        || box.top < frame.top - 0.5 || box.bottom > frame.bottom + 0.5) {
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
  for (const [width, height] of [[1920, 1080], [2560, 1440], [1680, 1000], [1280, 800]]) {
    await open(page, width, height);
    expect(await namesOutsideCanvas(page), `${width}×${height}, the figure alone`).toEqual([]);

    for (const tab of ['Развёртка', 'Проекция', 'Набросок']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await expect(canvas(page)).toBeVisible();
      await nextFrames(page);
      await expect.poll(
        () => namesOutsideCanvas(page),
        { message: `${width}×${height}, «${tab}» beside the figure` },
      ).toEqual([]);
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
  await expect.poll(() => figureSpread(page), { message: 'the zoom taken with the wheel' })
    .toBeGreaterThan(fitted * 1.2);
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
 * The camera group grew a sixth command with the view from below.
 *
 * The group is drawn in two forms: a row of words where the centre column is wide enough
 * for them, and one native «Вид камеры…» list where it is not. Both have to carry every
 * command whole — the row must not lose its last word behind the clipped edge of the
 * group, and the strip must not wrap onto a second line and take that height from the
 * drawing. Wider letters stand in for the system font, which differs on every machine.
 */
test('every camera command stays whole in the form the width chooses', async ({ page }) => {
  // Just above the width at which the row of words replaces the compact list: the tightest
  // place the six commands have.
  await open(page, 2030, 1100);
  await page.addStyleTag({ content: WIDE_TEXT });
  await nextFrames(page);

  const strip = await page.locator('.center-tabs').boundingBox();
  const tab = await page.locator('.center-tabs__views .segmented__item.is-active').boundingBox();
  expect(strip!.height, 'the strip stayed on one row').toBeLessThan(tab!.height * 1.6);

  const row = page.locator('.center-tabs__camera-buttons');
  if (await row.isVisible()) {
    await expect(row.getByRole('button')).toHaveCount(6);
    const clipped = await page.evaluate(() => {
      const group = document.querySelector('.center-tabs__camera')!.getBoundingClientRect();
      return [...document.querySelectorAll('.center-tabs__camera-buttons button')]
        .filter((button) => {
          const box = button.getBoundingClientRect();
          return box.width < 1 || box.left < group.left - 0.5 || box.right > group.right + 0.5;
        })
        .map((button) => button.textContent ?? '?');
    });
    expect(clipped, 'words cut off by the edge of the group').toEqual([]);
    // The buttons remain a target for a hand at a board, not a strip of thin words.
    const heights = await row.getByRole('button').evaluateAll(
      (buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().height)),
    );
    expect(heights.every((height) => height >= 40), `button heights: ${heights.join(', ')}`).toBe(true);
  } else {
    await expect(page.getByRole('combobox', { name: 'Вид камеры' }).locator('option')).toHaveCount(7);
  }
});


test('solve stays visible while task fields and method comparisons scroll', async ({ page }) => {
  await open(page, 1680, 1000);
  await openFigureEditor(page);
  const solve = page.getByRole('button', { name: 'Решить', exact: true });
  for (const height of [720, 900, 1080]) {
    await page.setViewportSize({ width: 1680, height });
    await nextFrames(page);
    await expect(solve).toBeInViewport({ ratio: 1 });
    await openTaskFields(page);
    await expect(solve).toBeInViewport({ ratio: 1 });
    await page.getByText('Сравнить методы', { exact: true }).click();
    const methods = page.locator('.solution-method__options button');
    for (const method of await methods.all()) {
      await method.scrollIntoViewIfNeeded();
      await expect(method).toBeInViewport({ ratio: 1 });
      await expect(solve).toBeInViewport({ ratio: 1 });
      await method.click({ trial: true });
    }
    await page.getByText('Сравнить методы', { exact: true }).click();
    await page.getByRole('button', { name: 'Скрыть поля', exact: true }).click();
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

test('a print leaves both columns as they were, but a real narrowing still closes them', async ({ page }) => {
  await open(page, 1680, 1000);
  await expect(page.locator('.column--left')).toBeVisible();
  await expect(page.locator('.column--right')).toBeVisible();

  await printSequence(page, 1680, 1000);
  await expect(page.locator('.column--left')).toBeVisible();
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(page.locator('.column--right')).not.toHaveAttribute('inert', /.*/);

  // The control: without a print, the same narrowing folds the columns away.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();
});

test('a column the teacher folded stays folded through a print', async ({ page }) => {
  await open(page, 1680, 1000);
  await page.getByRole('button', { name: 'Скрыть колонку «Задача и решение»' }).click();
  await expect(page.locator('.column--right')).toBeHidden();

  await printSequence(page, 1680, 1000);
  await expect(page.locator('.column--right')).toBeHidden();
  await expect(page.locator('.column--left')).toBeVisible();
});
