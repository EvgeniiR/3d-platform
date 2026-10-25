import { describe, expect, it } from 'vitest';
import { convexHullFaces } from '../geometry/hull';
import { radToNumber } from '../math/rad';
import type { V3 } from '../math/vec3';
import { computeFigure, faceBoundaryEdges } from './figure';
import {
  polyhedronEdgeId,
  polyhedronEdges,
  polyhedronId,
  polyhedronOfEdgeId,
  polyhedronOnPoints,
  resolvedPolyhedraOf,
  resolvePolyhedra,
  updatePolyhedron,
  withoutPolyhedron,
  withPolyhedron,
} from './polyhedra';
import { resolveScene } from './resolveScene';
import { canonicalEdgeKey, withoutPoint } from './sceneObjects';
import { describePolyhedron, describeRemoval, polyhedronKindGender } from './sceneWording';
import { templateScene } from '../test/scenes';
import { aux, cubeWithCentres, MID_NAMES, subsetsOf, tetrahedronWithMidpoints } from './polyhedra.testSupport';
import type { Scene } from './types';

const numeric = (scene: Scene, id: string): [number, number, number] => {
  const at = resolveScene(scene).byId.get(id)?.position as V3;
  return [radToNumber(at.x), radToNumber(at.y), radToNumber(at.z)];
};

type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const EPS = 1e-7;

/** Solves the small system by Gauss with partial pivoting; null when it is singular. */
function solve(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const m = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    if (Math.abs(m[pivot][col]) < 1e-9) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = m[row][col] / m[col][col];
      for (let k = col; k <= n; k += 1) m[row][k] -= factor * m[col][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Whether p is a convex combination of at most four of the others (Carathéodory, in 3-space). */
function inHullOf(p: Vec, others: Vec[]): boolean {
  const n = others.length;
  const subsets: number[][] = [];
  const walk = (start: number, chosen: number[]) => {
    if (chosen.length > 0) subsets.push([...chosen]);
    if (chosen.length === 4) return;
    for (let i = start; i < n; i += 1) walk(i + 1, [...chosen, i]);
  };
  walk(0, []);
  for (const subset of subsets) {
    const origin = others[subset[0]];
    const legs = subset.slice(1).map((i) => sub(others[i], origin));
    const target = sub(p, origin);
    if (legs.length === 0) {
      if (dot(target, target) < EPS * EPS) return true;
      continue;
    }
    const gram = legs.map((a) => legs.map((b) => dot(a, b)));
    const weights = solve(
      gram,
      legs.map((a) => dot(a, target)),
    );
    if (!weights) continue;
    const back = legs.reduce<Vec>(
      (sum, leg, i) => [sum[0] + weights[i] * leg[0], sum[1] + weights[i] * leg[1], sum[2] + weights[i] * leg[2]],
      [0, 0, 0],
    );
    const miss = sub(target, back);
    if (dot(miss, miss) > EPS * EPS) continue;
    if (weights.every((w) => w >= -EPS) && weights.reduce((a, b) => a + b, 0) <= 1 + EPS) return true;
  }
  return false;
}

function coplanar(points: Vec[]): boolean {
  const [a, ...rest] = points;
  const legs = rest.map((point) => sub(point, a)).filter((leg) => dot(leg, leg) > EPS);
  if (legs.length < 2) return true;
  const first = legs[0];
  const second = legs.find((leg) => dot(cross(first, leg), cross(first, leg)) > EPS);
  if (!second) return true;
  const normal = cross(first, second);
  return legs.every((leg) => Math.abs(dot(normal, leg)) < EPS);
}

/** What the answer must be, decided in floating point and by another route than the hull. */
function truth(points: Vec[]): 'coincident' | 'flat' | 'inner' | 'ok' {
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const d = sub(points[i], points[j]);
      if (dot(d, d) < EPS) return 'coincident';
    }
  }
  if (coplanar(points)) return 'flat';
  for (let i = 0; i < points.length; i += 1) {
    if (
      inHullOf(
        points[i],
        points.filter((_, j) => j !== i),
      )
    )
      return 'inner';
  }
  return 'ok';
}

