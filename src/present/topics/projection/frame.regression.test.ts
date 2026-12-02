import { describe, expect, it } from 'vitest';
import { add, cross, dot, length, scale, sub, type Vec } from '../../../geometry/vec';
import { follow } from '../../engine/hand';
import { compileShow } from '../../engine/player';
import { compile, stateAt, type State, type Timeline } from '../../engine/timeline';
import { direction, mix, shadow } from '../../fx/geo';
import { PALETTES, type Rect } from '../../stage/sheetFrame';
import { caption, rangeOf, snapSun, type Claim } from './claims';
import { PAR_LINE, describe as frameOf } from './frame';
import {
  CUBE_E,
  CUBE_NAMES,
  HALF,
  PAGE,
  cubePoints,
  letterAt,
  project,
  pyramidPoints,
  stageRect,
  discAt,
  sunAnchor,
  sunFromHand,
  sunFromLine,
  sunPos,
  viewOf,
} from './model';
import { BASE, HOME, STEPS } from './story';
import { topic } from './topic';

/**
 * The show claims things under any sun the teacher can reach and at any moment of a step, which
 * are continuums, so they are walked here rather than sampled: every rest the hand can come to,
 * through the same snapping as the hand, and every frame of every step.
 */

const EDGE = 2 * HALF;
/** At the widest of the walk of `line`, in pixels of 1080: the three rays have to read as a fan from the back of a class. */
const FAN_WIDE = 110;
const STEP = 0.0125;
const K = cubePoints();
const PY = pyramidPoints();
const P = shadow;
const near = (x: number, y: number, e = 1e-9) => Math.abs(x - y) < e;
const degrees = (p: Vec, q: Vec) => (Math.acos(Math.max(-1, Math.min(1, dot(p, q) / length(p) / length(q)))) * 180) / Math.PI;
const dragSteps = STEPS.filter((step) => step.drag).map((step) => step.id);
const show = compileShow(topic);

const DEPTH = [
  ['A', 'D'],
  ['B', 'C'],
  ['A1', 'D1'],
  ['B1', 'C1'],
] as const;
const sameLine = (p: Vec, q: Vec, r: Vec, s: Vec) => {
  const d = sub(q, p);
  const across = (x: Vec, y: Vec) => x[0] * y[1] - x[1] * y[0];
  return Math.abs(across(d, sub(r, p))) < 1e-9 && Math.abs(across(d, sub(s, p))) < 1e-9;
};
const collinear = (p: Vec, q: Vec, r: Vec) => Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) < 1e-9;
const depthShadows = (u: number, v: number) => DEPTH.map(([p, q]) => [P(K[p], u, v), P(K[q], u, v)] as const);
const angleOnSheet = (u: number, v: number) => degrees(sub(P(K.B1, u, v), P(K.B, u, v)), sub(P(K.C, u, v), P(K.B, u, v)));

const CLAIMS: Readonly<Record<Claim, (u: number, v: number) => boolean>> = {
  raysParallel: () => true,
  depthEdgeChanges: (u, v) => near(length(sub(P(K.B, u, v), P(K.C, u, v))), EDGE * Math.hypot(u, v)) && Math.hypot(u, v) < 1,
  flatEdgeKept: (u, v) => near(length(sub(P(K.A, u, v), P(K.B, u, v))), EDGE),
  faceKept: (u, v) => {
    const [p, q, r, t] = (['D', 'C', 'C1', 'D1'] as const).map((name) => P(K[name], u, v));
    return (
      near(length(sub(p, q)), EDGE) && near(length(sub(q, r)), EDGE) && near(length(sub(r, t)), EDGE) && near(dot(sub(q, p), sub(t, p)), 0)
    );
  },
  angleRight: (u, v) => near(angleOnSheet(u, v), 90, 1e-7),
  angleNotRight: (u, v) => !near(angleOnSheet(u, v), 90, 1e-7),
  lineStraight: (u, v) => {
    const [p, q, r] = [0, 0.5, 1].map((t) => P(mix(mix(K.B, K.B1, 0.5), mix(K.D, K.D1, 0.5), t), u, v));
    return collinear(p, q, r) && length(sub(p, r)) > 0.1;
  },
  depthParallelDistinct: (u, v) => {
    const lines = depthShadows(u, v);
    return lines.every((a, i) =>
      lines.slice(i + 1).every((b) => {
        const d1 = sub(a[1], a[0]);
        const d2 = sub(b[1], b[0]);
        return Math.abs(d1[0] * d2[1] - d1[1] * d2[0]) <= 1e-9 && !sameLine(a[0], a[1], b[0], b[1]);
      }),
    );
  },
  mergeTwo: (u, v) => {
    const [a, b, c, d] = depthShadows(u, v);
    return sameLine(a[0], a[1], b[0], b[1]) && sameLine(c[0], c[1], d[0], d[1]);
  },
  mergeOne: (u, v) => {
    const [a, , , d] = depthShadows(u, v);
    return sameLine(a[0], a[1], d[0], d[1]);
  },
  midpointKept: (u, v) => {
    const m = P(mix(K.B, K.C1, 0.5), u, v);
    return near(length(sub(m, P(K.B, u, v))), length(sub(P(K.C1, u, v), m)));
  },
  equalParts: (u, v) => {
    const q = [0, 0.25, 0.5, 0.75, 1].map((t) => P(mix(K.B, K.C1, t), u, v));
    return q.slice(1).every((x, i) => near(length(sub(x, q[i])), length(sub(q[1], q[0]))));
  },
  heightKept: (u, v) => {
    const d = sub(P(PY.S, u, v), P(PY.O, u, v));
    return near(d[0], 0) && near(d[1], length(sub(PY.S, PY.O)));
  },
  pyrEdgesStraight: (u, v) => {
    const [p, q, r] = [PY.S, mix(PY.S, PY.A, 0.37), PY.A].map((x) => P(x, u, v));
    return collinear(p, q, r);
  },
};

