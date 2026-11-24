import { add, cross, dot, sub, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { clamp01, mix } from '../../fx/geo';
import { drawn } from '../../fx/read';
import {
  arc,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramSolid,
  type DiagramView,
} from '../../stage/diagram';
import { CENTRE, CUBE, DIAGONAL, FACES, HEX, LOWER, P, Q, Q0, R, R0, U, UPPER, V, W, X, openedHalf } from './model';
import { OPEN_CUT_ANSWER } from './story';

const HOME: Vec = [4, -3, 4];
// From this side X is beyond the cube's silhouette as well as beyond its bottom face.
const BOTTOM_VIEW: Vec = [4.2, 3.1, 3.5];
const UNIT_DIAGONAL = unit(DIAGONAL)!;
const VERTICAL: Vec = [0, 0, 1];
const PROJECTION_EYE = cross(sub(Q0, R0), VERTICAL);
// The diagonal projects horizontally, so the cap centre tracks a hand moving left or right.
const HERO_UP = unit(cross(HOME, DIAGONAL))!;
const GIVEN = [P, Q, R];
const GIVEN_NAMES = ['P', 'Q', 'R'];
const OFFSETS = [
  [13, 15],
  [-15, 10],
  [12, -16],
] as const;
const TRACES = [
  [P, U],
  [U, Q],
  [R, W],
  [W, P],
  [Q, V],
  [V, R],
] as const;

function projectionView(s: State): DiagramView {
  const opacity = s.project;
  const labels: DiagramLabel[] = [
    { at: add(mix(R0, X, 0.5), [0, 0, 1.38]), text: 'В плоскости проецирования', size: 22, opacity },
    { at: R, text: 'R', tone: 'gold', offset: [-8, -17], opacity },
    { at: Q, text: 'Q', tone: 'gold', offset: [-9, -16], opacity },
  ];
  const lines: DiagramLine[] = [
    { points: [R, Q], tone: 'gold', width: 3.4, opacity },
    { points: [mix(R0, Q0, -0.2), mix(R0, X, 1.12)], tone: 'blue', width: 1.6, opacity: opacity * 0.47 },
  ];
  const points: DiagramPoint[] = [R, Q].map((at) => ({ at, tone: 'gold', radius: 5, opacity }));
  if (s.drops > 0) {
    for (const [from, to, text, dx] of [
      [Q, Q0, 'Q₀', -9],
      [R, R0, 'R₀', 4],
    ] as const) {
      lines.push({ points: [from, mix(from, to, s.drops)], tone: 'blue', dashed: true, width: 2.1, opacity });
      if (s.drops > 0.98) {
        points.push({ at: to, tone: 'blue', opacity });
        labels.push({ at: to, text, tone: 'blue', offset: [dx, 20], opacity });
      }
    }
    lines.push({ points: [R0, mix(R0, Q0, s.drops)], tone: 'blue', width: 3, opacity });
  }
  if (s.extension > 0) {
    lines.push(
      { points: [Q, mix(Q, X, s.extension)], tone: 'gold', width: 2.4, dashed: true, opacity },
      { points: [Q0, mix(Q0, X, s.extension)], tone: 'blue', width: 2.4, dashed: true, opacity },
    );
    if (s.extension > 0.98) {
      points.push({ at: X, tone: 'teal', radius: 5.5, opacity });
      labels.push({ at: X, text: 'X', tone: 'teal', offset: [7, 21], opacity });
    }
  }
  return {
    rect: [0.65, 0.04, 0.35, 0.92],
    target: add(mix(R0, X, 0.5), [0, 0, 0.43]),
    eye: PROJECTION_EYE,
    up: VERTICAL,
    radius: 1.13,
    minWidth: 3,
    lines,
    points,
    labels,
  };
}

export function cubeFrame(s: State, step: string): DiagramFrame {
  const solids: DiagramSolid[] = [],
    faces: DiagramFace[] = [],
    lines: DiagramLine[] = [];
  const points: DiagramPoint[] = [],
    labels: DiagramLabel[] = [],
    handles: DiagramHandle[] = [];
  const rows: Record<string, string> = { given: 'P, Q и R — середины рёбер' };
  const lowerHalf = openedHalf(-1, s.split, s.flat);
  const upperHalf = openedHalf(1, s.split);
  const lower = lowerHalf.place;
  const cap = HEX.map(lower);
  const overhead = s.flat;
  const hero = step === 'open' || step === 'triangle' || step === 'open-cut' || step === 'face-on';
  const openingEye = hero ? mix(unit([5, -4, 5])!, unit(HOME)!, s.cut) : unit(HOME)!;
  // The eye travels round the cut before looking squarely down its normal.
  const eye = mix(mix(openingEye, unit(BOTTOM_VIEW)!, s.project), UNIT_DIAGONAL, overhead);
  const target = mix(mix(CENTRE, [0.24, 0.91, 0.26], s.project), lowerHalf.centre, overhead);
  const radius = hero ? 0.86 : 0.98 + 0.2 * s.project - 0.11 * overhead;
  const up: Vec = hero ? mix(mix([0, 0, 1], HERO_UP, s.cut), [0, 0, 1], overhead) : [0, 0, 1];
  const exposure = step === 'open-cut' ? s.cut * clamp01(s.split / 0.22) : s.cut;
  if (s.split > 0 || overhead > 0) {
    solids.push({ vertices: LOWER.vertices.map(lower), faces: LOWER.faces, tone: 'copper', opacity: 0.68 - 0.32 * overhead });
    const upperVisibility = 1 - overhead;
    if (upperVisibility > 0.001) {
      solids.push({ vertices: UPPER.vertices.map(upperHalf.place), faces: UPPER.faces, tone: 'copper', opacity: 0.74 * upperVisibility });
      // Only paint the far half's cut once its outward normal faces the class.
      const show = exposure * upperVisibility * clamp01(dot(upperHalf.normal, unit(eye)!) / 0.4);
      if (show > 0.001) {
        const secondCap = HEX.map(upperHalf.place).reverse();
        faces.push({ points: secondCap, tone: 'teal', opacity: 0.47 * show, outline: false });
        lines.push({ points: [...secondCap, secondCap[0]], tone: 'teal', width: 4.6, opacity: show });
        for (const at of secondCap) points.push({ at, tone: 'teal', radius: 6.5, opacity: show });
      }
    }
  } else {
    solids.push({ vertices: CUBE, faces: FACES, tone: 'copper', opacity: s.project ? 0.61 : 0.9, fillOpacity: 0.6 });
  }
  if (hero && s.split < 0.15 && overhead === 0) {
    const emphasis = 1 - s.split / 0.15;
    for (const [a, b] of [
      [1, 3],
      [2, 6],
      [4, 5],
    ]) {
      lines.push({ points: [CUBE[a], CUBE[b]], width: 3.2, tone: 'gold', opacity: emphasis, hiddenBySolid: true });
      for (const at of [CUBE[a], CUBE[b]]) points.push({ at, tone: 'copper', radius: 3.5, opacity: emphasis });
    }
  }
  if (s.facePair > 0) {
    for (const [id, tone] of [
      [0, 'teal'],
      [5, 'blue'],
    ] as const) {
      const face = FACES[id].map((i) => CUBE[i]);
      faces.push({ points: face, tone, opacity: 0.26 * s.facePair, outline: false });
      lines.push({ points: [...face, face[0]], tone, width: 3.3, opacity: s.facePair, hiddenBySolid: true });
    }
  }
  if (exposure > 0) {
    faces.push({ points: cap, tone: 'teal', opacity: 0.47 * exposure, outline: false });
    lines.push({ points: [...cap, cap[0]], tone: 'teal', width: 4.6, opacity: exposure });
  }
  if (s.guess > 0) {
    lines.push({
      points: drawn([...GIVEN, P].map(lower), s.guess),
      tone: 'gold',
      width: 3 - exposure,
      dashed: true,
      opacity: 1 - exposure * (0.68 - 0.44 * overhead),
    });
  }
  GIVEN.forEach((p, i) => {
    const at = lower(p);
    points.push({ at, radius: 6, tone: 'gold' });
    labels.push({ at, text: GIVEN_NAMES[i], tone: 'gold', offset: OFFSETS[i] });
  });
  if (exposure > 0) {
    for (const p of HEX) points.push({ at: lower(p), radius: 6.5, tone: 'teal', opacity: exposure });
    rows.sides = '6';
  }
  if (s.project > 0) {
    faces.push(
      {
        points: [
          [-0.75, -0.13, 0],
          [1.2, -0.13, 0],
          [1.2, 2.22, 0],
          [-0.75, 2.22, 0],
        ],
        tone: 'blue',
        opacity: 0.075 * s.project,
        outline: false,
      },
      { points: FACES[0].map((i) => CUBE[i]), tone: 'blue', opacity: 0.13 * s.project, outline: false },
    );
    for (const y of [0, 1, 2])
      lines.push({
        points: [
          [-0.75, y, 0],
          [1.2, y, 0],
        ],
        width: 1.3,
        tone: 'blue',
        opacity: 0.22 * s.project,
      });
    for (const x of [0, 1])
      lines.push({
        points: [
          [x, -0.13, 0],
          [x, 2.22, 0],
        ],
        width: 1.3,
        tone: 'blue',
        opacity: 0.22 * s.project,
      });
  }
  if (s.throughP > 0) {
    faces.push({ points: [P, Q, R], tone: 'gold', opacity: 0.12 * s.throughP, outline: false });
    points.push({ at: P, tone: 'gold', radius: 8, opacity: s.throughP });
  }
  if (s.drops > 0) {
    faces.push({ points: [Q, R, mix(R, R0, s.drops), mix(Q, Q0, s.drops)], tone: 'blue', opacity: 0.16 * s.drops });
    lines.push(
      { points: [Q, mix(Q, Q0, s.drops)], tone: 'blue', dashed: true, opacity: s.drops },
      { points: [R, mix(R, R0, s.drops)], tone: 'blue', dashed: true, opacity: s.drops },
      { points: [R, Q], tone: 'gold', width: 2.5, opacity: s.drops },
      { points: [R0, Q0], tone: 'blue', width: 2.5, opacity: s.drops },
    );
    points.push({ at: Q0, tone: 'blue', opacity: s.drops }, { at: R0, tone: 'blue', opacity: s.drops });
    labels.push(
      { at: Q0, text: 'Q₀', tone: 'blue', offset: [-17, 13], opacity: s.drops },
      { at: R0, text: 'R₀', tone: 'blue', offset: [9, 19], opacity: s.drops },
    );
  }
  if (s.extension > 0) {
    lines.push(
      { points: [Q, mix(Q, X, s.extension)], tone: 'gold', dashed: true, opacity: s.project },
      { points: [Q0, mix(Q0, X, s.extension)], tone: 'blue', dashed: true, opacity: s.project },
    );
    if (s.extension > 0.98) {
      points.push({ at: X, tone: 'teal' });
      labels.push({ at: X, text: 'X', tone: 'teal', offset: [0, -17] });
      rows.point = 'QR ∩ Q₀R₀';
    }
  }
  if (s.bottom > 0) {
    lines.push({ points: [X, mix(X, P, s.bottom)], tone: 'teal', dashed: true, width: 2, opacity: s.project });
    rows.meet = 'XP';
  }
  TRACES.forEach(([a, b], i) => {
    const fraction = clamp01(s.trace - i);
    if (fraction > 0) {
      lines.push({ points: [lower(a), lower(mix(a, b, fraction))], tone: 'teal', width: 4 });
    }
  });
  if (s.otherTrace > 0) {
    lines.push({ points: [R, mix(R, V, clamp01(s.otherTrace))], tone: 'teal', width: 4.5 });
    if (s.otherTrace >= 1) {
      points.push({ at: V, tone: 'teal', radius: 5 });
      labels.push({ at: V, text: 'V', tone: 'teal', offset: [-14, -14] });
      lines.push({ points: [V, mix(V, Q, clamp01(s.otherTrace - 1))], tone: 'teal', width: 4.5 });
    }
  }
  for (const [p, threshold, name, offset] of [
    [U, 1, 'U', [-7, 26]],
    [W, 3, 'W', [13, -13]],
    [V, 5, 'V', [-14, -14]],
  ] as const) {
    if (s.trace < threshold) continue;
    points.push({ at: lower(p), tone: 'teal', radius: 5 });
    labels.push({ at: lower(p), text: name, tone: 'teal', offset });
  }
  if (s.spokes > 0) {
    const centre = lower(CENTRE);
    for (const tip of cap) lines.push({ points: [centre, mix(centre, tip, s.spokes)], tone: 'blue', width: 3.1 });
    const wedge = [centre, cap[0], cap[1]];
    faces.push({ points: wedge, tone: 'gold', opacity: 0.58 * s.spokes, outline: false });
    if (s.spokes > 0.82) {
      lines.push(arc(centre, cap[0], cap[1], 0.15, 'gold'));
      labels.push({ at: mix(centre, mix(cap[0], cap[1], 0.5), 0.51), text: '60°', tone: 'ink', size: 24 });
      rows.length = 'OP = PU = a/√2';
    }
    points.push({ at: centre, tone: 'ink', opacity: s.spokes, radius: 4 });
    labels.push({ at: centre, text: 'O', tone: 'ink', offset: [9, -13], opacity: s.spokes });
  }
  if (step === 'open-cut') {
    const end = openedHalf(1, 1).centre;
    handles.push({
      at: upperHalf.centre,
      tone: 'teal',
      move: (hand, initial) => ({ split: clamp01(initial.split + hand.deltaAlong(CENTRE, end)) }),
      settle: (state) => {
        const split = state.split < 0.025 ? 0 : state.split;
        const answer =
          split === 0
            ? 'Части куба сомкнулись. Их общая грань — сечение.'
            : split < 0.65
              ? 'Части куба разошлись. Потяните кольцо дальше, чтобы повернуть второй срез к себе.'
              : OPEN_CUT_ANSWER;
        return { held: { ...state, split }, answer };
      },
    });
  }
  const minWidth = hero ? 3.9 - 2.1 * overhead : 1.85 + 1.77 * s.project;
  const view: DiagramView = {
    rect: [0, 0, 1 - 0.35 * s.project, 1],
    target,
    radius,
    minWidth,
    up,
    eye,
    solids,
    faces,
    lines,
    points,
    labels,
    handles,
  };
  return {
    views: s.project > 0 ? [view, projectionView(s)] : [view],
    rows,
    instruction: 'Двигайте кольцо по горизонтали, чтобы раскрыть или сомкнуть куб.',
  };
}
