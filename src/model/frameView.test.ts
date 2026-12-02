import { describe, expect, it } from 'vitest';
import { solverFrameView, usesFrame } from './frameView';
import { addPoint, withBody, withSection, withSegment } from './sceneObjects';
import { SPACE_TARGET, type PointDef, type Scene } from './types';
import { templateScene } from '../test/scenes';

const refusal = (name: string) =>
  `Точка ${name} построена от координатных осей или плоскостей; площадка пока не решает задачи с такими построениями`;

function plus(scene: Scene, name: string, def: PointDef): { scene: Scene; id: string } {
  return addPoint(scene, { name, role: 'aux', def });
}

describe('which definitions name the frame', () => {
  it('are the axis ones and the frame planes, and nothing else', () => {
    const uses: PointDef[] = [
      { kind: 'on-line', axis: 'x', t: '1' },
      { kind: 'foot-line', point: 'P', axis: 'z' },
      { kind: 'foot-plane', point: 'P', refs: [], form: 'coordinate-yz' },
      { kind: 'foot-plane', point: 'P', refs: ['A'], form: 'axis-perpendicular-x' },
    ];
    const free: PointDef[] = [
      { kind: 'origin' },
      { kind: 'coords', x: '0', y: '0', z: '0' },
      { kind: 'on-line', a: 'A', b: 'B', t: '1' },
      { kind: 'foot-line', point: 'P', a: 'A', b: 'B' },
      { kind: 'foot-plane', point: 'P', refs: ['A', 'B', 'C'] },
      { kind: 'foot-plane', point: 'P', refs: ['K', 'A', 'B', 'C'], form: 'parallel-plane' },
    ];
    expect(uses.map(usesFrame)).toEqual([true, true, true, true]);
    expect(free.map(usesFrame)).toEqual([false, false, false, false, false, false]);
  });
});

describe('the scene the solver sees', () => {
  it('is the scene itself when it holds no frame reference', () => {
    const cube = templateScene('cube', { a: '2' });
    const view = solverFrameView(cube);
    expect(view.scene).toBe(cube);
    expect(view.excluded.size).toBe(0);
  });

  it('drops a projection, its dependants, the segments and bodies on them, and names each in the refusal', () => {
    let scene = templateScene('empty');
    const m = plus(scene, 'M', { kind: 'coords', x: '3', y: '4', z: '5' });
    const foot = plus(m.scene, 'M1', { kind: 'foot-line', point: m.id, axis: 'y' });
    const mid = plus(foot.scene, 'N', { kind: 'midpoint', a: m.id, b: foot.id });
    const far = plus(mid.scene, 'F', { kind: 'coords', x: '0', y: '0', z: '9' });
    scene = withSegment(far.scene, new Set(), m.id, foot.id);
    scene = withSegment(scene, new Set(), m.id, far.id);
    scene = withBody(scene, { kind: 'sphere', center: mid.id, radius: { kind: 'expr', value: '1' } });
    const view = solverFrameView(scene);
    expect(view.scene.points.map((point) => point.id)).toEqual([m.id, far.id]);
    expect(view.scene.segments.map((segment) => [segment.a, segment.b])).toEqual([[m.id, far.id]]);
    expect(view.scene.bodies).toEqual([]);
    expect([...view.excluded]).toEqual([
      [foot.id, refusal('M₁')],
      [mid.id, refusal('N')],
    ]);
  });

  it('rewrites the origin to (0; 0; 0), keeping its id and name, and keeps what stands on it', () => {
    const o = plus(templateScene('empty'), 'O', { kind: 'origin' });
    const a = plus(o.scene, 'A', { kind: 'coords', x: '2', y: '0', z: '0' });
    const mid = plus(a.scene, 'N', { kind: 'midpoint', a: o.id, b: a.id });
    const view = solverFrameView(mid.scene);
    expect(view.scene).not.toBe(mid.scene);
    expect(view.scene.points.map((point) => [point.id, point.name, point.def.kind])).toEqual([
      [o.id, 'O', 'coords'],
      [a.id, 'A', 'coords'],
      [mid.id, 'N', 'midpoint'],
    ]);
    expect(view.scene.points[0].def).toEqual({ kind: 'coords', x: '0', y: '0', z: '0' });
    expect(view.excluded.size).toBe(0);
    expect(mid.scene.points[0].def).toEqual({ kind: 'origin' });
  });

  it('leaves a figure’s own points alone beside a projection', () => {
    const cube = templateScene('cube', { a: '2' });
    const vertex = cube.points[6].id;
    const withProjection = plus(cube, 'P', { kind: 'foot-plane', point: vertex, refs: [], form: 'coordinate-xy' });
    const view = solverFrameView(withProjection.scene);
    expect(view.scene.points).toEqual(cube.points);
    expect([...view.excluded.keys()]).toEqual([withProjection.id]);
  });
});

