/**
 * Figures of the measurement grid: the declared dimension sets, the resolved vertices, the hull, the symmetry
 * group and the point references (vertex, edge midpoint, ratio point, face centre) the questions are built from.
 * Everything here is floating point on the resolved scene with one tolerance: a measurement tool, never a proof,
 * and it never calls a solver.
 */
import type { LibraryTask } from '../../tasks/library';
import { atlasGeometry, cross, dot, hullFaces, norm, sub, type HullFace, type Vec } from './atlasOracle';

export type { Vec };
/** Distances and incidences are compared at this absolute tolerance; coordinates are at most about 12. */
export const TOL = 1e-7;
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const near = (a: Vec, b: Vec): boolean => norm(sub(a, b)) <= TOL;
export const isZero = (a: Vec): boolean => norm(a) <= TOL;
export const centroid = (points: readonly Vec[]): Vec => scale(points.reduce<Vec>(add, [0, 0, 0]), 1 / points.length);
/** Parallel (or one of them zero). */
export const parallel = (a: Vec, b: Vec): boolean => norm(cross(a, b)) <= TOL * Math.max(1, norm(a) * norm(b));
export const orthogonal = (a: Vec, b: Vec): boolean => Math.abs(dot(a, b)) <= TOL * Math.max(1, norm(a) * norm(b));

// ---- the declared figures ------------------------------------------------------------------------

export interface GridVariant {
  readonly id: string;
  /** `core` runs in the regression grid; `full` adds the second dimension set and the other pyramid source modes. */
  readonly tier: 'core' | 'full';
  readonly params: Readonly<Record<string, string>>;
}
type LateralKind = 'vertical' | 'apex' | 'tetrahedron' | 'octahedron';
export interface GridFigureDef {
  readonly id: string;
  readonly template: string;
  readonly variants: readonly GridVariant[];
  readonly lateral: LateralKind;
  /** Prisms and pyramids have a base centre `O`. */
  readonly centre: boolean;
}
const variant = (id: string, tier: GridVariant['tier'], params: Record<string, string>): GridVariant => ({ id, tier, params });
const prism = (n: number, core: [number, number], extra: [number, number]): GridFigureDef => ({
  id: `prism-${n}`,
  template: 'prism',
  lateral: 'vertical',
  centre: true,
  variants: [core, extra].map(([a, h], index) =>
    variant(`a${a}-h${h}`, index === 0 ? 'core' : 'full', { n: String(n), a: String(a), h: String(h), origin: 'vertex' }),
  ),
});
/** The same solid in the three source modes; `lateral` and `apothem` are the exact values of the (a, h) solid. */
const pyramid = (n: number, a: number, h: number, lateral: string, apothem: string): GridFigureDef => ({
  id: `pyramid-${n}`,
  template: 'pyramid',
  lateral: 'apex',
  centre: true,
  variants: [
    variant(`a${a}-h${h}`, 'core', { n: String(n), a: String(a), h: String(h), origin: 'center' }),
    variant(`a${a}-lateral`, 'full', { n: String(n), a: String(a), heightMode: 'lateral-edge', lateralEdge: lateral, origin: 'center' }),
    variant(`a${a}-apothem`, 'full', { n: String(n), a: String(a), heightMode: 'apothem', apothem, origin: 'center' }),
  ],
});
export const GRID_FIGURES: readonly GridFigureDef[] = [
  {
    id: 'cube',
    template: 'cube',
    lateral: 'vertical',
    centre: false,
    variants: [variant('a6', 'core', { a: '6' }), variant('a5', 'full', { a: '5' })],
  },
  {
    id: 'box',
    template: 'box',
    lateral: 'vertical',
    centre: false,
    variants: [variant('a4-b3-c12', 'core', { a: '4', b: '3', c: '12' }), variant('a2-b3-c6', 'full', { a: '2', b: '3', c: '6' })],
  },
  prism(3, [6, 4], [4, 4]),
  // a = h = 3 is a cube shape: a square prism must not be mistaken for a cube.
  prism(4, [4, 6], [3, 3]),
  prism(6, [2, 3], [4, 2]),
  // h = 4, a = 6: R^2 = 12 (n = 3), 18 (n = 4); h = 3, a = 2: R^2 = 4 (n = 6); apothem^2 = h^2 + r^2.
  pyramid(3, 6, 4, '√28', '√19'),
  pyramid(4, 6, 4, '√34', '5'),
  pyramid(6, 2, 3, '√13', '2*√3'),
  {
    id: 'tetrahedron',
    template: 'tetrahedron',
    lateral: 'tetrahedron',
    centre: false,
    variants: [variant('a6', 'core', { a: '6' }), variant('a4', 'full', { a: '4' })],
  },
  { id: 'octahedron', template: 'octahedron', lateral: 'octahedron', centre: false, variants: [variant('a6', 'core', { a: '6' })] },
];

