import { describe, expect, it } from 'vitest';
import { createInitialState, type AppState } from './store';
import { run } from '../test/storeHarness';
import { templateScene } from '../test/scenes';
import { eulerCounts } from '../model/eulerCounts';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolveScene } from '../model/resolveScene';
import { resolvePolyhedra } from '../model/polyhedra';
import { solverFrameView } from '../model/frameView';
import { addPoint } from '../model/sceneObjects';
import { computeFigure } from '../model/figure';
import { vSub, vDot, vCross } from '../math/vec3';
import { radEq, radMulRat, radAbs } from '../math/rad';
import { rat } from '../math/rational';
import { solve } from '../solve/solvers';
import { canonicalDocument, parseDocument } from './persist';
import { toDocumentState } from './store';
import { planTetrahedronBox } from './tetrahedronBox';
import type { Scene } from '../model/types';

/** A tetrahedron of four free points. */
function tetrahedron(coords: [string, string, string][]): { state: AppState; ids: string[] } {
  let scene: Scene = templateScene('empty');
  const ids: string[] = [];
  for (const [index, [x, y, z]] of coords.entries()) {
    const added = addPoint(scene, { name: 'ABCD'[index], role: 'aux', def: { kind: 'coords', x, y, z } });
    scene = added.scene;
    ids.push(added.id);
  }
  return { state: { ...createInitialState(), scene }, ids };
}

const GENERAL: [string, string, string][] = [
  ['0', '0', '0'],
  ['4', '1', '0'],
  ['1', '3', '1'],
  ['2', '1', '5'],
];

