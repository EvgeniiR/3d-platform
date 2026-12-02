import { validRuleRevision } from '../claim/ruleRevision';
import { definitionExistence } from './definitionExistence';
import { incrementalPerpendicular } from './perpendicularInverse';
import { drainInspectionCursor, INSPECTED, inspectionCursor, type InspectionSequence } from '../claim/inspectionCursor';
import type { BackwardObligation, BackwardView } from '../claim/types';
import { planeAnchors, planeDependencies } from '../claim/planes';
import { compare, factKey, stableKey } from '../claim/identity';
import { definitionWitnessMatches, definitionWitnesses } from '../definitions/declarations';
import { factShape } from '../claim/factShape';
import { holds, resolvePoint, resolvePlane } from '../claim/truth';
import type {
  BoundRuleView,
  Carrier,
  Claim,
  ClaimPattern,
  FactEntry,
  LineRef,
  ProofSnapshot,
  RuleBinding,
  RuleId,
  RuleResult,
  RuleSpec,
  RuleView,
  RuleFamily,
  Chapter,
  ProposalWorkPhase,
  TheoremDeclaration,
  ObjectDependencies,
} from '../claim/types';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../../math/vec3';
import { RAD_ONE, radEq, radIsZero, radSign } from '../../math/rad';

type Binding<K extends RuleId> = Extract<RuleBinding, { kind: K }>;
export const line = (a: string, b: string): LineRef => (a < b ? [a, b] : [b, a]);
export const sameLine = (a: LineRef, b: LineRef): boolean => a[0] !== a[1] && line(...a).join('\0') === line(...b).join('\0');
const sameClaim = (a: Claim, b: Claim): boolean => factKey(a) === factKey(b);
/** Whether a claim is among the facts; the key of the asked claim is computed once, not once per fact. */
const hasClaim = (facts: readonly Claim[], claim: Claim): boolean => {
  const key = factKey(claim);
  return facts.some((fact) => factKey(fact) === key);
};
export const findClaim = <K extends Claim['kind']>(
  facts: readonly Claim[],
  kind: K,
  predicate: (claim: Extract<Claim, { kind: K }>) => boolean,
): Extract<Claim, { kind: K }> | undefined =>
  facts.find((claim): claim is Extract<Claim, { kind: K }> => claim.kind === kind && predicate(claim as Extract<Claim, { kind: K }>));

const claimLists = new WeakMap<readonly FactEntry[], readonly Claim[]>();
/** The claims of an immutable fact slice, listed once per slice; a mutable list is read afresh. */
function claimsOf(entries: readonly FactEntry[]): readonly Claim[] {
  if (!Object.isFrozen(entries)) return entries.map((entry) => entry.claim);
  let claims = claimLists.get(entries);
  if (!claims) claimLists.set(entries, (claims = entries.map((entry) => entry.claim)));
  return claims;
}

/** Paid shape lookup; hand-built or independently filtered slices retain a complete scan fallback. */
export function* matchingShape<K extends Claim['kind']>(
  view: RuleView,
  pattern: Extract<ClaimPattern, { kind: K }>,
  predicate?: (claim: Extract<Claim, { kind: K }>) => boolean,
): Iterable<Extract<Claim, { kind: K }>> {
  if (!view.spend()) return;
  const shape = factShape(pattern);
  const entries = view.byShape ? (view.byShape.get(shape) ?? []) : view.facts;
  for (const entry of entries) {
    if (!view.spend()) return;
    if (!view.byShape && factShape(entry.claim) !== shape) continue;
    const claim = entry.claim as Extract<Claim, { kind: K }>;
    if (!predicate || predicate(claim)) yield claim;
  }
}

/** Exact realization rejects malformed carriers; it supplies no theorem hypothesis. */
export const position = resolvePoint;
export function direction(snapshot: ProofSnapshot, carrier: LineRef): V3 | null {
  const a = position(snapshot, carrier[0]),
    b = position(snapshot, carrier[1]);
  return a && b && !vEq(a, b) ? vSub(b, a) : null;
}
/** Whether two points off the edge lie in one half-plane of it: in one plane through the edge, on the same side of its line. */
export function sameHalfPlane(snapshot: ProofSnapshot, edge: LineRef, first: string, second: string): boolean {
  const axis = direction(snapshot, edge),
    origin = position(snapshot, edge[0]),
    p = position(snapshot, first),
    q = position(snapshot, second);
  if (!axis || !origin || !p || !q) return false;
  const [a, b] = [vCross(axis, vSub(p, origin)), vCross(axis, vSub(q, origin))];
  return !vIsZero(a) && !vIsZero(b) && vIsZero(vCross(a, b)) && radSign(vDot(a, b)) > 0;
}

export const planeNormal = (snapshot: ProofSnapshot, plane: string): V3 | null => resolvePlane(snapshot, plane)?.normal ?? null;
function carrierValid(snapshot: ProofSnapshot, carrier: Carrier): boolean {
  return carrier.kind === 'line' ? direction(snapshot, carrier.line) !== null : planeNormal(snapshot, carrier.plane) !== null;
}
function membership(point: string, carrier: Carrier): Claim {
  return carrier.kind === 'line' ? { kind: 'on-line', point, line: carrier.line } : { kind: 'in-plane', point, plane: carrier.plane };
}
export const orthogonal = (first: LineRef, second: LineRef): Claim => ({ kind: 'orthogonal-directions', first, second });

