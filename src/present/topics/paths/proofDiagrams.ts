import type { Vec } from '../../../geometry/vec';
import { type DiagramFace, type DiagramLabel, type DiagramLine, type DiagramPoint, type DiagramView, type Tone } from '../../stage/diagram';
import {
  chartPoint,
  chordPieces,
  chordPoint,
  CONTINUATIONS,
  develop,
  endDrawing,
  FIRST_TIE,
  SECOND_TIE,
  stripFor,
  wrap,
  type Development,
} from './model';
import { crossingLabel, endpointLeaders, exitLabel, fit, WALL_TONES } from './roomDiagram';

const xy = (x: number, y: number): Vec => [x, y, 0];
const above: Vec = [0, 0, 1],
  north: Vec = [0, 1, 0];
export const WALL_NAMES = ['потолок', 'правая стена', 'пол', 'левая стена'];
export const STRIP_HEADERS = ['3', '4 ↻', '4 ↺', '5 ↻', '5 ↺', '6 ↻', '6 ↺'];

export function auditCandidate(first: number, continuation: number): Development {
  return develop(stripFor({ first: Math.round(first), ...CONTINUATIONS[Math.round(continuation)] }), 1);
}

/** The whole census on the comparison step, or one full row under the live diagrams. */
export function auditView(reveal: number, selected?: readonly [number, number]): DiagramView {
  const dx = selected ? 7.5 : 5;
  const dy = selected ? 3.1 : 3.4;
  const cell = (j: number, i: number) => xy(j * dx, -i * dy);
  const faces: DiagramFace[] = [],
    labels: DiagramLabel[] = [],
    lines: DiagramLine[] = [];
  labels.push({ at: cell(-1.4, selected ? -1 : -1.9), text: 'Первая грань', tone: 'muted', size: 22 });
  if (!selected) {
    labels.push({ at: cell(2.1, -2.75), text: 'В ячейках — квадраты длин путей', tone: 'ink', size: 24 });
    labels.push({ at: cell(3, -1.9), text: 'Число граней и направление обхода', tone: 'muted', size: 22 });
  }
  STRIP_HEADERS.forEach((heading, j) => labels.push({ at: cell(j, -1), text: heading, tone: 'ink', size: 26 }));
  for (const [i, first] of (selected ? [selected[0]] : [0, 1, 2, 3]).entries()) {
    labels.push({ at: cell(-1.4, i), text: WALL_NAMES[first], tone: 'ink', size: 22 });
    for (let j = 0; j < 7; j++) {
      const candidate = auditCandidate(first, j);
      const center = cell(j, i),
        [cx, cy] = center;
      const active = selected?.[1] === j;
      const minimum = candidate.valid && candidate.length2 === 1600;
      if (active || (reveal > 0 && minimum)) {
        const width = dx * 0.44;
        faces.push({
          points: [xy(cx - width, cy - 1.23), xy(cx + width, cy - 1.23), xy(cx + width, cy + 1.23), xy(cx - width, cy + 1.23)],
          tone: active ? 'teal' : 'copper',
          opacity: active ? 0.23 : 0.22 * reveal,
          outline: active,
        });
      }
      labels.push({
        at: center,
        text: candidate.valid ? String(candidate.length2) : '×',
        tone: candidate.valid ? (minimum ? 'copper' : 'ink') : 'muted',
        size: 24,
        opacity: reveal,
      });
    }
    lines.push({ points: [cell(-1.9, i + 0.48), cell(6.45, i + 0.48)], tone: 'muted', width: 0.8, opacity: 0.5 });
  }
  if (!selected) {
    labels.push({ at: cell(2.1, 4.05), text: '4 × (1 + 2 + 2 + 2) = 28', tone: 'ink', size: 24, opacity: reveal });
    labels.push({ at: cell(2.1, 4.62), text: 'Число граней включает оба торца', tone: 'muted', size: 20 });
  }
  if (selected) {
    for (let j = -0.5; j < 6; j++) {
      lines.push({ points: [cell(j, -1.4), cell(j, 0.48)], tone: 'muted', width: 0.8, opacity: 0.55 });
    }
  }
  const fitBox = [cell(selected ? -2.12 : -2.45, selected ? -1.6 : -3.12), cell(6.59, selected ? 0.65 : 5.05)];
  return { ...fit(fitBox, above, north, 1.03), faces, lines, labels };
}

