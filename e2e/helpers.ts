import { expect, type Locator, type Page } from '@playwright/test';
import { displayName } from '../src/math/format';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';
import type { SolutionMethod } from '../src/solve/types';
import { LIBRARY } from '../src/tasks/library';

/**
 * Shared page-handling devices. The main thing here is clicks on the scene:
 * coordinates are given as fractions of the canvas size, so as not to depend on resolution.
 */

/**
 * Points on a cube face in isometry — fractions of the canvas width and height.
 *
 * The place on the face is also free of the projections of far edges: a line is picked at any
 * depth (D-073), and a click three pixels from a dashed edge belongs to the edge,
 * not to the face in front of it.
 */
export const SPOT = {
  /** The left face, away from the vertices, the edge midpoints and the centre. */
  faceFree: [0.377, 0.675],
  /** The left face, another place — to get a second point. */
  faceFreeOther: [0.29, 0.5],
  /** One more place on the left face. */
  faceThird: [0.36, 0.56],
  /** The right face. */
  rightFace: [0.62, 0.55],
  /** The top face — its vertex winding is opposite to the front ones. */
  topFace: [0.5, 0.34],
} as const;

/**
 * An object's name in any text a person reads: letters and subscripts.
 * An ordinary digit is deliberately not included — there must be none on the screen.
 */
const SHOWN_NAME = '[A-Z\u2080-\u2089]+';

/**
 * The exact click position depends on the camera frame and the window size, so what is checked
 * is the shape of the result: a point on a face with fractions that are multiples of a quarter, along the named edges.
 * After reducing the fraction the denominator can only be 1, 2 or 4.
 */
export const ON_FACE_SNAPPED = new RegExp(`^на грани ${SHOWN_NAME}: -?\\d+(\\/[24])? по ${SHOWN_NAME}, -?\\d+(\\/[24])? по ${SHOWN_NAME}$`);

/** The same, but with approximate values — this is how a switched-off snapping looks. */
export const ON_FACE_FREE = new RegExp(`^на грани ${SHOWN_NAME}: -?\\d+\\.\\d+ по ${SHOWN_NAME}, -?\\d+\\.\\d+ по ${SHOWN_NAME}$`);

/** A named point on an edge: «на ребре AB, AM : MB = 1 : 3». */
export const ON_EDGE = new RegExp(`^на ребре ${SHOWN_NAME}, ${SHOWN_NAME} : ${SHOWN_NAME} = \\d+ : \\d+$`);

/** The form of a name in labels and headings — for regexes in the specs. */
export const SHOWN_NAME_PATTERN = SHOWN_NAME;

export function canvas(page: Page): Locator {
  return page.locator('.viewport canvas');
}

/** A toggle by its label: the checkbox itself is hidden by the styling, the label catches the press. */
export function sceneSwitch(page: Page, label: string): Locator {
  return page.locator('label.switch').filter({ hasText: label });
}

/** The «Вид» button in the drawing's header: the one place the view, look and labels are set. */
export function viewMenuButton(page: Page): Locator {
  return page.locator('.center-tabs [data-practice-target="view-menu"]');
}

/** Opens the «Вид» list (idempotent) and returns it. It hangs below the header over the drawing. */
export async function openViewMenu(page: Page): Promise<Locator> {
  const button = viewMenuButton(page);
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  const panel = page.locator('.popover__panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** Opens «Другие настройки» inside the «Вид» list when it is folded. */
export async function openMoreViewSettings(page: Page): Promise<void> {
  const panel = await openViewMenu(page);
  const more = panel.getByRole('button', { name: /Другие настройки/ });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
}

/**
 * A toggle of the 3D drawing's display lies in the «Вид» list; the rarely changed ones
 * (projection, dashes, fill, axes, grid) behind «Другие настройки», which this
 * opens when the toggle is not on show.
 */
export async function displaySwitch(page: Page, label: string): Promise<Locator> {
  const panel = await openViewMenu(page);
  const toggle = panel.locator('label.switch').filter({ hasText: label });
  if (!(await toggle.isVisible())) await openMoreViewSettings(page);
  return toggle;
}

/**
 * Turn the parallel projection of the 3D scene on or off through «Вид».
 * Clicks only when the state differs, so it can be called to mean «be in this mode».
 */
export async function setParallelProjection(page: Page, on: boolean): Promise<void> {
  const toggle = await displaySwitch(page, 'Параллельная проекция');
  if ((await toggle.locator('input').isChecked()) !== on) await toggle.click();
  await expect(toggle.locator('input')).toBeChecked({ checked: on });
  await closeDisplayMenu(page);
  await nextFrames(page, 3);
}

/** Close the view list: while it is open it covers a part of the drawing. */
export async function closeDisplayMenu(page: Page): Promise<void> {
  if ((await viewMenuButton(page).getAttribute('aria-expanded')) === 'true') await page.keyboard.press('Escape');
}

/**
 * The labels of a flat drawing stay as an open row over it. Each drawing
 * has its own row — both the net's «длины» and the detached drawing's «длины» are called
 * the same, so the panel is specified explicitly.
 */
export function flatSwitch(page: Page, label: string, panel: '.net-panel' | '.proj-panel'): Locator {
  return page.locator(panel).locator('label.switch').filter({ hasText: label });
}

/**
 * Wait for the frames the answer to a scene gesture is drawn in.
 *
 * The scene answers a pointer event in animation frames, not in milliseconds: drag
 * moves are collected and dispatched once per frame, and the drawing itself is painted
 * from `requestAnimationFrame`. Waiting for the frames waits exactly as long as they
 * take — a few milliseconds here, much longer on a loaded CI runner with software
 * rendering — instead of a fixed sleep that is either wasted or too short.
 */
export async function nextFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        let left = frames;
        const step = () => ((left -= 1) > 0 ? requestAnimationFrame(step) : resolve());
        requestAnimationFrame(step);
      }),
    count,
  );
}

/** One stop of the keyboard route: what took focus, where it stands and which column holds it. */
export interface TabStop {
  label: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  column: 'left' | 'right' | null;
}

/**
 * The whole Tab order of the page, once round.
 *
 * Tab is pressed until focus comes back to an element it has already visited, so the
 * route is complete wherever it started; the page itself (focus leaving the document at
 * the end of the order) is passed through, not recorded.
 */
export async function tabRoute(page: Page, limit = 150): Promise<TabStop[]> {
  await page.evaluate(() => {
    (window as unknown as { tabRouteSeen: Set<Element> }).tabRouteSeen = new Set();
  });
  const stops: TabStop[] = [];
  let outside = 0;
  for (let press = 0; press < limit; press += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate((): TabStop | 'page' | 'again' => {
      const seen = (window as unknown as { tabRouteSeen: Set<Element> }).tabRouteSeen;
      const element = document.activeElement;
      if (!element || element === document.body || element === document.documentElement) return 'page';
      if (seen.has(element)) return 'again';
      seen.add(element);
      const box = element.getBoundingClientRect();
      const label = element.getAttribute('aria-label') || element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 60) || element.tagName;
      const column = element.closest('.column--left') ? 'left' : element.closest('.column--right') ? 'right' : null;
      return { label, left: box.left, top: box.top, right: box.right, bottom: box.bottom, column };
    });
    if (stop === 'again') return stops;
    if (stop === 'page') {
      outside += 1;
      if (outside > 2) return stops;
      continue;
    }
    stops.push(stop);
  }
  throw new Error(`the Tab order did not come round within ${limit} presses`);
}

/**
 * A drawer that has finished sliding in.
 *
 * `toBeInViewport` holds from the first frame the drawer's edge crosses into the window,
 * while its controls are still at x < 0; the drawer's own transition is what says it
 * stands where it will stay.
 */
