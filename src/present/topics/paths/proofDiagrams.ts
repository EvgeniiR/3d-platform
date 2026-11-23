import type { Vec } from '../../../geometry/vec';
import { type DiagramFace, type DiagramLabel, type DiagramLine, type DiagramPoint, type DiagramView, type Tone } from '../../stage/diagram';
import { develop, FIRST_TIE, SECOND_TIE, stripFor } from './model';
import { fit } from './roomDiagram';

const xy = (x: number, y: number): Vec => [x, y, 0];
const above: Vec = [0, 0, 1],
  north: Vec = [0, 1, 0];
const sources = ['потолок', 'правая стена', 'пол', 'левая стена'];

/** All 28 simple strips, kept in order rather than hiding the rejected ones behind a minimum. */
export function auditView(reveal: number): DiagramView {
  const dx = 5,
    dy = 3.4;
  const cell = (j: number, i: number) => xy(j * dx, -i * dy);
  const headers = ['3', '4 ↻', '4 ↺', '5 ↻', '5 ↺', '6 ↻', '6 ↺'];
  const faces: DiagramFace[] = [],
    labels: DiagramLabel[] = [],
    lines: DiagramLine[] = [];
  labels.push(
    { at: cell(-1.35, -1.9), text: 'Первая грань', tone: 'muted', size: 22 },
    { at: cell(3, -1.9), text: 'Число граней и направление обхода', tone: 'muted', size: 22 },
  );
  headers.forEach((heading, j) => labels.push({ at: cell(j, -1), text: heading, tone: 'ink', size: 27 }));
  for (let i = 0; i < 4; i++) {
    labels.push({ at: cell(-1.4, i), text: sources[i], tone: 'ink', size: 23 });
    for (let j = 0; j < 7; j++) {
      const count = 1 + Math.ceil(j / 2),
        turn = j === 0 || j % 2 === 1 ? 1 : -1;
      const candidate = develop(stripFor({ count, turn, first: i }), 1);
      const center = cell(j, i),
        [cx, cy] = center;
      if (candidate.valid && candidate.length2 === 1600) {
        faces.push({
          points: [xy(cx - 2.2, cy - 1.35), xy(cx + 2.2, cy - 1.35), xy(cx + 2.2, cy + 1.35), xy(cx - 2.2, cy + 1.35)],
          tone: 'copper',
          opacity: 0.22,
          outline: false,
        });
      }
      labels.push({
        at: center,
        text: candidate.valid ? String(candidate.length2) : '×',
        tone: candidate.valid ? (candidate.length2 === 1600 ? 'copper' : 'ink') : 'muted',
        size: 26,
        opacity: reveal,
      });
    }
    lines.push({ points: [cell(-1.9, i + 0.48), cell(6.45, i + 0.48)], tone: 'muted', width: 0.8, opacity: 0.5 });
  }
  labels.push({ at: cell(2.1, 4.12), text: '4 × (1 + 2 + 2 + 2) = 28', tone: 'ink', size: 24 });
  labels.push({ at: cell(2.1, 4.74), text: 'Число граней включает оба торца', tone: 'muted', size: 20 });
  const fitBox = [cell(-2.25, -2.45), cell(6.65, 5.2)];
  return { ...fit(fitBox, above, north, 1.03), faces, lines, labels };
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
