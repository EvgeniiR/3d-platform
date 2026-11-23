import type { Vec } from '../../../geometry/vec';
import { reading, type DiagramLabel, type DiagramLine, type DiagramPoint, type DiagramText, type Tone } from '../../stage/diagram';

export const line = (a: Vec, b: Vec, tone: Tone, width = 2.6, opacity = 1): DiagramLine => ({ points: [a, b], tone, width, opacity });
export const dashed = (a: Vec, b: Vec, opacity = 1, tone: Tone = 'muted'): DiagramLine => ({
  ...line(a, b, tone, 1.8, opacity),
  dashed: true,
});
export const point = (at: Vec, tone: Tone, radius = 5, opacity = 1): DiagramPoint => ({ at, tone, radius, opacity });
export const label = (at: Vec, text: DiagramText, tone: Tone, x = 0, y = -18, opacity = 1): DiagramLabel => ({
  at,
  text,
  tone,
  offset: [x, y],
  opacity,
});
export const cm = (value: number): DiagramText => ({ source: '{{0}} см', values: [reading(value, 2)] });

/** A true-size side view of the moving right triangle, independent of the main sight line. */
export function profile(height: number, base: number, names: readonly [string, string, string]) {
  const foot: Vec = [0, 0, 0];
  const top: Vec = [0, height, 0];
  const toe: Vec = [base, 0, 0];
  const sq = Math.min(0.28, base / 3);
  const lines = [line(foot, top, 'copper'), line(foot, toe, 'teal'), line(toe, top, 'red', 3.7)];
  if (sq > 0.045)
    lines.push({
      points: [
        [0, sq, 0],
        [sq, sq, 0],
        [sq, 0, 0],
      ],
      tone: 'ink',
      width: 1.6,
    });
  const labels = [
    label(top, names[0], 'copper', -10, -18),
    label(foot, base < 1e-9 ? `${names[1]} = ${names[2]}` : names[1], 'teal', -10, 19),
  ];
  if (base >= 1e-9) labels.push(label(toe, names[2], 'red', 12, 19));
  labels.push(label([0, height / 2, 0], reading(height), 'copper', -16, 0));
  if (base >= 1.15) labels.push(label([base / 2, 0, 0], reading(base, 2), 'teal', 0, 22));
  return {
    rect: [0.725, 0.11, 0.27, 0.76] as const,
    eye: [0, 0, 1] as Vec,
    up: [0, 1, 0] as Vec,
    target: [base / 2, height / 2, 0] as Vec,
    radius: Math.max(2.5, base * 0.65),
    faces: base > 1e-9 ? [{ points: [foot, toe, top], tone: 'teal' as const, opacity: 0.12 }] : [],
    lines,
    points: [point(foot, 'teal', 3), point(top, 'copper', 3), point(toe, 'red', 3)],
    labels,
  };
}
