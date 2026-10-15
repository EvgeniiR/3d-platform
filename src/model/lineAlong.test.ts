import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vIsZero, vSub, vTriple, type V3 } from '../math/vec3';
import { computeFigure, topologyEdgeKeys } from './figure';
import { definitionRefs, mapDefinitionRefs, sameDefinition } from './definitions';
import { resolveScene } from './resolveScene';
import { addPoint } from './sceneObjects';
import { describeDefinition } from './sceneWording';
import type { PointDef, Scene } from './types';
import { boundFor, sampled } from '../test/tier';
import { cubeScene } from '../test/scenes';

/**
 * A line «through a, parallel to the line `along`» in the two definitions that intersect a
 * line with something (`cross-plane`, `cross-lines`). Swept over a cube: every probe point
 * against every direction and every face plane or edge line, the answer checked with exact
 * arithmetic rather than with an example.
 */
const base = cubeScene('4');
const vertices = base.points.filter((point) => point.role === 'vertex').map((point) => point.id);
const edges = [...topologyEdgeKeys(computeFigure(base, resolveScene(base)).faces)].map((key) => key.split('|') as [string, string]);
const faces = computeFigure(base, resolveScene(base)).faces.map((face) => face.ids);

/** The grid of probe points: the vertices, the edge midpoints and a third of each edge. */
function withProbes(): { scene: Scene; probes: string[] } {
  let scene = base;
  const probes = [...vertices];
  for (const [a, b] of edges) {
    const mid = addPoint(scene, { name: `m${a}${b}`, role: 'aux', def: { kind: 'midpoint', a, b } });
    scene = mid.scene;
    probes.push(mid.id);
    const third = addPoint(scene, { name: `t${a}${b}`, role: 'aux', def: { kind: 'on-line', a, b, t: '1/3' } });
    scene = third.scene;
    probes.push(third.id);
  }
  return { scene, probes };
}

const allDirections: [string, string][] = [];
for (let i = 0; i < vertices.length; i += 1) {
  for (let j = i + 1; j < vertices.length; j += 1) allDirections.push([vertices[i], vertices[j]]);
}
/** The fast tier takes every sixth direction. */
const STRIDE = 6;
const directions = sampled(allDirections, STRIDE);

interface Probe {
  def: PointDef;
  k: string;
  along: [string, string];
}

function sweep(build: (k: string, along: [string, string]) => PointDef[]) {
  const { scene: grid, probes } = withProbes();
  const cases: Probe[] = [];
  let scene = grid;
  for (const k of probes) {
    for (const along of directions) {
      for (const def of build(k, along)) {
        scene = addPoint(scene, { name: `#p${cases.length}`, role: 'aux', def }).scene;
        cases.push({ def, k, along });
      }
    }
  }
  const resolved = resolveScene(scene);
  const at = (id: string): V3 => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error(`no position for ${id}`);
    return position;
  };
  const results = cases.map((_, index) => resolved.byId.get(scene.points[grid.points.length + index].id)!);
  return { cases, results, at };
}

describe('cross-plane through a point along a direction', () => {
  const { cases, results, at } = sweep((k, along) => faces.map((refs) => ({ kind: 'cross-plane', a: k, along, refs })));

  it('lies on the plane and on the line through the point, and refuses exactly when the direction is parallel to the plane', () => {
    let resolvedCount = 0;
    let refusedCount = 0;
    cases.forEach((one, index) => {
      const def = one.def as Extract<PointDef, { kind: 'cross-plane' }>;
      const face = def.refs.map(at);
      const plane = planeFromPoints(face[0], face[1], face[2]);
      if (!plane) throw new Error('a cube face has a plane');
      const direction = vSub(at(one.along[1]), at(one.along[0]));
      const parallel = radIsZero(vDot(plane.normal, direction));
      const result = results[index];
      if (parallel) {
        refusedCount += 1;
        expect(result.position, `${one.k} along ${one.along} on ${def.refs}`).toBeNull();
        expect(result.error).toContain('Пересечения нет');
      } else {
        resolvedCount += 1;
        const position = result.position as V3;
        expect(position).toBeTruthy();
        expect(radIsZero(vDot(plane.normal, vSub(position, plane.point)))).toBe(true);
        expect(vIsZero(vCross(vSub(position, at(one.k)), direction))).toBe(true);
      }
    });
    expect(resolvedCount).toBeGreaterThan(boundFor(1000, STRIDE));
    expect(refusedCount).toBeGreaterThan(boundFor(1000, STRIDE));
  });
});