export async function drawerSettled(drawer: Locator): Promise<void> {
  await drawer.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  await expect(drawer).toBeInViewport({ ratio: 1 });
}

/** Stops of a Tab route that are not wholly inside the window. */
export async function stopsOffScreen(page: Page, stops: TabStop[]): Promise<string[]> {
  const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  return stops
    .filter((stop) => stop.left < -0.5 || stop.top < -0.5 || stop.right > width + 0.5 || stop.bottom > height + 0.5)
    .map(
      (stop) =>
        `${stop.label} at x ${Math.round(stop.left)}…${Math.round(stop.right)}, y ${Math.round(stop.top)}…${Math.round(stop.bottom)}`,
    );
}

/**
 * Read the drawing once it has stopped changing.
 *
 * Some of what the scene answers with is not one event but a chain of them — a switch
 * reshapes the columns, the reshaping is noticed by a resize observer, the observer refits
 * the camera, and every label then moves — and the chain is as long as the machine makes
 * it. A reading taken a couple of frames in therefore catches the middle of it on a busy
 * machine and the end of it on an idle one, and a test comparing two such readings compares
 * two moments rather than the two states it means to compare.
 *
 * So the reading is repeated until it comes back the same three times running, and the
 * samples are spaced in animation frames, because frames are what the chain is answered in:
 * the window stretches by itself on the machine that needs it. The spacing is the whole
 * point: two reads taken back to back can both land before the chain has even started, and
 * «unchanged» would then mean «not begun».
 */
export async function steadyReading<T>(page: Page, read: () => Promise<T>, message = 'the drawing stopped changing'): Promise<T> {
  const spacing = 10;
  const repeats = 3;
  let previous = JSON.stringify(await read());
  let same = 1;
  for (let attempt = 0; attempt < 60 && same < repeats; attempt += 1) {
    await nextFrames(page, spacing);
    const current = JSON.stringify(await read());
    same = current === previous ? same + 1 : 1;
    previous = current;
  }
  if (same < repeats) throw new Error(`${message}: the drawing never stopped changing`);
  return JSON.parse(previous) as T;
}

/** Projected point-label anchors, before screen-space collision avoidance. */
export async function pointLabelAnchors(page: Page): Promise<{ id: string; x: number; y: number }[]> {
  return page.locator('.viewport-labels [data-point-label]').evaluateAll((elements) =>
    elements.map((element) => {
      const label = element as HTMLElement;
      const coordinates = [...label.style.transform.matchAll(/(-?[\d.]+)px/g)].map((match) => Number(match[1]));
      if (coordinates.length !== 2) throw new Error(`Point ${label.dataset.pointLabel} has no rendered projection`);
      return { id: label.dataset.pointLabel!, x: coordinates[0], y: coordinates[1] };
    }),
  );
}

/** A redraw can carry the last fraction of a pixel from a damped camera turn. */
export function expectSameAnchors(actual: { id: string; x: number; y: number }[], expected: typeof actual, message: string): void {
  expect(
    actual.map((point) => point.id),
    message,
  ).toEqual(expected.map((point) => point.id));
  actual.forEach((point, index) => {
    expect(Math.abs(point.x - expected[index].x), `${message}: ${point.id}.x`).toBeLessThan(0.1);
    expect(Math.abs(point.y - expected[index].y), `${message}: ${point.id}.y`).toBeLessThan(0.1);
  });
}

/** The canvas size — fractions are turned into screen points by it. */
async function canvasBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  return box;
}

/** A click on the scene in fractions of the canvas size. */
export async function clickScene(page: Page, [fx, fy]: readonly [number, number]): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await nextFrames(page);
}

/**
 * What the scene promises to place at this spot of the canvas, or null if nothing.
 * Requires a mode in which the highlight works at all: «Поставить точку» or
 * «Строить отрезки».
 */
export async function previewAt(
  page: Page,
  [fx, fy]: readonly [number, number],
  box?: { x: number; y: number; width: number; height: number },
): Promise<string | null> {
  const at = box ?? (await canvasBox(page));
  await page.mouse.move(at.x + at.width * fx, at.y + at.height * fy);
  const preview = page.locator('.viewport-labels .scene-label--preview');
  // An empty answer is legitimate: over this spot the scene promises nothing. So it
  // cannot be waited out by a timeout, and instead of waiting a second frame is given: if a label
  // was due to appear, it appears in it.
  for (const frames of [2, 3]) {
    await nextFrames(page, frames);
    if ((await preview.count()) > 0) return await preview.first().textContent();
  }
  return null;
}

/** A grid of probes over the canvas — it is used to look for a spot with the needed behaviour. */
const PROBES: [number, number][] = [0.58, 0.5, 0.66, 0.42].flatMap((fy) => [0.34, 0.4, 0.28, 0.46].map((fx): [number, number] => [fx, fy]));

/**
 * Places inside visible faces — in fractions of the canvas size.
 *
 * The ready fractions from `SPOT` are tied to the canvas proportions: once the centre is shared
 * between two drawings, the same fraction moves from a face onto an edge or an empty place.
 * So the places are asked of the scene itself: move the pointer over the probes and take those
 * over which it promises a point on a face. Requires the «Поставить точку» mode.
 */
export async function faceSpots(page: Page, limit = PROBES.length): Promise<[number, number][]> {
  const box = await canvasBox(page);
  const found: [number, number][] = [];
  for (const probe of PROBES) {
    // «… по AB, … по AD» is a promise of a point on a face, not on an edge and not over a vertex.
    if (/ по /.test((await previewAt(page, probe, box)) ?? '')) found.push(probe);
    if (found.length >= limit) break;
  }
  return found;
}

/** The first such place: the search stops at it, the other probes are not needed. */
export async function faceSpot(page: Page): Promise<[number, number]> {
  const [first] = await faceSpots(page, 1);
  if (!first) throw new Error('No free room was found on the face');
  return first;
}

