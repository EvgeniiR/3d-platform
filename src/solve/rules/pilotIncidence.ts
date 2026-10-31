import { incrementalPerpendicular } from './perpendicularInverse';
import { drainInspectionCursor, INSPECTED, inspectionCursor, type InspectionSequence } from '../claim/inspectionCursor';
import { registerBackwardGoalCursor } from '../planning/goalGraphCursor';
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
export const findClaim = <K extends Claim['kind']>(
  facts: readonly Claim[],
  kind: K,
  predicate: (claim: Extract<Claim, { kind: K }>) => boolean,
): Extract<Claim, { kind: K }> | undefined =>
  facts.find((claim): claim is Extract<Claim, { kind: K }> => claim.kind === kind && predicate(claim as Extract<Claim, { kind: K }>));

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
  'metric.pythagoras',
  'position.concurrent',
]);

/** One schema serves proposal lookup and independent replay; no hypothesis comes from coordinates. */
export function makeRule<K extends RuleId>(definition: {
  id: K;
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
            for (const entry of keyed.values()) {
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
    revision: 1,
    cost: definition.cost,
    family: definition.family,
    chapter: definition.chapter,
    print: definition.print ?? 'inline',
    *propose(view) {
      if (AUDITED_RULE_IDS.has(definition.id) && view.requestedBindings !== undefined) {
        if (!view.requestedBindings.length) return;
        const facts: Claim[] = [],
          keys = new Set<string>();
        for (const entry of view.facts) {
          if (!view.spend()) return;
          facts.push(entry.claim);
          keys.add(entry.key);
        }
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
      const facts = definition.discoveryHypotheses ? [] : actual.facts.map((entry) => entry.claim);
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
      for (const binding of definition.bindings(actual)) {
        if (!actual.spend()) return;
        const hypotheses = definition.discoveryHypotheses
          ? definition.discoveryHypotheses(actual, binding)
          : definition.hypotheses(actual.snapshot, binding, facts);
        if (interrupted) return;
        if (!hypotheses) continue;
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
function requestedLines(view: RuleView): readonly LineRef[] {
  const lines: LineRef[] = [];
  for (const carrier of view.requestedLines ?? []) {
    if (!view.spend()) return [];
    if (carrier.length === 2 && carrier[0] !== carrier[1] && carrier.every((point) => typeof point === 'string'))
      lines.push(line(...carrier));
  }
  for (const [point, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b))) {
    const d = record.definition;
    if (d.kind === 'midpoint' || d.kind === 'division') lines.push(line(d.a, d.b));
    if (d.kind === 'foot-line') lines.push(d.line, line(d.point, d.line[0]), line(d.point, d.line[1]), line(d.point, point));
    if (d.kind === 'translation') lines.push(line(d.origin, point), line(d.from, d.to), line(d.to, point), line(d.from, d.origin));
  }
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
    outputKinds: ['in-plane', 'on-line'],
    reads: [],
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
    const seeded = new Set(Object.values(view.snapshot.sources).map((source) => factKey(source.claim)));
    for (const [plane] of Object.entries(view.snapshot.planes).sort(([a], [b]) => compare(a, b)))
      for (const point of planeAnchors(view.snapshot, plane))
        if (!seeded.has(factKey({ kind: 'in-plane', point, plane })))
          yield { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } };
    for (const carrier of requestedLines(view))
      for (const point of carrier) yield { kind: 'incidence.definition', point, carrier: { kind: 'line', line: carrier } };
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
              if (!view.spend()) return;
              if (fact.kind === 'on-line') carriers.set(JSON.stringify(line(...fact.line)), line(...fact.line));
            }
            endpointLines = [...carriers].sort(([a], [b]) => compare(a, b)).map(([, carrier]) => carrier);
          }
          for (const carrier of endpointLines) {
            if (!view.spend()) return;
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
      const first = facts.some((fact) => sameClaim(fact, membership(claim.a, binding.carrier))),
        second = facts.some((fact) => sameClaim(fact, membership(claim.b, binding.carrier)));
      return (first && second) || (first && radIsZero(claim.t)) || (second && radEq(claim.t, RAD_ONE));
    });
    if (!division) return null;
    const first = membership(division.a, binding.carrier),
      second = membership(division.b, binding.carrier);
    // Old three-premise endpoint applications remain replayable. A minimal endpoint
    // application substitutes only the applicable endpoint, without identifying the IDs.
    if (!facts.some((claim) => sameClaim(claim, first)) || !facts.some((claim) => sameClaim(claim, second))) {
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
const lineInPlaneBackward = registerBackwardGoalCursor(
  function* (view) {
    yield* drainInspectionCursor(openLineInPlaneBackward(view), view.spend);
  },
  openLineInPlaneBackward,
  'incidence.line-in-plane-cursor-v1',
);
export const incidenceLineInPlane = makeRule({
  id: 'incidence.line-in-plane',
  theorem: {
    outputKinds: ['line-in-plane'],
    reads: ['in-plane'],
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
export const perpendicularPlaneDirection = makeRule({
  id: 'perpendicular.plane-direction',
  theorem: {
    inverse: incrementalPerpendicular,
    outputKinds: ['orthogonal-directions'],
    reads: ['line-perp-plane', 'line-in-plane'],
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
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'line-perp-plane') normals.push(claim);
      if (claim.kind === 'line-in-plane') byPlane.set(claim.plane, [...(byPlane.get(claim.plane) ?? []), claim]);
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
    const orthogonals: Extract<Claim, { kind: 'orthogonal-directions' }>[] = [];
    const planesByLine = new Map<string, Set<string>>(),
      pointsByLine = new Map<string, Set<string>>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'orthogonal-directions') orthogonals.push(claim);
      if (claim.kind === 'line-in-plane' || claim.kind === 'on-line') {
        const key = JSON.stringify(line(...claim.line));
        const index = claim.kind === 'line-in-plane' ? planesByLine : pointsByLine;
        const members = index.get(key) ?? new Set<string>();
        members.add(claim.kind === 'line-in-plane' ? claim.plane : claim.point);
        index.set(key, members);
      }
    }
    const groups = new Map<string, { normal: LineRef; witnesses: LineRef[] }>();
    for (const claim of orthogonals)
      for (const [normal, witness] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        const key = JSON.stringify(line(...normal)),
          group = groups.get(key) ?? { normal, witnesses: [] };
        if (!group.witnesses.some((other) => sameLine(other, witness))) group.witnesses.push(witness);
        groups.set(key, group);
      }
    for (const { normal, witnesses } of groups.values())
      for (let i = 0; i < witnesses.length; i++)
        for (let j = i + 1; j < witnesses.length; j++) {
          if (!view.spend()) return;
          const first = witnesses[i],
            second = witnesses[j];
          const firstKey = JSON.stringify(line(...first)),
            secondKey = JSON.stringify(line(...second));
          const planes = [...(planesByLine.get(firstKey) ?? [])].filter((plane) => planesByLine.get(secondKey)?.has(plane));
          const intersections = [...(pointsByLine.get(firstKey) ?? [])].filter((point) => pointsByLine.get(secondKey)?.has(point));
          for (const plane of planes)
            for (const intersection of intersections)
              yield { kind: 'perpendicular.two-directions', line: normal, first, second, plane, intersection };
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
