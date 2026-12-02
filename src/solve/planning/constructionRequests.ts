/** Goal-owned geometric requests enumerate definitions; original rules still introduce and prove every object. */
import { auxiliaryDefinitionMatches, auxiliaryId, canonicalLine, freezeSnapshot, stableKey } from '../claim/identity';
import { mathematicalPlane } from '../claim/sourceLifecycle';
import { freezeConstructorCatalogue } from '../claim/constructorCatalogue';
import { planeAnchors, planeTriple } from '../claim/planes';
import { holds, resolvePoint } from '../claim/truth';
import type { LineRef, Placement, PlaneRecord, PointDefinition, PointRecord, ProofSnapshot, Triple } from '../claim/types';
import { definitionPlanes, generatedDefinitionEligible, sameDefinition } from '../definitions/declarations';

export interface ConstructionContext {
  readonly points: Readonly<Record<string, PointRecord>>;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly goalCorners?: readonly Placement[];
}

export type ConstructionRequest =
  | ({ readonly kind: 'definition-context' } & ConstructionContext)
  | { readonly kind: 'plane'; readonly triple: Triple }
  | { readonly kind: 'authored-point'; readonly point: string }
  | {
      readonly kind: 'definition';
      readonly definition: PointDefinition;
      readonly preferredName?: string;
      /** The point is one the structural index already places in the figure; see the midpoint request. */
      readonly structural?: true;
      /** A candidate proposed for any frame of the goal: it opens a branch of its own even when a parent is an auxiliary. */
      readonly independent?: true;
      /** The point continues the branch that asked for it and waits for no other; see the midpoint request. */
      readonly continuation?: true;
    }
  | { readonly kind: 'foot-line'; readonly point: string; readonly line: LineRef; readonly preferredName?: string }
  | {
      readonly kind: 'midpoint';
      readonly a: string;
      readonly b: string;
      readonly preferredName?: string;
      /** The midpoint continues a branch already in flight, so it does not wait for that branch to end. */
      readonly continuation?: true;
      /** The exact positions of the figure justify this midpoint (it is the foot of an isosceles apex), so it waits for no other branch. */
      readonly structural?: true;
    }
  | {
      readonly kind: 'plane-projection';
      readonly point: string;
      readonly plane: string;
      readonly carriers?: readonly LineRef[];
      readonly preferredName?: string;
    };
interface ConstructionCandidate {
  readonly point: string;
  readonly definition: PointDefinition;
  readonly preferredName: string;
}

/**
 * The exact model rejects a construction whose defining preconditions are undefined or degenerate there, such as a
 * foot onto a line through the point itself or a definition that does not resolve. This only withholds a proposal
 * (soundness as in modelScreen.ts); the introduction rule still proves every object that is proposed.
 */
function degenerateInModel(snapshot: ProofSnapshot, proposed: { point: string; definition: PointDefinition; preferredName: string }) {
  if (snapshot.points[proposed.point]) return false;
  const { definition } = proposed;
  if (definition.kind === 'foot-line' && holds(snapshot, { kind: 'on-line', point: definition.point, line: definition.line })) return true;
  const { id: _id, ...data } = snapshot;
  const probe = freezeSnapshot({
    ...data,
    points: { ...snapshot.points, [proposed.point]: { origin: 'auxiliary', definition, preferredName: proposed.preferredName } },
  });
  return !resolvePoint(probe, proposed.point);
}

/** Candidate screening supplies neither a premise nor an existence witness; callers retain their work-stop diagnostic. */
export function* constructionCandidates(
  snapshot: ProofSnapshot,
  request: ConstructionRequest,
  work: { spend(): boolean; pruned?(): void } = { spend: () => true },
): Iterable<ConstructionCandidate> {
  if (request.kind === 'authored-point' || request.kind === 'plane' || request.kind === 'definition-context') return;
  const candidate = (definition: PointDefinition, preferredName: string): ConstructionCandidate | null => {
    const point = auxiliaryId(definition);
    let existing: string | undefined;
    for (const [id, record] of Object.entries(snapshot.points)) {
      if (!work.spend()) return null;
      try {
        if (sameDefinition(record.definition, definition)) {
          existing = id;
          break;
        }
      } catch {
        continue;
      }
    }
    return { point: existing ?? point, definition, preferredName: request.preferredName ?? preferredName };
  };
  if (request.kind === 'definition') {
    if (!work.spend()) return;
    const d = request.definition;
    if (!generatedDefinitionEligible(d)) return;
    const definition = d.kind === 'foot-line' ? { ...d, line: canonicalLine(d.line) } : d;
    const proposed = candidate(definition, d.kind === 'foot-line' || d.kind === 'foot-plane' ? 'H' : 'M');
    if (proposed && degenerateInModel(snapshot, proposed)) work.pruned?.();
    else if (proposed) yield proposed;
    return;
  }
  if (request.kind === 'midpoint') {
    if (!work.spend()) return;
    const [a, b] = canonicalLine([request.a, request.b]);
    if (a !== b && resolvePoint(snapshot, a) && resolvePoint(snapshot, b)) {
      const proposed = candidate({ kind: 'midpoint', a, b }, 'M');
      if (proposed) yield proposed;
    }
    return;
  }
  if (request.kind === 'foot-line') {
    if (!work.spend()) return;
    const proposed = candidate({ kind: 'foot-line', point: request.point, line: canonicalLine(request.line) }, 'H');
    if (proposed && degenerateInModel(snapshot, proposed)) work.pruned?.();
    else if (proposed) yield proposed;
    return;
  }
  const anchors = planeAnchors(snapshot, request.plane);
  const carriers = request.carriers ?? anchors.flatMap((a, at) => anchors.slice(at + 1).map((b): LineRef => [a, b]));
  const seen = new Set<string>();
  let onCarrier = false;
  for (const original of carriers) {
    if (!work.spend()) return;
    const line = canonicalLine(original),
      key = stableKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!line.every((point) => holds(snapshot, { kind: 'in-plane', point, plane: request.plane }))) continue;
    const proposed = candidate({ kind: 'foot-line', point: request.point, line }, 'H');
    if (!proposed) return;
    const { id: _id, ...data } = snapshot;
    const probe = freezeSnapshot({
      ...data,
      points: {
        ...snapshot.points,
        [proposed.point]: snapshot.points[proposed.point] ?? {
          origin: 'auxiliary',
          definition: proposed.definition,
          preferredName: proposed.preferredName,
        },
      },
    });
    if (
      resolvePoint(probe, proposed.point) &&
      holds(probe, { kind: 'in-plane', point: proposed.point, plane: request.plane }) &&
      holds(probe, { kind: 'line-perp-plane', line: canonicalLine([request.point, proposed.point]), plane: request.plane })
    ) {
      onCarrier = true;
      yield proposed;
    }
  }
  // A perpendicular to a plane exists even when its foot lies on none of the named carrier lines.
  // Its original construction rule supplies the incidence and normal; the model only places the candidate.
  const triple = planeTriple(snapshot, request.plane);
  if (
    !onCarrier &&
    request.carriers === undefined &&
    triple &&
    !holds(snapshot, { kind: 'in-plane', point: request.point, plane: request.plane })
  ) {
    if (!work.spend()) return;
    const proposed = candidate({ kind: 'foot-plane', point: request.point, plane: triple }, 'H');
    if (proposed && !degenerateInModel(snapshot, proposed)) yield proposed;
  }
}

