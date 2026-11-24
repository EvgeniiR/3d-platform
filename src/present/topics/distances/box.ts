import type { State } from '../../engine/timeline';
import { rightAngle, type DiagramFrame, type DiagramText, type DiagramView } from '../../stage/diagram';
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
  const square = state.width === HEIGHT;
  const showArea = state.area;
  const planeLines = [line(d, a1, 'copper', 4.5)];
  const planePoints = [point(a, 'teal', 5.5), point(d, 'copper'), point(a1, 'copper')];
  const planeLabels = [label(a, 'A', 'teal', -13, 17), label(d, 'D', 'copper', 12, 17), label(a1, 'A₁', 'copper', -13, -17)];
  if (state.side > 0) planeLabels.push(label(d1, 'D₁', 'muted', 12, -17, state.side));
  if (state.crossing > 0) {
    planeLines.push(dashed(a, d1, state.crossing, 'muted'));
    if (!square) {
      planePoints.push(point(centre, 'muted', 3.3, state.crossing));
      planeLabels.push(label(centre, 'O', 'muted', 17, 14, state.crossing));
    }
  }
  if (state.boxFoot > 0) {
    planeLines.push(line(a, foot, 'gold', 4.5, state.boxFoot), { ...rightAngle(foot, a, a1, 0.25, 'gold'), opacity: state.boxFoot });
    planePoints.push(point(foot, 'gold', 4.8, state.boxFoot));
    planeLabels.push(label(foot, square && step === 'rectangle' ? 'M = O' : 'M', 'gold', -13, -17, state.boxFoot));
  }
  const spatial: DiagramView = {
    rect: [0, 0, 1 - 0.43 * state.boxPlan, 1],
    target: [1.42, 1.72, 1.45],
    eye: [-6, -7.5, 5.2],
    radius: 3.35,
    solids: [{ vertices, faces: FACES, tone: 'blue', opacity: 0.28 }],
    faces: state.side > 0 ? [{ points: [a, d, d1, a1], tone: 'copper', opacity: 0.18 * state.side }] : [],
    lines: [
      ...planeLines,
      line(a, b, 'teal', 4.5),
      { ...rightAngle(a, b, d, 0.33, 'teal'), opacity: state.side * (1 - state.boxFoot) },
      { ...rightAngle(a, b, a1, 0.29, 'teal'), opacity: state.side * (1 - state.boxFoot) },
      { ...rightAngle(a, foot, b, 0.31, 'gold'), opacity: state.boxFoot },
    ],
    points: [...planePoints, point(b, 'teal')],
    labels: [...planeLabels, label(b, 'B', 'teal', 13, 16)],
    handles: [
      {
        at: d,
        tone: 'copper',
        move: (hand, initial) => ({
          width: snap(clamp(initial.width + hand.deltaAlong(a, [0, 1, 0]), 1.4, 4.75), [HEIGHT, 4], 0.09),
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
  };
  const views = [spatial];
  if (state.boxPlan > 0) {
    const opacity = state.boxPlan;
    views.push({
      rect: [0.58, 0, 0.415, 1],
      eye: [1, 0, 0],
      up: [0, 0, 1],
      target: [0, 2.05, 1.7],
      radius: 3.3,
      faces: [
        { points: [a, d, d1, a1], tone: 'copper', opacity: 0.12 * opacity, outline: true },
        { points: [a, d, a1], tone: 'teal', opacity: 0.3 * showArea },
      ],
      lines: [
        ...planeLines.map((mark) => ({ ...mark, opacity: (mark.opacity ?? 1) * opacity })),
        { ...rightAngle(a, d, a1, 0.31, 'teal'), opacity: showArea },
      ],
      points: planePoints.map((mark) => ({ ...mark, opacity: (mark.opacity ?? 1) * opacity })),
      labels: [
        ...planeLabels.map((mark) => ({ ...mark, opacity: (mark.opacity ?? 1) * opacity })),
        { ...label([0, 2.05, 4.35], 'Грань ADD₁A₁', 'ink', 0, 0, opacity), size: 23 },
        label([0, state.width / 2, 0], 'AD = 4', 'teal', 0, 24, Math.min(1, 2 * showArea)),
        label([0, 0, HEIGHT / 2], 'AA₁ = 3', 'teal', -39, 0, Math.min(1, 2 * showArea)),
        label(centre, 'DA₁ = 5', 'copper', 64, -35, Math.max(0, 2 * showArea - 1)),
      ],
    });
  }
  const rows: Record<string, DiagramText> = { width: cm(state.width) };
  if (step === 'rectangle-proof' && showArea === 1) {
    rows.area = '6 см²';
    rows.bound = { source: '{{0}} см', values: ['12/5'] };
  } else if (state.boxFoot > 0.5 && step !== 'rectangle-proof') {
    rows.bound = square ? { source: '{{0}} см', values: ['3√2/2'] } : cm(length);
  }
  return {
    views,
    rows,
    instruction: 'Двигайте D вдоль AD. Найдите положение, в котором M совпадает с центром грани.',
  };
}
