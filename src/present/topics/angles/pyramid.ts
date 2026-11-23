import type { Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import {
  arc,
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramText,
  type DiagramView,
  type Tone,
} from '../../stage/diagram';
import { degreeText, point, stroke, tag } from './drawing';
import { clamp, O, pyramid, PYRAMID_HALF_SIDE, snap } from './model';

const FACES = [
  [0, 3, 2, 1],
  [0, 1, 4],
  [1, 2, 4],
  [2, 3, 4],
  [3, 0, 4],
] as const;
export function pyramidFrame(s: State, step: string): DiagramFrame {
  const { A, B, C, D, M, S, edgeAngle, faceAngle } = pyramid(s.height);
  const lines: DiagramLine[] = [stroke(A, S, 'copper', 3.35), { ...stroke(S, O, 'gold', 2.25), dashed: true }];
  if (step === 'pyramid-face') lines.push(stroke(A, B, 'gold', 2.85));
  const labels: DiagramLabel[] = [
    tag(A, 'A', 'copper', [-8, 13]),
    tag(B, 'B', 'ink', [10, 13]),
    tag(O, 'O', 'ink', [13, -8]),
    tag(S, 'S', 'gold', [0, -15]),
  ];
  const faces: DiagramFace[] = [];
  const rows: Record<string, DiagramText> = {};
  if (s.edgeTriangle > 0.01) {
    const v = s.edgeTriangle;
    faces.push({ points: [A, O, S], tone: 'copper', opacity: 0.16 * v });
    lines.push(stroke(O, A, 'copper', 2.8, v), { ...arc(A, S, O, 0.45, 'copper'), opacity: v });
    if (v > 0.99) rows.edgeBase = degreeText(edgeAngle);
  }
  if (step === 'pyramid-face') faces.push({ points: [S, A, B], tone: 'gold', opacity: 0.1 * (1 - s.faceTriangle) });
  if (s.faceTriangle > 0.01) {
    const v = s.faceTriangle;
    faces.push({ points: [M, O, S], tone: 'teal', opacity: 0.23 * v });
    lines.push(
      stroke(O, M, 'teal', 2.6, v),
      stroke(M, S, 'teal', 3, v),
      { ...rightAngle(M, A, O, 0.21, 'teal'), opacity: v },
      { ...rightAngle(M, B, S, 0.21, 'teal'), opacity: v },
    );
    labels.push({ ...tag(M, 'M', 'teal', [-2, 17]), opacity: v });
    if (v > 0.99) rows.faceBase = degreeText(faceAngle);
  }
  const handles: DiagramHandle[] =
    step === 'pyramid-face'
      ? [
          {
            at: S,
            tone: 'gold',
            move: (hand, initial) => ({
              height: snap(clamp(initial.height + hand.deltaAlong(O, [0, 0, 1]), 0.48, 2.3), [PYRAMID_HALF_SIDE], 0.065),
            }),
          },
        ]
      : [];
  const main: DiagramView = {
    rect: [0, 0, 1 - 0.36 * s.profiles, 1],
    radius: 1.96,
    target: [0, 0, 0.79],
    eye: [2.4, -6.4, 3.7],
    solids: [{ vertices: [A, B, C, D, S], faces: FACES, tone: 'muted', opacity: 0.29 }],
    faces,
    lines,
    labels,
    points: [point(S, 'gold'), point(O, 'ink')],
    handles,
  };
  const views: DiagramView[] = [main];
  if (s.profiles > 0.01) {
    // Each triangle has its own face-on view. Parallel cameras and equal radii keep both at one scale.
    const profile = (leg: number, vertex: string, caption: string, tone: Tone, top: number): DiagramView => {
      const endpoint: Vec = [-leg, 0, 0];
      const t = s.profiles;
      const labels = [
        tag(endpoint, vertex, tone, [-7, 12]),
        tag(O, 'O', 'ink', [9, 12]),
        tag(S, 'S', 'gold', [0, -12]),
        { ...tag([-0.8, 0, -0.49], caption, tone, [0, 0]), size: 21 },
      ];
      return {
        rect: [0.65, top, 0.34, 0.47],
        target: [-0.8, 0, 0.98],
        eye: [0, -1, 0],
        up: [0, 0, 1],
        radius: 1.64,
        faces: [{ points: [endpoint, O, S], tone, opacity: 0.21 * t }],
        lines: [
          stroke(endpoint, O, tone, 2.2, t),
          stroke(endpoint, S, tone, 3.05, t),
          { ...stroke(O, S, 'gold', 2, t), dashed: true },
          { ...arc(endpoint, O, S, 0.33, tone), opacity: t },
          { ...rightAngle(O, endpoint, S, 0.14, 'gold'), opacity: t },
        ],
        labels: labels.map((label) => ({ ...label, opacity: t })),
      };
    };
    views.push(
      profile(PYRAMID_HALF_SIDE * Math.SQRT2, 'A', 'Наклон ребра SA', 'copper', 0.015),
      profile(PYRAMID_HALF_SIDE, 'M', 'Наклон грани SAB', 'teal', 0.515),
    );
  }
  return { views, rows, instruction: 'Потяните вершину S вверх или вниз и сравните наклон ребра и грани.' };
}
