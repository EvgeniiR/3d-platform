import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { withTechniques } from '../planning/techniques/registry';
import { withDisabledRecipes } from '../planning/techniques/legacy';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Scene } from '../../model/types';
import type { SolveInput } from '../types';
import { prepareMeasure, prepareMeasureSource } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import type { MeasureKind } from './types';

function run(kind: MeasureKind, input: SolveInput) {
  const source = prepareMeasureSource(kind, input);
  expect(source.status).toBe('ready');
  if (source.status !== 'ready') throw Error(source.reason);
  expect(FIGURE_AUTHORITY.validate(source.base)).toBe(true);
  const task = withDisabledRecipes(['*'], () => withTechniques([], () => prepareMeasure(kind, input)));
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans).toEqual([]);
  const result = withDisabledRecipes(['*'], () => withTechniques([], () => solvePreparedMeasure(task)));
  expect(
    result.status,
    'error' in result ? result.error : JSON.stringify('stats' in result ? { status: result.status, stats: result.stats } : result),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: source.context,
      goalPolicy: measureGoalPolicy(result.snapshot, source.question),
    }).ok,
  ).toBe(true);
  const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!;
  const missing = MEASURE_RULES.map((rule) => (rule.id === root.rule ? { ...rule, check: () => null } : rule));
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, missing, undefined, FIGURE_AUTHORITY, {
      context: source.context,
      goalPolicy: measureGoalPolicy(result.snapshot, source.question),
    }).ok,
  ).toBe(false);
  return result;
}
function authored(): Scene {
  const scene = templateScene('box', { a: '4', b: '6', c: '8' });
  for (const [id, a, b, m, n] of [
    ['P', 'A', 'B', '1', '1'],
    ['Q', 'A', 'D', '1', '2'],
    ['R', 'A', 'A1', '1', '3'],
  ] as const)
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a, b, m, n } });
  scene.points.push({ id: 'S', name: 'S', role: 'aux', def: { kind: 'midpoint', a: 'P', b: 'Q' } });
  scene.points.push({ id: 'T', name: 'T', role: 'aux', def: { kind: 'ratio', a: 'S', b: 'R', m: '1', n: '2' } });
  return scene;
}
it.each([
  ['segment-length', { segment: ['A', 'T'] }, '4/3'],
  ['segment-ratio', { s1: ['A', 'T'], s2: ['A', 'B'] }, '1/12'],
  ['triangle-area', { tri: ['P', 'Q', 'R'] }, '12'],
  ['tetrahedron-volume', { tetra: ['A', 'P', 'Q', 'R'] }, '16/9'],
] as const)('discovers authored %s from the common language with every recipe and technique disabled', (kind, slots, squared) => {
  const scene = authored(),
    result = run(kind, {
      ...assembleSolveInput({
        scene,
        taskKind: kind,
        slots: Object.fromEntries(Object.entries(slots).map(([field, ids]) => [field, [...ids]])),
      }),
      method: 'synthetic',
    });
  expect(result.value.squared).toEqual(parseExact(squared));
});
it('retains the original tetrahedral similarity proof quality without a prepared replacement chain', () => {
  const entry = findLibraryTask('school-tetrahedron-similar-volume')!,
    loaded = loadLibraryTask(entry);
  if (!loaded.ok) throw Error(loaded.error);
  const result = run('tetrahedron-volume', {
    ...assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots, taskKind: entry.kind }),
    method: 'synthetic',
  });
  expect(result.value.squared).toEqual(parseExact('81/8'));
  expect(result.proof.cost).toBe(17);
  expect(result.proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
});

it('joins retained exact division facts through the original algebraic proposer without a length-ratio route', () => {
  const scene = templateScene('box', { a: '6', b: '4', c: '3' });
  scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  scene.points.push({ id: 'Q', name: 'Q', role: 'aux', def: { kind: 'ratio', a: 'P', b: 'B', m: '1', n: '2' } });
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1: ['A', 'Q'], s2: ['A', 'B'] } }),
    method: 'synthetic' as const,
  };
  const task = withDisabledRecipes(['*'], () => withTechniques([], () => prepareMeasure('segment-ratio', input)));
  if (task.status !== 'ready') throw Error(task.reason);
  const rules = MEASURE_RULES.filter((rule) => rule.id !== 'measure.ratio-lengths');
  const result = withDisabledRecipes(['*'], () => withTechniques([], () => solvePreparedMeasure(task, { rules })));
  expect(result.status, 'stats' in result ? JSON.stringify(result.stats) : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact('4/9'));
  expect(result.proof.applications.some((app) => app.rule === 'section.division-solve')).toBe(true);
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  const missing = rules.map((rule) => (rule.id === 'section.division-solve' ? { ...rule, check: () => null } : rule));
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, missing, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(false);
});
