import { describe, expect, it } from 'vitest';
import { radFromInt, radSquare, radSub, radMul } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { auditPointPlaneMethod, pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { heightShareInput } from './heightShares.testSupport';

describe('school height-share arguments', () => {
  it.each([3, 6].flatMap((n) => ['1/3', '-1/2', '3/2'].map((t) => ({ n, t }))))(
    'charges the implicit projection at share $t like the expanded argument for a $n-gon base',
    ({ n, t }) => {
      const scene = addPoint(templateScene('pyramid', { n: String(n), a: '6', h: '4' }), {
        name: 'M',
        role: 'aux',
        def: { kind: 'on-line', a: 'S', b: 'B', t },
      }).scene;
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['M'], plane: ['A', 'B', 'C'] } }),
        method: 'synthetic' as const,
      };
      const explicit = solvePointPlane(input, {
        rules: POINT_PLANE_RULES.map((rule) => (rule.id === 'distance.share-scale' ? { ...rule, check: () => null } : rule)),
      });
      const packaged = solvePointPlane(input, {
        rules: POINT_PLANE_RULES.map((rule) => (rule.id === 'similarity.parallel-division' ? { ...rule, check: () => null } : rule)),
      });
      expect(explicit.status).toBe('proved');
      expect(packaged.status).toBe('proved');
      if (explicit.status !== 'proved' || packaged.status !== 'proved') throw Error('Missing independently searched height-share rival');
      expect(explicit.squared).toEqual(radMul(radFromInt(16), radSquare(radSub(radFromInt(1), parseExact(t)))));
      expect(packaged.squared).toEqual(explicit.squared);
      expect(explicit.checkedProof.applications.some((app) => app.rule === 'similarity.parallel-division')).toBe(true);
      expect(packaged.checkedProof.applications.some((app) => app.rule === 'distance.share-scale')).toBe(true);
      const prepared = preparePointPlane(input);
      if (prepared.status !== 'ready') throw Error(prepared.status);
      for (const outcome of [explicit, packaged]) {
        const checked = replay(outcome.snapshot, outcome.proof, outcome.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy: pointPlaneMethodPolicy(
            outcome.snapshot,
            { point: prepared.question.point, plane: prepared.question.plane },
            outcome.argumentPlan,
          ),
        });
        expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
      }
      const a = explicit.checkedProof.quality!,
        b = packaged.checkedProof.quality!;
      expect(b.auxiliaryPoints).toBe(a.auxiliaryPoints);
      expect(b.auxiliaryLines).toBe(a.auxiliaryLines);
      expect(b.computations).toBe(a.computations);
      expect(b.cost).toBe(a.cost + 1);
      const selected = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(selected.status).toBe('proved');
      if (selected.status !== 'proved') throw Error(selected.status);
      expect(selected.checkedProof.applications.some((app) => app.rule === 'similarity.parallel-division')).toBe(true);
    },
  );

  it('retains the textbook similarity and the independent given-height volume for the one-third edge share', () => {
    for (const method of ['synthetic', 'volume'] as const) {
      const input = { ...heightShareInput(), method },
        outcome = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.squared).toEqual(parseExact('64/9'));
      expect(outcome.solution.steps.length).toBe(method === 'synthetic' ? 3 : 5);
      expect(outcome.snapshot.points.M.origin).toBe('given');
      expect(outcome.solution.steps.map((step) => step.note).join(' ')).not.toContain('Построим M');
      expect(outcome.solution.steps.flatMap((step) => step.defines ?? [])).not.toContain('M');
      const apps = outcome.checkedProof.applications;
      expect(apps.some((app) => app.rule === 'similarity.parallel-division')).toBe(method === 'synthetic');
      expect(apps.some((app) => app.rule === 'distance.from-volume')).toBe(method === 'volume');
      expect(apps.flatMap((app) => app.introduces)).toHaveLength(method === 'synthetic' ? 2 : 1);
      expect(apps.some((app) => ['regular.radius', 'metric.right-triangle-altitude', 'area.heron'].includes(app.rule))).toBe(false);
      const prepared = preparePointPlane(input);
      if (prepared.status !== 'ready') throw Error(prepared.status);

      const goal = { point: prepared.question.point, plane: prepared.question.plane },
        goalPolicy = pointPlaneMethodPolicy(outcome.snapshot, goal, outcome.argumentPlan);
      expect(
        replay(outcome.snapshot, outcome.proof, outcome.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy,
        }).ok,
      ).toBe(true);
      if (method !== 'volume') continue;
      const height = apps.find((app) => app.rule === 'pyramid.stated-height')!;
      expect(height).toBeDefined();
      const measured = {
        ...outcome.checkedProof,
        applications: apps.map((app) => (app === height ? { ...app, rule: 'metric.pythagoras' as const } : app)),
      };
      expect(auditPointPlaneMethod(outcome.snapshot, measured, goal, 'volume')).toEqual({ ok: false, reason: 'dependent-measurement' });
      const lostSource = { ...outcome.applications };
      delete lostSource[height.id];
      expect(
        replay(outcome.snapshot, outcome.proof, lostSource, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy,
        }).ok,
      ).toBe(false);
    }
  });

  it('uses a midpoint foot with reversed endpoints, renamed points and an alternate base triple', () => {
    const input = heightShareInput({
      numerator: 1,
      denominator: 2,
      height: '4',
      side: '6',
      symbolic: true,
      reverse: true,
      renamed: true,
      plane: ['D', 'B', 'A'],
    });
    const geometric = solvePointPlane(input, {
      rules: POINT_PLANE_RULES.map((rule) => (rule.id === 'distance.from-volume' ? { ...rule, check: () => null } : rule)),
    });
    expect(geometric.status).toBe('proved');
    if (geometric.status !== 'proved') throw Error('Missing original geometric midpoint proof');
    expect(geometric.squared).toEqual(parseExact('4'));
    expect(geometric.solution.steps).toHaveLength(3);
    expect(geometric.solution.steps[1].title).toBe('Перпендикуляр из Z');
    expect(geometric.checkedProof.applications.filter((app) => app.rule === 'construction.midpoint')).toHaveLength(2);
    for (const method of ['synthetic', 'volume'] as const) {
      const outcome = solvePointPlane({ ...input, method }, { rules: POINT_PLANE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.squared).toEqual(parseExact('4'));
      expect(outcome.solution.steps).toHaveLength(method === 'synthetic' ? 3 : 5);
      if (method === 'synthetic') {
        expect(outcome.solution.steps[1].title).toBe('Перпендикуляр из Z');
        expect(outcome.checkedProof.applications.filter((app) => app.rule === 'construction.midpoint')).toHaveLength(2);
        expect(outcome.checkedProof.quality!.cost).toBeLessThanOrEqual(geometric.checkedProof.quality!.cost);
      }
    }
  });

  it('compares chapter-context rivals without changing the proof-quality objective', () => {
    for (const id of ['school-pyramid4-far-vertex-face-distance', 'school-prism3-oblique-plane-distance'] as const) {
      const { input } = libraryInput(findLibraryTask(id)!);
      const outcome = solvePointPlane({ ...input, method: 'synthetic' }, { rules: POINT_PLANE_RULES });
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      const geometry = outcome.planDiagnostics.find((plan) => plan.planId === 'geometry')!,
        volume = outcome.planDiagnostics.find((plan) => plan.planId === 'volume')!;
      expect(geometry.outcome, JSON.stringify({ id, geometry: geometry.stats, limits: geometry.allocatedLimits })).toBe('proved');
      expect(volume.outcome).toBe('proved');
      const geometricQuality = geometry.checkedProof!.quality!,
        volumeQuality = volume.checkedProof!.quality!;
      // A shorter independent support-height proof may improve the volume rival
      // to a cost tie; the geometric argument still requires fewer computations.
      expect(geometricQuality.cost).toBeLessThanOrEqual(volumeQuality.cost);
      expect(geometricQuality.computations).toBeLessThan(volumeQuality.computations);
      expect(outcome.argumentPlan).toBe('geometry');
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(5);
    }
  });
});
