import { afterEach, describe, expect, it } from 'vitest';
import { add, cross, dist, dot, length, mid as midpoint, scale, sub, type Vec } from '../../../geometry/vec';
import { appLocale, setAppLocale } from '../../../i18n/locale';
import { compile, stateAt, wordsAt, type State } from '../../engine/timeline';
import { viewCamera } from '../../stage/diagramGeometry';
import type { DiagramHandle, DiagramView } from '../../stage/diagram';
import { frame } from './frame';
import {
  A,
  ALTITUDE,
  B,
  C,
  HEIGHT,
  M,
  UP,
  bearing,
  cartesianFrame,
  onRay,
  planeSection,
  pointCoordinates,
  prismVertices,
  top,
  vectorComponents,
} from './model';
import { triple } from './readings';
import { BASE, BRANCHES, STEPS } from './story';

const initialLocale = appLocale();
afterEach(() => setAppLocale(initialLocale));

function resting(id: string): State {
  let state: State = BASE;
  for (const step of STEPS) {
    state = compile(step.actions, state).end;
    if (step.id === id) return state;
  }
  throw new Error('Unknown step ' + id);
}

function dragTo(view: DiagramView, name: string, at: Vec, initial: State) {
  const tone = name === 'O' ? 'gold' : name === 'x' ? 'copper' : 'teal';
  const handle = view.handles?.find((item) => item.tone === tone) as DiagramHandle;
  expect(handle).toBeDefined();
  const camera = viewCamera({ x: 70, y: 25, width: 1100, height: 500 }, view);
  const start = camera.project(handle.at);
  const end = camera.project(at);
  // Press near the edge of the hit target rather than exactly on the mathematical point.
  const hand = camera.hand(handle.at, [start[0] + 8, start[1] - 6], [end[0] + 8, end[1] - 6]);
  return { state: { ...initial, ...handle.move(hand, initial) }, handle };
}

