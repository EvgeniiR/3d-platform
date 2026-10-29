/** Shared section formatting/publication behind the old replay entry and the private native-program entry. */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { lengthAnswer, rootValue } from '../../math/format';
import { ordinaryRenderPlan } from '../claim/competition';
import { immutable, stableKey } from '../claim/identity';
import { retainedEvidence, type PresentationRecord } from '../claim/presentationFinalize';
import type { SchoolRenderPlan } from '../claim/schoolRenderPlanTypes';
import type { ObjectivePlan, ProofSnapshot, RenderedProof, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { presentPublicSolution } from '../publicPresentation';
import { withDistinctTitles } from '../restatedLines';
import type { Solution, SolveProofDiagnostics } from '../types';
import { auditNativeSectionRuleArtifact } from './nativeSectionRuleAudit';
import { isSectionExplanationProfile, type SectionExplanationProfile } from './sectionPublicationTypes';
import { checkNativeSectionProfile, checkNativeBoxSectionTaskFrame } from './nativeSectionProfile';
import { nativeSectionProgramView, type CheckedSectionProgram } from './nativeSectionProgram';
import {
  createNativeSectionPublicationMeter,
  type NativeSectionPublicationMeter,
  type NativeSectionPublicationOptions,
  type NativeSectionPublicationStats,
} from './nativeSectionPublicationBudget';
import { NativeSectionPublicationError, NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';
import type { PreparedSectionSource, PreparedSectionTask } from './prepare';
import { createSectionRenderPolicy } from './renderPolicy';
import { presentSectionInTaskOrder } from './taskOrderPresentation';
import { renderSectionSolution } from './templates';
import { constructedSectionProgramView, type CheckedConstructedSectionProgram } from './constructedSectionProgram';
import { NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE } from './nativeMidpointSectionFrame';
import { readNativeProgramQuantity } from './nativeProgramQuantity';
import type { NativeSectionRuleSourceContext } from './nativeSectionRuleSource';
import type { NativeSectionRulePlan } from './nativeSectionRuleRender';
import { sectionArgumentFrame } from './argumentSource';

export type { NativeSectionPublicationOptions } from './nativeSectionPublicationBudget';

export type SectionFinalization = Omit<ReturnType<typeof renderSectionSolution>, 'rendered'> & {
  readonly rendered: RenderedProof;
  readonly presentation: 'task-order' | 'plain';
  readonly gaps: readonly string[];
  readonly derivation: PresentationRecord;
  readonly publish?: () => Solution;
};

const nativeProgramReader = nativeSectionProgramView;
const constructedProgramReader = constructedSectionProgramView;
const nativeArtifactReader = auditNativeSectionRuleArtifact;
const nativeFormatter = renderSectionSolution;
const nativePublicTail = presentPublicSolution;
function assertNativePublicationCallbacks(): void {
  if (
    nativeSectionProgramView !== nativeProgramReader ||
    constructedSectionProgramView !== constructedProgramReader ||
    auditNativeSectionRuleArtifact !== nativeArtifactReader ||
    renderSectionSolution !== nativeFormatter ||
    presentPublicSolution !== nativePublicTail
  )
    throw new NativeSectionPublicationError('invalid', 'the native publication formatter, auditor or program reader changed');
}

/** Observation callbacks are ephemeral; preserve typed cancellation across the issuer's guarded callback wrapper. */
function readNativeProgramCurrent(
  program: CheckedSectionProgram | CheckedConstructedSectionProgram,
  checkpoint?: () => void,
  expectedLanguage?: 'acyclic-program-v1' | 'full-cooutput-ancestor-v1',
) {
  let interrupted = false,
    interruption: unknown;
  try {
    return (
      (expectedLanguage ? expectedLanguage === 'full-cooutput-ancestor-v1' : program.profile === 'checked-constructed-section-program-v1')
        ? constructedProgramReader
        : nativeProgramReader
    )(
      program as CheckedSectionProgram & CheckedConstructedSectionProgram,
      checkpoint
        ? {
            checkpoint() {
              try {
                checkpoint();
              } catch (error) {
                interrupted = true;
                interruption = error;
                throw error;
              }
            },
          }
        : undefined,
    );
  } catch (error) {
    if (interrupted) throw interruption;
    throw error;
  }
}

/** Pure family formatting. Only the two authenticated callers below reach this private body. */
function finishSection(
  task: PreparedSectionTask,
  registry: RuleRegistry,
  policy: RenderPolicy,
  plan: ObjectivePlan,
  proof: ReplayedProof,
  renderPlan: SchoolRenderPlan | undefined,
  explanationProfile?: SectionExplanationProfile,
  meter?: NativeSectionPublicationMeter,
  sourceContext?: NativeSectionRuleSourceContext,
): SectionFinalization {
  meter?.checkpoint();
  if (meter) assertNativePublicationCallbacks();
  const frame = sectionArgumentFrame(plan.snapshot, proof);
  if (isSectionExplanationProfile(explanationProfile) && task.input?.route !== undefined)
    throw new NativeSectionPublicationError('unsupported-schema', 'qualified routes require a consumed-method publication contract');
  const suppliedPlan = renderPlan && ordinaryRenderPlan(renderPlan);
  const raw = renderSectionSolution(
    plan.snapshot,
    proof,
    registry,
    frame,
    policy,
    suppliedPlan,
    {},
    explanationProfile,
    meter,
    sourceContext,
  );
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  const candidate = {
    ...raw,
    planId: plan.id,
    snapshot: plan.snapshot,
    proof,
    renderPlan: explanationProfile ? raw.plan : suppliedPlan!,
    ...(root.kind === 'section-kind' ? { kind: 'section-kind' as const, sectionKind: root.value } : { kind: 'section' as const }),
  };
  const presented = task.input
    ? presentSectionInTaskOrder(task.input, task, candidate, frame.cycle, explanationProfile, meter, sourceContext)
    : null;
  if (explanationProfile && task.input && !presented) throw Error('Strict section input does not name its proved contour');
  const named = presented ?? raw;
  const solution: Solution = {
    ...named.solution,
    argument: 'school',
    steps: withDistinctTitles(named.solution.steps),
    ...(!explanationProfile && root.kind === 'section-area-sq' ? { answerTex: `S = ${lengthAnswer(rootValue(root.value))}` } : {}),
  };
  const input = task.input;
  const publicationLocale = appLocale();
  const nativeAudit = explanationProfile
    ? auditNativeSectionRuleArtifact({
        profile: explanationProfile,
        snapshot: plan.snapshot,
        proof,
        solution,
        rendered: named.rendered,
        locale: publicationLocale,
        meter,
        sourceContext,
        rulePlan: 'kind' in named.plan && named.plan.kind === 'native-section-rule-plan' ? named.plan : undefined,
      })
    : undefined;
  if (nativeAudit && (!nativeAudit.ok || !nativeAudit.strictComplete))
    throw new NativeSectionPublicationError('invalid', nativeAudit.ok ? 'The native artifact is incomplete' : nativeAudit.reason);
  const observedDerivation = nativeAudit?.ok ? nativeAudit.derivation : named.derivation;
  if (!('semantics' in observedDerivation)) throw Error('Section publication has no independently verified mathematical semantics');
  let derivation: PresentationRecord = observedDerivation;
  const privateFrame = explanationProfile
    ? immutable({
        solution,
        rendered: named.rendered,
        snapshot: plan.snapshot,
        proof,
        rulePlan: isSectionExplanationProfile(explanationProfile) ? named.plan : undefined,
      })
    : null;
  return {
    ...raw,
    plan: isSectionExplanationProfile(explanationProfile) ? named.plan : raw.plan,
    solution,
    rendered: named.rendered,
    presentation: presented ? 'task-order' : 'plain',
    get gaps() {
      return derivation.gaps;
    },
    get derivation() {
      return derivation;
    },
    ...(input
      ? {
          publish: () => {
            meter?.checkpoint();
            if (meter) assertNativePublicationCallbacks();
            if (explanationProfile && appLocale() !== publicationLocale) throw Error('Strict section publication locale changed');
            const published = presentPublicSolution(
              task.question.kind,
              input,
              {
                ...(privateFrame?.solution ?? solution),
                ...(root.kind === 'section-area-sq'
                  ? {
                      answerTex:
                        'S = ' +
                        (isSectionExplanationProfile(explanationProfile) ? rootValue(root.value).tex : lengthAnswer(rootValue(root.value))),
                    }
                  : {}),
              },
              true,
              true,
            );
            if (explanationProfile) {
              if (meter) assertNativePublicationCallbacks();
              const audit = auditNativeSectionRuleArtifact({
                profile: explanationProfile,
                snapshot: privateFrame!.snapshot,
                proof: privateFrame!.proof,
                solution: published,
                rendered: privateFrame!.rendered,
                rulePlan:
                  privateFrame!.rulePlan && 'kind' in privateFrame!.rulePlan && privateFrame!.rulePlan.kind === 'native-section-rule-plan'
                    ? privateFrame!.rulePlan
                    : undefined,
                sourceContext,
                quantityContext: (() => {
                  const quantity = readNativeProgramQuantity(input.scale);
                  if (quantity.status !== 'ready') throw new NativeSectionPublicationError('unsupported-schema', quantity.reason);
                  return { quantity, sourcePoints: input.allPoints ?? [] };
                })(),
                locale: publicationLocale,
                meter,
              });
              if (!audit.ok || !audit.strictComplete)
                throw new NativeSectionPublicationError('invalid', audit.ok ? 'the strict section artifact is incomplete' : audit.reason);
              derivation = audit.derivation;
            }
            meter?.checkpoint();
            if (meter) assertNativePublicationCallbacks();
            return explanationProfile ? immutable(published) : published;
          },
        }
      : {}),
  };
}

/** Existing entry: every strict call still performs its own fresh replay under the original language. */
export function createSectionFinalizer(
  task: PreparedSectionTask,
  registry: RuleRegistry,
  policy: RenderPolicy,
  explanationProfile?: SectionExplanationProfile,
) {
  if (explanationProfile !== undefined && !isSectionExplanationProfile(explanationProfile))
    throw Error('Unknown section explanation profile');
  if (explanationProfile) task = immutable(task);
  const finalizations = new Map<string, SectionFinalization>();
  return (plan: ObjectivePlan, proof: ReplayedProof, renderPlan: SchoolRenderPlan): SectionFinalization => {
    if (explanationProfile) {
      const checked = checkNativeSectionProfile(plan.snapshot, proof, registry, explanationProfile);
      plan = { ...plan, snapshot: checked.snapshot };
      proof = checked.proof;
      if (isSectionExplanationProfile(explanationProfile)) checkNativeBoxSectionTaskFrame(task, plan, proof);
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
    const effectivePolicy =
      explanationProfile || task.plans.some((prepared) => prepared.snapshot === plan.snapshot)
        ? policy
        : createSectionRenderPolicy([plan.snapshot]);
    const finalized = finishSection(task, registry, effectivePolicy, plan, proof, renderPlan, explanationProfile);
    finalizations.set(key, finalized);
    return finalized;
  };
}

/** Fresh selected arguments use the same family naming and public tail without discovery or plan lookup. */
export function publishSectionSemanticArgument(
  source: PreparedSectionSource,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  plan: RenderPlan,
  registry: RuleRegistry,
  input: import('../types').SolveInput,
): SectionFinalization {
  const frame = sectionArgumentFrame(snapshot, proof);
  if (stableKey(frame.question) !== stableKey(source.question) || stableKey(proof.context) !== stableKey(source.context))
    throw Error('Section publication differs from its original question');
  const task: PreparedSectionTask = {
    status: 'ready',
    input,
    question: source.question,
    context: source.context,
    capability: source.capability,
    plans: [],
  };
  return finishSection(
    task,
    registry,
    createSectionRenderPolicy([snapshot]),
    { id: 'ordinary.section.semantic-v1', snapshot },
    proof,
    plan,
  );
}

declare const publicationBrand: unique symbol;
export interface NativeSectionPublication {
  readonly [publicationBrand]: true;
  readonly profile: 'checked-native-section-publication-v1';
}
export interface NativeSectionPublicationView {
  readonly program: CheckedSectionProgram;
  readonly locale: AppLocale;
  readonly language: 'acyclic-program-v1';
  readonly explanationProfile: typeof NATIVE_SECTION_RULE_PROFILE;
  /** Exact private display plan used for this publication, before public decoration. */
  readonly renderPlan: NativeSectionRulePlan;
  readonly solution: Solution;
  readonly evidence: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }> & {
    readonly replayLanguage: 'acyclic-program-v1';
    readonly explanationProfile: typeof NATIVE_SECTION_RULE_PROFILE;
  };
}
export type NativeSectionPublicationResult =
  | { readonly status: 'published'; readonly publication: NativeSectionPublication; readonly stats: NativeSectionPublicationStats }
  | { readonly status: 'unsupported-schema' | 'incomplete'; readonly reason: string; readonly stats: NativeSectionPublicationStats };
declare const constructedPublicationBrand: unique symbol;
export interface ConstructedSectionPublication {
  readonly [constructedPublicationBrand]: true;
  readonly profile: 'checked-constructed-section-publication-v1';
}
export interface ConstructedSectionPublicationView extends Omit<NativeSectionPublicationView, 'program' | 'language' | 'evidence'> {
  readonly program: CheckedConstructedSectionProgram;
  readonly language: 'full-cooutput-ancestor-v1';
  readonly evidence: Omit<NativeSectionPublicationView['evidence'], 'replayLanguage'> & {
    readonly replayLanguage: 'full-cooutput-ancestor-v1';
  };
}
export type ConstructedSectionPublicationResult =
  | { readonly status: 'published'; readonly publication: ConstructedSectionPublication; readonly stats: NativeSectionPublicationStats }
  | Exclude<NativeSectionPublicationResult, { status: 'published' }>;
const constructedPublications = new WeakMap<ConstructedSectionPublication, ConstructedSectionPublicationView>();
const publications = new WeakMap<NativeSectionPublication, NativeSectionPublicationView>();

/** A new authenticated caller, sharing the exact same formatter, public tail and final-artifact audit. */
export function publishNativeSectionProgram(
  program: CheckedSectionProgram,
  options: NativeSectionPublicationOptions = {},
): NativeSectionPublicationResult {
  return publishSectionProgram(program, options, 'acyclic-program-v1') as NativeSectionPublicationResult;
}
/** Named constructed entry retains the original ancestor replay language and receipt lifetime. */
export function publishConstructedSectionProgram(
  program: CheckedConstructedSectionProgram,
  options: NativeSectionPublicationOptions = {},
): ConstructedSectionPublicationResult {
  return publishSectionProgram(program, options, 'full-cooutput-ancestor-v1') as ConstructedSectionPublicationResult;
}
function publishSectionProgram(
  program: CheckedSectionProgram | CheckedConstructedSectionProgram,
  options: NativeSectionPublicationOptions,
  expectedLanguage: 'acyclic-program-v1' | 'full-cooutput-ancestor-v1',
): NativeSectionPublicationResult | ConstructedSectionPublicationResult {
  const meter = createNativeSectionPublicationMeter(options);
  try {
    meter.checkpoint();
    assertNativePublicationCallbacks();
    const frame = readNativeProgramCurrent(program, meter.checkpoint, expectedLanguage);
    meter.checkpoint();
    const locale = appLocale();
    const finalized = finishSection(
      frame.task,
      frame.registry,
      createSectionRenderPolicy([frame.snapshot]),
      frame.plan,
      frame.proof,
      undefined,
      NATIVE_SECTION_RULE_PROFILE,
      meter,
      frame.language === 'full-cooutput-ancestor-v1'
        ? { sourceProfile: NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE, task: frame.task }
        : undefined,
    );
    if (!finalized.publish) throw new NativeSectionPublicationError('invalid', 'the admitted program has no current publication frame');
    const renderPlan = finalized.plan;
    if (!('kind' in renderPlan) || renderPlan.kind !== 'native-section-rule-plan')
      throw new NativeSectionPublicationError('invalid', 'the publication has no active-port display plan');
    const solution = finalized.publish();
    meter.artifact(stableKey(solution));
    const retainedPlan = immutable(renderPlan);
    meter.artifact(stableKey(retainedPlan));
    const evidence = immutable({
      ...retainedEvidence(frame.proof, finalized.rendered, frame.snapshot, finalized.derivation),
      replayLanguage: frame.language,
      explanationProfile: NATIVE_SECTION_RULE_PROFILE,
    });
    const beforePayload = meter.stats();
    let payloadBytes = 0,
      payload = '';
    for (let attempt = 0; attempt < 16; attempt++) {
      payload = stableKey({
        locale,
        language: frame.language,
        explanationProfile: NATIVE_SECTION_RULE_PROFILE,
        evidence,
        stats: { ...beforePayload, artifactBytes: beforePayload.artifactBytes + payloadBytes },
      });
      const bytes = new TextEncoder().encode(payload).byteLength;
      if (bytes === payloadBytes) break;
      payloadBytes = bytes;
      if (attempt === 15) throw new NativeSectionPublicationError('invalid', 'publication byte accounting did not stabilize');
    }
    meter.artifact(payload);
    // All external accounting callbacks precede the last complete source and publication callback checks.
    assertNativePublicationCallbacks();
    readNativeProgramCurrent(program, meter.checkpoint, expectedLanguage);
    assertNativePublicationCallbacks();
    if (appLocale() !== locale) throw new NativeSectionPublicationError('invalid', 'the publication locale changed during formatting');
    const view = Object.freeze({
      program,
      locale,
      language: frame.language,
      explanationProfile: NATIVE_SECTION_RULE_PROFILE,
      renderPlan: retainedPlan,
      solution,
      evidence,
    });
    if (frame.language === 'full-cooutput-ancestor-v1') {
      const publication = Object.freeze({ profile: 'checked-constructed-section-publication-v1' }) as ConstructedSectionPublication;
      constructedPublications.set(publication, view as ConstructedSectionPublicationView);
      return { status: 'published', publication, stats: meter.stats() };
    }
    const publication = Object.freeze({ profile: 'checked-native-section-publication-v1' }) as NativeSectionPublication;
    publications.set(publication, view as NativeSectionPublicationView);
    return { status: 'published', publication, stats: meter.stats() };
  } catch (error) {
    if (error instanceof NativeSectionPublicationError && error.kind !== 'invalid')
      return { status: error.kind, reason: error.message, stats: meter.stats() };
    throw error;
  }
}

/** Reauthentication accepts a fresh observation checkpoint, never the expired callback of the issuing job. */
export function nativeSectionPublicationView(
  publication: NativeSectionPublication,
  options: Pick<NativeSectionPublicationOptions, 'checkpoint'> = {},
): NativeSectionPublicationView {
  const view = publications.get(publication);
  if (!view) throw Error('Unknown checked native section publication');
  assertNativePublicationCallbacks();
  readNativeProgramCurrent(
    view.program,
    options.checkpoint
      ? () => {
          if (!options.checkpoint!()) throw new NativeSectionPublicationError('incomplete', 'the current publication observation stopped');
          assertNativePublicationCallbacks();
        }
      : undefined,
  );
  if (appLocale() !== view.locale) throw Error('Checked native section publication locale changed');
  return view;
}

/** A copied or native receipt never acquires constructed publication authority. */
export function constructedSectionPublicationView(
  publication: ConstructedSectionPublication,
  options: Pick<NativeSectionPublicationOptions, 'checkpoint'> = {},
): ConstructedSectionPublicationView {
  const view = constructedPublications.get(publication);
  if (!view) throw Error('Unknown checked constructed section publication');
  assertNativePublicationCallbacks();
  readNativeProgramCurrent(
    view.program,
    options.checkpoint
      ? () => {
          if (!options.checkpoint!()) throw new NativeSectionPublicationError('incomplete', 'the current publication observation stopped');
          assertNativePublicationCallbacks();
        }
      : undefined,
  );
  if (appLocale() !== view.locale) throw Error('Checked constructed section publication locale changed');
  return view;
}
