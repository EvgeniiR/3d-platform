import { centroid, scale, sub, type Vec } from '../../../geometry/vec';
import { edgeKey, frontFaces, visibleEdgeKeys } from '../../../geometry/visible';
import type { State } from '../../engine/timeline';
import { mix } from '../../fx/geo';
import type { DiagramChoiceGroup, DiagramFrame, DiagramLabel, DiagramLine, DiagramSolid, DiagramView, Tone } from '../../stage/diagram';
import { CUT_EYE } from './cut';
import {
  BASE_HALF,
  FRUSTUM_FACES,
  HEIGHT,
  LAYER_COUNTS,
  PRISM_FACES,
  PYRAMID_FACES,
  TETRA_FACES,
  firstPairPyramid,
  pyramid,
  pyramidBand,
  squarePyramid,
  type LayeredPyramid,
} from './model';

const PANELS = [
  [0, 0, 0.5, 1],
  [0.5, 0, 0.5, 1],
] as const;
const LAYER_EYE: Vec = [0, -6.8, 2.7];

function stackSolids(state: State, body: LayeredPyramid, tone: Tone, highlight: number) {
  const { layers, enclosing, layerInk } = state;
  const { apex, base } = body;
  const triangular = base.length === 3;
  const solids: DiagramSolid[] = [
    {
      vertices: [...base, apex],
      faces: triangular ? TETRA_FACES : PYRAMID_FACES,
      tone,
      opacity: 0.88,
      fillOpacity: 0.36 * (1 - layerInk),
    },
  ];
  for (let i = enclosing ? 0 : 1; layerInk > 0 && i < layers; i++) {
    solids.push({
      vertices: pyramidBand(body, i, layers, Boolean(enclosing)),
      faces: triangular ? PRISM_FACES : FRUSTUM_FACES,
      tone: highlight === i ? 'gold' : tone,
      opacity: (highlight === i ? 0.89 : 0.55) * layerInk,
      fillOpacity: highlight === i ? 0.75 : 0.37,
    });
  }
  return solids;
}

function stack(state: State, factor: number, shift: number, column: 0 | 1, tone: Tone, highlight: number): DiagramView {
  return {
    rect: PANELS[column],
    eye: state.twins ? LAYER_EYE : CUT_EYE,
    target: [shift * 0.28, 0, HEIGHT / 2],
    radius: 1.99,
    solids: stackSolids(state, squarePyramid(shift, factor), tone, highlight),
  };
}

function bracket(x: number, lo: number, hi: number, tone: Tone): DiagramLine[] {
  return [
    {
      points: [
        [x, 0, lo],
        [x, 0, hi],
      ],
      tone,
      width: 2.3,
    },
    ...[lo, hi].map((z): DiagramLine => ({
      points: [
        [x - 0.075, 0, z],
        [x + 0.075, 0, z],
      ],
      tone,
      width: 2,
    })),
  ];
}

export function similarStacks(state: State): DiagramFrame {
  const { scaleFactor: k, layers } = state;
  const proof = state.layerInk > 0.98;
  const height = k === 0.5 ? '1/2' : '3/4';
  const area = k === 0.5 ? '1/4' : '9/16';
  const upper = k === 0.5 ? '1/8' : '27/64';
  const views = ([1, k] as const).map((factor, i) => {
    const column = i === 0 ? 0 : 1;
    const tone = column === 0 ? 'teal' : 'copper';
    const body = stack(state, factor, 0, column, tone, 1);
    const x = -1.54;
    const top = HEIGHT * factor;
    const labels: DiagramLabel[] = [
      { at: [0, 0, 2.95], text: column === 0 ? 'Вся пирамида' : 'Верхняя пирамида', tone, size: 23 },
      { at: [x, 0, top / 2], text: column === 0 ? 'h' : 'kh', offset: [-21, 0], size: 22 },
    ];
    const lines = bracket(x, 0, top, 'ink');
    for (let i = 1; i < layers; i++) {
      const ring = pyramid(i / layers, 0).section.map((p) => scale(p, factor));
      lines.push({ points: [...ring, ring[0]], tone: 'muted', width: 1.4, opacity: 0.65 * (1 - state.layerInk), dashed: true });
    }
    if (proof) {
      const bandX = factor * BASE_HALF + 0.21;
      const bandLo = top * (1 - 2 / layers);
      const bandHi = top * (1 - 1 / layers);
      lines.push(...bracket(bandX, bandLo, bandHi, 'gold'));
      labels.push({ at: [bandX, 0, (bandLo + bandHi) / 2], text: column === 0 ? 'h/n' : 'kh/n', tone: 'gold', size: 22, offset: [26, 0] });
    }
    return { ...body, labels, lines };
  });
  return {
    views,
    rows: proof ? { height, area, volumeLaw: `k³ = ${upper}`, wholeGap: `Sh/${layers}` } : { height },
    choices: proof
      ? [
          {
            label: 'Доля высоты k',
            options: [
              { id: 'half-height', label: '1/2', set: { scaleFactor: 0.5 }, selected: k === 0.5 },
              { id: 'three-quarter-height', label: '3/4', set: { scaleFactor: 0.75 }, selected: k === 0.75 },
            ],
          },
          stackChoice(state.enclosing),
        ]
      : undefined,
  };
}

