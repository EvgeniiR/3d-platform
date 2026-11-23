import { describe, expect, it } from 'vitest';
import { cross, dist, dot, unit, type Vec } from '../../../geometry/vec';
import { compile, stateAt, wordsAt, type State } from '../../engine/timeline';
import type { DiagramHand, DiagramView } from '../../stage/diagram';
import { viewCamera } from '../../stage/diagramGeometry';
import { angleAt } from '../../fx/geo';
import { anglesFrame } from './frame';
import { book, CUBE, inclination, PYRAMID_HALF_SIDE, SQUARE_CUT } from './model';
import { BASE, BRANCHES, STEPS } from './story';

const rest = new Map<string, State>();
const timelines = STEPS.map((step) => {
  const start = Array.from(rest.values()).at(-1) ?? BASE;
  const timeline = compile(step.actions, start);
  rest.set(step.id, timeline.end);
  return timeline;
});
const restingFrame = (id: string, override: State = {}) => anglesFrame({ ...rest.get(id)!, ...override }, id);
const hand = (point: Vec | null, delta = 0): DiagramHand => ({
  dx: 0,
  dy: 0,
  along: () => delta,
  deltaAlong: () => delta,
  onPlane: () => point,
});

describe('the opening prediction and the reversible angles show', () => {
  it('withholds each numerical surprise until after the teacher releases the prediction', () => {
    const opening = restingFrame('open');
    expect(opening.rows).toEqual({});
    const expected = [
      ['oblique-cut', 'section', 'opening'],
      ['cube-diagonals', '', 'diagonals'],
      ['skew-lines', '', 'skew'],
      ['projection', '', 'inclination'],
      ['pyramid-face', 'edgeBase', 'faceBase'],
    ];
    for (const [id, given, missing] of expected) {
      const index = STEPS.findIndex((step) => step.id === id);
      const timeline = timelines[index];
      const stop = timeline.holds[0].at;
      const held = anglesFrame(stateAt(timeline, stop), id);
      if (given) expect(held.rows?.[given]).toBeDefined();
      expect(held.rows?.[missing]).toBeUndefined();
      expect(wordsAt(timeline, STEPS[index].question, stop).answer).toBeNull();
      expect(restingFrame(id).rows?.[missing]).toBeDefined();
    }
    const first = timelines[STEPS.findIndex((step) => step.id === 'oblique-cut')];
    expect(anglesFrame(stateAt(first, first.holds[0].at), 'oblique-cut').rows).toEqual({ section: '90°' });
    expect(restingFrame('oblique-cut').rows).toEqual({ section: '120°', opening: '120°' });
    expect(restingFrame('book-opening').rows?.planes).toBe('60°');
    expect(restingFrame('cube-diagonals').rows?.diagonals).toBe('60°');
  });

  it('keeps the branch faithful to the hand-set starting frame on its return', () => {
    for (const [id, branch, changes] of [
      ['cube-diagonals', 'flatten-faces', {}],
      ['choose-ray', 'same-radius', { bearing: -143 }],
      ['vertical', 'lay-flat', { elevation: 17 }],
    ] as const) {
      const start: State = { ...rest.get(id)!, ...changes };
      const timeline = compile(BRANCHES[branch].actions, start);
      expect(stateAt(timeline, 0)).toEqual(start);
      expect(anglesFrame(stateAt(timeline, 0), id).rows).toEqual(anglesFrame(start, id).rows);
      const end = stateAt(timeline, timeline.duration);
      const frame = anglesFrame(end, id);
      if (branch === 'flatten-faces') expect(frame.rows?.diagonals).toBe('90°');
      if (branch === 'same-radius') {
        expect(end.equalRadii).toBe(1);
        expect(frame.views[0].labels?.some((label) => label.text === 'Q')).toBe(true);
      }
      if (branch === 'lay-flat') expect(frame.rows?.inclination).toBe('0°');
    }
  });

  it('keeps the skew segments visibly apart and the two pyramid sections in distinct views', () => {
    const skew = restingFrame('skew-lines').views[0];
    const front = skew.lines!.find((l) => l.tone === 'copper')!;
    const rear = skew.lines!.find((l) => l.dashed && l.points[0] === CUBE.D && l.points[1] === CUBE.C)!;
    const eye = unit(skew.eye!)!;
    const right = unit(cross([0, 0, 1], eye))!;
    const up = cross(eye, right);
    const project = (p: Vec) => [dot(p, right), dot(p, up)];
    const [e, b] = front.points.map(project);
    const dx = b[0] - e[0],
      dy = b[1] - e[1];
    // Signed distances on the same side bound the gap along the full rear segment.
    const signedDistances = rear.points.map(project).map(([x, y]) => ((x - e[0]) * dy - (y - e[1]) * dx) / Math.hypot(dx, dy));
    expect(signedDistances[0] * signedDistances[1]).toBeGreaterThan(0);
    expect(Math.min(...signedDistances.map(Math.abs))).toBeGreaterThan(0.55);
    const [, edge, face] = restingFrame('pyramid-face').views;
    expect(edge.radius).toBe(face.radius);
    expect(edge.rect![1] + edge.rect![3]).toBeLessThan(face.rect![1]);
    expect(edge.labels!.map((l) => l.text)).toContain('A');
    expect(face.labels!.map((l) => l.text)).toContain('M');
  });

  it('places finite geometry through every step and branch, including camera changes', () => {
    const check = (timeline: ReturnType<typeof compile>, id: string) => {
      for (let i = 0; i <= 30; i++) {
        const cue = anglesFrame(stateAt(timeline, (timeline.duration * i) / 30), id);
        for (const view of cue.views) {
          const points = [
            ...(view.solids ?? []).flatMap((s) => s.vertices),
            ...(view.faces ?? []).flatMap((f) => f.points),
            ...(view.lines ?? []).flatMap((l) => l.points),
            ...(view.points ?? []).map((p) => p.at),
            ...(view.labels ?? []).map((l) => l.at),
            ...(view.handles ?? []).map((h) => h.at),
          ];
          expect(points.every((p) => p.every(Number.isFinite))).toBe(true);
          expect(view.radius).toBeGreaterThan(0);
        }
      }
    };
    STEPS.forEach((step, i) => {
      check(timelines[i], step.id);
      for (const key of step.branches ?? []) check(compile(BRANCHES[key].actions, timelines[i].end), step.id);
    });
  });
});

