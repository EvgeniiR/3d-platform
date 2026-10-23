import katex from 'katex';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildSolveInput } from '../src/app/solveInput';
import { createInitialState, reducer } from '../src/app/store';
import { solve } from '../src/solve/solvers';
import type { SolutionMethod } from '../src/solve/types';
import { LIBRARY } from '../src/tasks/library';
import { FORMULA_FIT_LEAST } from '../src/ui/atoms';
import { forEachStep, openDocumentState, openWalkthrough, showAllSteps, waitForScene, walkthroughCard, walkthroughEntry } from './helpers';

/**
 * Every line of a proof fits the walkthrough card (D-099). A line wider than the card is drawn
 * smaller (`Formula`'s `fit`, never below `FORMULA_FIT_LEAST`) instead of scrolling sideways.
 *
 * Two checks, at the two sizes the board is used at, with the largest text size chosen:
 * - the whole library: the lines of every task under every method it offers are computed here,
 *   rendered by KaTeX in the real card of one open walkthrough at the smallest size the fit
 *   allows, broken as the card breaks a line that is too long even then, and measured in one page —
 *   a line that still overflows (one piece wider than the card) would scroll at any size. Solving the
 *   whole library takes minutes, so it is swept in `LIBRARY_SLICES` separately parameterized tests,
 *   each solving every n-th task, and a slice is solved once per worker for both sizes;
 * - the real card: every step of the tasks with the widest lines is put in focus in turn, and no
 *   line of the card scrolls.
 */
const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
];
const LIBRARY_SLICES = 24;
const WIDE_TASKS = ['school-prism3-skew-diagonals-angle', 'cube-midpoint-angle'];

/**
 * The task with the largest size of the drawings' text the teacher can choose ("View → Size"):
 * the walkthrough's formulas follow it, so it is where a line is widest and the fit is needed.
 */
const loaded = (id: string) => {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(`No library task ${id}`);
  return reducer(reducer(createInitialState(), { type: 'load-library-task', task }), {
    type: 'set-presentation',
    key: 'labelScale',
    value: 'huge',
  });
};

/** The narrow shells keep the problem in a drawer: its tab opens it before the walkthrough can be entered. */
async function openProblemDrawer(page: Page): Promise<void> {
  const tab = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача', exact: true });
  if ((await tab.isVisible()) && (await tab.getAttribute('aria-expanded')) !== 'true') await tab.click();
}

const sliceLines = new Map<number, Map<string, string>>();

/** The distinct lines of the slice's library tasks under every method each offers, with where each came from. */
function libraryLines(slice: number): Map<string, string> {
  const known = sliceLines.get(slice);
  if (known) return known;
  const lines = new Map<string, string>();
  for (const task of LIBRARY.filter((_, index) => index % LIBRARY_SLICES === slice)) {
    for (const method of task.methods ?? (['coordinate'] as SolutionMethod[])) {
      let state = reducer(createInitialState(), { type: 'load-library-task', task });
      state = reducer(state, { type: 'set-solution-method', method });
      const outcome = solve(state.taskKind, {
        ...buildSolveInput(state),
        method: state.solutionMethod,
        route: state.solutionRoute,
        scale: state.scale,
      });
      if (!outcome.ok) continue;
      for (const step of outcome.solution.steps)
        for (const line of step.lines) if (!lines.has(line)) lines.set(line, `${task.id}/${method}: ${step.id}`);
    }
  }
  sliceLines.set(slice, lines);
  return lines;
}

for (const size of SIZES) {
  test.describe(`at ${size.width}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/');
      await waitForScene(page);
    });

    for (let slice = 0; slice < LIBRARY_SLICES; slice += 1) {
      test(`every formula of the library fits the card at its smallest fitted size — slice ${slice + 1} of ${LIBRARY_SLICES}`, async ({
        page,
      }) => {
        const lines = libraryLines(slice);
        expect(lines.size, 'the slice of the library gave formulas').toBeGreaterThan(10);
        await openDocumentState(page, loaded(WIDE_TASKS[0]));
        await openProblemDrawer(page);
        await openWalkthrough(page);
        await showAllSteps(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const html = [...lines.entries()].map(([tex, origin]) => ({
          origin,
          tex,
          html: katex.renderToString(tex, { throwOnError: false, displayMode: true, strict: false }),
        }));
        const tooWide = await page.evaluate(
          ({ rendered, fit }) => {
            const lines = document.querySelector('[data-testid="walkthrough"] .walkthrough__lines');
            if (!lines) throw new Error('no step is open on the card');
            const host = lines.cloneNode(false) as HTMLElement;
            lines.after(host);
            const found: string[] = [];
            for (const item of rendered) {
              host.innerHTML = `<span class="formula formula--block" style="--formula-fit:${fit}" data-wrap>${item.html}</span>`;
              const node = host.firstElementChild as HTMLElement;
              if (node.scrollWidth > node.clientWidth + 1)
                found.push(`${item.origin}: ${item.tex} (${node.scrollWidth} > ${node.clientWidth})`);
            }
            host.remove();
            return found;
          },
          { rendered: html, fit: FORMULA_FIT_LEAST },
        );
        expect(tooWide).toEqual([]);
      });
    }

    test('no line of the steps with the widest formulas scrolls on the card', async ({ page }) => {
      for (const id of WIDE_TASKS) {
        await openDocumentState(page, loaded(id));
        await openProblemDrawer(page);
        if (!(await walkthroughEntry(page).isEnabled())) continue;
        await openWalkthrough(page);
        await showAllSteps(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const scrolling: string[] = [];
        let measured = 0;
        await forEachStep(page, async (row) => {
          const blocks = row.locator('.walkthrough__lines .formula--block');
          measured += await blocks.count();
          scrolling.push(
            ...(await blocks.evaluateAll((nodes) =>
              nodes
                .filter((node) => node.scrollWidth > node.clientWidth + 1)
                .map((node) => `${node.querySelector('annotation')?.textContent} (${node.scrollWidth} > ${node.clientWidth})`),
            )),
          );
        });
        expect(measured, `${id}: formulas were measured`).toBeGreaterThan(3);
        expect(scrolling, id).toEqual([]);
        await walkthroughCard(page).getByRole('button', { name: 'Вернуться к задаче', exact: true }).click();
      }
    });
  });
}