describe('the captions, over the whole range of the hand', () => {
  it.each(dragSteps)('are true at every rest of %s', (id) => {
    const range = rangeOf(id);
    const failures = new Set<string>();
    const keys = new Set<string>();
    for (let u = range.u0 - 0.1; u <= range.u1 + 0.1; u += STEP) {
      for (let v = range.v0 - 0.1; v <= range.v1 + 0.1; v += STEP) {
        const [su, sv] = snapSun(id, u, v);
        const said = caption(id, su, sv);
        if (!said) throw new Error(`No caption for ${id}`);
        keys.add(said.key);
        if (su < range.u0 - 1e-9 || su > range.u1 + 1e-9 || sv < range.v0 - 1e-9 || sv > range.v1 + 1e-9) failures.add('outside the range');
        for (const claim of said.checks)
          if (!CLAIMS[claim](su, sv)) failures.add(`${said.key}:${claim} at (${su.toFixed(3)}, ${sv.toFixed(3)})`);
      }
    }
    expect([...failures]).toEqual([]);
    expect(keys.size).toBe(id === 'ang' || id === 'par' ? 2 : 1);
  });
});

describe('the frame, for the fixed camera over the range of the sun', () => {
  const rect = stageRect(1920, 1080);
  const stateWith = (extra: State): State => ({ ...BASE, cam: 1, ...extra });
  const box = (points: readonly Vec[], view: ReturnType<typeof viewOf>) => {
    const q = points.map((p) => project(p, view, rect));
    const xs = q.map((p) => p[0]);
    const ys = q.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  };
  const inside = (b: readonly number[]) => b[0] >= rect.x && b[1] >= rect.y && b[2] <= rect.x + rect.w && b[3] <= rect.y + rect.h;

  it('holds the whole sheet in the stage', () => {
    const corners: readonly Vec[] = [
      [PAGE.x0, PAGE.y0, 0],
      [PAGE.x1, PAGE.y0, 0],
      [PAGE.x1, PAGE.y1, 0],
      [PAGE.x0, PAGE.y1, 0],
    ];
    expect(inside(box(corners, viewOf(stateWith({}))))).toBe(true);
  });

  it.each([
    ['cube', Object.values(K), dragSteps.filter((id) => id !== 'edges')],
    ['pyramid', [PY.A, PY.B, PY.C, PY.S], ['edges']],
  ] as const)('keeps the %s, its shadow and the sun apart and in the frame, each step in its own view', (_name, points, ids) => {
    const problems = new Set<string>();
    for (const id of ids) {
      const state = show.timelines[STEPS.findIndex((step) => step.id === id)].end;
      const view = viewOf(state);
      const body = box(points, view);
      if (!inside(body)) problems.add(`${id}: the body out of the stage`);
      const range = rangeOf(id);
      for (let u = range.u0; u <= range.u1 + 1e-9; u += STEP) {
        for (let v = range.v0; v <= range.v1 + 1e-9; v += STEP) {
          const shadows = points.map((p) => P(p, u, v));
          const b = box(shadows, view);
          if (shadows.some((p) => p[0] < PAGE.x0 || p[0] > PAGE.x1 || p[1] < PAGE.y0 || p[1] > PAGE.y1))
            problems.add(`${id}: shadow off the sheet`);
          // The view of the ladder goes in on it: what has to stay on the stage there is its rail on the sheet.
          if (!inside(id === 'ratio' ? box([P(K.B, u, v), P(K.C1, u, v)], view) : b)) problems.add(`${id}: shadow out of the stage`);
          if (!(b[2] < body[0] || b[0] > body[2] || b[3] < body[1] || b[1] > body[3])) problems.add(`${id}: the body covers its shadow`);
          const q = sunPos(u, v, sunAnchor(state), state.reach, state.swing);
          const s = project(q, view, rect);
          // The disc (radius 52) is never cut by the table. Only the far corner of the range may tuck it under the title a little.
          if (s[0] < rect.x + 60 || s[0] + 52 > rect.x + rect.w || rect.y - (s[1] - 52) > 74 || s[1] > rect.y + rect.h - 60)
            problems.add(`${id}: the sun out of the frame`);
          if (s[0] - 52 < body[2] && s[1] + 52 > body[1] && s[1] - 52 < body[3]) problems.add(`${id}: the disc on the body`);
          const c = sunAnchor(state);
          const t = q[2] - c[2];
          if (Math.hypot(q[0] - c[0] - u * t, q[1] - c[1] - v * t) > 1e-9) problems.add(`${id}: the disc off the ray`);
          const [bu, bv] = sunFromLine(add(q, [1, 2, 3]), add(q, [-2, -4, -6]), sunAnchor(state), state.reach, state.swing);
          if (Math.hypot(bu - u, bv - v) > 1e-9) problems.add(`${id}: the hand gets another sun back`);
        }
      }
    }
    expect([...problems]).toEqual([]);
  });

  it('stands in the plane of the rays at the rest of `line`: the line, its rays and its shadow are one stroke', () => {
    const state = show.timelines[STEPS.findIndex((step) => step.id === 'line')].end;
    const view = viewOf(state);
    const [a, b] = [mix(K.B, K.B1, 0.5), mix(K.D, K.D1, 0.5)];
    const [p, q] = [project(a, view, rect), project(b, view, rect)];
    const off = (x: readonly [number, number]) =>
      Math.abs((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const point of [a, b]) expect(off(project(P(point, state.u, state.v), view, rect))).toBeLessThan(2);
  });

  it('opens the fan wide in the walk of `line` and closes it to one stroke: the walk must not stay near the plane of the rays', () => {
    const index = STEPS.findIndex((step) => step.id === 'line');
    const timeline = show.timelines[index];
    const walk = timeline.segments.find((segment) => 'points' in segment)!;
    const view = viewOf(timeline.end);
    const [a, b] = [mix(K.B, K.B1, 0.5), mix(K.D, K.D1, 0.5)];
    const [p, q] = [project(a, view, rect), project(b, view, rect)];
    // How far from the stroke of the line the shadow of its end stands: the width of the fan on the screen.
    const width = (u: number, v: number) => {
      const [x, y] = project(P(b, u, v), view, rect);
      return Math.abs((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]);
    };
    const seen: number[] = [];
    for (let time = walk.start; time <= walk.end; time += 0.05) {
      const state = stateAt(timeline, time);
      seen.push(width(state.u, state.v));
    }
    // Both sides of the plane: the waypoints lie on opposite sides of it, and the widest is a good part of the stage.
    const side = (u: number, v: number) => dot(cross(sub(b, a), [HOME[0], HOME[1], 1]), [u, v, 1]);
    const [, first, second] = (walk as { readonly points: readonly (readonly [number, number])[] }).points;
    expect(side(...first) * side(...second)).toBeLessThan(0);
    expect(Math.max(...seen)).toBeGreaterThan(FAN_WIDE);
    expect(width(timeline.end.u, timeline.end.v)).toBeLessThan(2);
  });

  it('keeps the base view for the sun at rest in part 1 and for `len`, and leaves the views of the middle behind it', () => {
    const viewAt = (id: string) => viewOf(show.timelines[STEPS.findIndex((step) => step.id === id)].end);
    expect(viewAt('rays')).toEqual(viewOf(stateWith({})));
    expect(viewAt('len')).toEqual(viewOf(stateWith({ close: 1 })));
    for (const id of ['ang', 'line', 'ratio']) expect(viewAt(id)).not.toEqual(viewAt('len'));
    // The answer of `par` lies on the sheet, so its rest is the view of the drawing.
    expect(viewAt('par')).toEqual(viewAt('len'));
    const after = STEPS.findIndex((step) => step.id === 'ratio') + 1;
    for (const timeline of show.timelines.slice(after)) {
      for (const key of ['level', 'fan', 'ribbons', 'ladder', 'swing']) expect(timeline.end[key]).toBe(0);
    }
  });
});

/** What must stand still, as pixels of the frame, and how many vertices of a visible shadow lie off the sheet. */
function worldAt(state: State, rect: Rect): { readonly pixels: Readonly<Record<string, readonly [number, number]>>; readonly off: number } {
  const frame = frameOf(state, PALETTES.dark);
  const view = viewOf(state);
  const pixels: Record<string, readonly [number, number]> = {};
  const corners: readonly Vec[] = [
    [PAGE.x0, PAGE.y0, 0],
    [PAGE.x1, PAGE.y0, 0],
    [PAGE.x1, PAGE.y1, 0],
    [PAGE.x0, PAGE.y1, 0],
  ];
  corners.forEach((corner, i) => {
    pixels[`sheet${i}`] = project(corner, view, rect);
  });
  if (state.cube > 0.01) for (const name of CUBE_NAMES) pixels[`cube.${name}`] = project(frame.points[name], view, rect);
  if (state.pyr > 0.01) for (const name of ['A', 'B', 'C', 'S']) pixels[`pyr.${name}`] = project(frame.points[name], view, rect);
  const cast = state.lit > 0.02 ? [...(state.wire > 0.02 ? CUBE_NAMES : []), ...(state.pyrSh > 0.02 ? ['A', 'B', 'C', 'S'] : [])] : [];
  const off = cast.filter((name) => {
    const p = frame.points[`${name}'`];
    return !p || p[0] < PAGE.x0 || p[0] > PAGE.x1 || p[1] < PAGE.y0 || p[1] > PAGE.y1;
  }).length;
  return { pixels, off };
}

/** Pixels. */
const STILL = 0.01;

describe('the trace of `line` at its rest', () => {
  it.each([
    [1920, 1080],
    [1024, 768],
  ])('runs through the three marks, long and on the page and the stage, at every sun of the hand, on %i x %i', (width, height) => {
    const rect = stageRect(width, height);
    const rest = show.timelines[STEPS.findIndex((step) => step.id === 'line')].end;
    const view = viewOf(rest, rect);
    const range = rangeOf('line');
    const page = [PAGE.y0, PAGE.y1].map((y) => project([PAGE.x0, y, 0], view, rect)[1]);
    const tall = Math.abs(page[1] - page[0]);
    const problems = new Set<string>();
    for (let u = range.u0; u <= range.u1 + 1e-9; u += STEP) {
      for (let v = range.v0; v <= range.v1 + 1e-9; v += STEP) {
        const [su, sv] = snapSun('line', u, v);
        const frame = frameOf({ ...rest, u: su, v: sv }, PALETTES.dark);
        const at = `(${su.toFixed(2)}, ${sv.toFixed(2)})`;
        const lines = frame.ink.filter((stroke) => stroke.w === PAR_LINE);
        if (lines.length !== 1) {
          problems.add(`${lines.length} lines at ${at}`);
          continue;
        }
        const [{ a, b }] = lines;
        const marks = frame.ink.filter((stroke) => stroke.a === stroke.b);
        if (marks.length !== 3 || marks.some((mark) => !collinear(a, b, mark.a))) problems.add(`off the marks at ${at}`);
        for (const end of [a, b])
          if (end[0] < PAGE.x0 || end[0] > PAGE.x1 || end[1] < PAGE.y0 || end[1] > PAGE.y1) problems.add('off the page');
        const [p, q] = [project(a, view, rect), project(b, view, rect)];
        for (const [x, y] of [p, q])
          if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) problems.add('off the stage');
        // Much longer than the shadow of the segment, which is a dash of about 60 px at 1024 x 768.
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.35 * tall) problems.add(`short at ${at}`);
      }
    }
    expect([...problems]).toEqual([]);
  });
});

