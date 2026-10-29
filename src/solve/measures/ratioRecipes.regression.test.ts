import { measurePlanId } from './ruleDemands';
import { describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radDiv, radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import * as searchModule from '../claim/search';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { measureGoal, solveMeasure } from './solve';

describe('finite ratio preparation', () => {
  it('preserves ordered ratios and signed authored shares without a length calculation', () => {
    for (const t of ['1/2', '2/3', '4/3', '-1/3']) {
      const scene = templateScene('tetrahedron', { a: '7' });
      const rename = new Map(scene.points.map((point, index) => [point.id, `native-${index}`]));
      scene.points.forEach((point) => {
        point.id = rename.get(point.id)!;
        point.name = `Teacher ${point.id}`;
      });
      const [a, b, c] = ['A', 'B', 'C'].map((id) => rename.get(id)!);
      scene.points.push(
        { id: 'u', name: 'U', role: 'aux', def: { kind: 'on-line', a: b, b: a, t } },
        { id: 'v', name: 'V', role: 'aux', def: { kind: 'on-line', a: c, b: a, t } },
      );
      scene.points.reverse();
      for (const [s1, s2] of [
        [
          ['u', 'v'],
          [b, c],
        ],
        [
          [c, b],
          ['v', 'u'],
        ],
      ]) {
        const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1, s2 } });
        const task = prepareMeasure('segment-ratio', { ...input, chapter: 'volumes' });
        if (task.status !== 'ready') throw Error(task.reason);
        expect(task.context.chapter).toBe('volumes');
        expect(task.question).toEqual({ kind: 'segment-ratio', numerator: s1, denominator: s2 });
        // The measured-lengths goal construction is a second, independent alternative beside the declared scale recipe.
        expect(task.plans.map((plan) => measurePlanId(plan))).toHaveLength(2);
        expect(task.plans.filter((plan) => measurePlanId(plan).startsWith('goal.')).map((plan) => measurePlanId(plan))).toEqual([
          'goal.measured-ratio',
        ]);
        const { recipe, snapshot } = task.plans.find((plan) => !measurePlanId(plan).startsWith('goal.'))!;
        if (!recipe) throw Error('Expected the retained scale recipe');
        expect(recipe.argument).toBe('directed-scale-ratio');
        expect(recipe.demands.filter((d) => d.binding.kind === 'section.thales-converse')).toHaveLength(1);
        expect(recipe.demands.filter((d) => d.binding.kind === 'measure.ratio-scale')).toHaveLength(1);
        expect(recipe.demands.flatMap((d) => d.facts).some((f) => f.kind === 'length-sq')).toBe(false);
        expect(recipe.ruleIds).not.toContain('section.scale-length');
        expect(Object.keys(recipe.auxiliaries)).toHaveLength(0);
        expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      }
    }
  });
  it('admits asymmetric native box diagonal roles including shared endpoints and reciprocal order', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const [s1, s2] of [
      [
        ['A', 'C1'],
        ['B', 'D'],
      ],
      [
        ['C1', 'A'],
        ['C', 'A'],
      ],
      [
        ['D', 'B'],
        ['A', 'C1'],
      ],
    ]) {
      const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1, s2 } }),
        task = prepareMeasure('segment-ratio', input);
      if (task.status !== 'ready') throw Error(task.reason);
      expect(task.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
      // The declared measured-lengths recipe and the goal construction are the same argument: one plan remains.
      expect(task.plans.map((plan) => measurePlanId(plan))).toEqual(['goal.measured-ratio']);
      const { recipe } = task.plans[0];
      if (!recipe) throw Error('Expected the retained ratio recipe');
      expect(recipe.argument).toBe('measured-lengths-ratio');
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(0);
      expect(recipe.demands.find((d) => d.binding.kind === 'measure.ratio-lengths')?.binding).toEqual({
        kind: 'measure.ratio-lengths',
        numerator: s1,
        denominator: s2,
      });
    }
    const goal = measureGoal({ kind: 'segment-ratio', numerator: ['A', 'C1'], denominator: ['B', 'D'] });
    expect(goal({ kind: 'length-ratio-sq', numerator: ['C1', 'A'], denominator: ['D', 'B'], value: parseExact('38/13') })).toBe(true);
    expect(goal({ kind: 'length-ratio-sq', numerator: ['B', 'D'], denominator: ['A', 'C1'], value: parseExact('13/38') })).toBe(false);
  });
  it('refuses missing source premises and unsupported carriers before search', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    scene.points.push(
      { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'L', name: 'L', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '1/3' } },
    );
    const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1: ['K', 'L'], s2: ['B', 'C'] } });
    const search = vi.spyOn(searchModule, 'search');
    try {
      expect(prepareMeasure('segment-ratio', input).status).toBe('ready');
      expect(solveMeasure('segment-ratio', { ...input, scene: undefined })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
      expect(solveMeasure('segment-ratio', { ...input, method: 'coordinate' })).toEqual({ status: 'outside-framework', reason: 'method' });
      expect(solveMeasure('segment-ratio', { ...input, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual({
        status: 'outside-framework',
        reason: 'route',
      });
      expect(solveMeasure('segment-ratio', { ...input, slots: { ...input.slots, s2: input.slots.s2.slice(0, 1) } })).toEqual({
        status: 'invalid-input',
        reason: 'fields',
      });
      expect(
        solveMeasure('segment-ratio', {
          ...input,
          slots: { ...input.slots, s2: [input.slots.s2[0], { ...input.slots.s2[1], position: input.slots.s2[0].position }] },
        }),
      ).toEqual({ status: 'invalid-input', reason: 'geometry' });
      const missing = structuredClone(scene);
      missing.points = missing.points.filter((point) => point.id !== 'K');
      expect(solveMeasure('segment-ratio', { ...input, scene: missing })).toMatchObject({ status: 'outside-framework' });
      scene.points.push({
        id: 'G',
        name: 'G',
        role: 'aux',
        def: { kind: 'face-center', refs: ['A', 'B', 'C'], definition: 'triangle-medians' },
      });
      expect(search).not.toHaveBeenCalled();
      // The centre is a source claim: its centre theorem gives the divisions that the ratio of the measured sides needs.
      const centre = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1: ['G', 'D'], s2: ['B', 'C'] } });
      const measured = solveMeasure('segment-ratio', centre);
      if (measured.status !== 'proved') throw Error(measured.status);
      const [g, d] = centre.slots.s1.map((point) => point.position),
        [b, c] = centre.slots.s2.map((point) => point.position);
      expect(radEq(measured.value.squared, radDiv(vLenSq(vSub(g, d)), vLenSq(vSub(b, c)))!)).toBe(true);
    } finally {
      search.mockRestore();
    }
  });
});
