/**
 * The parallels the general bodies state by definition, swept over every angle and every
 * foot of the projection, not over one lucky figure.
 *
 * The oracle is exact geometry: for these bodies the edges that are parallel in space are
 * exactly the edges their definitions make parallel (a parallelepiped's classes of four,
 * a prism's lateral edges and corresponding base sides, a parallelogram's opposite sides;
 * a triangular pyramid has none), so the reasons must be given for a pair of edges if and
 * only if the two are parallel.
 */
import { describe, expect, it } from 'vitest';
import { vCross, vDot, vEq, vIsZero, vParallel, vSub, type V3 } from '../math/vec3';
import { radIsZero, radSqrt } from '../math/rad';
import { parseExact } from '../math/parse';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { getTemplate } from '../model/templates';
import type { Scene } from '../model/types';
import {
  edgesOf,
  parallelFaceIndices,
  parallelFacesReason,
  parallelSegmentsReason,
  readFigure,
  translatedFaceIndices,
} from './figureParallels';
import { templateScene } from '../test/scenes';

const IDS = ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'] as const;
const SIDES = { a: '4', b: '3', h: '5' };

function choices(id: string, key: string): string[] {
  const param = getTemplate(id)!.params.find((p) => p.key === key);
  if (!param || param.kind !== 'choice') throw new Error(`${id}.${key} is not a choice`);
  return param.options.map((o) => o.value);
}

const hullFaces = (scene: Scene): V3[][] => computeFigure(scene, resolveScene(scene)).faces.map((face) => face.positions);

