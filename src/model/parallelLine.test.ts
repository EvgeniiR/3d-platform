import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { radIsZero, radSign } from '../math/rad';
import { vApprox, vAdd, vCross, vDot, vEq, vIsZero, vScaleRat, vSub, type V3 } from '../math/vec3';
import { rat } from '../math/rational';
import { computeFigure, type FigureFace } from './figure';
import { lineThroughBody, type ChordEnd } from './parallelLine';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';

/**
 * The chord a line cuts from a convex body, swept over the bodies of the course: every probe
 * point (vertices, the midpoints of all vertex pairs — face centres and the body's own centre
 * among them — and points beyond the vertices, outside the body) against every direction
 * through two vertices. The answer is compared with an independent oracle: the line clipped
 * against the half-spaces of the faces in doubles (Cyrus–Beck), and the ends are checked with
 * exact arithmetic.
 */
interface World {
  name: string;
  faces: FigureFace[];
  vertices: { id: string; at: V3 }[];
}

function world(name: string, template: string, params: Record<string, string>): World {
  const built = sceneFromTemplate(template, params);
  if (!built.ok) throw new Error(built.error);
  const resolved = resolveScene(built.scene);
  const faces = computeFigure(built.scene, resolved).faces;
  const vertices = new Map<string, V3>();
  for (const face of faces) face.ids.forEach((id, index) => vertices.set(id, face.positions[index]));
  return { name, faces, vertices: [...vertices].map(([id, at]) => ({ id, at })) };
}

const WORLDS = [
  world('cube', 'cube', { a: '4' }),
  world('regular 4-pyramid', 'pyramid', { n: '4', a: '6', h: '6' }),
  world('regular 3-prism', 'prism', { n: '3', a: '4', h: '5' }),
  world('tetrahedron', 'tetrahedron', { a: '4' }),
];

function probes(w: World): V3[] {
  const points = w.vertices.map((v) => v.at);
  for (let i = 0; i < w.vertices.length; i += 1) {
    for (let j = i + 1; j < w.vertices.length; j += 1) {
      points.push(vScaleRat(vAdd(w.vertices[i].at, w.vertices[j].at), rat(1n, 2n)));
      // Beyond the second vertex, on the line through the pair: outside the body.
      points.push(vAdd(w.vertices[j].at, vScaleRat(vSub(w.vertices[j].at, w.vertices[i].at), rat(1n, 2n))));
    }
  }
  return points;
}

/** The line clipped by every face half-space, in doubles: [t0, t1] or null. */
function clipped(w: World, k: V3, d: V3): [number, number] | null {
  const centre = vApprox(w.vertices.reduce((sum, v) => vAdd(sum, v.at), vScaleRat(w.vertices[0].at, rat(0n, 1n))));
  const count = w.vertices.length;
  const c = centre.map((x) => x / count);
  const kk = vApprox(k);
  const dd = vApprox(d);
  let t0 = -Infinity;
  let t1 = Infinity;
  for (const face of w.faces) {
    const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
    if (!plane) continue;
    let n = vApprox(plane.normal);
    const p = vApprox(plane.point);
    // Outward: the centre is on the inner side.
    if (n[0] * (c[0] - p[0]) + n[1] * (c[1] - p[1]) + n[2] * (c[2] - p[2]) > 0) n = [-n[0], -n[1], -n[2]];
    const slope = n[0] * dd[0] + n[1] * dd[1] + n[2] * dd[2];
    const offset = n[0] * (p[0] - kk[0]) + n[1] * (p[1] - kk[1]) + n[2] * (p[2] - kk[2]);
    // n·(k + t d − p) ≤ 0  ⇔  t·slope ≤ offset
    const scale = Math.hypot(...n);
    if (Math.abs(slope) < 1e-12 * scale) {
      if (offset < -1e-9 * scale) return null;
      continue;
    }
    const t = offset / slope;
    if (slope > 0) t1 = Math.min(t1, t);
    else t0 = Math.max(t0, t);
  }
  return t0 <= t1 + 1e-9 ? [t0, t1] : null;
}

function onSurfaceOf(faces: readonly FigureFace[], at: V3): FigureFace | null {
  for (const face of faces) {
    const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
    if (!plane || !radIsZero(vDot(plane.normal, vSub(at, plane.point)))) continue;
    let pos = false;
    let neg = false;
    face.positions.forEach((from, index) => {
      const to = face.positions[(index + 1) % face.positions.length];
      const sign = radSign(vDot(vCross(vSub(to, from), vSub(at, from)), plane.normal));
      if (sign > 0) pos = true;
      if (sign < 0) neg = true;
    });
    if (!(pos && neg)) return face;
  }
  return null;
}