function sweep(scene: Scene, pool: string[], seed: number) {
  const subsets = subsetsOf(pool, [4, 5, 6, 7, 8], 400, seed);
  const seenKinds = new Set<string>();
  for (const refs of subsets) {
    const built = withPolyhedron(scene, refs);
    const resolved = resolveScene(built);
    const [result] = resolvePolyhedra(built, resolved);
    const expected = truth(refs.map((id) => numeric(scene, id)));
    seenKinds.add(expected);
    const where = `${refs.join(',')}: ${result.error}`;
    expect(result.error === null, where).toBe(expected === 'ok');
    if (result.error === null) {
      const hull = convexHullFaces(refs.map((id) => ({ id, position: resolved.byId.get(id)!.position as V3 })));
      expect(
        result.faces.map((face) => face.ids),
        where,
      ).toEqual(hull.faces);
      expect(new Set(result.faces.flatMap((face) => face.ids)).size, where).toBe(refs.length);
    } else {
      expect(result.faces).toEqual([]);
    }
    expect(built.polyhedra[0].id).toBe(polyhedronId([...refs].reverse()));
  }
  return seenKinds;
}

describe('polyhedron on chosen points', () => {
  it('on vertices, face centers and the cube center an error occurs exactly when the points are coplanar, coincide or lie inside', () => {
    const scene = cubeWithCentres();
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const kinds = sweep(scene, [...vertices, 'K', 'L', 'M', 'N', 'P', 'Q', 'T'], 7);
    // The sweep is worth something only if it meets every outcome.
    expect([...kinds].sort()).toEqual(['flat', 'inner', 'ok']);
  });

  it('on tetrahedron vertices and edge midpoints: midpoints on edges, inside, and coplanar', () => {
    const scene = tetrahedronWithMidpoints();
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const kinds = sweep(scene, [...vertices, ...MID_NAMES], 11);
    expect(kinds.has('ok')).toBe(true);
    expect(kinds.has('inner')).toBe(true);
    expect(kinds.has('flat')).toBe(true);
  });

  it('names the reason in words and the point in question', () => {
    const scene = cubeWithCentres();
    const messageOf = (refs: string[]) => resolvePolyhedra(withPolyhedron(scene, refs), resolveScene(withPolyhedron(scene, refs)))[0].error;
    expect(messageOf(['K', 'L', 'M', 'N', 'P', 'Q'])).toBeNull();
    // The base of the cube and the centre of the body: four vertices of one face are flat.
    const base = computeFigure(scene, resolveScene(scene)).faces[0].ids;
    expect(messageOf(base)).toBe('Точки лежат в одной плоскости: многогранника нет');
    expect(messageOf(['K', 'L', 'M', 'N', 'P', 'T'])).toContain('Точка T лежит внутри многогранника');
  });

  it('is not built without coordinates, without four points, or with coinciding points', () => {
    let scene = cubeWithCentres();
    scene = aux(scene, 'twin', { kind: 'midpoint', a: 'K', b: 'K' });
    const messageOf = (s: Scene, refs: string[]) => {
      const built = withPolyhedron(s, refs);
      return resolvePolyhedra(built, resolveScene(built))[0].error;
    };
    expect(messageOf(scene, ['K', 'L', 'M'])).toBe('Для многогранника нужно не меньше четырёх точек');
    expect(messageOf(scene, ['K', 'twin', 'M', 'N', 'P'])).toBe('Точки K и twin совпадают');
    const broken = aux(scene, 'bad', { kind: 'midpoint', a: 'K', b: 'nowhere' });
    expect(messageOf(broken, ['K', 'L', 'M', 'bad'])).toContain('У точки bad нет координат');
  });

  it('the id does not depend on the order, the order is stored and gives the name', () => {
    const scene = cubeWithCentres();
    const refs = ['N', 'K', 'Q', 'L', 'P', 'M'];
    const built = withPolyhedron(scene, refs);
    expect(built.polyhedra[0]).toEqual({ id: 'polyhedron-K+L+M+N+P+Q', refs });
    expect(withPolyhedron(built, [...refs].reverse())).toBe(built);
    expect(polyhedronOnPoints(built, [...refs].sort())).toBe(built.polyhedra[0]);
    expect(describePolyhedron(built, built.polyhedra[0])).toBe('многогранник NKQLPM');
    expect(withoutPolyhedron(built, built.polyhedra[0].id).polyhedra).toEqual([]);
    expect(updatePolyhedron(built, built.polyhedra[0].id, { hidden: true }).polyhedra[0].hidden).toBe(true);
  });

  it('removing a point takes the polyhedron with it and names it among the losses', () => {
    const scene = withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q']);
    const after = withoutPoint(scene, 'M');
    expect(after.polyhedra).toEqual([]);
    expect(describeRemoval(scene, after, 'M')).toContain('многогранник KLMNPQ');
    expect(withoutPoint(scene, 'T').polyhedra).toHaveLength(1);
  });

  it('gives the drawing its sides, named by the object, and none when it is hidden or broken', () => {
    const scene = withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q']);
    const resolved = resolvePolyhedra(scene, resolveScene(scene));
    const edges = polyhedronEdges(scene, resolved, new Set(), []);
    // The octahedron on the centres of a cube's faces has twelve sides.
    expect(edges).toHaveLength(12);
    for (const side of edges) {
      expect(polyhedronOfEdgeId(side.id)).toBe('polyhedron-K+L+M+N+P+Q');
      expect(side.id).toBe(polyhedronEdgeId(side.polyhedron.id, canonicalEdgeKey(side.a, side.b)));
    }
    expect(polyhedronOfEdgeId('s:A|B')).toBeNull();
    expect(polyhedronOfEdgeId('topology-A|B')).toBeNull();
    expect(polyhedronEdges(scene, resolved, new Set([scene.polyhedra[0].id]), [])).toEqual([]);
    const broken = withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'T']);
    expect(polyhedronEdges(broken, resolvePolyhedra(broken, resolveScene(broken)), new Set(), [])).toEqual([]);
  });

  it('leaves a side to the line that already covers it, and to the first of two polyhedra sharing it', () => {
    const scene = withPolyhedron(withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q']), ['K', 'L', 'M', 'N', 'P', 'T']);
    const resolved = resolvePolyhedra(scene, resolveScene(scene));
    const all = polyhedronEdges(scene, resolved, new Set(), []);
    expect(new Set(all.map((side) => canonicalEdgeKey(side.a, side.b))).size).toBe(all.length);
    const [first] = all;
    const covered = polyhedronEdges(scene, resolved, new Set(), [canonicalEdgeKey(first.a, first.b)]);
    expect(covered).toHaveLength(all.length - 1);
    // The figure's own sides are never redrawn: the cube's vertices span the cube itself.
    const figure = computeFigure(cubeWithCentres(), resolveScene(cubeWithCentres()));
    const vertices = figure.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const own = withPolyhedron(cubeWithCentres(), vertices);
    const topology = faceBoundaryEdges(figure.faces).map(([a, b]) => canonicalEdgeKey(a, b));
    expect(polyhedronEdges(own, resolvePolyhedra(own, resolveScene(own)), new Set(), topology)).toEqual([]);
  });
});