describe('the traces of `par` at its rest', () => {
  it.each([
    [1920, 1080],
    [1366, 768],
    [1024, 768],
  ])(
    'stay long, parallel on the screen and apart, well inside the page and on the stage, at every sun of the hand, on %i x %i',
    (width, height) => {
      const rect = stageRect(width, height);
      const rest = show.timelines[STEPS.findIndex((step) => step.id === 'par')].end;
      const view = viewOf(rest, rect);
      const range = rangeOf('par');
      const page = [PAGE.y0, PAGE.y1].map((y) => project([PAGE.x0, y, 0], view, rect)[1]);
      const tall = Math.abs(page[1] - page[0]);
      const problems = new Set<string>();
      for (let u = range.u0; u <= range.u1 + 1e-9; u += STEP) {
        for (let v = range.v0; v <= range.v1 + 1e-9; v += STEP) {
          const [su, sv] = snapSun('par', u, v);
          const frame = frameOf({ ...rest, u: su, v: sv }, PALETTES.dark);
          const lines = frame.ink.filter((stroke) => stroke.w === PAR_LINE);
          if (lines.length !== 4) problems.add(`${lines.length} lines at (${su.toFixed(2)}, ${sv.toFixed(2)})`);
          // The traces themselves stand well inside the page, clear of its corners.
          for (const [a, b] of DEPTH) {
            for (const p of [P(K[a], su, sv), P(K[b], su, sv)]) {
              if (Math.min(p[0] - PAGE.x0, PAGE.x1 - p[0], p[1] - PAGE.y0, PAGE.y1 - p[1]) < 0.5)
                problems.add(`a trace near the edge at (${su.toFixed(2)}, ${sv.toFixed(2)})`);
            }
          }
          const merged = caption('par', su, sv)!.key === 'par.merge';
          const onScreen = lines.map((line) => [project(line.a, view, rect), project(line.b, view, rect)] as const);
          const angle = ([p, q]: (typeof onScreen)[number]) => Math.atan2(q[1] - p[1], q[0] - p[0]);
          for (const line of lines) {
            for (const end of [line.a, line.b])
              if (end[0] < PAGE.x0 || end[0] > PAGE.x1 || end[1] < PAGE.y0 || end[1] > PAGE.y1) problems.add('off the page');
          }
          // Every line long enough to be compared by eye: a good part of the height of the page on the screen.
          if (onScreen.some(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.35 * tall))
            problems.add(`short at (${su.toFixed(2)}, ${sv.toFixed(2)})`);
          for (const [p, q] of onScreen) {
            for (const [x, y] of [p, q])
              if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) problems.add('off the stage');
          }
          for (const line of onScreen) {
            const turn = Math.abs(Math.sin(angle(line) - angle(onScreen[0])));
            if (turn > Math.sin((0.5 * Math.PI) / 180)) problems.add(`not parallel at (${su.toFixed(2)}, ${sv.toFixed(2)})`);
          }
          // Clearly apart on the screen, a few widths of a line, unless the caption says that edges have merged.
          if (!merged) {
            const [p, q] = onScreen[0];
            const n = [-(q[1] - p[1]), q[0] - p[0]];
            const l = Math.hypot(n[0], n[1]);
            const offsets = onScreen.map(([a]) => (n[0] * (a[0] - p[0]) + n[1] * (a[1] - p[1])) / l).sort((x, y) => x - y);
            if (offsets.slice(1).some((x, i) => x - offsets[i] < 0.022 * tall))
              problems.add(`too close on the screen at (${su.toFixed(2)}, ${sv.toFixed(2)})`);
          }
        }
      }
      expect([...problems]).toEqual([]);
    },
  );
});

