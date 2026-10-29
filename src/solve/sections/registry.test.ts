import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import type { SlotValue } from '../types';
import { areaRegularFan, areaTrianglePolygon } from '../rules/solidMeasures';
import { positionPlaneDirections } from '../rules/positions';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { sectionInput } from './prepare.testSupport';
import { describe, expect, it } from 'vitest';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { sourceAdmit } from '../rules/pilotSources';
import {
  SECTION_RULES,
  SECTION_AREA_PLANNERS,
  nativeSectionAreaPlanner,
  homotheticSectionAreaPlanner,
  composeSectionRules,
} from './registry';

describe('section theorem registry', () => {
  it('retains actual shared rule identities exactly once', () => {
    expect(new Set(SECTION_RULES.map((rule) => rule.id)).size).toBe(SECTION_RULES.length);
    for (const rule of [...SECTION_INCIDENCE_RULES, ...SECTION_RATIO_RULES, ...SECTION_AREA_RULES, sourceAdmit])
      expect(SECTION_RULES.find((candidate) => candidate.id === rule.id)).toBe(rule);
    expect(composeSectionRules([sourceAdmit], [sourceAdmit])).toEqual([sourceAdmit]);
  });
  it('assembles the eight closed native area orbits with original method, context and fixed inventories', () => {
    const fixtures = [
      ['box-corner-triangle', 'box', { a: '3', b: '4', c: '5' }, ['B', 'D', 'A1']],
      ['box-diagonal-rectangle', 'box', { a: '3', b: '4', c: '5' }, ['A', 'C', 'A1']],
      ['box-opposite-edge-rectangle', 'box', { a: '3', b: '4', c: '5' }, ['A', 'D', 'C1']],
      ['box-edge-point-triangle', 'cube', { a: '4' }, ['B', 'D', 'M']],
      ['prism6-long-rectangle', 'prism', { n: '6', a: '3', h: '4' }, ['A', 'D', 'A1']],
      ['prism6-short-rectangle', 'prism', { n: '6', a: '3', h: '4' }, ['A', 'C', 'A1']],
      ['octahedron-central-square', 'octahedron', { a: '3' }, ['A', 'B', 'C']],
      ['pyramid12-axial-triangle', 'pyramid', { n: '12', a: '2', h: '3' }, ['S', 'A', 'G']],
    ] as const;
    expect(SECTION_AREA_PLANNERS).toContain(nativeSectionAreaPlanner);
    for (const [orbit, shape, dimensions, anchors] of fixtures) {
      let scene = templateScene(shape, dimensions);
      if (orbit === 'box-edge-point-triangle')
        scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } }).scene;
      const original = assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: [...anchors] } });
      const before = stableKey(original.scene);
      for (const method of ['synthetic', 'traces'] as const) {
        const prepared = prepareSection({ ...original, method, chapter: 'planimetry' }, 'section', SECTION_AREA_PLANNERS);
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        expect(prepared.capability).toMatchObject({ family: 'native-section', orbit });
        expect(prepared.context).toEqual({ method, chapter: 'planimetry', allowBeyondSyllabus: false });
        expect(prepared.plans.length).toBeGreaterThan(0);
        expect(new Set(prepared.plans.map((plan) => plan.recipe.id)).size).toBe(prepared.plans.length);
        const { recipe, snapshot, limits } = prepared.plans.find((plan) =>
          orbit === 'box-corner-triangle' ? !!plan.goalGraph : plan.recipe.id === `section.native.${orbit}.corners.area`,
        )!;
        expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
        expect(recipe.question).toEqual(prepared.question);
        expect(limits).toEqual({ goalCorners: 0, auxiliaries: 8 });
        expect(recipe.goalCorners).toEqual([]);
        expect(Object.keys(recipe.auxiliaries)).toHaveLength(
          orbit === 'pyramid12-axial-triangle' || orbit === 'box-edge-point-triangle' ? 1 : 0,
        );
        if (orbit === 'box-edge-point-triangle')
          expect(Object.values(recipe.auxiliaries).map((record) => record.definition)).toEqual([{ kind: 'midpoint', a: 'B', b: 'D' }]);
        expect(recipe.traceEvents).toHaveLength(recipe.cycle.length);
        expect(recipe.ruleIds.every((id) => SECTION_RULES.some((rule) => rule.id === id))).toBe(true);
        expect(recipe.demands.some((d) => d.binding.kind === 'section.area-goal')).toBe(true);
      }
      expect(prepareSection({ ...original, route: { kind: 'traces', sections: [] } }, 'section', SECTION_AREA_PLANNERS)).toMatchObject({
        status: 'outside-framework',
        reason: 'route',
      });
      expect(prepareSection({ ...original, method: 'volume' }, 'section', SECTION_AREA_PLANNERS).status).toBe('outside-framework');
      expect(stableKey(original.scene)).toBe(before);
    }
  });
  it('composes the five H requests without changing their source, method or auxiliary quotas', () => {
    expect(SECTION_AREA_PLANNERS).toContain(homotheticSectionAreaPlanner);
    for (const rule of [areaRegularFan, areaTrianglePolygon, positionPlaneDirections, ...SECTION_AREA_RELATION_RULES])
      expect(SECTION_RULES.find((r) => r.id === rule.id)).toBe(rule);
    for (const orbit of ['level4', 'level6', 'line', 'directions', 'plane'] as const) {
      let scene = templateScene('pyramid', { n: orbit === 'level4' ? '4' : orbit === 'level6' ? '6' : '3', a: '4', h: '3' });
      const division = (name: string, a: string, b: string, t: string) => {
        scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
      };
      let plane: SlotValue;
      if (orbit === 'level4' || orbit === 'level6') {
        ['A', 'B', 'C'].forEach((vertex, i) => division(`M${i}`, 'S', vertex, '1/3'));
        plane = ['M0', 'M1', 'M2'];
      } else if (orbit === 'line') {
        division('M', 'C', 'S', '1/2');
        division('N', 'C', 'B', '1/2');
        plane = { form: 'parallel-line', refs: ['M', 'N', 'S', 'A'] };
      } else if (orbit === 'directions') {
        division('M', 'S', 'A', '1/3');
        scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'C' } }).scene;
        plane = { form: 'parallel-lines', refs: ['M', 'A', 'K', 'B', 'K'] };
      } else {
        division('K', 'S', 'C', '1/3');
        plane = { form: 'parallel-plane', refs: ['K', 'S', 'A', 'B'] };
      }
      const input = assembleSolveInput({ scene, taskKind: 'section', slots: { plane } });
      for (const method of ['synthetic', 'traces'] as const) {
        const prepared = prepareSection({ ...input, method, chapter: 'planimetry' }, 'section', SECTION_AREA_PLANNERS);
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        expect(prepared.capability.family).toBe('homothetic-section');
        expect(prepared.plans.length).toBeGreaterThan(0);
        expect(new Set(prepared.plans.map((plan) => plan.recipe.id)).size).toBe(prepared.plans.length);
        expect(prepared.context).toEqual({ method, chapter: 'planimetry', allowBeyondSyllabus: false });
        const { recipe, snapshot, limits } = prepared.plans[0];
        expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
        expect(recipe.ruleIds.every((id) => SECTION_RULES.some((rule) => rule.id === id))).toBe(true);
        expect(limits).toEqual({ auxiliaries: 8, goalCorners: recipe.goalCorners.length });
        expect(recipe.goalCorners).toHaveLength(orbit === 'level4' || orbit === 'line' ? 1 : orbit === 'level6' ? 3 : 2);
        expect(Object.keys(recipe.auxiliaries).filter((p) => !recipe.goalCorners.some((g) => g.point === p)).length).toBeLessThanOrEqual(3);
        expect(recipe.traceEvents).toHaveLength(recipe.cycle.length);
        expect(recipe.demands.some((d) => d.binding.kind === 'section.area-homothety')).toBe(true);
        if (orbit === 'directions') expect(recipe.cycle).not.toContain('K');
      }
    }
  });
  it('keeps the native partition disjoint from the one-cube and two-pyramid headline competitors', () => {
    for (const family of ['cube', 'pyramid'] as const) {
      const prepared = prepareSection(sectionInput(family), 'section', SECTION_AREA_PLANNERS);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      expect(prepared.plans.length).toBeGreaterThanOrEqual(family === 'cube' ? 1 : 2);
      expect(
        prepared.generation?.filter((stage) => stage.id.startsWith('goal:')).every((stage) => stage.generated <= stage.limits.plans!),
      ).toBe(true);
      expect(prepared.plans.every(({ recipe }) => !recipe.id.startsWith('section.native.'))).toBe(true);
    }
  });
  it('rejects a different implementation even when its metadata matches', () => {
    expect(() => composeSectionRules([sourceAdmit], [{ ...sourceAdmit }])).toThrow('Conflicting section rule');
    expect(() => composeSectionRules([sourceAdmit], [{ ...sourceAdmit, cost: 1 }])).toThrow('Conflicting section rule');
  });
});
