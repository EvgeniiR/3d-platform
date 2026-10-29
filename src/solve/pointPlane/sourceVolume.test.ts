import { expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { freezeSnapshot } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { withMetricFamilyLegacy } from '../planning/metricFamilyGoals';
import * as plans from '../planning/goalPlan';
import * as families from '../planning/metricFamilyGoals';
import { MetricSpine } from '../planning/metricDemands';

function input(a = '3', b = '4', h = '6', method: 'synthetic' | 'volume' = 'synthetic', plane = ['B', 'C', 'D']) {
  const scene = templateScene('general-tetrahedron', { a, b, h, angle: '90', foot: 'A' });
  return { ...assembleSolveInput({ scene, slots: { point: ['A'], plane }, taskKind: 'distance-point-plane' }), method };
}

it('derives opposite-face distances from independent authored SAS base and height across a bounded dimension grid', () => {
  for (const [a, b, h] of [
    ['3', '4', '6'],
    ['5/2', '7/3', '11/4'],
    ['7', '2', '5'],
  ])
    for (const method of ['synthetic', 'volume'] as const) {
      const request = input(a, b, h, method, method === 'volume' ? ['D', 'B', 'C'] : undefined);
      const result = solvePointPlane(request, { rules: POINT_PLANE_RULES });
      if (result.status !== 'proved') throw Error(`${result.status}: ${'reason' in result ? result.reason : ''}`);
      const inverse = [a, b, h].map((s) => radDiv(RAD_ONE, radSquare(parseExact(s)))!);
      const expected = radDiv(RAD_ONE, inverse.reduce(radAdd))!;
      expect(radEq(result.squared, expected)).toBe(true);
      expect(result.argumentPlan).toBe('volume');
      const proof = result.checkedProof;
      expect(proof.applications.some((app) => app.rule === 'definition.general-height')).toBe(true);
      expect(proof.applications.some((app) => app.rule === 'volume.base-height' || app.rule === 'volume.trirectangular')).toBe(true);
      expect(proof.applications.some((app) => app.rule === 'area.heron')).toBe(true);
      expect(result.derivation.gaps).toEqual([]);
      expect(result.applications[proof.root.app].rule).toBe('distance.from-volume');
      const root = result.applications[proof.root.app].outputs[proof.root.output];
      if (root.kind !== 'distance-sq') throw Error('Expected distance root');
      expect(
        replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: proof.context,
          goalPolicy: pointPlaneMethodPolicy(result.snapshot, root, result.argumentPlan),
        }).ok,
      ).toBe(true);
      const noHeight = POINT_PLANE_RULES.map((rule) => (rule.id === 'definition.general-height' ? { ...rule, check: () => null } : rule));
      expect(
        replay(result.snapshot, result.proof, result.applications, noHeight, undefined, FIGURE_AUTHORITY, {
          context: proof.context,
          goalPolicy: pointPlaneMethodPolicy(result.snapshot, root, result.argumentPlan),
        }).ok,
      ).toBe(false);
    }
}, 60_000);

it('keeps original source and independent supporting-height requirements at replay', () => {
  const result = solvePointPlane(input(), { rules: POINT_PLANE_RULES });
  if (result.status !== 'proved') throw Error(result.status);
  const noHeight = POINT_PLANE_RULES.map((rule) => (rule.id === 'definition.general-height' ? { ...rule, check: () => null } : rule));
  expect(
    replay(result.snapshot, result.proof, result.applications, noHeight, undefined, FIGURE_AUTHORITY, {
      context: result.checkedProof.context,
    }).ok,
  ).toBe(false);
  const { id: _id, ...changed } = structuredClone(result.snapshot);
  changed.admission!.scene.template!.params.h = '7';
  const stale = freezeSnapshot(changed);
  expect(FIGURE_AUTHORITY.validate(stale)).toBe(false);
  expect(
    replay(stale, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: result.checkedProof.context,
    }).ok,
  ).toBe(false);
  const request = input();
  request.scene!.template!.params.a = '99';
  expect(preparePointPlane(request)).toMatchObject({ status: 'outside-framework', reason: 'template' });
}, 60_000);

it('refuses the source height as its own independent volume argument', () => {
  const source = input().scene!;
  const request = {
    ...assembleSolveInput({ scene: source, slots: { point: ['D'], plane: ['A', 'B', 'C'] }, taskKind: 'distance-point-plane' }),
    method: 'volume' as const,
  };
  expect(solvePointPlane(request, { rules: POINT_PLANE_RULES }).status).not.toBe('proved');
}, 60_000);

it('derives supporting-volume arguments from the authenticated source with legacy discovery disabled', () => {
  vi.spyOn(plans, 'prepareGoalPlans').mockImplementation(() => {
    throw Error('Prepared distance plans are disabled');
  });
  vi.spyOn(families, 'metricFamilyRecipes').mockImplementation(() => {
    throw Error('Family proof scripts are disabled');
  });
  for (const method of ['ensureLength', 'membership', 'probe', 'commit'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Imperative metric assembly is disabled');
    });
  try {
    for (const method of ['synthetic', 'volume'] as const) {
      const request = input('3', '4', '6', method);
      const prepared = withMetricFamilyLegacy(false, () => preparePointPlane(request));
      if (prepared.status !== 'ready') throw Error(prepared.status);
      expect(prepared.ordinary.source).toBe(prepared.source);
      expect(prepared.ordinary.context).toBe(prepared.context);
      expect(prepared.ordinary.goal).toEqual({ kind: 'distance-sq', point: prepared.question.point, plane: prepared.question.plane });
      expect(prepared.source.admission!.scene).toEqual(request.scene);
      expect(FIGURE_AUTHORITY.validate(prepared.source)).toBe(true);
      const result = withMetricFamilyLegacy(false, () => solvePointPlane(request, { rules: POINT_PLANE_RULES }));
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.argumentPlan).toBe('volume');
      expect(result.checkedProof.applications.some((application) => application.rule === 'definition.general-height')).toBe(true);
      expect(result.checkedProof.applications.some((application) => application.rule === 'distance.from-volume')).toBe(true);
      expect(result.rendered.semanticExplanation).toBeDefined();
      expect(result.derivation.gaps).toEqual([]);
      expect(
        replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy: pointPlaneMethodPolicy(result.snapshot, prepared.question, 'volume'),
        }).ok,
      ).toBe(true);
    }
  } finally {
    vi.restoreAllMocks();
  }
});
