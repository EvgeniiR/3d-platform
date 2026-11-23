import { add, centroid, mid, scale, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { clamp01 } from '../../fx/geo';
import {
  reading,
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramSolid,
  type DiagramText,
  type DiagramView,
} from '../../stage/diagram';
import {
  BASE_HALF,
  FRUSTUM_FACES,
  HALF_VOLUME,
  HEIGHT,
  PYRAMID_FACES,
  SHEAR_LIMIT,
  SQUARE,
  TETRA_FACES,
  pyramid,
  shares,
  snapCut,
  snapShear,
} from './model';

const CUT_STEPS = new Set(['opening-cut', 'split-volumes', 'find-half', 'compare-slices', 'return-cut']);
const SHIFT_STEPS = new Set(['move-apex', 'return-cut']);
export const CUT_EYE: Vec = [3.5, -6.8, 3.5];

export function cutNumbers(k: number) {
  if (k === HALF_VOLUME) return { height: '∛(1/2)', area: '∛(1/4)', upper: '1/2', lower: '1/2' };
  if (k === 0.5) return { height: '1/2', area: '1/4', upper: '1/8', lower: '7/8' };
  if (k === 0.25) return { height: '1/4', area: '1/16', upper: '1/64', lower: '63/64' };
  if (k === 0.75) return { height: '3/4', area: '9/16', upper: '27/64', lower: '37/64' };
  const { height, area, upper, lower } = shares(k);
  const format = (value: number) => {
    if (k > 0 && k < 1 && value < 0.001) return `< ${reading(0.001, 3)}`;
    if (k > 0 && k < 1 && value > 0.999) return `> ${reading(0.999, 3)}`;
    return reading(value, 3);
  };
  return { height: format(height), area: format(area), upper: format(upper), lower: format(lower) };
}

function cutAnswer(k: number, step: string): string {
  if (step === 'opening-cut') return 'Проверьте выбранный разрез, когда класс сделает свой прогноз.';
  if (k === 0) return 'Плоскость проходит через вершину. Объём верхней части равен нулю.';
  if (k === 1) return 'Плоскость совпадает с основанием. Вся пирамида лежит над ней.';
  if (step === 'compare-slices') return 'На одном уровне сечения обеих пирамид равны по площади.';
  if (k === 0.5) return 'Половине высоты соответствует восьмая часть объёма сверху.';
  if (k === HALF_VOLUME) return 'Объёмы равны. Высота верхней пирамиды составляет ∛(1/2) полной высоты.';
  return k < HALF_VOLUME
    ? 'Верхняя часть меньше половины. Чтобы увеличить её, опустите сечение.'
    : 'Верхняя часть больше половины. Чтобы уменьшить её, поднимите сечение.';
}

function shiftAnswer(shift: number, step: string) {
  if (step === 'return-cut') return 'При той же высоте разреза смещение вершины сохраняет обе доли объёма.';
  if (Math.abs(shift) > BASE_HALF) return 'H за пределами квадрата. Расстояние от P до плоскости основания по-прежнему равно h.';
  if (Math.abs(shift) === BASE_HALF) return 'H лежит на стороне квадрата. Отрезок PH по-прежнему перпендикулярен основанию и равен h.';
  return 'P движется параллельно основанию. Длина перпендикуляра PH остаётся равной h.';
}

function cutHandle(apex: Vec, corner: Vec, at: Vec, step: string): DiagramHandle {
  return {
    at,
    tone: 'copper',
    move: (hand, initial) => ({ cut: clamp01(initial.cut + hand.deltaAlong(apex, corner)) }),
    settle: (state) => {
      const cut = snapCut(state.cut);
      return { held: { cut }, answer: cutAnswer(cut, step) };
    },
  };
}

function shiftHandle(apex: Vec, at: Vec, step: string): DiagramHandle {
  return {
    at,
    tone: 'gold',
    move: (hand, initial) => ({
      shear: Math.max(-SHEAR_LIMIT, Math.min(SHEAR_LIMIT, initial.shear + hand.deltaAlong(apex, add(apex, [1, 0, 0])))),
    }),
    settle: (state) => {
      const shear = snapShear(state.shear);
      return { held: { shear }, answer: shiftAnswer(shear, step) };
    },
  };
}

function bodyView(state: State, step: string, shear: number, active: boolean): DiagramView {
  const { apex, foot, section, sectionCentre } = pyramid(state.cut, shear);
  const { cut: k, altitude, heightMark } = state;
  const split = k === 0 || k === 1 ? 0 : state.split;
  const lift: Vec = [0, 0, 0.48 * split];
  const tip = add(apex, lift);
  const cap = section.map((point) => add(point, lift));
  const solids: DiagramSolid[] = [];
  const faces: DiagramFace[] = [];
  const lines: DiagramLine[] = [];
  const labels: DiagramLabel[] = [];
  const points: DiagramPoint[] = [];
  const handles: DiagramHandle[] = [];
  if (k === 0) {
    solids.push({ vertices: [...SQUARE, apex], faces: PYRAMID_FACES, tone: 'teal', opacity: 0.9, fillOpacity: 0.49 });
  } else {
    if (k < 1) solids.push({ vertices: [...SQUARE, ...section], faces: FRUSTUM_FACES, tone: 'teal', opacity: 0.9, fillOpacity: 0.47 });
    solids.push({ vertices: [...cap, tip], faces: PYRAMID_FACES, tone: 'copper', opacity: 0.9, fillOpacity: 0.6 });
    faces.push({ points: section, tone: 'copper', opacity: 0.32, outline: true });
    if (split > 0.02) faces.push({ points: cap, tone: 'copper', opacity: 0.28 });
  }
  if (state.blade > 0) {
    // A corner extending beyond the section distinguishes the cutting plane from its bounded region.
    const extent = k * BASE_HALF + 0.34;
    const blade = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => add(sectionCentre, [i * extent, j * extent, 0]));
    faces.push({ points: blade, tone: 'gold', opacity: 0.09 * state.blade });
    lines.push({ points: [blade[0], blade[1], blade[2]], tone: 'gold', opacity: 0.57 * state.blade, width: 1.35 });
  }
  if (state.sliceStack > 0) {
    for (const ratio of [0.23, 0.47, 0.71, 0.9]) {
      const ring = pyramid(ratio, shear).section;
      lines.push({ points: [...ring, ring[0]], tone: 'ink', dashed: true, opacity: 0.84 * state.sliceStack, width: 2.15 });
    }
  }
  if (altitude > 0) {
    if (step === 'move-apex') {
      lines.push({
        points: [
          [-SHEAR_LIMIT, 0, HEIGHT],
          [SHEAR_LIMIT, 0, HEIGHT],
        ],
        tone: 'muted',
        dashed: true,
        arrow: true,
        width: 2,
        opacity: altitude,
      });
    }
    lines.push({ points: [apex, foot], tone: 'gold', dashed: true, width: 2.1, opacity: altitude });
    lines.push({ ...rightAngle(foot, apex, add(foot, [1, 0, 0]), 0.14, 'gold'), opacity: altitude });
    if (Math.abs(shear) >= BASE_HALF)
      lines.push({ points: [[Math.sign(shear) * BASE_HALF, 0, 0], foot], tone: 'gold', dashed: true, opacity: altitude });
    points.push({ at: foot, tone: 'gold', radius: 3.5, opacity: altitude });
    labels.push({ at: mid(apex, foot), text: 'h', tone: 'gold', offset: [-19, 0], opacity: altitude });
    labels.push({ at: foot, text: 'H', tone: 'gold', offset: [0, 14], opacity: altitude });
  }
  if (heightMark > 0) {
    const upper: Vec = [-1.5, -0.58, HEIGHT + lift[2]];
    const level: Vec = [upper[0], upper[1], sectionCentre[2] + lift[2]];
    const ground: Vec = [upper[0], upper[1], 0];
    lines.push({ points: [ground, upper], tone: 'muted', dashed: true, opacity: heightMark });
    const bracket = state.fromBase ? [level, ground] : [upper, level];
    lines.push({ points: bracket, tone: 'gold', width: 3.0, opacity: heightMark });
    for (const p of [level, upper, ground])
      lines.push({ points: [add(p, [-0.075, 0, 0]), add(p, [0.075, 0, 0])], tone: 'ink', opacity: heightMark });
    if (state.fromBase) labels.push({ at: mid(level, ground), text: '(1 − k)h', offset: [-68, 0], tone: 'gold', opacity: heightMark });
    else if (k > 0.14 && (step !== 'half-height' || k === 0.5))
      labels.push({
        at: mid(upper, level),
        text: (step === 'half-height' || step === 'four-squares') && k === 0.5 ? 'h/2' : 'kh',
        offset: [-28, 0],
        tone: 'gold',
        opacity: heightMark,
      });
    if (step === 'half-height') {
      const x = -0.34;
      const ends = [add(upper, [x, 0, 0]), add(ground, [x, 0, 0])];
      lines.push({ points: ends, tone: 'ink', width: 2, opacity: heightMark });
      for (const p of ends) lines.push({ points: [add(p, [-0.08, 0, 0]), add(p, [0.08, 0, 0])], tone: 'ink', opacity: heightMark });
      labels.push({ at: mid(ends[0], ends[1]), text: 'h', offset: [-19, 0], opacity: heightMark });
      for (const [edge, tone] of [
        [SQUARE, 'teal'],
        [section, 'copper'],
      ] as const) {
        lines.push({ points: [edge[0], edge[1]], tone, width: 4, opacity: heightMark });
        labels.push({
          at: mid(edge[0], edge[1]),
          text: edge === SQUARE ? 'a' : state.heightRow ? 'a/2' : '?',
          tone,
          offset: [0, 18],
          opacity: heightMark,
        });
      }
    }
  }
  if (split > 0.01 && k > 0 && k < 1) {
    for (const corner of [0, 1])
      lines.push({ points: [section[corner], cap[corner]], tone: 'muted', width: 1.3, dashed: true, opacity: split });
  }
  labels.push({ at: tip, text: 'P', offset: [-13, -16], tone: 'ink' });
  if (altitude > 0) labels.push({ at: [0.65, -0.68, 0], text: 'S', tone: 'teal', opacity: altitude });
  for (const j of [0, 1, 2, 3]) points.push({ at: section[j], tone: 'copper', radius: 3.4 });
  if (active && CUT_STEPS.has(step)) handles.push(cutHandle(apex, SQUARE[1], section[1], step));
  if (active && SHIFT_STEPS.has(step)) {
    const at = step === 'return-cut' ? add(apex, [-0.55, 0, 0.2]) : apex;
    if (at !== apex) lines.push({ points: [apex, at], tone: 'gold', width: 1.5 });
    handles.push(shiftHandle(apex, at, step));
  }
  return {
    target: [0.1, -0.02, 1.18 + 0.16 * split],
    eye: state.twins ? [0, -6.8, 3.5] : CUT_EYE,
    radius: 2.21,
    solids,
    faces,
    lines,
    labels,
    points,
    handles,
  };
}

