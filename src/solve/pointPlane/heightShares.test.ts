import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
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
  it('retains the textbook similarity and the independent given-height volume for the one-third edge share', () => {
    for (const method of ['synthetic', 'volume'] as const) {
      const input = { ...heightShareInput(), method },
        outcome = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.squared).toEqual(parseExact('64/9'));
      expect(outcome.solution.steps.length).toBe(method === 'synthetic' ? 3 : 5);
      const apps = outcome.checkedProof.applications;
      expect(apps.some((app) => app.rule === 'similarity.parallel-division')).toBe(method === 'synthetic');
      expect(apps.some((app) => app.rule === 'distance.from-volume')).toBe(method === 'volume');
      expect(apps.flatMap((app) => app.introduces)).toHaveLength(method === 'synthetic' ? 2 : 1);
      expect(apps.some((app) => ['regular.radius', 'metric.right-triangle-altitude', 'area.heron'].includes(app.rule))).toBe(false);
      const prepared = preparePointPlane(input);
      if (prepared.status !== 'ready') throw Error(prepared.status);
      const plan = prepared.plans.find((entry) => entry.snapshot.id === outcome.snapshot.id)!;
      const goal = { point: plan.roles.target, plane: plan.roles.targetPlane },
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
    for (const method of ['synthetic', 'volume'] as const) {
      const outcome = solvePointPlane(
        {
          ...heightShareInput({
            numerator: 1,
            denominator: 2,
            height: '4',
            side: '6',
            symbolic: true,
            reverse: true,
            renamed: true,
            plane: ['D', 'B', 'A'],
          }),
          method,
        },
        { rules: POINT_PLANE_RULES },
      );
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.squared).toEqual(parseExact('4'));
      expect(outcome.solution.steps).toHaveLength(method === 'synthetic' ? 3 : 5);
      if (method === 'synthetic') {
        expect(outcome.solution.steps[1].title).toBe('Перпендикуляр из Z');
        expect(outcome.checkedProof.applications.filter((app) => app.rule === 'construction.midpoint')).toHaveLength(2);
      }
    }
  });

  it('compares chapter-context rivals without changing the proof-quality objective', () => {
    for (const [id, relation] of [
      ['school-pyramid4-far-vertex-face-distance', 'equal'],
      ['school-prism3-oblique-plane-distance', 'less'],
    ] as const) {
      const { input } = libraryInput(findLibraryTask(id)!);
      const outcome = solvePointPlane({ ...input, method: 'synthetic' }, { rules: POINT_PLANE_RULES });
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      const geometry = outcome.planDiagnostics.find((plan) => plan.argumentPlan === 'geometry')!,
        volume = outcome.planDiagnostics.find((plan) => plan.argumentPlan === 'volume')!;
      expect(geometry.outcome).toBe('proved');
      expect(volume.outcome).toBe('proved');
      const geometricQuality = geometry.checkedProof!.quality!,
        volumeQuality = volume.checkedProof!.quality!;
      if (relation === 'equal') expect(geometricQuality.cost).toBe(volumeQuality.cost);
      else expect(geometricQuality.cost).toBeLessThan(volumeQuality.cost);
      expect(geometricQuality.computations).toBeLessThan(volumeQuality.computations);
      expect(outcome.argumentPlan).toBe('geometry');
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(5);
    }
  });
});
