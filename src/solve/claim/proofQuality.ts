import { observePhase } from '../observation';
/** Mathematical work and drawing burden of a checked DAG, independent of its screen partition. */
import { planeFromPoints, type Plane } from '../../geometry/section';
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vSub, type V3 } from '../../math/vec3';
import { canonicalLine, compare, factKey, immutable, isImmutableData, stableKey } from './identity';
import { compoundWork, isScalarReading } from './compoundWork';
import { applicationCost } from './policy';
import { checkedArithmeticWork, type ArithmeticWork } from './arithmeticWork';
import { figureFaces } from './sectionTruth';
import { resolvePlane, resolvePoint } from './truth';
import type { AngleTarget, Application, Claim, EvidenceRef, LineRef, ProofContext, ProofSnapshot, RuleRegistry } from './types';

export const PROOF_QUALITY_MANIFEST = 'checked-dag-quality-v1' as const;

export interface ProofQuality {
  /** Registered school technique prices and curriculum distance, with audited compound work expanded. */
  readonly theoremCost: number;
  /** Audited operand/operation ledger; partial coverage remains diagnostic, never a free calculation. */
  readonly arithmetic: ArithmeticWork;
  /** Distinct derived scalar quantities, including the intermediate work of compound operations. */
  readonly computations: number;
  readonly auxiliaryPoints: number;
  /** Distinct supporting lines beyond the figure, authored data and requested target. */
  readonly auxiliaryLines: number;
  /** Distinct planes beyond the figure, authored data and requested target. */
  readonly auxiliaryPlanes: number;
  /** Points cost two units; an additional supporting line or plane costs one. */
  readonly drawingComplexity: number;
  readonly cost: number;
}

type CheckedDAG = {
  readonly applications: readonly Application[];
  readonly root: EvidenceRef;
  readonly context: ProofContext;
};

/** Scalar identity follows the geometric quantity, so an answer adapter is not another calculation. */
function segmentQuantity(first: V3, second: V3): string {
  return stableKey(['length', [stableKey(first), stableKey(second)].sort(compare)]);
}
function ratioQuantity(numerator: readonly [V3, V3], denominator: readonly [V3, V3]): string {
  return stableKey(['length-ratio', segmentQuantity(...numerator), segmentQuantity(...denominator)]);
}
function angleQuantity(target: AngleTarget): string {
  switch (target.kind) {
    case 'rays':
      return stableKey(['angle', target.kind, target.at, [target.first, target.second].sort(compare)]);
    case 'lines':
      return stableKey([
        'angle',
        target.kind,
        [stableKey(canonicalLine(target.first)), stableKey(canonicalLine(target.second))].sort(compare),
      ]);
    case 'line-plane':
      return stableKey(['angle', target.kind, canonicalLine(target.line), target.plane]);
    case 'planes':
      return stableKey(['angle', target.kind, [target.first, target.second].sort(compare)]);
    case 'dihedral':
      return stableKey(['angle', target.kind, canonicalLine(target.edge), [target.first, target.second].sort(compare)]);
  }
}
function quantity(snapshot: ProofSnapshot, claim: Claim): string | undefined {
  const cache = geometry(snapshot).quantities;
  if (isImmutableData(claim) && cache.has(claim)) return cache.get(claim);
  const result = computeQuantity(snapshot, claim);
  if (isImmutableData(claim)) cache.set(claim, result);
  return result;
}
function computeQuantity(snapshot: ProofSnapshot, claim: Claim): string | undefined {
  switch (claim.kind) {
    case 'triangle-area-sq':
      return factKey({ kind: 'polygon-area-sq', cycle: claim.triangle, value: claim.value });
    case 'section-area-sq':
      return factKey({ kind: 'polygon-area-sq', cycle: claim.cycle, value: claim.value });
    case 'tetra-volume-sq':
      return stableKey(['volume', [...claim.tetra].sort(compare), claim.value]);
    case 'polyhedron-volume-sq':
    case 'solid-volume-sq':
      return stableKey(['volume', [...claim.vertices].sort(compare), claim.value]);
    case 'angle':
      return angleQuantity(claim.target);
    case 'division':
    case 'directed-scale':
    case 'parallel-triangles':
      return factKey(claim);
    case 'length-sq':
      return segmentQuantity(qualityPosition(snapshot, claim.segment[0])!, qualityPosition(snapshot, claim.segment[1])!);
    case 'length-ratio-sq':
      return ratioQuantity(
        [qualityPosition(snapshot, claim.numerator[0])!, qualityPosition(snapshot, claim.numerator[1])!],
        [qualityPosition(snapshot, claim.denominator[0])!, qualityPosition(snapshot, claim.denominator[1])!],
      );
    case 'distance-sq':
    case 'distance-to-line-sq':
    case 'distance-between-lines-sq':
    case 'polygon-area-sq':
    case 'solid-surface-area':
    case 'volume-ratio':
      return factKey(claim);
    default:
      return undefined;
  }
}

