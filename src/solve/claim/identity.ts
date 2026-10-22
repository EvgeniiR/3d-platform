import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { rat, ratAdd } from '../../math/rational';
import type { RootSumTerm } from '../../math/format';
import type {
  Application,
  Claim,
  LineRef,
  PointDefinition,
  ProofSnapshot,
  SnapshotInput,
  Triple,
  Cycle,
  AngleTarget,
  PlaneRecord,
} from './types';

// Only records copied and recursively frozen here may enter identity caches.
const owned = new WeakSet<object>();
const serialized = new WeakMap<object, string>();
const factKeys = new WeakMap<Claim, string>();
const shapes = new WeakMap<Application, string>();
const validSnapshots = new WeakSet<ProofSnapshot>();
const canonicalCycles = new WeakMap<Cycle, Cycle>();
export const isImmutableData = (value: object): boolean => owned.has(value);

/** Canonical, lossless serialization: BigInt is distinct from a string, and keys are sorted. */
export function stableKey(value: unknown): string {
  if (value === undefined) return 'u';
  if (value === null) return 'null';
  if (typeof value === 'bigint') return `i${value}`;
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value !== 'object') throw new Error('Proof identity requires data records');
  const known = serialized.get(value);
  if (known !== undefined) return known;
  const result = Array.isArray(value)
    ? `[${value.map(stableKey).join(',')}]`
    : `{${Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => compare(a, b))
        .map(([key, item]) => `${JSON.stringify(key)}:${stableKey(item)}`)
        .join(',')}}`;
  if (owned.has(value)) serialized.set(value, result);
  return result;
}
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Collect only identical positive radicands; no equality oracle for different nested roots. */
export function canonicalSurfaceTerms(terms: readonly Readonly<RootSumTerm>[]): readonly Readonly<RootSumTerm>[] | null {
  const collected = new Map<string, RootSumTerm>();
  for (const term of terms) {
    if (term.coefficient.n <= 0n || term.coefficient.d <= 0n || radSign(term.radicand) <= 0) return null;
    const key = stableKey(term.radicand),
      coefficient = rat(term.coefficient.n, term.coefficient.d),
      previous = collected.get(key);
    collected.set(key, { radicand: term.radicand, coefficient: previous ? ratAdd(previous.coefficient, coefficient) : coefficient });
  }
  return immutable([...collected].sort(([a], [b]) => compare(a, b)).map(([, term]) => term));
}