// ---- point references ----------------------------------------------------------------------------

/** `v3` vertex 3 · `m1.4` midpoint of the vertices 1, 4 · `k0.5` the point dividing 0→5 as 1:2 · `c0.1.2.3` centre of a vertex set. */
export type Ref = string;
export const vRef = (i: number): Ref => `v${i}`;
export const mRef = (i: number, j: number): Ref => `m${Math.min(i, j)}.${Math.max(i, j)}`;
export const kRef = (from: number, to: number): Ref => `k${from}.${to}`;
export const cRef = (set: readonly number[]): Ref => `c${[...set].sort((a, b) => a - b).join('.')}`;
export const isVertexRef = (ref: Ref): boolean => ref.startsWith('v');
export function refIndices(ref: Ref): number[] {
  return ref.slice(1).split('.').map(Number);
}
/** Naming order: vertices by index, then constructed points. */
export function refOrder(ref: Ref): number {
  return isVertexRef(ref) ? refIndices(ref)[0] : 1000 + ref.charCodeAt(0) * 10;
}
export function mapRef(ref: Ref, perm: readonly number[]): Ref {
  const ids = refIndices(ref).map((i) => perm[i]);
  switch (ref[0]) {
    case 'v':
      return vRef(ids[0]);
    case 'm':
      return mRef(ids[0], ids[1]);
    case 'k':
      return kRef(ids[0], ids[1]);
    default:
      return cRef(ids);
  }
}

// ---- built figures ---------------------------------------------------------------------------------

export interface GridFigure {
  readonly def: GridFigureDef;
  readonly variant: GridVariant;
  readonly names: readonly string[];
  readonly pos: readonly Vec[];
  readonly faces: readonly HullFace[];
  /** Pairs of vertex indices (first < second) that are edges of the hull. */
  readonly edges: readonly (readonly [number, number])[];
  /** Vertex permutations preserving every pairwise distance; the identity comes first. */
  readonly group: readonly (readonly number[])[];
  /** Outward supporting planes, for the exterior test. */
  readonly hull: readonly { readonly point: Vec; readonly normal: Vec }[];
  /** Lateral edges, oriented from the base end to the top end. */
  readonly lateral: readonly (readonly [number, number])[];
  /** One constructed point per orbit of an edge midpoint, of a lateral 1:2 point and of a base centre. */
  readonly constructedReps: readonly Ref[];
}

function symmetryGroup(pos: readonly Vec[]): number[][] {
  const n = pos.length;
  const d = pos.map((p) => pos.map((q) => norm(sub(p, q))));
  const perms: number[][] = [];
  const image: number[] = [];
  const used = new Array<boolean>(n).fill(false);
  const place = (k: number): void => {
    if (k === n) {
      perms.push([...image]);
      return;
    }
    for (let j = 0; j < n; j += 1) {
      if (used[j]) continue;
      let ok = true;
      for (let i = 0; i < k && ok; i += 1) ok = Math.abs(d[k][i] - d[j][image[i]]) <= TOL;
      if (!ok) continue;
      used[j] = true;
      image[k] = j;
      place(k + 1);
      used[j] = false;
    }
  };
  place(0);
  return perms;
}

