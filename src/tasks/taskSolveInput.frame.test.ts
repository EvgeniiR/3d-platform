import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE } from '../math/dimension';
import { usesFrame } from '../model/frameView';
import { resolveScene } from '../model/resolveScene';
import { addPoint, withSegment } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { solve } from '../solve/solvers';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from './taskSolveInput';

/** The sentence a task naming a point built from the frame is refused with, for the point called `name`. */
const refusal = (name: string) =>
  `Точка ${name} построена от координатных осей или плоскостей; площадка пока не решает задачи с такими построениями`;

interface Built {
  scene: Scene;
  id: Record<string, string>;
}

/** An empty scene with the named points, in order. */
function build(points: [string, PointDef][], base: Scene = templateScene('empty')): Built {
  let scene = base;
  const id: Record<string, string> = {};
  for (const [name, def] of points) {
    const added = addPoint(scene, { name, role: 'aux', def });
    scene = added.scene;
    id[name] = added.id;
  }
  return { scene, id };
}

function frameScene(): Built {
  const first = build([
    ['M', { kind: 'coords', x: '1', y: '2', z: '2' }],
    ['O', { kind: 'origin' }],
  ]);
  const second = build(
    [
      ['M1', { kind: 'foot-plane', point: first.id.M, refs: [], form: 'coordinate-xy' }],
      ['N', { kind: 'midpoint', a: first.id.M, b: first.id.O }],
    ],
    first.scene,
  );
  // A point hanging on a projection, and a segment drawn to it.
  const third = build([['K', { kind: 'midpoint', a: first.id.M, b: second.id.M1 }]], second.scene);
  const id = { ...first.id, ...second.id, ...third.id };
  const scene = withSegment(third.scene, new Set(), id.M, id.M1);
  return { scene, id };
}

describe('the solver never receives the coordinate frame (D-102, D-069)', () => {
  it('leaves out a point built from an axis or a frame plane and everything hanging on it', () => {
    const { scene, id } = frameScene();
    const input = assembleSolveInput({ scene, slots: {} });
    const names = input.scene!.points.map((point) => point.name);
    expect(names).toEqual(['M', 'O', 'N']);
    expect(input.allPoints!.map((point) => point.name)).toEqual(['M', 'O', 'N']);
    expect(input.scene!.segments).toEqual([]);
    for (const point of input.scene!.points) {
      expect(usesFrame(point.def), point.name).toBe(false);
      expect(point.def.kind, point.name).not.toBe('origin');
    }
    expect(scene.points.map((point) => point.id)).toContain(id.M1);
  });

  it('hands the origin over as the point (0; 0; 0)', () => {
    const { scene, id } = frameScene();
    const input = assembleSolveInput({ scene, slots: {} });
    const origin = input.scene!.points.find((point) => point.id === id.O)!;
    expect(origin.def).toEqual({ kind: 'coords', x: '0', y: '0', z: '0' });
    const resolved = resolveScene(input.scene!).byId.get(id.O)!.position!;
    expect(input.allPoints!.find((point) => point.id === id.O)!.position).toEqual(resolved);
  });

  it('leaves a scene without the frame alone, as the same object', () => {
    const cube = templateScene('cube', { a: '6' });
    expect(assembleSolveInput({ scene: cube, slots: {} }).scene).toBe(cube);
  });

  it('refuses a task that names a point built from the frame, in words', () => {
    const { scene, id } = frameScene();
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [id.M, id.M1] } });
    expect(input.unresolved).toEqual({ segment: refusal('M₁') });
    const outcome = solve('segment-length', { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    expect(outcome).toMatchObject({ ok: false, error: refusal('M₁') });
  });

  it('refuses a task naming a projection onto an equation plane, while its exact point remains in the scene', () => {
    const first = build([['O', { kind: 'origin' }]]);
    const { scene, id } = build(
      [['F', { kind: 'foot-plane', point: first.id.O, refs: [], form: 'equation', equation: ['1', '1', '1', '3'] }]],
      first.scene,
    );
    expect(resolveScene(scene).errors).toEqual([]);
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [first.id.O, id.F] } });
    expect(input.unresolved?.segment).toContain('плоскости, заданной уравнением');
    expect(input.scene!.points.map((point) => point.name)).toEqual(['O']);
  });

  it('still solves a task over the origin: |OM| for M(1; 2; 2) is 3 by the coordinate method', () => {
    const { scene, id } = frameScene();
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [id.O, id.M] } });
    const outcome = solve('segment-length', { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.solution.answerTex).toContain('3');
  });

  it('solves the figure’s own task unchanged when a frame projection stands beside it', () => {
    const cube = build([], templateScene('cube', { a: '6' }));
    const names = new Map(cube.scene.points.map((point) => [point.name, point.id]));
    const slots = { segment: [names.get('A')!, names.get('C1')!] };
    const alone = assembleSolveInput({ scene: cube.scene, taskKind: 'segment-length', slots });
    const projected = build([['P', { kind: 'foot-plane', point: names.get('C1')!, refs: [], form: 'coordinate-yz' }]], cube.scene);
    const beside = assembleSolveInput({ scene: projected.scene, taskKind: 'segment-length', slots });
    const solveIt = (input: typeof alone) => solve('segment-length', { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    const one = solveIt(alone);
    const two = solveIt(beside);
    expect(one.ok && two.ok).toBe(true);
    if (!one.ok || !two.ok) return;
    expect(two.solution.answerTex).toBe(one.solution.answerTex);
    expect(two.solution.steps.map((step) => step.id)).toEqual(one.solution.steps.map((step) => step.id));
    expect(beside.allPoints!.map((point) => point.id)).toEqual(alone.allPoints!.map((point) => point.id));
  });

  it('applies the same cut to a view the question was pruned to', () => {
    const { scene, id } = frameScene();
    const view: Scene = { ...scene, points: scene.points.filter((point) => point.id !== id.N) };
    const input = assembleSolveInput({ scene, slots: {} }, { view });
    expect(input.scene!.points.map((point) => point.name)).toEqual(['M', 'O']);
  });
});