describe('choosing a coordinate frame in a right triangular prism', () => {
  it('distinguishes the true angle and scalar product from the coordinate product on oblique axes', () => {
    const x = bearing(0),
      y = bearing(60);
    expect(dot(x, y)).toBeCloseTo(0.5, 12);
    expect(dot(y, UP)).toBe(0);
    expect(dot(x, UP)).toBe(0);
    const branch = compile(BRANCHES.oblique.actions, resting('prism')).end;
    expect(frame(branch, 'prism').rows).toMatchObject({
      axisangle: '60°',
      obliqueVectors: 'u (1; 0) и v (0; 1)',
      actualDot: 'cos 60° = 1/2',
      componentSum: '1 × 0 + 0 × 1 = 0',
    });
    const trial = STEPS.find((step) => step.id === 'try-rulers')!;
    const timeline = compile(trial.actions, resting('prism'));
    expect(wordsAt(timeline, trial.question, timeline.duration).answer).toBe(
      'Оси x и y перпендикулярны при угле 90°. Ось z перпендикулярна основанию при любом повороте y.',
    );
    const initial = resting('try-rulers');
    const view = frame(initial, 'try-rulers').views[1];
    for (const [angle, snapped] of [
      [20, 35],
      [36.3, 36.3],
      [59, 60],
      [73, 73],
      [91, 90],
      [114, 114],
      [140, 125],
    ]) {
      const target = onRay(A, bearing(angle), 2.35);
      const { state, handle } = dragTo(view, 'y', target, initial);
      expect(state.angle).toBeCloseTo(snapped);
      expect(handle.settle?.(state).answer).toBe(
        snapped === 90
          ? 'Оси x и y перпендикулярны при угле 90°. Ось z перпендикулярна основанию при любом повороте y.'
          : snapped < 90
            ? 'Острый угол между x и y станет прямым, если увеличить его до 90°. Ось z перпендикулярна основанию.'
            : 'Тупой угол между x и y станет прямым, если уменьшить его до 90°. Ось z перпендикулярна основанию.',
      );
    }
  });

  it('reconstructs fixed world points and vector differences over translations and rotations', () => {
    const peak = top(C, HEIGHT);
    const vector = sub(peak, A);
    const initial = resting('rotate');
    const original = frame(initial, 'rotate');
    for (const turn of [-55, -29.4, 0, 15, 30, 60, 70]) {
      for (const [ox, oy] of [
        [-1.25, -0.75],
        [0, 0],
        [0.89, 0.31],
        [1.25, 1.45],
      ]) {
        const basis = cartesianFrame([ox, oy, 0], turn);
        const a = pointCoordinates(A, basis),
          p = pointCoordinates(peak, basis);
        const v = vectorComponents(vector, basis);
        expect(dot(basis.x, basis.y)).toBeCloseTo(0, 12);
        expect(dist(v, sub(p, a))).toBeLessThan(1e-12);
        const world = add(basis.origin, add(scale(basis.x, p[0]), add(scale(basis.y, p[1]), scale(UP, p[2]))));
        expect(dist(world, peak)).toBeLessThan(1e-12);
        expect(length(v)).toBeCloseTo(2 * Math.sqrt(5), 12);
        const sample = frame({ ...initial, ox, oy, turn }, 'rotate');
        expect(sample.views[0].solids?.[0].vertices).toEqual(prismVertices(HEIGHT));
        expect(sample.views.map((view) => [view.target, view.radius, view.eye])).toEqual(
          original.views.map((view) => [view.target, view.radius, view.eye]),
        );
        expect(sample.views[1].faces?.[0].points).toEqual([A, B, C]);
        const afterX = onRay(A, basis.x, dot(vector, basis.x));
        const corners = [A, afterX, C, peak];
        for (const [i, tone] of ['copper', 'teal', 'blue'].entries()) {
          if (dist(corners[i], corners[i + 1]) < 1e-9) continue;
          expect(
            sample.views[0].lines?.some(
              (line) =>
                line.tone === tone &&
                line.points.length === 2 &&
                dist(line.points[0], corners[i]) < 1e-9 &&
                dist(line.points[1], corners[i + 1]) < 1e-9,
            ),
          ).toBe(true);
        }
        expect(sample.rows).toEqual({
          pointA: triple(a),
          pointC: triple(p),
          difference: triple(v),
          norm: turn === 30 ? '√(12 + 4 + 4) = 2√5' : '2√5',
        });
      }
    }
  });

  it('moves the origin and direction independently without a jump when grabbing either ring', () => {
    const initial = resting('rotate');
    const view = frame(initial, 'rotate').views[1];
    const moved = dragTo(view, 'O', [0.43, 0.73, 0], initial).state;
    expect(moved.ox).toBeCloseTo(0.43);
    expect(moved.oy).toBeCloseTo(0.73);
    expect(moved.turn).toBe(initial.turn);
    const afterMove = frame(moved, 'rotate');
    expect(afterMove.rows?.difference).toBe(frame(initial, 'rotate').rows?.difference);
    const destination = onRay([moved.ox, moved.oy, 0], bearing(-27), 1.25);
    const rotated = dragTo(afterMove.views[1], 'x', destination, moved).state;
    expect(rotated.turn).toBeCloseTo(-27);
    expect([rotated.ox, rotated.oy]).toEqual([moved.ox, moved.oy]);
    expect(frame(rotated, 'rotate').rows?.norm).toBe('2√5');
    expect(afterMove.rows?.norm).toContain('2√5');
  });

  it('keeps every grip on the board at both ends of its travel for a return drag', () => {
    const samples = [resting('try-rulers'), resting('rotate'), resting('height')];
    const views: DiagramView[] = [];
    for (let angle = 35; angle <= 125; angle += 2) {
      views.push(frame({ ...samples[0], angle }, 'try-rulers').views[1]);
    }
    for (const ox of [-1.25, 0, 1.25]) {
      for (const oy of [-0.75, 0, 1.45]) {
        for (const turn of [-55, -30, 0, 30, 50, 70]) {
          views.push(frame({ ...samples[1], ox, oy, turn }, 'rotate').views[1]);
        }
      }
    }
    for (const height of [0.75, 1, 2, 3, 4, 4.2]) {
      views.push(frame({ ...samples[2], height }, 'height').views[1]);
    }
    for (const [width, height] of [
      [745, 405],
      [936, 612],
      [1420, 635],
      [1420, 475],
    ]) {
      for (const view of views) {
        const camera = viewCamera({ x: 15, y: 110, width, height }, view);
        const box = camera.rect;
        for (const grip of view.handles!) {
          const [x, y] = camera.project(grip.at);
          const clearance = Math.min(x - box.x, box.x + box.width - x, y - box.y, box.y + box.height - y);
          expect(clearance).toBeGreaterThan(20);
        }
        for (const line of view.lines?.filter((item) => item.arrow) ?? []) {
          const [x, y] = camera.project(line.points.at(-1)!);
          expect(x).toBeGreaterThan(box.x);
          expect(x).toBeLessThan(box.x + box.width);
          expect(y).toBeGreaterThan(box.y);
          expect(y).toBeLessThan(box.y + box.height);
        }
      }
    }
  });

  it('returns to the midpoint frame before identifying AB as the x-axis of the plane', () => {
    const rotated = resting('rotate');
    const restored = resting('restore-frame');
    expect(rotated.turn).toBe(30);
    expect(restored).toMatchObject({ plate: 2, turn: 0, ox: 0, oy: 0 });
    expect(frame(restored, 'restore-frame').rows?.pointC).toBe(triple([0, ALTITUDE, HEIGHT]));
    const plane = frame(resting('plane'), 'plane').views[0];
    expect(plane.labels?.map((item) => item.text)).toEqual(expect.arrayContaining(['x', 'y', 'z', 'M']));
    const xAxis = plane.lines?.find((line) => line.tone === 'copper' && line.arrow);
    for (const point of xAxis!.points) expect([point[1], point[2]]).toEqual([0, 0]);
  });

  it('keeps every trace of the previous hand frame out of the plane-choice prediction', () => {
    const initial = resting('rotate'),
      step = STEPS.find((s) => s.id === 'restore-frame')!,
      timeline = compile(step.actions, initial);
    const hold = timeline.holds[0];
    for (const time of [0, 0.016, 0.36, 0.79, hold.at]) {
      const state = stateAt(timeline, time),
        ordinary = frame(state, step.id);
      expect(ordinary.rows).toEqual({ targetPlane: '(ABC′)' });
      for (const view of ordinary.views) {
        expect(view.lines?.some((l) => l.arrow)).toBe(false);
        expect(view.labels?.some((l) => ['O', 'O = M', 'x', 'y', 'z'].includes(String(l.text)))).toBe(false);
      }
      for (const [ox, oy, turn] of [
        [1.08, 0.7, 1],
        [-1.25, 1.45, 70],
        [0.42, -0.75, -55],
      ]) {
        expect(frame({ ...state, ox, oy, turn }, step.id)).toEqual(ordinary);
      }
    }
    const result = frame(timeline.end, step.id);
    expect(result.rows?.pair).toBe('Ox вдоль AB, Oy вдоль MC');
    const xAxis = result.views[0].lines?.find((l) => l.arrow && l.tone === 'copper')!;
    expect(xAxis.points.every((q) => q[1] === 0 && q[2] === 0)).toBe(true);
    expect(result.views[0].labels?.some((l) => l.text === 'O = M')).toBe(true);
    expect(frame(resting('try-rulers'), 'try-rulers').rows).toMatchObject({ axisDirection: 'z ∥ CC′, CC′ ⟂ (ABC)' });
  });

  it('projects onto the plane and agrees with the area construction over the entire height rail', () => {
    const initial = resting('height');
    const view = frame(initial, 'height').views[1];
    const heights = [0.75, 1, 1.99, 2, 2.01, Math.PI, 4, 4.2];
    for (let i = 0; i <= 20; i++) heights.push(0.75 + (3.45 * i) / 20);
    for (const h of heights) {
      const { peak, foot, normal, byNormal, byArea } = planeSection(h);
      const ab = sub(B, A),
        direction = sub(peak, M);
      const areaNormal = cross(ab, sub(peak, A));
      const distanceFromDeterminant = Math.abs(dot(sub(C, A), areaNormal)) / length(areaNormal);
      expect(dot(sub(foot, A), areaNormal)).toBeCloseTo(0, 11);
      expect(dot(sub(C, foot), ab)).toBeCloseTo(0, 11);
      expect(dot(sub(C, foot), direction)).toBeCloseTo(0, 11);
      expect(length(normal)).toBeCloseTo(1, 12);
      expect(byArea).toBeCloseTo(distanceFromDeterminant, 12);
      expect(byNormal).toBeCloseTo(dist(C, foot), 12);
      expect(byNormal).toBeCloseTo(byArea, 12);
      const rows = frame({ ...initial, height: h }, 'height').rows!;
      expect(rows.plane).toBe('hy − 2√3z = 0');
      expect(rows.projected).toBe(rows.area);
    }
    expect(planeSection(2).byArea).toBeCloseTo(Math.sqrt(3), 12);
    expect(planeSection(2).diagonal).toBeCloseTo(4, 12);
    for (const [requested, h] of [
      [0.21, 0.75],
      [1.98, 2],
      [Math.PI, Math.PI],
      [5.2, 4.2],
    ]) {
      expect(dragTo(view, 'C′', top(C, requested), initial).state.height).toBeCloseTo(h, 12);
    }
    const standard = resting('normal');
    const reversed = compile(BRANCHES.opposite.actions, standard).end;
    expect(frame(reversed, 'normal').rows?.plane).toBe('−y + √3z = 0');
    expect(frame(reversed, 'normal').rows?.normal).toBe(triple([0, -1, Math.sqrt(3)]));
  });

  it('highlights the requested cube pair without marking it as checked at either classroom pause', () => {
    const step = STEPS.find((s) => s.id === 'cube-pairs')!,
      timeline = compile(step.actions, resting('cube'));
    const snapshots = timeline.holds.map((h) => frame(stateAt(timeline, h.at), step.id));
    expect(snapshots.map((f) => f.rows)).toEqual([
      { candidatePair: 'x, z', checkedPairs: 'x ⟂ y' },
      { candidatePair: 'y, z', checkedPairs: 'x ⟂ y, x ⟂ z' },
    ]);
    for (const [index, picture] of snapshots.entries()) {
      const lines = picture.views[0].lines!;
      expect(lines.some((l) => l.points.length === 3)).toBe(false);
      const highlighted = lines.filter((l) => l.tone === 'gold' && l.points.length === 2);
      expect(highlighted.map((l) => sub(l.points[1], l.points[0]))).toEqual(
        index === 0
          ? [
              [3.8, 0, 0],
              [0, 0, 3.8],
            ]
          : [
              [0, 3.8, 0],
              [0, 0, 3.8],
            ],
      );
    }
    expect(frame(timeline.end, step.id).rows?.checkedPairs).toBe('x ⟂ y, x ⟂ z, y ⟂ z');
  });

  it('places the right angle inside the triangle AMC on the altitude calculation', () => {
    const pic = frame(resting('base-height'), 'base-height');
    for (const view of pic.views) {
      const mark = view.lines!.find((l) => l.points.length === 3 && l.tone === 'teal')!;
      expect(mark.points.every((p) => p[0] <= M[0] && p[1] >= M[1])).toBe(true);
    }
  });

  it('reveals the two oblique products only after separate predictions', () => {
    const branch = compile(BRANCHES.oblique.actions, resting('prism'));
    expect(branch.holds).toHaveLength(2);
    const frames = branch.holds.map((h) => frame(stateAt(branch, h.at), 'prism'));
    expect(frames[0].rows?.obliqueVectors).toBeDefined();
    expect(frames[0].rows?.actualDot).toBeUndefined();
    expect(frames[1].rows?.actualDot).toBe('cos 60° = 1/2');
    expect(frames[1].rows?.componentSum).toBeUndefined();
  });

  it('keeps the height axis visibly separate from every candidate y-axis and labels each ruler once', () => {
    const state = resting('try-rulers');
    for (let angle = 35; angle <= 125; angle++) {
      const [solid, plan] = frame({ ...state, angle }, 'try-rulers').views;
      const camera = viewCamera({ x: 0, y: 0, width: 1020, height: 475 }, solid);
      const [ax, ay] = camera.project(A),
        [yx, yy] = camera.project(add(A, bearing(angle)));
      const sine = Math.abs(yx - ax) / Math.hypot(yx - ax, yy - ay);
      expect(sine).toBeGreaterThan(0.55);
      expect(plan.labels?.filter((label) => label.text === 'y')).toHaveLength(1);
      expect(plan.handles?.[0].label).toBeUndefined();
    }
  });

  it('derives the coefficient from the true yz section before extending the plane in x', () => {
    const side = frame(resting('slice'), 'slice').views[1];
    expect(side.eye).toEqual([1, 0, 0]);
    expect(side.up).toEqual(UP);
    expect(side.faces?.some((f) => f.points.some((p) => dist(p, top(M, HEIGHT)) < 1e-10))).toBe(true);
    const step = STEPS.find((s) => s.id === 'plane')!,
      timeline = compile(step.actions, resting('slice'));
    const prediction = frame(stateAt(timeline, timeline.holds[0].at), 'plane');
    expect(prediction.rows?.slope).toBe('Δy = 2√3, Δz = 2');
    expect(prediction.rows?.plane).toBeUndefined();
    const finished = frame(timeline.end, 'plane');
    expect(finished.rows?.plane).toBe('y = √3z');
    const line = finished.views[0].lines?.find((l) => l.tone === 'gold' && l.arrow)!;
    for (const point of line.points) expect(point[1] - Math.sqrt(3) * point[2]).toBeCloseTo(0, 12);
    expect(sub(line.points[1], line.points[0])).toEqual([0.86, 0, 0]);
  });

  it('keeps norm and height calculations off the board until the teacher checks the prediction', () => {
    const unitStep = STEPS.find((s) => s.id === 'unit-normal')!;
    const unitTime = compile(unitStep.actions, resting('normal'));
    const normPrediction = frame(stateAt(unitTime, unitTime.holds[0].at), unitStep.id);
    expect(normPrediction.rows?.normal).toBe(triple([0, 1, -Math.sqrt(3)]));
    expect(normPrediction.rows?.normalLength).toBeUndefined();
    expect(frame(unitTime.end, unitStep.id).rows?.normalLength).toBeDefined();
    const heightStep = STEPS.find((s) => s.id === 'height-law')!;
    const heightTime = compile(heightStep.actions, resting('section')),
      example = stateAt(heightTime, heightTime.holds[0].at);
    const heightPrediction = frame(example, heightStep.id);
    expect(example.height).not.toBe(HEIGHT);
    expect(heightPrediction.rows?.slope).toBeUndefined();
    expect(heightPrediction.rows?.plane).toBeUndefined();
    const labels = heightPrediction.views[1].labels!.map((label) => label.text);
    expect(labels).toContain('CC′ = h');
    expect(labels.some((s) => typeof s === 'string' && s.startsWith('MC′ ='))).toBe(false);
    expect(frame(heightTime.end, heightStep.id).rows?.specialHeight).toBe('2y − 2√3z = 0 ⇒ y − √3z = 0');
    const verification = frame(resting('normal'), 'normal').rows?.verify;
    expect(verification).toContain('(M→C′)');
    expect(frame(resting('normal-distance'), 'normal-distance').rows?.sumVectors).toBe('(M→C) = (M→F) + (F→C)');
  });

  it('shows the full normal, its normalization, the two intersecting perpendiculars and the projected vector', () => {
    const original = frame(resting('normal'), 'normal'),
      normal = original.views[1].lines!.find((l) => l.tone === 'red' && l.arrow)!;
    const unitFrame = frame(resting('unit-normal'), 'unit-normal');
    const e = unitFrame.views[1].lines!.find((l) => l.tone === 'red' && l.arrow)!;
    expect(dist(...(normal.points as [Vec, Vec]))).toBeCloseTo(2, 12);
    expect(dist(...(e.points as [Vec, Vec]))).toBeCloseTo(1, 12);
    const { foot, peak, normal: direction, byNormal } = planeSection(HEIGHT);
    const proof = frame(resting('foot'), 'foot');
    const across = proof.views[0].lines!.find((l) => l.tone === 'gold' && l.dashed)!;
    expect(dist(midpoint(across.points[0], across.points[1]), foot)).toBeLessThan(1e-12);
    for (const inPlane of [sub(across.points[1], across.points[0]), sub(peak, M)]) expect(dot(sub(C, foot), inPlane)).toBeCloseTo(0, 12);
    const project = frame(resting('normal-distance'), 'normal-distance');
    const g = scale(direction, byNormal);
    expect(
      project.views[1].lines?.some((l) => l.tone === 'red' && l.arrow && dist(l.points[0], M) < 1e-12 && dist(l.points[1], g) < 1e-12),
    ).toBe(true);
    expect(dot(sub(C, g), direction)).toBeCloseTo(0, 12);
  });

  it('waits for predictions and localizes the measured coordinate tuples', () => {
    const step = STEPS.find((item) => item.id === 'prism')!;
    const timeline = compile(step.actions, resting('cube'));
    const unseen = stateAt(timeline, timeline.holds[0].at);
    expect(frame(unseen, step.id).rows?.axisangle).toBeUndefined();
    expect(wordsAt(timeline, step.question, timeline.holds[0].at).answer).toBeNull();
    setAppLocale('ru');
    expect(triple([0, ALTITUDE, 2])).toBe('(0; 2√3; 2)');
    expect(triple([Math.PI, 1.5, 2])).toMatch(/^≈\s*\(3,14; 1,50; 2\)$/);
    setAppLocale('en');
    expect(triple([0, ALTITUDE, 2])).toBe('(0, 2√3, 2)');
    expect(triple([Math.PI, 1.5, 2])).toMatch(/^≈\s*\(3\.14, 1\.50, 2\)$/);
  });
});