// Explicitly audited discovery schemas: intersection/foot definitions remain checked,
// line containment requires both memberships, and Thales/Pythagoras retain their typed
// nondegeneracy, ratio and metric premises. Discovery order is not theorem evidence.
// Other schemas may have proposer-only exclusions (e.g. seeded incidence suppression).
const AUDITED_RULE_IDS: ReadonlySet<RuleId> = new Set([
  'construction.line-intersection',
  'construction.parallel-intersection',
  'construction.foot-line',
  'incidence.line-in-plane',
  'incidence.normal-projection',
  'section.thales',
  'section.thales-converse',
  'section.thales-nonparallel',
  'section.native-face',
  'metric.pythagoras',
  'position.concurrent',
]);

/** One schema serves proposal lookup and independent replay; no hypothesis comes from coordinates. */
export function makeRule<K extends RuleId>(definition: {
  id: K;
  revision?: number;
  cost: number;
  family: RuleFamily;
  chapter: Chapter;
  print?: 'inline' | 'step';
  backward?: RuleSpec['backward'];
  backwardKinds?: RuleSpec['backwardKinds'];
  theorem?: Omit<TheoremDeclaration, 'outputs' | 'dependencies'> & {
    outputs?(binding: Binding<K>): readonly ClaimPattern[] | undefined;
    dependencies?(binding: Binding<K>): ObjectDependencies | undefined;
  };
  bindings(view: RuleView): Iterable<Binding<K>>;
  /** Opt-in requires complete domain guards and preservation of every old valid declared list. */
  bound?: {
    domain(view: BoundRuleView, binding: Binding<K>): boolean;
    select(view: BoundRuleView, binding: Binding<K>): Iterable<readonly Claim[]>;
  };
  hypotheses(snapshot: ProofSnapshot, binding: Binding<K>, facts: readonly Claim[]): readonly Claim[] | null;
  /** Audited discovery-only selector; independent replay always uses hypotheses above. */
  discoveryHypotheses?(view: RuleView, binding: Binding<K>): readonly Claim[] | null;
  conclude(snapshot: ProofSnapshot, binding: Binding<K>, premises: readonly Claim[]): RuleResult | null;
}): RuleSpec {
  const revision = definition.revision ?? 1;
  if (!validRuleRevision(revision)) throw Error('Invalid original rule revision');
  return {
    id: definition.id,
    theorem: definition.theorem && {
      ...definition.theorem,
      outputs:
        definition.theorem.outputs &&
        ((binding) => (binding.kind === definition.id ? definition.theorem!.outputs!(binding as Binding<K>) : undefined)),
      dependencies:
        definition.theorem.dependencies &&
        ((binding) => (binding.kind === definition.id ? definition.theorem!.dependencies!(binding as Binding<K>) : undefined)),
    },
    backward: definition.backward,
    backwardKinds: definition.backwardKinds,
    boundDiscovery: definition.bound && {
      version: 1,
      *propose(view, binding) {
        const contract = definition.bound!;
        let interrupted = false,
          phase: ProposalWorkPhase = 'selection';
        const spend = (requested = phase): boolean => {
          if (interrupted) return false;
          const ok = view.spend(requested);
          if (!ok) interrupted = true;
          return ok;
        };
        if (!spend('domain') || binding.kind !== definition.id) return;
        // Hand-built views have no shared lookup: build and pay for it here.
        const keyed: ReadonlyMap<string, FactEntry> | undefined =
          view.byKey ??
          ((): Map<string, FactEntry> | undefined => {
            const built = new Map<string, FactEntry>();
            for (const entry of view.facts) {
              if (!spend() || entry.key !== factKey(entry.claim)) return undefined;
              built.set(entry.key, entry);
            }
            return built;
          })();
        if (!keyed) return;
        const actual: BoundRuleView = {
          ...view,
          byKey: keyed,
          spend,
          lookup(claim) {
            return spend() ? keyed.get(factKey(claim))?.claim : undefined;
          },
          matchingShape(pattern, predicate) {
            return matchingShape(actual, pattern, predicate);
          },
          *matching<K extends Claim['kind']>(kind: K, predicate?: (claim: Extract<Claim, { kind: K }>) => boolean) {
            // A search-local kind index lets the scan pay only for the facts of the requested kind.
            for (const entry of view.byKind ? (view.byKind.get(kind) ?? []) : keyed.values()) {
              if (!spend()) return;
              const actual = entry.claim;
              if (actual.kind !== kind) continue;
              const claim = actual as Extract<Claim, { kind: K }>;
              if (!predicate || predicate(claim)) {
                if (interrupted) return;
                yield claim;
              }
            }
          },
          find(kind, predicate) {
            for (const claim of actual.matching(kind, predicate)) return claim;
            return undefined;
          },
        };
        phase = 'domain';
        if (!contract.domain(actual, binding as Binding<K>) || interrupted) return;
        phase = 'selector';
        if (!spend()) return;
        for (const selected of contract.select(actual, binding as Binding<K>)) {
          if (!spend()) return;
          const premises: string[] = [];
          for (const claim of selected) {
            if (!spend()) return;
            const key = factKey(claim);
            if (!keyed.has(key)) break;
            premises.push(key);
          }
          if (premises.length !== selected.length) continue;
          if (!spend()) return;
          yield { binding, premises };
        }
      },
    },
    revision,
    cost: definition.cost,
    family: definition.family,
    chapter: definition.chapter,
    print: definition.print ?? 'inline',
    *propose(view) {
      if (AUDITED_RULE_IDS.has(definition.id) && view.requestedBindings !== undefined) {
        if (!view.requestedBindings.length) return;
        // A search-local key index is reused; only a hand-built view pays to rebuild it fact by fact.
        let keys: ReadonlyMap<string, FactEntry> | ReadonlySet<string>;
        if (view.byKey) keys = view.byKey;
        else {
          const built = new Set<string>();
          for (const entry of view.facts) {
            if (!view.spend()) return;
            built.add(entry.key);
          }
          keys = built;
        }
        const facts = claimsOf(view.facts);
        const seen = new Set<string>();
        for (const requested of view.requestedBindings) {
          if (!view.spend()) return;
          if (requested.kind !== definition.id) continue;
          if (!view.spend()) return;
          const key = stableKey(requested);
          if (seen.has(key)) continue;
          seen.add(key);
          if (!view.spend()) return;
          const hypotheses = definition.hypotheses(view.snapshot, requested as Binding<K>, facts);
          if (!hypotheses) continue;
          const premises: string[] = [];
          for (const claim of hypotheses) {
            if (!view.spend()) return;
            const key = factKey(claim);
            if (!keys.has(key)) break;
            premises.push(key);
          }
          if (premises.length !== hypotheses.length) continue;
          if (!view.spend()) return;
          yield { binding: requested, premises };
        }
        return;
      }
      let interrupted = false;
      const actual: RuleView = definition.discoveryHypotheses
        ? {
            ...view,
            spend(phase) {
              if (interrupted) return false;
              const accepted = view.spend(phase);
              if (!accepted) interrupted = true;
              return accepted;
            },
          }
        : view;
      const facts = definition.discoveryHypotheses ? [] : claimsOf(actual.facts);
      let keys: ReadonlyMap<string, FactEntry> | ReadonlySet<string>;
      if (actual.byKey) keys = actual.byKey;
      else {
        const built = new Set<string>();
        for (const entry of actual.facts) {
          if (definition.discoveryHypotheses && !actual.spend('index')) return;
          built.add(entry.key);
        }
        keys = built;
      }
      const changed = actual.changedFacts && new Set(actual.changedFacts.map((entry) => entry.key));
      for (const binding of definition.bindings(actual)) {
        if (definition.discoveryHypotheses && !actual.spend()) return;
        const hypotheses = definition.discoveryHypotheses
          ? definition.discoveryHypotheses(actual, binding)
          : definition.hypotheses(actual.snapshot, binding, facts);
        // A binding that no new fact can change was examined by an earlier run, so only its enumeration is skipped, not charged.
        const examined = !hypotheses || !changed || !hypotheses.length || hypotheses.some((claim) => changed.has(factKey(claim)));
        if (!definition.discoveryHypotheses && examined && !actual.spend()) return;
        if (interrupted) return;
        if (!hypotheses || !examined) continue;
        const premises: string[] = [];
        for (const claim of hypotheses) {
          if (definition.discoveryHypotheses && !actual.spend()) return;
          const key = factKey(claim);
          if (!keys.has(key)) break;
          premises.push(key);
        }
        if (premises.length === hypotheses.length) yield { binding, premises };
      }
    },
    check(snapshot, binding, premises) {
      if (binding.kind !== definition.id) return null;
      const typed = binding as Binding<K>;
      const hypotheses = definition.hypotheses(snapshot, typed, premises);
      if (
        premises.some((claim) => !holds(snapshot, claim)) ||
        !hypotheses ||
        hypotheses.length !== premises.length ||
        !hypotheses.every((claim, index) => sameClaim(claim, premises[index]))
      )
        return null;
      const checked = definition.conclude(snapshot, typed, premises);
      return checked && checked.outputs.every((claim) => holds(snapshot, claim)) ? checked : null;
    },
  };
}
export const result = (...outputs: Claim[]): RuleResult => ({ outputs, introduces: [] });