describe('completing a tetrahedron to a parallelepiped', () => {
  it('adds four vertices and the polyhedron on the eight: three times the volume, six faces, the edges as face diagonals', () => {
    const { state, ids } = tetrahedron(GENERAL);
    const resolved = resolveScene(state.scene);
    const plan = planTetrahedronBox(state.scene, resolved, ids);
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan.scene.points).toHaveLength(8);
    expect(plan.scene.polyhedra).toHaveLength(1);

    const after = resolveScene(plan.scene);
    const body = resolvePolyhedra(plan.scene, after)[0];
    expect(body.error).toBeNull();
    const faces = body.faces.map((face) => face.positions);
    expect(eulerCounts(faces)).toEqual({ vertices: 8, edges: 12, faces: 6, characteristic: 2 });

    const [a, b, c, d] = ids.map((id) => resolved.byId.get(id)!.position!);
    const tetra = radAbs(radMulRat(vDot(vSub(b, a), vCross(vSub(c, a), vSub(d, a))), rat(1n, 6n)));
    const box = measuresOfPolyhedron(faces)!.volume;
    // The tetrahedron inscribed in a parallelepiped is a third of it.
    expect(radEq(box, radMulRat(tetra, rat(3n)))).toBe(true);

    // Every edge of the tetrahedron joins two corners of one face of the box (a diagonal of it).
    const corners = ids.map((id) => resolved.byId.get(id)!.position!);
    for (let i = 0; i < 4; i += 1)
      for (let j = i + 1; j < 4; j += 1) {
        const shared = body.faces.some((face) => {
          const on = (p: (typeof corners)[number]) => face.positions.some((q) => radEq(q.x, p.x) && radEq(q.y, p.y) && radEq(q.z, p.z));
          return on(corners[i]) && on(corners[j]);
        });
        expect(shared, `edge ${i}${j}`).toBe(true);
      }
  });

  it('is a parallelepiped of three times the volume for every tetrahedron of a grid of vertices', () => {
    const values = ['-2', '0', '1', '3'];
    let built = 0;
    for (let seed = 0; seed < 400; seed += 1) {
      // Twelve coordinates drawn deterministically from the grid.
      const pick = (n: number) => values[Math.floor((((seed + 1) * (n + 3) * 2654435761) % 4294967296) / 1073741824) % 4];
      const coords = [0, 1, 2, 3].map((i) => [pick(3 * i), pick(3 * i + 1), pick(3 * i + 2)] as [string, string, string]);
      const { state, ids } = tetrahedron(coords);
      const resolved = resolveScene(state.scene);
      if (new Set(coords.map((c) => c.join())).size < 4) continue;
      const plan = planTetrahedronBox(state.scene, resolved, ids);
      if (!plan.ok) continue;
      const [a, b, c, d] = ids.map((id) => resolved.byId.get(id)!.position!);
      const tetra = radAbs(radMulRat(vDot(vSub(b, a), vCross(vSub(c, a), vSub(d, a))), rat(1n, 6n)));
      const faces = resolvePolyhedra(plan.scene, resolveScene(plan.scene))[0].faces.map((face) => face.positions);
      expect(radEq(measuresOfPolyhedron(faces)!.volume, radMulRat(tetra, rat(3n))), seed + ': ' + coords.join(';')).toBe(true);
      expect(eulerCounts(faces)).toMatchObject({ vertices: 8, edges: 12, faces: 6 });
      built += 1;
    }
    expect(built).toBeGreaterThan(50);
  });

  it('refuses four coplanar points in words', () => {
    const { state, ids } = tetrahedron([
      ['0', '0', '0'],
      ['1', '0', '0'],
      ['0', '1', '0'],
      ['1', '1', '0'],
    ]);
    const plan = planTetrahedronBox(state.scene, resolveScene(state.scene), ids);
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.reason).toContain('в одной плоскости');
  });

  it('is one undo step, and a second press builds nothing', () => {
    const { state, ids } = tetrahedron(GENERAL);
    const built = run(state, { type: 'complete-tetrahedron-box', vertices: ids });
    expect(built.scene.points).toHaveLength(8);
    const again = run(built, { type: 'complete-tetrahedron-box', vertices: ids });
    expect(again.scene).toBe(built.scene);
    const undone = run(built, { type: 'undo' });
    expect(undone.scene.points).toHaveLength(4);
    expect(undone.scene.polyhedra).toHaveLength(0);
  });

  it('survives a save and a reload', () => {
    const { state, ids } = tetrahedron(GENERAL);
    const built = run(state, { type: 'complete-tetrahedron-box', vertices: ids });
    const written = JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(built))));
    const parsed = parseDocument(written);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.points.filter((point) => point.def.kind === 'tetrahedron-box')).toHaveLength(4);
    expect(resolvePolyhedra(parsed.document.scene, resolveScene(parsed.document.scene))[0].error).toBeNull();
  });

  it('stays out of the solvers: a cube task with such a point beside it solves as without it', () => {
    const cube = templateScene('cube', { a: '2' });
    let beside = cube;
    const ids: string[] = [];
    for (const [index, [x, y, z]] of GENERAL.entries()) {
      const added = addPoint(beside, { name: `T${index + 1}`, role: 'aux', def: { kind: 'coords', x, y, z } });
      beside = added.scene;
      ids.push(added.id);
    }
    const plan = planTetrahedronBox(beside, resolveScene(beside), ids);
    if (!plan.ok) throw new Error(plan.reason);
    const view = solverFrameView(plan.scene);
    // The four completed vertices and the polyhedron on them are gone; the free points stay as they were.
    expect(view.scene.points.map((point) => point.id)).toEqual(beside.points.map((point) => point.id));
    expect(view.scene.polyhedra).toEqual([]);
    expect(view.excluded.size).toBe(4);
    expect([...view.excluded.values()][0]).toContain('параллелепипеда');

    const faces = (scene: Scene) => computeFigure(scene, resolveScene(scene)).faces.map((face) => face.positions);
    const answer = (scene: Scene) => {
      const result = solve('solid-volume', { slots: { body: [] }, faces: faces(scene) });
      return result.ok ? result.solution.answerTex : result.error;
    };
    expect(answer(view.scene)).toBe(answer(beside));
    expect(answer(view.scene)).toBe('V = 8');
  });
});