/** Compound arithmetic retains its actual number of terms even when printed in one block. */
function internalComputations(app: Application): number {
  const b = app.binding;
  switch (b.kind) {
    case 'relation.divided-chords-unequal':
      return 1; // Subtract and factor the two independently derived chord-square identities.
    case 'section.area-fan':
      return Math.max(0, b.triangles.length - 2);
    case 'section.area-interior-fan':
      return Math.max(0, b.cycle.length - 2);
    case 'section.area-partition':
      return Math.max(0, b.parts.length - 2);
    case 'solid.surface-sum': {
      const surface = app.outputs.find((claim) => claim.kind === 'solid-surface-area');
      // Equal face groups are multiplied once; the remaining groups are added once each.
      return surface?.kind === 'solid-surface-area'
        ? Math.max(0, surface.terms.filter((term) => term.coefficient.n !== term.coefficient.d).length + surface.terms.length - 2)
        : 0;
    }
    case 'section.area-corner-cuts':
    case 'section.area-triangle-cuts':
      return Math.max(0, b.cuts.length - 1);
    default:
      return 0;
  }
}

interface Geometry {
  readonly positions: Map<string, V3 | null>;
  readonly lines: (readonly [V3, V3])[];
  readonly planes: Plane[];
  readonly lineIds: Map<string, number>;
  readonly planeIds: Map<string, number>;
  readonly carriers: WeakMap<object, Carriers>;
  readonly quantities: WeakMap<Claim, string | undefined>;
  givenCarriers?: Carriers;
  givenQuantities?: ReadonlySet<string>;
}
// Geometry is only a clarity measurement: it cannot add a theorem premise or identify two points.
const geometryCache = new WeakMap<ProofSnapshot, Geometry>();
function geometry(snapshot: ProofSnapshot): Geometry {
  let result = geometryCache.get(snapshot);
  if (!result) {
    result = {
      positions: new Map(),
      lines: [],
      planes: [],
      lineIds: new Map(),
      planeIds: new Map(),
      carriers: new WeakMap(),
      quantities: new WeakMap(),
    };
    geometryCache.set(snapshot, result);
  }
  return result;
}
function qualityPosition(snapshot: ProofSnapshot, id: string): V3 | null {
  const cache = geometry(snapshot).positions;
  if (cache.has(id)) return cache.get(id)!;
  const point = resolvePoint(snapshot, id);
  const retained = point && immutable(point);
  cache.set(id, retained);
  return retained;
}
function lineIdentity(snapshot: ProofSnapshot, line: LineRef): number | undefined {
  const g = geometry(snapshot),
    key = stableKey(canonicalLine(line));
  if (g.lineIds.has(key)) return g.lineIds.get(key);
  const a = qualityPosition(snapshot, line[0]),
    b = qualityPosition(snapshot, line[1]);
  if (!a || !b) return undefined;
  const direction = vSub(b, a);
  if (vIsZero(direction)) return undefined;
  const id = geometricLineIdentity(snapshot, a, b);
  g.lineIds.set(key, id);
  return id;
}
function geometricLineIdentity(snapshot: ProofSnapshot, a: V3, b: V3): number {
  const g = geometry(snapshot),
    direction = vSub(b, a);
  let id = g.lines.findIndex(([p, u]) => vIsZero(vCross(direction, u)) && vIsZero(vCross(vSub(a, p), u)));
  if (id < 0) {
    id = g.lines.length;
    g.lines.push([a, direction]);
  }
  return id;
}
function planeIdentity(snapshot: ProofSnapshot, plane: Plane): number {
  const g = geometry(snapshot);
  let id = g.planes.findIndex((p) => vIsZero(vCross(p.normal, plane.normal)) && radIsZero(vDot(vSub(p.point, plane.point), p.normal)));
  if (id < 0) {
    id = g.planes.length;
    g.planes.push(plane);
  }
  return id;
}
interface Carriers {
  readonly lines: Set<number>;
  readonly planes: Set<number>;
}
function carriers(snapshot: ProofSnapshot, into: Carriers, value: unknown): void {
  // Replayed immutable branches recur across candidate roots. Cache their inventory,
  // never a root's union or a mutable caller-owned record.
  if (value && typeof value === 'object' && isImmutableData(value)) {
    const cache = geometry(snapshot).carriers;
    let found = cache.get(value);
    if (!found) {
      found = emptyCarriers();
      collectCarriers(snapshot, found, value);
      cache.set(value, found);
    }
    for (const line of found.lines) into.lines.add(line);
    for (const plane of found.planes) into.planes.add(plane);
    return;
  }
  collectCarriers(snapshot, into, value);
}
function collectCarriers(snapshot: ProofSnapshot, into: Carriers, value: unknown): void {
  if (typeof value === 'string') {
    if (Object.hasOwn(snapshot.planes, value)) {
      const g = geometry(snapshot);
      let id = g.planeIds.get(value);
      if (id === undefined) {
        const plane = resolvePlane(snapshot, value);
        if (!plane) return;
        id = planeIdentity(snapshot, plane);
        g.planeIds.set(value, id);
      }
      into.planes.add(id);
    }
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every((p) => typeof p === 'string' && Object.hasOwn(snapshot.points, p))) {
      const id = lineIdentity(snapshot, value as unknown as LineRef);
      if (id !== undefined) into.lines.add(id);
    } else for (const item of value) carriers(snapshot, into, item);
    return;
  }
  const record = value as Record<string, unknown>;
  for (const item of Object.values(record)) carriers(snapshot, into, item);
  // Polygon boundaries and actual perpendicular feet are visible semantic objects, not every point pair.
  const cycle = (record.cycle ?? record.triangle) as readonly string[] | undefined;
  if (cycle) for (let i = 0; i < cycle.length; i++) carriers(snapshot, into, [cycle[i], cycle[(i + 1) % cycle.length]]);
  if (typeof record.point === 'string' && typeof record.foot === 'string') carriers(snapshot, into, [record.point, record.foot]);
  if ((record.kind === 'division' || record.kind === 'midpoint') && typeof record.a === 'string' && typeof record.b === 'string')
    carriers(snapshot, into, [record.a, record.b]);
  if (record.kind === 'face-center' && record.definition === 'parallelogram-diagonals') {
    const refs = record.refs as readonly string[];
    carriers(snapshot, into, [
      [refs[0], refs[2]],
      [refs[1], refs[3]],
    ]);
  }
}
function emptyCarriers(): Carriers {
  return { lines: new Set(), planes: new Set() };
}