function stackChoice(enclosing: number): DiagramChoiceGroup {
  return {
    label: 'Стопка призм',
    options: [
      { id: 'inner-stack', label: 'Внутри', set: { enclosing: 0 }, selected: !enclosing },
      { id: 'outer-stack', label: 'Снаружи', set: { enclosing: 1 }, selected: Boolean(enclosing) },
    ],
  };
}

function layerChoices(state: State): DiagramChoiceGroup[] {
  return [
    {
      label: 'Число слоёв',
      options: LAYER_COUNTS.map((layers) => ({
        id: `layers-${layers}`,
        label: String(layers),
        set: { layers },
        selected: layers === state.layers,
      })),
    },
    stackChoice(state.enclosing),
  ];
}

function focusedBandChoice(active: number): DiagramChoiceGroup {
  return {
    label: 'Выбранный слой',
    options: ['У вершины', 'Посередине', 'У основания'].map((label, bandFocus) => ({
      id: `focus-band-${bandFocus}`,
      label,
      set: { bandFocus },
      selected: bandFocus === active,
    })),
  };
}

function planOfGaps(base: readonly Vec[], n: number, focus: number, ink: number, area: string): DiagramView {
  const areaTerm = (numerator: number) => {
    if (numerator === 0) return '0';
    if (numerator === n ** 2) return area;
    return `${numerator === 1 ? '' : numerator}${area}/${n ** 2}`;
  };
  const inner = focus ** 2;
  const outer = (focus + 1) ** 2;
  const centre = centroid(base);
  const aligned = base.map((p) => sub(p, centre));
  const sections = Array.from({ length: n + 1 }, (_, i) => aligned.map((p) => scale(p, i / n)));
  // Projecting the differences onto one plane partitions the original base.
  const rings = sections.slice(1).flatMap((outer, i) => {
    const inner = sections[i];
    return outer.map((p, j) => {
      const next = (j + 1) % outer.length;
      return {
        points: [p, outer[next], inner[next], inner[j]],
        tone: i === focus ? 'gold' : 'muted',
        opacity: (i === focus ? 0.52 : 0.06) * ink,
      } as const;
    });
  });
  const boundary = (i: number, tone: Tone, opacity: number, width: number): DiagramLine => ({
    points: [...sections[i], sections[i][0]],
    tone,
    opacity,
    width,
  });
  const lines = sections.slice(1).map((_, i) => boundary(i + 1, 'ink', 0.51, 1.5));
  if (focus > 0) lines.push(boundary(focus, 'gold', 1, 2.9));
  lines.push(boundary(focus + 1, 'gold', 1, 2.9));
  return {
    rect: PANELS[1],
    radius: 1.74,
    eye: [0, 0, 1],
    up: [0, 1, 0],
    faces: rings,
    lines,
    labels: [
      ...(ink > 0.98
        ? [
            {
              at: [0, -1.51, 0] as Vec,
              text: `ΔS = ${areaTerm(outer)} − ${areaTerm(inner)} = ${areaTerm(outer - inner)}`,
              tone: 'gold' as const,
              size: 22,
            },
          ]
        : []),
      { at: [0, 1.51, 0], text: ink > 0.98 ? 'Разности площадей' : 'Совмещённые сечения', size: 21 },
    ],
  };
}

/** The true pyramid is a wire outline drawn over the translucent bounds. Its own rear edges stay dotted. */
function referencePyramid(solid: DiagramSolid, eye: Vec): DiagramLine[] {
  const { vertices, faces } = solid;
  const wire = faces.map((indices) => ({ ids: indices.map(String), corners: indices.map((index) => vertices[index]) }));
  const front = visibleEdgeKeys(wire, frontFaces(wire, centroid(vertices), { kind: 'parallel', direction: scale(eye, -1) }));
  const baseCount = vertices.length - 1;
  const edges = vertices.slice(0, baseCount).flatMap(
    (_, i) =>
      [
        [i, (i + 1) % baseCount],
        [i, baseCount],
      ] as const,
  );
  return edges.map(([from, to]) => {
    const visible = front.has(edgeKey(String(from), String(to)));
    return {
      points: [vertices[from], vertices[to]],
      tone: 'ink',
      width: visible ? 3.2 : 1.5,
      dashed: !visible,
      opacity: visible ? 1 : 0.45,
    };
  });
}

