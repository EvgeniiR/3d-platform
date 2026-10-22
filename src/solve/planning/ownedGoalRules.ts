/** Typed request ownership around the original complete-program focus and selector guards. */
import { immutable, stableKey } from '../claim/identity';
import type { ClaimPattern, RuleBinding, RuleRegistry, RuleView } from '../claim/types';
import type { CompiledGoalGraph, GoalGraphAlternative } from './goalGraph';
import type { RuleDemand } from './demandTypes';
import { goalGraphRules } from './goalGraphRules';

export const OWNED_GOAL_LIMITS = Object.freeze({
  goals: 512,
  rows: 1024,
  seeds: 128,
  links: 8192,
  bindings: 1152,
  jobs: 1280,
  resolutions: 65536,
});
export class OwnedGoalStop extends Error {
  constructor(
    readonly phase: 'lowering' | 'execution',
    readonly counter: string,
    readonly counters?: Readonly<Record<string, number>>,
  ) {
    super(`Owned goal ${phase} stop: ${counter}`);
  }
}
interface Handle {
  readonly owner: object;
  readonly kind: 'goal' | 'binding' | 'obligation' | 'rule';
  readonly index: number;
}
interface Obligation {
  readonly source: RuleDemand | GoalGraphAlternative;
  readonly premises: readonly Handle[];
}
export interface OwnedGoalDiagnostics {
  readonly counters: Readonly<Record<string, number>>;
  readonly jobs: readonly {
    readonly id: number;
    readonly rule: string;
    readonly kind: 'binding' | 'whole-rule';
    readonly bindings: readonly number[];
  }[];
  readonly selectorCalls: readonly number[];
}