/** Navigate the retained work panel through its labeled tabs. */
export async function openWorkPanel(page: Page, tab: 'construction' | 'problem' | 'solution'): Promise<void> {
  const names = { construction: /^(Построение|Construction)$/, problem: /^(Задача|Problem)$/, solution: /^(Решение|Solution)$/ };
  const button = page.getByRole('tab', { name: names[tab], exact: true });
  await expect(button).toBeVisible();
  if ((await button.getAttribute('aria-selected')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator(`#work-${tab}`)).toBeVisible();
}

/** Ensure the teacher is looking at Construction before using its retained route. */
async function openFigurePanel(page: Page): Promise<void> {
  await openWorkPanel(page, 'construction');
}

/** Where the column routes lead: overview (with the object list), figure editor, adding. */
type FigureRoute = 'overview' | 'editor' | 'add';

/**
 * Put the column on the needed route.
 *
 * The route is not guessed from visible buttons: the column names it itself by the attribute
 * `data-figure-route`, and the transition is made by state, not blindly.
 */
export async function openFigureRoute(page: Page, route: FigureRoute): Promise<void> {
  await openFigurePanel(page);
  const column = page.locator('.column--left');
  const openers = { editor: /^(Изменить фигуру|Edit figure)$/, add: /^(Добавить построение|Add construction)$/ };
  for (let step = 0; step < 8; step += 1) {
    const inspector = column.locator('.object-inspector:visible, .several-inspector:visible');
    if (await inspector.count()) {
      await inspector.locator('.context-panel__head .btn').first().click();
      continue;
    }
    const marker = column.locator('[data-figure-route]:visible').first();
    const current = await marker.getAttribute('data-figure-route');
    if (current === route) return;
    if (current === 'overview' && route !== 'overview') await column.getByRole('button', { name: openers[route], exact: true }).click();
    else await column.locator('.context-panel__head:visible .btn').first().click();
  }
  throw new Error(`Could not open the column route «${route}»`);
}

/** The full figure editor: blank, dimensions and the coordinate table. */
/**
 * A guided step whose answer is a value in a list. A mouse answers in the browser's own
 * list, which automation reaches only through `selectOption`; where the pointer is coarse
 * the field draws the list itself — a system-drawn list carries no mark of the taught
 * value — and that list is answered like any other control on the board.
 */
export async function chooseTaughtValue(page: Page, label: string, value: string): Promise<void> {
  const native = page.locator(`select[aria-label="${label}"]`);
  if ((await native.count()) > 0) {
    await native.selectOption(value);
    return;
  }
  const field = page.getByLabel(label);
  const taught = page.locator('.taught-select__option[data-practice-choice="taught"]');
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  if (touch) {
    await field.tap();
    await taught.tap();
  } else {
    await field.click();
    await taught.click();
  }
  await expect(page.locator('.taught-select__list')).toHaveCount(0);
}

export async function openFigureEditor(page: Page, coordinates = true): Promise<void> {
  await openFigureRoute(page, 'editor');
  await expect(page.getByLabel('Заготовка фигуры')).toBeVisible();
  // Existing geometry journeys edit coordinates; overview tests request the compact editor.
  if (coordinates) {
    // A round body has no vertices of its own: the same table is titled by what it builds.
    const toggle = page.getByRole('button', { name: /^(Координаты вершин|Отдельный многогранник по координатам)$/ });
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  }
}

/**
 * The scene's object list: the overview lists the built objects, with their definitions and
 * errors, and the figure's own vertices, edges and faces are under «Элементы фигуры», which
 * this opens (the figure's groups inside it are folded until their own toggle is pressed).
 */
export async function openObjectCatalog(page: Page): Promise<void> {
  await openFigureRoute(page, 'overview');
  const elements = page.locator('.column--left').getByRole('button', { name: 'Элементы фигуры', exact: true });
  if ((await elements.count()) > 0 && (await elements.getAttribute('aria-expanded')) !== 'true') await elements.click();
}

/** Choose a construction result through the visible chooser, retaining drafts in the other forms. */
export async function openConstructionForm(
  page: Page,
  kind: 'point' | 'segment' | 'circle' | 'section' | 'body' | 'polygon',
): Promise<void> {
  await openFigureRoute(page, 'add');
  const panel = page.locator('.add-object-panel');
  const choice = panel.locator(`[data-add-choice="${kind}"]`);
  if (!(await choice.isVisible()))
    await panel.getByRole('button', { name: /^(Другое построение|Another construction)$/, exact: true }).click();
  await choice.click();
  await expect(panel.locator('.construction-form__head h3')).toBeVisible();
}

export async function openPointForm(page: Page): Promise<void> {
  await openConstructionForm(page, 'point');
  await expect(page.getByLabel('Способ задания точки')).toBeVisible();
}

export async function openCircleForm(page: Page): Promise<void> {
  await openConstructionForm(page, 'circle');
  await expect(page.getByLabel('Вид окружности')).toBeVisible();
}

export async function openBodyForm(page: Page): Promise<void> {
  await openConstructionForm(page, 'body');
  await expect(page.getByLabel('Вид тела')).toBeVisible();
}

/** Descriptions of additional points — they show by which method each was defined. */
export function pointDefs(page: Page): Locator {
  return page.getByTestId('point-def');
}

/**
 * Reveal the selected object's dimensions. The inspector keeps them closed: a face's area and
 * a solid's volume are, as a rule, the answer to the problem, and it is the teacher who opens it, not a click.
 */
export async function revealMeasures(scope: Locator): Promise<void> {
  await scope.getByRole('button', { name: 'Показать размеры' }).click();
}

/** Opens the folded refusals of a chosen set of objects, where every unavailable entry keeps its reason. */
export async function openUnavailableEntries(scope: Locator): Promise<void> {
  const toggle = scope.getByRole('button', { name: /^Недоступно для этих объектов/ });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

/**
 * What a teacher sees after opening an untouched taskbook task: the localized name is the top-bar
 * title input's placeholder and the input itself is empty (the document stores no name until
 * the teacher types one). A title the teacher typed still goes to the value.
 */
export async function expectOpenedTask(page: Page, title: string | RegExp): Promise<void> {
  const input = page.getByLabel('Название задачи', { exact: true });
  await expect(input).toHaveValue('');
  await expect(input).toHaveAttribute('placeholder', title);
}

/** Wait for the initial cube, or the named points of a document reopened by the scenario. */
export async function waitForScene(page: Page, dismissWelcome = true, pointNames?: readonly string[]): Promise<void> {
  await expect(canvas(page)).toBeVisible();
  await expect
    .poll(() => page.locator('.viewport-labels .scene-label__name').count(), { message: 'the initial figure vertices are rendered' })
    .toBeGreaterThanOrEqual(pointNames?.length ?? 8);
  for (const name of pointNames ?? [])
    await expect(page.locator('.viewport-labels .scene-label__name').and(page.getByText(displayName(name), { exact: true }))).toHaveCount(
      1,
    );
  if (dismissWelcome) {
    const welcome = page.getByRole('dialog', { name: /^(Знакомство с площадкой|Introduction to the platform)$/ });
    if (await welcome.isVisible()) await welcome.getByRole('button', { name: /^(Сразу к работе|Go to workspace)$/, exact: true }).click();
  }
}

/**
 * Wait until the work in progress is written to the draft the platform reopens.
 *
 * Saving is debounced, so a test that navigates away right after typing can outrun the
 * write. The status line is no help here: it describes the version already stored, so
 * between an edit and the write it still reads "saved". What a test has to wait for is
 * the draft on disk — the thing the next page load will read — recognised by a fragment
 * of what was just typed.
 */
export async function waitForSavedDraft(page: Page, fragment: string): Promise<void> {
  await expect.poll(() => readDraft(page), { message: `draft with «${fragment}»` }).toContain(fragment);
}

/** The draft on disk as one line — it tells both the content and the written revision. */
export async function readDraft(page: Page): Promise<string> {
  return await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const opening = indexedDB.open('stereometry-documents-scoped');
        opening.onerror = () => resolve('');
        opening.onsuccess = () => {
          const db = opening.result;
          if (!db.objectStoreNames.contains('draft')) return resolve('');
          const rows = db.transaction('draft', 'readonly').objectStore('draft').getAll();
          rows.onerror = () => resolve('');
          rows.onsuccess = () => {
            const value = JSON.stringify(rows.result);
            db.close();
            resolve(value);
          };
        };
      }),
  );
}

/**
 * Wait until the platform reports the work as stored, and say what diverged if it does not.
 *
 * «Сохраняем на устройстве…» means one of two different things: a write in flight, or a
 * screen whose revision the stored draft does not have. The words are the same, so a
 * failure on someone else's machine cannot be told apart from the text alone — the poll
 * therefore carries the revision on screen and the revision on disk with it.
 */
export async function waitForStoredWork(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const element = page.locator('.save-status');
        const status = (await element.locator('.save-status__detail').textContent()) ?? '';
        const [revision, documentId, stage] = await Promise.all([
          element.getAttribute('data-revision'),
          element.getAttribute('data-document'),
          element.getAttribute('data-stage'),
        ]);
        const draft = await readDraft(page);
        const stored = /"revision":(\d+)/.exec(draft)?.[1] ?? '—';
        const sameDocument = documentId !== null && draft.includes(documentId);
        return `экран ${revision}/${stage}, черновик ${stored}${sameDocument ? '' : ' (другой документ)'}: ${status}`;
      },
      { message: 'work saved' },
    )
    .toMatch(/: (?:на устройстве|on this device)(?:$| ·)/);
}