const INSET: readonly [number, number, number, number] = [0.69, 0.13, 0.3, 0.72];
const PLANE_VIEW = { rect: INSET, eye: [0, 0, 1] as Vec, up: [0, 1, 0] as Vec, target: [0, 0, 0] as Vec };
function square(x: number, y: number, half: number): Vec[] {
  return [
    [x - half, y - half, 0],
    [x + half, y - half, 0],
    [x + half, y + half, 0],
    [x - half, y + half, 0],
  ];
}

function areaInset(tiles: number): DiagramView {
  const faces: DiagramFace[] = [{ points: square(0, 0, 1), tone: 'muted', opacity: 0.13, outline: true }];
  const move = clamp01(2.7 * tiles);
  faces.push({ points: square(-0.5 * move, -0.5 * move, 0.5), tone: 'copper', opacity: 0.62, outline: true });
  const remaining = [
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ];
  remaining.forEach(([x, y], i) => {
    const opacity = clamp01(4 * tiles - 1.25 - i * 0.75);
    if (opacity) faces.push({ points: square(x, y, 0.5), tone: 'teal', opacity: 0.32 * opacity, outline: true });
  });
  return {
    ...PLANE_VIEW,
    radius: 1.56,
    faces,
    labels: [
      { at: [0, 1.31, 0], text: 'Вид на основание', size: 15 },
      { at: [-0.5 * move, -0.5 * move, 0], text: 'S/4', tone: 'copper', opacity: tiles, size: 17 },
    ],
  };
}

