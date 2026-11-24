import { flatToSpace, foldTransforms, placeAt, type UnfoldFace, type Unfolding } from '../../../geometry/unfold';
import { add, dot, scale, sub, type Frame, type Pt2, type Vec } from '../../../geometry/vec';

const LONG = 30;
const SIDE = 12;
export const SPIDER: Vec = [0, 6, 11];
export const FIRST_TIE = 78 / 49;
export const SECOND_TIE = 78 / 25;
export const SIX_FACE_MIN_SPAN = [37, 31] as const;
export const SIX_FACE_LOWER_SQUARE = SIX_FACE_MIN_SPAN[0] ** 2 + SIX_FACE_MIN_SPAN[1] ** 2;
export const fly = (height: number): Vec => [LONG, SIDE / 2, height];

export interface Chain {
  readonly first: number;
  readonly turn: 1 | -1;
  readonly count: number;
}
export const CEILING: Chain = { first: 0, turn: 1, count: 1 };
export const FOUR: Chain = { first: 0, turn: 1, count: 2 };
export const FIVE: Chain = { first: 0, turn: 1, count: 3 };
export const SIX: Chain = { first: 0, turn: 1, count: 4 };
export const MIRROR: Chain = { first: 0, turn: -1, count: 3 };

export const wrap = (n: number) => ((n % 4) + 4) % 4;
const startOfBelt: readonly Vec[] = [
  [0, 0, 12],
  [0, 12, 12],
  [0, 12, 0],
  [0, 0, 0],
];
const around: readonly Vec[] = [
  [0, 1, 0],
  [0, 0, -1],
  [0, -1, 0],
  [0, 0, 1],
];
const inward: readonly Vec[] = [
  [0, 0, -1],
  [0, -1, 0],
  [0, 0, 1],
  [0, 1, 0],
];
const alongRoom: Vec = [1, 0, 0];

export interface Strip {
  readonly chain: Chain;
  readonly net: Unfolding;
  /** The interior rectangular faces in traversal order: ceiling, right, floor, left are 0–3. */
  readonly walls: readonly number[];
}