/** Dragging over the scene: fractions of the canvas, as with a click. */
export async function dragScene(
  page: Page,
  [fromX, fromY]: readonly [number, number],
  [toX, toY]: readonly [number, number],
): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + box.width * fromX, box.y + box.height * fromY);
  await page.mouse.down();
  // Several steps: the first goes to the threshold that tells a drag from a click.
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(
      box.x + box.width * (fromX + ((toX - fromX) * step) / 6),
      box.y + box.height * (fromY + ((toY - fromY) * step) / 6),
    );
  }
  await page.mouse.up();
  // The last frame of the move is accumulated and not yet dispatched: wait for it and for the render.
  await nextFrames(page, 3);
}

/**
 * A coarse pointer without mobile emulation.
 *
 * `hasTouch` gives touch events, but `(pointer: coarse)` still does not
 * match, and all the rules for the board remain unchecked. `isMobile` gives the match,
 * but at the same time changes the layout viewport and distorts layout checks. Media
 * emulation through CDP is the only lever that does exactly what is needed.
 */
export async function useCoarsePointer(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'pointer', value: 'coarse' },
      { name: 'any-pointer', value: 'coarse' },
      { name: 'hover', value: 'none' },
      { name: 'any-hover', value: 'none' },
    ],
  });
}

/**
 * A real touch: Playwright can only tap, so the finger is led through CDP.
 * The substeps are mandatory — finger jitter differs from a deliberate drag not
 * by the final displacement but by how it was accumulated.
 */
export async function touchDrag(page: Page, from: { x: number; y: number }, dx: number, dy: number, steps = 8): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });

  await send('touchStart', from.x, from.y);
  for (let step = 1; step <= steps; step += 1) {
    await send('touchMove', from.x + (dx * step) / steps, from.y + (dy * step) / steps);
  }
  await send('touchEnd', from.x + dx, from.y + dy);
  await nextFrames(page, 3);
}

/**
 * A finger tap that wobbled on its way.
 *
 * One thing separates it from `touchDrag`: the events are queued to the browser in one
 * go, without awaiting the answer to each. A drag cannot be sent that way — its substeps
 * must arrive apart, or they merge into a single discontinuous jump, and arriving apart
 * is exactly what tells a deliberate drag from a wobble. A tap needs the opposite: to fit
 * inside `LONG_PRESS_MS`. Ten round trips taken one after another on a loaded runner
 * spent more than half a second with the finger still inside the drag threshold, and the
 * application rightly answered such a touch with the long-press context menu instead of a
 * point. The length of the gesture was measured by the machine, not by what the test
 * checks.
 *
 * Command order survives the batch: CDP runs the commands of one session in the order
 * they were sent.
 */
export async function touchTap(page: Page, from: { x: number; y: number }, dx: number, dy: number, steps = 8): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });

  const dispatched = [send('touchStart', from.x, from.y)];
  for (let step = 1; step <= steps; step += 1) {
    dispatched.push(send('touchMove', from.x + (dx * step) / steps, from.y + (dy * step) / steps));
  }
  dispatched.push(send('touchEnd', from.x + dx, from.y + dy));
  await Promise.all(dispatched);
  await nextFrames(page, 3);
}

/**
 * A finger that stays on the screen.
 *
 * `touchDrag` begins and ends a touch in one call, so a finger cannot be held with it,
 * and a long press is checked only by this. Here the touch is split into steps:
 * put down, optionally move, lift — and whatever must happen during the
 * hold is checked between them by an ordinary self-repeating assertion.
 */
export async function touchFinger(page: Page): Promise<{
  down: (at: { x: number; y: number }) => Promise<void>;
  moveTo: (at: { x: number; y: number }, steps?: number) => Promise<void>;
  up: () => Promise<void>;
}> {
  const cdp = await page.context().newCDPSession(page);
  let at = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', to: { x: number; y: number } | null) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: to ? [{ x: to.x, y: to.y, id: 1 }] : [],
    });

  return {
    down: async (to) => {
      at = to;
      await send('touchStart', to);
    },
    moveTo: async (to, steps = 8) => {
      const from = at;
      for (let step = 1; step <= steps; step += 1) {
        await send('touchMove', {
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        });
      }
      at = to;
      await nextFrames(page, 2);
    },
    up: async () => {
      await send('touchEnd', null);
      await nextFrames(page, 3);
    },
  };
}

async function svgPointerPath(
  target: Locator,
  points: { x: number; y: number }[],
  end: 'pointerup' | 'pointercancel' = 'pointerup',
): Promise<void> {
  await expect(target).toHaveAttribute('data-native-pointer-stream', 'ready');
  await target.evaluate(
    (element, input) => {
      const emit = (type: string, point: { x: number; y: number }, buttons: number) => {
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
            pointerId: 41,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
            buttons,
          }),
        );
      };
      emit('pointerdown', input.points[0], 1);
      for (const point of input.points.slice(1)) emit('pointermove', point, 1);
      emit(input.end, input.points[input.points.length - 1], 0);
    },
    { points, end },
  );
  await nextFrames(target.page(), 3);
}

/** SVG pointer handlers without the flaky CDP touch hit-test path. */
export async function svgTouchDrag(target: Locator, from: { x: number; y: number }, dx: number, dy: number, steps = 8): Promise<void> {
  await svgPointerPath(
    target,
    Array.from({ length: steps + 1 }, (_, step) => ({
      x: from.x + (dx * step) / steps,
      y: from.y + (dy * step) / steps,
    })),
  );
}

/**
 * A held touch, broken into separate `down`/`moveTo`/`up` steps rather than one batch —
 * `svgTouchDrag` dispatches its whole down/move/up sequence synchronously and only
 * returns once the finger has already lifted, so it cannot be used to assert what a live
 * preview shows *before* release (a board has no hover, so that in-gesture moment is the
 * only place a placement preview ever appears — see `ui/sketchSnap.ts`). Same native
 * `PointerEvent` dispatch directly on the target element that `svgTouchDrag` uses
 * (`svgPointerPath`'s technique), not the CDP touch path `touchFinger` uses elsewhere,
 * for the same reason that helper exists: CDP's touch hit-testing on an SVG element is
 * flaky.
 */
export async function svgTouchHold(target: Locator): Promise<{
  down: (at: { x: number; y: number }) => Promise<void>;
  moveTo: (at: { x: number; y: number }) => Promise<void>;
  up: (at?: { x: number; y: number }) => Promise<void>;
}> {
  await expect(target).toHaveAttribute('data-native-pointer-stream', 'ready');
  let last = { x: 0, y: 0 };
  const emit = (type: string, point: { x: number; y: number }, buttons: number) =>
    target.evaluate(
      (element, input) => {
        element.dispatchEvent(
          new PointerEvent(input.type, {
            bubbles: true,
            cancelable: true,
            clientX: input.point.x,
            clientY: input.point.y,
            pointerId: 41,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
            buttons: input.buttons,
          }),
        );
      },
      { type, point, buttons },
    );

  return {
    down: async (at) => {
      last = at;
      await emit('pointerdown', at, 1);
      await nextFrames(target.page(), 2);
    },
    moveTo: async (at) => {
      last = at;
      await emit('pointermove', at, 1);
      await nextFrames(target.page(), 2);
    },
    up: async (at) => {
      const point = at ?? last;
      await emit('pointerup', point, 0);
      await nextFrames(target.page(), 3);
    },
  };
}