function scaleInset(octants: number): DiagramView {
  const solids: DiagramSolid[] = [];
  for (const x of [-1, 0])
    for (const y of [-1, 0])
      for (const z of [-1, 0]) {
        const vertices = [z, z + 1].flatMap((h) => square(x + 0.5, y + 0.5, 0.5).map((p) => add(p, [0, 0, h])));
        const selected = x === 0 && y === -1 && z === 0;
        solids.push({
          vertices,
          faces: FRUSTUM_FACES,
          tone: selected ? 'copper' : 'teal',
          opacity: selected ? 0.96 : 0.9 * octants,
          fillOpacity: selected ? 0.75 : 0.22,
        });
      }
  // The two midlines of each visible outer face distinguish both layers and all four columns.
  const grid: readonly (readonly Vec[])[] = [
    [
      [1, -1, 0],
      [1, 1, 0],
    ],
    [
      [1, 0, -1],
      [1, 0, 1],
    ],
    [
      [-1, -1, 0],
      [1, -1, 0],
    ],
    [
      [0, -1, -1],
      [0, -1, 1],
    ],
    [
      [-1, 0, 1],
      [1, 0, 1],
    ],
    [
      [0, -1, 1],
      [0, 1, 1],
    ],
  ];
  const lines: DiagramLine[] = grid.map((points) => ({ points, tone: 'ink', width: 2.2, opacity: octants }));
  return {
    rect: INSET,
    eye: CUT_EYE,
    radius: 1.95,
    solids,
    lines,
    labels: [{ at: [0, 0, 1.75], text: octants > 0.9 ? 'Два слоя по четыре кубика' : 'Масштаб объёма', size: 25 }],
  };
}

