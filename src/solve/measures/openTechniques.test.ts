import { radEq, radMul, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub, vTriple } from '../../math/vec3';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';

import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';

import type { MeasureKind } from './types';

it.each([
  ['area.triangle.right-legs', 'box', { a: '3', b: '4', c: '7' }, ['A', 'B', 'C1']],
  ['area.triangle.right-legs', 'box', { a: '2', b: '5', c: '3' }, ['D', 'C', 'B1']],
  ['area.triangle.equilateral', 'cube', { a: '3' }, ['A', 'C', 'B1']],
  ['area.triangle.isosceles-median', 'cube', { a: '6' }, ['B', 'D', 'K']],
  ['area.triangle.three-perpendiculars', 'box', { a: '4', b: '3', c: '12' }, ['B', 'D', 'C1']],
  ['area.triangle.altitude', 'pyramid', { n: '4', a: '4', h: '3', origin: 'center' }, ['A', 'C', 'M']],
  ['area.triangle.plane-altitude', 'pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, ['A', 'C', 'M']],
  ['volume.tetra.base-height', 'pyramid', { n: '6', a: '2', h: '3', origin: 'center' }, ['S', 'A', 'C', 'E']],
  ['volume.tetra.base-height', 'pyramid', { n: '6', a: '2', h: '3', origin: 'center' }, ['S', 'A', 'B', 'C']],
] as [string, string, Record<string, string>, string[]][])('%s remains an ordinary open proof', (id, template, params, points) => {
  const scene = templateScene(template, params);
  if (points.includes('K')) scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } });
  if (points.includes('M')) scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'B' } });
  const kind: MeasureKind = points.length === 4 ? 'tetrahedron-volume' : 'triangle-area';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { [points.length === 4 ? 'tetra' : 'tri']: points } });
  const prepared = prepareMeasure(kind, input);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solvePreparedMeasure(prepared);
  expect(outcome.status).toBe('proved');
  if (outcome.status !== 'proved') return;
  const positions = input.slots[points.length === 4 ? 'tetra' : 'tri'].map((point) => point.position);
  const [a, b, c, d] = positions;
  const triple = d ? vTriple(vSub(b, a), vSub(c, a), vSub(d, a)) : null;
  const oracle = triple ? radMulRat(radMul(triple, triple), rat(1, 36)) : radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4));
  expect(radEq(outcome.value.squared, oracle)).toBe(true);
  expect(outcome.solution.steps.length).toBeGreaterThan(0);
  if (id.includes('median')) {
    const root = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!;
    if (root.binding.kind !== 'area.base-altitude') {
      expect(root.binding.kind).toBe('area.heron');
    } else {
      const { vertex, foot } = root.binding;
      expect(
        outcome.proof.applications.some((app) =>
          app.outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes(vertex) && claim.segment.includes(foot)),
        ),
      ).toBe(true);
    }
    expect(outcome.proof.applications.some((app) => app.rule.startsWith('metric.'))).toBe(true);
  }
  if (kind === 'tetrahedron-volume') {
    const app = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!;
    expect(app.rule).toBe('volume.base-height');
    expect(outcome.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'triangle-area-sq'))).toBe(true);
  }
  expect(
    replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: prepared.context,
      goalPolicy: measureGoalPolicy(outcome.snapshot, prepared.question),
    }).ok,
  ).toBe(true);
});

it('requires the original metric evidence, curriculum, and search resources', () => {
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '7' }),
    taskKind: 'triangle-area',
    slots: { tri: ['A', 'B', 'C1'] },
  });
  const prepare = (restricted = false) =>
    prepareMeasure('triangle-area', restricted ? { ...input, curriculum: { provenance: 'explicit', chapters: ['foundations'] } } : input);
  const task = prepare();
  if (task.status !== 'ready') throw Error(task.reason);
  expect(solvePreparedMeasure(task, { limits: { proposals: 0 } }).status).not.toBe('proved');
  expect(
    solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) =>
        ['metric.pythagoras', 'metric.pythagoras-leg'].includes(rule.id) ? { ...rule, check: () => null } : rule,
      ),
    }).status,
  ).not.toBe('proved');
  const restricted = prepare(true);
  expect(restricted.status === 'ready' ? solvePreparedMeasure(restricted).status : restricted.status).not.toBe('proved');
});