/**
 * Jitter from the centre of an SVG polygon. The centre and the events are computed in one
 * browser task: the responsive container query does not manage to make the screen
 * coordinate stale between measuring the face and pointerdown.
 */
export async function svgTouchJitterAtPolygon(polygon: Locator, dx: number, dy: number): Promise<void> {
  await expect(polygon).toBeVisible();
  await polygon.evaluate(
    (element, input) => {
      const face = element as SVGPolygonElement;
      const svg = face.ownerSVGElement;
      const matrix = face.getScreenCTM();
      if (!svg || svg.dataset.nativePointerStream !== 'ready' || !matrix || face.points.numberOfItems === 0) {
        throw new Error('SVG polygon is not ready for a pointer gesture');
      }

      let x = 0;
      let y = 0;
      for (let point = 0; point < face.points.numberOfItems; point += 1) {
        x += face.points.getItem(point).x;
        y += face.points.getItem(point).y;
      }
      const center = new DOMPoint(x / face.points.numberOfItems, y / face.points.numberOfItems).matrixTransform(matrix);
      const out = Array.from({ length: 5 }, (_, step) => ({
        x: center.x + (input.dx * step) / 4,
        y: center.y + (input.dy * step) / 4,
      }));
      const points = [...out, ...out.slice(0, -1).reverse()];
      const emit = (type: string, point: { x: number; y: number }, buttons: number) => {
        const hit = document.elementFromPoint(point.x, point.y);
        if (!hit || !svg.contains(hit)) throw new Error('Pointer path left the tested SVG');
        hit.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
            pointerId: 41,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
            buttons,
          }),
        );
      };
      emit('pointerdown', points[0], 1);
      for (const point of points.slice(1)) emit('pointermove', point, 1);
      emit('pointerup', points[points.length - 1], 0);
    },
    { dx, dy },
  );
}

export async function svgTouchCancel(target: Locator, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await svgPointerPath(target, [from, { x: from.x + dx, y: from.y + dy }], 'pointercancel');
}

/** The frame of a flat drawing: it shows whether it was panned or not. */
export async function viewBoxOf(locator: Locator): Promise<number[]> {
  const value = await locator.getAttribute('viewBox');
  if (!value) throw new Error('The drawing has no viewBox');
  return value.trim().split(/\s+/).map(Number);
}

/**
 * Where on the canvas a point with such a label lies. The screen position depends on the camera frame
 * and the window size, so we take it from the label itself: it is drawn beside the point,
 * offset from the figure's centre. Go from the label to the canvas centre until the scene shows
 * the `grab` cursor — that is, until a draggable point is under the pointer.
 * Requires the «Двигать точки» mode to be on.
 */
export async function findPointSpot(page: Page, name: string, options: { preferInterior?: boolean } = {}): Promise<[number, number]> {
  const box = await canvas(page).boundingBox();
  // The spec names a point as it is recorded in the document — «B1». The drawing shows
  // what a person reads, so the name is translated by the same rule as in the product.
  const shown = displayName(name);
  // Take the label itself, not the name line inside it: the label is attached to the point
  // by its middle, and its middle does not move depending on whether coordinates are on.
  const label = await page
    .locator('.viewport-labels .scene-label')
    .filter({ has: page.locator('.scene-label__name', { hasText: new RegExp(`^${shown}$`) }) })
    .boundingBox();
  if (!box || !label) throw new Error(`The label of point ${name} was not found`);

  const center = { x: label.x + label.width / 2, y: label.y + label.height / 2 };
  const toX = box.x + box.width / 2 - center.x;
  const toY = box.y + box.height / 2 - center.y;
  const length = Math.hypot(toX, toY) || 1;
  const normalized = ({ x, y }: { x: number; y: number }): [number, number] => [(x - box.x) / box.width, (y - box.y) / box.height];
  const matches = async (x: number, y: number): Promise<boolean> => {
    if (x <= box.x || x >= box.x + box.width || y <= box.y || y >= box.y + box.height) return false;
    await page.mouse.move(x, y);
    // Read the native hover result after its frame in one browser round trip. A
    // separate locator lookup for every probe adds no useful wait and is expensive.
    return page.evaluate(
      (expected) =>
        new Promise<boolean>((resolve) =>
          requestAnimationFrame(() => {
            resolve(
              document.querySelector<HTMLCanvasElement>('.viewport canvas')?.style.cursor === 'grab' &&
                document.querySelector('.scene-readout__name')?.textContent === expected,
            );
          }),
        ),
      shown,
    );
  };

  // The inward ray is a cheap first probe for the ordinary label layout.
  const hits: { x: number; y: number }[] = [];
  for (let shift = 0; shift <= 60; shift += 4) {
    const x = center.x + (toX / length) * shift;
    const y = center.y + (toY / length) * shift;
    if (await matches(x, y)) {
      if (!options.preferInterior) return normalized({ x, y });
      hits.push({ x, y });
    } else if (hits.length > 0) break;
  }
  if (hits.length > 0) {
    const first = hits[0],
      last = hits[hits.length - 1];
    return normalized({ x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 });
  }

  // Collision avoidance may place a stable label above, below or beside its point.
  // Search the bounded two-dimensional neighbourhood instead of assuming that every
  // valid placement still intersects the inward ray. Nearer probes come first.
  const offsets: { x: number; y: number }[] = [];
  for (let y = -64; y <= 64; y += 8) for (let x = -64; x <= 64; x += 8) offsets.push({ x, y });
  offsets.sort((a, b) => a.x * a.x + a.y * a.y - b.x * b.x - b.y * b.y);
  for (const offset of offsets) {
    const seed = { x: center.x + offset.x, y: center.y + offset.y };
    if (!(await matches(seed.x, seed.y))) continue;
    if (!options.preferInterior) return normalized(seed);
    const interior = { ...seed };
    // Centre the contiguous hit interval on both axes; a border hit can otherwise
    // become a face pick when a caller changes tools before starting the drag.
    for (const axis of ['x', 'y'] as const) {
      let low = 0,
        high = 0;
      for (const sign of [-1, 1])
        for (let distance = 4; distance <= 24; distance += 4) {
          const point = { ...interior, [axis]: interior[axis] + sign * distance };
          if (!(await matches(point.x, point.y))) break;
          if (sign < 0) low = -distance;
          else high = distance;
        }
      interior[axis] += (low + high) / 2;
    }
    return normalized((await matches(interior.x, interior.y)) ? interior : seed);
  }
  throw new Error(`Point ${name} could not be caught under the cursor`);
}

/** The real drawing controls: a complete row when it fits, or an explicit Tools disclosure. */
export async function drawingTools(page: Page, options: { tap?: boolean } = {}): Promise<Locator> {
  const rail = page.locator('.toolrail');
  await expect(rail).toBeVisible();
  if ((await rail.locator('.toolrail__items').getAttribute('inert')) !== null) {
    const trigger = rail.locator(':scope > .popover > .popover__button');
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') {
      if (options.tap) await trigger.tap();
      else await trigger.click();
    }
    const menu = page.locator('.toolrail-menu');
    await expect(menu).toBeVisible();
    return menu;
  }
  const row = rail.locator('.toolrail__items');
  await expect(row).toBeVisible();
  return row;
}

/** Close only the drawing disclosure; Escape must leave any construction beneath it intact. */
export async function closeDrawingTools(page: Page): Promise<void> {
  if (await page.locator('.toolrail-menu').isVisible()) {
    const requests = page.locator('.capture-bar, .segment-end, .construction-operation');
    const before = await requests.allTextContents();
    await page.keyboard.press('Escape');
    await expect(page.locator('.toolrail-menu')).toHaveCount(0);
    await expect(page.locator('.toolrail > .popover > .popover__button')).toBeFocused();
    await expect(requests, 'closing Tools preserves every active capture and unfinished construction').toHaveText(before);
  }
}

