import { mid, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { drawn } from '../../fx/read';
import {
  arc,
  rightAngle,
  type DiagramFace,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramView,
  type Tone,
} from '../../stage/diagram';
import { hinged } from './model';
import { fit } from './roomDiagram';

const top: Vec = [0, 0, 1],
  north: Vec = [0, 1, 0];
const point = (x: number, y: number): Vec => [x, y, 0];
const name = (p: Vec, text: string, tone: Tone, offset: readonly [number, number] = [0, -18]): DiagramLabel => ({
  at: p,
  text,
  tone,
  offset,
  size: 22,
});
const mark = (at: Vec, tone: Tone): DiagramPoint => ({ at, tone, radius: 5.5 });
const edge = (points: readonly Vec[], tone: Tone, width = 2): DiagramLine => ({ points, tone, width });

export function cubeView(s: State, step: string): DiagramView {
  const at = (u: number, v: number) => hinged(u, v, s.open);
  const left = [at(-6, 0), at(0, 0), at(0, 6), at(-6, 6)];
  const right = [at(0, 0), at(6, 0), at(6, 6), at(0, 6)];
  const a = at(-3, 1.5),
    b = at(3, 4.5),
    c = at(0, s.seam);
  const eye: Vec = [0.22 * (1 - s.open), -0.92 * (1 - s.open), 0.63 + 0.37 * s.open];
  const up: Vec = [0, s.open, 1 - s.open];
  const lines: DiagramLine[] = [edge([left[1], left[2]], 'teal', 2.2), edge(drawn([a, c, b], s.trace), 'copper', 4)];
  // Both ends and the shared edge belong to the material; a ruler only lives on a flat sheet.
  if (step === 'crossing' && s.open === 1 && Math.abs(s.seam - 3) > 0.03)
    lines.unshift({ points: [a, b], tone: 'blue', width: 3, dashed: true });
  for (let v = 0; v <= 6; v++) lines.push(edge([at(-0.13, v), at(0.13, v)], 'teal', 1.5));
  return {
    ...fit([...left, ...right], eye, up, 1.18),
    faces: [
      { points: left, tone: 'blue', opacity: 0.18 },
      { points: right, tone: 'teal', opacity: 0.2 },
    ],
    lines,
    points: [mark(a, 'copper'), mark(b, 'teal'), mark(c, 'ink')],
    labels: [
      name(a, 'A', 'copper', [-16, 20]),
      name(b, 'B', 'teal', [15, -20]),
      name(c, 'C', 'ink', [24, 15]),
      { at: mid(left[0], left[1]), text: '6', tone: 'muted', offset: [0, 19], size: 18 },
    ],
    handles:
      step === 'crossing'
        ? [
            {
              at: c,
              tone: 'gold',
              move: (hand, initial) => {
                const seam = Math.max(0, Math.min(6, initial.seam + 6 * hand.deltaAlong(at(0, 0), at(0, 6))));
                return { seam: Math.abs(seam - 3) < 0.12 ? 3 : seam };
              },
            },
          ]
        : [],
  };
}

export function revisitView(s: State): DiagramView {
  const at = (x: number, y: number) => hinged(x, y, 0.55);
  const panels = [
    [at(-6, 0), at(0, 0), at(0, 6), at(-6, 6)],
    [at(0, 0), at(5, 0), at(5, 6), at(0, 6)],
  ];
  const p = at(-2.3, 0.95),
    q = at(-2.5, 5.1),
    out = at(2.8, 3);
  const path = [p, at(0, 1.4), out, at(0, 4.6), q];
  return {
    ...fit(panels.flat(), [0.12, -0.68, 1.4], [0, 0.8, 0.2], 1.19),
    faces: panels.map((points, i): DiagramFace => ({ points, tone: i === 0 ? 'teal' : 'blue', opacity: 0.18 })),
    lines: [{ points: drawn(path, s.trace), tone: 'blue', dashed: true, width: 3.3 }, edge(drawn([p, q], s.reveal), 'copper', 4)],
    points: [mark(p, 'teal'), mark(q, 'teal'), mark(out, 'blue'), mark(path[1], 'blue'), mark(path[3], 'blue')],
    labels: [
      name(p, 'P', 'teal', [-15, 17]),
      name(q, 'Q', 'teal', [-14, -16]),
      name(out, 'T', 'blue', [16, 14]),
      { at: mid(path[3], out), text: 'обход', tone: 'blue', offset: [0, -20], size: 19 },
      { at: mid(p, q), text: 'по одной грани', tone: 'copper', offset: [-55, 0], size: 19, opacity: s.reveal },
    ],
  };
}

export function vertexView(s: State): DiagramView {
  const o = point(0, 0),
    side = 3.4,
    p = point(2.6, 0.8),
    q = point(-2.15, 1.8);
  const corners: Vec[][] = [
    [o, point(side, 0), point(side, side), point(0, side)],
    [o, point(0, side), point(-side, side), point(-side, 0)],
    [o, point(-side, 0), point(-side, -side), point(0, -side)],
  ];
  const rays = [point(side, 0), point(0, side), point(-side, 0), point(0, -side)];
  const palette: Tone[] = ['teal', 'blue', 'gold'];
  const lines: DiagramLine[] = [
    ...rays.map((ray) => edge([o, ray], 'ink', 3)),
    ...palette.map((tone, i) => rightAngle(o, rays[i], rays[i + 1], 0.4, tone)),
    { points: [p, o, q], tone: 'ink', width: 3, dashed: true },
    arc(o, p, q, 0.98, 'copper'),
    edge(drawn([p, q], s.reveal), 'copper', 4.3),
  ];
  // These are the two images of the same cube edge OR on the boundary of the cut fan.
  for (const at of [2.1, 2.26]) {
    lines.push(edge([point(at, -0.1), point(at, 0.1)], 'ink', 2.7), edge([point(-0.1, -at), point(0.1, -at)], 'ink', 2.7));
  }
  return {
    ...fit(corners.flat(), top, north, 1.22),
    faces: corners.map((points, i) => ({ points, tone: palette[i], opacity: 0.23, outline: true })),
    lines,
    points: [mark(o, 'ink'), mark(p, 'copper'), mark(q, 'copper')],
    labels: [
      name(o, 'O', 'ink', [14, 19]),
      name(rays[0], 'R', 'ink', [13, 13]),
      name(rays[3], 'R', 'ink', [14, 4]),
      name(p, 'P', 'copper', [16, -12]),
      name(q, 'Q', 'copper', [-15, -10]),
      { at: point(2.85, 2.77), text: 'I · 90°', tone: 'teal', size: 24 },
      { at: point(-2.7, 2.85), text: 'II · 90°', tone: 'blue', size: 24 },
      { at: point(-2.63, -2.72), text: 'III · 90°', tone: 'gold', size: 24 },
      { at: point(1.65, -1.8), text: '3 × 90° = 270°', tone: 'ink', size: 24 },
      { at: point(1.65, -2.48), text: 'Две копии ребра OR', tone: 'muted', size: 21 },
    ],
  };
}

export function comparisonView(s: State): DiagramView {
  const start = point(0, 0);
  // Superpose the three developed start points and the direction of the long wall.
  const candidates = [
    { at: point(42, 0), name: 'B₃', tone: 'blue' },
    { at: point(37, 17), name: 'B₄', tone: 'teal' },
    { at: point(32, 24), name: 'B₅', tone: 'copper' },
  ] as const;
  const lines: DiagramLine[] = [];
  const circle = Array.from({ length: 31 }, (_, i) => point(40 * Math.cos(i * 0.022), 40 * Math.sin(i * 0.022)));
  lines.push({ points: circle, tone: 'muted', width: 1.7, dashed: true });
  const points = [mark(start, 'ink')];
  const labels: DiagramLabel[] = [
    name(start, 'A', 'ink', [-15, 16]),
    { at: point(12, 22), text: 'B₃, B₄, B₅ — положения мухи на развёртках', tone: 'ink', size: 21 },
  ];
  for (const item of candidates) {
    lines.push(edge(drawn([start, item.at], s.reveal), item.tone, 3.5));
    if (s.reveal > 0.97) {
      points.push(mark(item.at, item.tone));
      labels.push(name(item.at, item.name, item.tone, [19, -13]));
    }
  }
  labels.push({ at: circle[8], text: 'R = 40', tone: 'muted', offset: [24, 10], size: 21 });
  return { ...fit([start, ...candidates.map((c) => c.at), ...circle], top, north, 1.25), lines, points, labels };
}

export function beltView(): DiagramView {
  const corners = [point(-3, 3), point(3, 3), point(3, -3), point(-3, -3)];
  const centers = corners.map((p, i) => mid(p, corners[(i + 1) % 4]));
  const walls = ['потолок', 'правая стена', 'пол', 'левая стена'];
  const offsets = [
    [0, -21],
    [33, 0],
    [0, 23],
    [-33, 0],
  ] as const;
  return {
    ...fit(corners, top, north, 1.6),
    faces: [{ points: corners, tone: 'blue', opacity: 0.14 }],
    lines: corners.map((p, i) => edge([p, corners[(i + 1) % 4]], i === 0 ? 'copper' : 'teal', 3.7)),
    points: centers.map((p, i) => mark(p, i === 0 ? 'copper' : 'teal')),
    labels: centers.map((p, i) => name(p, walls[i], i === 0 ? 'copper' : 'teal', offsets[i])),
  };
}
