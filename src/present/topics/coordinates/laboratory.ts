import { add, dist, dot, mid, scale, sub, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import type { DiagramFrame, DiagramHandle, DiagramLine, DiagramText, DiagramView } from '../../stage/diagram';
import {
  A,
  ALTITUDE,
  B,
  C,
  HEIGHT,
  M,
  PRISM_EYE,
  UP,
  bearingAt,
  cartesianFrame,
  clamp,
  detent,
  onRay,
  pointCoordinates,
  prismFaces,
  prismVertices,
  top,
  vectorComponents,
  type CartesianFrame,
} from './model';
import { triple, valueOf } from './readings';
import { angleMark, arrow, dotMark, label, polygon, rulers, stroke, sweep } from './rulers';

const PEAK = top(C, HEIGHT);
const VECTOR = sub(PEAK, A);
const TURN_RADIUS = 1.25;

function originHandle(origin: Vec): DiagramHandle {
  return {
    at: origin,
    tone: 'gold',
    move(hand, initial) {
      const dx = hand.deltaAlong(M, [1, 0, 0]);
      const dy = hand.deltaAlong(M, [0, 1, 0]);
      return {
        ox: detent(clamp(initial.ox + dx, -1.25, 1.25), [0], 0.08),
        oy: detent(clamp(initial.oy + dy, -0.75, 1.45), [0], 0.08),
      };
    },
  };
}

function turnHandle(frame: CartesianFrame): DiagramHandle {
  return {
    at: onRay(frame.origin, frame.x, TURN_RADIUS),
    tone: 'copper',
    move(hand) {
      const start = onRay(frame.origin, frame.x, TURN_RADIUS);
      const dx = hand.deltaAlong(M, [1, 0, 0]);
      const dy = hand.deltaAlong(M, [0, 1, 0]);
      return { turn: bearingAt(add(start, [dx, dy, 0]), frame.origin, -55, 70, [0, 30, 60]) };
    },
  };
}

function componentWalk(origin: Vec, x: Vec, target: Vec, progress: number, flat: boolean): DiagramLine[] {
  const delta = sub(target, origin);
  const projectedX = onRay(origin, x, dot(delta, x));
  const projectedXY: Vec = [target[0], target[1], origin[2]];
  const knots = [origin, projectedX, projectedXY, target];
  const tones = ['copper', 'teal', 'blue'] as const;
  const ranges = knots.slice(1).map((k, i) => dist(k, knots[i]));
  let remaining = ranges.reduce((total, segment) => total + segment, 0) * progress;
  const lines: DiagramLine[] = [];
  for (let i = 0; i < (flat ? 2 : 3); i++) {
    const a = knots[i];
    if (ranges[i] > 1e-8 && remaining > 0) {
      const b = add(a, scale(sub(knots[i + 1], a), Math.min(1, remaining / ranges[i])));
      lines.push(stroke(a, b, tones[i], 4.5));
    }
    remaining -= ranges[i];
  }
  return lines;
}

function componentLabel(name: string, value: number): string {
  const measure = valueOf(value);
  return name + (measure.startsWith('≈') ? ' ' : ' = ') + measure;
}

/** Both views are fixed in the world. Only the measuring frame and its orthogonal components move. */
function fixedPrismView(flat: boolean, drawing: Pick<DiagramView, 'faces' | 'lines' | 'labels' | 'points' | 'handles'>): DiagramView {
  if (flat)
    return {
      ...drawing,
      rect: [0.56, 0, 0.44, 1],
      target: [0.18, 0.85, 0],
      eye: UP,
      up: [0, 1, 0],
      radius: 3.65,
      faces: [polygon([A, B, C], 'blue', 0.14), ...(drawing.faces ?? [])],
      lines: [{ points: [A, B, C, A], tone: 'muted', width: 1.8 }, ...(drawing.lines ?? [])],
    };
  return {
    ...drawing,
    rect: [0, 0, 0.56, 1],
    target: [0, 1.55, 1.04],
    radius: 3.3,
    eye: PRISM_EYE,
    solids: [{ vertices: prismVertices(HEIGHT), faces: prismFaces, tone: 'blue', opacity: 0.67, fillOpacity: 0.26 }],
  };
}

function labView(s: State, step: string, frame: CartesianFrame, flat: boolean): DiagramView {
  const { origin, x, y } = frame;
  const handsOn = step === 'translate' || step === 'rotate';
  const axes = rulers(origin, x, y, [flat ? 2.22 : 2.55, step === 'address' ? 3.86 : 2.12, 2.62], flat);
  const address = componentWalk(origin, x, PEAK, s.walk, flat).map((segment) => ({
    ...segment,
    width: 4.5 - 2.8 * s.vectorRead,
    opacity: 1 - 0.54 * s.vectorRead,
    dashed: s.vectorRead > 0.96,
  }));
  const components = componentWalk(A, x, PEAK, s.vectorRead, flat);
  const lines: DiagramLine[] = [...axes.lines, angleMark(origin, x, y, true, 0.4), ...address, ...components];
  const labels = [...axes.labels, label(A, 'A', [-18, 14]), label(flat ? C : PEAK, flat ? 'C' : 'C′', [0, -18]), label(B, 'B', [9, 16])];
  if (!flat && step === 'address') labels.push(label(C, 'C', [10, 15]), label(mid(C, PEAK), 'CC′ = 2', [41, 1], 'blue', 19));
  if (step === 'displacement' && s.vectorRead > 0.99) {
    const [dx, dy, dz] = vectorComponents(VECTOR, frame);
    const afterX = onRay(A, x, dx);
    if (flat)
      labels.push(
        label(mid(A, afterX), componentLabel('Δx', dx), [-16, 53], 'copper', 19),
        label(mid(afterX, C), componentLabel('Δy', dy), [-49, -2], 'teal', 19),
      );
    else labels.push(label(mid(C, PEAK), componentLabel('Δz', dz), [36, 1], 'blue', 19));
  }
  const faces = [];
  if (step === 'length' && s.lengthRead > 0) {
    const base = s.lengthRead;
    const rising = Math.max(0, (base - 0.35) / 0.65);
    faces.push(polygon([A, M, C], 'gold', base * 0.32));
    lines.push({ ...stroke(A, C, 'gold', flat ? 3.4 : 2.5), opacity: base });
    if (flat) labels.push({ ...label(mid(A, C), 'AC = 4', [-34, -10], 'gold'), opacity: base });
    if (!flat && rising > 0) {
      faces.push(polygon([A, C, PEAK], 'blue', rising * 0.29));
      lines.push({ ...angleMark(C, sub(A, C), UP, true, 0.46), opacity: rising });
      labels.push({ ...label(mid(A, PEAK), 'AC′ = 2√5', [-27, -23], 'gold', 24), opacity: rising });
    }
  }
  const points = [dotMark(A), dotMark(flat ? C : PEAK, 'teal', 4), dotMark(origin, 'gold')];
  const atMidpoint = s.ox === 0 && s.oy === 0;
  labels.push(label(origin, atMidpoint ? 'O = M' : 'O', flat ? [-43, 34] : [-38, 30], 'gold'));
  if (s.trail > 0 && dist(M, origin) > 0.03) {
    lines.push({ ...stroke(M, origin, 'muted', 1.7, true), opacity: s.trail });
    points.push({ ...dotMark(M, 'muted', 3), opacity: s.trail });
    labels.push({ ...label(M, 'M', [-15, 31], 'muted'), opacity: s.trail });
  }
  if (s.chord > 0 && !flat) {
    lines.push(arrow(A, onRay(A, VECTOR, s.chord), 'gold', 4.4));
  }
  if (flat && s.turn !== 0) {
    lines.push(stroke(origin, onRay(origin, [1, 0, 0], 2.1), 'muted', 1.3, true));
  }
  const handles: DiagramHandle[] = [];
  if (handsOn && flat) {
    handles.push(originHandle(origin));
    if (step === 'rotate') {
      lines.push({ points: sweep(origin, TURN_RADIUS, -55, 70), tone: 'muted', dashed: true, width: 1.4 });
      handles.push(turnHandle(frame));
    }
  }
  return fixedPrismView(flat, { lines, labels, points, handles, faces });
}

/** The physical givens are present even when this is the first view of the lesson. */
function targetPlaneView(axesProgress: number, flat: boolean): DiagramView {
  const lines: DiagramLine[] = [];
  const labels = [label(A, 'A', [-14, 15]), label(B, 'B', [12, 15]), label(C, 'C', flat ? [9, -12] : [9, 13])];
  const points = [dotMark(A), dotMark(B), dotMark(C)];
  const faces = flat ? [] : [polygon([A, B, PEAK], 'teal', 0.41)];
  if (flat) {
    labels.push(label([0.05, 4.11, 0], 'Основание ABC · вид сверху', [0, -13], 'muted', 19));
    if (axesProgress === 0) labels.push(label(mid(A, B), 'AB = 4', [0, 24], 'copper', 20));
  } else {
    lines.push({ points: [A, B, PEAK, A], tone: 'teal', width: 3.1 });
    lines.push(stroke(C, PEAK, 'blue', 3.2));
    points.push(dotMark(PEAK, 'teal', 5));
    labels.push(label(PEAK, 'C′', [7, -16], 'teal'), label(scale(PEAK, 0.52), 'ABC′', [-19, -18], 'teal', 23));
    labels.push(label(mid(C, PEAK), 'CC′ = 2', [44, 0], 'blue', 20));
  }
  if (axesProgress > 0) {
    const axes = rulers(M, [1, 0, 0], [0, 1, 0], [2.74, 3.89, 2.58], flat);
    lines.push({ ...stroke(A, B, 'copper', 3.4), opacity: axesProgress });
    lines.push(...axes.lines.map((line) => ({ ...line, opacity: axesProgress })));
    lines.push({ ...angleMark(M, [1, 0, 0], [0, 1, 0], true, 0.49), opacity: axesProgress });
    points.push({ ...dotMark(M, 'gold'), opacity: axesProgress });
    labels.push({ ...label(M, 'O = M', flat ? [-34, 30] : [-41, 29], 'gold'), opacity: axesProgress });
    if (flat && axesProgress > 0.68) labels.push(label(mid(M, C), 'CM = 2√3', [54, -3], 'teal', 20));
    labels.push(...axes.labels.map((item) => ({ ...item, opacity: axesProgress })));
  }
  return fixedPrismView(flat, { lines, labels, points, faces });
}

export function laboratory(s: State, step: string): DiagramFrame {
  if (step === 'restore-frame') {
    const rows: Record<string, DiagramText> = { targetPlane: '(ABC′)' };
    if (s.planeAxes === 1) {
      rows.pair = 'Ox вдоль AB, Oy вдоль MC';
      rows.altitude = 'CM = √(4² − 2²) = 2√3';
      rows.pointC = triple([0, ALTITUDE, HEIGHT]);
    } else {
      rows.sides = 'AB = BC = CA = 4';
      rows.upright = 'CC′ = 2, CC′ ⟂ (ABC)';
    }
    return { views: [targetPlaneView(s.planeAxes, false), targetPlaneView(s.planeAxes, true)], rows };
  }
  const basis = cartesianFrame([s.ox, s.oy, 0], s.turn);
  const rows: Record<string, DiagramText> = {};
  if (s.walk > 0.96) rows.pointC = triple(pointCoordinates(PEAK, basis));
  if (s.vectorRead > 0.98) {
    rows.pointA = triple(pointCoordinates(A, basis));
    rows.difference = triple(vectorComponents(VECTOR, basis));
    if (step === 'displacement') rows.xChange = '0 − (−2) = 2';
    if (s.lengthRead > 0.99) rows.norm = '2√5';
  }
  if (step === 'length') {
    delete rows.pointA;
    delete rows.pointC;
    if (s.lengthRead > 0.99) rows.squares = 'AC² = 4 + 12 = 16\nAC′² = 16 + 4 = 20';
  }
  if (step === 'translate' && s.trail > 0) {
    delete rows.norm;
    rows.shift = triple(basis.origin);
  }
  if (step === 'rotate' && s.turn === 30) rows.norm = '√(12 + 4 + 4) = 2√5';
  return {
    views: [labView(s, step, basis, false), labView(s, step, basis, true)],
    rows,
    instruction:
      step === 'rotate'
        ? 'Передвигайте O или вращайте оси за кольцо x на виде сверху.'
        : step === 'translate'
          ? 'Передвиньте начало O на виде сверху.'
          : undefined,
  };
}