/** Choose the same semantic tool with a mouse or finger, including when its row overflows. */
export async function chooseDrawingTool(
  page: Page,
  name: string | RegExp,
  options: { exact?: boolean; tap?: boolean } = {},
): Promise<void> {
  const controls = await drawingTools(page, options);
  const button = controls.getByRole('button', { name, exact: options.exact });
  if (options.tap) await button.tap();
  else await button.click();
  await expect(page.locator('.toolrail-menu')).toHaveCount(0);
}

/** Inspect active state on a real visible control, then dismiss only the disclosure opened for it. */
export async function expectDrawingToolState(
  page: Page,
  name: string | RegExp,
  active: boolean,
  options: { exact?: boolean; tap?: boolean } = {},
): Promise<void> {
  const requests = page.locator('.capture-bar, .segment-end, .construction-operation');
  const before = await requests.allTextContents();
  const controls = await drawingTools(page, options);
  await expect(controls.getByRole('button', { name, exact: options.exact })).toHaveAttribute('aria-pressed', String(active));
  await closeDrawingTools(page);
  await expect(requests, 'inspecting tool state cannot cancel an initial, restored or active capture').toHaveText(before);
}

/** Header actions are secondary commands in the visible Solution card's Actions disclosure. */
export async function openWalkthroughActions(page: Page, options: { tap?: boolean } = {}): Promise<Locator> {
  await openWorkPanel(page, 'solution');
  const trigger = walkthroughCard(page).locator('.walkthrough__head .popover__button');
  await expect(trigger).toBeVisible();
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') {
    if (options.tap) await trigger.tap();
    else await trigger.click();
  }
  const actions = page.locator('.walkthrough__tools');
  await expect(actions).toBeVisible();
  return actions;
}

/** Invoke an explicit Solution header action and let its destination own focus. */
export async function chooseWalkthroughAction(
  page: Page,
  name: string | RegExp,
  options: { exact?: boolean; tap?: boolean } = {},
): Promise<void> {
  const actions = await openWalkthroughActions(page, options);
  const action = actions.getByRole('button', { name, exact: options.exact });
  if (options.tap) await action.tap();
  else await action.click();
  await expect(page.locator('.walkthrough__tools')).toHaveCount(0);
}

/**
 * Where the named points are drawn, in fractions of the canvas, for building geometry on.
 *
 * `findPointSpot` returns the first place its probe grabs a point, which may be the rim of
 * a hit area several pixels across. That is right for a drag and wrong for geometry: a spot
 * extrapolated past a vertex, a midpoint, or a side between two corners inherits the error,
 * and the error grows with the drawing size — the normal size of 1.12 is what turned those
 * specs red. So each probe is centred inside its target. A label's anchor would not do: the
 * label is anchored off its point, outwards from the figure. Leaves «Выбор объектов» in hand.
 */
export async function pointCentres(page: Page, names: readonly string[]): Promise<[number, number][]> {
  await chooseDrawingTool(page, 'Перенести точку — двигать точки');
  const spots: [number, number][] = [];
  for (const name of names) spots.push(await findPointSpot(page, name, { preferInterior: true }));
  await chooseDrawingTool(page, 'Выбрать — выбор объектов');
  return spots;
}

/** The values of the vertex table fields — they show what exactly moved. */
export function vertexInputs(page: Page): Locator {
  return page.locator('table.coords input');
}

/**
 * A point by coordinates: the form lives in «Добавить построение», while the list of ready points is in
 * the catalogue, so the helper returns the column to where the point is visible.
 */
export async function addPointByCoords(page: Page, x: string, y: string, z: string): Promise<void> {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('coords');
  await page.getByLabel('Координата x новой точки').fill(x);
  await page.getByLabel('Координата y новой точки').fill(y);
  await page.getByLabel('Координата z новой точки').fill(z);
  await page.getByRole('button', { name: 'Добавить точку' }).click();
  await openObjectCatalog(page);
}

/** The length unit is chosen from a list: «без единицы», «масштаб a», «см» and so on. */
export async function chooseScale(page: Page, label: string): Promise<void> {
  await openFigureEditor(page, false);
  await page.getByLabel('Единица длины', { exact: true }).selectOption({ label });
}

/**
 * A link to a scene. Without an account the platform puts the scene right into the address — exactly this
 * form is what the tests check: there is no cloud in the offline build.
 */
export async function copyShareLink(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('dialog', { name: 'Поделиться задачей' }).getByRole('button', { name: 'Готово' }).click();
  return url;
}

/** Open the canonical editor below the readable statement. */
export async function openTaskFields(page: Page): Promise<void> {
  await openWorkPanel(page, 'problem');
  const edit = page.locator('.task-edit');
  if (await edit.isVisible()) await edit.click();
  await expect(page.locator('#task-data-slots')).toBeVisible();
}

/** A linked-statement shortcut, used only when a test exercises the prose's shared field state. */
export function taskFieldToken(page: Page, label: string): Locator {
  return page.locator(`.task-panel .statement-token__value[title^=${JSON.stringify(`${label}:`)}]:visible`).first();
}

/** The mathematical label inside a reading link. */
export function taskFieldLabel(page: Page, label: string): Locator {
  return taskFieldToken(page, label).locator('.statement-token__label');
}

/** Open the canonical field's name picker through its explicit full-size action. */
export async function openTaskField(page: Page, label: string): Promise<Locator> {
  await openTaskFields(page);
  const row = page.locator('.question-field:visible').filter({ has: page.getByText(label, { exact: true }) });
  await expect(row).toBeVisible();
  const edit = row.locator('.question-field__edit');
  if (await edit.isVisible()) await edit.click();
  const names = row.locator('.question-field__actions button[aria-controls]');
  // A preceding field may already have handed this same name session to the row.
  // Never toggle an auto-opened next picker closed while filling it.
  if ((await names.getAttribute('aria-expanded')) !== 'true') await names.click();
  await expect(row.locator('.question-operand-picker')).toBeVisible();
  return row;
}

/** Explicitly arm one mathematical field for the next drawing press. */
export async function armTaskField(page: Page, label: string): Promise<Locator> {
  await openTaskFields(page);
  const row = page.locator('.question-field:visible').filter({ has: page.getByText(label, { exact: true }) });
  const edit = row.locator('.question-field__edit');
  if (await edit.isVisible()) await edit.click();
  const button = row.locator('.question-field__actions > button').first();
  if (!(await button.getAttribute('class'))?.includes('is-active')) await button.click();
  await expect(row).toHaveClass(/is-active/);
  return row;
}

/** Name ordered points within the continuous remaining-question input session. */
export async function fillTaskField(page: Page, label: string, names: readonly string[]): Promise<void> {
  for (const name of names) {
    const surface = await openTaskField(page, label);
    await surface.getByRole('button', { name: new RegExp(`^(Точка|Point) ${displayName(name)}$`) }).click();
  }
}

/** Fits the figure directly, or chooses a standard camera view in the «Вид» list. */
export async function chooseCameraView(page: Page, name: string): Promise<void> {
  if (name === 'вписать') {
    await page.locator('.center-tabs').getByRole('button', { name: 'Вписать фигуру', exact: true }).click();
    return;
  }
  const panel = await openViewMenu(page);
  await panel.getByRole('button', { name, exact: true }).click();
  await closeDisplayMenu(page);
}

