import katex from 'katex';
import { localesFor } from '../../test/deep.testSupport';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radSquare, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { radFromRat } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { Scene } from '../../model/types';
import type { LineRef } from '../claim/types';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { NOTE_BUDGET } from '../types';
import { prepareSkew } from './prepare';
import { SKEW_RULES } from './registry';
import { solveSkew } from './solve';
import { renderSkewSolution } from './templates';
import { skewMethodPolicy } from './methodPolicy';
import { BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

// References and absolute presentation ceilings are fixed before implementation tuning.
// Synthetic pyramid reference: O is the square centre, M the midpoint of CD; OH is the
// altitude to SM in right triangle SOM. CD is perpendicular to (SOM), so OH is normal
// to (SCD). Similarity/projection gives d(A,SCD)=2OH; AB parallel CD reduces the pair.
// Box reference: BC joins B on AB and C on CC1 and is perpendicular to both.
// Human teaching review is pending; held-out membership does not certify pedagogy.
// These dimension/orbit cases are assigned before any search or presentation tuning.
function input(scene: Scene, first: LineRef, second: LineRef) {
  return { ...assembleSolveInput({ scene, slots: { l1: [...first], l2: [...second] } }), method: 'synthetic' as const };
}
function certify(scene: Scene, first: LineRef, second: LineRef, squared: Rad, maxSteps: number) {
  const taskInput = input(scene, first, second),
    prepared = prepareSkew(taskInput);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
  const result = solveSkew(taskInput, { rules: SKEW_RULES });
  expect(result.status, JSON.stringify(result.status === 'render-error' ? result.error : result.status)).toBe('proved');
  if (result.status !== 'proved') throw new Error(JSON.stringify(result));
  expect(result.attempts.map((attempt) => attempt.id)).toEqual([prepared.ordinary.owner]);
  expect(radEq(result.squared, squared)).toBe(true);
  const [a, b, c, d] = [...taskInput.slots.l1, ...taskInput.slots.l2].map((point) => point.position);
  const normal = vCross(vSub(b, a), vSub(d, c));
  expect(radEq(result.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
  const checked = replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
    context: prepared.context,
    goalPolicy: skewMethodPolicy(result.snapshot, prepared.question, 'geometry'),
  });
  expect(checked.ok).toBe(true);
  expect(
    replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, { validate: () => false }, { context: prepared.context })
      .ok,
  ).toBe(false);
  const root = result.store[result.candidate.root.app],
    rule = SKEW_RULES.find((entry) => entry.id === root.rule)!;
  const premises = root.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
  for (let omitted = 0; omitted < premises.length; omitted++)
    expect(
      rule.check(
        result.snapshot,
        root.binding,
        premises.filter((_, i) => i !== omitted),
      ),
    ).toBeNull();
  if (root.binding.kind === 'distance.lines-plane') {
    const unrelated = premises.map((claim) =>
      claim.kind === 'not-parallel-directions'
        ? { ...claim, first: root.binding.kind === 'distance.lines-plane' ? root.binding.second : first, second: ['B', 'C'] as LineRef }
        : claim,
    );
    expect(rule.check(result.snapshot, root.binding, unrelated)).toBeNull();
    const witness = result.proof.applications.find((app) => app.rule === 'section.native-face')!;
    const store = { ...result.store };
    delete store[witness.id];
    expect(
      replay(result.snapshot, result.candidate, store, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context }).ok,
    ).toBe(false);
  }
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const rendered = renderSkewSolution(result.snapshot, result.proof, SKEW_RULES, prepared.question, result.renderPlan);
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(maxSteps);
    expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
    for (const step of rendered.solution.steps) {
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
    }
  }
  return result;
}
afterEach(() => setAppLocale('ru'));
describe('native square-pyramid and box-axis skew references', () => {
  it('sweeps all native box axis-edge pairs against the independent exact oracle', () => {
    const scene = templateScene('box', { a: '2', b: '7', c: '11' });
    const vertices = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
    const edges = BOX_VERTEX_BITS.flatMap((bits, i) =>
      BOX_VERTEX_BITS.flatMap((other, j) => {
        const axes = bits.flatMap((bit, axis) => (bit !== other[axis] ? [axis] : []));
        return i < j && axes.length === 1 ? [{ line: [vertices[i], vertices[j]] as LineRef, axis: axes[0], bits }] : [];
      }),
    );
    let covered = 0;
    for (let i = 0; i < edges.length; i++)
      for (let j = i + 1; j < edges.length; j++) {
        const first = edges[i],
          second = edges[j];
        if (first.axis === second.axis || first.line.some((point) => second.line.includes(point))) continue;
        const normalAxis = [0, 1, 2].find((axis) => axis !== first.axis && axis !== second.axis)!;
        if (first.bits[normalAxis] === second.bits[normalAxis]) continue;
        const value = [2, 7, 11][normalAxis];
        certify(scene, first.line, [second.line[1], second.line[0]], radFromRat(rat(value * value)), 3);
        covered++;
      }
    expect(covered).toBe(24);
  });
});
