/** Focus registered proposers on finite semantic requests without asserting metric values. */
import { polygonFans, validFanCycle } from '../claim/polygonFans';
import { factShape as shape } from '../claim/factShape';
import { createFactIndex } from '../claim/factIndex';
import { canonicalLine, compare, immutable, stableKey } from '../claim/identity';
import type {
  Cycle,
  FactEntry,
  RuleBinding,
  RuleSpec,
  LineRef,
  ProofSnapshot,
  RuleId,
  RuleProposal,
  RuleRegistry,
  ClaimPattern,
  RuleView,
  Triple,
} from '../claim/types';
import type { RuleDemand } from './demandTypes';
import { bindingOutputs, schoolInference } from './theoremInference';
import { decomposeGoals } from './goalObligations';
import type { GoalDecomposition } from './goalObligations';

/**
 * `stableKey` of a rule binding. The same demand objects are keyed again for every rule of the registry and every
 * competing plan; a binding is read-only data, so its key is computed once per object.
 */
const bindingKeys = new WeakMap<object, string>();
/** Recompilation remembers the same declared recipe/profile; the registry itself conveys no checked evidence. */
const continuationProfiles = new WeakMap<RuleRegistry, (snapshot: ProofSnapshot, known: readonly ClaimPattern[]) => RuleRegistry>();
/** Composite finite programs keep the same request-owned recompilation seam after checked fragment transfer. */
export function registerFocusedContinuation(
  rules: RuleRegistry,
  compile: (snapshot: ProofSnapshot, known: readonly ClaimPattern[]) => RuleRegistry,
): RuleRegistry {
  continuationProfiles.set(rules, compile);
  return rules;
}
export function continueFocusedRules(snapshot: ProofSnapshot, rules: RuleRegistry, known: readonly ClaimPattern[]): RuleRegistry {
  return continuationProfiles.get(rules)?.(snapshot, known) ?? rules;
}
function bindingKey(binding: RuleDemand['binding']): string {
  let key = bindingKeys.get(binding);
  if (key === undefined) bindingKeys.set(binding, (key = stableKey(binding)));
  return key;
}

