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
  HEIGHT_RANGE,
  IN_PLANE_DIRECTIONS,
  M,
  TRANSFER_HEIGHT,
  UP,
  bearing,
  cartesianFrame,
  onRay,
  planeSection,
  pointCoordinates,
  prismVertices,
  sampleInPlane,
  top,
  vectorComponents,
} from './model';
import { namedLength, triple } from './readings';
import { BASE, BRANCHES, RIGHT_AXES, STEPS } from './story';

const initialLocale = appLocale();
afterEach(() => setAppLocale(initialLocale));

function resting(id: string): State {
  let state: State = BASE;
  for (const step of STEPS) {
    state = compile(step.actions, step.entry ?? state).end;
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
    const prediction = timeline.holds[0];
    expect(prediction.interactive).toBe(true);
    const startingTrial = stateAt(timeline, prediction.at);
    expect(startingTrial.angle).toBe(60);
    expect(frame(startingTrial, trial.id).views[1].handles).toHaveLength(1);
    expect(frame(startingTrial, trial.id).rows?.pair).toBeUndefined();
    expect(wordsAt(timeline, trial.question, prediction.at, prediction).answer).toBeNull();
    expect(frame(timeline.end, trial.id).rows?.pair).toBe('x ⟂ y');
    expect(wordsAt(timeline, trial.question, timeline.duration).answer).toBe(RIGHT_AXES);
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
      const { state } = dragTo(view, 'y', target, initial);
      expect(state.angle).toBeCloseTo(snapped);
      expect(trial.selectedAnswer!(state)).toBe(
        snapped === 90
          ? RIGHT_AXES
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
    const direction = resting('normal');
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      for (const x of [-2 * (1 - t), 0, 2 * (1 - t)]) {
        views.push(frame({ ...direction, planeX: x, planeT: t }, 'normal').views[0]);
      }
    }
    for (const height of [0.75, 1, 2, 3, 4, 6, 6.18]) {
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
    for (const time of [0, 0.016, 0.36, hold.at]) {
      const state = stateAt(timeline, time),
        ordinary = frame(state, step.id);
      expect(ordinary.rows).toEqual({ targetPlane: '(ABC′)', sides: 'AB = BC = CA = 4', upright: 'CC′ = 2, CC′ ⟂ (ABC)' });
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
    const [lo, hi] = HEIGHT_RANGE;
    const conclusion = STEPS.find(({ id }) => id === 'height')!.selectedAnswer!;
    for (let i = 0; i <= 70; i++) {
      const h = lo + ((hi - lo) * i) / 70;
      const { peak, foot, normal, coefficients, byNormal, byArea } = planeSection(h);
      const ab = sub(B, A);
      const trace = sub(peak, M);
      const areaNormal = cross(ab, sub(peak, A));
      const distanceFromDeterminant = Math.abs(dot(sub(C, A), areaNormal)) / length(areaNormal);
      expect(dot(sub(foot, A), areaNormal)).toBeCloseTo(0, 11);
      expect(dot(sub(C, foot), ab)).toBeCloseTo(0, 11);
      expect(dot(sub(C, foot), trace)).toBeCloseTo(0, 11);
      expect(dot(coefficients, trace)).toBeCloseTo(0, 11);
      expect(length(normal)).toBeCloseTo(1, 12);
      expect(byArea).toBeCloseTo(distanceFromDeterminant, 12);
      expect(byNormal).toBeCloseTo(dist(C, foot), 12);
      expect(byNormal).toBeCloseTo(byArea, 12);
      const state = { ...initial, height: h };
      expect(conclusion(state)).toMatchObject({ values: [namedLength('CC′', h), namedLength('CF', distanceFromDeterminant)] });
      const shown = frame(state, 'height');
      expect(shown.rows?.plane).toBe('hy − 2√3z = 0');
      expect(shown.rows?.projected).toBe(shown.rows?.area);
      const reference = planeSection(HEIGHT);
      const arrows = shown.views[1].lines!.filter((line) => line.arrow);
      expect(arrows.find((line) => line.tone === 'red')?.points).toEqual([M, normal]);
      const referenceArrow = arrows.find((line) => line.tone === 'muted');
      if (referenceArrow) {
        expect(referenceArrow.points).toEqual([M, reference.normal]);
        expect(referenceArrow.dashed).toBe(true);
        expect(shown.views[1].labels?.some((mark) => mark.text === 'e₀')).toBe(true);
      }
    }
    expect(planeSection(HEIGHT).byArea).toBeCloseTo(Math.sqrt(3), 12);
    expect(planeSection(HEIGHT).diagonal).toBeCloseTo(4, 12);
    expect(planeSection(TRANSFER_HEIGHT).diagonal).toBeCloseTo(4 * Math.sqrt(3), 12);
    expect(planeSection(TRANSFER_HEIGHT).byNormal).toBeCloseTo(3, 12);
    expect(planeSection(TRANSFER_HEIGHT).byArea).toBeCloseTo(3, 12);
    for (const [requested, h] of [
      [0.21, lo],
      [1.98, 2],
      [Math.PI, Math.PI],
      [5.99, 6],
      [7.2, hi],
    ]) {
      expect(dragTo(view, 'C′', top(C, requested), initial).state.height).toBeCloseTo(h, 12);
    }
    const standard = resting('normal');
    const reversed = compile(BRANCHES.opposite.actions, standard).end;
    expect(frame(reversed, 'normal', 'opposite').rows?.plane).toBe('−y + √3z = 0');
    expect(frame(reversed, 'normal', 'opposite').rows?.normal).toBe(triple([0, -1, Math.sqrt(3)]));
    expect(frame(reversed, 'normal', 'opposite').choices).toBeUndefined();
  });

  it('compares the true base angles before supplying the verdict and uses the same ruler unit for each axis', () => {
    const step = STEPS[0];
    const timeline = compile(step.actions, step.entry!);
    const prediction = frame(stateAt(timeline, timeline.holds[0].at), step.id);
    expect(prediction.views.map((view) => view.radius)).toEqual([3.37, 3.37, 2.83, 2.83]);
    expect(prediction.views.slice(0, 2).map((view) => view.solids?.[0].vertices.length)).toEqual([8, 6]);
    for (const view of prediction.views) {
      expect(view.labels?.some((item) => /°/u.test(String(item.text)) && item.opacity !== 0)).toBe(false);
      expect(view.handles).toBeUndefined();
    }
    expect(prediction.rows).toEqual({ sides: 'AB = BC = CA' });
    const result = frame(timeline.end, step.id);
    expect(result.views.slice(2).map((view) => view.labels!.find((item) => /°/u.test(String(item.text)))?.text)).toEqual(['90°', '60°']);
    for (const view of result.views.slice(0, 2)) {
      const ticks = view.lines!.filter((line) => line.width === 1.8);
      for (const tone of ['copper', 'teal', 'blue']) {
        const matching = ticks.filter((tick) => tick.tone === tone);
        expect(matching.length).toBeGreaterThanOrEqual(2);
        matching.forEach((tick, i) => expect(dist(A, midpoint(tick.points[0], tick.points[1]))).toBeCloseTo(i + 1, 11));
      }
    }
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
    const side = frame(resting('plane'), 'plane').views[1];
    expect(side.eye).toEqual([1, 0, 0]);
    expect(side.up).toEqual(UP);
    expect(side.faces?.some((f) => f.points.some((p) => dist(p, top(M, HEIGHT)) < 1e-10))).toBe(true);
    const step = STEPS.find((s) => s.id === 'plane')!,
      timeline = compile(step.actions, resting('restore-frame'));
    const prediction = frame(stateAt(timeline, timeline.holds[0].at), 'plane');
    expect(prediction.rows?.slope).toBe('Δy = 2√3, Δz = 2');
    expect(prediction.rows?.plane).toBeUndefined();
    const finished = frame(timeline.end, 'plane');
    expect(finished.rows?.plane).toBe('y = √3z');
    const line = finished.views[0].lines?.find((l) => l.tone === 'gold' && l.arrow)!;
    for (const point of line.points) expect(point[1] - Math.sqrt(3) * point[2]).toBeCloseTo(0, 12);
    expect(dot(sub(line.points[1], line.points[0]), UP)).toBe(0);
    expect(line.points[1][0]).toBeGreaterThan(line.points[0][0]);
  });

  it('checks the dot product for every reachable in-plane vector, offering two independent directions', () => {
    const initial = resting('normal');
    const picture = frame(initial, 'normal');
    const spatial = picture.views[0];
    const handle = spatial.handles!.find((h) => h.label === 'P')!;
    const camera = viewCamera({ x: 30, y: 120, width: 1400, height: 600 }, spatial);
    const press = camera.project(handle.at);
    const first = picture.choices![0].options[0];
    const second = picture.choices![0].options[1];
    const directions = [first, second].map(({ set }) => sampleInPlane(set.planeX, set.planeT, HEIGHT));
    const candidate: Vec = [0, 1, -Math.sqrt(3)];
    expect(length(cross(directions[0], directions[1]))).toBeGreaterThan(1);
    for (const v of directions) expect(dot(v, candidate)).toBeCloseTo(0, 12);
    for (let i = -15; i <= 15; i++) {
      for (let j = -2; j <= 13; j++) {
        const t = j / 10;
        const x = i / 6;
        const destination = camera.project(sampleInPlane(x, t, HEIGHT));
        const state = { ...initial, ...handle.move(camera.hand(handle.at, press, destination), initial) };
        const v = sampleInPlane(state.planeX, state.planeT, HEIGHT);
        expect(state.planeT).toBeGreaterThanOrEqual(0);
        expect(state.planeT).toBeLessThanOrEqual(1);
        expect(Math.abs(state.planeX)).toBeLessThanOrEqual(B[0] * (1 - state.planeT) + 1e-10);
        expect(dot(v, candidate)).toBeCloseTo(0, 12);
        const after = frame(state, 'normal');
        expect(after.rows?.planeVector).toBe(triple(v));
        expect(after.rows?.verify).toBe('n · (M→P)\n= Δy − √3Δz = 0');
        expect(after.views[0].handles![0].at).toEqual(v);
        const key = after.views[0].labels!.find((mark) => mark.text === 'Пунктир · Δx');
        if (key) {
          // Clear the upward point label and the grip even at the highest reachable positions.
          for (const [width, height] of [
            [745, 405],
            [1420, 635],
          ]) {
            const view = viewCamera({ x: 15, y: 110, width, height }, after.views[0]);
            expect(view.project(v)[1] - view.project(key.at)[1]).toBeGreaterThan(54);
          }
        }
      }
    }
    for (const { set, id } of picture.choices![0].options) {
      const selected = frame({ ...initial, ...set }, 'normal').choices![0].options.find((option) => option.selected);
      expect(selected?.id).toBe(id);
    }
    expect(picture.choices![0].options).toHaveLength(IN_PLANE_DIRECTIONS.length);
  });

  it('labels the projection as M only when the displacement has no y or z component', () => {
    const initial = resting('normal');
    const spatial = frame(initial, 'normal').views[0];
    const grip = spatial.handles!.find((handle) => handle.label === 'P')!;
    const camera = viewCamera({ x: 30, y: 120, width: 1400, height: 600 }, spatial);
    const press = camera.project(grip.at);
    for (const planeX of [-1, 0, 1]) {
      const atOrigin = frame({ ...initial, planeX, planeT: 0 }, 'normal');
      expect(atOrigin.views[1].labels?.some((mark) => mark.text === 'P₀ = M')).toBe(true);
      for (const t of [0.000001, 0.001, 0.008, 0.01, 0.011, 0.02]) {
        const destination = camera.project(sampleInPlane(planeX, t, HEIGHT));
        const state = { ...initial, ...grip.move(camera.hand(grip.at, press, destination), initial) };
        expect(state.planeT).toBeCloseTo(t, 12);
        expect(state.planeT).toBeGreaterThan(0);
        const view = frame(state, 'normal').views[1];
        expect(view.labels?.some((mark) => mark.text === 'P₀ = M')).toBe(false);
        if (t > 0.01) {
          const gold = view.lines?.find((line) => line.arrow && line.tone === 'gold')!;
          expect(dist(gold.points[1], sampleInPlane(0, t, HEIGHT))).toBeLessThan(1e-10);
        }
      }
    }
  });

  it('keeps the normal, projection result and transfer result out of their respective class predictions', () => {
    const prediction = (id: string, before: string) => {
      const step = STEPS.find((candidate) => candidate.id === id)!;
      const timeline = compile(step.actions, resting(before));
      return frame(stateAt(timeline, timeline.holds[0].at), id);
    };
    const normal = prediction('normal', 'plane');
    expect(normal.rows).toMatchObject({ plane: 'y − √3z = 0' });
    expect(normal.rows?.normal).toBeUndefined();
    expect(normal.rows?.verify).toBeUndefined();
    expect(normal.views[0].handles).toHaveLength(0);
    const projection = prediction('normal-distance', 'foot');
    expect(projection.rows?.unitVector).toBeUndefined();
    expect(projection.rows?.projected).toBeUndefined();
    expect(projection.rows?.sumVectors).toBe('(M→C) = (M→F) + (F→C)');
    const transfer = prediction('height', 'section');
    expect(transfer.rows).toEqual({});
    expect(transfer.views[1].labels?.map((label) => label.text)).toEqual(expect.arrayContaining(['CC′ = 6', 'Исходная высота · 2']));
    expect(transfer.views[1].handles).toHaveLength(0);
    expect(transfer.views[1].labels?.map((label) => label.text)).not.toContain('F');
    const checked = frame(resting('height'), 'height');
    expect(checked.rows).toMatchObject({
      slope: 'y/(2√3) = z/h',
      plane: '6y − 2√3z = 0',
      projected: '|6 · 2√3| / (4√3) = 3',
      area: '2√3 · 6 / (4√3) = 3',
    });
    const reference = planeSection(HEIGHT).normal;
    const current = planeSection(TRANSFER_HEIGHT).normal;
    const arrows = checked.views[1].lines!.filter((line) => line.arrow);
    expect(arrows.map((line) => line.points)).toEqual([
      [M, reference],
      [M, current],
    ]);
    expect(dot(reference, current)).toBeCloseTo(Math.sqrt(3) / 2, 12);
    const initial = frame({ ...resting('height'), height: HEIGHT }, 'height');
    expect(initial.views[1].lines?.filter((line) => line.arrow)).toHaveLength(1);
  });

  it('shows the full normal, its normalization, the two intersecting perpendiculars and the projected vector', () => {
    const original = frame(resting('normal'), 'normal');
    const normal = original.views[1].lines!.find((l) => l.tone === 'red' && l.arrow)!;
    const { foot, peak, normal: direction, byNormal } = planeSection(HEIGHT);
    expect(dist(...(normal.points as [Vec, Vec]))).toBeCloseTo(2, 12);
    const projection = resting('normal-distance');
    const unitFrame = frame({ ...projection, project: 0 }, 'normal-distance');
    const e = unitFrame.views[1].lines!.find((l) => l.tone === 'red' && l.arrow)!;
    expect(dist(...(e.points as [Vec, Vec]))).toBeCloseTo(1, 12);
    const proof = frame(resting('foot'), 'foot');
    const across = proof.views[0].lines!.find((l) => l.tone === 'gold' && l.dashed)!;
    expect(dist(midpoint(across.points[0], across.points[1]), foot)).toBeLessThan(1e-12);
    for (const inPlane of [sub(across.points[1], across.points[0]), sub(peak, M)]) expect(dot(sub(C, foot), inPlane)).toBeCloseTo(0, 12);
    const projected = frame(projection, 'normal-distance');
    const g = scale(direction, byNormal);
    expect(
      projected.views[1].lines?.some((l) => l.tone === 'red' && l.arrow && dist(l.points[0], M) < 1e-12 && dist(l.points[1], g) < 1e-12),
    ).toBe(true);
    expect(dot(sub(C, g), direction)).toBeCloseTo(0, 12);
  });

  it('switches between the two bases of the same triangle and keeps the area equation', () => {
    const initial = resting('section');
    const { foot, peak } = planeSection(HEIGHT);
    for (const [areaBase, expected] of [
      [0, peak],
      [1, foot],
    ] as const) {
      const shown = frame({ ...initial, areaBase }, 'section');
      expect(shown.views[1].faces?.some((face) => face.points.every((at, i) => dist(at, [M, C, peak][i]) < 1e-12))).toBe(true);
      const altitude = shown.views[1].lines!.find((line) => line.width === 4.5 && line.tone === 'copper' && line.opacity === 1)!;
      expect(altitude.points).toEqual([C, expected]);
      expect(shown.rows?.twiceArea).toBe('MC · CC′ = MC′ · CF');
    }
  });

  it('waits for predictions and localizes the measured coordinate tuples', () => {
    const step = STEPS.find((item) => item.id === 'prism')!;
    const timeline = compile(step.actions, BASE);
    const unseen = stateAt(timeline, timeline.holds[0].at);
    expect(frame(unseen, step.id).rows?.unitRule).toBeUndefined();
    expect(wordsAt(timeline, step.question, timeline.holds[0].at).answer).toBeNull();
    setAppLocale('ru');
    expect(triple([0, ALTITUDE, 2])).toBe('(0; 2√3; 2)');
    expect(triple([Math.PI, 1.5, 2])).toMatch(/^≈\s*\(3,14; 1,50; 2\)$/);
    setAppLocale('en');
    expect(triple([0, ALTITUDE, 2])).toBe('(0, 2√3, 2)');
    expect(triple([Math.PI, 1.5, 2])).toMatch(/^≈\s*\(3\.14, 1\.50, 2\)$/);
  });
});
