import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { applyMeasureScale } from './dimensions';
import { radFromRat } from '../math/rad';
import { rat } from '../math/rational';
import { vEq, vScale, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { templateScene } from '../test/scenes';
import { givenPlane } from './givenPlane';
import { prepareAffineCoordinates } from './affineCoordinates';
import { solveAffineVectorDemand } from './affineVectorSolvers';
import type { Pt, SolveInput } from './types';

function input(scene: Scene, names: Record<string, string[]>): SolveInput {
  const resolved = resolveScene(scene);
  const allPoints = scene.points.flatMap((record): Pt[] => {
    const position = resolved.byId.get(record.id)?.position;
    return position ? [{ id: record.id, name: record.name, position }] : [];
  });
  const at = (name: string) => allPoints.find((point) => point.name === name)!;
  return { scene, allPoints, slots: Object.fromEntries(Object.entries(names).map(([slot, refs]) => [slot, refs.map(at)])) };
}
function add(scene: Scene, name: string, def: PointDef): Scene {
  return addPoint(scene, { name, role: 'aux', def }).scene;
}
function tetrahedron(shear = 0, height = 3): Scene {
  const scene = templateScene('tetrahedron', { a: '6' });
  const coordinates = [
    [0, 0, 0],
    [5, 0, 0],
    [shear, 4, 0],
    [2, 1, height],
  ];
  return {
    ...scene,
    template: null,
    points: scene.points.map((point, index) => ({
      ...point,
      def: { kind: 'coords', x: String(coordinates[index][0]), y: String(coordinates[index][1]), z: String(coordinates[index][2]) },
    })),
  };
}
function centroids(scene: Scene): Scene {
  scene = add(scene, 'K', { kind: 'face-center', refs: ['B', 'C', 'D'], definition: 'triangle-medians' });
  return add(scene, 'L', { kind: 'face-center', refs: ['A', 'C', 'D'], definition: 'triangle-medians' });
}

describe('source-bound affine vector demands', () => {
  it('derives centroid ratios in convex nonregular tetrahedra without any metric frame', () => {
    for (const shear of [-3, 0, 4])
      for (const height of [1, 3, 7]) {
        const data = input(centroids(tetrahedron(shear, height)), { s1: ['K', 'L'], s2: ['A', 'B'] });
        const [k, l] = data.slots.s1,
          [a, b] = data.slots.s2;
        expect(vEq(vSub(l.position, k.position), vScale(vSub(b.position, a.position), radFromRat(rat(-1n, 3n))))).toBe(true);
        const result = solveAffineVectorDemand('segment-ratio', data);
        expect(result?.ok).toBe(true);
        if (!result?.ok) continue;
        expect(result.solution.answerTex).toContain('1:3');
        expect(result.solution.steps.map((step) => step.id)).toEqual(['affine-basis', 'affine-derive-K', 'affine-collinear-vectors']);
        const centers = result.solution.steps[1].lines;
        expect(centers).toEqual([
          'K=\\dfrac{B+C+D}{3}',
          'K=\\left(\\dfrac{1}{3};\\ \\dfrac{1}{3};\\ \\dfrac{1}{3}\\right)',
          'L=\\dfrac{A+C+D}{3}',
          'L=\\left(0;\\ \\dfrac{1}{3};\\ \\dfrac{1}{3}\\right)',
        ]);
        expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/sqrt|sin|cos/);
        expect(result.solution.cues.every((cue) => cue.kind === 'vector')).toBe(true);
      }
  });
  it('retains both authored median intersections and derives their vector ratio', () => {
    let scene = tetrahedron(2, 5);
    for (const [name, a, b] of [
      ['K', 'B', 'D'],
      ['L', 'C', 'D'],
      ['M', 'A', 'B'],
    ])
      scene = add(scene, name, { kind: 'midpoint', a, b });
    scene = add(scene, 'P', { kind: 'cross-plane', a: 'A', b: 'K', refs: ['B', 'L', 'C', 'M'], form: 'parallel-line' });
    scene = add(scene, 'Q', { kind: 'cross-lines', a: 'P', along: ['C', 'M'], c: 'B', d: 'L' });
    const data = input(scene, { s1: ['P', 'Q'], s2: ['C', 'M'] });
    const result = solveAffineVectorDemand('segment-ratio', data);
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(result.solution.answerTex).toContain('2:5');
    expect(result.solution.steps.some((step) => step.id === 'affine-derive-P')).toBe(true);
    const meeting = result.solution.steps.find((step) => step.id === 'affine-derive-Q')!;
    expect(meeting.lines).toHaveLength(2);
    expect(meeting.lines[1]).toContain('\\overrightarrow{QP}=\\dfrac{2}{5}\\,\\overrightarrow{CM}');
    for (const first of [
      ['P', 'Q'],
      ['Q', 'P'],
    ])
      for (const second of [
        ['C', 'M'],
        ['M', 'C'],
      ]) {
        const oriented = solveAffineVectorDemand('segment-ratio', input(scene, { s1: first, s2: second }));
        expect(oriented?.ok).toBe(true);
        if (!oriented?.ok) continue;
        const sign = (first[0] === 'P') === (second[0] === 'C') ? '-' : '';
        expect(oriented.solution.steps.at(-1)?.lines[0]).toBe(
          `\\overrightarrow{${first.join('')}}=${sign}\\dfrac{2}{5}\\,\\overrightarrow{${second.join('')}}`,
        );
        expect(oriented.solution.answerTex).toContain('2:5');
      }
    const [p, q] = data.slots.s1,
      [c, m] = data.slots.s2;
    expect(vEq(vSub(q.position, p.position), vScale(vSub(m.position, c.position), radFromRat(rat(-2n, 5n))))).toBe(true);
  });
  it('solves a plane through a median parallel to a source line by coefficient equations', () => {
    let scene = tetrahedron(-1, 6);
    scene = add(scene, 'N', { kind: 'midpoint', a: 'B', b: 'D' });
    scene = add(scene, 'M', { kind: 'midpoint', a: 'B', b: 'C' });
    const data = input(scene, { plane: [], from: ['A'], to: ['C'] });
    const given = givenPlane(
      { refs: ['D', 'M', 'A', 'N'], form: 'parallel-line' },
      new Map(data.allPoints!.map((point) => [point.id, point])),
    );
    if (typeof given === 'string') throw new Error(given);
    const result = solveAffineVectorDemand('segment-plane-ratio', { ...data, planes: { plane: given } });
    expect(result?.ok).toBe(true);
    if (result?.ok) expect(result.solution.answerTex).toContain('1:2');
  });
  it('uses verified prism translations for plane ratios and plane parallelism', () => {
    let scene = templateScene('prism', { n: '3', a: '6', h: '8', origin: 'vertex' });
    scene = add(scene, 'M', { kind: 'midpoint', a: 'A', b: 'A1' });
    scene = add(scene, 'N', { kind: 'midpoint', a: 'B', b: 'C' });
    scene = add(scene, 'K', { kind: 'ratio', a: 'B', b: 'B1', m: '1', n: '3' });
    const data = input(scene, { plane: [], from: ['A'], to: ['C'] });
    const given = givenPlane(
      { refs: ['B', 'M', 'N', 'K'], form: 'parallel-line' },
      new Map(data.allPoints!.map((point) => [point.id, point])),
    );
    if (typeof given === 'string') throw new Error(given);
    const result = solveAffineVectorDemand('segment-plane-ratio', { ...data, planes: { plane: given } });
    expect(result?.ok).toBe(true);
    if (result?.ok) expect(result.solution.answerTex).toContain('1:1');
    for (const [name, refs] of [
      ['O1', ['A', 'B', 'B1', 'A1']],
      ['O2', ['B', 'C', 'C1', 'B1']],
      ['O3', ['C', 'A', 'A1', 'C1']],
    ] as const) {
      scene = add(scene, name, { kind: 'face-center', refs: [...refs], definition: 'parallelogram-diagonals' });
    }
    const parallel = solveAffineVectorDemand(
      'prove-planes-parallel',
      input(scene, { plane1: ['O1', 'O2', 'O3'], plane2: ['A', 'B', 'C'] }),
    );
    expect(parallel?.ok).toBe(true);
    if (parallel?.ok) {
      expect(parallel.solution.steps.at(-1)?.lines).toEqual(['O_{1}O_{2}O_{3}:\\quad z=\\dfrac{1}{2}', 'ABC:\\quad z=0']);
      expect(parallel.solution.steps.find((step) => step.id === 'affine-derive-O1')?.lines).toHaveLength(6);
      expect(parallel.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/sqrt|\\\\vec\{n/);
    }
    const stale = structuredClone(scene);
    stale.template!.params.h = '9';
    expect(prepareAffineCoordinates(input(stale, { s1: ['A', 'M'], s2: ['A', 'A1'] }), [])).toBeNull();
  });
  it('proves strict parallelism and checks nonincidence without metric normals', () => {
    let scene = tetrahedron();
    scene = add(scene, 'M', { kind: 'midpoint', a: 'A', b: 'B' });
    scene = add(scene, 'N', { kind: 'midpoint', a: 'A', b: 'C' });
    const lines = solveAffineVectorDemand('prove-lines-parallel', input(scene, { l1: ['M', 'N'], l2: ['B', 'C'] }));
    expect(lines?.ok).toBe(true);
    const linePlane = solveAffineVectorDemand('prove-line-plane-parallel', input(scene, { line: ['M', 'N'], plane: ['B', 'C', 'D'] }));
    expect(linePlane?.ok).toBe(true);
    expect(solveAffineVectorDemand('prove-lines-parallel', input(scene, { l1: ['M', 'N'], l2: ['N', 'M'] }))).toBeNull();
    expect(solveAffineVectorDemand('prove-line-plane-parallel', input(scene, { line: ['M', 'N'], plane: ['A', 'B', 'C'] }))).toBeNull();
  });
  it('derives median concurrency and directed division shares in the same affine basis', () => {
    let scene = tetrahedron(1, 7);
    for (const [name, a, b] of [
      ['K', 'B', 'C'],
      ['L', 'C', 'A'],
      ['M', 'A', 'B'],
    ])
      scene = add(scene, name, { kind: 'midpoint', a, b });
    const result = solveAffineVectorDemand('prove-segments-concurrent', input(scene, { s1: ['A', 'K'], s2: ['B', 'L'], s3: ['C', 'M'] }));
    expect(result?.ok).toBe(true);
    if (result?.ok) {
      expect(result.solution.answerTex.match(/2:1/g)).toHaveLength(3);
      expect(result.solution.steps.at(-1)?.id).toBe('affine-concurrent-ratios');
    }
  });
  it('keeps affine coefficients independent of the common symbolic length scale', () => {
    const data = input(centroids(tetrahedron()), { s1: ['K', 'L'], s2: ['A', 'B'] });
    const result = solveAffineVectorDemand('segment-ratio', data);
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(result.solution.coordinateFrame).toBe('affine');
    const scaled = applyMeasureScale({ ...result.solution, method: 'coordinate' }, 'segment-ratio', SYMBOL_SCALE);
    expect(scaled.steps).toBe(result.solution.steps);
    expect(scaled.answerTex).toBe(result.solution.answerTex);
    expect(scaled.steps.some((step) => step.id === 'scale-normalization')).toBe(false);
  });
  it('leaves a source-stated meeting on its direct two-step argument', () => {
    let scene = tetrahedron();
    scene = add(scene, 'K', { kind: 'midpoint', a: 'A', b: 'B' });
    const data = input(scene, { plane: ['K', 'C', 'D'], from: ['A'], to: ['B'] });
    expect(solveAffineVectorDemand('segment-plane-ratio', data)).toBeNull();
  });
  it('rejects a supplied coordinate or authored definition that does not replay', () => {
    const data = input(centroids(tetrahedron()), { s1: ['K', 'L'], s2: ['A', 'B'] });
    const point = data.slots.s1[0];
    expect(
      prepareAffineCoordinates({ ...data, slots: { ...data.slots, s1: [{ ...point, name: 'Other' }, data.slots.s1[1]] } }, [point]),
    ).toBeNull();
    const changed = structuredClone(data.scene!);
    changed.points.find((point) => point.id === 'K')!.def = { kind: 'foot-line', point: 'D', a: 'B', b: 'C' };
    expect(prepareAffineCoordinates({ ...data, scene: changed }, data.slots.s1)).toBeNull();
  });
  it('does not compute a length ratio from nonparallel affine vectors', () => {
    expect(solveAffineVectorDemand('segment-ratio', input(tetrahedron(), { s1: ['A', 'B'], s2: ['A', 'C'] }))).toBeNull();
  });
});
