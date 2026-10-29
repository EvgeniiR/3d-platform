import { withWitnessRules } from './ordinaryWitness.testSupport';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePointPlane as preparePointPlaneWithAlternatives } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import * as planeStrategies from '../pointPlane/strategies';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { ANGLE_RULES } from '../angles/registry';
import { prepareAngle as prepareAngleWithAlternatives } from '../angles/prepare';
import { solvePreparedAngle } from '../angles/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { preparePointLine as preparePointLineWithAlternatives } from '../pointLine/prepare';
import { solvePreparedPointLine } from '../pointLine/solve';
import { pointLineAltitude, withPointLineSchemes } from '../pointLine/goals';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { preparePerpendicular } from '../perpendicular/prepare';
import { solvePreparedPerpendicular } from '../perpendicular/solve';
import { prepareMeasure as prepareMeasureWithAlternatives } from '../measures/prepare';
import { withTechniques } from './techniques/registry';
import { solvePreparedMeasure } from '../measures/solve';
import { MEASURE_RULES } from '../measures/registry';
import * as measureStrategies from '../measures/strategies';
import { prepareSkew } from '../skew/prepare';
import { solvePreparedSkew } from '../skew/solve';
import { skewMethodPolicy } from '../skew/methodPolicy';
import { SKEW_RULES } from '../skew/registry';
import * as perpendicularStrategies from '../perpendicular/strategies';

import { withDisabledRecipes } from './techniques/legacy';

// The declared theorem language remains available with optional proposal producers disabled.
const preparePointPlane = (...args: Parameters<typeof preparePointPlaneWithAlternatives>) =>
  withDisabledRecipes(['graph.*'], () => withTechniques([], () => preparePointPlaneWithAlternatives(...args)));
const preparePointLine = (...args: Parameters<typeof preparePointLineWithAlternatives>) =>
  withDisabledRecipes(['graph.*'], () =>
    withTechniques([], () => withPointLineSchemes([pointLineAltitude], () => preparePointLineWithAlternatives(...args))),
  );
const prepareAngle = (...args: Parameters<typeof prepareAngleWithAlternatives>) =>
  withDisabledRecipes(['graph.*'], () => withTechniques([], () => prepareAngleWithAlternatives(...args)));
const prepareMeasure = (...args: Parameters<typeof prepareMeasureWithAlternatives>) =>
  withDisabledRecipes(['graph.*'], () => withTechniques([], () => prepareMeasureWithAlternatives(...args)));

afterEach(() => vi.restoreAllMocks());
const limits = { proposals: 50000, combinations: 50000, applications: 512, facts: 512, depth: 40, auxiliaries: 3 };
const scene = () => templateScene('box', { a: '2', b: '3', c: '4' });