/** Compact identities are checked against their full immutable records at admission. */
function digest(value: unknown): string {
  const text = stableKey(value);
  let first = 2166136261,
    second = 2246822519;
  for (let i = 0; i < text.length; i++) {
    first = Math.imul(first ^ text.charCodeAt(i), 16777619);
    second = Math.imul(second ^ text.charCodeAt(i), 3266489917);
  }
  return `${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
}
/** Copy untrusted data once; previously owned immutable branches can safely be shared. */
export function immutable<T>(value: T): T {
  const copies = new WeakMap<object, object>();
  const copy = (item: unknown): unknown => {
    if (typeof item === 'function' || typeof item === 'symbol') throw new Error('Proof records must contain only plain data');
    if (!item || typeof item !== 'object' || owned.has(item)) return item;
    const previous = copies.get(item);
    if (previous) return previous;
    const proto = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && proto !== Object.prototype && proto !== null) throw new Error('Proof records must contain only plain data');
    const result: Record<string, unknown> | unknown[] = Array.isArray(item) ? [] : {};
    copies.set(item, result);
    for (const [key, child] of Object.entries(item))
      Object.defineProperty(result, key, { value: copy(child), enumerable: true, configurable: true, writable: true });
    Object.freeze(result);
    owned.add(result);
    return result;
  };
  return copy(value) as T;
}
export function freezeSnapshot(input: SnapshotInput): ProofSnapshot {
  const snapshot = immutable({ ...input, id: `snapshot:${digest(input)}` });
  validSnapshots.add(snapshot);
  return snapshot;
}
/** A public shallow freeze is insufficient: only an owned, content-checked snapshot is cached. */
export function hasSnapshotIdentity(snapshot: ProofSnapshot): boolean {
  if (validSnapshots.has(snapshot)) return true;
  const { id, ...data } = snapshot;
  const valid = id === `snapshot:${digest(data)}`;
  if (valid && owned.has(snapshot)) validSnapshots.add(snapshot);
  return valid;
}
export function canonicalLine(line: LineRef): LineRef {
  return compare(line[0], line[1]) <= 0 ? [line[0], line[1]] : [line[1], line[0]];
}
export function planeId(triple: Triple): string {
  return `plane:${stableKey([...triple].sort(compare))}`;
}
export function semanticPlaneId(record: PlaneRecord): string {
  if ('triple' in record) return planeId(record.triple);
  const def = record.definition;
  switch (def.form) {
    case 'parallel-line':
      return `plane:${stableKey({ ...def, points: canonicalLine(def.points), line: canonicalLine(def.line) })}`;
    case 'parallel-lines':
      return `plane:${stableKey({ ...def, lines: def.lines.map(canonicalLine).sort((a, b) => compare(stableKey(a), stableKey(b))) })}`;
    case 'parallel-plane':
      return `plane:${stableKey({ ...def, reference: [...def.reference].sort(compare) })}`;
  }
}
/** A prism is the same body under any common rotation and reversal of its paired base and top. */
function canonicalPrism(base: Cycle, top: Cycle): { base: Cycle; top: Cycle } {
  let best: { base: Cycle; top: Cycle } | undefined, bestKey: string | undefined;
  for (const reverse of [false, true])
    for (let i = 0; i < base.length; i++) {
      const turn = (cycle: Cycle) => {
        const order = reverse ? [...cycle].reverse() : cycle;
        return [...order.slice(i), ...order.slice(0, i)];
      };
      const candidate = { base: turn(base), top: turn(top) },
        key = stableKey(candidate);
      if (bestKey === undefined || compare(key, bestKey) < 0) {
        best = candidate;
        bestKey = key;
      }
    }
  return best!;
}
function canonicalCycle(cycle: Cycle): Cycle {
  const cached = canonicalCycles.get(cycle);
  if (cached) return cached;
  let best: Cycle | undefined, bestKey: string | undefined;
  for (const order of [cycle, [...cycle].reverse()])
    for (let i = 0; i < cycle.length; i++) {
      const candidate = [...order.slice(i), ...order.slice(0, i)],
        key = stableKey(candidate);
      if (bestKey === undefined || compare(key, bestKey) < 0) {
        best = candidate;
        bestKey = key;
      }
    }
  if (best && owned.has(cycle)) {
    best = immutable(best);
    canonicalCycles.set(cycle, best);
  }
  return best!;
}
function canonicalAngleTarget(target: AngleTarget): unknown {
  switch (target.kind) {
    case 'rays':
      return { kind: target.kind, at: target.at, sides: [target.first, target.second].sort(compare) };
    case 'lines':
      return {
        kind: target.kind,
        lines: [canonicalLine(target.first), canonicalLine(target.second)].sort((a, b) => compare(stableKey(a), stableKey(b))),
      };
    case 'line-plane':
      return { ...target, line: canonicalLine(target.line) };
    case 'planes':
      return { kind: target.kind, planes: [target.first, target.second].sort(compare) };
    case 'dihedral':
      return { kind: target.kind, edge: canonicalLine(target.edge), sides: [target.first, target.second].sort(compare) };
  }
}
export function factKey(claim: Claim): string {
  const cached = factKeys.get(claim);
  if (cached !== undefined) return cached;
  const result = computeFactKey(claim);
  if (owned.has(claim)) factKeys.set(claim, result);
  return result;
}
function computeFactKey(claim: Claim): string {
  switch (claim.kind) {
    case 'regular-tetrahedron':
      return stableKey({ ...claim, vertices: [...claim.vertices].sort(compare) });
    case 'segments-concurrent':
      return stableKey({ ...claim, segments: claim.segments.map(canonicalLine) });
    case 'volume-ratio':
      return stableKey({ ...claim, numerator: [...claim.numerator].sort(compare), denominator: [...claim.denominator].sort(compare) });
    case 'pyramid-partition': {
      if (claim.base.length !== 4 || claim.cut.length !== 4) return stableKey(claim);
      const pairs = claim.base.map((base, i) => [base, claim.cut[i]]);
      const cycles = [pairs, [...pairs].reverse()].flatMap((cycle) => cycle.map((_, i) => [...cycle.slice(i), ...cycle.slice(0, i)]));
      return stableKey({ kind: claim.kind, apex: claim.apex, pairs: cycles.map(stableKey).sort(compare)[0] });
    }
    case 'tetrahedron-partition': {
      // Keep the common apex and each base vertex's corresponding cut point together.
      if (claim.tetra.length !== 4 || claim.cut.length !== 3) return stableKey(claim);
      const pairs = claim.cut.map((cut, i) => [claim.tetra[i + 1], cut]);
      return stableKey({ kind: claim.kind, apex: claim.tetra[0], pairs: pairs.sort((a, b) => compare(stableKey(a), stableKey(b))) });
    }
    case 'angle':
      return stableKey({ ...claim, target: canonicalAngleTarget(claim.target) });
    case 'parallel-plane-directions':
    case 'planes-parallel':
    case 'planes-perpendicular':
      return stableKey({ kind: claim.kind, planes: [claim.first, claim.second].sort(compare) });
    case 'polygon-partition':
      return stableKey({
        ...claim,
        cycle: canonicalCycle(claim.cycle),
        parts: claim.parts.map(canonicalCycle).map(stableKey).sort(compare),
      });
    case 'convex-polygon':
    case 'shape':
    case 'polygon-area-sq':
    case 'section-boundary':
    case 'section-area-sq':
    case 'section-kind':
    case 'regular-polygon':
    case 'polygon-centre':
    case 'parallelogram-centre':
      return stableKey({ ...claim, cycle: canonicalCycle(claim.cycle) });
    case 'noncollinear':
    case 'triangle-centroid':
    case 'triangle-area-sq':
      return stableKey({ ...claim, triangle: [...claim.triangle].sort(compare) });
    case 'prism-body':
      return stableKey({ kind: claim.kind, ...canonicalPrism(claim.base, claim.top) });
    case 'pyramid-body':
      return stableKey({ ...claim, base: canonicalCycle(claim.base) });
    case 'bipyramid-poles':
      return stableKey({ ...claim, equator: canonicalCycle(claim.equator), poles: canonicalLine(claim.poles) });
    case 'square-bipyramid-boundary':
      return stableKey({
        ...claim,
        equator: canonicalCycle(claim.equator),
        poles: canonicalLine(claim.poles),
        faces: claim.faces
          .map((face) => [...face].sort(compare))
          .map(stableKey)
          .sort(compare),
      });
    case 'polyhedron-kind':
    case 'solid-volume-sq':
    case 'polyhedron-volume-sq':
      return stableKey({ ...claim, vertices: [...claim.vertices].sort(compare) });
    case 'solid-surface-area':
      return stableKey({
        ...claim,
        vertices: [...claim.vertices].sort(compare),
        terms: canonicalSurfaceTerms(claim.terms) ?? claim.terms,
      });
    case 'tetra-volume-sq':
      return stableKey({ ...claim, tetra: [...claim.tetra].sort(compare) });
    case 'equal-plane-distances':
      return stableKey({ kind: claim.kind, plane: claim.plane, points: [claim.first, claim.second].sort(compare) });
    case 'equal-directed-segments': {
      const pair = [claim.first, claim.second],
        reverse = pair.map(([a, b]) => [b, a]);
      return stableKey({
        kind: claim.kind,
        pairs: [pair, [...pair].reverse(), reverse, [...reverse].reverse()].map(stableKey).sort(compare)[0],
      });
    }
    case 'square':
      return stableKey({ ...claim, cycle: canonicalCycle(claim.cycle) });
    case 'centre':
      return stableKey({ ...claim, square: canonicalCycle(claim.square) });
    case 'division':
      return stableKey(compare(claim.a, claim.b) <= 0 ? claim : { ...claim, a: claim.b, b: claim.a, t: radSub(RAD_ONE, claim.t) });
    case 'length-less':
      return stableKey({ ...claim, first: canonicalLine(claim.first), second: canonicalLine(claim.second) });
    case 'length-sq':
      return stableKey({ ...claim, segment: canonicalLine(claim.segment) });
    case 'length-ratio-sq':
      return stableKey({ ...claim, numerator: canonicalLine(claim.numerator), denominator: canonicalLine(claim.denominator) });
    case 'distance-between-lines-sq':
      return stableKey({
        kind: claim.kind,
        lines: [canonicalLine(claim.first), canonicalLine(claim.second)].sort((a, b) => compare(stableKey(a), stableKey(b))),
        value: claim.value,
      });
    case 'line-position':
      return stableKey({
        kind: claim.kind,
        lines: [canonicalLine(claim.first), canonicalLine(claim.second)].sort((a, b) => compare(stableKey(a), stableKey(b))),
        value: claim.value,
        ...(claim.value === 'intersecting' ? { point: claim.point } : {}),
      });
    case 'not-parallel-directions':
    case 'unequal-length':
    case 'not-orthogonal-directions':
    case 'equal-length':
    case 'parallel-directions':
    case 'orthogonal-directions':
      return stableKey({
        kind: claim.kind,
        lines: [canonicalLine(claim.first), canonicalLine(claim.second)].sort((a, b) => compare(stableKey(a), stableKey(b))),
      });
    case 'direction-in-plane':
    case 'line-plane-parallel':
    case 'distance-to-line-sq':
    case 'on-line':
    case 'line-in-plane':
    case 'line-perp-plane':
    case 'foot-line':
      return stableKey({ ...claim, line: canonicalLine(claim.line) });
    default:
      return stableKey(claim);
  }
}
export function auxiliaryId(definition: PointDefinition): string {
  switch (definition.kind) {
    case 'authored-intersection':
      throw new Error('Authored intersections are given-only definitions');
    case 'parallel-plane-intersection':
      return `aux:${stableKey({ ...definition, direction: canonicalLine(definition.direction), plane: [...definition.plane].sort(compare) })}`;
    case 'face-center':
      throw new Error('Face centres are given-only definitions');
    case 'line-intersection':
      return `aux:${stableKey({ kind: definition.kind, lines: [canonicalLine(definition.first), canonicalLine(definition.second)].sort((a, b) => compare(stableKey(a), stableKey(b))) })}`;
    case 'parallel-intersection':
      return `aux:${stableKey({ ...definition, direction: canonicalLine(definition.direction), carrier: canonicalLine(definition.carrier) })}`;
    case 'translation':
      return `aux:${stableKey(definition)}`;
    case 'foot-plane':
      return `aux:${stableKey({ ...definition, plane: [...definition.plane].sort(compare) })}`;
    case 'midpoint':
      return `aux:${stableKey({ kind: definition.kind, ends: canonicalLine([definition.a, definition.b]) })}`;
    case 'foot-line':
      return `aux:${stableKey({ ...definition, line: canonicalLine(definition.line) })}`;
    case 'division':
      return `aux:${factKey({ kind: 'division', point: '', a: definition.a, b: definition.b, t: definition.t })}`;
    case 'fixed':
      throw new Error('An auxiliary point needs a semantic construction');
  }
}
export function applicationId(app: Omit<Application, 'id'>): string {
  return `app:${digest(app)}`;
}
export function applicationShape(app: Application): string {
  const cached = shapes.get(app);
  if (cached !== undefined) return cached;
  const shape = (value: unknown): unknown => {
    if (!value || typeof value !== 'object') return value;
    if ('kind' in value && value.kind === 'solid-surface-area' && 'vertices' in value)
      return { kind: value.kind, vertices: shape(value.vertices) };
    if ('terms' in value) return 'exact-value';
    if ('cosSquared' in value && 'cosSign' in value) return 'exact-angle-value';
    if (Array.isArray(value)) return value.map(shape);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)]));
  };
  const result = stableKey({
    rule: app.rule,
    revision: app.revision,
    binding: shape(app.binding),
    outputs: app.outputs.map(shape),
    introduces: app.introduces,
  });
  if (owned.has(app)) shapes.set(app, result);
  return result;
}