describe('the kind of a polyhedron on points', () => {
  const kindOf = (scene: Scene, refs: string[]) => {
    const built = withPolyhedron(scene, refs);
    return resolvedPolyhedraOf(built).find((found) => found.id === polyhedronId(refs))?.kind ?? null;
  };

  it('is what the exact classifier says of the hull, never of the request', () => {
    expect(kindOf(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q'])?.code).toBe('regular-octahedron');
    const cube = templateScene('cube', { a: '6' });
    expect(kindOf(cube, ['A', 'C', 'B1', 'D1'])?.code).toBe('regular-tetrahedron');
    const box = templateScene('box', { a: '2', b: '3', c: '5' });
    expect(kindOf(box, ['A', 'B', 'D', 'A1', 'B1', 'D1'])?.code).toBe('right-prism');
    expect(kindOf(box, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'])?.code).toBe('rectangular-parallelepiped');
    expect(kindOf(cube, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'])?.code).toBe('cube');
  });

  it('is null where there is no polyhedron, and the cache returns one resolve per scene', () => {
    const flat = withPolyhedron(cubeWithCentres(), ['A', 'B', 'C', 'D']);
    const found = resolvedPolyhedraOf(flat)[0];
    expect(found.error).not.toBeNull();
    expect(found.kind).toBeNull();
    expect(resolvedPolyhedraOf(flat)).toBe(resolvedPolyhedraOf(flat));
  });

  it('names the body by its kind, the plain polyhedron by its points, and agrees on the gender', () => {
    const scene = withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q']);
    const [found] = resolvedPolyhedraOf(scene);
    expect(describePolyhedron(scene, scene.polyhedra[0], found.kind)).toBe('правильный октаэдр KLMNPQ');
    expect(describePolyhedron(scene, scene.polyhedra[0])).toBe('многогранник KLMNPQ');
    expect(polyhedronKindGender(null)).toBe('masculine');
    expect(polyhedronKindGender(found.kind)).toBe('masculine');
    const pyramid = kindOf(templateScene('cube', { a: '6' }), ['A', 'B', 'C', 'D', 'A1']);
    expect(pyramid?.code).toBe('pyramid');
    expect(polyhedronKindGender(pyramid)).toBe('feminine');
  });
});
