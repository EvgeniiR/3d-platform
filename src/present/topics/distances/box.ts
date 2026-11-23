import type { Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { rightAngle, type DiagramFrame, type DiagramText } from '../../stage/diagram';
import { cm, dashed, label, line, point } from './drawing';
import { boxModel, clamp, HEIGHT, snap } from './model';

const FACES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];

export function box(state: State, step: string): DiagramFrame {
  const { a, b, d, a1, d1, vertices, foot, centre, length } = boxModel(state.width);
  const square = Math.abs(state.width - HEIGHT) < 1e-10;
  const lines = [line(a, b, 'teal', 4.5), line(d, a1, 'copper', 4.5)];
  const points = [point(a, 'teal', 5.5), point(b, 'teal'), point(d, 'copper'), point(a1, 'copper')];
  const labels = [
    label(a, 'A', 'teal', -12, 17),
    label(b, 'B', 'teal', 13, 16),
    label(d, 'D', 'copper', -12, 13),
    label(a1, 'A₁', 'copper', -11, -19),
  ];
  if (state.side > 0) {
    labels.push(label(d1, 'D₁', 'muted', -6, -18, state.side));
    lines.push({ ...rightAngle(a, b, d, 0.28, 'teal'), opacity: state.side * (1 - state.boxFoot) });
  }
  if (state.crossing > 0) {
    lines.push(dashed(a, d1, state.crossing, 'copper'));
    if (!square) {
      points.push(point(centre, 'muted', 3.3, state.crossing));
      labels.push(label(centre, 'O', 'muted', 18, 18, state.crossing));
    }
  }
  if (state.boxFoot > 0) {
    lines.push(
      line(a, foot, 'gold', 4.5, state.boxFoot),
      { ...rightAngle(foot, a, a1, 0.25, 'gold'), opacity: state.boxFoot },
      { ...rightAngle(a, foot, b, 0.31, 'gold'), opacity: state.boxFoot },
    );
    points.push(point(foot, 'gold', 4.8, state.boxFoot));
    labels.push(label(foot, square && step === 'rectangle' ? 'M = O' : 'M', 'gold', -15, -17, state.boxFoot));
  }
  const rows: Record<string, DiagramText> = { width: cm(state.width) };
  if (state.boxFoot > 0.5) rows.bound = square ? { source: '{{0}} см', values: ['3√2/2'] } : cm(length);
  return {
    views: [
      {
        target: [1.4, 1.72, 1.45],
        eye: [-6, -7.5, 5.2],
        radius: 3.35,
        solids: [{ vertices, faces: FACES, tone: 'blue', opacity: 0.28 }],
        faces: state.side > 0 ? [{ points: [a, d, d1, a1], tone: 'copper', opacity: 0.16 * state.side }] : [],
        lines,
        points,
        labels,
        handles: [
          {
            at: d,
            tone: 'copper',
            move: (hand, initial) => ({
              width: snap(clamp(initial.width + hand.deltaAlong(a, [0, 1, 0] as Vec), 1.4, 4.75), [HEIGHT], 0.09),
            }),
            settle: (end) => ({
              held: { width: end.width },
              answer:
                end.width === HEIGHT
                  ? 'Грань снова квадратная. Основание перпендикуляра M совпало с центром квадрата.'
                  : 'M остаётся основанием перпендикуляра из A на DA₁. Центр O по-прежнему делит диагонали пополам.',
            }),
          },
        ],
      },
    ],
    rows,
    instruction: 'Двигайте D вдоль AD. Найдите положение, в котором M совпадает с центром грани.',
  };
}