/** The one line current-method disclosure of the task panel and its opener. */
export function methodLine(page: Page): Locator {
  return page.locator('.method-line:visible');
}

/**
 * The current-method control of the method line that is on screen. The task panel stays in the document, inert, while the
 * walkthrough is open, and the walkthrough carries the same line; only the one a person can press counts.
 */
export function methodChange(page: Page): Locator {
  return page.getByRole('button', { name: /^(Метод решения|Solution method):/ }).filter({ visible: true });
}

/**
 * The method list of the task panel (or of the walkthrough, which carries the same line): one radio per
 * method, opened by the current-method control. Opens it when it is folded and returns the radio group.
 */
export async function openMethodChoice(page: Page): Promise<Locator> {
  let group = page.getByRole('group', { name: /^(Метод решения|Solution method)$/, exact: true }).filter({ visible: true });
  if (!(await group.isVisible()) && !(await methodChange(page).isVisible())) await openWorkPanel(page, 'problem');
  group = page.getByRole('group', { name: /^(Метод решения|Solution method)$/, exact: true }).filter({ visible: true });
  if (!(await group.isVisible())) await methodChange(page).click();
  await expect(group).toBeVisible();
  return group;
}

/** Folds the method list again, when it is open. */
async function closeMethodChoice(page: Page): Promise<void> {
  const change = methodChange(page);
  if (await change.isVisible()) {
    if ((await change.getAttribute('aria-expanded')) === 'true') await change.click();
  }
}

/** The radio of a method by its code (`coordinate`, `synthetic`, `traces`, `volume`). */
function methodRadio(group: Locator, code: string): Locator {
  return group.locator(`input[type="radio"][value="${code}"]`);
}

/** Choose from expanded authoring rows or from the Solution card's compact disclosure. */
export async function chooseMethod(page: Page, code: string): Promise<void> {
  // Formula-only tasks render this name only after the coordinate/formula code is selected.
  // A saved formula task can already be in that state before this helper is called.
  const formula = page.locator('.solution-method__name').filter({ visible: true });
  const formulaName = /^(По формулам тела|Formulas for the solid)$/u;
  if (code === 'coordinate') {
    if (!(await formula.isVisible()) && !(await methodChange(page).isVisible())) await openWorkPanel(page, 'problem');
    if (await formula.isVisible()) {
      await expect(formula).toHaveText(formulaName);
      return;
    }
  }
  const group = await openMethodChoice(page);
  const radio = methodRadio(group, code);
  const selectedName = (await radio.locator('..').locator('strong').textContent())!.trim();
  expect(selectedName).not.toBe('');
  if (await radio.isChecked()) await closeMethodChoice(page);
  else await radio.click();
  // Wait for the actual selected state, including the deliberate switch from choices
  // to the body's sole formula argument; no menu opener remains in that state.
  await expect
    .poll(async () => {
      if (await group.isVisible()) return await methodRadio(group, code).isChecked();
      if (code === 'coordinate' && (await formula.isVisible()))
        return (await formula.textContent())!.trim() === selectedName && formulaName.test(selectedName);
      const change = methodChange(page);
      if (!(await change.isVisible())) return false;
      return (
        (await change.getAttribute('aria-expanded')) === 'false' && (await change.locator('strong').textContent())!.trim() === selectedName
      );
    })
    .toBe(true);
}

/** Which method the line names: opens the list, reads the checked radio, folds it. */
export async function expectMethod(page: Page, code: string): Promise<void> {
  const group = await openMethodChoice(page);
  await expect(methodRadio(group, code)).toBeChecked();
  await closeMethodChoice(page);
}

/** Whether a method can answer the task: its radio is enabled or disabled (and says why). */
export async function expectMethodAvailable(page: Page, code: string, available: boolean): Promise<void> {
  const group = await openMethodChoice(page);
  const radio = methodRadio(group, code);
  if (available) await expect(radio).toBeEnabled();
  else await expect(radio).toBeDisabled();
  await closeMethodChoice(page);
}

/** The «Библиотека» button of the top bar. */
export function libraryButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Библиотека', exact: true });
}

/** The open library dialog. */
export function libraryDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Библиотека', exact: true });
}

/** How `openTaskbookPreview` finds the task in the task book list. */
export interface TaskbookPick {
  /** The figure filter's option value, for a task that is easier to find under a filter. */
  figure?: string;
  /** Type the title into the search field first (default): the collection is paged, so a task is found by name, not by being near the top. */
  search?: boolean;
  /** Match the whole title: “…: diagonal section” is also the start of “…: diagonal section BB₁D”. */
  exact?: boolean;
}

/** Opens the task book on a task by its title and shows its preview; returns the library dialog and the preview. */
export async function openTaskbookPreview(page: Page, title: string, pick: TaskbookPick = {}) {
  await libraryButton(page).click();
  const dialog = libraryDialog(page);
  await dialog.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await dialog.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  const reset = dialog.getByRole('button', { name: 'Сбросить отбор', exact: true });
  if (await reset.isVisible()) await reset.click();
  if (pick.figure) await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption(pick.figure);
  if (pick.search !== false) await dialog.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  const items = dialog.locator('.library-item');
  await (pick.exact ? items.filter({ has: page.getByText(title, { exact: true }) }) : items.filter({ hasText: title })).first().click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  await expect(preview).toContainText(title);
  return { dialog, preview };
}

/**
 * Puts a task of the task book on the board, confirming the replacement of the scene that is there,
 * and waits until the board shows it: the task's title in the title field and the scene drawn.
 */
