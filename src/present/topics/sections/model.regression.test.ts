import { describe, expect, it } from 'vitest';
import { centroid, cross, dist, dot, length, sub, type Vec } from '../../../geometry/vec';
import {
  A,
  B,
  C,
  CENTRE,
  CUBE,
  D,
  DIAGONAL,
  EVENT_FACE,
  EVENT_LEVEL,
  EVENT_VERTEX,
  FACES,
  HEX,
  LOWER,
  P,
  Q,
  Q0,
  R,
  R0,
  SWEEP_LEVELS,
  SWEEP_NORMAL,
  TETRA_P,
  U,
  UPPER,
  V,
  W,
  X,
  cubeFaceContact,
  cubeSection,
  openedHalf,
  tetraSection,
} from './model';

function volume(body: { vertices: readonly Vec[]; faces: readonly (readonly number[])[] }) {
  const interior = centroid(body.vertices);
  let sum = 0;
  for (const face of body.faces) {
    const first = body.vertices[face[0]];
    for (let j = 1; j + 1 < face.length; j++) {
      const normal = cross(sub(body.vertices[face[j]], first), sub(body.vertices[face[j + 1]], first));
      const sixTimesVolume = dot(sub(first, interior), normal);
      expect(sixTimesVolume).toBeGreaterThan(0);
      sum += sixTimesVolume / 6;
    }
  }
  return sum;
}

describe('the cube on the cutting table', () => {
  it('splits into closed halves with coincident hexagonal caps', () => {
    for (const [body, sign] of [
      [LOWER, -1],
      [UPPER, 1],
    ] as const) {
      expect(volume(body)).toBeCloseTo(0.5, 12);
      const cap = body.faces.at(-1)!.map((i) => body.vertices[i]);
      expect(new Set(cap.map(String))).toEqual(new Set(HEX.map(String)));
      expect(body.vertices.every((p) => sign * (dot(DIAGONAL, p) - 1.5) >= 0)).toBe(true);
      // Every undirected edge occurs twice with opposite orientation.
      const edges = body.faces.flatMap((face) => face.map((i, j) => [i, face[(j + 1) % face.length]]));
      for (const [a, b] of edges) expect(edges.filter(([u, v]) => u === b && v === a)).toHaveLength(1);
    }
  });

  it('keeps the caps rigid, exposes both to the viewer and brings the halves back into register', () => {
    for (const sign of [-1, 1] as const) {
      const closed = openedHalf(sign, 0);
      expect(HEX.map(closed.place)).toEqual(HEX);
      const facing = openedHalf(sign, 0.92).normal;
      expect(dot(facing, [4 / Math.sqrt(41), -3 / Math.sqrt(41), 4 / Math.sqrt(41)])).toBeGreaterThan(0.85);
    }
    for (let j = 1; j <= 64; j++) {
      const split = j / 64;
      const lower = openedHalf(-1, split),
        upper = openedHalf(1, split);
      const lowerBody = LOWER.vertices.map(lower.place),
        upperBody = UPPER.vertices.map(upper.place);
      expect(Math.max(...lowerBody.map((v) => dot(v, DIAGONAL)))).toBeLessThan(Math.min(...upperBody.map((v) => dot(v, DIAGONAL))));
      for (const pose of [lower, upper]) {
        const cap = HEX.map(pose.place);
        for (let i = 0; i < cap.length; i++) {
          expect(dist(cap[i], cap[(i + 1) % 6])).toBeCloseTo(Math.SQRT1_2, 12);
          expect(dot(sub(cap[i], pose.centre), pose.normal)).toBeCloseTo(0, 12);
        }
      }
    }
  });

  it('proves the regular hexagon, the false triangle and every face trace used in its construction', () => {
    expect(new Set(cubeSection(DIAGONAL, 1.5).map(String))).toEqual(new Set(HEX.map(String)));
    for (let i = 0; i < HEX.length; i++) {
      const a = HEX[i],
        b = HEX[(i + 1) % HEX.length],
        c = HEX[(i + 2) % HEX.length];
      expect(dist(a, b)).toBeCloseTo(Math.SQRT1_2, 13);
      expect(dist(a, CENTRE)).toBeCloseTo(Math.SQRT1_2, 13);
      expect(a.some((v, axis) => (v === 0 || v === 1) && v === b[axis])).toBe(true);
      expect(a.some((v, axis) => (v === 0 || v === 1) && v === c[axis])).toBe(false);
    }
    for (const [a, b, c] of [
      [X, Q, R],
      [X, Q0, R0],
      [X, U, P],
    ]) {
      expect(length(cross(sub(a, b), sub(c, b)))).toBe(0);
    }
    expect(length(cross(sub(U, Q), sub(R, W)))).toBe(0);
    expect(length(cross(sub(W, P), sub(V, Q)))).toBe(0);
  });

  it('assigns every positive-length side to one face throughout the sweep, including vertex levels', () => {
    const levels = [...SWEEP_LEVELS, ...Array.from({ length: 359 }, (_, i) => (i + 1) / 40)];
    for (const level of levels) {
      const contour = cubeSection(SWEEP_NORMAL, level);
      const contacts = FACES.map((face) => cubeFaceContact(contour, face));
      const segments = contacts.filter((points) => points.length === 2);
      if (contour.length < 3) {
        expect(segments).toHaveLength(0);
        continue;
      }
      expect(contacts.every((points) => points.length <= 2)).toBe(true);
      expect(segments).toHaveLength(contour.length);
      for (const [i, point] of contour.entries()) {
        const next = contour[(i + 1) % contour.length];
        expect(segments.filter((segment) => segment.includes(point) && segment.includes(next))).toHaveLength(1);
      }
    }
  });

  it('grows the fifth side continuously from zero length as the plane passes D', () => {
    for (let i = -60; i <= 60; i++) {
      const delta = i / 100;
      const contour = cubeSection(SWEEP_NORMAL, EVENT_LEVEL + delta);
      const contact = cubeFaceContact(contour, EVENT_FACE);
      if (i < 0) expect(contact).toEqual([]);
      else if (i === 0) expect(contact).toEqual([EVENT_VERTEX]);
      else {
        expect(contact).toHaveLength(2);
        expect(dist(contact[0], contact[1])).toBeCloseTo((delta * Math.sqrt(5)) / 4, 12);
      }
    }
  });

  it('has the analytic side count throughout the sweep and exactly at every vertex event', () => {
    const counts = [3, 4, 5, 6, 5, 4, 3];
    for (let i = 0; i < counts.length; i++) {
      for (let j = 1; j < 40; j++) {
        const t = SWEEP_LEVELS[i] + ((SWEEP_LEVELS[i + 1] - SWEEP_LEVELS[i]) * j) / 40;
        const polygon = cubeSection(SWEEP_NORMAL, t);
        expect(polygon.length).toBe(counts[i]);
        for (const [j, a] of polygon.entries()) {
          const b = polygon[(j + 1) % polygon.length];
          expect(dot(a, SWEEP_NORMAL)).toBeCloseTo(t, 12);
          expect(a.every((v) => v >= 0 && v <= 1)).toBe(true);
          expect(a.some((v, axis) => (v === 0 || v === 1) && b[axis] === v)).toBe(true);
          expect(length(sub(a, b))).toBeGreaterThan(0);
        }
      }
    }
    expect(SWEEP_LEVELS.map((t) => cubeSection(SWEEP_NORMAL, t).length)).toEqual([1, 3, 4, 5, 5, 4, 3, 1]);
    expect(cubeSection(SWEEP_NORMAL, -0.001)).toEqual([]);
    expect(cubeSection(SWEEP_NORMAL, 9.001)).toEqual([]);
    expect(cubeSection([0, 3, 4], 0)).toEqual([CUBE[0], CUBE[1]]);
    expect(new Set(cubeSection([0, 0, 4], 0).map(String))).toEqual(new Set(CUBE.slice(0, 4).map(String)));
  });
});