describe('hands on the constructed objects', () => {
  it('tilts the cutting plane independently of opening, then slides the normal cut independently of tilt', () => {
    const tilt = restingFrame('oblique-cut').views[0].handles![0];
    const heldTilt = tilt.move(hand(null, SQUARE_CUT / 1.8), rest.get('oblique-cut')!);
    expect(heldTilt).toEqual({ shear: SQUARE_CUT });
    expect(restingFrame('oblique-cut', heldTilt).rows).toEqual({ section: '90°', opening: '120°' });
    const slide = restingFrame('slide-cut').views[0].handles![0];
    const heldSlide = slide.move(hand(null, -2), rest.get('slide-cut')!);
    expect(heldSlide).toEqual({ station: -1.52 });
    expect(restingFrame('slide-cut', heldSlide).rows).toEqual({ section: '120°', opening: '120°' });
    const change = restingFrame('book-opening').views[0].handles![0];
    const sixty = book(60, 0, -1.4);
    const heldPage = change.move(hand(sixty.right), rest.get('book-opening')!);
    expect(heldPage).toEqual({ opening: 60 });
    expect(restingFrame('book-opening', heldPage).rows?.planes).toBe('60°');
  });

  it('reads the elevation and full azimuth off their actual motion planes', () => {
    const orbit = restingFrame('choose-ray').views[0].handles![0];
    for (const bearing of [-180, -130, -90, -25, 0, 60, 90, 125, 180]) {
      const held = orbit.move(hand(inclination(42, bearing).q), rest.get('choose-ray')!);
      expect(held.bearing).toBeCloseTo(bearing, 9);
    }
    const lift = restingFrame('vertical').views[0].handles![0];
    for (const elevation of [0, 15, 30, 45, 60, 72, 90]) {
      const held = lift.move(hand(inclination(elevation, 0).a), rest.get('vertical')!);
      expect(held.elevation).toBeCloseTo(elevation, 9);
      expect(lift.settle!({ ...rest.get('vertical')!, ...held }).held).toEqual(held);
      const frame = restingFrame('vertical', held);
      if (elevation === 90) expect(frame.views[0].labels?.some((l) => l.text === 'O = H')).toBe(true);
      if (elevation === 0) expect(frame.views[0].labels?.some((l) => l.text === 'A = H')).toBe(true);
    }
    const pyramid = restingFrame('pyramid-face').views[0].handles![0];
    expect(pyramid.move(hand(null, -10), { height: PYRAMID_HALF_SIDE })).toEqual({ height: 0.48 });
    expect(pyramid.move(hand(null, 10), { height: PYRAMID_HALF_SIDE })).toEqual({ height: 2.3 });
  });
});

const graphVertex = (view: DiagramView, name: string): Vec => {
  const label = view.labels?.find((l) => typeof l.text === 'string' && l.text.split(' = ').includes(name));
  if (!label) throw new Error('Missing point ' + name);
  return label.at;
};
const inPixels = (view: DiagramView) => {
  const camera = viewCamera({ x: 0, y: 0, width: 940, height: 600 }, view);
  return (p: Vec): Vec => [...camera.project(p), 0];
};