export function refPosition(figure: Pick<GridFigure, 'pos'>, ref: Ref): Vec {
  const ids = refIndices(ref);
  const p = (i: number) => figure.pos[i];
  switch (ref[0]) {
    case 'v':
      return p(ids[0]);
    case 'm':
      return scale(add(p(ids[0]), p(ids[1])), 0.5);
    case 'k':
      return add(p(ids[0]), scale(sub(p(ids[1]), p(ids[0])), 1 / 3));
    default:
      return centroid(ids.map(p));
  }
}

/** The task of a figure with no question: the resolved scene gives the vertices. */
export function figureTask(def: GridFigureDef, params: Readonly<Record<string, string>>): LibraryTask {
  return {
    id: `grid/figure/${def.id}`,
    title: def.id,
    statement: 'Grid figure {figure}',
    template: { id: def.template, params: { ...params } },
    kind: 'segment-length',
    slots: { segment: ['A', 'B'] },
    methods: ['synthetic'],
    method: 'synthetic',
  };
}

const figureCache = new Map<string, GridFigure>();
export function buildFigure(def: GridFigureDef, variantId: string): GridFigure {
  const key = `${def.id}/${variantId}`;
  const cached = figureCache.get(key);
  if (cached) return cached;
  const chosen = def.variants.find((v) => v.id === variantId);
  if (!chosen) throw new Error(`Unknown variant ${key}`);
  const geometry = atlasGeometry(figureTask(def, chosen.params));
  const names = geometry.vertexNames;
  const pos = names.map(geometry.point);
  const faces = hullFaces(pos);
  const pairKey = (i: number, j: number) => `${i}.${j}`;
  const faceCount = new Map<string, number>();
  for (const face of faces) {
    const members = [...face.ring].sort((a, b) => a - b);
    for (let a = 0; a < members.length; a += 1)
      for (let b = a + 1; b < members.length; b += 1)
        faceCount.set(pairKey(members[a], members[b]), (faceCount.get(pairKey(members[a], members[b])) ?? 0) + 1);
  }
  const edges = [...faceCount].filter(([, count]) => count >= 2).map(([k]) => k.split('.').map(Number) as [number, number]);
  edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const group = symmetryGroup(pos);
  const index = (name: string) => names.indexOf(name);
  const lateral = ((): [number, number][] => {
    switch (def.lateral) {
      case 'vertical':
        return names.filter((name) => name.endsWith('1')).map((top) => [index(top.slice(0, -1)), index(top)]);
      case 'apex':
        return names.filter((name) => name !== 'S').map((name) => [index(name), index('S')]);
      case 'tetrahedron':
        return ['A', 'B', 'C'].map((name) => [index(name), index('D')]);
      default:
        return ['A', 'B', 'C', 'D'].map((name) => [index(name), index('S')]);
    }
  })();
  const candidates: Ref[] = [
    ...edges.map(([i, j]) => mRef(i, j)),
    ...lateral.map(([i, j]) => kRef(i, j)),
    ...(def.centre
      ? [
          cRef(
            def.lateral === 'apex'
              ? names.flatMap((name, i) => (name === 'S' ? [] : [i]))
              : names.flatMap((name, i) => (name.endsWith('1') ? [] : [i])),
          ),
          ...(def.lateral === 'vertical' ? [cRef(names.flatMap((name, i) => (name.endsWith('1') ? [i] : [])))] : []),
        ]
      : []),
  ];
  const seen = new Set<Ref>();
  const reps: Ref[] = [];
  for (const ref of candidates) {
    if (seen.has(ref)) continue;
    reps.push(ref);
    for (const perm of group) seen.add(mapRef(ref, perm));
  }
  const centre = centroid(pos);
  const built: GridFigure = {
    def,
    variant: chosen,
    names,
    pos,
    faces,
    edges,
    group,
    hull: faces.map((face) => ({
      point: pos[face.ring[0]],
      normal: dot(sub(pos[face.ring[0]], centre), face.normal) >= 0 ? face.normal : scale(face.normal, -1),
    })),
    lateral,
    constructedReps: reps,
  };
  figureCache.set(key, built);
  return built;
}
