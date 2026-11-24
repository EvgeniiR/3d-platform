import { describe, expect, it } from 'vitest';
import { add, dist, dot, scale, sub, type Vec } from '../../../geometry/vec';
import { compile, stateAt, type State } from '../../engine/timeline';
import { reading, type DiagramFrame, type DiagramHand, type DiagramText } from '../../stage/diagram';
import { RAIL } from './auxiliary';
import { frame } from './frame';
import {
  auxiliaryPlane,
  boxModel,
  faceModel,
  HEIGHT,
  lower,
  M,
  pointModel,
  project,
  projectedWitness,
  TILTED_PLANE,
  trackPair,
  UPPER,
  upper,
} from './model';
import { BASE, BRANCHES, STEPS } from './story';

const span = (lo: number, hi: number, intervals: number) =>
  Array.from({ length: intervals + 1 }, (_, i) => lo + ((hi - lo) * i) / intervals);

function hand(delta: number, position: Vec = [0, 0, 0]): DiagramHand {
  return { dx: 0, dy: 0, along: () => 0, deltaAlong: () => delta, onPlane: () => position };
}

const ends: Record<string, State> = {};
let rest = BASE;
for (const step of STEPS) {
  rest = compile(step.actions, step.entry ?? rest).end;
  ends[step.id] = rest;
}

function shown(picture: DiagramFrame, id: string): string | undefined {
  const value: DiagramText | undefined = picture.rows?.[id];
  return typeof value === 'object' ? String(value.values[0]) : value;
}

function isSegment(picture: DiagramFrame, a: Vec, b: Vec): boolean {
  return (
    picture.views[0].lines?.some(
      (line) => line.points.length === 2 && (line.opacity ?? 1) > 0 && dist(line.points[0], a) < 1e-8 && dist(line.points[1], b) < 1e-8,
    ) ?? false
  );
}