export async function openTaskbookTask(page: Page, title: string, pick: TaskbookPick = {}): Promise<void> {
  const { dialog, preview } = await openTaskbookPreview(page, title, pick);
  await preview.getByRole('button', { name: 'Открыть копию', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expectOpenedTask(page, title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
  // Opening a task is followed by its visible authoring surface, through ordinary navigation.
  await openWorkPanel(page, 'problem');
}

/**
 * The top bar's “More” disclosure: opens it when it is closed and returns its panel. The same
 * control serves every width, so a spec does not branch on the viewport to reach a command.
 */
export async function openMore(page: Page): Promise<Locator> {
  const trigger = page.locator('.topbar').getByRole('button', { name: /^(Ещё|More)$/ });
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  const panel = page.locator('.topbar__panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** Presses a command of the “More” panel by its exact label (opening the panel first). */
export async function moreItem(page: Page, name: string | RegExp): Promise<void> {
  const panel = await openMore(page);
  await panel.getByRole('button', { name, exact: typeof name === 'string' }).click();
}

/** The interface-language select, which lives in “More → Settings for this device”. */
export async function languageSelect(page: Page): Promise<Locator> {
  await openMore(page);
  return page.getByLabel(/^(Language|Язык)$/);
}

/** Closes the “More” disclosure when it is open. */
export async function closeMore(page: Page): Promise<void> {
  const trigger = page.locator('.topbar').getByRole('button', { name: /^(Ещё|More)$/ });
  if ((await trigger.getAttribute('aria-expanded')) === 'true') await trigger.click();
}

/** The account row of “More”, opening the panel first. Pressing it opens the account window. */
export async function accountRow(page: Page): Promise<Locator> {
  const panel = await openMore(page);
  return panel.getByRole('button', { name: /^Аккаунт и облако/ });
}

/**
 * Waits until the account row reports the sign-in state. The panel stays folded: the state is
 * read from the row's own marker, so this also works behind an open dialog.
 */
export async function expectAuth(page: Page, status: 'signed-in' | 'signed-out'): Promise<void> {
  await expect(page.locator('.topbar__item-meta[data-auth]')).toHaveAttribute('data-auth', status);
}

/** Open Appearance explicitly before editing its secondary style choices. */
export async function openAppearance(inspector: Locator): Promise<void> {
  await expect(inspector.locator('.object-appearance')).toBeVisible();
  const toggle = inspector.locator('.object-appearance__toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(inspector.locator('.object-appearance__body')).toBeVisible();
  await openLines(inspector);
}

/** Opens the group of lines, where the direction of a vector stands beside the constructions on a line. */
async function openLines(inspector: Locator): Promise<void> {
  const lines = inspector.locator('.panel-disclosure > button').filter({ hasText: /^Прямые и отрезки$/ });
  if ((await lines.count()) > 0 && (await lines.getAttribute('aria-expanded')) !== 'true') await lines.click();
}

/** Opens a prepared state as a file: the way to a state the screen itself would not let one reach. */
export async function openDocumentState(page: Page, state: AppState, locale: 'ru' | 'en' = 'ru'): Promise<void> {
  const libraryName = locale === 'ru' ? 'Библиотека' : 'Library';
  await page.getByRole('button', { name: libraryName, exact: true }).click();
  const modal = page.getByRole('dialog', { name: libraryName, exact: true });
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: locale === 'ru' ? 'Открыть файл' : 'Open file', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  const replace = page.getByRole('dialog', { name: locale === 'ru' ? 'Открыть другую задачу?' : 'Open another problem?' });
  // The file is read asynchronously, so the question may arrive after the chooser returned: an
  // instant `isVisible` check misses it and leaves the backdrop over the page. The question is
  // asked only over unsaved work, hence it may also never come.
  await replace.waitFor({ state: 'visible', timeout: 5_000 }).then(
    () => replace.getByRole('button', { name: locale === 'ru' ? 'Открыть задачу' : 'Open problem', exact: true }).click(),
    () => undefined,
  );
  await expect(modal).toBeHidden();
  await page.waitForSelector('.viewport canvas');
}

/**
 * A library task opened with a saved method the list refuses to offer for it: the radio of a
 * method that cannot answer the task is disabled, so such a lesson only arrives from a file or an
 * earlier edit (the refusal and its recovery are what is checked then).
 */
export async function openLibraryTaskWithMethod(page: Page, title: string, method: SolutionMethod): Promise<void> {
  const task = LIBRARY.find((candidate) => candidate.title === title);
  if (!task) throw new Error(`No library task titled «${title}»`);
  let state = reducer(createInitialState(), { type: 'load-library-task', task });
  state = reducer(state, { type: 'set-solution-method', method });
  await openDocumentState(page, state);
}

/** The solution walkthrough's card (D-099): the statement and the steps beside the drawing. */
export function walkthroughCard(page: Page): Locator {
  return page.getByTestId('walkthrough');
}

/** «Разбор решения» in the problem column: the one press that opens the walkthrough. */
export function walkthroughEntry(page: Page): Locator {
  return page.getByRole('button', { name: /^(Разбор решения|Solution walkthrough)$/, exact: true });
}

/**
 * Opens the walkthrough, or resumes the freshly restored card already on screen.
 * `tap` is for the interactive board, where the press is a finger and not a mouse click.
 */
export async function openWalkthrough(page: Page, options: { tap?: boolean; timeout?: number } = {}): Promise<Locator> {
  const entry = walkthroughEntry(page);
  const card = walkthroughCard(page);
  if (!(await card.isVisible())) await openWorkPanel(page, (await card.count()) ? 'solution' : 'problem');
  await expect
    .poll(async () => (await card.isVisible()) || ((await entry.isVisible()) && (await entry.isEnabled())), {
      timeout: options.timeout ?? 30_000,
    })
    .toBe(true);
  if (!(await card.isVisible())) {
    if (options.tap) await entry.tap();
    else await entry.click();
  }
  await expect(card).toBeVisible({ timeout: options.timeout });
  await nextFrames(page, 3);
  return card;
}

/** «Показать все шаги» of the card: every step becomes a row of the list. */
export async function showAllSteps(page: Page): Promise<void> {
  await walkthroughCard(page).getByRole('button', { name: 'Показать все шаги', exact: true }).click();
}

/** «Показать ответ» of the card. */
export async function showAnswer(page: Page): Promise<void> {
  await walkthroughCard(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
}

/**
 * Puts the nth revealed step (from 1) in focus: its row is pressed and its formulas, note and
 * views are written out under it. The steps before and after stay compact rows.
 */
export async function focusStep(page: Page, number: number, options: { tap?: boolean } = {}): Promise<Locator> {
  const rows = walkthroughCard(page).locator('.steps > li');
  const row = rows.nth(number - 1);
  // The middle of a title can be an object reference that pins a highlight.
  const target = row.locator('button.step .step__number');
  if (options.tap) await target.tap();
  else await target.click();
  await expect(row.locator('button.step')).toHaveAttribute('aria-current', 'step');
  return row;
}

/** Everything the opened steps write out, read by putting each of them in focus in turn. */
export async function stepsText(page: Page): Promise<string> {
  const texts: string[] = [];
  await forEachStep(page, async (row) => {
    texts.push((await row.textContent()) ?? '');
  });
  return texts.join('\n');
}

/** The rows of the card's list of steps, or those whose title matches. */
export function stepRows(page: Page, title?: string | RegExp): Locator {
  const rows = walkthroughCard(page).locator('.steps > li');
  return title === undefined ? rows : rows.filter({ has: page.locator('.step__title').filter({ hasText: title }) });
}

/**
 * Puts the first step with this title in focus and returns its row: the title, and under it the
 * formulas, note and views, which only the focused step writes out.
 */
export async function openStep(page: Page, title: string | RegExp): Promise<Locator> {
  const row = stepRows(page, title).first();
  await row.locator('button.step').click();
  await expect(row.locator('button.step')).toHaveAttribute('aria-current', 'step');
  return row;
}

/** Puts every opened step in focus in turn, so a check can read the whole proof, one step written out at a time. */
export async function forEachStep(page: Page, visit: (row: Locator, index: number) => Promise<void>): Promise<void> {
  const count = await stepRows(page).count();
  for (let index = 0; index < count; index += 1) {
    const row = stepRows(page).nth(index);
    await row.locator('button.step').click();
    await expect(row.locator('button.step')).toHaveAttribute('aria-current', 'step');
    await visit(row, index);
  }
}

/** «Вернуться к задаче»: leaves the walkthrough for the problem column. */
export async function exitWalkthrough(page: Page): Promise<void> {
  await openWorkPanel(page, 'solution');
  await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true });
  await expect(walkthroughCard(page)).toHaveCount(0);
  await expect(page.locator('.step-remote')).toHaveCount(0);
}

/** Open the named mathematical group before using its action, as a teacher does. */
export async function inspectorAction(page: Page, name: string): Promise<Locator> {
  await openWorkPanel(page, 'construction');
  const inspector = page.locator('.column--left .object-inspector:visible');
  const action = page.getByRole('button', { name, exact: true, includeHidden: true });
  const disclosure = inspector.locator('.panel-disclosure').filter({ has: action });
  if (await disclosure.count()) {
    const toggle = disclosure.locator(':scope > button');
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  }
  return inspector.getByRole('button', { name, exact: true });
}

/** Open wording controls without toggling an editor that is already open. */
export async function openStatementEditor(page: Page): Promise<void> {
  await openWorkPanel(page, 'problem');
  const editTask = page.getByRole('button', { name: 'Изменить задачу', exact: true });
  if (await editTask.isVisible()) await editTask.click();
  const button = page.locator('.statement-mode__actions button');
  await expect(button).toBeVisible();
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
}