/** Auxiliary existence uses the common declared witness alternatives, independently checked by their producers. */
export function existence(snapshot: ProofSnapshot, points: readonly string[], facts: readonly Claim[]): Claim[] | null {
  const evidence: Claim[] = [];
  for (const point of new Set(points)) {
    const record = snapshot.points[point];
    if (!record) return null;
    if (record.origin === 'given') continue;
    const claim = facts.find((claim) => definitionWitnessMatches(snapshot, point, claim));
    if (!claim) return null;
    evidence.push(claim);
  }
  return evidence;
}

/** Resolve a fixed ordered premise list from paid, actual local evidence. */
export function boundPremises(view: BoundRuleView, claims: readonly Claim[]): readonly Claim[] | null {
  const result: Claim[] = [];
  for (const claim of claims) {
    const actual = view.lookup(claim);
    if (!actual) return null;
    result.push(actual);
  }
  return result;
}

/** Paid existence witnesses, preserving point order and every supported alternative. */
export function* boundExistence(view: BoundRuleView, points: readonly string[]): Iterable<readonly Claim[]> {
  const seen = new Set<string>(),
    choices: Claim[][] = [];
  for (const point of points) {
    if (!view.spend()) return;
    if (seen.has(point)) continue;
    seen.add(point);
    const record = view.snapshot.points[point];
    if (!record) return;
    if (record.origin === 'given') continue;
    const kinds = new Set(definitionWitnesses(point, record.definition).map((claim) => claim.kind));
    const found: Claim[] = [];
    for (const kind of kinds)
      for (const claim of view.matching(kind, (claim) => definitionWitnessMatches(view.snapshot, point, claim))) found.push(claim);
    if (!found.length) return;
    choices.push(found);
  }
  function* product(i: number, selected: readonly Claim[]): Iterable<readonly Claim[]> {
    if (i === choices.length) {
      yield selected;
      return;
    }
    for (const claim of choices[i]) {
      if (!view.spend()) return;
      yield* product(i + 1, [...selected, claim]);
    }
  }
  yield* product(0, []);
}