describe('the sun in the hand, over its whole range', () => {
  /** How far a shadow moves when the hand moves one pixel, in the worst direction and at the worst vertex. */
  const lever = (id: string, u: number, v: number) => {
    const rect = stageRect(1920, 1080);
    const state = show.timelines[STEPS.findIndex((step) => step.id === id)].end;
    const view = viewOf({ ...state, u, v });
    const disc = (p: number, q: number) => project(sunPos(p, q, sunAnchor(state), state.reach, state.swing), view, rect);
    const e = 1e-5;
    const [ax, ay] = disc(u, v);
    const [bx, by] = disc(u + e, v);
    const [cx, cy] = disc(u, v + e);
    const [ux, uy, vx, vy] = [(bx - ax) / e, (by - ay) / e, (cx - ax) / e, (cy - ay) / e];
    const det = ux * vy - uy * vx;
    let worst = 0;
    for (const name of CUBE_NAMES) {
      const at = (p: number, q: number) => project(P(K[name], p, q), view, rect);
      const [sx, sy] = at(u, v);
      const [tx, ty] = at(u + e, v);
      const [wx, wy] = at(u, v + e);
      for (let turn = 0; turn < 16; turn++) {
        const [hx, hy] = [Math.cos((turn * Math.PI) / 8), Math.sin((turn * Math.PI) / 8)];
        const du = (vy * hx - vx * hy) / det;
        const dv = (ux * hy - uy * hx) / det;
        worst = Math.max(worst, Math.hypot(((tx - sx) / e) * du + ((wx - sx) / e) * dv, ((ty - sy) / e) * du + ((wy - sy) / e) * dv));
      }
    }
    return worst;
  };

  it.each(dragSteps)('does not make the shadow jump when the hand moves one pixel, in %s', (id) => {
    const range = rangeOf(id);
    // The first frame of a step of one pixel is the largest move it makes, and it is the one the eye would catch.
    const [frame] = follow([0, 0], [1, 0], 1 / 60, 1080);
    for (let u = range.u0; u <= range.u1; u += STEP * 2) {
      for (let v = range.v0; v <= range.v1; v += STEP * 2) expect(lever(id, u, v) * frame).toBeLessThan(1.25);
    }
  });
});

