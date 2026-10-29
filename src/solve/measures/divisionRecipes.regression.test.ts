import { measureAuxiliaries, measurePlanId, measureRuleDemands } from './ruleDemands';
import { describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { prepareMeasure } from './prepare';
import { solveMeasure } from './solve';
import * as searchModule from '../claim/search';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withTechniques } from '../planning/techniques/registry';

// Preparation properties use semantic definitions; no solver search is needed.
describe('finite authored-division measure admission', () => {
  it('reuses an authored face midpoint independently of the affine-volume anchor', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    for (const [id, b] of [
      ['M', 'B'],
      ['N', 'C'],
      ['K', 'D'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a: 'A', b } });
    for (const tetra of [
      ['A', 'M', 'N', 'K'],
      ['K', 'N', 'M', 'A'],
    ]) {
      const task = prepareMeasure('tetrahedron-volume', assembleSolveInput({ scene, taskKind: 'tetrahedron-volume', slots: { tetra } }));
      if (task.status !== 'ready') throw Error(task.reason);
      expect(task.context.chapter).toBe('perpendicularity');
      expect(task.plans).toHaveLength(1);
      const plan = task.plans[0];
      expect(Object.keys(measureAuxiliaries(plan))).toHaveLength(1);
      expect(measureRuleDemands(plan).find((d) => d.binding.kind === 'regular.centre')?.binding).toMatchObject({
        kind: 'regular.centre',
        medianMidpoint: 'M',
      });
      expect(measureRuleDemands(plan).find((d) => d.binding.kind === 'volume.base-height')?.binding).toMatchObject({
        kind: 'volume.base-height',
        apex: 'D',
      });
      expect(plan.snapshot.points.M.origin).toBe('given');
      expect(measureRuleDemands(plan).filter((d) => d.binding.kind === 'volume.affine-scale')).toHaveLength(3);
    }
  });
  it('recognizes directed shares under endpoint reversal and arbitrary source names', () => {
    for (const t of ['2/3', '4/3', '0']) {
      const scene = templateScene('tetrahedron', { a: '7' });
      const names = new Map(scene.points.map((point, index) => [point.id, `vertex-${index}`]));
      scene.points.forEach((point) => {
        point.id = names.get(point.id)!;
        point.name = `Teacher${point.id}`;
      });
      const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((id) => names.get(id)!);
      for (const [id, endpoint] of [
        ['u', b],
        ['v', c],
        ['w', d],
      ])
        scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: endpoint, b: a, t } });
      scene.points.reverse();
      for (const vertices of [
        ['u', 'v', 'w'],
        ['w', 'v', 'u'],
      ]) {
        const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: vertices } });
        const prepared = withTechniques([], () => prepareMeasure('triangle-area', { ...input, chapter: 'volumes' }));
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        expect(prepared.context.chapter).toBe('volumes');
        // The measured-sides goal construction competes beside the two declared midline and area recipes.
        const native = prepared.plans.filter((plan) => !measurePlanId(plan).startsWith('goal.'));
        expect(native.length).toBeLessThanOrEqual(2);
        expect(prepared.plans.length - native.length).toBeLessThanOrEqual(1);
        const similarity = prepared.plans.find((plan) => plan.recipe?.argument === 'midline-lengths')!;
        expect(measureRuleDemands(similarity).filter((d) => d.binding.kind === 'section.thales-converse')).toHaveLength(3);
        expect(Object.keys(measureAuxiliaries(similarity))).toHaveLength(0);
        expect(FIGURE_AUTHORITY.validate(similarity.snapshot)).toBe(true);
      }
    }
  });
  it('requires equal semantic shares and serves a source face centre by its centre theorem', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    for (const [id, b, n] of [
      ['u', 'B', '1'],
      ['v', 'C', '2'],
      ['w', 'D', '1'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a: 'A', b, m: '1', n } });
    const search = vi.spyOn(searchModule, 'search');
    try {
      // Unequal shares have no native division recipe; only the goal-driven measured sides (Heron) serve them,
      // and the answer is the exact area of the coordinates.
      const unequal = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['u', 'v', 'w'] } });
      const prepared = withTechniques([], () => prepareMeasure('triangle-area', unequal));
      if (prepared.status !== 'ready') throw Error(prepared.status);
      expect(prepared.plans.map((plan) => measurePlanId(plan))).toEqual(['goal.measured-triangle']);
      const outcome = solveMeasure('triangle-area', unequal);
      if (outcome.status !== 'proved') throw Error(outcome.status);
      const [p, q, r] = unequal.slots.tri.map((point) => point.position);
      expect(radEq(outcome.value.squared, radMulRat(vLenSq(vCross(vSub(q, p), vSub(r, p))), rat(1, 4)))).toBe(true);
      expect(search).toHaveBeenCalled();
      search.mockClear();
      scene.points.push({
        id: 'G',
        name: 'G',
        role: 'aux',
        def: { kind: 'face-center', refs: ['A', 'B', 'C'], definition: 'triangle-medians' },
      });
      // The centre is a source claim: the goal construction turns it into the medians' divisions and proves the exact length.
      search.mockClear();
      const centre = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['G', 'D'] } });
      const measured = solveMeasure('segment-length', centre);
      if (measured.status !== 'proved') throw Error(measured.status);
      const [g, d] = centre.slots.segment.map((point) => point.position);
      expect(radEq(measured.value.squared, vLenSq(vSub(g, d)))).toBe(true);
      expect(search).toHaveBeenCalled();
    } finally {
      search.mockRestore();
    }
  });
});