/** Strategy definitions and typed facts request carriers; do not enumerate arbitrary point tuples. */
/** Definition-only roles are immutable for this exact authenticated snapshot object. */
const incidenceDomains = new WeakMap<
  ProofSnapshot,
  {
    readonly lines: readonly LineRef[];
    readonly planes: readonly Extract<RuleBinding, { kind: 'incidence.definition' }>[];
  }
>();
function incidenceDomain(snapshot: ProofSnapshot) {
  const known = incidenceDomains.get(snapshot);
  if (known) return known;
  const lines: LineRef[] = [];
  for (const [point, record] of Object.entries(snapshot.points).sort(([a], [b]) => compare(a, b))) {
    const d = record.definition;
    if (d.kind === 'midpoint' || d.kind === 'division') lines.push(line(d.a, d.b));
    if (d.kind === 'foot-line') lines.push(d.line, line(d.point, d.line[0]), line(d.point, d.line[1]), line(d.point, point));
    if (d.kind === 'translation') lines.push(line(d.origin, point), line(d.from, d.to), line(d.to, point), line(d.from, d.origin));
  }
  const seeded = new Set(Object.values(snapshot.sources).map((source) => factKey(source.claim)));
  const planes: Extract<RuleBinding, { kind: 'incidence.definition' }>[] = [];
  for (const [plane] of Object.entries(snapshot.planes).sort(([a], [b]) => compare(a, b)))
    for (const point of planeAnchors(snapshot, plane))
      if (!seeded.has(factKey({ kind: 'in-plane', point, plane })))
        planes.push({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } });
  const made = { lines, planes };
  incidenceDomains.set(snapshot, made);
  return made;
}
function requestedLines(view: RuleView): readonly LineRef[] {
  const lines: LineRef[] = [];
  for (const carrier of view.requestedLines ?? []) {
    if (!view.spend()) return [];
    if (carrier.length === 2 && carrier[0] !== carrier[1] && carrier.every((point) => typeof point === 'string'))
      lines.push(line(...carrier));
  }
  lines.push(...incidenceDomain(view.snapshot).lines);
  for (const { claim } of view.facts) {
    if ('line' in claim) lines.push(claim.line);
    if (claim.kind === 'orthogonal-directions') lines.push(claim.first, claim.second);
    if (claim.kind === 'length-sq') lines.push(claim.segment);
  }
  return [...new Map(lines.map((value) => [JSON.stringify(line(...value)), line(...value)])).values()].sort((a, b) =>
    compare(JSON.stringify(a), JSON.stringify(b)),
  );
}