describe('constructions the class can read with the measurements covered', () => {
  it('keeps both angles true in the common-side picture through a full turn, including coincident and opposite rays', () => {
    for (const elevation of [0, 22, 42, 78, 90]) {
      for (let bearing = -180; bearing <= 180; bearing += 4) {
        const [spatial, paper] = restingFrame('choose-ray', { elevation, bearing }).views;
        const p = inPixels(paper);
        const o = p(graphVertex(paper, 'O')),
          a = p(graphVertex(paper, 'A')),
          q = p(graphVertex(paper, 'Q'));
        const current = inclination(elevation, bearing);
        const actual = angleAt(o, a, q)!;
        expect(actual).toBeCloseTo(current.comparison, 5);
        expect(actual).toBeGreaterThanOrEqual(elevation - 1e-5);
        if (elevation < 90) expect(angleAt(o, a, p(graphVertex(paper, 'H')))).toBeCloseTo(elevation, 5);
        expect(spatial.handles?.length).toBe(1);
      }
    }
  });

  it('shows the true right triangle before asking about its hypotenuse, then compares the third sides opposite O', () => {
    const start = rest.get('choose-ray')!;
    const branch = compile(BRANCHES['same-radius'].actions, start);
    expect(branch.holds).toHaveLength(2);
    for (const [i, hold] of branch.holds.entries()) {
      const s = stateAt(branch, hold.at);
      expect(s.equalRadii).toBe(1);
      expect(s.proofView).toBe(1);
      const frame = anglesFrame(s, 'choose-ray');
      expect(frame.rows).toEqual({});
      const [left, right] = frame.views;
      expect(right.labels?.some((l) => String(l.text).includes('°'))).toBe(false);
      expect(right.labels?.some((l) => l.text === 'Минимум при Q = H')).toBe(false);
      const marked = left.lines?.some((l) => l.points.length === 3 && (l.opacity ?? 1) > 0.01);
      expect(marked).toBe(i === 1);
      expect(left.labels?.some((l) => String(l.text).includes('90°'))).toBe(i === 1);
      const lp = inPixels(left),
        rp = inPixels(right);
      const A = lp(graphVertex(left, 'A')),
        H = lp(graphVertex(left, 'H')),
        Q = lp(graphVertex(left, 'Q'));
      expect(angleAt(H, A, Q)).toBeCloseTo(90, 8);
      expect(dist(A, Q)).toBeGreaterThan(dist(A, H));
      const O2 = rp(graphVertex(right, 'O')),
        A2 = rp(graphVertex(right, 'A')),
        H2 = rp(graphVertex(right, 'H')),
        Q2 = rp(graphVertex(right, 'Q'));
      expect(dist(O2, Q2)).toBeCloseTo(dist(O2, H2), 8);
      expect(angleAt(O2, A2, Q2)).toBeGreaterThan(angleAt(O2, A2, H2)!);
      expect(dist(A2, Q2) / dist(A2, H2)).toBeCloseTo(dist(A, Q) / dist(A, H), 9);
      expect(s.oppositeSides).toBe(i === 0 ? 0 : 1);
    }
    const checked = anglesFrame(branch.end, 'choose-ray');
    expect(checked.rows?.inclination).toBe('42°');
    expect(checked.rows?.comparison).toBeDefined();
    expect(checked.views[1].labels?.some((l) => String(l.text).includes('°'))).toBe(true);
    expect(checked.views[1].labels?.some((l) => l.text === 'Минимум при Q = H')).toBe(true);
  });

  it('leaves the book still until Check and puts the slide handle clear of both perpendicular marks', () => {
    const i = STEPS.findIndex((s) => s.id === 'slide-cut'),
      timeline = timelines[i];
    const h = stateAt(timeline, timeline.holds[0].at);
    expect(h.station).toBe(rest.get('linear-angle')!.station);
    for (let station = -1.52; station < 1.53; station += 0.08) {
      const view = restingFrame('slide-cut', { station }).views[0],
        px = inPixels(view),
        grip = px(view.handles![0].at);
      const squares = view.lines!.filter((l) => l.tone === 'gold' && l.points.length === 3);
      expect(squares).toHaveLength(2);
      const o = graphVertex(view, 'O');
      expect(squares[0].points[2][1] - o[1]).toBeGreaterThan(0);
      expect(squares[1].points[2][1] - o[1]).toBeLessThan(0);
      for (const square of squares) for (const corner of square.points) expect(dist(px(corner), grip)).toBeGreaterThan(29);
    }
  });

  it('stops on the actual side AB before moving the parallel copy to P and shows both half angles in a face-on square', () => {
    const i = STEPS.findIndex((s) => s.id === 'skew-lines'),
      timeline = timelines[i];
    expect(timeline.holds).toHaveLength(2);
    const h = stateAt(timeline, timeline.holds[1].at);
    expect(h.transport).toBe(0.5);
    const [scene, paper] = anglesFrame(h, 'skew-lines').views;
    expect(scene.lines!.some((l) => l.arrow && dist(l.points[0], CUBE.A) < 1e-8 && dist(l.points[1], CUBE.B) < 1e-8)).toBe(true);
    const p = inPixels(paper),
      b = p(CUBE.B);
    expect(angleAt(b, p(CUBE.A), p(CUBE.E))).toBeCloseTo(45, 8);
    expect(angleAt(b, p(CUBE.E), p(CUBE.F))).toBeCloseTo(45, 8);
    expect(paper.labels!.some((l) => l.text === '45°')).toBe(false);
    expect(restingFrame('skew-lines').views[1].labels!.filter((l) => l.text === '45°')).toHaveLength(2);
  });
});