/** The flat counterpart to the room, including only the actual paper under the test segment. */
export function auditPaperView(
  candidate: Development,
  reveal: number,
  { tone = 'copper', leaders = false }: { tone?: Tone; leaders?: boolean } = {},
): DiagramView {
  const { strip, points } = candidate;
  const panels = strip.net.faces.map((face) => face.flat.map(([x, y]) => xy(x, y)));
  const last = panels.length - 1;
  const faces: DiagramFace[] = panels.map((corners, i) => ({
    points: corners,
    tone: i === 0 ? 'copper' : i === last ? 'teal' : WALL_TONES[wrap(strip.walls[i - 1])],
    opacity: 0.2,
    outline: true,
  }));
  const a = xy(...points[0]);
  const b = xy(...points.at(-1)!);
  const lines: DiagramLine[] = [
    { points: [panels[0][1], panels[0][2]], tone: 'gold', width: 2.5 },
    { points: [panels[last][0], panels[last][3]], tone: 'gold', width: 2.5 },
  ];
  const marks: DiagramPoint[] = [
    { at: a, tone: 'copper', radius: 5.5 },
    { at: b, tone: 'teal', radius: 5.5 },
  ];
  const labels: DiagramLabel[] = [
    { at: a, text: 'A', tone: 'copper', size: 21, offset: [-12, 14] },
    { at: b, text: 'B', tone: 'teal', size: 21, offset: [12, -14] },
  ];
  if (leaders) endpointLeaders(labels, lines, a, b, [1, 0, 0], true);
  for (const i of [0, last]) {
    const face = strip.net.faces[i];
    for (const line of endDrawing(i === last)) {
      lines.push({ points: line.map((p) => xy(...chartPoint(face, p))), tone: i === 0 ? 'copper' : 'teal', opacity: 0.6, width: 1.6 });
    }
  }
  const along = (t: number) => xy(...chordPoint(candidate, t));
  const pieces = chordPieces(candidate);
  for (const { from, to, onPaper } of pieces) {
    if (reveal <= from) break;
    lines.push({
      points: [along(from), along(Math.min(to, reveal))],
      tone: onPaper ? tone : 'red',
      width: onPaper ? 3.5 : 4.1,
      dashed: !onPaper,
    });
  }
  const exit = pieces.find(({ onPaper }) => !onPaper);
  if (exit && reveal > exit.from) {
    const at = along(exit.from);
    marks.push({ at, tone: 'red', radius: 5.5 });
    labels.push(exitLabel(at));
  }
  if (candidate.valid && reveal >= 1) {
    points.slice(1, -1).forEach(([x, y], i) => {
      const at = xy(x, y);
      marks.push({ at, tone, radius: 4.4 });
      labels.push({ ...crossingLabel(at, i), tone });
    });
  }
  return { ...fit(panels.flat(), above, north, 1.12), faces, lines, points: marks, labels };
}

/** The signs of the differences of squared distances decide the two exact changes of family. */
export function thresholdView(height: number, phase: number): DiagramView {
  // Separate scale factors give the height and the squared length their own axis units.
  const p = (h: number, d: number): Vec => xy((h - 1) * 5.6, d / 25);
  const five = (h: number) => 98 * h - 156,
    four = (h: number) => 50 * h - 156;
  const lines: DiagramLine[] = [
    { points: [p(0.92, 0), p(4.16, 0)], tone: 'muted', width: 1.45, arrow: true },
    { points: [p(1, -120), p(1, 240)], tone: 'muted', width: 1.45, arrow: true },
  ];
  const points: DiagramPoint[] = [];
  const labels: DiagramLabel[] = [
    { at: p(1.5, 238), text: 'Разность квадратов длин', tone: 'ink', size: 22 },
    { at: p(4.1, 0), text: 'h', tone: 'ink', offset: [10, 15], size: 25 },
    { at: p(1, 0), text: '1', tone: 'muted', offset: [-13, 20], size: 22 },
  ];
  const plot = (fn: (h: number) => number, zero: number, fraction: string, equation: string, tone: Tone, solved: boolean) => {
    lines.push({ points: [p(1, fn(1)), p(3.95, fn(3.95))], tone, width: 2.9 });
    labels.push({ at: p(3.7, fn(3.7)), text: equation, tone, size: 24, offset: [-95, -34] });
    if (!solved) return;
    const active = fn(height);
    lines.push({ points: [p(height, 0), p(height, active)], tone, width: 1.5, dashed: true });
    points.push({ at: p(zero, 0), tone, radius: 4.6 }, { at: p(height, active), tone, radius: 5.5 });
    labels.push({ at: p(zero, 0), text: fraction, tone, size: 24, offset: [0, 22] });
  };
  plot(five, FIRST_TIE, '78/49', 'L₅² − L₄² = 98h − 156', 'copper', phase >= 1);
  if (phase >= 2) plot(four, SECOND_TIE, '78/25', 'L₄² − L₃² = 50h − 156', 'teal', phase >= 3);
  return { ...fit([p(0.72, -132), p(4.2, 250)], above, north, 1.18), lines, points, labels };
}