export const incidenceDefinition = makeRule({
  id: 'incidence.definition',
  theorem: {
    backwardEarly: true,
    *inverse(view) {
      const goal = view.goal;
      if (goal.kind !== 'on-line' && goal.kind !== 'in-plane') return;
      const snapshot = view.snapshot();
      const carrier: Carrier = goal.kind === 'on-line' ? { kind: 'line', line: goal.line } : { kind: 'plane', plane: goal.plane };
      const defining = carrier.kind === 'line' ? carrier.line : planeAnchors(snapshot, carrier.plane);
      if (!defining.includes(goal.point) || !carrierValid(snapshot, carrier)) return;
      if (view.definitionDemandReady && !view.definitionDemandReady()) return;
      const points = carrier.kind === 'line' ? carrier.line : planeDependencies(snapshot, carrier.plane);
      let observed = 0,
        charged = 0;
      const requests = definitionExistence(snapshot, points, () => {
        observed++;
        return true;
      });
      for (const premises of requests) {
        // The shared declaration iterator stays suspended at this exact witness tuple during a work pause.
        while (charged < observed) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          charged++;
        }
        yield {
          kind: 'row',
          obligation: { binding: { kind: 'incidence.definition', point: goal.point, carrier }, premises, conditions: [] },
        };
      }
      while (charged < observed) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        charged++;
      }
    },
    forwardFacts: true,
    outputKinds: ['in-plane', 'on-line'],
    reads: [
      'on-line',
      'line-in-plane',
      'line-perp-plane',
      'orthogonal-directions',
      'length-sq',
      'foot-line',
      'direction-in-plane',
      'division',
      'foot-plane',
      'equal-directed-segments',
      'in-plane',
      'triangle-centroid',
      'parallelogram-centre',
    ],
    outputs: (binding) => {
      return [
        binding.carrier.kind === 'line'
          ? { kind: 'on-line', point: binding.point, line: binding.carrier.line }
          : { kind: 'in-plane', point: binding.point, plane: binding.carrier.plane },
      ];
    },
    dependencies: (binding) => ({
      points: [binding.point, ...(binding.carrier.kind === 'line' ? binding.carrier.line : [])],
      planes: [...(binding.carrier.kind === 'plane' ? [binding.carrier.plane] : [])],
    }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bound: {
    domain(view, binding) {
      const carrier = binding.carrier;
      if (!carrierValid(view.snapshot, carrier)) return false;
      if (carrier.kind === 'line') return carrier.line.includes(binding.point);
      let defining = false;
      for (const point of planeAnchors(view.snapshot, carrier.plane)) {
        if (!view.spend()) return false;
        if (point === binding.point) defining = true;
      }
      if (!defining) return false;
      const target = factKey(membership(binding.point, carrier));
      for (const source of Object.values(view.snapshot.sources)) {
        if (!view.spend()) return false;
        if (factKey(source.claim) === target) return false;
      }
      return true;
    },
    *select(view, binding) {
      yield* boundExistence(
        view,
        binding.carrier.kind === 'line' ? binding.carrier.line : planeDependencies(view.snapshot, binding.carrier.plane),
      );
    },
  },
  *bindings(view) {
    const changed = view.changedFacts?.map((entry) => entry.claim);
    const witnessChanged = (points: readonly string[]) =>
      changed === undefined ||
      points.some(
        (point) =>
          view.snapshot.points[point]?.origin === 'auxiliary' &&
          changed.some((claim) => definitionWitnessMatches(view.snapshot, point, claim)),
      );
    for (const binding of incidenceDomain(view.snapshot).planes) {
      if (binding.carrier.kind !== 'plane') continue;
      if (witnessChanged(planeDependencies(view.snapshot, binding.carrier.plane))) yield binding;
    }
    const newLines =
      changed === undefined
        ? null
        : new Set(
            requestedLines({ ...view, facts: view.changedFacts!, requestedLines: view.requestedLines })
              .filter((carrier) => !incidenceDomain(view.snapshot).lines.some((old) => sameLine(old, carrier)))
              .map((carrier) => stableKey(carrier)),
          );
    for (const carrier of requestedLines(view)) {
      if (
        changed !== undefined &&
        !newLines!.has(stableKey(carrier)) &&
        !witnessChanged(carrier) &&
        !(view.requestedLines ?? []).some((requested) => sameLine(requested, carrier))
      )
        continue;
      for (const point of carrier) yield { kind: 'incidence.definition', point, carrier: { kind: 'line', line: carrier } };
    }
  },
  hypotheses: (snapshot, binding, facts) =>
    existence(snapshot, binding.carrier.kind === 'line' ? binding.carrier.line : planeDependencies(snapshot, binding.carrier.plane), facts),
  conclude(snapshot, binding) {
    const { point, carrier } = binding;
    const defining = carrier.kind === 'line' ? carrier.line : planeAnchors(snapshot, carrier.plane);
    return defining?.includes(point) && carrierValid(snapshot, carrier) ? result(membership(point, carrier)) : null;
  },
});
export const incidenceAffine = makeRule({
  id: 'incidence.affine',
  theorem: {
    forwardFacts: true,
    outputKinds: ['in-plane', 'on-line'],
    reads: ['division', 'in-plane', 'on-line'],
    outputs: (binding) => {
      return [
        binding.carrier.kind === 'line'
          ? { kind: 'on-line', point: binding.point, line: binding.carrier.line }
          : { kind: 'in-plane', point: binding.point, plane: binding.carrier.plane },
      ];
    },
    dependencies: (binding) => ({
      points: [binding.point, ...(binding.carrier.kind === 'line' ? binding.carrier.line : [])],
      planes: [...(binding.carrier.kind === 'plane' ? [binding.carrier.plane] : [])],
    }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bound: {
    domain: (view, binding) => carrierValid(view.snapshot, binding.carrier),
    *select(view, binding) {
      for (const division of view.matching('division', (claim) => claim.point === binding.point)) {
        // The division exposing this carrier during legacy enumeration need not be
        // the selected witness. Actual memberships justify transport onto the carrier.
        const first = view.lookup(membership(division.a, binding.carrier));
        const second = view.lookup(membership(division.b, binding.carrier));
        if (first && second) yield [division, first, second];
        // Enumerate minimal endpoint lists as well: each is independently accepted
        // without identifying coincident authored points or dropping the division.
        if (first && radIsZero(division.t)) yield [division, first];
        if (second && radEq(division.t, RAD_ONE)) yield [division, second];
      }
    },
  },
  *bindings(view) {
    let endpointLines: readonly LineRef[] | undefined;
    for (const { claim } of view.facts)
      if (claim.kind === 'division') {
        yield { kind: 'incidence.affine', point: claim.point, carrier: { kind: 'line', line: line(claim.a, claim.b) } };
        for (const plane of Object.keys(view.snapshot.planes).sort(compare))
          yield { kind: 'incidence.affine', point: claim.point, carrier: { kind: 'plane', plane } };
        if (radIsZero(claim.t) || radEq(claim.t, RAD_ONE)) {
          if (!endpointLines) {
            const carriers = new Map<string, LineRef>();
            for (const carrier of view.requestedLines ?? []) {
              if (!view.spend()) return;
              carriers.set(JSON.stringify(line(...carrier)), line(...carrier));
            }
            for (const { claim: fact } of view.facts) {
              if (fact.kind !== 'on-line') continue;
              if (!view.spend()) return;
              carriers.set(JSON.stringify(line(...fact.line)), line(...fact.line));
            }
            endpointLines = [...carriers].sort(([a], [b]) => compare(a, b)).map(([, carrier]) => carrier);
          }
          // The proposer charges a binding when one of its premises is new; the enumeration itself is free.
          for (const carrier of endpointLines) {
            if (!sameLine(carrier, [claim.a, claim.b]))
              yield { kind: 'incidence.affine', point: claim.point, carrier: { kind: 'line', line: carrier } };
          }
        }
      }
  },
  hypotheses(snapshot, binding, facts) {
    if (!carrierValid(snapshot, binding.carrier)) return null;
    const division = findClaim(facts, 'division', (claim) => {
      if (claim.point !== binding.point) return false;
      const first = hasClaim(facts, membership(claim.a, binding.carrier)),
        second = hasClaim(facts, membership(claim.b, binding.carrier));
      return (first && second) || (first && radIsZero(claim.t)) || (second && radEq(claim.t, RAD_ONE));
    });
    if (!division) return null;
    const first = membership(division.a, binding.carrier),
      second = membership(division.b, binding.carrier);
    // Old three-premise endpoint applications remain replayable. A minimal endpoint
    // application substitutes only the applicable endpoint, without identifying the IDs.
    if (!hasClaim(facts, first) || !hasClaim(facts, second)) {
      if (radIsZero(division.t)) return [division, first];
      if (radEq(division.t, RAD_ONE)) return [division, second];
    }
    // Both endpoint memberships have the same carrier role. Keep a retained proof's concrete order
    // when its division producer now spells the same directed share from the opposite endpoint.
    if (facts.length === 3 && sameClaim(facts[0], division) && sameClaim(facts[1], second) && sameClaim(facts[2], first))
      return [division, second, first];
    return [division, first, second];
  },
  conclude: (_snapshot, binding) => result(membership(binding.point, binding.carrier)),
});
function* lineInPlaneBackwardSteps(view: Omit<BackwardView, 'spend'>): InspectionSequence<BackwardObligation> {
  const goal = view.goal;
  if (goal.kind !== 'line-in-plane' || goal.line[0] === goal.line[1] || !goal.line.every((p) => view.points.includes(p))) return;
  yield INSPECTED;
  yield {
    kind: 'value',
    value: {
      binding: { kind: 'incidence.line-in-plane', line: goal.line, plane: goal.plane },
      premises: goal.line.map((point) => ({ kind: 'in-plane', point, plane: goal.plane })),
      conditions: [],
    },
  };
}
const openLineInPlaneBackward = (view: Omit<BackwardView, 'spend'>) => inspectionCursor(lineInPlaneBackwardSteps(view));
const lineInPlaneBackward: NonNullable<RuleSpec['backward']> = function* (view) {
  yield* drainInspectionCursor(openLineInPlaneBackward(view), view.spend);
};
export const incidenceLineInPlane = makeRule({
  id: 'incidence.line-in-plane',
  theorem: {
    forwardFacts: true,
    outputKinds: ['line-in-plane'],
    reads: ['in-plane', 'on-line'],
    outputs: (binding) => {
      return [{ kind: 'line-in-plane', line: binding.line, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [...binding.line], planes: [binding.plane] }),
  },
  backwardKinds: ['line-in-plane'],
  backward: lineInPlaneBackward,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bound: {
    domain: (view, binding) => !!direction(view.snapshot, binding.line) && !!planeNormal(view.snapshot, binding.plane),
    *select(view, binding) {
      const premises = boundPremises(
        view,
        binding.line.map((point) => ({ kind: 'in-plane', point, plane: binding.plane })),
      );
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const requested = new Set(requestedLines(view).map((carrier) => JSON.stringify(carrier)));
    const byPlane = new Map<string, string[]>();
    for (const { claim } of view.facts)
      if (claim.kind === 'in-plane') byPlane.set(claim.plane, [...(byPlane.get(claim.plane) ?? []), claim.point]);
    for (const [plane, points] of byPlane)
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++) {
          if (!view.spend()) return;
          const carrier = line(points[i], points[j]);
          if (requested.has(JSON.stringify(carrier))) yield { kind: 'incidence.line-in-plane', line: carrier, plane };
        }
  },
  hypotheses: (snapshot, binding) =>
    direction(snapshot, binding.line) && planeNormal(snapshot, binding.plane)
      ? binding.line.map((point) => ({ kind: 'in-plane' as const, point, plane: binding.plane }))
      : null,
  conclude: (_snapshot, binding) => result({ kind: 'line-in-plane', line: binding.line, plane: binding.plane }),
});
export const incidencePointOnContainedLine = makeRule({
  id: 'incidence.point-on-contained-line',
  theorem: {
    forwardFacts: true,
    outputKinds: ['in-plane'],
    reads: ['on-line', 'line-in-plane'],
    outputs: (binding) => {
      return [{ kind: 'in-plane', point: binding.point, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point, ...binding.line], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bound: {
    domain: (view, binding) => !!direction(view.snapshot, binding.line) && !!planeNormal(view.snapshot, binding.plane),
    *select(view, binding) {
      const premises = boundPremises(view, [
        { kind: 'on-line', point: binding.point, line: binding.line },
        { kind: 'line-in-plane', line: binding.line, plane: binding.plane },
      ]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const byLine = new Map<string, Extract<Claim, { kind: 'line-in-plane' }>[]>();
    const members: Extract<Claim, { kind: 'on-line' }>[] = [];
    for (const { claim } of view.facts) {
      if (claim.kind !== 'on-line' && claim.kind !== 'line-in-plane') continue;
      if (!view.spend()) return;
      if (claim.kind === 'on-line') members.push(claim);
      if (claim.kind === 'line-in-plane') {
        const key = JSON.stringify(line(...claim.line));
        const bucket = byLine.get(key);
        if (bucket) bucket.push(claim);
        else byLine.set(key, [claim]);
      }
    }
    for (const first of members)
      for (const second of byLine.get(JSON.stringify(line(...first.line))) ?? [])
        yield { kind: 'incidence.point-on-contained-line', point: first.point, line: first.line, plane: second.plane };
  },
  hypotheses: (snapshot, binding) =>
    direction(snapshot, binding.line) && planeNormal(snapshot, binding.plane)
      ? [
          { kind: 'on-line', point: binding.point, line: binding.line },
          { kind: 'line-in-plane', line: binding.line, plane: binding.plane },
        ]
      : null,
  conclude: (_snapshot, binding) => result({ kind: 'in-plane', point: binding.point, plane: binding.plane }),
});
/**
 * The perpendicular pairs a demand-scoped proposer may produce: a pair is useful when its two directions lie in the
 * parallel classes of the two directions of an open `orthogonal-directions` goal, because parallel transfer carries
 * it on to the goal through any number of steps.
 */
export function demandedPerpendicularPairs(
  view: Pick<RuleView, 'facts' | 'demandedOutputs'>,
): (first: LineRef, second: LineRef) => boolean {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    while (parent.has(root) && parent.get(root) !== root) root = parent.get(root)!;
    return root;
  };
  const key = (value: LineRef) => stableKey(line(...value));
  for (const { claim } of view.facts)
    if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') {
      const a = find(key(claim.first)),
        b = find(key(claim.second));
      if (!parent.has(a)) parent.set(a, a);
      if (!parent.has(b)) parent.set(b, b);
      if (a !== b) parent.set(a, b);
    }
  const classes = (value: LineRef) => find(key(value));
  const pair = (first: string, second: string) => (first < second ? `${first}\n${second}` : `${second}\n${first}`);
  const demanded = new Set<string>(),
    normals = new Set<string>();
  for (const goal of view.demandedOutputs ?? []) {
    if (goal.kind === 'orthogonal-directions') demanded.add(pair(classes(goal.first), classes(goal.second)));
    // A line-perpendicular-to-plane goal is joined from perpendiculars of its line with directions of the plane.
    if (goal.kind === 'line-perp-plane') normals.add(classes(goal.line));
  }
  return (first, second) =>
    demanded.has(pair(classes(first), classes(second))) || normals.has(classes(first)) || normals.has(classes(second));
}
export const perpendicularPlaneDirection = makeRule({
  id: 'perpendicular.plane-direction',
  theorem: {
    forwardFacts: true,
    demandScoped: true,
    inverse: incrementalPerpendicular,
    outputKinds: ['orthogonal-directions'],
    reads: ['line-perp-plane', 'line-in-plane', 'parallel-directions', 'equal-directed-segments'],
    outputs: (binding) => {
      return [{ kind: 'orthogonal-directions', first: binding.normal, second: binding.line }];
    },
    dependencies: (binding) => ({ points: [...binding.normal, ...binding.line], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  bound: {
    domain: (view, binding) =>
      !!direction(view.snapshot, binding.normal) && !!direction(view.snapshot, binding.line) && !!planeNormal(view.snapshot, binding.plane),
    *select(view, binding) {
      const premises = boundPremises(view, [
        { kind: 'line-perp-plane', line: binding.normal, plane: binding.plane },
        { kind: 'line-in-plane', line: binding.line, plane: binding.plane },
      ]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const byPlane = new Map<string, Extract<Claim, { kind: 'line-in-plane' }>[]>();
    const normals: Extract<Claim, { kind: 'line-perp-plane' }>[] = [];
    // The scan examines the facts it can join; a demand-scoped proposer does not pay for the others it only steps over.
    for (const { claim } of view.facts) {
      if (view.demandedOutputs && claim.kind !== 'line-perp-plane' && claim.kind !== 'line-in-plane') continue;
      if (!view.spend()) return;
      if (claim.kind === 'line-perp-plane') normals.push(claim);
      if (claim.kind === 'line-in-plane') byPlane.set(claim.plane, [...(byPlane.get(claim.plane) ?? []), claim]);
    }
    if (view.demandedOutputs) {
      const wanted = demandedPerpendicularPairs(view);
      for (const first of normals)
        for (const second of byPlane.get(first.plane) ?? []) {
          if (!wanted(first.line, second.line)) continue;
          if (!view.spend()) return;
          yield { kind: 'perpendicular.plane-direction', normal: first.line, line: second.line, plane: first.plane };
        }
      return;
    }
    for (const first of normals)
      for (const second of byPlane.get(first.plane) ?? [])
        yield { kind: 'perpendicular.plane-direction', normal: first.line, line: second.line, plane: first.plane };
  },
  hypotheses: (snapshot, binding) =>
    direction(snapshot, binding.normal) && direction(snapshot, binding.line) && planeNormal(snapshot, binding.plane)
      ? [
          { kind: 'line-perp-plane', line: binding.normal, plane: binding.plane },
          { kind: 'line-in-plane', line: binding.line, plane: binding.plane },
        ]
      : null,
  conclude: (_snapshot, binding) => result(orthogonal(binding.normal, binding.line)),
});
export const perpendicularTwoDirections = makeRule({
  id: 'perpendicular.two-directions',
  theorem: {
    forwardFacts: true,
    inverse: incrementalPerpendicular,
    outputKinds: ['line-perp-plane'],
    reads: ['orthogonal-directions', 'line-in-plane', 'on-line'],
    outputs: (binding) => {
      return [{ kind: 'line-perp-plane', line: binding.line, plane: binding.plane }];
    },
    dependencies: (binding) => ({
      points: [...binding.line, ...binding.first, ...binding.second, binding.intersection],
      planes: [binding.plane],
    }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  bound: {
    domain(view, binding) {
      const first = direction(view.snapshot, binding.first),
        second = direction(view.snapshot, binding.second);
      return (
        !!first &&
        !!second &&
        !vIsZero(vCross(first, second)) &&
        !!direction(view.snapshot, binding.line) &&
        !!planeNormal(view.snapshot, binding.plane)
      );
    },
    *select(view, binding) {
      const premises = boundPremises(view, [
        orthogonal(binding.line, binding.first),
        orthogonal(binding.line, binding.second),
        { kind: 'line-in-plane', line: binding.first, plane: binding.plane },
        { kind: 'line-in-plane', line: binding.second, plane: binding.plane },
        { kind: 'on-line', point: binding.intersection, line: binding.first },
        { kind: 'on-line', point: binding.intersection, line: binding.second },
      ]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    // Semi-naive join over the planes and points that two witnesses share: a pair with no common plane or no common
    // point proposes nothing, and a pair whose six premises were all present when this proposer last ran already ran.
    const changed = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    const orthogonals: { claim: Extract<Claim, { kind: 'orthogonal-directions' }>; key: string }[] = [];
    const planesByLine = new Map<string, Map<string, string>>(),
      pointsByLine = new Map<string, Map<string, string>>();
    for (const { claim, key } of view.facts) {
      if (claim.kind !== 'orthogonal-directions' && claim.kind !== 'line-in-plane' && claim.kind !== 'on-line') continue;
      if (!view.spend()) return;
      if (claim.kind === 'orthogonal-directions') orthogonals.push({ claim, key });
      if (claim.kind === 'line-in-plane' || claim.kind === 'on-line') {
        const at = JSON.stringify(line(...claim.line));
        const index = claim.kind === 'line-in-plane' ? planesByLine : pointsByLine;
        const members = index.get(at) ?? new Map<string, string>();
        members.set(claim.kind === 'line-in-plane' ? claim.plane : claim.point, key);
        index.set(at, members);
      }
    }
    const groups = new Map<string, { normal: LineRef; witnesses: { line: LineRef; key: string; at: string }[] }>();
    for (const { claim, key } of orthogonals)
      for (const [normal, witness] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        const at = JSON.stringify(line(...normal)),
          group = groups.get(at) ?? { normal, witnesses: [] };
        if (!group.witnesses.some((other) => sameLine(other.line, witness)))
          group.witnesses.push({ line: witness, key, at: JSON.stringify(line(...witness)) });
        groups.set(at, group);
      }
    for (const { normal, witnesses } of groups.values())
      for (let i = 0; i < witnesses.length; i++)
        for (let j = i + 1; j < witnesses.length; j++) {
          const first = witnesses[i],
            second = witnesses[j];
          const firstPlanes = planesByLine.get(first.at),
            secondPlanes = planesByLine.get(second.at),
            firstPoints = pointsByLine.get(first.at),
            secondPoints = pointsByLine.get(second.at);
          if (!firstPlanes || !secondPlanes || !firstPoints || !secondPoints) continue;
          const planes = [...firstPlanes].filter(([plane]) => secondPlanes.has(plane));
          const intersections = [...firstPoints].filter(([point]) => secondPoints.has(point));
          if (!planes.length || !intersections.length) continue;
          if (changed) {
            const touched =
              changed.has(first.key) ||
              changed.has(second.key) ||
              planes.some(([plane, key]) => changed.has(key) || changed.has(secondPlanes.get(plane)!)) ||
              intersections.some(([point, key]) => changed.has(key) || changed.has(secondPoints.get(point)!));
            if (!touched) continue;
          }
          if (!view.spend()) return;
          for (const [plane] of planes)
            for (const [intersection] of intersections)
              yield { kind: 'perpendicular.two-directions', line: normal, first: first.line, second: second.line, plane, intersection };
        }
  },
  hypotheses(snapshot, binding) {
    const u = direction(snapshot, binding.first),
      v = direction(snapshot, binding.second);
    if (!u || !v || vIsZero(vCross(u, v)) || !direction(snapshot, binding.line) || !planeNormal(snapshot, binding.plane)) return null;
    return [
      orthogonal(binding.line, binding.first),
      orthogonal(binding.line, binding.second),
      { kind: 'line-in-plane', line: binding.first, plane: binding.plane },
      { kind: 'line-in-plane', line: binding.second, plane: binding.plane },
      { kind: 'on-line', point: binding.intersection, line: binding.first },
      { kind: 'on-line', point: binding.intersection, line: binding.second },
    ];
  },
  conclude: (_snapshot, binding) => result({ kind: 'line-perp-plane', line: binding.line, plane: binding.plane }),
});
