import type { Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import {
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramText,
  type DiagramView,
} from '../../stage/diagram';
import { cm, dashed, label, line, point, profile } from './drawing';
import { clamp, FACE_HALF, faceModel, HEIGHT, M, pointModel, snap } from './model';

const FLOOR: readonly Vec[] = [
  [-5.3, -4.35, 0],
  [5.3, -4.35, 0],
  [5.3, 4.35, 0],
  [-5.3, 4.35, 0],
];
const FLOOR_FACE: DiagramFace = { points: FLOOR, tone: 'blue', opacity: 0.13, outline: true };
const FACE: readonly Vec[] = [
  [-2, -2, 0],
  [2, -2, 0],
  [2, 2, 0],
  [-2, 2, 0],
];
const Z: Vec = [0, 0, 1];

export function pointPlane(state: State): DiagramFrame {
  const circle = state.orbit > 0;
  const start = Math.atan2(state.y, state.x);
  const onCircle = (turn: number): Vec => [4 * Math.cos(start + turn * 2 * Math.PI), 4 * Math.sin(start + turn * 2 * Math.PI), 0];
  const [x, y] = circle ? onCircle(state.turn) : [state.x, state.y];
  const { s, h, contact, length, shadow } = pointModel(x, y);
  const known = state.footShow;
  const same = shadow < 1e-9;
  const lines = [line(contact, s, same ? 'gold' : 'red', 4)];
  const points = [point(s, 'copper', 6), point(contact, 'teal', 5)];
  const labels = [
    label(s, 'S', 'copper', 0, -19),
    label(contact, same && known ? 'H = X' : 'X', 'teal', 8, 24),
    label(FLOOR[0], 'α', 'muted', -2, -12),
  ];
  if (known > 0 && !same) {
    lines.push(dashed(h, s, known, 'copper'), line(h, contact, 'teal', 2.5, known));
    if (shadow > 0.09) lines.push({ ...rightAngle(h, s, contact, Math.min(0.42, shadow / 3), 'copper'), opacity: known });
    points.push(point(h, 'copper', 4, known));
    labels.push(label(h, 'H', 'copper', -10, 18, known));
  } else if (known > 0) {
    const inPlane: Vec = [1.65, 0, 0];
    lines.push(line(h, inPlane, 'teal', 2.4, known), { ...rightAngle(h, s, inPlane, 0.55, 'gold'), opacity: known });
  }
  if (circle && state.turn > 0) {
    const count = Math.ceil(96 * state.turn);
    const ring = Array.from({ length: count + 1 }, (_, i) => onCircle((state.turn * i) / count));
    lines.push({ points: ring, tone: 'teal', width: 2.4, opacity: state.orbit });
  }
  const grip: DiagramHandle = {
    at: contact,
    tone: 'teal',
    move(hand): State {
      const xy = hand.onPlane(M, Z);
      if (!xy) return {};
      const nearFoot = Math.hypot(xy[0], xy[1]) < 0.25;
      return { x: nearFoot ? 0 : clamp(xy[0], -4.65, 4.65), y: nearFoot ? 0 : clamp(xy[1], -3.75, 3.75) };
    },
    settle: (end) => ({
      held: { x: end.x, y: end.y },
      answer:
        end.x === 0 && end.y === 0
          ? 'X совпала с H. Расстояние до плоскости равно SH.'
          : 'X и H различны. Гипотенуза SX длиннее перпендикуляра SH.',
    }),
  };
  const withProfile = state.profile > 0.5;
  const main: DiagramView = {
    rect: withProfile ? [0, 0, 0.7, 1] : undefined,
    eye: [4.6, -8.7, 3.1 + 2.1 * known],
    target: [0, 0, 1.25],
    radius: withProfile ? 5.45 : 4.75,
    faces: [
      FLOOR_FACE,
      ...(state.witness > 0 && !same ? [{ points: [s, h, contact], tone: 'red' as const, opacity: 0.15 * state.witness }] : []),
    ],
    lines,
    points,
    labels,
    handles: circle ? [] : [grip],
  };
  const rows: Record<string, DiagramText> = { chosen: cm(length) };
  if (known > 0.5) rows.plane = cm(HEIGHT);
  if (state.witness > 0.5) rows.shadow = cm(shadow);
  return {
    views: withProfile ? [main, profile(HEIGHT, shadow, ['S', 'H', 'X'])] : [main],
    rows,
    instruction: 'Двигайте X по плоскости и следите за длиной SX.',
  };
}

export function finiteFace(state: State): DiagramFrame {
  const { s, h, e, outside, planeLength, faceLength } = faceModel(state.faceX);
  const lines = [dashed([-4.8, 0, HEIGHT], [4.8, 0, HEIGHT], 0.55), line(s, h, 'copper', 3.1), line(s, e, outside ? 'red' : 'gold', 3.5)];
  const points = [point(s, 'copper', 6), point(h, outside ? 'copper' : 'gold')];
  const labels = [
    label(s, 'S', 'copper', 0, -23),
    label(h, outside || !state.faceKnown ? 'H' : 'H = E', 'copper', 11, 17),
    label(FLOOR[0], 'α', 'muted', -2, -12),
  ];
  if (outside) {
    lines.push(line(h, e, 'teal', 2.6));
    lines.push(rightAngle(h, s, e, Math.min(0.4, Math.abs(h[0] - e[0]) / 2), 'copper'));
    points.push(point(e, 'teal'));
    labels.push(label(e, 'E', 'teal', -10, 19));
  } else {
    const alongFace: Vec = [h[0], 1, 0];
    lines.push(dashed(h, alongFace, 0.7), rightAngle(h, s, alongFace, 0.4, 'copper'));
  }
  return {
    views: [
      {
        eye: [3.2, -9.2, 5.8],
        target: [0, 0, 1.4],
        radius: 4.5,
        faces: [FLOOR_FACE, { points: FACE, tone: 'teal', opacity: 0.38, outline: true }],
        lines,
        points,
        labels,
        handles: [
          {
            at: s,
            tone: 'copper',
            move: (hand, initial) => ({
              faceX: snap(clamp(initial.faceX + hand.deltaAlong([0, 0, HEIGHT], [1, 0, HEIGHT]), -4.5, 4.5), [-FACE_HALF, 0, FACE_HALF]),
            }),
            settle: (end) => ({
              held: { faceX: end.faceX },
              answer: faceModel(end.faceX).outside
                ? 'H лежит вне квадрата. Ближайшая точка грани E лежит на его краю.'
                : 'H принадлежит квадрату. Расстояния до грани и до её плоскости равны.',
            }),
          },
        ],
      },
    ],
    rows: { plane: cm(planeLength), face: cm(faceLength) },
    instruction: 'Двигайте S вдоль пунктирной прямой над гранью.',
  };
}