/** Shared ledger inventory; a declared plane contributes its plane, not its defining triangle. */
function givenCarriers(snapshot: ProofSnapshot, root: Claim | undefined): Carriers {
  const cache = geometry(snapshot);
  if (!cache.givenCarriers) {
    const base = emptyCarriers();
    for (const face of snapshot.figure ? figureFaces(snapshot.figure) : []) {
      carriers(snapshot, base, { cycle: face });
      const positions = face.slice(0, 3).map((id) => qualityPosition(snapshot, id));
      if (positions.every((p): p is V3 => p !== null)) {
        const plane = planeFromPoints(positions[0], positions[1], positions[2]);
        if (plane) base.planes.add(planeIdentity(snapshot, plane));
      }
    }
    for (const source of Object.values(snapshot.sources)) carriers(snapshot, base, source.claim);
    if (snapshot.section) carriers(snapshot, base, snapshot.section.plane);
    cache.givenCarriers = base;
  }
  const given = { lines: new Set(cache.givenCarriers.lines), planes: new Set(cache.givenCarriers.planes) };
  if (root) carriers(snapshot, given, root);
  return given;
}

/** Diagnostic only: callers must independently prove that this claim is a consumed proof obligation. */
export function additionalClaimDrawingLines(snapshot: ProofSnapshot, root: Claim, claim: Claim): number {
  snapshot = immutable(snapshot);
  const given = givenCarriers(snapshot, root),
    used = emptyCarriers();
  carriers(snapshot, used, claim);
  return [...used.lines].filter((id) => !given.lines.has(id)).length;
}