describe('cross-lines through a point along a direction', () => {
  const { cases, results, at } = sweep((k, along) => edges.map(([c, d]) => ({ kind: 'cross-lines', a: k, along, c, d })));

  it('meets the line exactly when the two are coplanar and not parallel, and is then on both', () => {
    let resolvedCount = 0;
    let refusedCount = 0;
    cases.forEach((one, index) => {
      const def = one.def as Extract<PointDef, { kind: 'cross-lines' }>;
      const direction = vSub(at(one.along[1]), at(one.along[0]));
      const c = at(def.c);
      const second = vSub(at(def.d), c);
      const meets = !vIsZero(vCross(direction, second)) && radIsZero(vTriple(direction, second, vSub(c, at(one.k))));
      const result = results[index];
      if (!meets) {
        refusedCount += 1;
        expect(result.position, `${one.k} along ${one.along} × ${def.c}${def.d}`).toBeNull();
        expect(result.error).toContain('Пересечения нет');
      } else {
        resolvedCount += 1;
        const position = result.position as V3;
        expect(position).toBeTruthy();
        expect(vIsZero(vCross(vSub(position, at(one.k)), direction))).toBe(true);
        expect(vIsZero(vCross(vSub(position, c), second))).toBe(true);
      }
    });
    expect(resolvedCount).toBeGreaterThan(boundFor(500, STRIDE));
    expect(refusedCount).toBeGreaterThan(boundFor(500, STRIDE));
  });
});

describe('a direction of two coinciding points', () => {
  it('is refused by name in both definitions', () => {
    const [a, s] = vertices;
    const plane = addPoint(base, { name: '#1', role: 'aux', def: { kind: 'cross-plane', a, along: [s, s], refs: faces[0] } });
    const lines = addPoint(plane.scene, {
      name: '#2',
      role: 'aux',
      def: { kind: 'cross-lines', a, along: [s, s], c: edges[0][0], d: edges[0][1] },
    });
    const resolved = resolveScene(lines.scene);
    const name = base.points.find((point) => point.id === s)!.name;
    for (const id of [plane.id, lines.id]) {
      expect(resolved.byId.get(id)?.error).toBe(`Точки ${name} и ${name} совпадают: направление не задано`);
    }
  });
});

describe('identity, references and names of an along definition', () => {
  const [a, b, c, d] = vertices;
  const projection: PointDef = { kind: 'cross-plane', a, along: [b, c], refs: faces[0] };
  const crossing: PointDef = { kind: 'cross-lines', a, along: [b, c], c: d, d: vertices[4] };

  it('lists the ids the point depends on, the direction included, and maps them all', () => {
    expect(definitionRefs(projection)).toEqual([a, b, c, ...faces[0]]);
    expect(definitionRefs(crossing)).toEqual([a, b, c, d, vertices[4]]);
    const mapped = mapDefinitionRefs(projection, (id) => `x${id}`);
    expect(mapped).toEqual({ kind: 'cross-plane', a: `x${a}`, along: [`x${b}`, `x${c}`], refs: faces[0].map((id) => `x${id}`) });
    expect(mapDefinitionRefs(crossing, (id) => `x${id}`)).toEqual({
      kind: 'cross-lines',
      a: `x${a}`,
      along: [`x${b}`, `x${c}`],
      c: `x${d}`,
      d: `x${vertices[4]}`,
    });
  });

  it('is the same point for the direction spelt either way, and never the point through two ends', () => {
    expect(sameDefinition(projection, { ...projection, along: [c, b] })).toBe(true);
    expect(sameDefinition(projection, { ...projection, along: [b, d] })).toBe(false);
    expect(sameDefinition(projection, { ...projection, a: d })).toBe(false);
    expect(sameDefinition(projection, { kind: 'cross-plane', a, b: c, refs: faces[0] })).toBe(false);
    expect(sameDefinition({ kind: 'cross-plane', a, b: c, refs: faces[0] }, projection)).toBe(false);
    expect(sameDefinition(crossing, { ...crossing, along: [c, b] })).toBe(true);
    expect(sameDefinition(crossing, { ...crossing, c: vertices[4], d })).toBe(true);
    expect(sameDefinition(crossing, { kind: 'cross-lines', a, b, c: d, d: vertices[4] })).toBe(false);
    expect(sameDefinition({ kind: 'cross-lines', a, b, c: d, d: vertices[4] }, crossing)).toBe(false);
  });

  it('is described as a projection along the line and as a crossing of the line through the point', () => {
    const scene = base;
    const edgeSet = topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
    const name = (id: string) => scene.points.find((point) => point.id === id)!.name;
    expect(describeDefinition(scene, edgeSet, projection)).toMatch(
      new RegExp(
        `^проекция ${name(a)} на плоскость .+ вдоль ${name(b)}${name(c)}$|^проекция ${name(a)} на плоскость .+ вдоль ${name(c)}${name(b)}$`,
      ),
    );
    expect(describeDefinition(scene, edgeSet, { ...projection, shift: '1/8' })).toContain('на плоскость, параллельную');
    expect(describeDefinition(scene, edgeSet, crossing)).toContain(`пересечение прямой через ${name(a)} ∥ `);
    expect(describeDefinition(scene, edgeSet, crossing)).toMatch(/ с прямой \S+$/);
  });
});