/** Original checks, revisions, metadata and ordered premise alternatives remain authoritative. */
export function focusRules(
  snapshot: ProofSnapshot,
  requested: readonly RuleDemand[],
  registry: RuleRegistry,
  ruleIds: readonly RuleId[] = requested.map((demand) => demand.binding.kind),
  options: {
    readonly gated?: boolean;
    /** Object-specific backward jobs supplement recipe macros under independent finite bounds. */
    readonly backward?: boolean;
    readonly onDecomposition?: (result: GoalDecomposition) => void;
    /** Keep a compatibility proof's exact finite script, without independent school inference. */
    readonly finiteOnly?: true;
    /** Semantic task goals seed backwards theorem relevance even without a recipe. */
    readonly goals?: readonly import('../claim/types').ClaimPattern[];
    /** Value-free inventory from freshly checked continuation ports. It never supplies source facts or theorem evidence. */
    readonly known?: readonly ClaimPattern[];
    /** Enumerate these theorems from established facts, independently of the declared recipe. */
    readonly infer?: readonly RuleId[];
    /** Generate area alternatives for these goal polygons, independent of recipe theorem bindings. */
    readonly inferPolygons?: readonly Cycle[];
  } = {},
): RuleRegistry {
  const backwardEnabled = options.backward && !options.finiteOnly;
  const macroOutputs = new Set(
    backwardEnabled ? requested.flatMap((demand) => bindingOutputs(demand.binding, registry) ?? []).map(shape) : [],
  );
  const backwardKinds = new Set(backwardEnabled ? registry.flatMap((rule) => (rule.backward ? (rule.backwardKinds ?? []) : [])) : []);
  const unknownBackwardKinds = backwardEnabled && registry.some((rule) => rule.backward && !rule.backwardKinds);
  const backwardGoals = backwardEnabled
    ? [...(options.goals ?? []), ...requested.flatMap((demand) => demand.facts)].filter(
        (goal) => (unknownBackwardKinds || backwardKinds.has(goal.kind)) && !macroOutputs.has(shape(goal)),
      )
    : [];
  const backward = backwardEnabled ? decomposeGoals(snapshot, backwardGoals, registry) : undefined;
  if (backward) options.onDecomposition?.(backward);
  // A recipe is an expanded macro: additional jobs depend on its advertised objects and premises.
  const admittedShapes = new Set(
    backward?.demands.length
      ? [
          ...macroOutputs,
          ...[...requested.flatMap((demand) => demand.facts), ...Object.values(snapshot.sources).map((source) => source.claim)].map(shape),
        ]
      : [],
  );
  const macroBindings = new Set(backward?.demands.length ? requested.map((demand) => bindingKey(demand.binding)) : []);
  const backwardTargets = new Set(backwardGoals.map(shape));
  const backwardDemands =
    backward?.demands.filter(
      (demand) =>
        !macroBindings.has(bindingKey(demand.binding)) &&
        (!requested.length ||
          ((bindingOutputs(demand.binding, registry) ?? []).some((output) => backwardTargets.has(shape(output))) &&
            demand.facts.every((fact) => admittedShapes.has(shape(fact))))),
    ) ?? [];
  const planned = backward ? [...requested, ...backwardDemands] : requested;
  const semantic =
    !options.finiteOnly && options.infer === undefined
      ? schoolInference(snapshot, planned, registry, options.goals, options.known)
      : undefined;
  const demands = semantic && registry.some((rule) => rule.id === 'source.admit') ? [...planned, ...semantic.sources] : planned;
  const registered = new Set(registry.map((rule) => rule.id));
  if (registered.size !== registry.length) throw new Error('Duplicate rule registration in proof plan');
  const inferred = new Set(options.infer ?? []);
  for (const id of [...ruleIds, ...inferred, ...demands.map((demand) => demand.binding.kind)])
    if (!registered.has(id)) throw new Error(`Proof plan requests an unregistered rule: ${id}`);
  const allowed = new Set([
    ...ruleIds,
    ...backwardDemands.map((demand) => demand.binding.kind),
    ...(semantic ? ['source.admit' as const] : []),
  ]);
  for (const demand of demands)
    if (!allowed.has(demand.binding.kind) && !inferred.has(demand.binding.kind))
      throw new Error(`Proof plan disables a requested rule: ${demand.binding.kind}`);
  // Carrier hints authorize enumeration only; each proposal still needs its checked premises.
  const carriers = new Map<string, LineRef>();
  for (const { binding } of demands) {
    const line =
      binding.kind === 'incidence.line-in-plane'
        ? binding.line
        : (binding.kind === 'incidence.definition' || binding.kind === 'incidence.affine') && binding.carrier.kind === 'line'
          ? binding.carrier.line
          : null;
    if (line) {
      const canonical = canonicalLine(line);
      carriers.set(stableKey(canonical), canonical);
    }
  }
  const inferencePolygons = options.inferPolygons && immutable(options.inferPolygons);
  const inferredTriangles: Triple[] = [];
  for (const cycle of inferencePolygons ?? []) {
    if (!validFanCycle(cycle)) throw new Error('Invalid inference polygon');
    for (const triangles of polygonFans(cycle)) inferredTriangles.push(...triangles);
  }
  // Most rules request no triangles. Share the immutable polygon hints instead of
  // copying every fan into every rule of every competing plan.
  const uniqueTriangles = (triangles: readonly Triple[]) =>
    immutable([...new Map(triangles.map((triangle) => [stableKey([...triangle].sort(compare)), triangle])).values()]);
  const sharedTriangles = uniqueTriangles(inferredTriangles);
  // Copied once for the whole registry: every rule's hints share the same frozen list.
  const requestedLines = immutable([...carriers].sort(([a], [b]) => compare(a, b)).map(([, line]) => line));
  const demandsByRule = new Map<RuleId, RuleDemand[]>();
  for (const demand of demands) {
    const group = demandsByRule.get(demand.binding.kind);
    if (group) group.push(demand);
    else demandsByRule.set(demand.binding.kind, [demand]);
  }
  const focusedRules = registry.map((rule) => {
    const requestedDemands = allowed.has(rule.id) || inferred.has(rule.id) ? (demandsByRule.get(rule.id) ?? []) : [];
    const requestedBindings = immutable(
      [...new Map(requestedDemands.map(({ binding }) => [bindingKey(binding), binding]))]
        .sort(([a], [b]) => compare(a, b))
        .map(([, binding]) => binding),
    );
    const requestedParallelBindings = immutable(
      requestedDemands.flatMap(({ binding }) =>
        binding.kind === 'regular.parallel-chords' || binding.kind === 'parallel.transitive' ? [binding] : [],
      ),
    );
    const requestedLengthRatios = immutable(
      requestedDemands.flatMap(({ binding }) =>
        binding.kind === 'measure.ratio-lengths' || binding.kind === 'measure.ratio-scale'
          ? [{ numerator: binding.numerator, denominator: binding.denominator }]
          : [],
      ),
    );
    // Preserve requested order: full bindings and their theorem premises are ordered.
    const requestedTriangles: Triple[] = requestedDemands.flatMap(({ binding }) =>
      binding.kind === 'area.right-triangle' ||
      binding.kind === 'area.base-altitude' ||
      binding.kind === 'area.equilateral' ||
      binding.kind === 'area.heron'
        ? [binding.triangle]
        : [],
    );
    const bindings = new Map<string, Set<string>>();
    for (const demand of requestedDemands) {
      const key = bindingKey(demand.binding);
      const facts = bindings.get(key) ?? new Set<string>();
      demand.facts.forEach((claim) => facts.add(shape(claim)));
      bindings.set(key, facts);
    }
    const requested = new Set([...bindings.values()].flatMap((facts) => [...facts]));
    const hints = immutable({
      requestedBindings,
      requestedLines,
      requestedLengthRatios: requestedLengthRatios.length ? requestedLengthRatios : undefined,
      requestedParallelBindings: requestedParallelBindings.length ? requestedParallelBindings : undefined,
      requestedTriangles: requestedTriangles.length ? requestedTriangles : undefined,
    });
    const inferenceTriangles = requestedTriangles.length ? uniqueTriangles([...requestedTriangles, ...sharedTriangles]) : sharedTriangles;
    if (inferred.has(rule.id) && !requestedDemands.length) {
      if (!inferencePolygons) return rule;
      // Hints add the recipe's ordered candidates without restricting independent enumeration.
      // Full facts remain available, including new polygon/metric facts discovered by other rules.
      return {
        ...rule,
        discovery: undefined,
        *propose(view: RuleView) {
          yield* rule.propose({
            ...view,
            ...hints,
            requestedBindings: undefined,
            requestedTriangles: inferenceTriangles,
            requestedTriangleScope: inferencePolygons ? true : undefined,
            requestedPolygons: inferencePolygons,
          });
        },
      };
    }
    function* filtered(view: RuleView, binding?: RuleBinding): Iterable<RuleProposal> {
      // A bound job's slice holds exactly its demand's shapes, and the bound proposer only returns
      // premises from that slice, so only the union-slice path needs the per-binding premise filter.
      let selected: Map<string, FactEntry> | undefined;
      if (!binding) {
        selected = new Map<string, FactEntry>();
        for (const entry of view.facts) {
          if (!view.spend('selection')) return;
          selected.set(entry.key, entry);
        }
      }
      const actual = { ...view, ...hints, factRevision: undefined };
      const proposals = binding ? rule.boundDiscovery!.propose(actual, binding) : rule.propose(actual);
      const only = binding && bindingKey(binding);
      for (const proposal of proposals) {
        // A union-slice proposer enumerates bindings of other demands too; each is paid before being dropped.
        if (selected && !view.spend('registration')) return;
        const key = stableKey(proposal.binding),
          demand = bindings.get(key);
        if (!demand || (only !== undefined && key !== only)) continue;
        // Cheap membership guard for any future bound factory; the factory above already pays for its own.
        if (only !== undefined && view.byKey && !proposal.premises.every((premise) => view.byKey!.has(premise))) continue;
        if (selected) {
          let accepted = true;
          for (const premise of proposal.premises) {
            if (!view.spend('registration')) return;
            const entry = selected.get(premise);
            if (!entry || !demand.has(shape(entry.claim))) {
              accepted = false;
              break;
            }
          }
          if (!accepted) continue;
        }
        yield immutable(proposal);
      }
    }
    const finite = immutable(
      requestedBindings.map((binding) => ({
        binding,
        shapes: [...bindings.get(bindingKey(binding))!].sort(compare),
      })),
    );
    const discovery: RuleSpec['discovery'] =
      rule.boundDiscovery || !finite.length
        ? { kind: 'finite-demands', demands: finite, propose: filtered, gated: options.gated }
        : { kind: 'fact-shapes', shapes: immutable([...requested].sort(compare)), propose: filtered };
    const focused: RuleSpec = {
      ...rule,
      discovery,
      *propose(view: RuleView) {
        // Standalone callers use the same index implementation. Agenda calls the paired
        // descriptor with an already captured slice, so search has no second live index.
        if (!finite.length) return;
        const index = createFactIndex();
        if (!index.append(view.facts, view.spend)) return;
        if (rule.boundDiscovery) {
          for (const demand of finite) {
            if (!view.spend('queue')) return;
            const facts = index.capture(demand.shapes, view.spend);
            if (!facts) return;
            // The agenda pays to register each proposal itself; a standalone caller pays here.
            for (const proposal of filtered(
              { ...view, facts, byKey: index.keyed(facts), byShape: index.shaped(facts), factRevision: undefined },
              demand.binding,
            )) {
              if (!view.spend('registration')) return;
              yield proposal;
            }
          }
        } else {
          const facts = index.capture([...requested].sort(compare), view.spend);
          if (facts) yield* filtered({ ...view, facts, byKey: index.keyed(facts), byShape: index.shaped(facts), factRevision: undefined });
        }
      },
    };
    if (inferred.has(rule.id)) {
      // Explicit inference supplements the requested finite jobs, just like the
      // relevance-driven lane below. It must not erase their ready-first schedule.
      return withIndependent(focused, function* (view: RuleView) {
        yield* rule.propose({
          ...view,
          ...hints,
          requestedBindings: undefined,
          requestedTriangles: inferenceTriangles,
          requestedTriangleScope: inferencePolygons ? true : undefined,
          requestedPolygons: inferencePolygons,
        });
      });
    }
    if (!semantic?.rules.has(rule.id)) return focused;
    function* independent(view: RuleView): Iterable<RuleProposal> {
      // The agenda captured exactly the declared read kinds, paying for new entries; scope is a pure filter of that slice.
      const facts = view.facts.filter((fact) => semantic!.reads(rule.id, fact.claim));
      const actual = {
        ...view,
        facts,
        byKey: new Map(facts.map((fact) => [fact.key, fact])),
        byShape: undefined,
        factRevision: undefined,
        ...hints,
        requestedBindings: undefined,
        requestedTriangles: inferenceTriangles.length ? inferenceTriangles : undefined,
      };
      // The proposer paid for each enumerated binding; the agenda pays again for each one it receives.
      for (const proposal of rule.propose(actual)) {
        if (semantic!.inScope(proposal.binding) && semantic!.accepts(proposal.binding)) yield proposal;
      }
    }
    return withIndependent(focused, independent, {
      kinds: semantic!.readKinds(rule.id),
      accepts: (claim) => semantic!.inScope(claim),
    });
  });
  continuationProfiles.set(focusedRules, (recipient, known) =>
    focusRules(recipient, requested, registry, ruleIds, { ...options, known: [...(options.known ?? []), ...known] }),
  );
  return focusedRules;
}

function withIndependent(
  focused: RuleSpec,
  independent: (view: RuleView) => Iterable<RuleProposal>,
  reads?: RuleSpec['deferredReads'],
): RuleSpec {
  return {
    ...focused,
    deferredDiscovery: independent,
    ...(reads ? { deferredReads: reads } : {}),
    *propose(view: RuleView) {
      const seen = new Set<string>();
      let exhausted = false;
      const spend: RuleView['spend'] = (category) => {
        if (exhausted) return false;
        const allowed = view.spend(category);
        exhausted = !allowed;
        return allowed;
      };
      const bounded = { ...view, spend };
      // Standalone callers enumerate both lanes; the agenda schedules them independently.
      for (const proposal of focused.propose(bounded)) {
        seen.add(stableKey(proposal));
        yield proposal;
      }
      if (exhausted) return;
      for (const proposal of independent(bounded)) {
        const key = stableKey(proposal);
        if (seen.has(key)) continue;
        seen.add(key);
        yield proposal;
      }
    },
  };
}
