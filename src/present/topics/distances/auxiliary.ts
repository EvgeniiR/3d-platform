import { add, dist, scale, sub, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { rightAngle, type DiagramFrame, type DiagramView } from '../../stage/diagram';
import { cm, dashed, label, line, point } from './drawing';
import { HEIGHT, lower, projectedWitness, TILTED_PLANE, UPPER, upper } from './model';

export const RAIL = 6.55;
export const TRACK_EYE: Vec = [5.2, -7.6, 3.2];

function projectionRectangle(length: number, translation: number, opacity: number): DiagramView {
  const half = length / 2;
  const c: Vec = [-half, HEIGHT, 0];
  const d: Vec = [half, HEIGHT, 0];
  const cFoot: Vec = [-half, 0, 0];
  const dFoot: Vec = [half, 0, 0];
  const y = HEIGHT * (1 - translation);
  return {
    rect: [0.64, 0.04, 0.355, 0.92],
    eye: [0, 0, 1],
    up: [0, 1, 0],
    target: [0, HEIGHT / 2 + 0.45, 0],
    radius: 4.65,
    faces: [{ points: [c, d, dFoot, cFoot], tone: 'copper', opacity: 0.11 * opacity }],
    lines: [
      line(c, d, 'copper', 3.5, opacity),
      dashed(c, cFoot, opacity, 'copper'),
      dashed(d, dFoot, opacity, 'copper'),
      line(cFoot, dFoot, 'copper', 3.5, translation * opacity),
      line([-half, y, 0], [half, y, 0], 'gold', 3.6, 4 * translation * (1 - translation) * opacity),
      { ...rightAngle(cFoot, c, dFoot, 0.35, 'ink'), opacity: opacity * translation },
      { ...rightAngle(dFoot, d, cFoot, 0.35, 'ink'), opacity: opacity * translation },
    ],
    points: [
      point(c, 'copper', 4.8, opacity),
      point(d, 'copper', 4.8, opacity),
      point(cFoot, 'gold', 4.8, opacity),
      point(dFoot, 'gold', 4.8, opacity),
    ],
    labels: [
      { ...label([0, HEIGHT + 1.5, 0], 'Плоскость через b и b′', 'ink', 0, 0, opacity), size: 23 },
      label(c, 'C', 'copper', -7, -16, opacity),
      label(d, 'D', 'copper', 7, -16, opacity),
      label(cFoot, 'C′', 'gold', -8, 19, opacity),
      label(dFoot, 'D′', 'gold', 8, 19, opacity),
      label([0, 0, 0], 'C′D′ ∥ CD', 'ink', 0, 27, opacity * translation),
    ],
  };
}

/** Show the two actual orthogonal feet before transporting the line as a whole. */
export function auxiliary(state: State, step: string): DiagramFrame {
  const { c, d, cFoot, dFoot, foot, onPlane } = projectedWitness(state.tilt);
  const flat = state.tilt === 0;
  const shape = [onPlane(-5.6, -4.5), onPlane(5.6, -4.5), onPlane(5.6, 4.5), onPlane(-5.6, 4.5)];
  const r = lower(-2.15);
  const reference = (k: number) => add(r, scale(UPPER, k));
  const left = upper(-RAIL);
  const right = upper(RAIL);
  const amount = state.translation;
  const displacement = scale(sub(cFoot, c), amount);
  const referenceOpacity = 1 - 0.65 * (state.tilt / TILTED_PLANE);
  const lines = [
    line(lower(-RAIL), lower(RAIL), 'teal', 4.3),
    line(left, right, 'copper', 4.3),
    dashed(c, cFoot, 0.92, 'copper'),
    dashed(d, dFoot, 0.92, 'copper'),
    dashed(reference(-4.1), reference(5), referenceOpacity, 'copper'),
    { ...line(reference(3.05), reference(4.25), 'copper', 3.2, referenceOpacity), arrow: true },
    { ...line(upper(4.15), upper(5.35), 'copper', 3.2), arrow: true },
    rightAngle(cFoot, c, add(cFoot, [1, 0, 0]), 0.36, 'ink'),
    rightAngle(dFoot, d, add(dFoot, [1, 0, 0]), 0.36, 'ink'),
  ];
  const labels = [
    label(lower(-RAIL), 'a', 'teal', -13, -10),
    label(right, 'b', 'copper', 13, -12),
    label(shape[0], flat ? 'α' : 'β', 'teal', -4, -12),
    label(r, 'R', 'teal', -10, 17),
    label(reference(5), 'c', 'copper', 13, 5, referenceOpacity),
    label(c, 'C', 'copper', -12, -17),
    label(d, 'D', 'copper', 10, -17),
    label(cFoot, 'C′', 'gold', -13, 18),
    label(dFoot, 'D′', 'gold', 13, 17),
  ];
  if (amount > 0) {
    lines.push(line(add(left, displacement), add(right, displacement), amount === 1 ? 'copper' : 'gold', 3.25));
    labels.push(label(foot(right), 'b′', 'copper', 15, -7, Math.max(0, 4 * amount - 3)));
  }
  const spatial: DiagramView = {
    rect: [0, 0, 1 - 0.37 * state.projectionInset, 1],
    eye: TRACK_EYE,
    target: [0, 0, 0.58],
    radius: 5.3,
    minWidth: 16.8,
    faces: [
      { points: shape, tone: 'teal', opacity: 0.16, outline: true },
      { points: [c, d, dFoot, cFoot], tone: 'copper', opacity: 0.13 * state.projectionInset },
    ],
    lines,
    points: [point(r, 'teal', 4.1), point(c, 'copper', 5), point(d, 'copper', 5), point(cFoot, 'gold', 4.8), point(dFoot, 'gold', 4.8)],
    labels,
  };
  return {
    views: state.projectionInset > 0 ? [spatial, projectionRectangle(dist(c, d), amount, state.projectionInset)] : [spatial],
    rows: { distanceC: cm(dist(c, cFoot)), distanceD: cm(dist(d, dFoot)) },
    choices:
      step === 'plane-through-a'
        ? [
            {
              label: 'Плоскость через a',
              options: [
                { id: 'inclined', label: 'Наклонная β', set: { tilt: TILTED_PLANE }, selected: !flat },
                { id: 'parallel', label: 'Через прямую c', set: { tilt: 0 }, selected: flat },
              ],
            },
          ]
        : undefined,
  };
}
