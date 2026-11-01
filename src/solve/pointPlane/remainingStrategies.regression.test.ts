import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { resolveScene } from '../../model/resolveScene';
import type { SolveInput } from '../types';
import { replay } from '../claim/replay';
import { matchPointPlaneStrategy } from './strategies';
import { checkedFigureSource, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { solvePreparedPointPlane } from './solve';
import { preparePointPlane } from './prepare';

function input(scene: Scene, point: string, plane: readonly string[]): SolveInput {
  const resolved = resolveScene(scene);
  const named = (id: string) => ({ id, name: scene.points.find((p) => p.id === id)!.name, position: resolved.byId.get(id)!.position! });
  return { scene, points: resolved.points, slots: { point: [named(point)], plane: plane.map(named) }, method: 'synthetic' } as SolveInput;
}
function ready(scene: Scene, point: string, plane: readonly string[]) {
  const prepared = preparePointPlane(input(scene, point, plane));
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(`${prepared.status}:${prepared.reason}`);
  return prepared;
}

describe('source-only direct point-plane roles', () => {
  it('reuses checked native normals across admitted prism cycles without new auxiliaries', () => {
    for (const n of ['3', '4', '6', '8', '12']) {
      const task = ready(templateScene('prism', { n, a: '2', h: '3' }), 'A1', ['A', 'B', 'C']);
      const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(Object.values(result.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
      expect(
        result.checkedProof.applications.some((app) => app.rule === 'projection.foot-plane' || app.rule === 'distance.perpendicular'),
      ).toBe(true);
    }
  });
  it('proves unequal-box corner volume from three original native lengths and perpendicularities', () => {
    const task = ready(templateScene('box', { a: '2', b: '3', c: '5' }), 'A', ['C', 'B1', 'D1']);
    const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const volume = result.checkedProof.applications.find((app) => app.rule === 'volume.box-corners')!;
    expect(volume).toBeDefined();
    const facts = volume.premises.map((ref) => result.applications[ref.app].outputs[ref.output]);
    expect(facts.filter((claim) => claim.kind === 'length-sq')).toHaveLength(3);
    expect(facts.filter((claim) => claim.kind === 'orthogonal-directions')).toHaveLength(3);
    expect(Object.values(result.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
  });
  it('retains authored directed shares and rejects unproved coordinate aliases', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B1', t: '-2' } });
    const task = ready(scene, 'P', ['A', 'B', 'C']);
    expect(task.source.sources['definition.P'].claim.kind).toBe('division');
    const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(
      result.checkedProof.applications.some((app) => app.rule === 'distance.share-scale' || app.rule === 'similarity.parallel-division'),
    ).toBe(true);
    const wrong = structuredClone(scene);
    wrong.points.find((point) => point.id === 'P')!.def = { kind: 'coords', x: '0', y: '0', z: '-10' };
    const admitted = preparePointPlane(input(wrong, 'P', ['A', 'B', 'C']));
    if (admitted.status === 'ready') expect(solvePreparedPointPlane(admitted, { rules: POINT_PLANE_RULES }).status).not.toBe('proved');
    else expect(admitted.status).toBe('outside-framework');
  });
  it('keeps valid general authored ratio planes separate from bounded discovery support', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const [id, a, b, t] of [
      ['M', 'A', 'B1', '1/3'],
      ['N', 'B', 'C1', '2/5'],
      ['R', 'D', 'A1', '3/7'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
    const task = ready(scene, 'C', ['M', 'N', 'R']);
    expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
    expect(task.ordinary.goal).toEqual({ kind: 'distance-sq', point: 'C', plane: task.question.plane });
  });
});

describe('remaining point-plane checked proofs', () => {
  it('replays a native normal and an external affine height with exact original source authority', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B1', t: '-2' } });
    const rules = POINT_PLANE_RULES;
    for (const point of ['A1', 'P']) {
      const task = ready(scene, point, ['A', 'B', 'C']);
      const found = solvePreparedPointPlane(task, { rules });
      expect(found.status).toBe('proved');
      if (found.status !== 'proved') throw Error(found.status);
      expect(
        replay(found.snapshot, found.proof, found.applications, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
      ).toBe(true);
      expect(
        replay(found.snapshot, found.proof, found.applications, rules, undefined, { validate: () => false }, { context: task.context }).ok,
      ).toBe(false);
    }
  });
});

it('selects the independent box volume of a native four-vertex plane and replays it', async () => {
  const { solvePreparedPointPlane } = await import('./solve');
  const task = ready(templateScene('box', { a: '2', b: '3', c: '5' }), 'A', ['C', 'B1', 'D1']);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw new Error(result.status);
  expect(result.argumentPlan).toBe('volume');
  expect(result.proofBlocks).toBeLessThanOrEqual(5);
  expect(result.checkedProof.applications.some((app) => app.rule === 'volume.box-corners')).toBe(true);
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
    }).ok,
  ).toBe(true);
});

it('admits the exact authored regular-source projection before bounded discovery', () => {
  const scene = templateScene('pyramid', { n: '8', a: '2', h: '3' });
  for (const [id, a, b, t] of [
    ['M', 'A', 'S', '1/3'],
    ['N', 'B', 'S', '2/5'],
    ['R', 'D', 'E', '3/7'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
  expect(FIGURE_AUTHORITY.validate(ready(scene, 'C', ['M', 'N', 'R']).source)).toBe(true);
});

it('keeps the independent box-corner role disjoint from every existing box strategy', () => {
  const scene = templateScene('cube', { a: '2' }),
    source = checkedFigureSource(scene)!;
  for (const tetra of [
    ['A', 'C', 'B1', 'D1'],
    ['B', 'D', 'A1', 'C1'],
  ])
    for (const point of tetra)
      expect(
        matchPointPlaneStrategy(source, scene, new Set(tetra), point, tetra.filter((id) => id !== point) as [string, string, string]),
      ).toBeNull();
});