describe('the letters of the drawing', () => {
  it('stay on the paper at every sun of the hand', () => {
    const rect = stageRect(1920, 1080);
    const view = viewOf(show.timelines[STEPS.findIndex((step) => step.id === 'edges')].end);
    const corners = (
      [
        [PAGE.x0, PAGE.y0, 0],
        [PAGE.x0, PAGE.y1, 0],
        [PAGE.x1, PAGE.y1, 0],
        [PAGE.x1, PAGE.y0, 0],
      ] as const
    ).map((p) => project(p, view, rect));
    // Half a letter from the edge, on the inner side of every side of the image of the sheet.
    const onPaper = (q: readonly [number, number]) =>
      corners.every((a, i) => {
        const b = corners[(i + 1) % 4];
        return ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) > 20;
      });
    const range = rangeOf('edges');
    const off = new Set<string>();
    for (let u = range.u0; u <= range.u1 + 1e-9; u += STEP) {
      for (let v = range.v0; v <= range.v1 + 1e-9; v += STEP) {
        const middle = project(P(PY.O, u, v), view, rect);
        for (const name of ['A', 'B', 'C', 'M', 'N', 'O', 'S'] as const) {
          if (!onPaper(letterAt(name, project(P(PY[name], u, v), view, rect), middle, 1))) off.add(name);
        }
      }
    }
    expect([...off]).toEqual([]);
  });
});

