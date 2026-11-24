import { add, centroid, cross, mid, scale, sub, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { clamp01, mix } from '../../fx/geo';
import {
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramLabel,
  type DiagramLine,
  type DiagramSolid,
  type DiagramView,
  type Tone,
} from '../../stage/diagram';
import { FIRST_PAIR, PRISM, PRISM_FACES, PRISM_HEIGHT, TETRA_FACES, UNPACK, prismCell, sideFoot } from './model';

const TONES: readonly Tone[] = ['copper', 'teal', 'blue'];
const ROMAN = ['I', 'II', 'III'];
export const PRISM_EYE: Vec = [0.91, -0.247, 0.34];
const PRISM_CENTRE: Vec = [-0.02, 0, PRISM_HEIGHT / 2];
const LETTER = 32;
const VERTEX = ['A', 'B', 'C', 'A′', 'B′', 'C′'];

// For each comparison, two tetrahedra stand on equal-area triangles cut from ONE side face.
// Prism vertices 0–2 are ABC and 3–5 are their upper translates.
const COMPARISONS = [FIRST_PAIR, { apex: 5, side: [0, 1, 4, 3], left: 1, right: 2 }];

function prismOutline(opacity: number): DiagramLine[] {
  return [
    [0, 1, 2, 0],
    [3, 4, 5, 3],
    [0, 3],
    [1, 4],
    [2, 5],
  ].map((ids) => ({
    points: ids.map((id) => PRISM[id]),
    tone: 'muted',
    width: 1.9,
    dashed: true,
    opacity,
  }));
}

function pairViews(pair: number, turn: number, proof: number): DiagramView[] {
  const setup = COMPARISONS[pair - 1];
  const [p, q, r, s] = setup.side.map((index) => PRISM[index]);
  const apex = PRISM[setup.apex];
  const foot = sideFoot(apex, p, q);
  const normal = unit(sub(apex, foot))!;
  const alongSide = unit(sub(q, p))!;
  const finalEye = unit(add(scale(normal, 2.45), add(scale(alongSide, -3.9), [0, 0, pair === 1 ? -4.2 : 4.2])))!;
  const triangles = [
    [p, q, r],
    [p, r, s],
  ];
  const bases: DiagramFace[] = triangles.map((points, i) => ({ points, tone: TONES[setup.left + i], opacity: 0.51, outline: true }));
  const wallCentre = centroid([p, q, r, s]);
  const beyond = [p, q, r, s, p].map((v) => mix(wallCentre, v, 1.12));
  const lines: DiagramLine[] = [
    { points: [p, r], tone: 'ink', width: 3 },
    ...prismOutline(0.71 * (1 - turn)),
    { points: beyond, tone: 'muted', dashed: true, width: 1.8, opacity: 0.8 * proof },
    { points: [add(foot, scale(alongSide, -0.35)), add(foot, scale(alongSide, 0.35))], tone: 'gold', width: 2.1, opacity: proof },
    { points: [apex, foot], tone: 'gold', dashed: true, width: 3.1, opacity: proof },
    { ...rightAngle(foot, apex, add(foot, sub(q, p)), 0.16, 'gold'), opacity: proof },
  ];
  const nums = triangles.map((tri, i): DiagramLabel => ({
    at: centroid(tri),
    text: ROMAN[setup.left + i],
    tone: TONES[setup.left + i],
    size: 30,
  }));
  const solids: DiagramSolid[] = [setup.left, setup.right].map((id) => ({
    vertices: prismCell(id, 0),
    faces: TETRA_FACES,
    tone: TONES[id],
    opacity: 0.58,
    fillOpacity: 0.36,
  }));
  const labels: DiagramLabel[] = [
    { at: apex, text: VERTEX[setup.apex], tone: proof > 0.01 ? 'gold' : 'ink', size: LETTER, offset: [-13, -20] },
    { at: mid(apex, foot), text: pair === 1 ? 'h₁' : 'h₂', tone: 'gold', offset: [-22, 0], size: 30, opacity: proof },
    ...nums,
  ];
  setup.side.forEach((id, i) => {
    labels.push({ at: PRISM[id], text: VERTEX[id], size: LETTER, offset: [i % 3 === 0 ? -14 : 13, 16] });
    lines.push({ points: [apex, PRISM[id]], tone: 'ink', width: 2, opacity: 0.84, hiddenBySolid: true });
  });
  for (const id of [0, 1, 2, 3, 4, 5])
    if (id !== setup.apex && !setup.side.includes(id)) {
      labels.push({ at: PRISM[id], text: VERTEX[id], size: LETTER, tone: 'muted', opacity: 1 - turn, offset: [-14, 16] });
    }
  const spatial: DiagramView = {
    rect: [0, 0, 1 - 0.4 * clamp01((turn - 0.24) / 0.4), 1],
    target: mix(PRISM_CENTRE, centroid([p, q, r, s, apex, apex]), turn),
    radius: 1.88 + 0.15 * turn,
    eye: mix(unit(PRISM_EYE)!, finalEye, turn),
    up: mix([0, 0, 1], normal, turn),
    solids,
    faces: bases,
    lines,
    labels,
    points: [
      { at: apex, radius: 3.4 + 2 * proof, tone: proof > 0.01 ? 'gold' : 'ink' },
      { at: foot, radius: 4, tone: 'gold', opacity: proof },
    ],
  };
  if (turn <= 0.68) return [spatial];
  const letterInk = clamp01((turn - 0.68) / 0.28);
  const wallLabels: DiagramLabel[] = setup.side.map((id, i) => ({
    at: PRISM[id],
    text: VERTEX[id],
    size: LETTER,
    offset: [0, i < 2 ? 21 : -21],
    opacity: letterInk,
  }));
  return [
    spatial,
    {
      rect: [0.61, 0.1, 0.39, 0.8],
      target: centroid([p, q, r, s]),
      radius: 1.73,
      eye: cross(sub(q, p), [0, 0, 1]),
      faces: bases.map((face) => ({ ...face, opacity: 0.51 * letterInk })),
      lines: [{ ...lines[0], opacity: letterInk }],
      labels: [...wallLabels, ...nums.map((label) => ({ ...label, opacity: letterInk }))],
    },
  ];
}

export function prismFrame(state: State, step: string): DiagramFrame {
  const { spread, seams, pair, proof } = state;
  if (pair > 0) {
    return {
      views: pairViews(pair, state.pairTurn, proof),
      rows: proof > 0.9 ? { equality: pair === 1 ? 'V₁ = V₂' : 'V₂ = V₃' } : {},
    };
  }

  const centre = PRISM_CENTRE;
  const solids: DiagramSolid[] = state.cells
    ? TONES.map((tone, i) => ({
        vertices: prismCell(i, spread),
        faces: TETRA_FACES,
        tone,
        opacity: i === 0 ? 0.78 : 0.78 * (1 - state.prismResult),
      }))
    : step === 'whole-prism'
      ? [{ vertices: prismCell(0, 0), faces: TETRA_FACES, tone: 'copper', opacity: 0.85, fillOpacity: 0.45 }]
      : [{ vertices: PRISM, faces: PRISM_FACES, tone: 'muted', opacity: 0.92, fillOpacity: 0.27 }];
  const labels: DiagramLabel[] = [];
  const faces: DiagramFace[] = [];
  const lines: DiagramLine[] = [];
  if (step === 'whole-prism') lines.push(...prismOutline(0.85));
  if (seams > 0 && !state.cells) {
    const first = clamp01(2 * seams);
    const second = clamp01(2 * seams - 1);
    for (const [base, reveal, tone] of [
      [1, first, 'copper'],
      [4, second, 'teal'],
    ] as const) {
      const a = PRISM[0];
      const b = PRISM[base];
      const end = mix(b, PRISM[5], reveal);
      faces.push({ points: [a, b, end], tone, opacity: 0.34 * reveal });
      lines.push({ points: [a, end], tone, width: 2.5, opacity: reveal });
    }
  }
  if (state.cells && state.prismResult < 1) {
    const faceInk = clamp01(3 * (spread - 0.55));
    for (let i = 0; i < 3; i++) {
      const cell = prismCell(i, spread);
      labels.push({ at: centroid(cell), text: ROMAN[i], tone: TONES[i], size: 32, offset: [23, -19], opacity: 1 - state.prismResult });
      const delta = scale(UNPACK, (i - 1) * spread);
      for (const [j, ids] of [
        [0, [0, 1, 5]],
        [1, [0, 4, 5]],
      ] as const) {
        if (i !== j && i !== j + 1) continue;
        const triangle = ids.map((id) => add(PRISM[id], delta));
        const mark = mix(centroid(triangle), triangle[j === 0 ? 1 : 2], 0.27);
        labels.push({
          at: mark,
          text: j === 0 ? 'ABC′' : 'AB′C′',
          size: 26,
          offset: [j === 0 ? -12 : 12, j === 0 ? 15 : -14],
          opacity: faceInk,
        });
      }
    }
  } else if (!state.cells) {
    for (let i = 0; i < PRISM.length; i++) {
      labels.push({ at: PRISM[i], text: VERTEX[i], offset: [i % 3 === 0 ? -12 : 12, i < 3 ? 14 : -13], size: LETTER });
    }
  }
  if (state.prismResult > 0) {
    // A wire outline keeps the entire prism visible around its selected third.
    lines.push(...prismOutline(0.78 * state.prismResult));
    for (const id of [0, 1, 2, 5])
      labels.push({
        at: PRISM[id],
        text: VERTEX[id],
        size: LETTER,
        offset: [id === 0 ? -12 : 12, id === 5 ? -14 : 13],
        opacity: state.prismResult,
      });
  }
  if ((state.prismTargetInk && step === 'whole-prism') || state.prismResult) {
    const ink = step === 'whole-prism' ? state.prismTargetInk : 1;
    const [a, b, c, tip] = prismCell(0, state.cells ? spread : 0);
    faces.push({ points: [a, b, c], tone: 'copper', opacity: 0.36 * ink, outline: true });
    lines.push({ points: [c, tip], tone: 'gold', width: 2.5, opacity: ink }, { ...rightAngle(c, tip, a, 0.14, 'gold'), opacity: ink });
    labels.push(
      { at: mix(centroid([a, b, c]), c, 0.28 * state.prismResult), text: 'S', tone: 'copper', size: 20, opacity: ink },
      { at: mid(tip, c), text: 'h', offset: [12, 0], tone: 'gold', size: 20, opacity: ink },
    );
  }
  const interactive = step === 'three-pieces';
  const handle = add(PRISM[3], scale(UNPACK, spread));
  const view: DiagramView = {
    target: centre,
    eye: PRISM_EYE,
    radius: 1.88 + 1.07 * state.prismWide,
    solids,
    faces,
    lines,
    labels,
    handles: interactive
      ? [
          {
            at: handle,
            tone: 'blue',
            label: 'A′',
            move: (hand, initial) => ({ spread: clamp01(initial.spread + hand.deltaAlong(PRISM[3], add(PRISM[3], UNPACK))) }),
          },
        ]
      : [],
  };
  return {
    views: [view],
    rows:
      state.prismResult > 0.9
        ? { equality: 'V₁ = V₂ = V₃', whole: 'Sh', onePart: 'Sh/3' }
        : step === 'whole-prism' && state.prismTargetInk > 0.98
          ? { whole: 'Sh' }
          : {},
    instruction: interactive ? 'Потяните отмеченную вершину, чтобы собрать или раздвинуть три части.' : undefined,
  };
}