describe('the definitional parallels of the general bodies', () => {
  it('uses the trapezoid and prism premises without calling the base a square', () => {
    for (const a of ['3', '6', '1+sqrt(2)'])
      for (const k of ['1/3', '2', 'sqrt(3)']) {
        const scene = templateScene('trapezoid-prism', { a, b: '1', k, h: '5' });
        const reading = readFigure(scene, hullFaces(scene))!;
        expect(reading.n).toBe(4);
        const at = reading.vertices;
        const edges = edgesOf(reading);
        for (let i = 0; i < edges.length; i++)
          for (let j = i + 1; j < edges.length; j++) {
            const first = edges[i],
              second = edges[j];
            const parallel = vParallel(vSub(at[first[1]], at[first[0]]), vSub(at[second[1]], at[second[0]]));
            const reason = parallelSegmentsReason(reading, first, second, (index) => scene.points[index].name);
            expect(reason !== null, `${a}, ${k}: ${first}, ${second}`).toBe(parallel);
            expect(reason ?? '').not.toMatch(/квадрат|правильн/);
          }
        expect(parallelFaceIndices('trapezoid-prism', 8, false)).toHaveLength(1);
        expect(translatedFaceIndices(reading)).toEqual(parallelFaceIndices('trapezoid-prism', 8, false));
        for (const [first, second] of parallelFaceIndices('trapezoid-prism', 8, true)) {
          const normal = (indices: number[]) => vCross(vSub(at[indices[1]], at[indices[0]]), vSub(at[indices[2]], at[indices[0]]));
          expect(vParallel(normal(first), normal(second))).toBe(true);
          expect(parallelFacesReason(reading, first)).not.toContain('правильной');
        }
      }
  });

  it.each([4, 6, 8, 12])('aligns the vertices of the translated faces of a regular %i-gonal prism', (n) => {
    const scene = templateScene('prism', { n: String(n), a: '3', h: '5' });
    const figure = readFigure(scene, hullFaces(scene))!;
    const pairs = translatedFaceIndices(figure);
    expect(pairs).toHaveLength(1 + n / 2);
    for (const [first, second] of pairs) {
      const shift = vSub(figure.vertices[second[0]], figure.vertices[first[0]]);
      expect(first.every((index, i) => vEq(vSub(figure.vertices[second[i]], figure.vertices[index]), shift))).toBe(true);
    }
  });

  for (const id of IDS) {
    it(`gives a reason for two edges of ${id} exactly when they are parallel, and for parallel faces only when they are`, () => {
      const cells: string[] = [];
      for (const angle of choices(id, 'angle')) {
        for (const foot of choices(id, 'foot')) {
          const cell = `${id} ∠${angle} ${foot}`;
          cells.push(cell);
          if (foot === 'incenter' && radSqrt(parseExact(`25-24*cos(${angle})`)) === null) {
            // An incentre needs BC; SAS sides 4 and 3 give BC²=25−24 cos(angle).
            const refused = sceneFromTemplate(id, { ...SIDES, angle, foot });
            expect(refused.ok, cell).toBe(false);
            if (!refused.ok) expect(refused.error, cell).toContain('этот корень не выражается');
            continue;
          }
          const scene = templateScene(id, { ...SIDES, angle, foot });
          const faces = hullFaces(scene);
          const figure = readFigure(scene, faces);
          expect(figure, cell).not.toBeNull();
          if (!figure) continue;
          const count = scene.points.filter((p) => p.role === 'vertex').length;
          expect(figure.vertices.length, cell).toBe(count);
          expect(figure.n, cell).toBe(id.includes('prism') || id === 'parallelepiped' ? count / 2 : count - 1);
          const index = (at: V3) => figure.vertices.findIndex((v) => vEq(v, at));
          // The edges independently of the module: consecutive corners of the hull faces.
          const edges: [number, number][] = [];
          for (const face of faces) {
            for (let i = 0; i < face.length; i += 1) {
              const edge: [number, number] = [index(face[i]), index(face[(i + 1) % face.length])];
              if (!edges.some(([p, q]) => (p === edge[0] && q === edge[1]) || (p === edge[1] && q === edge[0]))) edges.push(edge);
            }
          }
          const name = (i: number) => String.fromCharCode(65 + i);
          for (const first of edges) {
            for (const second of edges) {
              if (first === second) continue;
              const parallel = vParallel(
                vSub(figure.vertices[first[1]], figure.vertices[first[0]]),
                vSub(figure.vertices[second[1]], figure.vertices[second[0]]),
              );
              const reason = parallelSegmentsReason(figure, first, second, name);
              expect(reason !== null, `${cell}: ${first} ${second} reason ${reason}`).toBe(parallel);
            }
          }
          for (const [one, other] of parallelFaceIndices(id, count, false)) {
            const plane = (face: number[]) =>
              vCross(vSub(figure.vertices[face[1]], figure.vertices[face[0]]), vSub(figure.vertices[face[2]], figure.vertices[face[0]]));
            expect(vIsZero(vCross(plane(one), plane(other))), `${cell}: faces ${one} ${other}`).toBe(true);
            // Parallel and distinct: a point of one face is off the other's plane.
            expect(radIsZero(vDot(plane(other), vSub(figure.vertices[one[0]], figure.vertices[other[0]]))), `${cell}: same plane`).toBe(
              false,
            );
            expect(parallelFacesReason(figure, one), cell).toMatch(/параллелепипеда|основания призмы/);
          }
          // A moved vertex ends the reading: the figure is no longer its template.
          const moved: Scene = {
            ...scene,
            points: scene.points.map((p, i) =>
              i === 0 && p.role === 'vertex' ? { ...p, def: { kind: 'coords' as const, x: '-1', y: '-1', z: '0' } } : p,
            ),
          };
          expect(readFigure(moved, hullFaces(moved)), cell).toBeNull();
        }
      }
      expect(cells.length).toBeGreaterThan(20);
    });
  }

  it('words the reasons for a parallelepiped and a pyramid over a parallelogram', () => {
    const scene = templateScene('parallelepiped', { ...SIDES, angle: '60', foot: 'mid-AB' });
    const figure = readFigure(scene, hullFaces(scene))!;
    const name = (i: number) => ['A', 'B', 'C', 'D', 'A₁', 'B₁', 'C₁', 'D₁'][i];
    expect(parallelSegmentsReason(figure, [0, 4], [1, 5], name)).toBe('боковые рёбра параллелепипеда');
    expect(parallelSegmentsReason(figure, [0, 1], [4, 5], name)).toBe('соответственные отрезки оснований параллелепипеда');
    expect(parallelSegmentsReason(figure, [0, 1], [3, 2], name)).toBe('ABCD — параллелограмм');
    expect(parallelSegmentsReason(figure, [0, 1], [7, 6], name)).toBe(
      'A₁B₁C₁D₁ — параллелограмм, а соответственные отрезки оснований параллелепипеда параллельны',
    );
    expect(parallelFacesReason(figure, [0, 1, 2, 3])).toBe('противоположные грани параллелепипеда');
    const pyramid = templateScene('parallelogram-pyramid', { ...SIDES, angle: '60', foot: 'center' });
    const reading = readFigure(pyramid, hullFaces(pyramid))!;
    expect(parallelSegmentsReason(reading, [0, 1], [3, 2], (i) => 'ABCDS'[i])).toBe('ABCD — параллелограмм');
    expect(parallelSegmentsReason(reading, [0, 4], [1, 4], (i) => 'ABCDS'[i])).toBeNull();
  });

  it('keeps the reasons of the regular bodies as they were', () => {
    const box = templateScene('box', { a: '3', b: '4', c: '6' });
    const boxFigure = readFigure(box, hullFaces(box))!;
    expect(parallelSegmentsReason(boxFigure, [0, 1], [3, 2], (i) => 'ABCDEFGH'[i])).toBe(
      'параллельные рёбра прямоугольного параллелепипеда',
    );
    const prism = templateScene('prism', { n: '6', a: '2', h: '5' });
    const prismFigure = readFigure(prism, hullFaces(prism))!;
    expect(parallelSegmentsReason(prismFigure, [0, 1], [3, 4], (i) => 'ABCDEF'[i])).toBe('ABCDEF — правильный шестиугольник');
  });
});
