/** Adapt one finite goal program to the existing finite-demand discovery contract. */
import { factShape } from '../claim/factShape';
import { factKey, stableKey } from '../claim/identity';
import type { FactEntry, RuleBinding, RuleProposal, RuleRegistry, RuleView } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import { focusRules } from './focus';
import type { CompiledGoalGraph } from './goalGraph';

export function goalGraphRules(
  compiled: CompiledGoalGraph,
  options: { readonly gated?: true; readonly boundRequests?: boolean } = {},
): RuleRegistry {
  const { graph, snapshot, registry } = compiled;
  if (graph.snapshot !== snapshot.id) throw Error('Goal graph belongs to another snapshot');
  const registered = new Set(registry.map((rule) => rule.id));
  const nodes = new Map(graph.nodes.map((node) => [node.id, node.goal]));
  const demands: RuleDemand[] = [
    ...graph.seeds,
    ...graph.alternatives.map((alternative) => ({ binding: alternative.binding, facts: alternative.premises.map((id) => nodes.get(id)!) })),
  ].filter((demand) => registered.has(demand.binding.kind));
  const orderedPremises = new Map<string, Set<string>>();
  const readiness = new Map<string, (readonly string[])[]>();
  const depths = new Map<string, number>();
  const nodeDepths = new Map(graph.nodes.map((node) => [node.id, node.depth]));
  if (options.boundRequests)
    for (const alternative of graph.alternatives) {
      const key = stableKey(alternative.binding),
        depth = nodeDepths.get(alternative.target)!;
      depths.set(key, Math.min(depths.get(key) ?? depth, depth));
    }
  for (const demand of demands) {
    const binding = stableKey(demand.binding),
      orders = orderedPremises.get(binding) ?? new Set<string>();
    const shapes = demand.facts.map(factShape),
      key = stableKey(shapes);
    if (!orders.has(key)) readiness.set(binding, [...(readiness.get(binding) ?? []), shapes]);
    orders.add(key);
    orderedPremises.set(binding, orders);
  }
  if (options.boundRequests) {
    const arms = new Map<string, Map<string, (readonly string[])[]>>();
    for (const [key, alternatives] of readiness) {
      const byShapes = new Map<string, (readonly string[])[]>();
      for (const roles of alternatives) {
        const shapeKey = stableKey([...new Set(roles)].sort()),
          rows = byShapes.get(shapeKey) ?? [];
        rows.push(roles);
        byShapes.set(shapeKey, rows);
      }
      arms.set(key, byShapes);
    }
    // Open productions already specify the theorem and its complete ordered hypotheses.
    // Match established facts to those roles; forward enumeration grants no additional authority.
    return Object.freeze(
      registry.map((rule) => {
        const bindings = new Map(
          demands.filter((demand) => demand.binding.kind === rule.id).map((demand) => [stableKey(demand.binding), demand.binding]),
        );
        function* propose(view: RuleView, binding: RuleBinding, shapes?: readonly string[]): Iterable<RuleProposal> {
          const key = stableKey(binding);
          if (!bindings.has(key)) return;
          let byShape = view.byShape;
          if (!byShape) {
            const index = new Map<string, FactEntry[]>();
            for (const entry of view.facts) {
              if (!view.spend('index')) return;
              if (entry.key !== factKey(entry.claim)) return;
              const shape = factShape(entry.claim),
                values = index.get(shape) ?? [];
              values.push(entry);
              index.set(shape, values);
            }
            byShape = index;
          }
          // The agenda captures one AND arm. Its other OR arms have their own subscriptions.
          const alternatives = shapes ? (arms.get(key)?.get(stableKey(shapes)) ?? []) : (readiness.get(key) ?? []);
          for (const roles of alternatives) {
            if (!view.spend('domain')) return;
            const choices: (readonly FactEntry[])[] = [];
            for (const shape of roles) {
              if (!view.spend('selection')) return;
              choices.push(byShape.get(shape) ?? []);
            }
            function* match(at: number, premises: readonly FactEntry[]): Iterable<RuleProposal> {
              if (!view.spend('selector')) return;
              if (at === choices.length) {
                // Reject an inapplicable concrete theorem before enumerating its producer tuples.
                // This result grants no evidence: common admission and independent replay check the full bundle again.
                if (
                  typeof rule.check === 'function' &&
                  rule.check(
                    snapshot,
                    binding,
                    premises.map((entry) => entry.claim),
                  )
                )
                  yield { binding, premises: premises.map((entry) => entry.key) };
                return;
              }
              for (const entry of choices[at]) yield* match(at + 1, [...premises, entry]);
            }
            yield* match(0, []);
          }
        }
        const jobs = [...bindings].flatMap(([key, binding]) => {
          const sets = new Map(
            (readiness.get(key) ?? []).map((roles) => {
              const shapes = [...new Set(roles)].sort();
              return [stableKey(shapes), shapes] as const;
            }),
          );
          return [...sets]
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([, shapes]) => ({
              binding,
              shapes,
              goalDepth: depths.get(key) ?? graph.domain.expansionDepth + 1,
            }));
        });
        return {
          ...rule,
          deferredDiscovery: undefined,
          discovery: { kind: 'finite-demands' as const, demands: jobs, gated: options.gated, propose },
          *propose(view: RuleView) {
            for (const binding of bindings.values()) {
              if (!view.spend('queue')) return;
              yield* propose(view, binding);
            }
          },
        };
      }),
    );
  }
  const focused = focusRules(
    snapshot,
    demands,
    registry,
    registry.map((rule) => rule.id),
    { finiteOnly: true, gated: options.gated },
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
          ...(discovery.kind === 'finite-demands'
            ? {
                // One AND arm per finite job: a ready producer never waits for another OR arm's premises.
                // Subscriptions across these jobs still cover the union, so later concrete producers remain discoverable.
                demands: discovery.demands.flatMap((demand) => {
                  const alternatives = readiness.get(stableKey(demand.binding)) ?? [demand.shapes];
                  const sets = new Map(
                    alternatives.map((alternative) => {
                      const shapes = [...new Set(alternative)].sort();
                      return [stableKey(shapes), shapes] as const;
                    }),
                  );
                  return [...sets]
                    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                    .map(([, shapes]) => ({
                      ...demand,
                      shapes,
                    }));
                }),
              }
            : {}),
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
