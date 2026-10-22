/** Adapt one finite goal program to the existing finite-demand discovery contract. */
import { factShape } from '../claim/factShape';
import { stableKey } from '../claim/identity';
import type { FactEntry, RuleBinding, RuleProposal, RuleRegistry, RuleView } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import { focusRules } from './focus';
import type { CompiledGoalGraph } from './goalGraph';

export function goalGraphRules(compiled: CompiledGoalGraph): RuleRegistry {
  const { graph, snapshot, registry } = compiled;
  if (graph.snapshot !== snapshot.id) throw Error('Goal graph belongs to another snapshot');
  const nodes = new Map(graph.nodes.map((node) => [node.id, node.goal]));
  const demands: RuleDemand[] = [
    ...graph.seeds,
    ...graph.alternatives.map((alternative) => ({ binding: alternative.binding, facts: alternative.premises.map((id) => nodes.get(id)!) })),
  ];
  const orderedPremises = new Map<string, Set<string>>();
  for (const demand of demands) {
    const binding = stableKey(demand.binding),
      orders = orderedPremises.get(binding) ?? new Set<string>();
    orders.add(stableKey(demand.facts.map(factShape)));
    orderedPremises.set(binding, orders);
  }
  const focused = focusRules(
    snapshot,
    demands,
    registry,
    registry.map((rule) => rule.id),
    { finiteOnly: true },
  );
  return Object.freeze(
    focused.map((rule) => {
      function* retain(view: RuleView, proposals: Iterable<RuleProposal>): Iterable<RuleProposal> {
        // A focused union can serve several ordered alternatives. Retain their exact lists,
        // rather than creating a new conjunction from the union of their premise shapes.
        let facts = view.byKey;
        if (!facts) {
          const indexed = new Map<string, FactEntry>();
          for (const entry of view.facts) {
            if (!view.spend('selection')) return;
            indexed.set(entry.key, entry);
          }
          facts = indexed;
        }
        for (const proposal of proposals) {
          const shapes: string[] = [];
          for (const key of proposal.premises) {
            if (!view.spend('registration')) return;
            const fact = facts.get(key);
            if (!fact) break;
            shapes.push(factShape(fact.claim));
          }
          if (shapes.length === proposal.premises.length && orderedPremises.get(stableKey(proposal.binding))?.has(stableKey(shapes)))
            yield proposal;
        }
      }
      const discovery = rule.discovery;
      return {
        ...rule,
        // A finite graph has no independent discovery language hidden behind its descriptors.
        deferredDiscovery: undefined,
        discovery: discovery && {
          ...discovery,
          propose(view: RuleView, binding?: RuleBinding) {
            const proposals =
              discovery.kind === 'finite-demands' ? discovery.propose(view, binding!) : (discovery.propose?.(view) ?? rule.propose(view));
            return retain(view, proposals);
          },
        },
        propose(view: RuleView) {
          return retain(view, rule.propose(view));
        },
      };
    }),
  );
}
