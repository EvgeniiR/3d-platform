import { createLiveInferenceExtraction } from './liveInferenceExtraction';
import type { InferenceGraph } from './inferenceExtraction';
/** Real-rule fixtures exercise the ordinary agenda and fresh original replay without a family formatter. */
import { factKey } from './identity';
import { solveOrdinaryFamily } from './ordinaryFamily';
import { SCHOOL_RENDER_POLICY } from './schoolRenderPolicy';
import type {
  Claim,
  ClaimPattern,
  GoalProofPolicy,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  SearchLimits,
  SourceAuthority,
} from './types';

let nextFixture = 0;
export function solveOrdinaryFixture(request: {
  readonly snapshot: ProofSnapshot;
  readonly rules: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly context: ProofContext;
  readonly root: ClaimPattern;
  readonly bindings?: readonly RuleBinding[];
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy?: GoalProofPolicy;
  readonly limits?: Partial<SearchLimits>;
}) {
  return solveOrdinaryFamily<Claim>({
    task: { owner: `original-rule-fixture:${++nextFixture}`, source: request.snapshot, context: request.context, goal: request.root },
    discoveryProducers: request.bindings
      ? [
          {
            id: 'original-fixture-seeds',
            *acquire() {
              for (const binding of request.bindings!)
                yield { kind: 'row' as const, obligation: { binding, premises: [], conditions: [] } };
            },
          },
        ]
      : undefined,
    rules: request.rules,
    authority: request.authority,
    limits: request.limits,
    goalPolicy: () =>
      request.goalPolicy ?? {
        id: 'original-rule-fixture',
        accept: (_snapshot, proof) => {
          const root = proof.applications.find((application) => application.id === proof.root.app)?.outputs[proof.root.output];
          return !!root && request.goal(root);
        },
      },
    renderPolicy: () => SCHOOL_RENDER_POLICY,
    readValue: (claim) => (request.goal(claim) ? claim : null),
    equalValues: (first, second) => factKey(first) === factKey(second),
    finalize: (_snapshot, proof, plan) => ({ proof, plan }),
    gaps: () => [],
  });
}

/** Closed checked graphs use the same bounded extractor as the resident ordinary session. */
export function* liveFixtureSupports(
  graph: InferenceGraph,
  roots: readonly number[],
  options: { readonly depth: number; readonly work?: number },
) {
  const cursor = createLiveInferenceExtraction(graph, () => roots, { depth: options.depth, limits: { work: options.work ?? 16_384 } });
  cursor.close();
  for (;;) {
    const next = cursor.advance(64);
    if (next.support) yield next.support;
    else if (next.status === 'exhausted') return;
    else if (next.status === 'resource')
      throw Error(`Ordinary fixture extraction reached its declared bounds: ${cursor.diagnostics().stats.caps.join(',')}`);
    else if (next.status === 'waiting') throw Error('A closed ordinary fixture still waits for new evidence');
  }
}
