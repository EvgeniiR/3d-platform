import { describe, expect, it } from 'vitest';
import { radEq, radMulRat, radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { rat } from '../math/rational';
import { vCentroid, vSub, type V3 } from '../math/vec3';
import { computeFigure } from './figure';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import { resolveScene } from './resolveScene';
import { sectionOutcome, type SectionTarget } from './sections';
import { sceneFromTemplate } from './sceneTemplate';
import { SUPPORTED_NGONS } from './templates';
import type { PointDef, Scene } from './types';
import { templateScene } from '../test/scenes';

const figureOf = (scene: Scene) => {
  const resolved = resolveScene(scene);
  return { resolved, geometry: computeFigure(scene, resolved) };
};

/** A base: all its corners at one height. */
const isBase = (face: { positions: readonly V3[] }): boolean => face.positions.every((p) => radEq(p.z, face.positions[0].z));

/** Whole-number sizes: the lower edge, the upper one and the height, each of a few kinds. */
const SIZES: [string, string, string][] = [
  ['6', '2', '4'],
  ['5', '4', '1'],
  ['10', '1', '7'],
  ['3', '2', '9'],
];

describe('the regular frustum of a pyramid', () => {
  it('is an ordinary convex polyhedron on the base ring and the upper ring, whatever the base and the sizes', () => {
    for (const n of SUPPORTED_NGONS)
      for (const [a, b, h] of SIZES)
        for (const origin of ['vertex', 'center']) {
          const scene = templateScene('frustum-pyramid', { n: String(n), a, b, h, origin });
          const { resolved, geometry } = figureOf(scene);
          const label = `n=${n} a=${a} b=${b} h=${h} ${origin}`;
          expect(geometry.analysis.status, label).toBe('valid');
          expect(resolved.valid.map((point) => point.name).slice(0, 2), label).toEqual(['A', 'B']);
          expect(resolved.valid[n].name, label).toBe('A1');
          // Two bases and n lateral trapezoids; every vertex is a corner of the hull.
          expect(geometry.faces, label).toHaveLength(n + 2);
          expect(geometry.faces.filter(isBase)).toHaveLength(2);
          expect(geometry.faces.filter((face) => !isBase(face) && face.positions.length === 4)).toHaveLength(n);
          const positions = resolved.valid.map((point) => point.position);
          expect(positions).toHaveLength(2 * n);
          // The upper ring is parallel to the lower one at the height h, and centred over it.
          const lower = positions.slice(0, n),
            upper = positions.slice(n);
          const rise = vSub(vCentroid(upper), vCentroid(lower));
          expect(radEq(rise.z, parseExact(h)), label).toBe(true);
          expect(radEq(rise.x, parseExact('0')) && radEq(rise.y, parseExact('0')), label).toBe(true);
          for (const p of upper) expect(radEq(vSub(p, upper[0]).z, parseExact('0')), label).toBe(true);
        }
  });

  it('measures V = h/3 (S₁ + S₂ + √(S₁S₂)) exactly, for every base', () => {
    for (const n of SUPPORTED_NGONS)
      for (const [a, b, h] of SIZES) {
        const scene = templateScene('frustum-pyramid', { n: String(n), a, b, h });
        const { geometry } = figureOf(scene);
        const measures = measuresOfPolyhedron(geometry.faces.map((face) => face.positions));
        expect(measures, `n=${n}`).not.toBeNull();
        // The areas of the two bases come out of the same hull as the volume does.
        const bases = measures!.faces.filter((face) => isBase({ positions: face.polygon })).map((face) => face.area);
        expect(bases).toHaveLength(2);
        const areas = bases.map((area) => area.approx).sort((x, y) => x - y);
        const [small, large] = areas;
        const expected = (Number(h) / 3) * (small + large + Math.sqrt(small * large));
        expect(radToNumber(measures!.volume), `n=${n} ${a} ${b} ${h}`).toBeCloseTo(expected, 8);
        // The area of a base scales with the square of its edge.
        expect(small / large).toBeCloseTo((Number(b) / Number(a)) ** 2, 10);
      }
  });

  it('measures a square frustum to the textbook value', () => {
    // a = 6, b = 2, h = 4: V = 4/3 (36 + 4 + 12) = 208/3.
    const { geometry } = figureOf(templateScene('frustum-pyramid', { n: '4', a: '6', b: '2', h: '4' }));
    const measures = measuresOfPolyhedron(geometry.faces.map((face) => face.positions))!;
    expect(radEq(measures.volume, radMulRat(parseExact('208'), rat(1n, 3n)))).toBe(true);
  });

  it('is cut through the middle by a square of half the sum of the edges', () => {
    const scene: Scene = templateScene('frustum-pyramid', { n: '4', a: '6', b: '2', h: '4' });
    const middle = (id: string, a: string, b: string): [string, PointDef] => [id, { kind: 'midpoint', a, b }];
    const extra = [middle('M', 'A', 'A1'), middle('N', 'B', 'B1'), middle('P', 'C', 'C1')];
    const withMiddles: Scene = {
      ...scene,
      points: [...scene.points, ...extra.map(([id, def]) => ({ id, name: id, role: 'aux' as const, def }))],
    };
    const { resolved, geometry } = figureOf(withMiddles);
    const corners = ['M', 'N', 'P'].map((id) => resolved.byId.get(id)!.position) as [V3, V3, V3];
    const target: SectionTarget = { kind: 'polyhedron', faces: geometry.faces };
    const outcome = sectionOutcome(withMiddles, corners, target);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok || outcome.geometry.kind !== 'polygon') throw new Error('a polygon section was expected');
    expect(outcome.geometry.polygon).toHaveLength(4);
    // The midsection: a square with the edge (6 + 2) / 2 = 4, area 16.
    expect(outcome.geometry.area.exact && radEq(outcome.geometry.area.exact, parseExact('16'))).toBe(true);
    for (const corner of outcome.geometry.polygon) expect(radEq(corner.z, parseExact('2'))).toBe(true);
  });

  it('refuses in words a top edge that is not smaller than the base edge', () => {
    for (const [a, b] of [
      ['4', '4'],
      ['4', '5'],
      ['2', '100'],
    ]) {
      const built = sceneFromTemplate('frustum-pyramid', { n: '6', a, b, h: '3' });
      expect(built.ok, `${a} ${b}`).toBe(false);
      if (!built.ok) expect(built.error).toContain('меньше');
    }
    for (const bad of ['0', '-1'])
      for (const key of ['a', 'b', 'h'])
        expect(sceneFromTemplate('frustum-pyramid', { n: '4', a: '6', b: '2', h: '4', [key]: bad }).ok, `${key}=${bad}`).toBe(false);
  });
});
