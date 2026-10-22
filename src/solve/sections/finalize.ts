import { checkNativeBoxSectionProfile } from './nativeBoxSectionProfile';
import { auditNativeBoxSectionArtifact } from './nativeBoxSectionAudit';
import { NATIVE_BOX_SECTION_PROFILE, type SectionExplanationProfile } from './nativeBoxSectionExplanation';
/** Shared section formatting and publication; the stricter finite explanation profile is explicit opt-in. */
import { appLocale } from '../../i18n/locale';
import { lengthAnswer, rootValue } from '../../math/format';
import { ordinaryRenderPlan } from '../claim/competition';
import { immutable, stableKey } from '../claim/identity';
import type { PresentationRecord } from '../claim/presentationFinalize';
import type { SchoolRenderPlan } from '../claim/schoolRenderPlanTypes';
import type { ObjectivePlan, RenderedProof, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { presentPublicSolution } from '../publicPresentation';
import { withDistinctTitles } from '../restatedLines';
import type { Solution } from '../types';
import type { PreparedSectionTask } from './prepare';
import { presentSectionInTaskOrder } from './taskOrderPresentation';
import { renderSectionSolution } from './templates';

export type SectionFinalization = Omit<ReturnType<typeof renderSectionSolution>, 'rendered'> & {
  readonly rendered: RenderedProof;
  readonly presentation: 'task-order' | 'plain';
  readonly gaps: readonly string[];
  readonly derivation: PresentationRecord;
  readonly publish?: () => Solution;
};

export function createSectionFinalizer(
  task: PreparedSectionTask,
  registry: RuleRegistry,
  policy: RenderPolicy,
  explanationProfile?: SectionExplanationProfile,
) {
  if (explanationProfile !== undefined && explanationProfile !== NATIVE_BOX_SECTION_PROFILE)
    throw Error('Unknown section explanation profile');
  if (explanationProfile) task = immutable(task);
  const finalizations = new Map<string, SectionFinalization>();
  return (plan: ObjectivePlan, proof: ReplayedProof, renderPlan: SchoolRenderPlan): SectionFinalization => {
    if (explanationProfile) {
      const checked = checkNativeBoxSectionProfile(plan.snapshot, proof, registry);
      plan = { ...plan, snapshot: checked.snapshot };
      proof = checked.proof;
      if (
        stableKey(task.context) !== stableKey(proof.context) ||
        stableKey(task.question) !== stableKey({ kind: plan.snapshot.section!.kind, plane: plan.snapshot.section!.plane }) ||
        (task.input && stableKey(task.input.scene) !== stableKey(plan.snapshot.admission?.scene))
      )
        throw Error('Strict section request differs from its admitted source or context');
    }
    const key = stableKey([plan.id, plan.snapshot.id, proof.root, renderPlan, appLocale()]);
    const retained = finalizations.get(key);
    if (retained) return retained;

    const recipe = task.plans.find((item) => item.recipe.id === plan.id)!.recipe;
    const raw = renderSectionSolution(
      plan.snapshot,
      proof,
      registry,
      recipe,
      policy,
      ordinaryRenderPlan(renderPlan),
      {},
      explanationProfile,
    );
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    const candidate = {
      ...raw,
      planId: plan.id,
      snapshot: plan.snapshot,
      proof,
      renderPlan: explanationProfile ? raw.plan : ordinaryRenderPlan(renderPlan),
      ...(root.kind === 'section-kind' ? { kind: 'section-kind' as const, sectionKind: root.value } : { kind: 'section' as const }),
    };
    const presented = task.input ? presentSectionInTaskOrder(task.input, task, candidate, recipe.cycle, explanationProfile) : null;
    if (explanationProfile && task.input && !presented) throw Error('Strict section input does not name its proved contour');
    const named = presented ?? raw;
    const solution: Solution = {
      ...named.solution,
      argument: 'school',
      steps: withDistinctTitles(named.solution.steps),
    };
    const input = task.input;
    const publicationLocale = appLocale();
    const privateFrame = explanationProfile ? immutable({ solution, rendered: named.rendered, snapshot: plan.snapshot, proof }) : null;
    const finalized = {
      ...raw,
      solution,
      rendered: named.rendered,
      presentation: presented ? ('task-order' as const) : ('plain' as const),
      gaps: named.gaps,
      derivation: named.derivation,
      ...(input
        ? {
            publish: () => {
              if (explanationProfile && appLocale() !== publicationLocale) throw Error('Strict section publication locale changed');
              const published = presentPublicSolution(
                task.question.kind,
                input,
                {
                  ...(privateFrame?.solution ?? solution),
                  ...(root.kind === 'section-area-sq' ? { answerTex: `S = ${lengthAnswer(rootValue(root.value))}` } : {}),
                },
                true,
                true,
              );
              if (explanationProfile) {
                const audit = auditNativeBoxSectionArtifact({
                  snapshot: privateFrame!.snapshot,
                  proof: privateFrame!.proof,
                  solution: published,
                  rendered: privateFrame!.rendered,
                  locale: publicationLocale,
                });
                if (!audit.ok || !audit.strictComplete) throw Error(audit.ok ? 'Strict section explanation is incomplete' : audit.reason);
              }
              return explanationProfile ? immutable(published) : published;
            },
          }
        : {}),
    };
    finalizations.set(key, finalized);
    return finalized;
  };
}