const projectionPointKey = (point: string, plane: string) => stableKey([point, plane]);

/** Retained incidences identify a perpendicular foot without borrowing a coordinate coincidence. */
function establishedProjectionPoints(proof: CheckedDAG): ReadonlySet<string> {
  const memberships = new Map<string, Set<string>>(),
    onLines = new Map<string, Set<string>>(),
    normals: Extract<Claim, { kind: 'line-perp-plane' }>[] = [],
    known = new Set<string>();
  const member = (point: string, plane: string) => {
    memberships.set(plane, (memberships.get(plane) ?? new Set()).add(point));
    known.add(projectionPointKey(point, plane));
  };
  const onLine = (point: string, line: LineRef) => {
    const key = stableKey(canonicalLine(line));
    onLines.set(key, (onLines.get(key) ?? new Set()).add(point));
  };
  for (const app of proof.applications)
    for (const claim of app.outputs) {
      if (claim.kind === 'in-plane') member(claim.point, claim.plane);
      if (claim.kind === 'on-line') onLine(claim.point, claim.line);
      if (claim.kind === 'division') onLine(claim.point, [claim.a, claim.b]);
      if (claim.kind === 'line-perp-plane') normals.push(claim);
      if (claim.kind === 'foot-plane') {
        member(claim.foot, claim.plane);
        known.add(projectionPointKey(claim.point, claim.plane));
      }
    }
  for (const normal of normals) {
    const points = new Set([...normal.line, ...(onLines.get(stableKey(canonicalLine(normal.line))) ?? [])]);
    if (![...points].some((point) => memberships.get(normal.plane)?.has(point))) continue;
    for (const point of points) known.add(projectionPointKey(point, normal.plane));
  }
  return known;
}

