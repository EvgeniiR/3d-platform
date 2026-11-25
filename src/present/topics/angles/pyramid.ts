import { dist, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import {
  arc,
  rightAngle,
  type DiagramChoiceGroup,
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
import { clamp, O, pyramid, PYRAMID_HALF_SIDE, snap, TRANSFER_NARROW, TRANSFER_WIDE } from './model';

const FACES = [
  [0, 3, 2, 1],
  [0, 1, 4],
  [1, 2, 4],
  [2, 3, 4],
  [3, 0, 4],
] as const;

interface Triangle {
  readonly vertex: string;
  readonly at: Vec;
  readonly tone: Tone;
  readonly visibility: number;
}

/** Align the two copies of SO. Each triangle rotates rigidly about SO onto this plane. */
function profiles(S: Vec, triangles: readonly Triangle[], visibility: number): DiagramView {
  const lines: DiagramLine[] = [stroke(O, S, 'gold', 3.2), rightAngle(O, [-1, 0, 0], S, 0.15, 'gold')];
  const labels: DiagramLabel[] = [
    tag(O, 'O', 'ink', [11, 14]),
    tag(S, 'S', 'gold', [0, -15]),
    { ...tag([-0.9, 0, 2.62], triangles.length > 1 ? 'Профили с общей высотой SO' : 'Прямоугольный треугольник', 'ink', [0, 0]), size: 22 },
  ];
  const faces: DiagramFace[] = [];
  const coincide = triangles.length === 2 && Math.abs(dist(O, triangles[0].at) - dist(O, triangles[1].at)) < 1e-9;
  for (const [i, { at, vertex, tone, visibility: show }] of triangles.entries()) {
    if (coincide && i > 0) break;
    const tip: Vec = [-dist(at, O), 0, 0];
    const ink = coincide ? 'teal' : tone;
    faces.push({ points: [tip, O, S], tone: ink, opacity: 0.12 * show * visibility });
    lines.push(stroke(tip, O, ink, 2.7, show), stroke(tip, S, ink, 3.6, show), { ...arc(tip, O, S, 0.3, ink), opacity: show });
    labels.push({ ...tag(tip, coincide ? 'M, N' : vertex, ink, [-5, 15]), opacity: show });
  }
  return {
    rect: [0.54, 0.07, 0.45, 0.86],
    target: [-0.86, 0, 1.13],
    eye: [0, -1, 0],
    radius: 1.77,
    faces,
    lines: lines.map((line) => ({ ...line, opacity: (line.opacity ?? 1) * visibility })),
    labels: labels.map((label) => ({ ...label, opacity: (label.opacity ?? 1) * visibility })),
  };
}

const FACE_RAY_PAIRS = [
  {
    id: 'face-rays-edge',
    label: 'AS и AO',
    rays: ['A', 'S', 'O'],
    feedback: 'Лучи AS и AO задают угол ребра SA с основанием. Ни один из этих лучей не перпендикулярен AB.',
  },
  {
    id: 'face-rays-hinge',
    label: 'MS и MB',
    rays: ['M', 'S', 'B'],
    feedback:
      'Луч MS перпендикулярен AB, а луч MB идёт вдоль AB. Для угла между гранью и основанием оба луча должны быть перпендикулярны AB.',
  },
  {
    id: 'face-rays-section',
    label: 'MS и MO',
    rays: ['M', 'S', 'O'],
    feedback: 'Верно. Луч MS лежит в грани SAB, луч MO — в основании. Оба перпендикулярны AB.',
  },
] as const;

function faceRayChoices(selected: number): DiagramChoiceGroup {
  return {
    label: 'Пара лучей',
    options: FACE_RAY_PAIRS.map(({ id, label }, index) => ({
      id,
      label,
      set: { faceRayChoice: index + 1 },
      selected: selected === index + 1,
    })),
  };
}

function comparisonChoices(s: State): DiagramChoiceGroup {
  return {
    label: 'Построения углов',
    options: [
      { id: 'profile-edge', label: 'Ребро SA', set: { profileChoice: 1 }, selected: s.profileChoice === 1 },
      { id: 'profile-face', label: 'Грань SAB', set: { profileChoice: 2 }, selected: s.profileChoice === 2 },
      { id: 'profile-both', label: 'Сравнить', set: { profileChoice: 0 }, selected: s.profileChoice === 0 },
    ],
  };
}

function transferChoices(s: State): DiagramChoiceGroup {
  if (s.transferReveal < 0.01) {
    return {
      label: 'Какая грань круче?',
      options: [
        { id: 'predict-ab', label: 'Грань SAB', set: { prediction: 1 }, selected: s.prediction === 1 },
        { id: 'predict-bc', label: 'Грань SBC', set: { prediction: 2 }, selected: s.prediction === 2 },
        { id: 'predict-equal', label: 'Одинаковый наклон', set: { prediction: 3 }, selected: s.prediction === 3 },
      ],
    };
  }
  return {
    label: 'Форма основания',
    options: [
      { id: 'base-wide', label: 'AB длиннее BC', set: { stretch: TRANSFER_WIDE }, selected: s.stretch === TRANSFER_WIDE },
      { id: 'base-square', label: 'Квадрат', set: { stretch: 1 }, selected: s.stretch === 1 },
      { id: 'base-narrow', label: 'BC длиннее AB', set: { stretch: TRANSFER_NARROW }, selected: s.stretch === TRANSFER_NARROW },
    ],
  };
}

export function pyramidFrame(s: State, step: string): DiagramFrame {
  const { A, B, C, D, M, N, S, edgeAngle, faceAngle, adjacentAngle } = pyramid(s.height, s.stretch);
  const transfer = step === 'rectangular-pyramid';
  const sideFace = step === 'pyramid-face';
  const choosingRays = sideFace && s.faceTriangle < 0.99;
  const rayPair = sideFace ? FACE_RAY_PAIRS[s.faceRayChoice - 1] : undefined;
  const showFirst = !sideFace || s.profileChoice !== 2;
  const showSecond = !sideFace || s.profileChoice !== 1;
  const edgeVis = !transfer && showFirst ? s.edgeTriangle : 0;
  const faceVis = transfer ? s.transferReveal : showSecond ? s.faceTriangle : 0;
  const split = transfer ? s.transferReveal : s.profiles;
  const lines: DiagramLine[] = [{ ...stroke(S, O, 'gold', 2.5), dashed: true }];
  if (!transfer && showFirst) lines.push(stroke(A, S, 'copper', 3.5));
  if ((sideFace && showSecond) || transfer) lines.push(stroke(A, B, 'teal', 2.8));
  if (transfer) lines.push(stroke(B, C, 'copper', 2.8));
  const labels: DiagramLabel[] = [
    tag(A, 'A', transfer ? 'ink' : 'copper', [-10, 15]),
    tag(B, 'B', 'ink', [11, 14]),
    tag(O, 'O', 'ink', [13, -8]),
    tag(S, 'S', 'gold', [0, -16]),
  ];
  if (choosingRays) {
    labels.push(tag(M, 'M', 'ink', [0, 17]));
    if (rayPair) {
      const points = { A, B, M, O, S };
      const [origin, first, second] = rayPair.rays.map((name) => points[name]);
      // Preview the class's pair with the same emphasis for all choices.
      lines.push(
        { ...stroke(origin, first, 'gold', 4.5, 1 - s.faceTriangle), arrow: true },
        { ...stroke(origin, second, 'gold', 4.5, 1 - s.faceTriangle), arrow: true },
      );
    }
  }
  if (transfer) labels.push(tag(C, 'C', 'ink', [12, 0]));
  const faces: DiagramFace[] = [];
  const rows: Record<string, DiagramText> = {};
  const triangles: Triangle[] = [];
  if (edgeVis > 0.01) {
    triangles.push({ at: A, vertex: 'A', tone: 'copper', visibility: edgeVis });
    faces.push({ points: [A, O, S], tone: 'copper', opacity: 0.19 * edgeVis });
    lines.push(stroke(O, A, 'copper', 2.8, edgeVis), { ...arc(A, O, S, 0.45, 'copper'), opacity: edgeVis });
    if (edgeVis > 0.99) rows.edgeBase = degreeText(edgeAngle);
  }
  if (sideFace && showSecond) faces.push({ points: [S, A, B], tone: 'teal', opacity: 0.15 - 0.09 * faceVis });
  if (transfer) {
    const emphasis = (option: number) => (s.prediction === option || s.prediction === 3 ? 0.34 : 0.09);
    faces.push(
      { points: [S, A, B], tone: 'teal', opacity: emphasis(1) * (1 - s.transferReveal) + 0.06 * s.transferReveal },
      { points: [S, B, C], tone: 'copper', opacity: emphasis(2) * (1 - s.transferReveal) + 0.06 * s.transferReveal },
    );
  }
  const section = (at: Vec, hinge1: Vec, hinge2: Vec, vertex: string, tone: Tone, offset: readonly [number, number]) => {
    triangles.push({ at, vertex, tone, visibility: faceVis });
    faces.push({ points: [at, O, S], tone, opacity: 0.22 * faceVis });
    lines.push(
      stroke(O, at, tone, 2.8, faceVis),
      stroke(at, S, tone, 3.4, faceVis),
      // Place the two perpendicular marks on opposite sides of the hinge. The profile carries the inclination arc.
      { ...rightAngle(at, hinge1, O, 0.21, tone), opacity: faceVis },
      { ...rightAngle(at, hinge2, S, 0.18, tone), opacity: faceVis },
    );
    if (transfer || !choosingRays) labels.push({ ...tag(at, vertex, tone, offset), opacity: faceVis });
  };
  if (faceVis > 0.01) {
    section(M, A, B, 'M', 'teal', [0, 17]);
    if (transfer) section(N, B, C, 'N', 'copper', [15, 0]);
    if (faceVis > 0.99) {
      rows.faceBase = degreeText(faceAngle);
      if (transfer) rows.adjacentBase = degreeText(adjacentAngle);
    }
  }

  const handles: DiagramHandle[] =
    ((sideFace && !choosingRays) || transfer) && split > 0.99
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
    rect: [0, 0, 1 - 0.48 * split, 1],
    radius: transfer ? 2.23 : 1.98,
    target: [0, 0, 0.76],
    // The shallow view leaves a clear apex above the projected base even at the lowest height.
    eye: [2.6, -6.4, 1.9],
    solids: [{ vertices: [A, B, C, D, S], faces: FACES, tone: 'muted', opacity: 0.25 }],
    faces,
    lines,
    labels,
    points: [point(S, 'gold'), point(O, 'ink'), ...(choosingRays ? [point(M, 'ink')] : [])],
    handles,
  };
  const views: DiagramView[] = [main];
  if (split > 0.01) {
    const profile = profiles(S, triangles, split);
    if (transfer && faceVis > 0.99) {
      const comparison = s.stretch === 1 ? '=' : s.stretch > 1 ? '>' : '<';
      views.push({
        ...profile,
        labels: [...(profile.labels ?? []), { ...tag([-0.86, 0, -0.48], '∠SMO ' + comparison + ' ∠SNO', 'ink', [0, 0]), size: 24 }],
      });
    } else views.push(profile);
  }
  const choices = sideFace
    ? [choosingRays ? faceRayChoices(s.faceRayChoice) : comparisonChoices(s)]
    : transfer
      ? [transferChoices(s)]
      : undefined;
  const instruction = handles.length ? (rayPair?.feedback ?? 'Потяните S вверх или вниз.') : undefined;
  return { views, rows, choices, instruction };
}