describe('the sun under a hand that goes anywhere', () => {
  const rect = stageRect(1920, 1080);
  const handOf = (id: string) => {
    const state = show.timelines[STEPS.findIndex((step) => step.id === id)].end;
    const view = viewOf(state);
    const f = (view.fov * Math.PI) / 180;
    const d: Vec = [Math.sin(view.az) * Math.cos(view.el), Math.sin(view.el), Math.cos(view.az) * Math.cos(view.el)];
    const eye = add(view.t, [d[0] * (view.H / Math.tan(f / 2)), d[1] * (view.H / Math.tan(f / 2)), d[2] * (view.H / Math.tan(f / 2))]);
    const r = direction(cross([0, 1, 0], d));
    const up = cross(d, r);
    const lineAt = (x: number, y: number): readonly [Vec, Vec] => {
      const [p, q] = [(x - rect.x - rect.w / 2) / (rect.h / 2), -(y - rect.y - rect.h / 2) / (rect.h / 2)].map((n) => n * Math.tan(f / 2));
      return [eye, add(eye, add(scale(d, -1), add(scale(r, p), scale(up, q))))];
    };
    const range = rangeOf(id);
    const sun = (x: number, y: number) =>
      sunFromHand(x, y, range, state.reach, state.swing, lineAt, (p) => project(p, view, rect), sunAnchor(state));
    const disc = (u: number, v: number) => project(sunPos(u, v, sunAnchor(state), state.reach, state.swing), view, rect);
    return { range, sun, disc };
  };
  const FAR = 3000;
  const apart = (p: readonly [number, number], q: readonly [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);

  it.each(dragSteps)('stays in the range and never jumps, wherever the hand goes, in %s', (id) => {
    const { range, sun } = handOf(id);
    const [mx, my] = [rect.x + rect.w / 2, rect.y + rect.h / 2];
    for (const line of [0, 200, -200, 500, -500, 2000, -2000]) {
      for (const along of [
        (k: number) => [mx + k, my + line],
        (k: number) => [mx + line, my + k],
        (k: number) => [mx + k, my + k * 0.6 + line],
      ]) {
        let last: readonly [number, number] | null = null;
        for (let k = -FAR; k <= FAR; k += 1) {
          const [x, y] = along(k);
          const [u, v] = sun(x, y);
          expect(Number.isFinite(u) && Number.isFinite(v) && u >= range.u0 && u <= range.u1 && v >= range.v0 && v <= range.v1).toBe(true);
          // One pixel of the hand. At the worst place of the range a pixel is worth about 0.005.
          if (last) expect(Math.hypot(u - last[0], v - last[1])).toBeLessThan(0.012);
          last = [u, v];
        }
      }
    }
  });

  it.each(dragSteps)('moves only on the axis the hand still moves on past a limit, in %s', (id) => {
    const { range, sun, disc } = handOf(id);
    const [right] = disc(range.u1, range.v0);
    const [left] = disc(range.u0, range.v0);
    for (const y of [300, 450, 600, 800]) {
      const held = sun(right + 20, y);
      const heldLeft = sun(left - 20, y);
      for (let k = 20; k < FAR; k += 13) {
        expect(apart(sun(right + k, y), held)).toBeLessThan(1e-6);
        expect(apart(sun(left - k, y), heldLeft)).toBeLessThan(1e-6);
      }
    }
    for (const u of [range.u0 + 0.05, (range.u0 + range.u1) / 2, range.u1 - 0.05]) {
      for (const [v, way] of [
        [range.v1, -1],
        [range.v0, 1],
      ] as const) {
        const [x, y] = disc(u, v);
        const held = sun(x, y + way * 20);
        expect(held[0]).toBeCloseTo(u, 3);
        expect(held[1]).toBeCloseTo(v, 3);
        for (let k = 20; k < FAR; k += 13) expect(apart(sun(x, y + way * k), held)).toBeLessThan(1e-6);
      }
    }
  });

  it('gets back the sun it was given, and has room across the screen to be steered', () => {
    const { range, sun, disc } = handOf('rays');
    for (let u = range.u0; u <= range.u1; u += STEP * 4) {
      for (let v = range.v0; v <= range.v1; v += STEP * 4) {
        const [p, q] = sun(...disc(u, v));
        expect(Math.hypot(p - u, q - v)).toBeLessThan(1e-4);
      }
    }
    expect(disc(range.u1, 0)[0] - disc(range.u0, 0)[0]).toBeGreaterThan(110);
  });
});

describe('the frame on a screen of any shape', () => {
  const rest = (id: string) => show.timelines[STEPS.findIndex((step) => step.id === id)].end;

  it.each([
    [1024, 768],
    [1400, 1050],
    [1280, 1024],
    [1280, 800],
    [1920, 1200],
    [1366, 768],
    [1920, 1080],
    [2560, 1080],
  ])(
    'holds the body, its shadow and the disc at every sun of the hand, and the whole sheet in the main view, close or not, on %i x %i',
    (width, height) => {
      const rect = stageRect(width, height);
      const within = ([x, y]: readonly [number, number], margin = 0) =>
        x - margin >= rect.x && x + margin <= rect.x + rect.w && y - margin >= rect.y - 74 * rect.k && y + margin <= rect.y + rect.h;
      for (const id of dragSteps) {
        const state = rest(id);
        const view = viewOf(state, rect);
        const body = id === 'edges' ? [PY.A, PY.B, PY.C, PY.S] : Object.values(K);
        const corners: readonly Vec[] = [
          [PAGE.x0, PAGE.y0, 0],
          [PAGE.x1, PAGE.y0, 0],
          [PAGE.x1, PAGE.y1, 0],
          [PAGE.x0, PAGE.y1, 0],
        ];
        for (const p of body) expect(within(project(p, view, rect))).toBe(true);
        // Strictly inside the stage, with no allowance for the band: cut by a few pixels the sheet reads as a sheet of another shape.
        // The high close view goes in on the drawing, and the views of the ribbons and the ladder on what stands before the sheet: they let
        // it run under the bands on purpose, by far more than a few pixels.
        if (state.high === 0 && state.ribbons === 0 && state.ladder === 0) {
          for (const p of corners) {
            const [x, y] = project(p, view, rect);
            expect(x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h).toBe(true);
          }
        }
        const range = rangeOf(id);
        for (const u of [range.u0, range.u1]) {
          for (const v of [range.v0, range.v1]) {
            expect(within(project(sunPos(u, v, sunAnchor(state), state.reach, state.swing), view, rect), 52 * rect.k)).toBe(true);
            for (const p of id === 'ratio' ? [K.B, K.C1] : body) expect(within(project(P(p, u, v), view, rect))).toBe(true);
          }
        }
      }
    },
  );

  it.each([
    [1024, 768],
    [1280, 1024],
    [1400, 1050],
    [1920, 1080],
  ])(
    'never has the disc under the table, at any moment of the show, and the camera does not care for the table, on %i x %i',
    (width, height) => {
      const rect = stageRect(width, height);
      show.timelines.forEach((timeline, index) => {
        for (let time = 0; time <= timeline.duration; time += 0.1) {
          const state = stateAt(timeline, time);
          const view = viewOf(state, rect);
          expect(viewOf({ ...state, table: 1 - state.table }, rect)).toEqual(view);
          if (state.table === 0 || state.sunVis < 0.05) continue;
          const [x] = project(discAt(state), view, rect);
          expect(x + 52 * rect.k, `${STEPS[index].id} at ${time}`).toBeLessThanOrEqual(rect.x + rect.w);
        }
      });
    },
  );

  it('does not move the picture of a 16:9 screen', () => {
    const rect = stageRect(1920, 1080);
    expect(rect).toEqual({ x: 0, y: 208, w: 1500, h: 776, k: 1 });
    expect(viewOf(rest('len'), rect)).toEqual(viewOf(rest('len')));
  });
});

describe('the light along the long diagonal in `hex`', () => {
  const timeline = show.timelines[STEPS.findIndex((step) => step.id === 'hex')];
  const said = timeline.answers.find((answer) => answer.text === 'Теперь свет идёт вдоль этой диагонали.')!;
  const walks = timeline.segments.filter((segment) => 'points' in segment);
  const onLine = (a: Vec, b: Vec, p: Vec) => length(cross(sub(b, a), sub(p, a))) < 1e-9 * length(sub(b, a));
  const rayOf = (state: State) => {
    const frame = frameOf(state, PALETTES.dark);
    // Nothing else in the step draws a ribbon: the two are the ray above the diagonal and the ray from it to the sheet.
    expect(frame.ribbons).toHaveLength(2);
    return { frame, from: frame.ribbons[0].a, near: frame.ribbons[0].b, to: frame.ribbons[1].b };
  };

  it('says so only once the sun has stopped, and the ray stands there while it is said', () => {
    for (const walk of walks) expect(walk.end).toBeLessThanOrEqual(said.time + 1e-9);
    expect(stateAt(timeline, said.time).diagRay).toBe(1);
  });

  it('runs one ray from the middle of the disc through the whole red diagonal to its shadow, which is a point', () => {
    for (let time = said.time; time <= timeline.duration; time += 0.05) {
      const state = stateAt(timeline, time);
      if (state.diagRay < 0.01) continue;
      const { frame, from, near: end, to } = rayOf(state);
      const [d, b1] = [frame.points.D, frame.points.B1];
      for (const p of [from, end, to]) expect(onLine(d, b1, p)).toBe(true);
      expect(length(sub(from, discAt(state)))).toBeLessThan(1e-9);
      expect(length(sub(to, frame.points["D'"]))).toBeLessThan(1e-9);
      expect(length(sub(to, frame.points["B1'"]))).toBeLessThan(1e-9);
    }
  });

  it('leaves the diagonal before the sun walks, landing on one end of its shadow, so that the walk is seen to turn the light onto it', () => {
    const state = stateAt(timeline, walks.at(-1)!.start);
    expect(state.diagRay).toBe(1);
    const { frame, near: end, to } = rayOf(state);
    const far = end === frame.points.D ? frame.points.B1 : frame.points.D;
    expect(degrees(sub(far, end), sub(to, end))).toBeGreaterThan(10);
    expect([frame.points["D'"], frame.points["B1'"]].some((p) => length(sub(p, to)) < 1e-9)).toBe(true);
  });

  it('sends the name of its row from a vertex of the hexagon, right of the label of the point, so it never crosses the label or its leader', () => {
    const rest = timeline.end;
    const { points, chips } = frameOf(rest, PALETTES.dark);
    const tag = chips.find((chip) => chip.text === 'точка')!;
    const outline = (['A', 'A1', 'D1', 'C1', 'C', 'B'] as const).map((name) => points[`${name}'`]);
    expect(outline.some((p) => length(sub(p, points.hexAt)) < 1e-9)).toBe(true);
    // The table is on the right and a flying name only moves right of where it starts, its words hanging to the right of that point.
    for (const [w, h] of [
      [1920, 1080],
      [1024, 768],
    ]) {
      const rect = stageRect(w, h);
      const view = viewOf(rest, rect);
      const x = (p: Vec) => project(p, view, rect)[0];
      // The half width of the label at 1080, with room to spare.
      expect(x(points.hexAt)).toBeGreaterThan(Math.max(x(tag.at), x(points["B1'"])) + 60 * rect.k);
    }
  });
});

describe('the dashes of `dash`', () => {
  const timeline = show.timelines[STEPS.findIndex((step) => step.id === 'dash')];
  /** The three hidden edges as drawn: each dashed stroke, and the solid one laid over it until its beat. */
  const hiddenOf = (state: State) => {
    const { ink } = frameOf(state, PALETTES.dark);
    return ink.flatMap((stroke, i) => {
      if (!stroke.dash) return [];
      const over = ink[i + 1] && !ink[i + 1].dash && ink[i + 1].a === stroke.a ? ink[i + 1] : null;
      return [{ alpha: stroke.alpha, look: [stroke.alpha, over?.alpha ?? 0, over ? length(sub(over.b, over.a)) : 0] }];
    });
  };
  const times = Array.from({ length: Math.floor(timeline.duration * 240) + 1 }, (_, i) => i / 240);

  it('sinks the three edges behind the face in front while the two readings play over the cube', () => {
    const plateau = (key: 'faceA' | 'faceB') => times.find((time) => stateAt(timeline, time)[key] === 1)!;
    const A = stateAt(timeline, plateau('faceA'));
    const hidden = hiddenOf(A);
    expect(hidden).toHaveLength(3);
    for (const edge of hidden) expect(edge.alpha).toBeLessThan(0.5 * A.ink);
    // With the other face in front the edges at D are in front, and keep their strength.
    const B = stateAt(timeline, plateau('faceB'));
    for (const edge of hiddenOf(B)) expect(edge.alpha).toBe(B.ink);
  });

  it('turns each hidden edge into dashes in its own beat, at full strength once the cube is in the sheet', () => {
    const after = times.filter((time) => stateAt(timeline, time).slide > 0);
    /** When each edge changes: the first and the last frame. */
    const span: [number, number][] = [];
    let previous = hiddenOf(stateAt(timeline, after[0]));
    for (const time of after) {
      const state = stateAt(timeline, time);
      const now = hiddenOf(state);
      expect(now).toHaveLength(3);
      for (const edge of now) expect(edge.alpha).toBe(state.ink);
      now.forEach((edge, k) => {
        if (edge.look.every((x, j) => Math.abs(x - previous[k].look[j]) < 1e-9)) return;
        span[k] = [span[k]?.[0] ?? time, time];
      });
      previous = now;
    }
    // Three beats one after another: no two edges change in the same stretch of time.
    const beats = span.filter(Boolean).sort((p, q) => p[0] - q[0]);
    expect(beats).toHaveLength(3);
    for (let k = 1; k < 3; k++) expect(beats[k][0]).toBeGreaterThan(beats[k - 1][1] + 0.3);
  });
});

describe('the second sun', () => {
  const start = show.timelines[STEPS.findIndex((step) => step.id === 'rays')].end;
  const end = compile(topic.branches.twoSuns.actions, start).end;
  const moved = (p: Vec): Vec => [p[0] + end.offX, p[1] + end.offY, p[2]];
  const first = CUBE_NAMES.map((name) => P(K[name], start.u, start.v));
  const second = CUBE_NAMES.map((name) => P(moved(K[name]), end.u, end.v));

  it('gives the very same shadow, as the answer says', () => {
    for (const q of second) expect(first.some((p) => length(sub(p, q)) < 1e-9)).toBe(true);
    for (const p of first) expect(second.some((q) => length(sub(p, q)) < 1e-9)).toBe(true);
  });

  it('puts the other square of the drawing in front', () => {
    const front = (cube: readonly Vec[]) => CUBE_NAMES.map((_, i) => i).filter((i) => cube[i][2] === Math.min(...cube.map((p) => p[2])));
    const shadows = (list: readonly Vec[], u: number, v: number) => list.map((p) => P(p, u, v));
    const cube = CUBE_NAMES.map((name) => K[name]);
    const near = front(cube);
    const [was, now] = [
      shadows(
        near.map((i) => cube[i]),
        start.u,
        start.v,
      ),
      shadows(
        near.map((i) => moved(cube[i])),
        end.u,
        end.v,
      ),
    ];
    for (const p of was) expect(now.every((q) => length(sub(p, q)) > 0.1)).toBe(true);
  });
});

describe('the world', () => {
  const rect = stageRect(1920, 1080);

  const walk = (timeline: Timeline, fps: number) => {
    const frames = Array.from({ length: Math.floor(timeline.duration * fps) + 1 }, (_, i) => i / fps);
    return [...frames, timeline.duration].map((time) => ({ time, ...worldAt(stateAt(timeline, time), rect) }));
  };

  describe.each(STEPS.map((step, index) => [step.id, index] as const))('in %s', (_id, index) => {
    const timeline = show.timelines[index];

    it.each([30, 60, 240])('stands still outside its declared moves at %i frames a second', (fps) => {
      const seen = walk(timeline, fps);
      let largest = 0;
      for (let k = 1; k < seen.length; k++) {
        const [a, b] = [seen[k - 1], seen[k]];
        if (timeline.moves.some(([from, to]) => a.time < to + 1e-6 && b.time > from - 1e-6)) continue;
        for (const [key, q] of Object.entries(b.pixels)) {
          const p = a.pixels[key];
          if (p) largest = Math.max(largest, Math.hypot(q[0] - p[0], q[1] - p[1]));
        }
      }
      expect(largest).toBeLessThanOrEqual(STILL);
    });

    it('never drops a shadow off the sheet', () => {
      expect(walk(timeline, 60).filter((frame) => frame.off > 0)).toEqual([]);
    });
  });

  it('is not moved by the hand: a sun left anywhere moves only the shadows', () => {
    const index = STEPS.findIndex((step) => step.id === 'ang');
    const rest = show.timelines[index].end;
    const before = worldAt(rest, rect).pixels;
    const range = rangeOf('ang');
    for (let u = range.u0; u <= range.u1; u += STEP * 4) {
      for (let v = range.v0; v <= range.v1; v += STEP * 4) {
        expect(worldAt({ ...rest, u, v }, rect).pixels).toEqual(before);
      }
    }
  });
});

describe('the frame as a function', () => {
  const sampled = (timeline: Timeline) => Array.from({ length: 41 }, (_, i) => stateAt(timeline, (timeline.duration * i) / 40));

  it('is the same picture whenever it is asked for, and nothing in it is not a number', () => {
    const finite = (value: unknown): boolean => {
      if (typeof value === 'number') return Number.isFinite(value);
      if (Array.isArray(value)) return value.every(finite);
      if (value && typeof value === 'object') return Object.values(value).every(finite);
      return true;
    };
    for (const timeline of show.timelines) {
      for (const state of sampled(timeline)) {
        const frame = frameOf(state, PALETTES.dark);
        const { shadowOf: _first, ...numbers } = frame;
        const { shadowOf: _second, ...again } = frameOf(state, PALETTES.dark);
        expect(again).toEqual(numbers);
        expect(finite(numbers)).toBe(true);
      }
    }
  });

  it('keeps the plain rods in the order of the edges under every sun: the copper lays the joints of a rod by its index once', () => {
    const inOrder = (state: State) => {
      const { rods, points } = frameOf(state, PALETTES.dark);
      const plain = rods.filter((rod) => rod.plain === 'cube');
      if (plain.length) expect(plain.map((rod) => [rod.a, rod.b])).toEqual(CUBE_E.map(([a, b]) => [points[a], points[b]]));
    };
    for (const timeline of show.timelines) sampled(timeline).forEach(inOrder);
    for (let u = 0.05; u <= 0.7; u += STEP * 2) {
      for (let v = 0.05; v <= 0.5; v += STEP * 2) inOrder({ ...show.timelines[0].end, u, v });
    }
  });

  it('dashes exactly the three edges the solid hides from the sun, by the rule of the product', () => {
    const state = { ...show.timelines[0].end, u: HOME[0], v: HOME[1] };
    const dashed = frameOf(state, PALETTES.dark).ink.filter((stroke) => stroke.dash);
    expect(dashed).toHaveLength(3);
    const hidden = K.D;
    for (const stroke of dashed) {
      const ends = [stroke.a, stroke.b];
      expect(ends.some((end) => length(sub(end, P(hidden, HOME[0], HOME[1]))) < 1e-9)).toBe(true);
    }
  });

  it('dashes the same way under every sun of the range, three edges at one vertex', () => {
    for (let u = 0.05; u <= 0.7; u += STEP * 2) {
      for (let v = 0.05; v <= 0.5; v += STEP * 2) {
        const state = { ...show.timelines[0].end, u, v };
        const strokes = frameOf(state, PALETTES.dark).ink.filter((stroke) => stroke.dash);
        expect(strokes).toHaveLength(3);
      }
    }
  });
});
