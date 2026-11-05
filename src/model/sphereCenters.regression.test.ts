import { describe, expect, it } from 'vitest';
import { convexHullFaces, type HullInput } from '../geometry/hull';
import { radDiv, radEq, radFromInt, radMul, radSign, radSqrtRat, type Rad } from '../math/rad';
import { parseExact } from '../math/parse';
import { rat } from '../math/rational';
import { v3, v3int, vAdd, vCross, vDot, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import { faceIncircle } from './faceCircles';
import { resolveScene } from './resolveScene';
import { coneSphere, polyhedronSphere, type SphereOutcome } from './sphereCenters';
import { templateScene } from '../test/scenes';

/**
 * The spheres of a polyhedron and of a cone, checked on grids rather than on lucky examples.
 *
 * Every property is computed a second way than the code under test: the distance to a face
 * plane as (n·X − n·P)² / |n|² without a square root, the distance to a generatrix through the
 * foot of the perpendicular, the existence of an insphere of a prism from the inradius of its
 * base. A defect in the elimination, in the orientation of a normal or in the verification
 * step would show on some cell of these grids and on no single example.
 */

function figure(templateId: string, params: Record<string, string>): HullInput[] {
  const scene = templateScene(templateId, params);
  const resolved = resolveScene(scene);
  return scene.points.flatMap((point) => {
    const position = resolved.byId.get(point.id)?.position;
    return position ? [{ id: point.id, position }] : [];
  });
}

const pointsOf = (hull: readonly HullInput[]): Map<string, V3> => new Map(hull.map((point) => [point.id, point.position]));

function sphereOf(outcome: SphereOutcome): { center: V3; radiusSq: Rad } {
  if (!outcome.ok) throw new Error(`${outcome.cause}: ${outcome.reason}`);
  return outcome;
}

/** The squared distance from `at` to the plane through three points: (n·X − n·P)² / |n|², no square root. */
function planeDistanceSq(at: V3, a: V3, b: V3, c: V3): Rad {
  const normal = vCross(vSub(b, a), vSub(c, a));
  const offset = vDot(normal, vSub(at, a));
  const squared = radDiv(radMul(offset, offset), vLenSq(normal));
  if (squared === null) throw new Error('the plane distance left the field');
  return squared;
}

/** Every face plane at the squared distance r² from the centre, and the centre on its inner side. */
function checkInsphere(hull: readonly HullInput[], sphere: { center: V3; radiusSq: Rad }): void {
  const position = pointsOf(hull);
  for (const ids of convexHullFaces(hull).faces) {
    const [a, b, c] = ids.slice(0, 3).map((id) => position.get(id) as V3);
    expect(radEq(planeDistanceSq(sphere.center, a, b, c), sphere.radiusSq)).toBe(true);
    // The hull faces are oriented outwards: the centre is strictly on the inner side of each.
    expect(radSign(vDot(vCross(vSub(b, a), vSub(c, a)), vSub(sphere.center, a)))).toBeLessThan(0);
  }
}

function checkCircumsphere(hull: readonly HullInput[], sphere: { center: V3; radiusSq: Rad }): void {
  const used = new Set(convexHullFaces(hull).faces.flat());
  for (const point of hull) {
    if (used.has(point.id)) expect(radEq(vLenSq(vSub(point.position, sphere.center)), sphere.radiusSq)).toBe(true);
  }
}

const halves = Array.from({ length: 12 }, (_, index) => `${index + 1}/2`);

describe('the spheres of regular pyramids', () => {
  for (const n of [3, 4, 6]) {
    for (const a of [2, 3, 6]) {
      it(`inscribes and circumscribes the pyramid n=${n}, a=${a} for every height of the grid`, () => {
        for (const h of halves) {
          const hull = figure('pyramid', { n: String(n), a: String(a), h });
          checkInsphere(hull, sphereOf(polyhedronSphere(hull, 'inscribed')));
          checkCircumsphere(hull, sphereOf(polyhedronSphere(hull, 'circumscribed')));
        }
      });
    }
  }
});

describe('the spheres of regular prisms', () => {
  for (const n of [3, 4, 6]) {
    for (const a of [2, 3]) {
      it(`inscribes in the prism n=${n}, a=${a} exactly when its height is twice the inradius of the base`, () => {
        // The grid of half-integer heights plus the height that does equal the diameter of the incircle.
        const diameter = n === 4 ? `${a}` : n === 6 ? `${a}*√3` : `${a}*√3/3`;
        for (const h of [...halves, diameter]) {
          const hull = figure('prism', { n: String(n), a: String(a), h });
          const base = hull.slice(0, n).map((point) => point.position);
          const incircle = faceIncircle(base);
          if (!incircle.ok) throw new Error(incircle.reason);
          const height = parseExact(h);
          const fits = radEq(radMul(radFromInt(4), incircle.circle.radiusSq), radMul(height, height));
          const outcome = polyhedronSphere(hull, 'inscribed');
          expect(outcome.ok, `n=${n} a=${a} h=${h}`).toBe(fits);
          if (outcome.ok) checkInsphere(hull, outcome);
          else expect(outcome.cause).toBe('absent');
          checkCircumsphere(hull, sphereOf(polyhedronSphere(hull, 'circumscribed')));
        }
      });
    }
  }
});

describe('the spheres of boxes', () => {
  it('inscribes exactly in a cube and circumscribes with R² = (a²+b²+c²)/4', () => {
    for (const a of [1, 2, 3]) {
      for (const b of [1, 2, 3]) {
        for (const c of [1, 2, 3]) {
          const hull = figure('box', { a: String(a), b: String(b), c: String(c) });
          const inscribed = polyhedronSphere(hull, 'inscribed');
          expect(inscribed.ok, `${a}×${b}×${c}`).toBe(a === b && b === c);
          if (inscribed.ok) checkInsphere(hull, inscribed);
          const circumscribed = sphereOf(polyhedronSphere(hull, 'circumscribed'));
          expect(radEq(circumscribed.radiusSq, parseExact(`(${a * a + b * b + c * c})/4`))).toBe(true);
          checkCircumsphere(hull, circumscribed);
        }
      }
    }
  });
});

describe('the spheres of cones', () => {
  const heights: [string, Rad][] = [
    ...[1, 2, 3, 4, 5, 6].map((h): [string, Rad] => [String(h), radFromInt(h)]),
    ['√2', radSqrtRat(rat(2n))],
    ['√3', radSqrtRat(rat(3n))],
  ];
  const foot = (point: V3, origin: V3, direction: V3): V3 => {
    const t = radDiv(vDot(vSub(point, origin), direction), vDot(direction, direction));
    if (t === null) throw new Error('the foot left the field');
    return vAdd(origin, vScale(direction, t));
  };

  it('touches the base and every generatrix of an inscribed sphere, and passes through the apex and the rim of the other', () => {
    for (const radius of [1, 2, 3, 4, 5, 6]) {
      for (const [label, height] of heights) {
        const cone: Extract<BodyGeometry, { kind: 'cone' }> = {
          kind: 'cone',
          base: v3int(0, 0, 0),
          apex: v3(radFromInt(0), radFromInt(0), height),
          radiusSq: radFromInt(radius * radius),
        };
        const rim = v3int(radius, 0, 0);
        const inscribed = sphereOf(coneSphere(cone, 'inscribed'));
        const where = `R=${radius} h=${label}`;
        // The base is the plane z = 0: its distance from the centre is the centre's z.
        expect(radEq(radMul(inscribed.center.z, inscribed.center.z), inscribed.radiusSq), where).toBe(true);
        const generatrix = vSub(cone.apex, rim);
        const nearest = foot(inscribed.center, rim, generatrix);
        expect(radEq(vLenSq(vSub(inscribed.center, nearest)), inscribed.radiusSq), where).toBe(true);
        expect(radSign(inscribed.center.z)).toBeGreaterThan(0);

        const circumscribed = sphereOf(coneSphere(cone, 'circumscribed'));
        expect(radEq(vLenSq(vSub(circumscribed.center, cone.apex)), circumscribed.radiusSq)).toBe(true);
        expect(radEq(vLenSq(vSub(circumscribed.center, rim)), circumscribed.radiusSq), where).toBe(true);
      }
    }
  });
});

describe('the spheres of tetrahedra', () => {
  it('circumscribes every small tetrahedron and never calls an insphere absent', () => {
    const coordinates = [-1, 0, 2];
    const vertices: [number, number, number][] = [];
    for (const x of coordinates) for (const y of coordinates) for (const z of coordinates) vertices.push([x, y, z]);
    let checked = 0;
    for (let i = 0; i < vertices.length; i += 1) {
      for (let j = i + 1; j < vertices.length; j += 1) {
        for (let k = j + 1; k < vertices.length; k += 4) {
          for (let m = k + 1; m < vertices.length; m += 5) {
            const hull: HullInput[] = [vertices[i], vertices[j], vertices[k], vertices[m]].map(([x, y, z], index) => ({
              id: `P${index}`,
              position: v3int(x, y, z),
            }));
            const solid = convexHullFaces(hull);
            if (solid.warning !== null) continue;
            checked += 1;
            checkCircumsphere(hull, sphereOf(polyhedronSphere(hull, 'circumscribed')));
            const inscribed = polyhedronSphere(hull, 'inscribed');
            if (inscribed.ok) checkInsphere(hull, inscribed);
            else expect(inscribed.cause).toBe('inexact');
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
