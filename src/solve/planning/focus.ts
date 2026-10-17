/** Focus registered proposers on finite semantic requests without asserting metric values. */
import { factShape as shape } from '../claim/factShape';
import { createFactIndex } from '../claim/factIndex';
import { canonicalLine, compare, immutable, stableKey } from '../claim/identity';
import type {
  FactEntry,
  RuleBinding,
  RuleSpec,
  LineRef,
  ProofSnapshot,
  RuleId,
  RuleProposal,
  RuleRegistry,
  RuleView,
  Triple,
} from '../claim/types';
import type { RuleDemand } from './demandTypes';

/** Original checks, revisions, metadata and ordered premise alternatives remain authoritative. */
export function focusRules(
  _snapshot: ProofSnapshot,
  demands: readonly RuleDemand[],
  registry: RuleRegistry,
  ruleIds: readonly RuleId[] = demands.map((demand) => demand.binding.kind),
  options: { readonly gated?: boolean } = {},
): RuleRegistry {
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
  const requestedLines = [...carriers].sort(([a], [b]) => compare(a, b)).map(([, line]) => line);
  const allowed = new Set(ruleIds);
  return registry.map((rule) => {
    const requestedDemands = demands.filter((demand) => allowed.has(rule.id) && demand.binding.kind === rule.id);
    const requestedBindings = immutable(
      [...new Map(requestedDemands.map(({ binding }) => [stableKey(binding), binding]))]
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
      const key = stableKey(demand.binding);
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
      const only = binding && stableKey(binding);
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
        shapes: [...bindings.get(stableKey(binding))!].sort(compare),
      })),
    );
    const discovery: RuleSpec['discovery'] =
      rule.boundDiscovery || !finite.length
        ? { kind: 'finite-demands', demands: finite, propose: filtered, gated: options.gated }
        : { kind: 'fact-shapes', shapes: immutable([...requested].sort(compare)), propose: filtered };
    return {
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
            for (const proposal of filtered({ ...view, facts, byKey: index.keyed(facts), factRevision: undefined }, demand.binding)) {
              if (!view.spend('registration')) return;
              yield proposal;
            }
          }
        } else {
          const facts = index.capture([...requested].sort(compare), view.spend);
          if (facts) yield* filtered({ ...view, facts, byKey: index.keyed(facts), factRevision: undefined });
        }
      },
    };
  });
}
