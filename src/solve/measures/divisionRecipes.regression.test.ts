import { describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareMeasure } from './prepare';
import { solveMeasure } from './solve';
import * as searchModule from '../claim/search';
import { FIGURE_AUTHORITY } from '../rules/figureSources';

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
      expect(Object.keys(plan.recipe.auxiliaries)).toHaveLength(1);
      expect(plan.recipe.demands.find((d) => d.binding.kind === 'regular.centre')?.binding).toMatchObject({
        kind: 'regular.centre',
        medianMidpoint: 'M',
      });
      expect(plan.recipe.demands.find((d) => d.binding.kind === 'volume.base-height')?.binding).toMatchObject({
        kind: 'volume.base-height',
        apex: 'D',
      });
      expect(plan.snapshot.points.M.origin).toBe('given');
      expect(plan.recipe.demands.filter((d) => d.binding.kind === 'volume.affine-scale')).toHaveLength(3);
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
        const prepared = prepareMeasure('triangle-area', { ...input, chapter: 'volumes' });
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        expect(prepared.context.chapter).toBe('volumes');
        expect(prepared.plans.length).toBeLessThanOrEqual(2);
        const similarity = prepared.plans.find((plan) => plan.recipe.argument === 'midline-lengths')!;
        expect(similarity.recipe.demands.filter((d) => d.binding.kind === 'section.thales-converse')).toHaveLength(3);
        expect(Object.keys(similarity.recipe.auxiliaries)).toHaveLength(0);
        expect(FIGURE_AUTHORITY.validate(similarity.snapshot)).toBe(true);
      }
    }
  });
  it('requires equal semantic shares and excludes source face centres before search', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    for (const [id, b, n] of [
      ['u', 'B', '1'],
      ['v', 'C', '2'],
      ['w', 'D', '1'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a: 'A', b, m: '1', n } });
    const search = vi.spyOn(searchModule, 'search');
    try {
      expect(
        solveMeasure('triangle-area', assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['u', 'v', 'w'] } })),
      ).toEqual({ status: 'outside-framework', reason: 'configuration' });
      scene.points.push({
        id: 'G',
        name: 'G',
        role: 'aux',
        def: { kind: 'face-center', refs: ['A', 'B', 'C'], definition: 'triangle-medians' },
      });
      expect(
        solveMeasure('segment-length', assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['G', 'D'] } })),
      ).toEqual({ status: 'outside-framework', reason: 'closure' });
      expect(search).not.toHaveBeenCalled();
    } finally {
      search.mockRestore();
    }
  });
});
