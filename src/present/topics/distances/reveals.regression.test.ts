import { describe, expect, it } from 'vitest';
import { dist, dot, sub } from '../../../geometry/vec';
import { compile, stateAt, type State } from '../../engine/timeline';
import { reading } from '../../stage/diagram';
import { viewCamera } from '../../stage/diagramGeometry';
import { frame } from './frame';
import { lower, M, N, trackPair } from './model';
import { BASE, BRANCHES, STEPS } from './story';

let base = BASE;
const route = Object.fromEntries(
  STEPS.map((step) => {
    const timeline = compile(step.actions, base);
    base = timeline.end;
    return [step.id, timeline];
  }),
);

const atHold = (id: string, index = 0) => stateAt(route[id], route[id].holds[index].at);
const labels = (state: State, id: string) =>
  frame(state, id).views.flatMap((v) => v.labels?.filter((l) => (l.opacity ?? 1) > 0).map((l) => l.text) ?? []);

describe('The distance lesson gives the class the evidence before naming the answer', () => {
  it('places S visibly above the whole plane patch during the prediction, without giving away H', () => {
    const s = atHold('plane-foot');
    const scene = frame(s, 'plane-foot').views[0];
    const camera = viewCamera({ x: 0, y: 0, width: 910, height: 560 }, scene);
    const highestCorner = Math.min(...scene.faces![0].points.map((p) => camera.project(p)[1]));
    expect(camera.project([0, 0, 3])[1]).toBeLessThan(highestCorner - 18);
    expect(labels(s, 'plane-foot')).not.toContain('H');
    expect(labels(atHold('outside'), 'outside')).not.toContain('H = E');
  });

  it('keeps SX = 5 and HX = 4 from the first frame of the entire circular sweep', () => {
    for (const [x, y] of [
      [2.4, 3.2],
      [-2, 1],
      [0, 0],
      [0, -3.5],
    ]) {
      const start = { ...route.slope.end, x, y };
      const motion = compile(BRANCHES.circle.actions, start);
      for (let i = 0; i <= 72; i++) {
        const state = stateAt(motion, (i / 72) * motion.duration);
        const picture = frame(state, 'slope');
        const view = picture.views[0];
        const [s, contact] = view.points!.map((p) => p.at);
        expect(dist(contact, s)).toBeCloseTo(5, 10);
        expect(dist(contact, M)).toBeCloseTo(4, 10);
        const trail = view.lines?.find((l) => l.tone === 'teal' && l.points.length > 3);
        if (trail) expect(dist(trail.points.at(-1)!, contact)).toBeCloseTo(0, 10);
      }
      if (x === 2.4) {
        expect(dist(frame(stateAt(motion, 0), 'slope').views[0].points![1].at, [2.4, 3.2, 0])).toBeLessThan(1e-9);
      }
    }
  });

  it('separates the perpendicular to line a from the perpendicular to the lower plane', () => {
    const seek = route.seek;
    const asked = seek.questions[0].time;
    let previous = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= 36; i++) {
      const length = trackPair(stateAt(seek, asked + ((seek.duration - asked) * i) / 36)).length;
      expect(length).toBeLessThanOrEqual(previous + 1e-10);
      previous = length;
    }
    const before = atHold('fixed-q');
    const after = atHold('fixed-q', 1);
    expect([before.t, after.t]).toEqual([5, 5]);
    expect(trackPair(after).squareP).toBe(true);
    expect(labels(after, 'fixed-q')).toContain('T');
    expect(labels(after, 'fixed-q')).not.toContain('Q′');
    const view = frame(after, 'fixed-q').views[0];
    const candidate = view.labels!.find((l) => l.text === 'T')!.at;
    const { p, q } = trackPair(after);
    expect(view.lines!.some((l) => l.dashed && dist(l.points[0], candidate) < 1e-9 && dist(l.points[1], q) < 1e-9)).toBe(true);
    for (let i = -64; i <= 64; i++) {
      const other = lower(i / 10);
      expect(dist(q, other) ** 2).toBeCloseTo(dist(q, p) ** 2 + dist(p, other) ** 2, 10);
      if (i !== 30) expect(dist(q, other)).toBeGreaterThan(dist(q, p));
    }
    expect(frame(after, 'fixed-q').views).toHaveLength(1);
    expect(labels(route['fixed-q'].end, 'fixed-q')).toContain('Q′');
    expect(labels(atHold('one-right'), 'one-right')).not.toContain('Q′');
  });

  it('waits for the class before revealing M, its normal to the plane and N', () => {
    const leavingHand = { ...route['plane-through-a'].start, s: 0, t: 0 };
    expect(frame(leavingHand, 'plane-through-a').rows).toEqual({});
    const prediction = atHold('construct');
    const waiting = frame(prediction, 'construct');
    expect(labels(prediction, 'construct')).toContain('b′');
    expect(labels(prediction, 'construct')).not.toContain('M');
    expect(waiting.views[0].points?.some((p) => (p.opacity ?? 1) > 0 && dist(p.at, M) < 1e-8)).toBe(false);
    expect(waiting.rows?.chosen).toBeUndefined();
    const after = frame(route.construct.end, 'construct');
    expect(labels(route.construct.end, 'construct')).toEqual(expect.arrayContaining(['M', 'N']));
    expect(
      after.views[0].lines?.some(
        (l) => l.tone === 'gold' && !l.dashed && l.points.length === 2 && dist(l.points[0], M) < 1e-8 && dist(l.points[1], N) < 1e-8,
      ),
    ).toBe(true);
    expect(frame(atHold('equal'), 'equal').rows?.identity).toBe('PQ² = MN² + PQ′²');
  });

  it('draws the dimensions of MK and MP separately and projects P onto the actual line b′', () => {
    const branch = compile(BRANCHES.segments.actions, route.equal.end);
    expect(branch.holds).toHaveLength(2);
    const secondHold = stateAt(branch, branch.holds[1].at);
    expect(secondHold.segmentFoot).toBe(1);
    for (let i = 0; i <= 100; i++) {
      const state = stateAt(branch, (branch.duration * i) / 100);
      if (state.segments < 1) continue;
      const { p, foot, s } = trackPair(state);
      const flat = frame(state, 'equal').views[1];
      expect(flat.eye).toEqual([0, 0, 1]);
      const marks = flat.labels?.map((l) => l.text);
      expect(marks).toEqual(expect.arrayContaining(['В плоскости α', 'K', 'T', 'a', 'b′', 'MK = 3']));
      const length = reading(s, 2);
      expect(marks).toContain(length.startsWith('≈') ? `MP ${length}` : `MP = ${length}`);
      const bars = flat.lines!.filter((l) => l.points.length === 2 && l.points[0][1] < 0 && l.points[0][1] === l.points[1][1]);
      expect(bars.map((l) => dist(l.points[0], l.points[1]))).toEqual(expect.arrayContaining([3, s]));
      expect(bars[0].points[0][1]).not.toBe(bars[1].points[0][1]);
      if (state.segmentFoot > 0) {
        const altitude = flat.lines!.find((l) => l.tone === 'gold' && l.points.length === 2)!;
        expect(dist(altitude.points[0], p)).toBeLessThan(1e-9);
        expect(dist(altitude.points[1], foot)).toBeLessThan(1e-9);
        expect(dot(sub(foot, p), [0.6, 0.8, 0])).toBeCloseTo(0, 10);
      }
    }
  });

  it('preserves the foot definition and distinguishes the rectangular centre as soon as they separate', () => {
    const square = atHold('rectangle');
    expect(labels(square, 'rectangle')).toContain('M = O');
    for (const width of [2.9, 3.1, 4.65]) {
      expect(labels({ ...square, width }, 'rectangle')).toEqual(expect.arrayContaining(['M', 'O']));
    }
  });

  it('labels P and Q′ on their own sides for arbitrary hand positions and the constrained endpoint', () => {
    const end = route.minimum.end;
    const ranges = [-4.9, -2, -0.6, 0.05, 0.72, 1.2, 2, 3.9];
    const configurations = ranges.flatMap((s) => ranges.map((t) => ({ ...end, s, t })));
    const constrained = compile(BRANCHES.segments.actions, route.equal.end).end;
    for (const state of [...configurations, constrained]) {
      const picture = frame(state, 'minimum');
      const view = picture.views[0];
      const camera = viewCamera({ x: 0, y: 0, width: 910, height: 560 }, view);
      const { p, foot } = trackPair(state);
      const [px, py] = camera.project(p),
        [fx, fy] = camera.project(foot);
      const pLabel = view.labels!.find((l) => l.text === 'P')!;
      const fLabel = view.labels!.find((l) => l.text === 'Q′')!;
      expect(pLabel.at).toEqual(p);
      expect(fLabel.at).toEqual(foot);
      expect((px - fx) * pLabel.offset![0] + (py - fy) * pLabel.offset![1]).toBeGreaterThan(0);
      expect((px - fx) * fLabel.offset![0] + (py - fy) * fLabel.offset![1]).toBeLessThan(0);
    }
    expect(frame(constrained, 'equal').rows?.height).toEqual({ source: '{{0}} см', values: [reading(3, 2)] });
  });
});
