import { expect, it } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { prepareAngle } from './prepare';
import { incrementalAngleSession } from './incrementalSession';
import { ANGLE_RULES } from './registry';
import { solve } from '../solvers';
import { captureArgument, reconstructArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
import { figureDefinitionArena } from '../rules/figureDefinitionArena';
import type { PointDef, Scene } from '../../model/types';
import { stableKey } from '../claim/identity';
import { templateScene } from '../../test/scenes';

function input(scene: Scene) {
  return { ...assembleSolveInput({ scene, slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'D'] } }), method: 'synthetic' as const };
}
function preparation(scene: Scene) {
  const task = prepareAngle('angle-planes', input(scene));
  if (task.status !== 'ready' || !task.incremental) throw Error(`Missing incremental source: ${task.status}`);
  return task;
}
function sceneWithHelper(def: PointDef) {
  const scene = structuredClone(incrementalGeometryFixtures[0].input().scene!);
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def });
  for (let at = 1; at <= 60; at++)
    scene.points.push({ id: `U${at}`, name: `U${at}`, role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: `${at}/101` } });
  return scene;
}

it.each([
  { kind: 'midpoint', a: 'A', b: 'C' },
  { kind: 'ratio', a: 'A', b: 'C', m: '1', n: '1' },
  { kind: 'on-line', a: 'A', b: 'C', t: '1/2' },
] satisfies PointDef[])('activates an eligible $kind by mathematical need and preserves its authored identity', (definition) => {
  const scene = sceneWithHelper(definition),
    task = preparation(scene);
  expect(Object.keys(task.incremental!.source.points)).not.toContain('K');
  expect(Object.keys(task.incremental!.source.points)).toHaveLength(5);
  expect(Object.keys(figureDefinitionArena(task.incremental!.source).entries)).toHaveLength(61);
  const result = solve('angle-planes', input(scene));
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked publication');
  expect(result.diagnostics.snapshot!.points.K?.origin).toBe('given');
  expect(result.diagnostics.snapshot!.points.K?.name).toBe('K');
  expect(Object.keys(result.diagnostics.snapshot!.points).filter((id) => id.startsWith('U'))).toEqual([]);
  expect(result.solution.steps.some((step) => stableKey(step).includes('K'))).toBe(true);
  const captured = captureArgument('angle-planes', input(scene), result, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.reason);
  const reopened = reconstructArgument('angle-planes', input(scene), captured.intent, createArgumentOperation());
  expect(reopened.status, reopened.status === 'published' ? '' : reopened.reason).toBe('published');
});

it('retains checked work and saved argument through rename, wider research and unused inventory additions', () => {
  const scene = sceneWithHelper({ kind: 'midpoint', a: 'A', b: 'C' });
  const original = preparation(scene),
    result = solve('angle-planes', input(scene));
  const owner = incrementalAngleSession(original, { rules: ANGLE_RULES });
  const namespace = owner.workspace.namespace,
    edges = [...owner.workspace.edges];
  const captured = captureArgument('angle-planes', input(scene), result, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  const renamed = structuredClone(scene);
  renamed.points.find((point) => point.id === 'K')!.name = 'Z';
  renamed.points.find((point) => point.id === 'A')!.name = 'X';
  renamed.points.push({ id: 'Extra', name: 'Extra', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const same = incrementalAngleSession(preparation(renamed), { rules: ANGLE_RULES, limits: { proposals: 100000 } });
  expect(same).toBe(owner);
  expect(same.workspace.namespace).toBe(namespace);
  edges.forEach((edge) => expect(same.workspace.edges[edge.id]).toBe(edge));
  expect(same.workspace.snapshot.points.K.name).toBe('Z');
  expect(same.workspace.snapshot.points.Extra).toBeUndefined();
  const reopened = reconstructArgument('angle-planes', input(renamed), captured.intent, createArgumentOperation());
  expect(reopened.status, reopened.status === 'published' ? '' : reopened.reason).toBe('published');
  const edited = structuredClone(renamed);
  edited.points.find((point) => point.id === 'K')!.def = { kind: 'ratio', a: 'A', b: 'C', m: '1', n: '2' };
  expect(incrementalAngleSession(preparation(edited), { rules: ANGLE_RULES })).not.toBe(owner);
  expect(reconstructArgument('angle-planes', input(edited), captured.intent, createArgumentOperation()).status).not.toBe('published');
  const resized = templateScene('pyramid', { n: '4', a: '8', h: '4', origin: 'center' });
  resized.points.push(...renamed.points.filter((point) => point.role === 'aux'));
  expect(incrementalAngleSession(preparation(resized), { rules: ANGLE_RULES })).not.toBe(owner);
  expect(reconstructArgument('angle-planes', input(resized), captured.intent, createArgumentOperation()).status).not.toBe('published');
});

it('publishes and restores an authored foot through the same original declaration checker as a generated foot', () => {
  const scene = sceneWithHelper({ kind: 'midpoint', a: 'A', b: 'C' });
  scene.points.push({ id: 'L', name: 'L', role: 'aux', def: { kind: 'foot-line', point: 'K', a: 'S', b: 'B' } });
  const result = solve('angle-planes', input(scene));
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked argument');
  expect(result.diagnostics.snapshot!.points.L).toMatchObject({ origin: 'given', name: 'L' });
  const declaration = result.diagnostics.proof.applications.find(
    (app) => app.rule === 'construction.foot-line' && app.binding.kind === 'construction.foot-line' && app.binding.foot === 'L',
  );
  expect(declaration?.introduces).toEqual([]);
  expect(declaration?.outputs.map((claim) => claim.kind)).toEqual(['foot-line', 'on-line', 'orthogonal-directions']);
  expect(result.diagnostics.derivation?.gaps).toEqual([]);
  const captured = captureArgument('angle-planes', input(scene), result, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.reason);
  expect(reconstructArgument('angle-planes', input(scene), captured.intent, createArgumentOperation()).status).toBe('published');
});