const PAIR_PYRAMIDS = ([0, 1] as const).map((member) => ({
  body: firstPairPyramid(member),
  label: member === 0 ? 'I' : 'II',
  name: member === 0 ? 'Тетраэдр I' : 'Тетраэдр II',
  vertices: member === 0 ? ['B', 'C', 'C′'] : ['B', 'C′', 'B′'],
}));

function pyramidBounds(state: State, body: LayeredPyramid, pair?: (typeof PAIR_PYRAMIDS)[number]): DiagramFrame {
  const { gapInk, layers, enclosing, bandFocus } = state;
  const { base, apex } = body;
  const h = apex[2];
  const centre = centroid(base);
  const focus = Math.round((bandFocus * (layers - 1)) / 2);
  const [truePyramid, ...prisms] = stackSolids(state, body, 'teal', focus);
  const mode = enclosing ? 'Внешние призмы' : 'Внутренние призмы';
  const ends = [focus / layers, (focus + 1) / layers];
  const heights = ends.map((ratio) => h * (1 - ratio));
  const side = apex[0] < 0 ? 1 : -1;
  const bracketX = side * (pair ? 1.31 : 1.59);
  const lines: DiagramLine[] = [
    { points: [centre, apex], tone: 'muted', dashed: true, width: 1.5 },
    ...referencePyramid(truePyramid, CUT_EYE),
    ...ends
      .filter((ratio) => ratio > 0)
      .map((ratio): DiagramLine => {
        const section = base.map((p) => mix(apex, p, ratio));
        return { points: [...section, section[0]], tone: 'gold', width: 2.3 };
      }),
    ...bracket(bracketX, heights[1], heights[0], 'gold'),
  ];
  const labels: DiagramLabel[] = [
    { at: [apex[0] * 0.5, 0, 3.02], text: pair?.name ?? mode, size: 23 },
    { at: apex, text: pair ? 'A' : 'P', offset: [0, -18] },
    { at: centre, text: 'O', offset: [0, 10] },
    { at: [bracketX, 0, (heights[0] + heights[1]) / 2], text: pair ? 'h₁/n' : 'h/n', tone: 'gold', size: 21, offset: [side * 25, 0] },
  ];
  if (pair) labels.push(...base.map((at, i): DiagramLabel => ({ at, text: pair.vertices[i], offset: [0, 18] })));
  return {
    views: [
      {
        rect: PANELS[0],
        eye: CUT_EYE,
        target: [apex[0] * 0.28, 0, HEIGHT / 2],
        radius: 1.99,
        solids: prisms.map((solid) => (solid.tone === 'gold' ? solid : { ...solid, opacity: 0.34 })),
        lines,
        labels,
      },
      planOfGaps(base, layers, focus, gapInk, pair ? 'S₁' : 'S'),
    ],
    rows: gapInk > 0.98 ? { volumeGap: `${pair ? 'S₁h₁' : 'Sh'}/${layers}` } : {},
    choices: [...layerChoices(state), ...(gapInk > 0.98 ? [focusedBandChoice(bandFocus)] : [])],
  };
}

export function boundsFrame(state: State): DiagramFrame {
  return pyramidBounds(state, squarePyramid(state.shear));
}

export function firstPairBoundsFrame(state: State): DiagramFrame {
  const { boundTetrahedron } = state;
  const pair = PAIR_PYRAMIDS[boundTetrahedron];
  const frame = pyramidBounds(state, pair.body, pair);
  const tetrahedron: DiagramChoiceGroup = {
    label: 'Тетраэдр',
    options: PAIR_PYRAMIDS.map(({ label }, i) => ({
      id: `bound-tetrahedron-${i}`,
      label,
      set: { boundTetrahedron: i },
      selected: boundTetrahedron === i,
    })),
  };
  return { ...frame, choices: [tetrahedron, ...(frame.choices ?? [])] };
}

export function equalStacks(state: State): DiagramFrame {
  const { shear, layers } = state;
  const proof = state.layerInk > 0.98;
  const views = [0, shear].map((offset, index) => {
    const body = stack(state, 1, offset, index === 0 ? 0 : 1, index === 0 ? 'teal' : 'copper', 1);
    const mode = index === 0 ? 'Вершина над центром' : 'Вершина сдвинута';
    const x = -1.48;
    return {
      ...body,
      lines: bracket(x, 0, HEIGHT, 'ink'),
      labels: [
        { at: [offset * 0.28, 0, 3.02] as Vec, text: mode, size: 21 },
        { at: [x, 0, HEIGHT / 2] as Vec, text: 'h', offset: [-20, 0] as const, size: 22 },
      ],
    };
  });
  return {
    views,
    rows: proof ? { matchingStacks: 'V₁ = V₂', volumeGap: `Sh/${layers}` } : {},
    choices: proof ? layerChoices(state) : undefined,
  };
}
