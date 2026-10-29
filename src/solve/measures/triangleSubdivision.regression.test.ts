import { measurePlanId } from './ruleDemands';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radDiv, radEq, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import * as search from '../claim/search';
import { solve } from '../solvers';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoal, measureGoalPolicy, solvePreparedMeasure } from './solve';
import { renderMeasureSolution } from './templates';
import type { MeasureKind } from './types';
import { localesFor } from '../../test/deep.testSupport';
import { withTechniques } from '../planning/techniques/registry';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./registry', async (original) => {
  const actual = await original<typeof import('./registry')>();
  activation.production = actual.MEASURE_ACTIVATION_ENABLED;
  return {
    ...actual,
    get MEASURE_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});

// Fixed mathematical references precede search; area permits givens, host area, and one common-height stage.
const references = [
  { kind: 'segment-length', slots: { segment: ['P', 'Q'] }, squared: '12', maxSteps: 6 },
  { kind: 'segment-ratio', slots: { s1: ['P', 'Q'], s2: ['B', 'C'] }, squared: '1/3', maxSteps: 7 },
  { kind: 'segment-ratio', slots: { s1: ['A', 'P'], s2: ['A', 'B'] }, squared: '1/9', maxSteps: 2 },
  { kind: 'segment-ratio', slots: { s1: ['B', 'P'], s2: ['A', 'Q'] }, squared: '1', maxSteps: 3 },
  { kind: 'triangle-area', slots: { tri: ['A', 'P', 'Q'] }, squared: '12', maxSteps: 3 },
  { kind: 'triangle-area', slots: { tri: ['B', 'P', 'Q'] }, squared: '48', maxSteps: 3 },
  { kind: 'triangle-area', slots: { tri: ['C', 'P', 'Q'] }, squared: '3', maxSteps: 3 },
] as const;
function sceneFor(t = '1/3', u = '2/3', reversed = false) {
  const scene = templateScene('tetrahedron', { a: '6' });
  scene.points.push(
    { id: 'P', name: 'TeacherP', role: 'aux', def: { kind: 'on-line', a: reversed ? 'B' : 'A', b: reversed ? 'A' : 'B', t } },
    { id: 'Q', name: 'TeacherQ', role: 'aux', def: { kind: 'on-line', a: reversed ? 'C' : 'A', b: reversed ? 'A' : 'C', t: u } },
  );
  return scene;
}
function independent(kind: MeasureKind, input: ReturnType<typeof assembleSolveInput>) {
  const length = (slot: string) => vLenSq(vSub(input.slots[slot][1].position, input.slots[slot][0].position));
  if (kind === 'segment-length') return length('segment');
  if (kind === 'segment-ratio') return radDiv(length('s1'), length('s2'))!;
  const [a, b, c] = input.slots.tri.map((point) => point.position);
  return radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4));
}
afterEach(() => {
  activation.enabled = false;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('bounded native triangle subdivision metrics', () => {
  it.each(references)('proves the fixed $kind reference from authored sources', ({ kind, slots, squared, maxSteps }) => {
    const input = {
      ...assembleSolveInput({
        scene: sceneFor(),
        taskKind: kind,
        slots: Object.fromEntries(Object.entries(slots).map(([name, ids]) => [name, [...ids]])),
      }),
      method: 'synthetic' as const,
    };
    const prepared = prepareMeasure(kind, input);
    if (prepared.status !== 'ready') throw Error(JSON.stringify(prepared));
    // The measured-sides goal construction is one more alternative beside the declared subdivision recipes.
    expect(prepared.plans.filter((plan) => !measurePlanId(plan).startsWith('goal.')).length).toBeLessThanOrEqual(2);
    const outcome = solvePreparedMeasure(prepared);
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    const options = { context: prepared.context, goalPolicy: measureGoalPolicy(outcome.snapshot, prepared.question) };
    expect(replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
    expect(radEq(outcome.value.squared, parseExact(squared))).toBe(true);
    expect(radEq(outcome.value.squared, independent(kind, input))).toBe(true);
    if (kind === 'triangle-area') {
      expect(outcome.planId).toBe('measure.triangle.common-heights');
      expect(outcome.proof.applications.filter((app) => app.rule === 'area.edge-scale')).toHaveLength(2);
      expect(outcome.proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
      for (const app of outcome.proof.applications.filter((app) => app.rule === 'area.edge-scale')) {
        const archive = { ...outcome.store };
        delete archive[app.id];
        expect(replay(outcome.snapshot, outcome.candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      }
    }
    expect(outcome.proof.applications.some((app) => app.rule === 'section.thales-converse')).toBe(false);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const solution = renderMeasureSolution(
        outcome.snapshot,
        outcome.proof,
        MEASURE_RULES,
        prepared.question,
        outcome.renderPlan,
      ).solution;
      expect(solution.steps.length).toBeLessThanOrEqual(maxSteps);
      expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
      for (const step of solution.steps) {
        expect(step.note?.trim()).toBeTruthy();
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
        step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      }
    }
    expect(activation.production).toBe(true);
    activation.enabled = true;
    const run = vi.spyOn(search, 'search');
    const publicResult = solve(kind, input);
    expect(run).toHaveBeenCalled();
    expect(publicResult.ok).toBe(true);
    if (!publicResult.ok || publicResult.diagnostics?.kind !== 'semantic-proof')
      throw Error('The enabled public boundary must retain proof evidence');
    const fresh = prepareMeasure(kind, input);
    if (fresh.status !== 'ready') throw Error(fresh.status);
    const proof = publicResult.diagnostics.proof;
    const selected = fresh.plans.find((plan) => plan.snapshot.id === proof.snapshot)!;
    const candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
    const archive = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
    expect(
      replay(selected.snapshot, candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: fresh.context,
        goalPolicy: measureGoalPolicy(selected.snapshot, fresh.question),
      }).ok,
    ).toBe(true);
    const root = archive[proof.root.app].outputs[proof.root.output];
    if (root.kind !== 'length-sq' && root.kind !== 'length-ratio-sq' && root.kind !== 'triangle-area-sq' && root.kind !== 'tetra-volume-sq')
      throw Error('The root must be an exact scalar measure');
    if (!measureGoal(fresh.question)(root)) throw Error('The root must measure the requested object');
    expect(radEq(root.value, independent(kind, input))).toBe(true);
  });

  it('sweeps unequal fractions, reversed endpoints, ordered ratios and nested authored depth', () => {
    for (const [t, u] of [
      ['1/4', '3/5'],
      ['2/5', '3/4'],
      ['4/5', '1/3'],
    ])
      for (const reversed of [false, true]) {
        const scene = sceneFor(t, u, reversed);
        scene.points.reverse();
        const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['Q', 'P', 'A'] } });
        const prepared = prepareMeasure('triangle-area', input);
        if (prepared.status !== 'ready') throw Error(JSON.stringify(prepared));
        const outcome = solvePreparedMeasure(prepared);
        expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
        if (outcome.status !== 'proved') throw Error(outcome.status);
        expect(radEq(outcome.value.squared, independent('triangle-area', input))).toBe(true);
        expect(outcome.planId).toBe('measure.triangle.common-heights');
      }
    const scene = sceneFor();
    scene.points.push({ id: 'R', name: 'R', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'P', t: '2/5' } });
    const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'R', 'Q'] } });
    const prepared = prepareMeasure('triangle-area', input);
    if (prepared.status !== 'ready') throw Error(JSON.stringify(prepared));
    const outcome = solvePreparedMeasure(prepared);
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(radEq(outcome.value.squared, independent('triangle-area', input))).toBe(true);
    expect(outcome.proof.applications.filter((app) => app.rule === 'area.edge-scale')).toHaveLength(3);
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(3);
    expect(new Set(outcome.solution.steps.map((step) => step.title)).size).toBe(outcome.solution.steps.length);
    for (const [s1, s2] of [
      [
        ['P', 'Q'],
        ['B', 'C'],
      ],
      [
        ['C', 'B'],
        ['Q', 'P'],
      ],
    ]) {
      const ratioInput = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1, s2 } });
      const task = prepareMeasure('segment-ratio', ratioInput);
      if (task.status !== 'ready') throw Error(JSON.stringify(task));
      const ratio = solvePreparedMeasure(task);
      expect(ratio.status).toBe('proved');
      if (ratio.status !== 'proved') throw Error(ratio.status);
      expect(radEq(ratio.value.squared, independent('segment-ratio', ratioInput))).toBe(true);
    }
  });

  it('derives common-height areas across supported host figures and independent dimensions', () => {
    for (const [template, dimensions, host] of [
      ['box', { a: '7/3', b: '11/4', c: '5' }, ['A', 'B', 'C']],
      ['prism', { n: '3', a: '7/3', h: '11/4' }, ['A', 'B', 'C']],
      ['pyramid', { n: '4', a: '7/3', h: '11/4' }, ['A', 'B', 'S']],
    ] as const) {
      const scene = templateScene(template, dimensions),
        [a, b, c] = host;
      scene.points.push(
        { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a, b, t: '2/5' } },
        { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a, b: c, t: '3/7' } },
      );
      for (const anchor of host) {
        const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['P', anchor, 'Q'] } });
        const task = prepareMeasure('triangle-area', input);
        if (task.status !== 'ready') throw Error(`${template}: ${JSON.stringify(task)}`);
        const result = solvePreparedMeasure(task);
        expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
        if (result.status !== 'proved') throw Error(result.status);
        expect(radEq(result.value.squared, independent('triangle-area', input))).toBe(true);
        expect(result.planId).toBe('measure.triangle.common-heights');
      }
    }
  });

  it('leaves exterior subdivisions, excessive depth and degeneracy to the goal-driven sides, or refuses them', () => {
    // Beyond the native boundary only the measured-sides construction applies; its answer is the exact area.
    const goalOnly = (input: ReturnType<typeof assembleSolveInput>) => {
      const prepared = withTechniques([], () => prepareMeasure('triangle-area', input));
      if (prepared.status !== 'ready') throw Error(prepared.status);
      expect(prepared.plans.map((plan) => measurePlanId(plan))).toEqual(['goal.measured-triangle']);
      const outcome = solvePreparedMeasure(prepared);
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.planId).toBe('goal.measured-triangle');
      expect(radEq(outcome.value.squared, independent('triangle-area', input))).toBe(true);
    };
    for (const share of ['-1/3', '4/3', '1'])
      goalOnly(assembleSolveInput({ scene: sceneFor(share), taskKind: 'triangle-area', slots: { tri: ['A', 'P', 'Q'] } }));
    // A degenerate triangle stays invalid input.
    expect(
      prepareMeasure(
        'triangle-area',
        assembleSolveInput({ scene: sceneFor('0'), taskKind: 'triangle-area', slots: { tri: ['A', 'P', 'Q'] } }),
      ),
    ).toEqual({ status: 'invalid-input', reason: 'geometry' });
    const scene = sceneFor();
    scene.points.push(
      { id: 'R', name: 'R', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'P', t: '1/2' } },
      { id: 'T', name: 'T', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'R', t: '1/2' } },
    );
    goalOnly(assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'T', 'Q'] } }));
  });
});