/** Admit a new immutable point domain without changing authenticated source records or construction ownership. */
export function admitConstructionWorld(
  source: ProofSnapshot,
  definitions: Readonly<Record<string, PointRecord>>,
  limits: { readonly auxiliaries: number; readonly depth: number; readonly enumeration: number },
) {
  const points = { ...source.points };
  for (const [point, record] of Object.entries(definitions)) {
    const existing = points[point];
    if (existing) {
      if (
        existing.origin !== record.origin ||
        (stableKey(existing.definition) !== stableKey(record.definition) &&
          !auxiliaryDefinitionMatches(point, existing.definition, record.definition))
      )
        return { ok: false as const, reason: 'source-mismatch' as const, examined: 0 };
    } else {
      if (record.origin !== 'auxiliary') return { ok: false as const, reason: 'unsupported-definition' as const, examined: 0 };
      points[point] = record;
    }
  }
  const auxiliaries = Object.fromEntries(Object.entries(points).filter(([, record]) => record.origin === 'auxiliary'));
  const given = { ...source, points: Object.fromEntries(Object.entries(source.points).filter(([, record]) => record.origin === 'given')) };
  const catalogue = freezeConstructorCatalogue(given, auxiliaries, source.section?.goalCorners ?? [], limits);
  if (!catalogue.ok) return catalogue;
  const { id: _id, ...data } = source;
  const planes = { ...source.planes };
  for (const record of Object.values(points)) {
    for (const [id, plane] of Object.entries(definitionPlanes(record.definition))) {
      if (planes[id] && stableKey(mathematicalPlane(planes[id])) !== stableKey(mathematicalPlane(plane)))
        return { ok: false as const, reason: 'source-mismatch' as const, examined: catalogue.examined };
      planes[id] ??= plane;
    }
  }
  const snapshot = freezeSnapshot({ ...data, points, planes, constructors: catalogue.catalogue });
  for (const point of Object.keys(auxiliaries))
    if (!resolvePoint(snapshot, point))
      return { ok: false as const, reason: 'unresolved-definition' as const, examined: catalogue.examined };
  return { ok: true as const, snapshot, examined: catalogue.examined, depth: catalogue.depth };
}

/** Build an entire proposed definition/plane/corner union privately; the owning source authority validates it before adoption. */
export function admitConstructionContext(
  source: ProofSnapshot,
  context: ConstructionContext,
  limits: { readonly auxiliaries: number; readonly depth: number; readonly enumeration: number },
) {
  const planes = { ...source.planes };
  for (const [id, plane] of Object.entries(context.planes)) {
    if (planes[id] && stableKey(mathematicalPlane(planes[id])) !== stableKey(mathematicalPlane(plane)))
      return { ok: false as const, reason: 'source-mismatch' as const, examined: 0 };
    planes[id] ??= plane;
  }
  if (context.goalCorners?.length && !source.section) return { ok: false as const, reason: 'source-mismatch' as const, examined: 0 };
  const placements = new Map((source.section?.goalCorners ?? []).map((placement) => [placement.point, placement]));
  const edges = new Map(
    (source.section?.goalCorners ?? []).map((placement) => [stableKey(canonicalLine(placement.edge)), placement.point]),
  );
  for (const placement of context.goalCorners ?? []) {
    const edge = canonicalLine(placement.edge),
      key = stableKey(edge),
      existing = placements.get(placement.point);
    if ((existing && stableKey(canonicalLine(existing.edge)) !== key) || (edges.has(key) && edges.get(key) !== placement.point))
      return { ok: false as const, reason: 'source-mismatch' as const, examined: 0 };
    placements.set(placement.point, { ...placement, edge });
    edges.set(key, placement.point);
  }
  const { id: _id, ...data } = source;
  const staged = freezeSnapshot({
    ...data,
    planes,
    ...(source.section ? { section: { ...source.section, goalCorners: [...placements.values()] } } : {}),
  });
  return admitConstructionWorld(staged, context.points, limits);
}
