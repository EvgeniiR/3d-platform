/** Semantic definition fixtures contain no theorem programme or alternate certificate checker. */
import { auxiliaryId, compare, factKey, immutable, planeId, stableKey } from '../claim/identity';
import type { Cycle, FigureSource, LineRef, Placement, PlaneRecord, PointRecord, Triple } from '../claim/types';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SectionTraceEvent } from './types';

export type CubeCornerFrame = Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1' | 'K', string>>;
type Auxiliary = PointRecord & { readonly origin: 'auxiliary' };
export interface CubeCornerInventory {
  readonly points: CubeCornerFrame & Readonly<Record<'P' | 'Q' | 'R' | 'U' | 'V', string>>;
  /** Canonical traversal of this independent native-role fixture. */
  readonly cycle: Cycle;
  readonly placements: readonly Placement[];
  readonly goalCorners: readonly Placement[];
  readonly faces: readonly Cycle[];
  readonly facePlanes: readonly [string, string, string, string, string, string];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly auxiliaries: Readonly<Record<string, Auxiliary>>;
  readonly traceEvents: readonly SectionTraceEvent[];
  /** Projection definitions are separate from the boundary point inventory. */
  readonly areaTail: {
    readonly points: Readonly<Record<'U0' | 'V0' | 'H', string>>;
    readonly auxiliaries: Readonly<Record<string, Auxiliary>>;
  };
}
const faceKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const edgeKey = (edge: LineRef) => stableKey([...edge].sort(compare));

/** Native roles, not coordinates or book IDs, determine this one five-meet orbit. */
export function cubeCornerInventory(frame: CubeCornerFrame, figure: Extract<FigureSource, { kind: 'box' }>): CubeCornerInventory {
  const { A, B, C, D, A1, B1, C1, D1, K } = frame;
  const auxiliaries: Record<string, Auxiliary> = {};
  const meet = (through: string, direction: LineRef, carrier: LineRef, preferredName: string) => {
    const definition = { kind: 'parallel-intersection', through, direction, carrier } as const;
    const point = auxiliaryId(definition);
    auxiliaries[point] = { origin: 'auxiliary', definition, preferredName };
    return point;
  };
  const P = meet(K, [A1, B], [A, B], 'P');
  const Q = meet(P, [A, C], [B, C], 'Q');
  const R = meet(Q, [B, C1], [C, C1], 'R');
  const U = meet(R, [C, D1], [D1, C1], 'U');
  const V = meet(U, [A1, C1], [A1, D1], 'V');
  const walk = [K, P, Q, R, U, V];
  const native = sectionNativeFaces(figure);
  const wanted = [
    [A, B, B1, A1],
    [A, B, C, D],
    [B, C, C1, B1],
    [C, D, D1, C1],
    [A1, B1, C1, D1],
    [D, A, A1, D1],
  ];
  const supports = wanted.map((f) => {
    const found = native.find((g) => faceKey(f) === faceKey(g));
    if (!found) throw new Error('Cube frame must follow native face topology');
    return found;
  });
  const facePlanes = supports.map((f) => planeId(f.slice(0, 3) as unknown as Triple)) as unknown as CubeCornerInventory['facePlanes'];
  const planes = Object.fromEntries(supports.map((f, i) => [facePlanes[i], { triple: f.slice(0, 3) as unknown as Triple }]));
  const start = walk.indexOf([...walk].sort(compare)[0]);
  const forward = native.indexOf(supports[start]) < native.indexOf(supports[(start + 5) % 6]);
  const cycle = walk.map((_p, i) => walk[(start + (forward ? i : -i) + 6) % 6]);
  const faces = cycle.map(
    (p, i) => supports[walk.findIndex((a, j) => edgeKey([a, walk[(j + 1) % 6]]) === edgeKey([p, cycle[(i + 1) % 6]]))],
  );
  const placements: readonly Placement[] = [
    { point: K, edge: [A, A1] },
    { point: P, edge: [A, B] },
    { point: Q, edge: [B, C] },
    { point: R, edge: [C, C1] },
    { point: U, edge: [D1, C1] },
    { point: V, edge: [A1, D1] },
  ];
  const traceEvents: SectionTraceEvent[] = [P, Q, R, U, V].map((target, i) => {
    const d = auxiliaries[target].definition;
    if (d.kind !== 'parallel-intersection') throw new Error('Expected a parallel meet');
    return { kind: 'parallel', carrier: facePlanes[i], through: d.through, along: d.direction, target, edge: d.carrier };
  });
  // The closing join reaches the already authored K; it creates no sixth point.
  traceEvents.push({ kind: 'join', carrier: facePlanes[5], through: [V, K], target: K, edge: [A, A1] });
  const areaAuxiliaries: Record<string, Auxiliary> = {};
  const foot = (point: string, line: LineRef, preferredName: string) => {
    const definition = { kind: 'foot-line', point, line } as const,
      id = auxiliaryId(definition);
    areaAuxiliaries[id] = { origin: 'auxiliary', definition, preferredName };
    return id;
  };
  const U0 = foot(U, [D, C], 'U0'),
    V0 = foot(V, [A, D], 'V0'),
    H = foot(A, [P, Q], 'H');
  return immutable({
    points: { ...frame, P, Q, R, U, V },
    cycle,
    placements,
    goalCorners: placements.slice(1),
    faces,
    facePlanes,
    planes,
    auxiliaries,
    traceEvents,
    areaTail: { points: { U0, V0, H }, auxiliaries: areaAuxiliaries },
  });
}