/** Call only after provenance, hypotheses and outputs have independently replayed. */
export function checkedProofQuality(snapshot: ProofSnapshot, proof: CheckedDAG, rules: RuleRegistry, auditArithmetic = true): ProofQuality {
  return observePhase('proof-quality', () => computeProofQuality(snapshot, proof, rules, auditArithmetic));
}
function computeProofQuality(snapshot: ProofSnapshot, proof: CheckedDAG, rules: RuleRegistry, auditArithmetic: boolean): ProofQuality {
  // Public replay also accepts content-checked plain snapshots; caches only retain owned immutable data.
  snapshot = immutable(snapshot);
  const specs = new Map(rules.map((rule) => [rule.id, rule]));
  const needed = new Map<string, Set<number>>();
  const consume = (ref: EvidenceRef) => {
    let slots = needed.get(ref.app);
    if (!slots) needed.set(ref.app, (slots = new Set()));
    slots.add(ref.output);
  };
  consume(proof.root);
  for (const app of proof.applications) for (const ref of app.premises) consume(ref);
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  const given = givenCarriers(snapshot, root),
    used = emptyCarriers();
  const inventory = geometry(snapshot);
  const givenQuantities = (inventory.givenQuantities ??= new Set(
    Object.values(snapshot.sources)
      .map(({ claim }) => quantity(snapshot, claim))
      .filter((key) => key !== undefined),
  ));
  const quantities = new Set<string>(),
    points = new Set<string>();
  const virtualPoints = new Map<string, V3>();
  const virtualProjections = new Set<string>();
  let theoremCost = 0;
  const internalWork = new Map<string, number>();

  for (const app of proof.applications) {
    const spec = specs.get(app.rule);
    if (!spec) throw Error('Missing rule for proof quality');
    // Introduction cost is charged from the unique mathematical points, outside theorem metadata.
    const consumed = [...(needed.get(app.id) ?? [])]
      .filter((index) => Number.isInteger(index) && index >= 0 && index < app.outputs.length)
      .sort((a, b) => a - b);
    const work = compoundWork(
      snapshot,
      app,
      consumed.map((index) => app.outputs[index]),
      (id) => qualityPosition(snapshot, id),
    );
    const primitives = work.techniques?.map((id) => specs.get(id));
    if (proof.context.curriculum && primitives?.some((rule) => !rule)) throw Error('Missing primitive curriculum metadata');
    theoremCost += primitives?.every((rule) => rule !== undefined)
      ? primitives.reduce((sum, rule) => sum + applicationCost(rule, { introduces: [] }, proof.context), 0)
      : applicationCost(spec, { introduces: [] }, proof.context);
    for (const angle of work.angles ?? []) {
      const key = angleQuantity(angle);
      if (!givenQuantities.has(key)) quantities.add(key);
    }
    for (const [a, b] of work.lengths) {
      const key = segmentQuantity(a, b);
      if (!givenQuantities.has(key)) quantities.add(key);
    }
    for (const { numerator, denominator } of work.ratios ?? []) {
      const key = ratioQuantity(numerator, denominator);
      if (!givenQuantities.has(key)) quantities.add(key);
    }
    for (const [a, b] of work.lines) if (!vIsZero(vSub(b, a))) used.lines.add(geometricLineIdentity(snapshot, a, b));
    for (const point of work.points) virtualPoints.set(stableKey(point), point);
    for (const projection of work.projectionPoints ?? []) virtualProjections.add(projectionPointKey(projection.point, projection.plane));
    internalWork.set(stableKey([app.rule, app.binding]), internalComputations(app));
    for (const point of app.introduces) {
      points.add(point);
      const definition = snapshot.points[point].definition;
      carriers(snapshot, used, definition);
      if (definition.kind === 'foot-line' || definition.kind === 'foot-plane') carriers(snapshot, used, [definition.point, point]);
      if (definition.kind === 'foot-plane') {
        const positions = definition.plane.map((id) => qualityPosition(snapshot, id));
        if (positions.every((p): p is V3 => p !== null)) {
          const plane = planeFromPoints(positions[0], positions[1], positions[2]);
          if (plane) used.planes.add(planeIdentity(snapshot, plane));
        }
      }
    }
    carriers(snapshot, used, app.binding);
    for (const output of consumed) {
      const claim = app.outputs[output];
      carriers(snapshot, used, claim);
      const key = quantity(snapshot, claim);
      if (
        spec.family !== 'definition' &&
        spec.family !== 'construction' &&
        !isScalarReading(app) &&
        !work.scalarReadings?.includes(output) &&
        key !== undefined &&
        !givenQuantities.has(key)
      ) {
        quantities.add(key);
      }
    }
  }
  const auxiliaryLines = [...used.lines].filter((id) => !given.lines.has(id)).length;
  const auxiliaryPlanes = [...used.planes].filter((id) => !given.planes.has(id)).length;
  const existingPositions = Object.entries(snapshot.points)
    .filter(([id, record]) => record.origin === 'given' || points.has(id))
    .map(([id]) => stableKey(qualityPosition(snapshot, id)!));
  const existing = new Set(existingPositions);
  const knownProjections = virtualProjections.size ? establishedProjectionPoints(proof) : new Set<string>();
  const auxiliaryPoints =
    points.size +
    [...virtualPoints.keys()].filter((key) => !existing.has(key)).length +
    [...virtualProjections].filter((key) => !knownProjections.has(key)).length;
  const internal = [...internalWork.values()].reduce((sum, count) => sum + count, 0);
  const computations = quantities.size + internal;
  const drawingComplexity = 2 * auxiliaryPoints + auxiliaryLines + auxiliaryPlanes;
  const arithmetic: ArithmeticWork = auditArithmetic
    ? arithmeticAudit(snapshot, proof)
    : {
        manifest: 'school-operation-dag-v1',
        operations: 0,
        fractions: 0,
        radicals: 0,
        work: 0,
        unknown: ['arithmetic-audit-deferred'],
      };
  return {
    theoremCost,
    arithmetic,
    computations,
    auxiliaryPoints,
    auxiliaryLines,
    auxiliaryPlanes,
    drawingComplexity,
    cost: theoremCost + computations + drawingComplexity,
  };
}