function checkEnd(w: World, end: ChordEnd, k: V3, d: V3, label: string): void {
  expect(vIsZero(vCross(vSub(end.at, k), d)), `${label}: collinear`).toBe(true);
  const face = onSurfaceOf(w.faces, end.at);
  expect(face, `${label}: on the surface`).not.toBeNull();
  const isVertex = w.vertices.some((v) => vEq(v.at, end.at));
  if (end.kind === 'vertex') {
    expect(vEq(w.vertices.find((v) => v.id === end.pointId)!.at, end.at), `${label}: vertex place`).toBe(true);
  } else {
    expect(isVertex, `${label}: not a vertex`).toBe(false);
  }
  if (end.kind === 'edge') {
    const a = w.vertices.find((v) => v.id === end.a)!.at;
    const b = w.vertices.find((v) => v.id === end.b)!.at;
    expect(vIsZero(vCross(vSub(b, a), vSub(end.at, a))), `${label}: on the edge line`).toBe(true);
    // Strictly between the ends.
    expect(radSign(vDot(vSub(end.at, a), vSub(b, a)))).toBe(1);
    expect(radSign(vDot(vSub(end.at, b), vSub(a, b)))).toBe(1);
    expect(
      w.faces.some((f) =>
        f.ids.some((id, i) => {
          const next = f.ids[(i + 1) % f.ids.length];
          return (id === end.a && next === end.b) || (id === end.b && next === end.a);
        }),
      ),
      `${label}: a real edge`,
    ).toBe(true);
  }
  if (end.kind === 'face') {
    const owner = w.faces.find((f) => f.ids.length === end.refs.length && end.refs.every((id) => f.ids.includes(id)));
    expect(owner, `${label}: a real face`).toBeTruthy();
    // Strictly inside: on no edge of it.
    owner!.positions.forEach((from, index) => {
      const to = owner!.positions[(index + 1) % owner!.positions.length];
      expect(vIsZero(vCross(vSub(to, from), vSub(end.at, from))), `${label}: off the edges`).toBe(false);
    });
  }
}

describe('lineThroughBody, swept over the bodies', () => {
  for (const w of WORLDS) {
    it(`agrees with the half-space oracle on ${w.name}`, () => {
      const stats = { chord: 0, misses: 0, touches: 0 };
      const points = probes(w);
      for (const k of points) {
        for (let i = 0; i < w.vertices.length; i += 1) {
          for (let j = i + 1; j < w.vertices.length; j += 1) {
            const d = vSub(w.vertices[j].at, w.vertices[i].at);
            const label = `${w.name} k=${JSON.stringify(vApprox(k))} d=${w.vertices[i].id}${w.vertices[j].id}`;
            const result = lineThroughBody(w.faces, k, d);
            const oracle = clipped(w, k, d);
            const length = Math.hypot(...vApprox(d));
            if (!result.ok) {
              if (result.reason === 'misses') {
                stats.misses += 1;
                expect(oracle, label).toBeNull();
              } else if (result.reason === 'touches') {
                stats.touches += 1;
                expect(oracle, label).not.toBeNull();
                expect((oracle![1] - oracle![0]) * length, label).toBeLessThan(1e-6);
                checkEnd(w, result.end, k, d, label);
              } else {
                throw new Error(`${label}: inexpressible`);
              }
              continue;
            }
            stats.chord += 1;
            expect(oracle, label).not.toBeNull();
            expect((oracle![1] - oracle![0]) * length, label).toBeGreaterThan(1e-6);
            const [near, far] = result.ends;
            checkEnd(w, near, k, d, `${label} near`);
            checkEnd(w, far, k, d, `${label} far`);
            expect(radSign(vDot(d, vSub(far.at, near.at))), `${label}: ordered along d`).toBe(1);
            // The exact ends are the oracle's ends.
            const approx = (at: V3, s: number) => {
              const kk = vApprox(k);
              const dd = vApprox(d);
              const pos = vApprox(at);
              return Math.hypot(pos[0] - (kk[0] + s * dd[0]), pos[1] - (kk[1] + s * dd[1]), pos[2] - (kk[2] + s * dd[2]));
            };
            expect(approx(near.at, oracle![0]), `${label}: near end`).toBeLessThan(1e-6);
            expect(approx(far.at, oracle![1]), `${label}: far end`).toBeLessThan(1e-6);
          }
        }
      }
      // The sweep must actually visit every kind of answer.
      expect(stats.chord, JSON.stringify(stats)).toBeGreaterThan(40);
      expect(stats.misses, JSON.stringify(stats)).toBeGreaterThan(10);
      expect(stats.touches, JSON.stringify(stats)).toBeGreaterThan(3);
    });
  }

  it('finds the ends of a line lying in a face on the edges, and of a line along an edge on the vertices', () => {
    const cube = WORLDS[0];
    const face = cube.faces[0];
    const [p0, p1, p2] = face.positions;
    // The line through the middle of the face, parallel to its first edge.
    const middle = vScaleRat(vAdd(p0, p2), rat(1n, 2n));
    const inFace = lineThroughBody(cube.faces, middle, vSub(p1, p0));
    expect(inFace.ok).toBe(true);
    if (inFace.ok) expect(inFace.ends.map((end) => end.kind)).toEqual(['edge', 'edge']);
    const along = lineThroughBody(cube.faces, p0, vSub(p1, p0));
    expect(along.ok).toBe(true);
    if (along.ok) expect(along.ends.map((end) => end.kind)).toEqual(['vertex', 'vertex']);
  });
});