export type PyramidCornerFrame = Readonly<Record<'A' | 'B' | 'C' | 'D' | 'S' | 'M', string>>;
export interface PyramidCornerInventory {
  readonly points: PyramidCornerFrame & Readonly<Record<'N' | 'O' | 'T' | 'E' | 'P', string>>;
  readonly auxiliaries: Readonly<Record<string, Auxiliary>>;
  readonly cycle: Cycle;
  readonly faces: readonly Cycle[];
  readonly goalCorners: readonly Placement[];
  readonly nativePlacement: Placement;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly firstDiagonal: string;
  readonly secondDiagonal: string;
  readonly traceEvents: readonly SectionTraceEvent[];
}
/** Two relative corners and three ordinary midpoint definitions, with native diagonal carriers. */
export function pyramidCornerInventory(
  frame: PyramidCornerFrame,
  figure: Extract<FigureSource, { kind: 'regular-pyramid' }>,
): PyramidCornerInventory {
  const { A, B, C, D, S, M } = frame;
  const auxiliaries: Record<string, Auxiliary> = {};
  const add = (definition: Auxiliary['definition'], preferredName: string) => {
    const point = auxiliaryId(definition);
    auxiliaries[point] = { origin: 'auxiliary', definition, preferredName };
    return point;
  };
  const N = add({ kind: 'parallel-intersection', through: M, direction: [B, D], carrier: [S, D] }, 'N');
  // Use the native base centre definition; the diagonal-midpoint theorem
  // then certifies both role diagonals. Coincident midpoint aliases are never introduced.
  const O = add({ kind: 'midpoint', a: figure.base[0], b: figure.base[2] }, 'O');
  const T = add({ kind: 'midpoint', a: M, b: N }, 'T');
  const E = add({ kind: 'midpoint', a: S, b: A }, 'E');
  const P = add({ kind: 'line-intersection', first: [C, T], second: [S, A] }, 'P');
  const native = sectionNativeFaces(figure),
    walk = [P, M, C, N];
  const supports = [
    [S, A, B],
    [S, B, C],
    [S, C, D],
    [S, D, A],
  ].map((f) => {
    const found = native.find((g) => faceKey(f) === faceKey(g));
    if (!found) throw new Error('Pyramid frame must follow native face topology');
    return found;
  });
  const start = walk.indexOf([...walk].sort(compare)[0]);
  const forward = native.indexOf(supports[start]) < native.indexOf(supports[(start + 3) % 4]);
  const cycle = walk.map((_p, i) => walk[(start + (forward ? i : -i) + 4) % 4]);
  const faces = cycle.map(
    (p, i) => supports[walk.findIndex((a, j) => edgeKey([a, walk[(j + 1) % 4]]) === edgeKey([p, cycle[(i + 1) % 4]]))],
  );
  const first: Triple = [S, B, D],
    second: Triple = [S, A, C];
  const firstDiagonal = planeId(first),
    secondDiagonal = planeId(second);
  const planes: Record<string, PlaneRecord> = { [firstDiagonal]: { triple: first }, [secondDiagonal]: { triple: second } };
  const at = figure.base.indexOf(C);
  return immutable({
    points: { ...frame, N, O, T, E, P },
    auxiliaries,
    cycle,
    faces,
    goalCorners: [
      { point: N, edge: [S, D] },
      { point: P, edge: [S, A] },
    ],
    nativePlacement: { point: C, edge: [C, figure.base[(at + 1) % 4]] },
    planes,
    firstDiagonal,
    secondDiagonal,
    traceEvents: [
      { kind: 'parallel', carrier: firstDiagonal, through: M, along: [B, D], target: N, edge: [S, D] },
      { kind: 'join', carrier: secondDiagonal, through: [C, T], target: P, edge: [S, A] },
    ],
  });
}
