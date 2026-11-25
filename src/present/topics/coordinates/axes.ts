import { add, mid, sub, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import type { DiagramFrame, DiagramHandle, DiagramLine, DiagramText, DiagramView } from '../../stage/diagram';
import { A, B, C, HEIGHT, M, PRISM_EYE, UP, bearing, bearingAt, onRay, prismFaces, prismVertices, top } from './model';
import { bearingLabel } from './readings';
import { angleMark, arrow, dotMark, label, polygon, rulers, stroke, sweep } from './rulers';
import { RIGHT_AXES } from './story';

const X = bearing(0);
const Y = bearing(90);
const TUNING_RADIUS = 2.35;
const STOPS = [60, 90];

function candidateHandle(origin: Vec, angle: number): DiagramHandle {
  return {
    at: onRay(origin, bearing(angle), TUNING_RADIUS),
    tone: 'teal',
    move(hand, initial) {
      const tip = onRay(origin, bearing(initial.angle), TUNING_RADIUS);
      const dx = hand.deltaAlong(origin, onRay(origin, X, 1));
      const dy = hand.deltaAlong(origin, onRay(origin, Y, 1));
      return { angle: bearingAt(add(tip, [dx, dy, 0]), origin, 35, 125, STOPS) };
    },
    settle: (state) => ({
      held: { angle: state.angle },
      answer:
        state.angle === 90
          ? RIGHT_AXES
          : state.angle < 90
            ? 'Острый угол между x и y станет прямым, если увеличить его до 90°. Ось z перпендикулярна основанию.'
            : 'Тупой угол между x и y станет прямым, если уменьшить его до 90°. Ось z перпендикулярна основанию.',
    }),
  };
}

function equalityTick(a: Vec, b: Vec): DiagramLine {
  const at = mid(a, b);
  const d = unit(sub(b, a))!;
  const side: Vec = [-d[1], d[0], 0];
  return stroke(onRay(at, side, -0.1), onRay(at, side, 0.1), 'ink', 2);
}

function drawChoice(s: State, step: string, flat: boolean): DiagramView {
  const origin: Vec = [s.ox, s.oy, 0];
  const y = bearing(s.angle);
  const atA = s.ox === A[0];
  const atM = s.ox === 0;
  const altitude = step === 'base-height';
  const faces = flat ? [polygon([A, B, C], 'blue', 0.13)] : [];
  const yLength = flat ? 3.18 + 0.45 * (s.ox + 2) : 3.95;
  const { lines, labels } = rulers(origin, X, y, [4.5 - (s.ox + 2), yLength, 2.8], flat);
  const points = [dotMark(A), dotMark(B), dotMark(C), dotMark(origin, 'gold', 5)];
  const handles: DiagramHandle[] = [];

  labels.push(label(A, atA ? 'O = A' : 'A', atA ? [-31, 30] : [-14, 17]), label(B, 'B', [7, 17]), label(C, 'C', [-11, -14]));
  if (!atA) labels.push(label(origin, atM ? 'O = M' : 'O', [-28, 32], 'gold'));
  if (!flat) labels.push(label(top(C, HEIGHT), 'C′', [8, -15]));
  if (flat) {
    lines.unshift({ points: [A, B, C, A], tone: 'ink', width: 2 });
    labels.push(label([-0.1, 4.57, 0], 'Основание ABC · вид сверху', [0, -8], 'muted', 19));
    if (s.gram === 0 && s.midline === 0) lines.push(equalityTick(A, B), equalityTick(B, C), equalityTick(C, A));
  }

  if (s.angleMark > 0) {
    const firstRay = altitude && atM ? sub(A, M) : X;
    lines.push({ ...angleMark(origin, firstRay, y, s.angle === 90, flat ? 0.68 : 0.52), opacity: s.angleMark });
    if (flat && step === 'try-rulers')
      labels.push({
        ...label(onRay(origin, bearing(s.angle / 2), 1.02), bearingLabel(s.angle), [6, -5], 'gold', 21),
        opacity: s.angleMark,
      });
  }
  if (s.midline > 0) {
    points.push({ ...dotMark(M, 'gold'), opacity: s.midline });
    if (!atM) labels.push({ ...label(M, 'M', [1, 26], 'gold'), opacity: s.midline });
    lines.push({ ...stroke(M, C, 'teal', 3.1), opacity: s.midline });
    if (flat && s.baseCalc > 0) {
      faces.push(polygon([A, M, C], 'gold', 0.24 * s.baseCalc));
      for (const mark of [
        label(mid(A, C), 'AC = 4', [-36, 0], 'ink', 20),
        label(mid(A, M), 'AM = 2', [-3, 28], 'copper', 20),
        label(mid(M, C), 'CM = 2√3', [51, -5], 'teal', 20),
      ])
        labels.push({ ...mark, opacity: s.baseCalc });
    }
  }
  if (step === 'try-rulers' && flat) {
    lines.push({ points: sweep(origin, TUNING_RADIUS, 35, 125), dashed: true, tone: 'muted', opacity: 0.8 });
    for (const angle of STOPS)
      lines.push(stroke(onRay(origin, bearing(angle), TUNING_RADIUS - 0.1), onRay(origin, bearing(angle), TUNING_RADIUS + 0.1), 'ink'));
    handles.push(candidateHandle(origin, s.angle));
  }
  if (s.gram > 0) {
    const u = add(origin, X);
    const v = add(origin, y);
    faces.push(polygon([origin, u, v], 'gold', s.gram * 0.45));
    lines.push(
      ...[arrow(origin, u, 'copper', 4), arrow(origin, v, 'teal', 4), stroke(u, v, 'gold', 2)].map((line) => ({
        ...line,
        opacity: s.gram,
      })),
    );
    if (flat) labels.push(label(u, 'U', [10, 20], 'copper'), label(v, 'V', [-18, -7], 'teal'));
  }
  const common = { lines, labels, points, faces, handles };
  if (flat) return { ...common, rect: [0.54, 0, 0.46, 1], target: [-0.62, 1.93, 0], radius: 3.47, eye: UP, up: Y };
  return {
    ...common,
    rect: [0, 0, 0.54, 1],
    target: [0, 1.55, 1.08],
    radius: 3.15,
    eye: PRISM_EYE,
    solids: [{ vertices: prismVertices(HEIGHT), faces: prismFaces, tone: 'blue', opacity: 0.67, fillOpacity: 0.26 }],
  };
}

export function axesFrame(s: State, step: string): DiagramFrame {
  const rows: Record<string, DiagramText> = {};
  if (step === 'try-rulers') {
    rows.unitRule = '1 по x = 1 по y = 1 по z';
    rows.axisDirection = 'z ∥ CC′, CC′ ⟂ (ABC)';
    rows.axisangle = bearingLabel(s.angle);
    if (s.angle === 90) rows.pair = 'x ⟂ y';
  }
  if (s.gram > 0) {
    rows.axisangle = '60°';
    rows.obliqueVectors = 'u (1; 0) и v (0; 1)';
  }
  if (s.dotRead > 0) rows.actualDot = 'cos 60° = 1/2';
  if (s.sumRead > 0) rows.componentSum = '1 × 0 + 0 × 1 = 0';
  if (step === 'base-height') {
    rows.sides = 'AB = BC = CA = 4';
    if (s.midline > 0.99) rows.baseline = 'AM = MB = 2';
    if (s.baseCalc > 0.99) rows.altitude = '√(4² − 2²) = 2√3';
  }
  return {
    views: [drawChoice(s, step, false), drawChoice(s, step, true)],
    rows,
    instruction: step === 'try-rulers' ? 'На виде сверху поверните ось y за кольцо.' : undefined,
    choices:
      step === 'try-rulers'
        ? [
            {
              label: 'Направление оси y',
              options: [
                { id: 'edge', label: '60°', set: { angle: 60 }, selected: s.angle === 60 },
                { id: 'perpendicular', label: '90°', set: { angle: 90 }, selected: s.angle === 90 },
              ],
            },
          ]
        : undefined,
  };
}
