/** Typed obligations lower to the original finite-demand agenda, never to established facts. */
import { immutable, stableKey } from '../claim/identity';
import { createInferenceWorkspace, type InferenceWorkspace } from '../claim/inferenceWorkspace';
import type { InferenceSupportRef } from '../claim/inferenceExtraction';
import { replay, searchLimits } from '../claim/replay';
import { createSearchJob } from '../claim/search';
import type { SchoolRenderPlan } from '../claim/schoolRenderPlanTypes';
import type {
  Claim,
  ClaimPattern,
  GoalProofPolicy,
  RuleBinding,
  RuleRegistry,
  SearchResult,
  SourceAuthority,
  RuleView,
} from '../claim/types';
import type { CompiledGoalGraph, GoalGraphAlternative } from './goalGraph';
import type { RuleDemand } from './demandTypes';
import { goalGraphRules } from './goalGraphRules';
import { completedGoalGraphOrigin, createGoalGraphSession, type GoalGraphSessionRequest } from './goalGraphSession';

export interface GoalHandle {
  readonly owner: object;
  readonly kind: 'goal';
  readonly index: number;
}
export interface BindingHandle {
  readonly owner: object;
  readonly kind: 'binding';
  readonly index: number;
}
export interface ObligationHandle {
  readonly owner: object;
  readonly kind: 'obligation';
  readonly index: number;
}
type Handle = GoalHandle | BindingHandle | ObligationHandle;
interface Obligation {
  readonly source: RuleDemand | GoalGraphAlternative;
  readonly premises: readonly GoalHandle[];
}
export interface OwnedGoalFrame {
  readonly planId: string;
  readonly registry: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly goalPolicy: GoalProofPolicy;
  readonly goal: (claim: Claim) => boolean;
}
export type ReadonlyCheckedSource = Pick<
  InferenceWorkspace,
  'snapshot' | 'context' | 'registry' | 'namespace' | 'facts' | 'edges' | 'authorized' | 'matches'
>;
export interface CheckedProgramRun {
  readonly source: ReadonlyCheckedSource;
  readonly result: SearchResult<SchoolRenderPlan>;
  readonly metadata: OwnedGoalFrame & {
    readonly grammar: 'complete';
    readonly domain: string;
    readonly publisher: CompiledGoalGraph['graph']['publisher'];
  };
  readonly trace: readonly { readonly binding: number; readonly premises: readonly string[] }[];
  readonly selectorCalls: readonly number[];
  readonly counters: Readonly<Record<string, number>>;
  producers(fact: number): readonly { readonly inference: number; readonly output: number }[];
  witness(fact: number): InferenceSupportRef | undefined;
}
const TABLE_LIMITS: Readonly<Record<string, number>> = Object.freeze({
  goals: 64,
  rows: 256,
  seeds: 32,
  links: 1024,
  bindings: 256,
  jobs: 256,
  resolutions: 32768,
  archiveFacts: 512,
  archiveEdges: 2048,
  archiveLinks: 8192,
});

