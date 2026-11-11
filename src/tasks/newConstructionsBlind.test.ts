import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE } from '../math/dimension';
import { solverFrameView, usesUnreadConstruction } from '../model/frameView';
import { addPoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { solve } from '../solve/solvers';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from './taskSolveInput';

/** The sentence a task naming such a point (or one built on it) is refused with. */
const refusal = (name: string) =>
  `Точка ${name} зависит от центра треугольника, основания биссектрисы или общего перпендикуляра; площадка пока не решает задачи с такими построениями`;

/** A cube with the three new constructions standing beside it, and a midpoint hanging on one of them. */
function besideCube(): { cube: Scene; scene: Scene; names: Map<string, string>; ids: Record<string, string> } {
  const cube = templateScene('cube', { a: '6' });
  const names = new Map(cube.points.map((point) => [point.name, point.id]));
  const id = (name: string) => names.get(name)!;
  const defs: [string, PointDef][] = [
    ['G', { kind: 'triangle-point', centre: 'centroid', refs: [id('A'), id('B'), id('C')] }],
    ['L', { kind: 'bisector-foot', at: id('A'), a: id('B'), b: id('D') }],
    ['P', { kind: 'common-perpendicular', on: [id('A'), id('B1')], other: [id('B'), id('C')] }],
  ];
  let scene = cube;
  const ids: Record<string, string> = {};
  for (const [name, def] of defs) {
    const added = addPoint(scene, { name, role: 'aux', def });
    scene = added.scene;
    ids[name] = added.id;
  }
  const hung = addPoint(scene, { name: 'S', role: 'aux', def: { kind: 'midpoint', a: ids.G, b: id('A') } });
  return { cube, scene: hung.scene, names, ids: { ...ids, S: hung.id } };
}

describe('the solver never receives the constructions it has no reading for (D-069)', () => {
  it('names the three kinds as unread, and no other kind', () => {
    expect(usesUnreadConstruction({ kind: 'triangle-point', centre: 'incentre', refs: ['a', 'b', 'c'] })).toBe(true);
    expect(usesUnreadConstruction({ kind: 'bisector-foot', at: 'a', a: 'b', b: 'c' })).toBe(true);
    expect(usesUnreadConstruction({ kind: 'common-perpendicular', on: ['a', 'b'], other: ['c', 'd'] })).toBe(true);
    expect(usesUnreadConstruction({ kind: 'face-incenter', refs: ['a', 'b', 'c'] })).toBe(false);
    expect(usesUnreadConstruction({ kind: 'midpoint', a: 'a', b: 'b' })).toBe(false);
  });

  it('leaves them out with what hangs on them and says why, without mentioning coordinate axes', () => {
    const { scene, ids } = besideCube();
    const view = solverFrameView(scene);
    expect([...view.excluded.keys()].sort()).toEqual([ids.G, ids.L, ids.P, ids.S].sort());
    expect(view.excluded.get(ids.G)).toBe(refusal('G'));
    expect(view.excluded.get(ids.S)).toBe(refusal('S'));
    expect(view.excluded.get(ids.G)).not.toContain('координатн');
    expect(view.scene.points.every((point) => !usesUnreadConstruction(point.def))).toBe(true);
    // The teacher's scene is untouched.
    expect(scene.points.some((point) => point.id === ids.G)).toBe(true);
  });

  it('returns the very same object for a scene that holds none of them', () => {
    const cube = templateScene('cube', { a: '6' });
    expect(solverFrameView(cube).scene).toBe(cube);
  });

  it('solves a cube task identically with and without them beside it', () => {
    const { cube, scene, names } = besideCube();
    const slots = { segment: [names.get('A')!, names.get('C1')!] };
    const alone = assembleSolveInput({ scene: cube, taskKind: 'segment-length', slots });
    const beside = assembleSolveInput({ scene, taskKind: 'segment-length', slots });
    const solveIt = (input: typeof alone) => solve('segment-length', { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    const one = solveIt(alone);
    const two = solveIt(beside);
    expect(one.ok && two.ok).toBe(true);
    if (!one.ok || !two.ok) return;
    expect(two.solution).toEqual(one.solution);
    expect(beside.allPoints!.map((point) => point.id)).toEqual(alone.allPoints!.map((point) => point.id));
  });

  it('refuses a task that names one of them, in words', () => {
    const { scene, names, ids } = besideCube();
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [names.get('A')!, ids.G] } });
    expect(input.unresolved).toEqual({ segment: refusal('G') });
    const outcome = solve('segment-length', { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    expect(outcome).toMatchObject({ ok: false, error: refusal('G') });
  });
});