describe('the planes in space the solver never sees (D-103)', () => {
  const free = () => {
    let scene = templateScene('empty');
    const ids: string[] = [];
    for (const [name, x, y, z] of [
      ['A', 0, 0, 0],
      ['B', 4, 0, 0],
      ['C', 0, 3, 0],
    ] as const) {
      const added = plus(scene, name, { kind: 'coords', x: String(x), y: String(y), z: String(z) });
      scene = added.scene;
      ids.push(added.id);
    }
    return { scene, ids };
  };

  it('are left out of the solver scene together with the points built on them, and the points are named in the refusal', () => {
    const { scene: start, ids } = free();
    const withPlane = withSection(start, { refs: ids }, SPACE_TARGET);
    const onPlane = plus(withPlane, 'E', { kind: 'on-plane', refs: ids, solve: 'z', first: '1', second: '1' });
    const moved = plus(onPlane.scene, 'T', { kind: 'translate', point: ids[0], a: ids[0], b: ids[1] });
    const view = solverFrameView(moved.scene);
    expect(view.scene.sections).toEqual([]);
    expect(view.scene.points.map((point) => point.id)).toEqual(ids);
    expect([...view.excluded.keys()].sort()).toEqual([onPlane.id, moved.id].sort());
    // The scene the teacher sees is untouched.
    expect(moved.scene.sections).toHaveLength(1);
  });

  it('leaves a plane alone when the scene has none and cuts a polyhedron by its own sections', () => {
    const cube = templateScene('cube', { a: '2' });
    const named = (name: string) => cube.points.find((point) => point.name === name)!.id;
    const cut = withSection(cube, { refs: [named('A'), named('C'), named('B1')] });
    expect(solverFrameView(cut).scene).toBe(cut);
  });

  it('names every definition that holds a frame plane, a plane perpendicular to a line, or a vector shift', () => {
    const defs: PointDef[] = [
      { kind: 'on-plane', refs: ['A', 'B', 'C'], solve: 'z', first: '1', second: '1' },
      { kind: 'translate', point: 'A', a: 'B', b: 'C' },
      { kind: 'cross-plane', a: 'A', b: 'B', refs: [], form: 'coordinate-xy' },
      { kind: 'cross-plane', a: 'A', b: 'B', refs: ['C'], form: 'axis-perpendicular-x' },
      { kind: 'cross-plane', a: 'A', b: 'B', refs: ['C', 'A', 'B'], form: 'perpendicular-line' },
      { kind: 'foot-plane', point: 'A', refs: ['B', 'A', 'C'], form: 'perpendicular-line' },
      { kind: 'reflect-plane', point: 'A', refs: ['B', 'A', 'C'], form: 'perpendicular-line' },
    ];
    expect(defs.map(usesFrame)).toEqual(defs.map(() => true));
    const ordinary: PointDef[] = [
      { kind: 'cross-plane', a: 'A', b: 'B', refs: ['C', 'D', 'E'] },
      { kind: 'cross-plane', a: 'A', b: 'B', refs: ['C', 'D', 'E', 'F'], form: 'parallel-plane' },
      { kind: 'reflect-plane', point: 'A', refs: ['B', 'C', 'D'] },
    ];
    expect(ordinary.map(usesFrame)).toEqual(ordinary.map(() => false));
  });
});
