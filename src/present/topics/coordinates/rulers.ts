import { add, type Vec } from '../../../geometry/vec';
import { arc, rightAngle, type DiagramFace, type DiagramLabel, type DiagramLine, type DiagramPoint, type Tone } from '../../stage/diagram';
import { bearing, onRay, UP } from './model';

export function stroke(a: Vec, b: Vec, tone: Tone, width = 2, dashed = false): DiagramLine {
  return { points: [a, b], tone, width, dashed };
}

export function dotMark(at: Vec, tone: Tone = 'ink', radius = 4): DiagramPoint {
  return { at, tone, radius };
}

export function label(at: Vec, text: string, offset: readonly [number, number], tone: Tone = 'ink', size = 20): DiagramLabel {
  return { at, text, offset, tone, size };
}

export function polygon(points: readonly Vec[], tone: Tone, opacity: number): DiagramFace {
  return { points, tone, opacity, outline: false };
}

export function sweep(origin: Vec, radius: number, start: number, end: number): Vec[] {
  return Array.from({ length: 41 }, (_, i) => onRay(origin, bearing(start + ((end - start) * i) / 40), radius));
}

/** One world unit per tick on every ruler. The first two rulers lie in the base. */
export function rulers(origin: Vec, x: Vec, y: Vec, lengths: Vec, flat: boolean) {
  const lines: DiagramLine[] = [];
  const labels: DiagramLabel[] = [];
  const specs: readonly (readonly [Vec, Vec, number, string, Tone])[] = [
    [x, [-x[1], x[0], 0], lengths[0], 'x', 'copper'],
    [y, [-y[1], y[0], 0], lengths[1], 'y', 'teal'],
    [UP, x, lengths[2], 'z', 'blue'],
  ];
  for (const [axis, tick, size, name, tone] of flat ? specs.slice(0, 2) : specs) {
    const end = onRay(origin, axis, size);
    lines.push({ points: [onRay(origin, axis, -0.38), end], tone, width: 3.1, arrow: true });
    for (let unit = 1; unit < size - 0.12; unit++) {
      const at = onRay(origin, axis, unit);
      lines.push(stroke(onRay(at, tick, -0.077), onRay(at, tick, 0.077), tone, 1.8));
    }
    const offset: [number, number] = name === 'x' ? [13, 8] : name === 'y' ? [8, -15] : [-12, -9];
    labels.push(label(end, name, offset, tone, 24));
  }
  return { lines, labels };
}

/** A curved protractor edge becomes a square only when the mathematical angle is right. */
export function angleMark(origin: Vec, x: Vec, y: Vec, right: boolean, radius: number): DiagramLine {
  const u = add(origin, x);
  const v = add(origin, y);
  return right ? rightAngle(origin, u, v, radius * 0.64, 'teal') : arc(origin, u, v, radius, 'gold');
}

export function arrow(from: Vec, to: Vec, tone: Tone, width = 4): DiagramLine {
  return { points: [from, to], tone, width, arrow: true };
}
