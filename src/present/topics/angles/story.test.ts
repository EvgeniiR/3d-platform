import { describe, expect, it } from 'vitest';
import { cross, dist, dot, sub, unit, type Vec } from '../../../geometry/vec';
import { advance, choose, compileShow, goToPart, opening, pressNext, settle, shellOf, stateOf } from '../../engine/player';
import { compile, stateAt, wordsAt, type State } from '../../engine/timeline';
import type { DiagramHand, DiagramView } from '../../stage/diagram';
import { viewCamera } from '../../stage/diagramGeometry';
import { angleAt } from '../../fx/geo';
import { anglesFrame } from './frame';
import { book, CUBE, inclination, O, pyramid, PYRAMID_HALF_SIDE, SQUARE_CUT, TRANSFER_NARROW, TRANSFER_WIDE } from './model';
import { BASE, BRANCHES, STEPS } from './story';
import { topic } from './topic';

const rest = new Map<string, State>();
const timelines = STEPS.map((step) => {
  const start = Array.from(rest.values()).at(-1) ?? BASE;
  const timeline = compile(step.actions, step.entry ?? start);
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

  it('keeps the skew segments apart and aligns both pyramid profiles on their common altitude', () => {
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
    const [solid, profile] = restingFrame('pyramid-face').views;
    expect(solid.rect![0] + solid.rect![2]).toBeLessThan(profile.rect![0]);
    const paper = inPixels(profile);
    const a = paper(graphVertex(profile, 'A'));
    const m = paper(graphVertex(profile, 'M'));
    const o = paper(graphVertex(profile, 'O'));
    const s = paper(graphVertex(profile, 'S'));
    expect(dist(o, a) / dist(o, m)).toBeCloseTo(Math.SQRT2, 9);
    expect(angleAt(m, o, s)).toBeGreaterThan(angleAt(a, o, s)!);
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

  it('gives choices and settled drags the same plane angle across the whole opening range', () => {
    const show = compileShow(topic);
    const index = STEPS.findIndex((step) => step.id === 'book-opening');
    const position = { ...opening(show), step: index, time: timelines[index].duration, entering: undefined };
    for (let opening = 30; opening <= 150; opening += 0.25) {
      const values = { opening };
      const chosen = shellOf(show, choose(show, position, values)).answer;
      expect(shellOf(show, settle(show, position, values, null)).answer).toEqual(chosen);
      const rows = restingFrame('book-opening', values).rows!;
      if (opening === 90) expect(chosen).toContain('90°');
      else expect(chosen).toMatchObject({ values: [rows.opening, rows.planes] });
    }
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
      const verdict = STEPS.find((step) => step.id === 'vertical')!.selectedAnswer!(held);
      if (typeof verdict === 'string') expect(verdict).toContain(elevation + '°');
      else expect(verdict.values).toEqual([elevation + '°']);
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

describe('choosing constructions and transferring the comparison', () => {
  it('holds the pages still when cutting or extending the supporting planes', () => {
    const cut = restingFrame('oblique-cut');
    const oblique = cut.choices![0].options.find((option) => option.id === 'cut-oblique')!;
    const changedCut = restingFrame('oblique-cut', oblique.set);
    expect(changedCut.views[0].solids).toEqual(cut.views[0].solids);
    expect(changedCut.rows).toEqual({ section: '90°', opening: '120°' });
    const opening = restingFrame('book-opening');
    expect(opening.rows?.planes).toBe('60°');
    const wider = opening.choices![0].options.find((option) => option.id === 'opening-150')!;
    const changedOpening = restingFrame('book-opening', wider.set);
    expect(changedOpening.rows?.opening).toBe('150°');
    expect(changedOpening.rows?.planes).toBe('30°');
  });

  it('previews each pair of rays, checks it against AB and clears the prediction on the next step', () => {
    const show = compileShow(topic);
    const start = goToPart(show, opening(show), 3);
    const nextStop = (position: ReturnType<typeof opening>) => advance(show, advance(show, pressNext(show, position), 10), 2);
    const waitingForRays = nextStop(nextStop(nextStop(start)));
    const waitingState = stateOf(show, waitingForRays);
    const holding = anglesFrame(waitingState, 'pyramid-face');
    const { A, B, M, S } = pyramid(waitingState.height);
    const hinge = sub(B, A);
    const choices = holding.choices![0].options;
    expect(choices.every((option) => !option.selected)).toBe(true);
    expect(graphVertex(holding.views[0], 'M')).toEqual(M);
    for (const [id, origin, first, second, perpendicular, feedback] of [
      ['face-rays-edge', A, S, O, [false, false], 'угол ребра SA'],
      ['face-rays-hinge', M, S, B, [true, false], 'луч MB идёт вдоль AB'],
      ['face-rays-section', M, S, O, [true, true], 'Оба перпендикулярны AB'],
    ] as const) {
      const selected = choices.find((option) => option.id === id)!;
      const guess = choose(show, waitingForRays, selected.set);
      const preview = anglesFrame(stateOf(show, guess), 'pyramid-face');
      expect(preview.choices![0].options.filter((option) => option.selected).map((option) => option.id)).toEqual([id]);
      const arrows = preview.views[0].lines!.filter((line) => line.arrow);
      expect(arrows.map((line) => line.points)).toEqual([
        [origin, first],
        [origin, second],
      ]);
      expect([first, second].map((point) => dot(hinge, sub(point, origin)) === 0)).toEqual(perpendicular);
      expect(preview.rows?.faceBase).toBeUndefined();
      expect(preview.instruction).toBeUndefined();
      expect(preview.views[0].handles).toHaveLength(0);
      const checked = nextStop(guess);
      const revealed = anglesFrame(stateOf(show, checked), 'pyramid-face');
      expect(revealed.instruction).toContain(feedback);
      expect(revealed.rows?.faceBase).toBe('45°');
      expect(revealed.views[0].lines!.some((line) => line.arrow)).toBe(false);
      expect(stateOf(show, nextStop(checked)).faceRayChoice).toBe(0);
    }
  });

  it('shows the selected square-pyramid construction in both views after the height changes', () => {
    for (let i = 0; i <= 30; i++) {
      const height = 0.48 + (1.82 * i) / 30;
      const both = restingFrame('pyramid-face', { height });
      const choices = both.choices![0].options;
      for (const [id, name, selected, hidden] of [
        ['profile-edge', 'A', 'edgeBase', 'faceBase'],
        ['profile-face', 'M', 'faceBase', 'edgeBase'],
      ]) {
        const option = choices.find((item) => item.id === id)!;
        const isolated = restingFrame('pyramid-face', { height, ...option.set });
        const [solid, paper] = isolated.views;
        expect(graphVertex(solid, 'S')).toEqual([0, 0, height]);
        expect(graphVertex(paper, 'S')).toEqual([0, 0, height]);
        expect(paper.labels!.some((label) => label.text === name)).toBe(true);
        expect(isolated.rows?.[selected]).toBe(both.rows?.[selected]);
        expect(isolated.rows?.[hidden]).toBeUndefined();
      }
    }
  });

  it('permits a face prediction while withholding the two perpendicular sections', () => {
    const i = STEPS.findIndex((s) => s.id === 'rectangular-pyramid');
    const timeline = timelines[i];
    const hold = timeline.holds[0];
    const start = stateAt(timeline, hold.at);
    expect(hold.interactive).toBe(true);
    const frame = anglesFrame(start, 'rectangular-pyramid');
    expect(frame.views).toHaveLength(1);
    expect(frame.rows).toEqual({});
    expect(frame.views[0].handles?.length).toBe(0);
    expect(frame.instruction).toBeUndefined();
    expect(frame.views[0].labels?.some((label) => label.text === 'M' || label.text === 'N')).toBe(false);
    const predictBC = frame.choices![0].options.find((option) => option.id === 'predict-bc')!;
    const prediction = anglesFrame({ ...start, ...predictBC.set }, 'rectangular-pyramid');
    expect(prediction.rows).toEqual({});
    expect(prediction.views[0].faces![1].opacity).toBeGreaterThan(prediction.views[0].faces![0].opacity!);
    expect(wordsAt(timeline, STEPS[i].question, hold.at).answer).toBeNull();
  });

  it('keeps the apex separated from the base silhouette while reserving arcs for the true-angle profiles', () => {
    for (let i = 0; i <= 32; i++) {
      const height = 0.48 + (1.82 * i) / 32;
      for (let j = 0; j <= 24; j++) {
        const stretch = TRANSFER_NARROW + ((TRANSFER_WIDE - TRANSFER_NARROW) * j) / 24;
        const { views } = restingFrame('rectangular-pyramid', { stretch, height });
        const [main, profile] = views;
        const camera = viewCamera({ x: 0, y: 0, width: 940, height: 600 }, main);
        const [A, B, C, D, S] = main.solids![0].vertices.map(camera.project);
        for (const [x, y] of [A, B, C, D, S]) {
          expect(x - camera.rect.x).toBeGreaterThan(10);
          expect(y - camera.rect.y).toBeGreaterThan(10);
          expect(camera.rect.x + camera.rect.width - x).toBeGreaterThan(10);
          expect(camera.rect.y + camera.rect.height - y).toBeGreaterThan(10);
        }
        for (const [a, b] of [
          [A, B],
          [B, C],
          [C, D],
          [D, A],
        ]) {
          const t = (S[0] - a[0]) / (b[0] - a[0]);
          if (t >= 0 && t <= 1) expect(a[1] + t * (b[1] - a[1]) - S[1]).toBeGreaterThan(12);
        }
        expect(dist([...S, 0], [...D, 0])).toBeGreaterThan(30);
        expect(main.lines?.filter((line) => line.points.length === 3)).toHaveLength(4);
        expect(main.lines?.some((line) => line.points.length > 3)).toBe(false);
        expect(profile.lines?.filter((line) => line.points.length > 3)).toHaveLength(stretch === 1 ? 1 : 2);
      }
    }
  });

  it('maps both rectangular profiles isometrically and compares them for both orientations and the square', () => {
    for (let i = 0; i <= 20; i++) {
      const height = 0.48 + (1.82 * i) / 20;
      for (const stretch of [TRANSFER_NARROW, 1, TRANSFER_WIDE]) {
        const frame = restingFrame('rectangular-pyramid', { stretch, height });
        const [solid, paper] = frame.views;
        const px = inPixels(paper);
        const o = px(graphVertex(paper, 'O'));
        const s = px(graphVertex(paper, 'S'));
        const relation = stretch === 1 ? '=' : stretch > 1 ? '>' : '<';
        const geometry = pyramid(height, stretch);
        expect(paper.labels?.some((label) => label.text === `∠SMO ${relation} ∠SNO`)).toBe(true);
        expect(solid.labels?.some((label) => label.text === 'M')).toBe(true);
        expect(solid.labels?.some((label) => label.text === 'N')).toBe(true);
        if (stretch === 1) {
          expect(frame.rows?.faceBase).toBe(frame.rows?.adjacentBase);
          const shared = paper.labels!.find((label) => label.text === 'M, N')!;
          expect(angleAt(px(shared.at), o, s)).toBeCloseTo(geometry.faceAngle, 9);
        } else {
          const m = px(graphVertex(paper, 'M'));
          const n = px(graphVertex(paper, 'N'));
          expect(dist(o, n) / dist(o, m)).toBeCloseTo(stretch, 9);
          expect(angleAt(m, o, s)).toBeCloseTo(geometry.faceAngle, 9);
          expect(angleAt(n, o, s)).toBeCloseTo(geometry.adjacentAngle, 9);
        }
      }
    }
  });
});