/** Diagnostic-only arithmetic is materialized when a checked root becomes a goal candidate. */
export function completeProofArithmetic<T extends CheckedDAG & { readonly quality?: ProofQuality }>(snapshot: ProofSnapshot, proof: T): T {
  if (!proof.quality?.arithmetic.unknown.includes('arithmetic-audit-deferred')) return proof;
  return immutable({ ...proof, quality: { ...proof.quality, arithmetic: arithmeticAudit(snapshot, proof) } });
}
function arithmeticAudit(snapshot: ProofSnapshot, proof: CheckedDAG): ArithmeticWork {
  try {
    return observePhase('arithmetic-audit', () => checkedArithmeticWork(snapshot, proof.applications, proof.root));
  } catch (error) {
    // Optional arithmetic coverage never invalidates independently replayed mathematics.
    // The diagnostic records unknown; production selection always uses the common base objective.
    return {
      manifest: 'school-operation-dag-v1',
      operations: 0,
      fractions: 0,
      radicals: 0,
      work: 0,
      unknown: ['arithmetic-audit-failed'],
      failure: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Canonical ordered rooted DAG: opaque provenance IDs locate nodes but never enter its ordering. */
export function proofSemanticSignature(proof: Pick<CheckedDAG, 'applications' | 'root'>): string {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const order: string[] = [proof.root.app],
    indices = new Map([[proof.root.app, 0]]);
  const nodes: unknown[] = [];
  // Ordered premise slots make a root-first numbering canonical. Repeated references
  // retain one index, preserving sharing without recursively unfolding a shared DAG.
  for (let at = 0; at < order.length; at++) {
    const app = archive.get(order[at]);
    if (!app) throw Error('Semantic signature dependency is outside its checked proof');
    const premises = app.premises.map((premise) => {
      let index = indices.get(premise.app);
      if (index === undefined) {
        index = order.length;
        indices.set(premise.app, index);
        order.push(premise.app);
      }
      return [index, premise.output, premise.fact];
    });
    nodes.push([app.rule, app.revision, app.binding, app.outputs.map(factKey), app.introduces, premises]);
  }
  return stableKey([proof.root.output, proof.root.fact, nodes]);
}
