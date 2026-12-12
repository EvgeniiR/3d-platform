import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask, loadLibraryTask } from '../src/tasks/library';
import { assembleSolveInput } from '../src/tasks/taskSolveInput';
import { solve } from '../src/solve/solvers';
import { vEq } from '../src/math/vec3';
import type { SolutionMethod } from '../src/solve/types';
import { focusStep, nextFrames, openDocumentState, openWalkthrough, waitForScene, waitForStoredWork, walkthroughCard } from './helpers';

const cases: [string, SolutionMethod, string | RegExp, string[], ('ru' | 'en')?][] = [
  ...['school-box-triangular-section', 'school-pyramid4-trapezoid-section'].flatMap((id) =>
    (['ru', 'en'] as const).map((locale): [string, SolutionMethod, string, string[], 'ru' | 'en'] => [
      id,
      'synthetic',
      'section-area-root',
      [],
      locale,
    ]),
  ),
  ...(['ru', 'en'] as const).map((locale): [string, SolutionMethod, string, string[], 'ru' | 'en'] => [
    'supplement1-cube-hexagon',
    'traces',
    'section-area-root',
    ['P₁', 'K', 'L', 'P₂', 'M', 'P₃'],
    locale,
  ]),
  ['supplement1-cube-parallel-bc1', 'traces', /^A_\{1\}ACC_\{1\}\\text/, ['A₁C', 'AC₁', 'O'], 'ru'],
  ['supplement1-cube-parallel-bc1', 'traces', /O\\in \[MP_\{1\}\]/, ['A₁C', 'AC₁', 'MP₁', 'O'], 'en'],
  ['supplement1-prism-construct-section-pentagon', 'traces', /C\\in \[BX\]/, ['M', 'C', 'X'], 'ru'],
  ['supplement1-prism-proof-planes-side-centres', 'coordinate', 'prism-centre-translation', ['O₁', 'O₂', 'O₃'], 'en'],
  ...(['ru', 'en'] as const).map((locale): [string, SolutionMethod, RegExp, string[], 'ru' | 'en'] => [
    'cube-line-plane',
    'synthetic',
    /^C_\{1\}O=\(C_\{1\}CA\)\\cap\(BDC_\{1\}\)$/,
    ['CO', 'CC₁', 'C₁O', 'O', '∠CC₁O'],
    locale,
  ]),
  ['cube-planes-angle', 'synthetic', /^\\operatorname\{tg\}\\varphi=/, ['∠CHC₁'], 'ru'],
  [
    'supplement1-cube-polyhedron-volume-face-centres',
    'synthetic',
    /^V=.*O_\{1\}O\+OO_\{2\}/,
    ['O₁', 'O₂', 'O₃', 'O₄', 'O₅', 'O₆', 'O'],
    'ru',
  ],
  [
    'supplement1-cube-polyhedron-volume-face-centres',
    'synthetic',
    /^V=.*O_\{1\}O\+OO_\{2\}/,
    ['O₁', 'O₂', 'O₃', 'O₄', 'O₅', 'O₆', 'O'],
    'en',
  ],
  ['supplement1-prism-plane-bm-parallel-nk', 'synthetic', /^\\dfrac\{AL\}\{LC\}=\\dfrac\{AM\}\{CX\}$/, ['L', 'C', 'X', 'A', 'M'], 'ru'],
  ['supplement1-prism-plane-bm-parallel-nk', 'synthetic', /^\\dfrac\{AL\}\{LC\}=\\dfrac\{AM\}\{CX\}$/, ['L', 'C', 'X', 'A', 'M'], 'en'],
  ['cube-distance-skew', 'synthetic', /^S_\{BC_\{1\}D\}=.*=8\\sqrt\{3\}$/, ['B', 'C₁', 'D'], 'ru'],
  ['cube-distance-skew', 'synthetic', /^S_\{BC_\{1\}D\}=.*=8\\sqrt\{3\}$/, ['B', 'C₁', 'D'], 'en'],
  ['school-pyramid6-parallel-section', 'synthetic', 'section-area-root', [], 'ru'],
  ['school-sphere-latitude-section', 'coordinate', 'body-section-circle', ['r', 'R', 'O', 'O₁']],
  ['school-cone-half-height-section', 'coordinate', 'body-section-circle', ['r', 'R', 'O', 'S']],
  ['school-prism6-triangle-altitude', 'synthetic', /^AC\\cdot AF_\{1\}=CF_\{1\}\\cdot AH$/, ['AC', 'AF₁', 'CF₁', 'AH', 'H']],
  ['cube-distance-skew', 'coordinate', 'common-perpendicular', ['AB₁', 'BC₁', 'n']],
  ['school-prism3-diagonal-base-edge', 'coordinate', 'coordinate-base', ['A', 'B', 'C', 't'], 'ru'],
  ['school-pyramid3-vertex-face-distance', 'coordinate', 'coordinate-base', ['A', 'B', 'C', 't', 'O'], 'en'],
  ['school-prism3-skew-diagonals-angle', 'coordinate', 'cos-angle', ['AB₁', 'BC₁', 'φ'], 'ru'],
  ['school-pyramid3-skew-opposite-edges', 'coordinate', 'skew-median-plane-foot', ['AB', 'CS', 'OS', 'M', 'O', 'H', 'MH'], 'en'],
  ['cube-distance-skew', 'volume', /^S_\{AB_\{1\}D_\{1\}\}=.*=8\\sqrt\{3\}$/, ['A', 'B₁', 'D₁'], 'ru'],
  ['cube-distance-skew', 'volume', /^V_\{D_\{1\}BAB_\{1\}\}=.*=\\dfrac\{32\}\{3\}$/, ['B', 'A', 'B₁', 'D₁', 'A₁', 'A₁D₁'], 'en'],
  ['supplement1-cube-kind-parallel-d1cek', 'traces', /^EM=\\tfrac12AA_\{1\}$/, ['M', 'EM', '(?:BA₁|A₁B)', '(?:D₁C|CD₁)'], 'ru'],
  ['supplement1-cube-parallel-d1cek', 'traces', 'section-area-root', [], 'en'],
  ['prism6-diagonals', 'synthetic', /^\\angle AOB=\\dfrac\{360\^\\circ\}\{6\}=60\^\\circ$/, ['AD', 'BE', 'OA', 'OB', 'O', '∠AOB']],
];