describe('Distance constructions over their draggable domains', () => {
  it('matches the independent distance formula and marks exactly perpendicular endpoints', () => {
    for (const s of span(-5.5, 5.5, 40)) {
      for (const t of [...span(-5.5, 5.5, 42), 0.6 * s, s / 0.6]) {
        const pair = trackPair({ ...BASE, s, t });
        expect(pair.length ** 2).toBeCloseTo(9 + (s - 0.6 * t) ** 2 + (0.8 * t) ** 2, 10);
        expect(pair.shadow ** 2).toBeCloseTo(pair.length ** 2 - 9, 10);
        expect(pair.squareP).toBe(Math.abs(s - 0.6 * t) < 1e-10);
        expect(pair.squareQ).toBe(Math.abs(t - 0.6 * s) < 1e-10);
        expect(pair.squareP && pair.squareQ).toBe(s === 0 && t === 0);
      }
    }
  });

  it('renders both grips on their own lines and preserves the other endpoint when a hand settles', () => {
    const initial = ends.seek;
    const grips = frame(initial, 'seek').views[0].handles!;
    const first = grips[0].move(hand(0.82), initial);
    const second = grips[1].move(hand(-0.64), { ...initial, ...first });
    expect(Object.keys(first)).toEqual(['s']);
    expect(Object.keys(second)).toEqual(['t']);
    const moved = { ...initial, ...first, ...second };
    const drawn = frame(moved, 'seek');
    const pair = trackPair(moved);
    expect(drawn.views[0].handles!.map((h) => h.at)).toEqual([pair.p, pair.q]);
    expect(isSegment(drawn, pair.p, pair.q)).toBe(true);
    expect(grips[1].settle!(moved).held).toEqual({ s: first.s, t: second.t });
    expect(drawn.views[0].faces?.map((f) => new Set(f.points.map((p) => p[2])).size)).toEqual([1, 1]);
    expect(drawn.views[0].faces?.map((f) => f.points[0][2])).toEqual([0, 3]);
  });

  it('shows a 3–4–5 counterexample, then lets a single grip reach the unique common perpendicular', () => {
    const fixed = ends['fixed-q'];
    const fixedPicture = frame(fixed, 'fixed-q');
    expect(trackPair(fixed)).toMatchObject({ squareP: true, squareQ: false, length: 5, shadow: 4 });
    expect(shown(fixedPicture, 'chosen')).toBe(reading(5, 2));
    expect(shown(fixedPicture, 'shadow')).toBe(reading(4, 2));
    const locked = ends['one-right'];
    const [grip, absent] = frame(locked, 'one-right').views[0].handles!;
    expect(absent).toBeUndefined();
    for (const t of span(-5.4, 5.4, 50)) {
      const moved = { ...locked, ...grip.move(hand(t - locked.t), locked) };
      const pair = trackPair(moved);
      const rendered = frame(moved, 'one-right');
      expect(pair.squareP).toBe(true);
      expect(pair.squareQ).toBe(moved.t === 0);
      expect(pair.length ** 2).toBeCloseTo(9 + 0.64 * moved.t ** 2, 10);
      expect(shown(rendered, 'chosen')).toBe(reading(pair.length, 2));
      expect(rendered.views[0].lines?.filter((l) => l.points.length === 3 && (l.tone === 'teal' || l.tone === 'copper')).length).toBe(
        moved.t === 0 ? 2 : 1,
      );
    }
    const snapped = { ...locked, ...grip.move(hand(-locked.t + 0.02), locked) };
    expect(grip.settle!(snapped).held).toEqual({ s: 0, t: 0 });
  });

  it('uses actual orthogonal projections as the plane turns about a', () => {
    for (const angle of span(0, TILTED_PLANE, 50)) {
      const { c, d, cFoot, dFoot, foot, normal, onPlane } = projectedWitness(angle);
      for (const s of span(-5.5, 5.5, 21)) {
        expect(dist(foot(lower(s)), lower(s))).toBeLessThan(1e-12);
        expect(dot(onPlane(s, 4.5), normal)).toBeCloseTo(0, 12);
      }
      expect(dist(c, cFoot) - dist(d, dFoot)).toBeCloseTo(6.8 * UPPER[1] * Math.sin(angle), 12);
      for (const t of span(-5.5, 5.5, 30)) {
        const q = upper(t);
        const projected = foot(q);
        expect(dot(projected, normal)).toBeCloseTo(0, 12);
        expect(dist(sub(q, projected), scale(normal, dot(q, normal)))).toBeLessThan(1e-11);
        if (angle === 0) {
          expect(dist(projected, project(q))).toBeLessThan(1e-12);
          expect(dist(q, projected)).toBe(HEIGHT);
          expect(dist(projected, add(cFoot, scale(UPPER, t + 3.4)))).toBeLessThan(1e-11);
          expect(projected[1] === 0).toBe(t === 0);
        }
      }
    }
  });

  it('translates an intact copy of b to its projection without changing its direction or length', () => {
    const step = STEPS.find((item) => item.id === 'project-b')!;
    const timeline = compile(step.actions, ends['plane-through-a']);
    const vertices = [upper(-RAIL), upper(RAIL)] as const;
    const foot = auxiliaryPlane(0).foot;
    for (const time of span(0, timeline.duration, 95)) {
      const state = stateAt(timeline, time);
      if (state.translation === 0) continue;
      const shift = scale(sub(foot(vertices[0]), vertices[0]), state.translation);
      const [start, end] = vertices.map((point) => add(point, shift));
      const picture = frame(state, 'project-b');
      expect(isSegment(picture, start, end)).toBe(true);
      expect(dist(start, end)).toBeCloseTo(2 * RAIL, 12);
      expect(sub(end, start)).toEqual(sub(vertices[1], vertices[0]));
      expect(start[2]).toBeCloseTo(HEIGHT * (1 - state.translation), 12);
    }
    expect(foot(upper(0))).toEqual(M);
  });

  it('keeps the proof triangle and its readings attached to the independently chosen endpoints', () => {
    for (const s of span(-5.5, 5.5, 12)) {
      for (const t of span(-5.5, 5.5, 12)) {
        const state = { ...ends.minimum, s, t };
        const { p, foot, q, shadow, length } = trackPair(state);
        const picture = frame(state, 'minimum');
        expect(isSegment(picture, p, q)).toBe(true);
        if (shadow > 1e-9) {
          expect(isSegment(picture, q, foot)).toBe(true);
          expect(isSegment(picture, p, foot)).toBe(true);
          expect(dot(sub(q, foot), sub(p, foot))).toBeCloseTo(0, 12);
        }
        expect(shown(picture, 'shadow')).toBe(reading(shadow, 2));
        expect(shown(picture, 'chosen')).toBe(reading(length, 2));
        expect(shown(picture, 'bound')).toBe(reading(3, 2));
        expect(picture.views).toHaveLength(3);
        const [, plan, triangle] = picture.views;
        expect(plan.lines?.flatMap((line) => line.points).every((mark) => mark[2] === 0)).toBe(true);
        expect(plan.lines?.some((line) => dist(line.points[0], p) < 1e-9 && dist(line.points[1], foot) < 1e-9)).toBe(shadow > 1e-9);
        const [vertical, horizontal, hypotenuse] = triangle.lines!.slice(0, 3).map((line) => dist(line.points[0], line.points.at(-1)!));
        expect(vertical).toBeCloseTo(HEIGHT, 12);
        expect(horizontal).toBeCloseTo(shadow, 12);
        expect(hypotenuse).toBeCloseTo(length, 12);
      }
    }
  });

  it('separates the projected line endpoints in both the initial view and the completed proof', () => {
    for (const step of ['open', 'seek', 'fixed-q', 'construct', 'minimum']) {
      const view = frame(ends[step], step).views[0];
      const [ex, ey, ez] = view.eye!;
      // An apparent crossing requires Q - P to be parallel to the eye. The visible rails end at ±6.55.
      const t = (3 * ey) / (0.8 * ez);
      const s = 0.6 * t - (3 * ex) / ez;
      expect(Math.min(Math.abs(s), Math.abs(t))).toBeGreaterThan(6.55);
    }
  });

  it('attains the different constrained minimum at a real endpoint of the finite teal segment', () => {
    const branch = compile(BRANCHES.segments.actions, { ...ends.equal, s: -2.4, t: 3.5 });
    for (const time of span(0, branch.duration, 60)) {
      const state = stateAt(branch, time);
      if (state.segments > 0) {
        expect(state.s).toBeGreaterThanOrEqual(2);
        expect(state.s).toBeLessThanOrEqual(5);
        expect(state.t).toBeGreaterThanOrEqual(-1);
        expect(state.t).toBeLessThanOrEqual(4);
      }
    }
    const search = stateAt(branch, branch.holds[1].at);
    const grip = frame(search, 'equal').views[1].handles![0];
    for (const s of span(-3, 8, 47)) {
      const moved = { ...search, ...grip.move(hand(s - search.s), search) };
      const pair = trackPair(moved);
      expect(pair.s).toBeGreaterThanOrEqual(2);
      expect(pair.s).toBeLessThanOrEqual(5);
      expect(pair.t).toBeCloseTo(0.6 * pair.s, 12);
      expect(dot(sub(pair.foot, pair.p), UPPER)).toBeCloseTo(0, 12);
      expect(pair.shadow).toBeCloseTo(0.8 * pair.s, 12);
      expect(pair.length).toBeGreaterThanOrEqual(17 / 5 - 1e-12);
    }
    const constrained = branch.end;
    const pair = trackPair(constrained);
    expect([pair.s, pair.t]).toEqual([2, 1.2]);
    expect(pair.length).toBeCloseTo(17 / 5, 12);
    expect(pair.shadow).toBeCloseTo(8 / 5, 12);
    const picture = frame(constrained, 'equal');
    expect(shown(picture, 'bound')).toBe(reading(17 / 5, 2));
    expect(picture.views[0].handles).toEqual([]);
    for (const s of span(2, 5, 20)) {
      for (const t of span(-1, 4, 20)) {
        expect(trackPair({ ...BASE, s, t }).length ** 2).toBeCloseTo(9 + (t - 0.6 * s) ** 2 + 0.64 * s ** 2, 11);
        expect(9 + 0.64 * s ** 2).toBeGreaterThanOrEqual((17 / 5) ** 2);
      }
    }
  });

  it('distinguishes a foot in the plane from a nearest point on a closed square, including its boundary', () => {
    const atFoot = frame(ends['plane-foot'], 'plane-foot');
    expect(isSegment(atFoot, [0, 0, 0], [1.65, 0, 0])).toBe(true);
    expect(atFoot.views[0].lines?.some((line) => line.tone === 'gold' && line.points.length === 3)).toBe(true);
    for (const x of [...span(-4.5, 4.5, 45), -2, 2]) {
      const result = faceModel(x);
      expect(result.planeLength).toBe(3);
      expect(result.faceLength ** 2).toBeCloseTo(9 + Math.max(0, Math.abs(x) - 2) ** 2, 11);
      expect(result.outside).toBe(Math.abs(x) > 2);
      const picture = frame({ ...ends.outside, faceX: x }, 'outside');
      expect(shown(picture, 'face')).toBe(reading(result.faceLength, 2));
      for (const y of span(-3.75, 3.75, 16)) {
        const model = pointModel(x, y);
        expect(model.length ** 2).toBeCloseTo(9 + x ** 2 + y ** 2, 11);
      }
    }
    const onSlope = ends.slope;
    const grip = frame(onSlope, 'slope').views[0].handles![0];
    expect(grip.move(hand(0, [0.04, 0.08, 0]), onSlope)).toEqual({ x: 0, y: 0 });
    const circle = compile(BRANCHES.circle.actions, onSlope).end;
    for (const turn of span(0, 1, 25)) {
      const picture = frame({ ...circle, turn }, 'slope');
      expect(shown(picture, 'chosen')).toBe(reading(5, 2));
      expect(shown(picture, 'shadow')).toBe(reading(4, 2));
    }
  });

  it('keeps the cuboid altitude on its diagonal and perpendicular to both given lines for every width', () => {
    for (const width of [...span(1.4, 4.75, 67), 3]) {
      const { d, a1, foot, centre, a, b, length } = boxModel(width);
      const fraction = foot[2] / 3;
      expect(foot[1]).toBeCloseTo((1 - fraction) * width, 11);
      expect(dot(sub(foot, a), sub(a1, d))).toBeCloseTo(0, 11);
      expect(dot(sub(foot, a), sub(b, a))).toBeCloseTo(0, 11);
      expect(length).toBeCloseTo((3 * width) / Math.hypot(3, width), 11);
      expect(dist(centre, foot) < 1e-9).toBe(Math.abs(width - 3) < 1e-9);
      const picture = frame({ ...ends.rectangle, width }, 'rectangle');
      expect(isSegment(picture, a, foot)).toBe(true);
    }
    expect(ends['return-cube'].width).toBe(3);
    expect(shown(frame(ends['return-cube'], 'return-cube'), 'bound')).toBe('3√2/2');
  });
});