describe('preparation independent of specialized planners', () => {
  it('constructs and proves a point-line altitude when every special point-line recipe is disabled', () => {
    const task = preparePointLine(assembleSolveInput({ scene: scene(), slots: { point: ['A1'], line: ['B', 'C'] } }));
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    expect(task.ordinary.goal?.kind).toBe('distance-to-line-sq');
    expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const found = withWitnessRules('declared-altitude-method', ['construction.foot-line', 'metric.foot-line-lengths'], () =>
      solvePreparedPointLine(task, { rules: POINT_LINE_RULES, limits }),
    );
    expect(found.status).toBe('proved');
    if (found.status === 'proved') {
      expect(found.proof.applications.some((app) => app.rule === 'construction.foot-line')).toBe(true);
      expect(found.proof.applications.some((app) => app.rule === 'metric.foot-line-lengths')).toBe(true);
      const measured = found.proof.applications.find((app) => app.rule === 'metric.foot-line-lengths')!;
      expect(measured.binding).toMatchObject({ point: 'A1', a: 'B', b: 'C' });
      expect(
        replay(found.snapshot, found.candidate, found.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
      ).toBe(true);
      const claims = measured.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
      expect(claims).toEqual([
        expect.objectContaining({ kind: 'foot-line', point: 'A1', line: ['B', 'C'] }),
        expect.objectContaining({ kind: 'length-sq', segment: ['B', 'C'] }),
        expect.objectContaining({ kind: 'length-sq', segment: ['A1', 'B'] }),
        expect.objectContaining({ kind: 'length-sq', segment: ['A1', 'C'] }),
      ]);
    }
  });
  it('constructs and proves a common-ray angle without the angle planner registry', () => {
    const task = prepareAngle('angle-lines', assembleSolveInput({ scene: scene(), slots: { l1: ['A', 'B'], l2: ['A', 'C'] } }));
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    expect(FIGURE_AUTHORITY.validate(task.incremental!.source)).toBe(true);
    expect(solvePreparedAngle(task, { rules: ANGLE_RULES, limits }).status).toBe('proved');
  });
  it('proves native perpendicular directions without the perpendicular recipe planner', () => {
    vi.spyOn(perpendicularStrategies, 'planPerpendicular').mockReturnValue([]);
    const task = withTechniques([], () =>
      preparePerpendicular('prove-lines-perpendicular', assembleSolveInput({ scene: scene(), slots: { l1: ['A', 'A1'], l2: ['A', 'B'] } })),
    );
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
    expect(solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES, limits }).status).toBe('proved');
  });
  it.each([
    ['angle-line-plane', { line: ['A', 'C1'], plane: ['A', 'B', 'C'] }],
    ['angle-planes', { plane1: ['A', 'B', 'C'], plane2: ['A', 'B', 'B1'] }],
    ['dihedral-edge', { edge: ['A', 'B'], p1: ['C'], p2: ['B1'] }],
  ] as const)('constructs and proves %s without its specialized registry', (kind, slots) => {
    const task = prepareAngle(
      kind,
      assembleSolveInput({
        scene: scene(),
        slots: Object.fromEntries(Object.entries(slots).map(([field, points]) => [field, [...points]])),
      }),
    );
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    expect(FIGURE_AUTHORITY.validate(task.incremental!.source)).toBe(true);
    const found = solvePreparedAngle(task, { rules: ANGLE_RULES, limits });
    expect(found.status).toBe('proved');
  });
  it('constructs and proves skew distance without a specialized skew planner', () => {
    const task = prepareSkew(assembleSolveInput({ scene: scene(), slots: { l1: ['A', 'B'], l2: ['C', 'C1'] } }));
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    expect(task.ordinary.goal?.kind).toBe('distance-between-lines-sq');
    expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const found = solvePreparedSkew(task, { rules: SKEW_RULES, limits });
    expect(found.status).toBe('proved');
    if (found.status === 'proved') {
      expect(
        replay(found.snapshot, found.candidate, found.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: skewMethodPolicy(found.snapshot, task.originalSkewQuestion, 'geometry'),
        }).ok,
      ).toBe(true);
    }
  });
  it.each([
    ['segment-length', { segment: ['A', 'C1'] }],
    ['segment-ratio', { s1: ['A', 'B'], s2: ['A', 'C'] }],
    ['triangle-area', { tri: ['A', 'B', 'C1'] }],
    ['tetrahedron-volume', { tetra: ['A', 'B', 'D', 'A1'] }],
  ] as const)('proves %s without the measure recipe selector', (kind, slots) => {
    vi.spyOn(measureStrategies, 'planMeasure').mockReturnValue([]);
    const task = withTechniques([], () =>
      prepareMeasure(
        kind,
        assembleSolveInput({
          scene: scene(),
          slots: Object.fromEntries(Object.entries(slots).map(([field, points]) => [field, [...points]])),
        }),
      ),
    );
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    expect(task.source).toBeDefined();
    expect(FIGURE_AUTHORITY.validate(task.source!)).toBe(true);
    const found = solvePreparedMeasure(task, { rules: MEASURE_RULES, limits });
    expect(found.status).toBe('proved');
  });

  it('proves a native point-plane normal without strategy matching or special projection recipes', () => {
    vi.spyOn(planeStrategies, 'matchPointPlaneStrategy').mockReturnValue(null);
    const task = preparePointPlane(assembleSolveInput({ scene: scene(), slots: { point: ['A1'], plane: ['A', 'B', 'C'] } }));
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    // A technique plan is an independent alternative; every other plan is a goal-driven fallback.
    expect(task.ordinary.goal?.kind).toBe('distance-sq');
    expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
    const found = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES, limits });
    expect(found.status).toBe('proved');
  });
});