describe('the fourth vertex of a tetrahedron section', () => {
  it('remains on CD and in the plane through the three givens as R moves', () => {
    for (let j = 18; j <= 82; j++) {
      const r = j / 100;
      const section = tetraSection(r, 0.25);
      const x = section.x!;
      expect(length(cross(sub(x, TETRA_P), sub(section.q, TETRA_P)))).toBeCloseTo(0, 12);
      expect(length(cross(sub(x, B), sub(C, B)))).toBeCloseTo(0, 12);
      expect(dot(sub(x, B), sub(C, B))).toBeLessThan(0);
      expect(length(cross(sub(x, section.r), sub(section.t, section.r)))).toBeCloseTo(0, 12);
      expect(dist(C, section.t) / dist(C, D)).toBeCloseTo((3 * r) / (1 + 2 * r), 12);
      for (const q of [0.25, 0.32, 0.4, 0.49, 0.49999, 0.5]) {
        const moved = tetraSection(r, q);
        expect(dot(sub(moved.t, TETRA_P), cross(sub(moved.r, TETRA_P), sub(moved.q, TETRA_P)))).toBeCloseTo(0, 12);
        expect(dist(A, moved.q) / dist(A, C)).toBeCloseTo(q);
      }
      const parallel = tetraSection(r, 0.5);
      expect(parallel.x).toBeNull();
      expect(length(cross(sub(parallel.t, parallel.r), sub(C, B)))).toBeCloseTo(0, 12);
    }
  });
});
