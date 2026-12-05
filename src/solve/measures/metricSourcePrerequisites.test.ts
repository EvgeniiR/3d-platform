/** Held-over source modes use open checked prerequisites in the same ordinary measure path. */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import type { Scene } from '../../model/types';
import type { MeasureKind } from './types';
import type { RuleRegistry } from '../claim/types';
function prepare(scene: Scene, kind: MeasureKind, points: string[]) {
  const task = prepareMeasure(
    kind,
    assembleSolveInput({ scene, taskKind: kind, slots: { [kind === 'triangle-area' ? 'tri' : 'tetra']: points } }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  return task;
}

function solveAndReplay(task: ReturnType<typeof prepare>, squared: string, rules = MEASURE_RULES) {
  const result = solvePreparedMeasure(task, { rules });
  expect(result.status, 'reason' in result ? result.reason : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  return result;
}

it.each([
  ['2', '5', 'triangle-area', ['A', 'B', 'D'], '12'],
  ['3/2', '7', 'triangle-area', ['D', 'B', 'A'], '243/64'],
  ['2', '5', 'tetrahedron-volume', ['A', 'B', 'D', 'A1'], '100/3'],
] as [string, string, MeasureKind, string[], string][])(
  'replays regular-ring altitude ancestry %s/%s %s',
  (a, h, kind, points, squared) => {
    const scene = templateScene('prism', { n: '6', a, h }),
      original = structuredClone(scene);
    const task = prepare(scene, kind, points);
    const preferred = solveAndReplay(task, squared);
    // The diameter can support a different volume proof. Exercise the altitude argument when that length producer is unavailable.
    const witness =
      kind === 'tetrahedron-volume'
        ? solveAndReplay(
            task,
            squared,
            MEASURE_RULES.filter((rule) => rule.id !== 'regular.hexagon-diameter'),
          )
        : preferred;
    const altitude = witness.proof.applications.find((app) => app.rule === 'regular.side-altitude');
    expect(altitude?.outputs.map((claim) => claim.kind)).toEqual(['orthogonal-directions', 'length-sq']);
    expect(scene).toEqual(original);
  },
);
it.each([['triangle-area', ['A', 'B', 'O'], '3']] as [MeasureKind, string[], string][])(
  'retains an admitted regular centre for %s',
  (kind, points, squared) => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '5' });
    scene.points.push({ id: 'O', name: 'TeacherO', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
    const task = prepare(scene, kind, points),
      result = solvePreparedMeasure(task);
    expect(result.status, 'reason' in result ? result.reason : result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.squared).toEqual(parseExact(squared));
    for (const rule of ['regular.centre', 'regular.radius']) expect(result.proof.applications.some((app) => app.rule === rule)).toBe(true);
    expect(result.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'division' && claim.point === 'O'))).toBe(
      true,
    );
    expect(result.derivation.gaps).toEqual([]);
  },
);

it.each([
  ['triangle-area', ['A', 'B', 'C'], '27'],
  ['tetrahedron-volume', ['A', 'B', 'C', 'A1'], '75'],
] as [MeasureKind, string[], string][])('retains admitted SAS source and height prerequisites for %s', (kind, points, squared) => {
  const scene = templateScene('general-prism', { a: '3', b: '4', angle: '60', baseMode: 'sas', h: '5', verticalMode: 'height', foot: 'A' });
  const task = prepare(scene, kind, points),
    result = solvePreparedMeasure(task);
  expect(result.status, 'reason' in result ? result.reason : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  expect(result.proof.applications.some((app) => app.rule === 'length.cosine')).toBe(true);
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
});

it('keeps a checked missing-leg continuation when inverse-dimension producers are unavailable', () => {
  const task = prepare(templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }), 'triangle-area', [
    'A',
    'B',
    'C1',
  ]);
  const rules = MEASURE_RULES.map((rule) => (rule.id === 'inverse.box-edge' ? { ...rule, check: () => null } : rule));
  const result = solvePreparedMeasure(task, { rules });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact('360'));
  expect(result.proof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(false);
  expect(
    replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
});
it('does not promote coordinate-normal observations when the original perpendicularity checkers refuse', () => {
  const task = prepare(templateScene('prism', { n: '6', a: '2', h: '5' }), 'tetrahedron-volume', ['A', 'B', 'D', 'A1']);
  const rules: RuleRegistry = MEASURE_RULES.map((rule) => ({
    ...rule,
    check(snapshot, binding, premises) {
      const checked = rule.check(snapshot, binding, premises);
      return checked?.outputs.some((claim) => claim.kind === 'orthogonal-directions' || claim.kind === 'line-perp-plane') ? null : checked;
    },
  }));
  expect(solvePreparedMeasure(task, { rules }).status).not.toBe('proved');
});