function volumeInset(k: number): DiagramView {
  const boundary = 1 - 2 * shares(k).upper;
  const x = 0.38;
  const slab = (bottom: number, top: number): Vec[] => [
    [-x, bottom, 0],
    [x, bottom, 0],
    [x, top, 0],
    [-x, top, 0],
  ];
  const faces: DiagramFace[] = [];
  if (k > 0) faces.push({ points: slab(boundary, 1), tone: 'copper', opacity: 0.6, outline: true });
  if (k < 1) faces.push({ points: slab(-1, boundary), tone: 'teal', opacity: 0.57, outline: true });
  const lines: DiagramLine[] = [
    {
      points: [
        [-0.55, 0, 0],
        [0.57, 0, 0],
      ],
      tone: 'ink',
      width: 1.5,
      dashed: true,
    },
  ];
  for (let i = 1; i < 8; i++)
    lines.push({
      points: [
        [-0.49, -1 + i / 4, 0],
        [-0.39, -1 + i / 4, 0],
      ],
      tone: 'muted',
      width: 1.25,
    });
  return {
    ...PLANE_VIEW,
    radius: 1.52,
    faces,
    lines,
    labels: [
      { at: [0, 1.31, 0], text: 'Доли объёма', size: 15 },
      { at: [0.76, 0, 0], text: '1/2', size: 16 },
    ],
  };
}