for (const [id, method, selector, labels, locale = 'ru'] of cases) {
  test(`${id} / ${method} / ${locale}: its mathematical witnesses survive direct navigation and reopening`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 120_000));
    const task = findLibraryTask(id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const scene = loaded.loaded.scene;
    let state = { ...createInitialState(), scene, templateId: task.template.id, templateParams: task.template.params };
    state = reducer(state, { type: 'set-task-kind', kind: task.kind });
    state = { ...state, slots: loaded.loaded.slots, solutionMethod: method };
    const input = { ...assembleSolveInput({ scene, taskKind: task.kind, slots: loaded.loaded.slots }), method };
    const result = solve(task.kind, input);
    if (!result.ok) throw Error(result.error);
    let index = result.solution.steps.findIndex((step) =>
      typeof selector === 'string' ? step.id === selector : step.lines.some((line) => selector.test(line)),
    );
    let focusedLabels = labels;
    if (selector === 'section-area-root') {
      if (result.diagnostics?.kind !== 'semantic-proof') throw Error('A focused contour needs a checked section');
      const { proof, blocks } = result.diagnostics;
      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      if (root.kind !== 'section-area-sq') throw Error('Missing section area root');
      const block = Object.entries(blocks).find(([, applications]) => applications.includes(proof.root.app));
      if (!block) throw Error('Missing section reading block');
      index = result.solution.steps.findIndex((step) => step.id === block[0]);
      const step = result.solution.steps[index];
      focusedLabels = root.cycle.map((point) => {
        const cue = step.cues.find((cue) => cue.kind === 'point' && vEq(cue.at, proof.points[point]));
        if (!cue || cue.kind !== 'point' || !cue.label) throw Error('A focused area needs every contour vertex');
        return cue.label;
      });
      if (labels.length) expect([...focusedLabels].sort()).toEqual([...labels].sort());
    }
    expect(index).toBeGreaterThanOrEqual(0);
    await page.goto(`/?lang=${locale}`);
    await waitForScene(page);
    await openDocumentState(page, state, locale);
    const board = test.info().project.name === 'board';
    const card = walkthroughCard(page);
    for (const reopened of [false, true]) {
      if (reopened) {
        await waitForStoredWork(page);
        await page.reload();
        await waitForScene(
          page,
          true,
          scene.points.map((point) => point.name),
        );
        await expect(card).toBeVisible({ timeout: Math.max(test.info().timeout, 60_000) });
      } else {
        await openWalkthrough(page, { tap: board, timeout: Math.max(test.info().timeout, 60_000) });
      }
      const showAll = card.getByRole('button', {
        name: locale === 'ru' ? 'Показать все шаги' : 'Show all steps',
        exact: true,
      });
      const collapse = card.getByRole('button', {
        name: locale === 'ru' ? 'Свернуть шаги' : 'Collapse steps',
        exact: true,
      });
      if (reopened) {
        await expect(collapse).toBeVisible();
      } else {
        if (board) await showAll.tap();
        else await showAll.click();
      }
      for (const step of [index + 1, 1, index + 1]) {
        await focusStep(page, step, { tap: board });
        await nextFrames(page);
        await expect(card.locator('[data-highlighted]')).toHaveCount(0);
        if (step !== index + 1) continue;
        for (const label of focusedLabels) {
          // A segment the step measures is lettered once, with its length.
          const cue = page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: new RegExp(`^${label}(?: = .+)?$`) });
          await expect(cue).toHaveCount(1);
          await expect(cue).toBeVisible();
        }
        await expect(walkthroughCard(page).getByTestId('walkthrough-step').locator('.katex-error')).toHaveCount(0);
      }
      await page.screenshot({ path: test.info().outputPath(`${id}-${reopened ? 'reopened' : 'direct'}.png`), fullPage: true });
    }
  });
}