/** Trusted source factories supply their actual callbacks here; no completed graph/workspace can be injected. */
export function createOwnedGoalProgramIssuer(request: GoalGraphSessionRequest, inputFrame: OwnedGoalFrame) {
  const frame = Object.freeze({
    ...inputFrame,
    goalPolicy: Object.freeze({ ...inputFrame.goalPolicy }),
    registry: Object.freeze(
      inputFrame.registry.map((rule) =>
        Object.freeze({
          ...rule,
          backwardKinds: rule.backwardKinds && immutable(rule.backwardKinds),
          boundDiscovery: rule.boundDiscovery && Object.freeze({ ...rule.boundDiscovery }),
          discovery:
            rule.discovery &&
            Object.freeze(
              rule.discovery.kind === 'finite-demands'
                ? { ...rule.discovery, demands: immutable(rule.discovery.demands) }
                : { ...rule.discovery, shapes: immutable(rule.discovery.shapes) },
            ),
        }),
      ),
    ),
  });
  const validate = frame.authority.validate,
    goalCorner = frame.authority.goalCorner;
  if (!validate(request.snapshot)) throw Error('Unadmitted owned goal source');
  const expected = request.factories.map((factory) => Object.freeze({ ...factory, configuration: immutable(factory.configuration) }));
  const session = createGoalGraphSession({ ...request, factories: expected });
  let completed = false;
  const acceptsOrigin = (compiled: CompiledGoalGraph): boolean => {
    const origin = completedGoalGraphOrigin(compiled);
    return (
      !!origin &&
      origin.session === session &&
      compiled.graph.enumeration === 'complete' &&
      origin.factories.length === expected.length &&
      origin.factories.every(
        (factory, i) =>
          factory.open === expected[i].open &&
          factory.configuration === expected[i].configuration &&
          factory.source.kind === expected[i].source.kind &&
          (factory.source.kind !== 'backward' ||
            (expected[i].source.kind === 'backward' && factory.source.callback === expected[i].source.callback)),
      ) &&
      compiled.registry.every((rule) => {
        const original = frame.registry.find((item) => item.id === rule.id);
        return (
          !!original &&
          rule.check === original.check &&
          rule.propose === original.propose &&
          rule.backward === original.backward &&
          rule.boundDiscovery?.propose === original.boundDiscovery?.propose &&
          rule.deferredDiscovery === original.deferredDiscovery &&
          stableKey([rule.cost, rule.revision, rule.print, rule.family, rule.chapter, rule.backwardKinds]) ===
            stableKey([original.cost, original.revision, original.print, original.family, original.chapter, original.backwardKinds])
        );
      })
    );
  };
  return Object.freeze({
    advance: () => session.advance(),
    diagnostics: () => session.diagnostics(),
    acceptsOrigin,
    complete() {
      if (completed) throw Error('Goal program issuer is complete');
      completed = true;
      const compiled = session.freeze('grounding-terminal');
      if (!acceptsOrigin(compiled)) throw Error('Goal program lacks its trusted completed origin');
      return own(compiled);
    },
  });

  function own(compiled: CompiledGoalGraph) {
    const graph = compiled.graph,
      owner = Object.freeze({}),
      authentic = new WeakSet<object>();
    const counts: Record<string, number> = {};
    const charge = (key: string, n = 1) => {
      const next = (counts[key] ?? 0) + n;
      if (next > TABLE_LIMITS[key]) throw Error(`Owned goal ${key} capacity`);
      counts[key] = next;
    };
    function handle<K extends Handle['kind']>(kind: K, index: number): Extract<Handle, { kind: K }> {
      const value = Object.freeze({ owner, kind, index });
      authentic.add(value);
      return value as Extract<Handle, { kind: K }>;
    }
    function guard<H extends Handle>(value: H, kind: H['kind']): H {
      charge('resolutions');
      if (!value || value.owner !== owner || value.kind !== kind || !authentic.has(value)) throw Error('Foreign owned goal handle');
      return value;
    }
    const goals: GoalHandle[] = [],
      goalIds = new Map<string, GoalHandle>();
    const bindings: BindingHandle[] = [],
      bindingValues: RuleBinding[] = [],
      bindingIds = new Map<string, BindingHandle>();
    const obligations: Obligation[] = [],
      byBinding: ObligationHandle[][] = [];
    for (const node of graph.nodes) {
      charge('goals');
      const h = handle('goal', goals.length);
      goals.push(h);
      goalIds.set(node.id, h);
    }
    const resolveGoals = (roles: readonly GoalHandle[]): readonly ClaimPattern[] =>
      Object.freeze(roles.map((h) => graph.nodes[guard(h, 'goal').index].goal));
    const append = (source: RuleDemand | GoalGraphAlternative, roles: readonly GoalHandle[]) => {
      const key = stableKey(source.binding);
      let binding = bindingIds.get(key);
      if (!binding) {
        charge('bindings');
        binding = handle('binding', bindings.length);
        bindings.push(binding);
        bindingValues.push(source.binding);
        bindingIds.set(key, binding);
        byBinding.push([]);
      }
      charge('links', roles.length);
      const h = handle('obligation', obligations.length);
      obligations.push(Object.freeze({ source, premises: Object.freeze([...roles]) }));
      byBinding[binding.index].push(h);
      resolveGoals(roles);
    };
    for (const seed of graph.seeds) {
      charge('seeds');
      append(
        seed,
        seed.facts.map((fact) => {
          const h = goalIds.get(`goal:${stableKey(fact)}`);
          if (!h) throw Error('Missing owned seed role');
          return h;
        }),
      );
    }
    for (const row of graph.alternatives) {
      charge('rows');
      append(
        row,
        row.premises.map((id) => {
          const h = goalIds.get(id);
          if (!h) throw Error('Missing owned row role');
          return h;
        }),
      );
    }
    const roots = Object.freeze(graph.roots.map((id) => goalIds.get(id)!));
    const validateBindings = (vector: readonly BindingHandle[]) => {
      if (vector.length !== bindings.length || new Set(vector.map((h) => guard(h, 'binding').index)).size !== bindings.length)
        throw Error('Incomplete owned job vector');
    };
    let acquired = false;
    return Object.freeze({
      metadata: Object.freeze({ domain: graph.domain.id, grammar: 'complete' as const, publisher: graph.publisher }),
      roots: () => roots,
      bindings: () => Object.freeze([...bindings]),
      obligations: (h: BindingHandle) => Object.freeze([...byBinding[guard(h, 'binding').index]]),
      describe: (h: ObligationHandle) => obligations[guard(h, 'obligation').index],
      resolveGoals,
      validateBindings,
      counters: () => Object.freeze({ ...counts }),
      acquire() {
        if (acquired) throw Error('Owned goal program already acquired');
        if (frame.authority.validate !== validate || frame.authority.goalCorner !== goalCorner)
          throw Error('Changed owned source authority');
        acquired = true;
        // All semantic input/membership reservations precede creation of the search job.
        counts.goalGraphRulesCalls = 1;
        counts.sourceProvenNestedFiniteFocusCalls = 1;
        const originalRules = goalGraphRules(compiled);
        const lowered: BindingHandle[] = [];
        const trace: { readonly binding: number; readonly premises: readonly string[] }[] = [];
        const selectorCalls: number[] = [];
        const rules = Object.freeze(
          originalRules.map((rule) => {
            const descriptor = rule.discovery;
            if (rule.deferredDiscovery || descriptor?.kind !== 'finite-demands') throw Error('Unsupported owned discovery descriptor');
            const jobs = descriptor.demands.map((demand) => {
              charge('jobs');
              const h = bindingIds.get(stableKey(demand.binding));
              if (!h) throw Error('Unowned finite job');
              lowered.push(h);
              return Object.freeze({ ...demand, binding: bindingValues[h.index] });
            });
            return Object.freeze({
              ...rule,
              discovery: Object.freeze({
                ...descriptor,
                demands: Object.freeze(jobs),
                *propose(view: RuleView, binding: RuleBinding) {
                  const h = bindingIds.get(stableKey(binding));
                  if (!h) throw Error('Unowned job binding');
                  const actual = bindingValues[guard(h, 'binding').index];
                  if (binding !== actual) throw Error('Substituted owned job binding');
                  // Each call already consumes one bounded resolution, including zero-yield selectors.
                  selectorCalls.push(h.index);
                  counts.selectorCalls = selectorCalls.length;
                  for (const proposal of descriptor.propose(view, actual)) {
                    trace.push(Object.freeze({ binding: h.index, premises: Object.freeze([...proposal.premises]) }));
                    yield proposal;
                  }
                },
              }),
            });
          }),
        );
        validateBindings(lowered);
        const limits = searchLimits({});
        let state: 'running' | 'terminal' | 'finished' | 'stopped' | 'failed' = 'running';
        let result: SearchResult<SchoolRenderPlan> | undefined,
          captured: InferenceWorkspace | undefined,
          resumes = 0;
        const workspace = createInferenceWorkspace(compiled.snapshot, graph.context, frame.registry, frame.authority);
        const job = createSearchJob({
          snapshot: compiled.snapshot,
          context: graph.context,
          authority: frame.authority,
          goalPolicy: frame.goalPolicy,
          rules,
          workspace,
          goal: frame.goal,
          limits,
          retainWorkspace: (value) => {
            captured = value;
          },
        });
        return Object.freeze({
          run(maxDispatches = 64) {
            if (state !== 'running') throw Error('Owned goal lease is terminal');
            if (frame.authority.validate !== validate || frame.authority.goalCorner !== goalCorner) {
              state = 'failed';
              throw Error('Changed owned source authority');
            }
            if (maxDispatches !== 64 || ++resumes > 4096) {
              state = 'stopped';
              throw Error('Owned goal driver capacity');
            }
            try {
              const value = job.resume(64);
              if (value) {
                result = value;
                state = 'terminal';
                return Object.freeze({ status: value.status, stats: value.stats });
              }
              return undefined;
            } catch (error) {
              state = 'failed';
              throw error;
            }
          },
          stop() {
            if (state !== 'running') throw Error('Owned goal lease is terminal');
            state = 'stopped';
          },
          finish(): CheckedProgramRun {
            if (state !== 'terminal') throw Error('Owned goal lease cannot finish');
            state = 'failed';
            if (!result || result.status !== 'proved' || result.stats.caps.length || !captured)
              throw Error('Owned goal search did not complete');
            if (frame.authority.validate !== validate || frame.authority.goalCorner !== goalCorner)
              throw Error('Changed owned source authority');
            const checked = replay(compiled.snapshot, result.candidate, result.store, frame.registry, limits, frame.authority, {
              context: graph.context,
              goalPolicy: frame.goalPolicy,
            });
            if (!checked.ok) throw Error(`Owned goal fresh replay failed: ${checked.error}`);
            const archive = captured;
            charge('archiveFacts', archive.facts.length);
            charge('archiveEdges', archive.edges.length);
            const producers = archive.facts.map((_fact, id) => {
              const refs = archive.producers(id);
              charge('archiveLinks', refs.length);
              return Object.freeze(refs.map((ref) => Object.freeze({ ...ref })));
            });
            const witnesses = archive.facts.map((_fact, id) => {
              const witness = archive.witness(id);
              if (witness) charge('archiveLinks');
              return witness;
            });
            const source: ReadonlyCheckedSource = Object.freeze({
              snapshot: archive.snapshot,
              context: archive.context,
              registry: archive.registry,
              namespace: archive.namespace,
              facts: archive.facts,
              edges: archive.edges,
              authorized: archive.authorized,
              matches: (s, c, r, a) => archive.matches(s, c, r, a),
            });
            state = 'finished';
            return Object.freeze({
              source,
              result: Object.freeze({ ...result }),
              metadata: Object.freeze({ ...frame, grammar: 'complete' as const, domain: graph.domain.id, publisher: graph.publisher }),
              trace: Object.freeze([...trace]),
              selectorCalls: Object.freeze([...selectorCalls]),
              counters: Object.freeze({ ...counts, resumes, freshReplays: 1 }),
              producers: (fact: number) => producers[fact] ?? Object.freeze([]),
              witness: (fact: number) => witnesses[fact],
            });
          },
        });
      },
    });
  }
}