/** Authentication of the compiler/factories belongs to the source-specific caller, not this lowerer. */
export function ownCompleteGoalRules(compiled: CompiledGoalGraph) {
  if (compiled.graph.enumeration !== 'complete') throw new OwnedGoalStop('lowering', 'incomplete-grammar');
  const graph = compiled.graph,
    owner = Object.freeze({}),
    authentic = new WeakSet<object>();
  const counters: Record<string, number> = {};
  let running = false,
    acquired = false,
    stopped = false;
  function charge(key: keyof typeof OWNED_GOAL_LIMITS, n = 1) {
    const next = (counters[key] ?? 0) + n;
    if (next > OWNED_GOAL_LIMITS[key]) {
      stopped = true;
      throw new OwnedGoalStop(running ? 'execution' : 'lowering', key, Object.freeze({ ...counters }));
    }
    counters[key] = next;
  }
  function lookup<K, V>(map: ReadonlyMap<K, V>, key: K): V | undefined {
    charge('resolutions');
    counters.handleLookups = (counters.handleLookups ?? 0) + 1;
    return map.get(key);
  }
  function handle(kind: Handle['kind'], index: number): Handle {
    const h = Object.freeze({ owner, kind, index });
    authentic.add(h);
    return h;
  }
  function guard(h: Handle, kind: Handle['kind']) {
    charge('resolutions');
    counters.handleResolutions = (counters.handleResolutions ?? 0) + 1;
    if (stopped || h.owner !== owner || h.kind !== kind || !authentic.has(h))
      throw new OwnedGoalStop(running ? 'execution' : 'lowering', 'membership');
    return h.index;
  }
  const goals = new Map<string, Handle>(),
    goalValues: ClaimPattern[] = [];
  for (const node of graph.nodes) {
    charge('goals');
    goals.set(node.id, handle('goal', goalValues.length));
    goalValues.push(node.goal);
  }
  const bindings: RuleBinding[] = [],
    bindingHandles = new Map<string, Handle>();
  const obligations: Obligation[] = [],
    byBinding: Handle[][] = [];
  function append(source: RuleDemand | GoalGraphAlternative, premises: readonly Handle[]) {
    const key = stableKey(source.binding);
    let binding = lookup(bindingHandles, key);
    if (!binding) {
      charge('bindings');
      binding = handle('binding', bindings.length);
      bindings.push(source.binding);
      bindingHandles.set(key, binding);
      byBinding.push([]);
    }
    charge('links', premises.length);
    for (const h of premises) goalValues[guard(h, 'goal')];
    const h = handle('obligation', obligations.length);
    obligations.push(Object.freeze({ source, premises: Object.freeze([...premises]) }));
    byBinding[binding.index].push(h);
  }
  function goal(id: string): Handle {
    const h = lookup(goals, id);
    if (!h) throw new OwnedGoalStop('lowering', 'missing-goal');
    return h;
  }
  for (const seed of graph.seeds) {
    charge('seeds');
    append(
      seed,
      seed.facts.map((fact) => goal(`goal:${stableKey(fact)}`)),
    );
  }
  for (const row of graph.alternatives) {
    charge('rows');
    append(row, row.premises.map(goal));
  }
  for (const root of graph.roots) guard(goal(root), 'goal');
  // One original focus computes its full canonical hint frame and ordered-alternative retain guards.
  counters.goalGraphRulesCalls = 1;
  counters.finiteOnlyFocusCalls = 1;
  const original = goalGraphRules(compiled);
  const jobs: { id: number; rule: string; kind: 'binding' | 'whole-rule'; bindings: readonly number[] }[] = [];
  const calls: number[] = [],
    enrolled = new Set<number>();
  function reserve(rule: string, kind: 'binding' | 'whole-rule', members: readonly Handle[]) {
    charge('jobs');
    for (const h of members) {
      const index = guard(h, 'binding');
      enrolled.add(index);
      for (const role of byBinding[index]) guard(role, 'obligation');
    }
    const h = handle(kind === 'binding' ? 'binding' : 'rule', jobs.length);
    jobs.push(Object.freeze({ id: jobs.length, rule, kind, bindings: Object.freeze(members.map((h) => h.index)) }));
    return h;
  }
  function before(h: Handle) {
    if (!running || stopped) throw new OwnedGoalStop('execution', 'terminal');
    guard(h, h.kind);
    calls.push(h.index);
    counters.selectorCalls = calls.length;
  }
  const rules: RuleRegistry = Object.freeze(
    original.map((rule) => {
      const descriptor = rule.discovery;
      if (rule.deferredDiscovery || !descriptor) throw new OwnedGoalStop('lowering', 'unowned-discovery');
      if (descriptor.kind === 'finite-demands') {
        const members = new Map<RuleBinding, Handle>();
        const demands = descriptor.demands.map((demand) => {
          const binding = lookup(bindingHandles, stableKey(demand.binding));
          if (!binding || bindings[binding.index].kind !== rule.id) throw new OwnedGoalStop('lowering', 'missing-binding');
          const value = bindings[binding.index],
            job = reserve(rule.id, 'binding', [binding]);
          members.set(value, job);
          return Object.freeze({ ...demand, binding: value });
        });
        return Object.freeze({
          ...rule,
          propose() {
            throw new OwnedGoalStop('execution', 'unpaired-selector');
          },
          discovery: Object.freeze({
            ...descriptor,
            demands: Object.freeze(demands),
            propose(view: RuleView, binding: RuleBinding) {
              const h = lookup(members, binding);
              if (!h) throw new OwnedGoalStop('execution', 'substituted-binding');
              before(h);
              return descriptor.propose(view, binding);
            },
          }),
        });
      }
      const members = [...bindingHandles.values()].filter((h) => bindings[h.index].kind === rule.id);
      if (!members.length) throw new OwnedGoalStop('lowering', 'empty-union');
      const h = reserve(rule.id, 'whole-rule', members);
      return Object.freeze({
        ...rule,
        propose() {
          throw new OwnedGoalStop('execution', 'unpaired-selector');
        },
        discovery: Object.freeze({
          ...descriptor,
          propose(view: RuleView) {
            before(h);
            // The captured original descriptor retains its full hints, union and ordered-premise guard.
            return descriptor.propose ? descriptor.propose(view) : rule.propose(view);
          },
        }),
      });
    }),
  );
  if (enrolled.size !== bindings.length) throw new OwnedGoalStop('lowering', 'incomplete-job-vector');
  function diagnostics(): OwnedGoalDiagnostics {
    return immutable({ counters: { ...counters }, jobs, selectorCalls: calls });
  }
  return Object.freeze({
    acquire() {
      if (acquired || stopped) throw new OwnedGoalStop('execution', 'already-acquired');
      acquired = true;
      running = true;
      return rules;
    },
    close() {
      running = false;
    },
    diagnostics,
  });
}
