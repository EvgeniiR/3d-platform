/** One bounded competition with original body authority and a request-bound semantic root. */
import { radEq } from '../../math/rad';
import type { CompetitionCertificate, CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import type { Solution } from '../types';
import { partConfiguration, partSourceAuthority } from './authority';
import { preparePartSource } from './prepare';
import { PART_RULES } from './registry';
import { createPartRenderPolicy } from './renderPolicy';
import { faceCentreTailProducer } from './faceCentreTail';
import { nativeFaceAreaProducer } from './nativeFaceAreas';
import { renderPartSolution } from './templates';
import { requestedPartValue } from './value';
import {
  type PartKind,
  type PartPreparation,
  type PartQuestion,
  type PartSolveInput,
  type PartValue,
  type PreparedPartSource,
} from './types';
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import { partGoalPattern } from './discovery';
import { partQuestionMathematics } from '../rules/partRoles';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
export { requestedPartValue } from './value';

export interface PartSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
}
export type PartOutcome = (
  | Exclude<PartPreparation, PreparedPartSource>
  | Exclude<CompetitionResult<PartValue>, { status: 'proved' }>
  | (CompetitionCertificate<PartValue> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly solution: Solution;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PartValue> & { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string })
) & { readonly ordinary?: import('../claim/ordinaryFamily').OrdinaryFamilyDiagnostics };

export function partGoalPolicy(snapshot: ProofSnapshot, question: PartQuestion): GoalProofPolicy {
  const target = immutable(question),
    id = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `parts-root:${stableKey({ id, target: partQuestionMathematics(target) })}`,
    accept(candidate, proof) {
      if (candidate.id !== id || proof.snapshot !== id || proof.context.method !== 'synthetic') return false;
      const configuration = partConfiguration(candidate, target),
        root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      if (
        !configuration ||
        !root ||
        root.snapshot !== id ||
        !claim ||
        proof.root.fact !== factKey(claim) ||
        !requestedPartValue(target, claim)
      )
        return false;
      // The requested claim carries body membership and ordered operands. Every volume rule
      // checks its own independent dimensions or partition premises during replay; a second
      // root-rule or partition-script whitelist would reject alternative valid arguments.
      return true;
    },
  });
}
const SURFACE_GOALS = 24;
export function solvePartVolume(kind: PartKind, input: PartSolveInput, options: PartSolveOptions = {}): PartOutcome {
  const task = preparePartSource(kind, input);
  return task.status === 'ready' ? solvePreparedPartSource(task, options) : task;
}
/** Production selected-body solving owns one authenticated source and an open theorem language. */
export function solvePreparedPartSource(task: PreparedPartSource, options: PartSolveOptions = {}): PartOutcome {
  const registry = options.rules ?? PART_RULES;
  const searched = solveOrdinaryFamily<PartValue>({
    task: {
      owner: 'ordinary.selected-body.acyclic-v1',
      source: task.snapshot,
      context: task.context,
      goal: partGoalPattern(task.question, task.configuration),
    },
    rules: registry,
    authority: partSourceAuthority(task.question),
    goalPolicy: (snapshot) => partGoalPolicy(snapshot, task.question),
    renderPolicy: (snapshot) => createPartRenderPolicy([snapshot]),
    stableChecks: [
      ...ordinarySourceChecks(registry),
      ...PART_RULES.filter(
        (rule) =>
          (rule.id === 'volume.pyramid-whole' || rule.id === 'volume.pyramid-cut' || rule.id === 'structure.box-centre-frame') &&
          registry.some((current) => current.id === rule.id && current.check === rule.check),
      ).map((rule) => rule.check),
    ],
    discoveryProducers: [faceCentreTailProducer, nativeFaceAreaProducer],
    teaching: { domain: 'selected-volume' },
    limits: {
      ...options.limits,
      auxiliaries: Math.min(options.limits?.auxiliaries ?? 3, 3),
      goalCorners: 0,
      ...(task.question.kind === 'solid-surface-area' ? { goals: Math.min(options.limits?.goals ?? SURFACE_GOALS, SURFACE_GOALS) } : {}),
    },
    readValue: (claim) => requestedPartValue(task.question, claim),
    equalValues: (a, b) =>
      'squared' in a && 'squared' in b
        ? radEq(a.squared, b.squared)
        : 'ratio' in a && 'ratio' in b
          ? radEq(a.ratio, b.ratio)
          : 'terms' in a && 'terms' in b
            ? stableKey(a.terms) === stableKey(b.terms)
            : 'family' in a && 'family' in b && a.family === b.family && a.n === b.n,
    finalize: (snapshot, proof, plan) =>
      finalizePresentation(
        renderPartSolution(snapshot, proof, registry, task.question, createPartRenderPolicy([snapshot]), plan),
        proof,
        snapshot,
      ),
    gaps: presentationGaps,
  });
  if (searched.status !== 'proved') return searched;
  try {
    const result = searched.finalized as Finalized<ReturnType<typeof renderPartSolution>>;
    return {
      ...searched,
      finish: 'semantic-proof',
      solution: result.solution,
      rendered: result.rendered,
      derivation: result.derivation,
      proofBlocks: result.plan.blocks.length,
      visibleSteps: result.solution.steps.length,
    };
  } catch (error) {
    return { ...searched, status: 'render-error', reason: 'presentation', error: error instanceof Error ? error.message : String(error) };
  }
}