function rectangle(x: number, y: number, w: number, h: number): Pt2[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

function patch(flat: Pt2[], frame: Frame): UnfoldFace {
  const ids = flat.map(([u, v]) => add(frame.origin, add(scale(frame.ex, u), scale(frame.ey, v))).join(','));
  return { ids, flat, frame, parent: null, hinge: null };
}

/** A band chart (u,v): u runs along the room, v runs clockwise around its square cross-section. */
function makeStrip(chain: Chain): Strip {
  const walls = Array.from({ length: chain.count }, (_, i) => chain.first + i * chain.turn);
  const end = (wall: number, east: boolean) => {
    const face = wrap(wall);
    const x = east ? LONG : 0;
    const ex = scale(inward[face], east ? 1 : -1);
    const ey = around[face];
    const origin = sub(add(startOfBelt[face], scale(alongRoom, x)), add(scale(ex, x), scale(ey, SIDE * wall)));
    return patch(rectangle(east ? LONG : -SIDE, SIDE * wall, SIDE, SIDE), { origin, ex, ey });
  };
  const middle = walls.map((wall) => {
    const face = wrap(wall),
      ey = around[face];
    return patch(rectangle(0, SIDE * wall, LONG, SIDE), {
      origin: sub(startOfBelt[face], scale(ey, SIDE * wall)),
      ex: alongRoom,
      ey,
    });
  });
  const faces = [end(walls[0], false), ...middle, end(walls[walls.length - 1], true)];
  // The first long wall stays put. Explicit hinges keep a strip from becoming a different net
  // where the first and last end walls would also be neighbours of the other long faces.
  for (let i = 0; i < faces.length; i++) {
    if (i === 1) continue;
    const parent = i === 0 ? 1 : i - 1;
    const hinge = faces[i].ids.filter((id) => faces[parent].ids.includes(id));
    faces[i].parent = parent;
    faces[i].hinge = [hinge[0], hinge[1]];
  }
  const bounds: Unfolding['bounds'] = {
    min: [-SIDE, SIDE * Math.min(...walls)],
    max: [LONG + SIDE, SIDE * (1 + Math.max(...walls))],
  };
  return { chain, walls, net: { faces, bounds, overlaps: [], warning: null } };
}

export const CONTINUATIONS = [
  { count: 1, turn: 1 },
  { count: 2, turn: 1 },
  { count: 2, turn: -1 },
  { count: 3, turn: 1 },
  { count: 3, turn: -1 },
  { count: 4, turn: 1 },
  { count: 4, turn: -1 },
] as const;

const STRIPS = [0, 1, 2, 3].flatMap((first) => CONTINUATIONS.map((continuation) => makeStrip({ first, ...continuation })));

export const stripFor = (chain: Chain): Strip =>
  STRIPS.find(({ chain: c }) => c.first === chain.first && c.turn === chain.turn && c.count === chain.count)!;

/** The two end points are fixed in their own walls. When a wall turns, its image turns with it. */
export function chartPoint(face: UnfoldFace, point: Vec): Pt2 {
  const offset = sub(point, face.frame.origin);
  return [dot(offset, face.frame.ex), dot(offset, face.frame.ey)];
}

export interface Development {
  readonly strip: Strip;
  readonly points: readonly Pt2[];
  readonly length2: number;
  readonly valid: boolean;
}

const within = (x: number, a: number, b: number) => a - 1e-9 <= x && x <= b + 1e-9;

export function develop(strip: Strip, height: number): Development {
  const { walls, net } = strip;
  const start = chartPoint(net.faces[0], SPIDER);
  const finish = chartPoint(net.faces[net.faces.length - 1], fly(height));
  const du = finish[0] - start[0],
    dv = finish[1] - start[1];
  const vAt = (u: number): Pt2 => [u, start[1] + ((u - start[0]) * dv) / du];
  const points: Pt2[] = [start, vAt(0)];
  for (let i = 1; i < walls.length; i++) {
    const v = SIDE * Math.max(walls[i - 1], walls[i]);
    points.push([start[0] + ((v - start[1]) * du) / dv, v]);
  }
  points.push(vAt(LONG), finish);
  // Each face rectangle is convex. Entry and exit on the two claimed edges, in this order,
  // suffice for the whole of the straight segment to stay on the chosen faces.
  const valid = points.every(([u, v], i) => {
    if (i && u < points[i - 1][0] - 1e-9) return false;
    if (i === 1) return within(v, walls[0] * SIDE, (walls[0] + 1) * SIDE);
    if (i === points.length - 2) {
      const last = walls[walls.length - 1];
      return within(v, last * SIDE, (last + 1) * SIDE);
    }
    return i === 0 || i === points.length - 1 || within(u, 0, LONG);
  });
  return { strip, points, length2: du * du + dv * dv, valid };
}

export function chordPoint({ points }: Development, fraction: number): Pt2 {
  const a = points[0];
  const b = points.at(-1)!;
  return [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction];
}

type ChordPiece = { from: number; to: number } & ({ onPaper: true; face: UnfoldFace } | { onPaper: false });

/** Clip the ruler against the actual rectangles, retaining the material face of each covered interval. */
export function chordPieces({ strip, points }: Development): ChordPiece[] {
  const start = points[0];
  const end = points.at(-1)!;
  const pieces: ChordPiece[] = [];
  const covered: { from: number; to: number; face: UnfoldFace }[] = [];
  for (const face of strip.net.faces) {
    const { flat } = face;
    // The lower-left and upper-right corners bound every rectangle in this chart.
    let from = 0;
    let to = 1;
    for (const axis of [0, 1] as const) {
      const lo = flat[0][axis];
      const hi = flat[2][axis];
      const delta = end[axis] - start[axis];
      if (delta === 0) {
        if (!within(start[axis], lo, hi)) to = -1;
        continue;
      }
      const a = (lo - start[axis]) / delta;
      const b = (hi - start[axis]) / delta;
      from = Math.max(from, Math.min(a, b));
      to = Math.min(to, Math.max(a, b));
    }
    if (from < to) covered.push({ from, to, face });
  }
  let cursor = 0;
  for (const { from, to, face } of covered.sort((a, b) => a.from - b.from)) {
    // Consecutive faces on the strip meet at the same parameter, within rounding error.
    if (from > cursor + 1e-9) pieces.push({ from: cursor, to: from, onPaper: false });
    if (to > cursor) pieces.push({ from: Math.max(cursor, from), to, face, onPaper: true });
    cursor = Math.max(cursor, to);
  }
  if (cursor < 1 - 1e-9) pieces.push({ from: cursor, to: 1, onPaper: false });
  return pieces;
}

/** Carry the segment from A as far as the first cut edge, using only the facets it actually meets. */
export function foldedPrefix(development: Development) {
  const pieces = chordPieces(development);
  const firstGap = pieces.findIndex((piece) => !piece.onPaper);
  if (firstGap < 1) return undefined;
  const until = pieces[firstGap].from;
  const exit = chordPoint(development, until);
  const last = pieces[firstGap - 1];
  if (!last.onPaper) return undefined;
  const { face } = last;
  const edges: Vec[][] = [];
  for (const [i, a] of face.flat.entries()) {
    const b = face.flat[(i + 1) % face.flat.length];
    if (within(exit[0], Math.min(a[0], b[0]), Math.max(a[0], b[0])) && within(exit[1], Math.min(a[1], b[1]), Math.max(a[1], b[1]))) {
      edges.push([flatToSpace(face, a), flatToSpace(face, b)]);
    }
  }
  const route = [
    SPIDER,
    ...pieces.slice(0, firstGap).flatMap((piece) => (piece.onPaper ? [flatToSpace(piece.face, chordPoint(development, piece.to))] : [])),
  ];
  return { route, edges, until };
}

/** Every simple face sequence between the opposite end walls uses a contiguous part of the four-wall cycle. */
export function families(height: number): (Development | undefined)[] {
  const best: (Development | undefined)[] = Array(4).fill(undefined);
  for (const strip of STRIPS) {
    const candidate = develop(strip, height);
    const previous = best[strip.chain.count - 1];
    if (candidate.valid && (!previous || candidate.length2 < previous.length2)) best[strip.chain.count - 1] = candidate;
  }
  return best;
}

export function winningFaceCounts(height: number): number[] {
  // On 1 ≤ h ≤ 6 the minima for three, four and five faces have squared lengths
  // (43−h)², 37²+(18−h)² and (31+h)²+24². Across six faces |Δu|≥37, |Δv|≥31.
  // The two differences are linear; comparing h itself also resolves adjacent floating-point
  // values at which rounding the squared distances could manufacture a tie.
  if (height < FIRST_TIE) return [5];
  if (height === FIRST_TIE) return [4, 5];
  if (height < SECOND_TIE) return [4];
  if (height === SECOND_TIE) return [3, 4];
  return [3];
}

export function snapHeight(h: number): number {
  for (const landmark of [1, FIRST_TIE, 2, SECOND_TIE, 4, 6]) {
    if (Math.abs(h - landmark) < 0.065) return landmark;
  }
  return Math.max(1, Math.min(6, h));
}

/** The marked material segment and every seam use the same rigid transformations as the paper. */
export function foldedRoute(development: Development, opening: number) {
  const { net } = development.strip;
  const placements = foldTransforms(net, opening);
  const panels = net.faces.map((face, i) => face.flat.map((point) => placeAt(placements[i], point)));
  const route = development.points.map((point, i) => placeAt(placements[Math.min(i, placements.length - 1)], point));
  return { panels, route, placements };
}

export const cubeLeg = (seam: number) => Math.hypot(3, seam - 1.5) + Math.hypot(3, 4.5 - seam);

/** Two square faces with the hinge along the y-axis. Positive u is the moving face. */
export function hinged(u: number, v: number, opening: number): Vec {
  if (u <= 0) return [u, v, 0];
  const angle = ((1 - opening) * Math.PI) / 2;
  return [u * Math.cos(angle), v, u * Math.sin(angle)];
}

export function roomCorners(): Vec[] {
  return [...startOfBelt, ...startOfBelt.map((p) => add(p, [LONG, 0, 0]))];
}
export const ROOM_FACES = [[0, 1, 2, 3], [4, 7, 6, 5], ...[0, 1, 2, 3].map((i) => [i, 4 + i, 4 + wrap(i + 1), wrap(i + 1)])];

/** Material marks on the different end walls identify the same physical room in every strip. */
export function endDrawing(east: boolean): Vec[][] {
  const x = east ? LONG : 0;
  const shape = (pairs: readonly Pt2[]): Vec[] => pairs.map(([y, z]) => [x, y, z]);
  if (!east)
    return [
      shape([
        [1, 0],
        [1, 5.5],
        [3.5, 5.5],
        [3.5, 0],
      ]),
      shape([
        [2.7, 2.4],
        [3.1, 2.4],
      ]),
    ];
  return [
    shape([
      [7.8, 6.8],
      [10.8, 6.8],
      [10.8, 9.2],
      [7.8, 9.2],
      [7.8, 6.8],
    ]),
    shape([
      [9.3, 6.8],
      [9.3, 9.2],
    ]),
  ];
}
