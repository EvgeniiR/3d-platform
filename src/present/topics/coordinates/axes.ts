import { add, mid, sub, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import type { DiagramFrame, DiagramHandle, DiagramLine, DiagramText, DiagramView } from '../../stage/diagram';
import {
  A,
  B,
  C,
  HEIGHT,
  M,
  PRISM_EYE,
  UP,
  bearing,
  bearingAt,
  cubeFaces,
  cubeVertices,
  onRay,
  prismFaces,
  prismVertices,
  top,
} from './model';
import { bearingLabel } from './readings';
import { angleMark, arrow, dotMark, label, polygon, rulers, stroke, sweep } from './rulers';

const X: Vec = [1, 0, 0];
const Y: Vec = [0, 1, 0];
const D: Vec = [-2, 4, 0];
const tuningRadius = 2.35;

function candidateHandle(origin: Vec, angle: number): DiagramHandle {
  return {
    at: onRay(origin, bearing(angle), tuningRadius),
    tone: 'teal',
    move(hand, initial) {
      const base: Vec = [initial.ox, initial.oy, 0];
      const tip = onRay(base, bearing(initial.angle), tuningRadius);
      const dx = hand.deltaAlong(base, onRay(base, X, 1)),
        dy = hand.deltaAlong(base, onRay(base, Y, 1));
      return { angle: bearingAt(add(tip, [dx, dy, 0]), base, 35, 125, [60, 90]) };
    },
    settle: (state) => ({
      held: { angle: state.angle },
      answer:
        state.angle === 90
          ? 'Оси x и y перпендикулярны при угле 90°. Ось z перпендикулярна основанию при любом повороте y.'
          : state.angle < 90
            ? 'Острый угол между x и y станет прямым, если увеличить его до 90°. Ось z перпендикулярна основанию.'
            : 'Тупой угол между x и y станет прямым, если уменьшить его до 90°. Ось z перпендикулярна основанию.',
    }),
  };
}

function equalityTick(a: Vec, b: Vec): DiagramLine {
  const at = mid(a, b),
    d = unit(sub(b, a))!;
  const side: Vec = [-d[1], d[0], 0];
  return stroke(onRay(at, side, -0.1), onRay(at, side, 0.1), 'ink', 2);
}

const cubePairs = [
  { a: X, b: Y, axes: 'x, y', text: 'x ⟂ y' },
  { a: X, b: UP, axes: 'x, z', text: 'x ⟂ z' },
  { a: Y, b: UP, axes: 'y, z', text: 'y ⟂ z' },
];
function drawChoice(s: State, step: string, flat: boolean): DiagramView {
  const cube = s.plate === 0,
    givens = step === 'prism-data';
  const origin: Vec = [s.ox, s.oy, 0],
    y = bearing(s.angle);
  const left = Math.abs(s.ox + 2) < 1e-8 && s.oy === 0,
    middle = Math.abs(s.ox) < 1e-8 && s.oy === 0;
  const yLength = cube ? 4.5 : flat ? 3.2 + 0.42 * (s.ox + 2) : 4.03;
  const axes = rulers(origin, X, y, [4.52 - (s.ox + 2), yLength, cube ? 4.5 : 2.7], flat);
  const lines = givens ? [] : axes.lines,
    labels = givens ? [] : axes.labels;
  const corners = cube ? [A, B, [2, 4, 0] as Vec, D] : [A, B, C];
  const faces = flat ? [polygon(corners, 'blue', 0.14)] : [];
  const points = [dotMark(A), dotMark(B), dotMark(cube ? D : C)];
  const handles: DiagramHandle[] = [];
  labels.push(
    label(A, left && !givens ? 'O = A' : 'A', left && !givens ? [-38, 32] : [-14, 17]),
    label(B, 'B', [8, 17]),
    label(cube ? D : C, cube ? 'D' : 'C', [-12, -15]),
  );
  if (!givens) points.push(dotMark(origin, 'gold', 5));
  if (!cube && !flat) labels.push(label(top(C, HEIGHT), 'C′', [7, -16]));
  if (!left) labels.push(label(origin, middle ? 'O = M' : 'O', [-36, 33], 'gold'));
  if (flat) {
    lines.unshift({ points: [...corners, corners[0]], tone: 'ink', width: 1.8 });
    labels.push(label([-0.57, 4.64, 0], 'Основание ABC · вид сверху', [0, -10], 'muted', 19));
  }
  if (givens || (step === 'prism' && s.gram === 0)) {
    if (flat) {
      lines.push(equalityTick(A, B), equalityTick(B, C), equalityTick(C, A));
      if (givens) labels.push(label(mid(A, B), 'AB = 4', [0, 28], 'ink', 19));
    } else {
      faces.push(polygon([A, B, C], 'teal', 0.2));
      lines.push(stroke(C, top(C, HEIGHT), 'blue', 3), angleMark(C, unit(sub(A, C))!, UP, true, 0.44));
      if (givens) labels.push(label(mid(C, top(C, HEIGHT)), 'CC′ = 2', [39, 0], 'blue', 19));
    }
  }
  if (cube && s.angleMark > 0) {
    const pair = cubePairs[s.cubePair];
    if (s.cubePair < s.cubeChecked) lines.push(angleMark(A, pair.a, pair.b, true, 0.98));
    if (s.cubePair) for (const axis of [pair.a, pair.b]) lines.push(stroke(A, onRay(A, axis, 3.8), 'gold', 4));
  } else if (s.angleMark > 0) {
    const firstRay = step === 'base-height' ? sub(A, M) : X;
    lines.push({ ...angleMark(origin, firstRay, y, s.angle === 90, flat ? 0.68 : 0.52), opacity: s.angleMark });
    if (flat && !s.gram && step !== 'base-height')
      labels.push({
        ...label(onRay(origin, bearing(s.angle / 2), 1.01), bearingLabel(s.angle), [4, -5], 'gold', 21),
        opacity: s.angleMark,
      });
  }
  if (s.midline > 0) {
    lines.push({ ...stroke(M, C, 'teal', 2.6, true), opacity: s.midline });
    points.push({ ...dotMark(M, 'teal'), opacity: s.midline });
    if (!middle) labels.push({ ...label(M, 'M', [1, 27], 'teal'), opacity: s.midline });
    if (!flat) lines.push({ ...stroke(C, top(C, HEIGHT), 'blue', 3.2), opacity: s.midline });
    if (flat && step === 'base-height') {
      faces.push(polygon([A, M, C], 'gold', 0.24));
      labels.push(label(mid(A, C), 'AC = 4', [-29, -1], 'ink', 19), label(mid(A, M), 'AM = 2', [2, 40], 'copper', 19));
    }
  }
  if (step === 'try-rulers' && flat && !s.gram) {
    lines.push({ points: sweep(origin, tuningRadius, 35, 125), dashed: true, tone: 'muted', opacity: 0.77 });
    for (const angle of [60, 90])
      lines.push(stroke(onRay(origin, bearing(angle), tuningRadius - 0.08), onRay(origin, bearing(angle), tuningRadius + 0.08), 'ink'));
    handles.push(candidateHandle(origin, s.angle));
  }
  if (s.gram > 0) {
    const u = add(origin, X),
      v = add(origin, y);
    faces.push(polygon([origin, u, v], 'gold', s.gram * 0.45));
    const edges = [arrow(origin, u, 'copper', 4), arrow(origin, v, 'teal', 4), stroke(u, v, 'gold', 2)];
    lines.push(...edges.map((line) => ({ ...line, opacity: s.gram })));
    if (flat) labels.push(label(u, 'U', [10, 20], 'copper'), label(v, 'V', [-18, -7], 'teal'));
  }
  const common = { lines, labels, points, faces, handles };
  if (flat) return { ...common, rect: [0.57, 0, 0.43, 1], target: [-0.65, 1.7, 0], radius: 3.46, eye: UP, up: Y };
  const solid = cube ? { vertices: cubeVertices, faces: cubeFaces } : { vertices: prismVertices(HEIGHT), faces: prismFaces };
  return {
    ...common,
    rect: cube ? [0, 0, 1, 1] : [0, 0, 0.57, 1],
    target: cube ? [0, 2, 2] : [0, 1.55, 1.08],
    radius: cube ? 3.9 : 3.4,
    eye: cube ? [5, -7, 4.7] : PRISM_EYE,
    solids: [{ ...solid, tone: 'blue', opacity: 0.67, fillOpacity: 0.26 }],
  };
}

export function axesFrame(s: State, step: string): DiagramFrame {
  const cube = s.plate === 0;
  const rows: Record<string, DiagramText> = {};
  if (cube) {
    rows.checkedPairs = cubePairs
      .slice(0, s.cubeChecked)
      .map((pair) => pair.text)
      .join(', ');
    if (step === 'cube-pairs') rows.candidatePair = cubePairs[s.cubePair].axes;
  }
  if (step === 'prism-data' || (step === 'prism' && !s.gram)) {
    rows.sides = 'AB = BC = CA = 4';
    rows.upright = 'CC′ = 2, CC′ ⟂ (ABC)';
  }
  if (!cube && s.angleMark > 0) rows.axisangle = bearingLabel(s.angle);
  if (step === 'try-rulers') rows.axisDirection = 'z ∥ CC′, CC′ ⟂ (ABC)';
  if (s.gram > 0) rows.obliqueVectors = 'u (1; 0) и v (0; 1)';
  if (s.dotRead > 0) rows.actualDot = 'cos 60° = 1/2';
  if (s.sumRead > 0) rows.componentSum = '1 × 0 + 0 × 1 = 0';
  if (s.midline > 0 && step !== 'return') {
    rows.baseline = 'AM = MB = 2';
    if (s.ox === 0) rows.vertical = 'z ∥ CC′';
    if (step === 'base-height' && s.baseCalc > 0) rows.altitude = '√(4² − 2²) = 2√3';
  }
  if (step === 'return' && s.plate === 1) {
    rows.pair = '∠BAC = 60°';
    rows.axisangle = 'AB ⟂ MC';
    rows.vertical = 'z ∥ CC′';
  }
  return {
    views: cube ? [drawChoice(s, step, false)] : [drawChoice(s, step, false), drawChoice(s, step, true)],
    rows,
    instruction: step === 'try-rulers' ? 'На виде сверху поверните ось y за кольцо.' : undefined,
  };
}
