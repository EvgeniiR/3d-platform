import { add, cross, dist, scale, sub, unit, type Vec } from '../../../geometry/vec';
import { arc, rightAngle, type DiagramLabel, type DiagramLine, type DiagramView } from '../../stage/diagram';
import { degreeText, point, stroke, tag } from './drawing';
import { O, onCommonSide } from './model';

function equalityTick(p: Vec, opacity: number, tone: 'gold' | 'teal'): DiagramLine {
  const middle = scale(p, 0.69);
  const across = scale(unit(cross([0, 0, 1], p))!, 0.082);
  return stroke(sub(middle, across), add(middle, across), tone, 3.3, opacity);
}

function angleReading(name: string, angle: number): string {
  const value = degreeText(angle);
  return name + (value.startsWith('≈') ? ' ' : ' = ') + value;
}

/** The two original triangles undergo separate rigid rotations about OA. No screen angle is measured on the oblique solid. */
export function comparisonPlate(
  a: Vec,
  foot: Vec,
  q: Vec,
  elevation: number,
  comparison: number,
  visibility: number,
  equalRadii: number,
  sides: number,
  showMeasures: boolean,
): DiagramView {
  const A = onCommonSide(a, a),
    H = onCommonSide(a, foot),
    Q = onCommonSide(a, q);
  const hasFoot = dist(O, H) > 1e-7;
  const samePoint = dist(H, Q) < 1e-7;
  const flat = dist(A, H) < 1e-7;
  const sameRay = hasFoot && Math.abs(elevation - comparison) < 1e-7;
  const lines: DiagramLine[] = [stroke(O, Q, 'gold', 3.5), stroke(O, A, 'copper', 3.4)];
  const labels: DiagramLabel[] = [
    tag(O, hasFoot ? 'O' : 'O = H', 'ink', [-10, 15]),
    tag(A, flat ? (samePoint ? 'A = H = Q' : 'A = H') : 'A', 'copper', [9, 13]),
    tag([0.23, 2.92, 0], 'Углы в натуральную величину', 'ink', [0, 0]),
    { ...tag([1.3, -0.71, 0], showMeasures ? angleReading('∠AOQ', comparison) : '∠AOQ', 'gold', [0, 0]), size: 22 },
  ];
  const points = [point(O, 'ink'), point(A, 'copper'), point(Q, 'gold')];
  if (hasFoot) {
    // The shorter stroke stays visible when the rays coincide.
    lines.push(stroke(O, H, 'teal', sameRay ? 2.25 : 3.5), { ...arc(O, A, H, 0.46, 'teal'), width: 3.2 });
    labels.push({ ...tag([-0.89, -0.71, 0], showMeasures ? angleReading('∠AOH', elevation) : '∠AOH', 'teal', [0, 0]), size: 22 });
    if (!samePoint) points.push(point(H, 'teal'));
  }
  if (Math.abs(comparison - 90) < 1e-7) lines.push(rightAngle(O, A, Q, 0.5, 'gold'));
  else if (Math.abs(comparison - 180) < 1e-7) {
    const points = Array.from({ length: 41 }, (_, i): Vec => [0.7 * Math.cos((Math.PI * i) / 40), 0.7 * Math.sin((Math.PI * i) / 40), 0]);
    lines.push({ points, tone: 'gold', width: 3.2 });
  } else lines.push({ ...arc(O, A, Q, 0.7, 'gold'), width: 3.2 });
  if (samePoint) {
    if (!flat) labels.push(tag(Q, 'H = Q', 'teal', [10, -16]));
  } else {
    if (hasFoot && !flat) labels.push(tag(H, 'H', 'teal', sameRay ? [-9, 17] : [12, 8]));
    labels.push(tag(Q, 'Q', 'gold', [0, -17]));
  }
  if (equalRadii > 1 - 1e-7 && hasFoot && !samePoint) {
    lines.push(equalityTick(H, 1, 'teal'), equalityTick(Q, 1, 'gold'));
    labels.push({ ...tag([0.22, -1.12, 0], sides > 0.99 && showMeasures ? 'Минимум при Q = H' : 'OH = OQ', 'ink', [0, 0]), size: 22 });
  }
  if (sides > 0.005) {
    lines.push(stroke(A, H, 'teal', 3.2, sides), stroke(A, Q, 'gold', 3.2, sides));
  }
  return {
    rect: [0.515, 0.03, 0.475, 0.93],
    target: [0.23, 0.83, 0],
    eye: [0, 0, 1],
    up: [0, 1, 0],
    radius: 2.45,
    lines: lines.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * visibility })),
    points: points.map((p) => ({ ...p, opacity: visibility })),
    labels: labels.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * visibility })),
  };
}