export function cutFrame(state: State, step: string): DiagramFrame {
  const k = state.cut;
  const inset = state.inset;
  const views: DiagramView[] = [];
  if (state.twins) {
    const straight = bodyView(state, step, 0, false);
    const oblique = bodyView(state, step, state.shear, true);
    views.push({ ...straight, rect: [0, 0.02, 0.49, 0.94] }, { ...oblique, rect: [0.51, 0.02, 0.49, 0.94] });
  } else {
    const view = bodyView(state, step, state.shear, true);
    views.push(inset ? { ...view, rect: [0, 0, 0.68, 1] } : view);
    if (inset === 1) views.push(areaInset(state.tiles));
    if (inset === 2) views.push(scaleInset(state.tiles));
    if (inset === 3) views.push(volumeInset(k));
  }
  const rows: Record<string, DiagramText> = {};
  const numbers = cutNumbers(k);
  if (state.heightRow) rows.height = numbers.height;
  if (state.areaRow) rows.area = numbers.area;
  if (state.volumeRows) {
    rows.upper = numbers.upper;
    rows.lower = numbers.lower;
  }
  if (state.formula) rows.onePart = 'Sh/3';
  if (step === 'return-cut' && state.formula) rows.volumeLaw = 'k² · k = k³';
  if (state.twins && state.areaRow) rows.area = { source: '{{0}} для обеих', values: [numbers.area] };
  let instruction: string | undefined;
  if (CUT_STEPS.has(step)) instruction = 'Тяните точку сечения вдоль бокового ребра.';
  if (step === 'move-apex') instruction = 'Потяните вершину в сторону, сохраняя её высоту.';
  if (step === 'return-cut') instruction = 'Меняйте высоту разреза и положение вершины двумя отмеченными точками.';
  return { views, rows, instruction };
}

export function triangulatedFrame(state: State): DiagramFrame {
  const { apex, foot } = pyramid(0.5, state.shear);
  const halves = [
    [0, 1, 2],
    [0, 2, 3],
  ];
  const faces: DiagramFace[] = [];
  const labels: DiagramLabel[] = [];
  const cells: DiagramSolid[] = halves.map((indices, i) => {
    const offset = scale([0.56, -0.56, 0], (i === 0 ? 1 : -1) * state.baseSplit);
    const base = indices.map((id) => add(SQUARE[id], offset));
    const tone = i === 0 ? 'copper' : 'teal';
    faces.push({ points: base, tone, opacity: 0.47, outline: true });
    labels.push({ at: centroid(base), text: state.equalBases ? 'S/2' : i === 0 ? 'S₁' : 'S₂', offset: [0, 6], size: 27 });
    return { vertices: [...base, add(apex, offset)], faces: TETRA_FACES, tone, opacity: 0.55 };
  });
  const fade = 1 - state.baseSplit;
  const lines: DiagramLine[] = [
    { points: [apex, foot], dashed: true, tone: 'gold', width: 2.2, opacity: fade },
    { ...rightAngle(foot, apex, add(foot, [1, 0, 0]), 0.14, 'gold'), opacity: fade },
    { points: [SQUARE[0], SQUARE[2]], tone: 'ink', width: 2.2, opacity: fade },
  ];
  labels.push(
    { at: apex, text: 'P', offset: [0, -15], tone: 'gold', opacity: fade },
    { at: mid(apex, foot), text: 'h', offset: [13, 0], tone: 'gold', opacity: fade },
  );
  return {
    views: [
      {
        target: [0, 0, 1.1],
        eye: [-3.1, -5.5, 3.65],
        radius: 2.23,
        solids: cells,
        faces,
        lines,
        labels,
        points: [
          { at: apex, tone: 'gold', radius: 4.3, opacity: fade },
          { at: foot, tone: 'gold', radius: 3.2, opacity: fade },
        ],
      },
    ],
    rows: state.formula ? { sum: '(S₁ + S₂)h/3', onePart: 'Sh/3' } : {},
  };
}
