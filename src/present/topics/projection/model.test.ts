import { describe, expect, it } from 'vitest';
import { add, cross, dot, length, scale, sub, type Vec } from '../../../geometry/vec';
import { mix, shadow } from '../../fx/geo';
import { trapCross } from './claims';
import {
  CUBE_V,
  HALF,
  PAGE,
  R_DIAG,
  cubePoints,
  letterAt,
  project,
  pyramidPoints,
  stageRect,
  turned,
  viewOf,
  type CubeVertex,
  type PyramidPoint,
} from './model';
import { BASE, HOME, OFF_HEX, PYRAMID_SUN, STEPS } from './story';
import { compile } from '../../engine/timeline';

const EDGE = 2 * HALF;
const K = cubePoints();
const KT = cubePoints(1, OFF_HEX);
const PY = pyramidPoints();
const P = shadow;
const near = (x: number, y: number, e = 1e-9) => Math.abs(x - y) < e;
const angle = (p: Vec, q: Vec) => (Math.acos(Math.max(-1, Math.min(1, dot(p, q) / length(p) / length(q)))) * 180) / Math.PI;
const rect = stageRect(1920, 1080);
const CUBE_VERTICES = Object.keys(CUBE_V) as readonly CubeVertex[];

function hull(points: readonly Vec[]): readonly Vec[] {
  const sorted = points.map((q): Vec => [q[0], q[1], 0]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const turn = (o: Vec, x: Vec, y: Vec) => (x[0] - o[0]) * (y[1] - o[1]) - (x[1] - o[1]) * (y[0] - o[0]);
  const chain = (list: readonly Vec[]) => {
    const out: Vec[] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 1e-9) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...chain(sorted), ...chain([...sorted].reverse())];
}

