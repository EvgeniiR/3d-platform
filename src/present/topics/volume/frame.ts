import { add, centroid, mid, scale, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { clamp01, mix } from '../../fx/geo';
import { rightAngle, type DiagramAuthor, type DiagramFrame, type DiagramLine } from '../../stage/diagram';
import { CUT_EYE, cutFrame, cutNumbers, triangulatedFrame } from './cut';
import { PRISM_EYE, prismFrame } from './dissection';
import { boundsFrame, equalStacks, firstPairBoundsFrame, similarStacks } from './layers';
import { BASE_HALF, HEIGHT, PRISM, PRISM_HEIGHT, SQUARE, PYRAMID_FACES, TETRA_FACES } from './model';

/** A and B are midpoints of opposite sides of the base, so PAB contains the perpendicular PH. */
function profileFrame(state: State): DiagramFrame {
  const { cut: k, profileTurn: turn, profileInk: ink } = state;
  const a: Vec = [-BASE_HALF, 0, 0],
    b: Vec = [BASE_HALF, 0, 0],
    p: Vec = [0, 0, HEIGHT];
  const h = mid(a, b);
  const m = mix(p, a, k),
    n = mix(p, b, k),
    level = mid(m, n);
  const context = cutFrame({ ...state, heightMark: 0, inset: 0 }, 'profile').views[0];
  const sceneOpacity = 1 - turn;
  const bracket = (x: number, bottom: Vec, top: Vec, tone: 'ink' | 'gold'): DiagramLine[] => {
    const lower = add(bottom, [x, 0, 0]),
      upper = add(top, [x, 0, 0]);
    return [
      { points: [lower, upper], tone, width: 2.6, opacity: ink },
      ...[lower, upper].map((v) => ({ points: [add(v, [-0.08, 0, 0]), add(v, [0.08, 0, 0])], tone, width: 2, opacity: ink })),
    ];
  };
  return {
    views: [
      {
        eye: mix(unit(CUT_EYE)!, [0, -1, 0], turn),
        target: mix([0.1, -0.02, 1.18], [0, 0, 1.22], turn),
        radius: 2.21 - 0.41 * turn,
        solids: [{ vertices: [...SQUARE, p], faces: PYRAMID_FACES, tone: 'muted', opacity: 0.82 * sceneOpacity, fillOpacity: 0.15 }],
        faces: [
          ...(context.faces ?? []).map((f) => ({ ...f, opacity: (f.opacity ?? 1) * sceneOpacity })),
          { points: [p, a, b], tone: 'teal', opacity: 0.36 * ink, outline: true },
          { points: [p, m, n], tone: 'copper', opacity: 0.45 * ink, outline: true },
        ],
        lines: [
          { points: [a, b], tone: 'teal', width: 3, opacity: ink },
          { points: [m, n], tone: 'copper', width: 3.5, opacity: ink },
          { points: [p, h], tone: 'gold', dashed: true, width: 2, opacity: ink },
          { ...rightAngle(h, p, b, 0.12, 'gold'), opacity: ink },
          ...bracket(1.49, h, p, 'ink'),
          ...bracket(-1.44, level, p, 'gold'),
        ],
        points: [p, a, b, m, n, h].map((at) => ({ at, tone: 'ink', radius: 3.1, opacity: ink })),
        labels: [
          { at: p, text: 'P', offset: [0, -19] },
          { at: a, text: 'A', offset: [-13, 15], opacity: ink },
          { at: b, text: 'B', offset: [13, 15], opacity: ink },
          { at: m, text: 'M', offset: [-15, -6], opacity: ink },
          { at: n, text: 'N', offset: [15, -6], opacity: ink },
          { at: h, text: 'H', offset: [0, 16], opacity: ink },
          { at: add(mid(p, h), [1.49, 0, 0]), text: 'h', offset: [17, 0], opacity: ink },
          { at: add(mid(p, level), [-1.44, 0, 0]), text: 'kh', offset: [-20, 0], tone: 'gold', opacity: ink },
        ],
      },
    ],
    rows: { height: cutNumbers(k).height },
  };
}

function triangularShift(state: State): DiagramFrame {
  const base = PRISM.slice(0, 3);
  const shift = scale([0, 0.88, 0], state.shear);
  const apex = add(PRISM[5], shift),
    foot = add(PRISM[2], shift);
  const ring = base.map((p) => mix(apex, p, 0.58));
  const moved = clamp01(state.shear * 3);
  return {
    views: [
      {
        target: [-0.02, 0, PRISM_HEIGHT / 2],
        eye: PRISM_EYE,
        radius: 1.88,
        solids: [{ vertices: [...base, apex], faces: TETRA_FACES, tone: 'copper', opacity: 0.95, fillOpacity: 0.49 }],
        faces: [
          { points: base, tone: 'copper', opacity: 0.35, outline: true },
          { points: ring, tone: 'teal', opacity: 0.35 * moved, outline: true },
        ],
        lines: [
          { points: [PRISM[5], add(PRISM[5], [0, 1.4, 0])], dashed: true, tone: 'muted', width: 2 },
          { points: [PRISM[2], foot], dashed: true, tone: 'ink', width: 2, opacity: moved },
          { points: [apex, foot], dashed: true, tone: 'gold', width: 3 },
          rightAngle(foot, apex, add(foot, [0, -1, 0]), 0.15, 'gold'),
        ],
        points: [
          { at: foot, tone: 'gold', radius: 4 },
          { at: apex, tone: 'gold', radius: 4 },
        ],
        labels: [
          { at: mix(centroid(base), PRISM[2], 0.28), text: 'S', size: 28 },
          ...base.map((at, i) => ({ at, text: ['A', 'B', 'C'][i], size: 30, offset: [i === 0 ? -14 : 13, 16] as const })),
          { at: apex, text: moved > 0.02 ? 'P' : 'C′', offset: [8, -20], size: 31 },
          { at: mid(apex, foot), text: 'h', offset: [18, 0], tone: 'gold', size: 29 },
          { at: foot, text: 'H', offset: [15, 10], tone: 'gold', opacity: moved },
        ],
      },
    ],
    rows: { onePart: 'Sh/3' },
  };
}

export const volumeFrame: DiagramAuthor = (state, step) => {
  switch (state.scene) {
    case 1:
      return prismFrame(state, step);
    case 2:
      return triangulatedFrame(state);
    case 3:
      return profileFrame(state);
    case 4:
      return triangularShift(state);
    case 5:
      return similarStacks(state);
    case 6:
      return boundsFrame(state);
    case 7:
      return equalStacks(state);
    case 8:
      return firstPairBoundsFrame(state);
    default:
      return cutFrame(state, step);
  }
};