describe('the cube of the show', () => {
  it('turns onto the diagonal by one rotation, and by nothing at the start', () => {
    for (const name of CUBE_VERTICES) {
      const p = CUBE_V[name];
      expect(turned(p, 0)).toEqual(p);
      R_DIAG.forEach((row, i) => expect(turned(p, 1)[i]).toBeCloseTo(dot(row, p), 12));
    }
  });

  it('under the school sun stands on the corners of the grid, with two square faces of six', () => {
    const u = 1 / 3;
    const S = Object.fromEntries(CUBE_VERTICES.map((name) => [name, P(K[name], u, u)])) as Record<CubeVertex, Vec>;
    for (const p of Object.values(S)) {
      expect(near(p[0] / 0.4, Math.round(p[0] / 0.4))).toBe(true);
      expect(near(p[1] / 0.4, Math.round(p[1] / 0.4))).toBe(true);
    }
    expect(length(sub(S.B, S.A))).toBeCloseTo(EDGE, 9);
    expect(dot(sub(S.B, S.A), sub(S.A1, S.A))).toBeCloseTo(0, 9);
    expect(length(sub(S.C, S.D))).toBeCloseTo(EDGE, 9);
    expect(angle(sub(S.B1, S.B), sub(S.C, S.B))).toBeCloseTo(45, 7);
  });

  it('along its diagonal casts a regular hexagon on the sheet, and the diagonal is a point', () => {
    const outline = hull(Object.values(KT).map((p) => P(p, 0, 0)));
    const sides = outline.map((p, i) => length(sub(p, outline[(i + 1) % outline.length])));
    expect(outline).toHaveLength(6);
    for (const side of sides) expect(side).toBeCloseTo(sides[0], 9);
    expect(KT.D[0]).toBeCloseTo(KT.B1[0], 9);
    expect(KT.D[1]).toBeCloseTo(KT.B1[1], 9);
    expect(length(sub(P(KT.D, 0, 0), P(KT.B1, 0, 0)))).toBeLessThan(1e-9);
    for (const p of outline) {
      expect(p[0] > PAGE.x0 && p[0] < PAGE.x1 && p[1] > PAGE.y0 && p[1] < PAGE.y1).toBe(true);
    }
  });

  it('keeps the angle of the walk: 90 degrees at its start, 63 at its end', () => {
    const at = (u: number, v: number) => angle(sub(P(K.B1, u, v), P(K.B, u, v)), sub(P(K.C, u, v), P(K.B, u, v)));
    expect(at(0.5, 0)).toBeCloseTo(90, 9);
    expect(Math.round(at(0.6, 0.3))).toBe(63);
  });

  it('shows two suns one shadow: the moved cube under the other sun', () => {
    const O = 4;
    const key = (points: readonly Vec[]) =>
      points
        .map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`)
        .sort()
        .join(' ');
    const first = Object.values(K).map((p) => P(p, 1 / 3, 1 / 3));
    const second = Object.values(cubePoints(0, [-O, -O, 0])).map((p) => P(p, -1 / 3, -1 / 3));
    expect(key(second)).toBe(key(first));
  });
});

describe('the trap', () => {
  const [u, v] = HOME;

  it('is one ray through two different points at the home sun', () => {
    const { t, r } = trapCross(u, v);
    const X = mix(K.A1, K.B, t);
    const Y = mix(K.D, K.C1, r);
    expect(length(sub(P(X, u, v), P(Y, u, v)))).toBeLessThan(1e-9);
    expect(Math.abs(X[2] - Y[2])).toBeGreaterThan(0.1);
  });

  it('has skew lines, against two that truly cross in one plane', () => {
    expect(Math.abs(dot(cross(sub(K.B, K.A1), sub(K.C1, K.D)), sub(K.D, K.A1)))).toBeGreaterThan(1);
    expect(length(sub(mix(K.A, K.C1, 0.5), mix(K.B, K.D1, 0.5)))).toBeLessThan(1e-9);
    expect(dot(cross(sub(K.B, K.A), sub(K.D1, K.A)), sub(K.C1, K.A))).toBeCloseTo(0, 9);
  });

  it('crosses coplanar lines on the drawing in the shadow of their true point', () => {
    const [a, b, c, d] = [K.A, K.C1, K.B, K.D1].map((p) => P(p, u, v));
    const p = sub(b, a);
    const q = sub(d, c);
    const m = sub(c, a);
    const k = (m[0] * q[1] - m[1] * q[0]) / (p[0] * q[1] - p[1] * q[0]);
    expect(length(sub(add(a, scale(p, k)), P(mix(K.A, K.C1, 0.5), u, v)))).toBeLessThan(1e-9);
  });

  it('says nothing about lines of one plane always crossing', () => {
    expect(JSON.stringify(STEPS)).not.toMatch(/плоскости пересекаются/);
  });
});

describe('the pyramid', () => {
  const [u, v] = PYRAMID_SUN;
  const m = mix(PY.A, PY.C, 0.5);
  const n = mix(PY.B, PY.C, 0.5);

  it('keeps its medians meeting in the shadow of the true centre, 2 : 1', () => {
    const c1 = P(mix(PY.B, m, 2 / 3), u, v);
    const c2 = P(mix(PY.A, n, 2 / 3), u, v);
    expect(length(sub(c1, c2))).toBeLessThan(1e-9);
    expect(length(sub(c1, P(PY.O, u, v)))).toBeLessThan(1e-9);
    expect(length(sub(P(PY.B, u, v), c1)) / length(sub(c1, P(m, u, v)))).toBeCloseTo(2, 9);
  });

  it('has medians in the plane of the base and a height parallel to the sheet', () => {
    expect(m[1]).toBeCloseTo(PY.A[1], 9);
    expect(n[1]).toBeCloseTo(PY.A[1], 9);
    expect(PY.O[1]).toBeCloseTo(PY.A[1], 9);
    const height = length(sub(PY.S, PY.O));
    expect(length(sub(P(PY.S, u, v), P(PY.O, u, v)))).toBeCloseTo(height, 9);
    expect(P(PY.S, u, v)[0]).toBeCloseTo(P(PY.O, u, v)[0], 9);
  });

  it('has a base that is not parallel to the sheet, which the row of figures would not speak for', () => {
    expect(Math.abs(PY.A[2] - PY.B[2]) > 0.1 || Math.abs(PY.A[2] - PY.C[2]) > 0.1).toBe(true);
  });

  it('shows the perpendicular from B missing the midpoint on the drawing, while in space it is the median', () => {
    const a = P(PY.A, u, v);
    const d = sub(P(PY.C, u, v), a);
    const foot = add(a, scale(d, dot(sub(P(PY.B, u, v), a), d) / dot(d, d)));
    expect(length(sub(foot, P(m, u, v)))).toBeGreaterThan(0.3);
    expect(dot(sub(PY.B, m), sub(PY.C, PY.A))).toBeCloseTo(0, 9);
  });

  it('changes its triangle visibly along the walk of the base', () => {
    const tall = (su: number, sv: number) => {
      const [p, q, r] = [PY.A, PY.B, PY.C].map((x) => P(x, su, sv));
      const [a, b, c] = [length(sub(p, q)), length(sub(q, r)), length(sub(r, p))];
      const longest = Math.max(a, b, c);
      const half = (a + b + c) / 2;
      return (2 * Math.sqrt(half * (half - a) * (half - b) * (half - c))) / longest / longest;
    };
    const timeline = compile(STEPS.find((step) => step.id === 'base')!.actions, BASE);
    const walk = timeline.segments.find((segment) => 'points' in segment && segment.end - segment.start > 1.2);
    const heights = (walk as { points: readonly (readonly [number, number])[] }).points.map(([su, sv]) => tall(su, sv));
    expect(Math.max(...heights) / Math.min(...heights)).toBeGreaterThan(3);
  });
});

describe('the views that claim something', () => {
  const eyeError = (points: readonly Vec[], u: number, v: number, aim: readonly [number, number]) => {
    const view = viewOf({ ...BASE, cam: 1, eye: 1, u, v, aimX: aim[0], aimY: aim[1], eyeH: 3.2 });
    return Math.max(
      ...points.map((p) => {
        const a = project(p, view, rect);
        const b = project(P(p, u, v), view, rect);
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
      }),
    );
  };

  it('lays the body on its shadow to within a pixel, looking along the rays', () => {
    const [u, v] = HOME;
    expect(eyeError(Object.values(K), u, v, [1.2 - u * 6, 1.2 - v * 6])).toBeLessThan(1);
    expect(eyeError(Object.values(KT), 0, 0, [KT.D[0], KT.D[1]])).toBeLessThan(1);
    expect(eyeError([PY.A, PY.B, PY.C, PY.S], PYRAMID_SUN[0], PYRAMID_SUN[1], [-0.5, -1.5])).toBeLessThan(1);
  });

  describe('from the side', () => {
    type Px = readonly [number, number];
    const side = viewOf({ ...BASE, cam: 1, side: 1 });
    const on = (a: Vec, b: Vec): readonly [Px, Px] => [project(a, side, rect), project(b, side, rect)];
    const crosses = ([p, q]: readonly [Px, Px], [r, t]: readonly [Px, Px]) => {
      const d = (a: Px, b: Px, c: Px) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      return d(p, q, r) * d(p, q, t) < 0 && d(r, t, p) * d(r, t, q) < 0;
    };
    const toSegment = (p: Px, [a, b]: readonly [Px, Px]) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    };

    it('takes the two skew lines apart, and leaves the true diagonals crossing', () => {
      const s1 = on(K.A1, K.B);
      const s2 = on(K.D, K.C1);
      expect(crosses(s1, s2)).toBe(false);
      expect(Math.min(...s1.map((p) => toSegment(p, s2)), ...s2.map((p) => toSegment(p, s1)))).toBeGreaterThan(30);
      expect(crosses(on(K.A, K.C1), on(K.B, K.D1))).toBe(true);
    });

    it('keeps the cube inside the stage', () => {
      for (const p of Object.values(K)) {
        const [x, y] = project(p, side, rect);
        expect(x > rect.x && x < rect.x + rect.w && y > rect.y && y < rect.y + rect.h).toBe(true);
      }
    });
  });
});

describe('the final drawing, on the frame it is read on', () => {
  type Px = readonly [number, number];
  const flat = viewOf({ ...BASE, cam: 0 });
  const [u, v] = PYRAMID_SUN;
  const names = ['A', 'B', 'C', 'S', 'O', 'M', 'N'] as const satisfies readonly PyramidPoint[];
  const px = Object.fromEntries(names.map((name) => [name, project(P(PY[name], u, v), flat, rect)])) as Record<(typeof names)[number], Px>;
  const lines = [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'A'],
    ['S', 'A'],
    ['S', 'B'],
    ['S', 'C'],
    ['S', 'O'],
    ['B', 'M'],
    ['A', 'N'],
  ] as const;
  const toSegment = (p: Px, a: Px, b: Px) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
  };
  const pairs = <T>(list: readonly T[]) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const));
  const onLine = (name: (typeof names)[number], line: (typeof lines)[number]) => toSegment(px[name], px[line[0]], px[line[1]]) < 0.5;
  const crossing = (a: (typeof lines)[number], b: (typeof lines)[number]) => {
    const d = (p: Px, q: Px, r: Px) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const [p, q, r, t] = [px[a[0]], px[a[1]], px[b[0]], px[b[1]]];
    return d(p, q, r) * d(p, q, t) < 0 && d(r, t, p) * d(r, t, q) < 0;
  };

  it('keeps named points 45 px apart', () => {
    const gaps = pairs(names).map(([a, b]) => Math.hypot(px[a][0] - px[b][0], px[a][1] - px[b][1]));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(45);
  });

  it('crosses its lines at 12 degrees or more', () => {
    const angles = pairs(lines)
      .filter(([a, b]) => names.some((name) => onLine(name, a) && onLine(name, b)) || crossing(a, b))
      .map(([a, b]) => {
        const d1 = [px[a[1]][0] - px[a[0]][0], px[a[1]][1] - px[a[0]][1]];
        const d2 = [px[b[1]][0] - px[b[0]][0], px[b[1]][1] - px[b[0]][1]];
        const cosine = Math.abs(d1[0] * d2[0] + d1[1] * d2[1]) / Math.hypot(d1[0], d1[1]) / Math.hypot(d2[0], d2[1]);
        return (Math.acos(Math.min(1, cosine)) * 180) / Math.PI;
      })
      .filter((degrees) => degrees > 0.01);
    expect(angles.length).toBeGreaterThan(0);
    expect(Math.min(...angles)).toBeGreaterThanOrEqual(12);
  });

  it('keeps a point off a line at least 20 px from it', () => {
    const gaps = names.flatMap((name) =>
      lines.filter((line) => !onLine(name, line)).map((line) => toSegment(px[name], px[line[0]], px[line[1]])),
    );
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(20);
  });

  it('keeps every letter clear of the lines and of the other letters', () => {
    const letters = names.map((name) => letterAt(name, px[name], px.O, 1));
    // A letter is a box about 26 by 32 px around its place: its nearest line must clear the box.
    const clearance = letters.flatMap((at) => lines.map((line) => toSegment(at, px[line[0]], px[line[1]]) - 16));
    expect(Math.min(...clearance)).toBeGreaterThanOrEqual(2);
    expect(Math.min(...pairs(letters).map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1])))).toBeGreaterThanOrEqual(34);
  });

  it('holds the whole sheet in the stage, centred', () => {
    const a = project([PAGE.x0, PAGE.y0, 0], flat, rect);
    const b = project([PAGE.x1, PAGE.y1, 0], flat, rect);
    expect(Math.abs((a[0] + b[0]) / 2 - (rect.x + rect.w / 2))).toBeLessThan(1);
    expect(Math.min(a[1], b[1])).toBeGreaterThanOrEqual(rect.y);
    expect(Math.max(a[1], b[1])).toBeLessThanOrEqual(rect.y + rect.h);
  });
});
