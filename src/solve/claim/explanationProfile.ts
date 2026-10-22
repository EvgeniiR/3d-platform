/** Opt-in admission and authenticated rendering; no solver default, ranking or fallback policy changes. */
import { definitionBox } from '../rules/definitionBoxPrism';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { metricPythagorasConverse } from '../rules/elementaryMetric';
import { incidenceDefinition, incidenceLineInPlane, perpendicularTwoDirections } from '../rules/pilotIncidence';
import { distancePerpendicular, metricPythagoras } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { EXPLANATION_PROFILE } from './explanationProfileObligations';
import { renderCheckedExplanationProfile, type ExplanationProfileArtifact } from './explanationProfileRender';
import { canonicalLine, immutable, stableKey } from './identity';
import { replay } from './replay';
import { prepareSchoolPresentation, schoolPresentationGraph } from './schoolPresentation';
import { buildGraphRenderPlan, validateGraphRenderPlan } from './renderGraph';
import type { GraphRenderPlan, RenderGraph } from './renderGraphTypes';
import type { CheckedSchoolPresentation, SchoolPresentationNode } from './schoolPresentationTypes';
import type { ApplicationStore, Candidate, ClaimPattern, ProofContext, ProofSnapshot, RuleRegistry } from './types';

export const EXPLANATION_PROFILE_RULES: RuleRegistry = Object.freeze([
  sourceAdmit,
  definitionBox,
  incidenceDefinition,
  incidenceLineInPlane,
  perpendicularTwoDirections,
  metricPythagorasConverse,
  metricPythagoras,
  distancePerpendicular,
]);
export interface ExplanationProfileRequest {
  readonly snapshot: ProofSnapshot;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly context: ProofContext;
  readonly goal: Extract<ClaimPattern, { kind: 'length-sq' | 'distance-sq' }>;
}
export type ExplanationProfilePresentationView = Omit<CheckedSchoolPresentation, 'kind'> & {
  readonly kind: 'explanation-profile-diagnostics';
};
export interface AdmittedExplanationProfile {
  readonly ok: true;
  readonly profile: typeof EXPLANATION_PROFILE;
  /** Detached diagnostic maps and owned immutable values; this view carries no checker identity. */
  readonly presentation: ExplanationProfilePresentationView;
  /** Mathematical admission does not attest to any final printer or optimality result. */
  readonly publication: 'independent-final-artifact-check-required';
}
export type ExplanationProfileAdmission =
  | AdmittedExplanationProfile
  | {
      readonly ok: false;
      /** Candidate admission failure is never an exhausted/no-proof search result. */
      readonly status: 'not-admitted' | 'inconclusive';
      readonly stage: 'replay' | 'profile';
      readonly reason: string;
    };
interface ExplanationProfileFrame {
  readonly request: ExplanationProfileRequest;
  readonly checked: CheckedSchoolPresentation;
  readonly graph: RenderGraph<SchoolPresentationNode>;
  readonly plan: GraphRenderPlan<SchoolPresentationNode>;
}
const admissions = new WeakMap<AdmittedExplanationProfile, ExplanationProfileFrame>();

/** Copy each map once at admission; only owned immutable plain values cross the private boundary. */
function presentationView(checked: CheckedSchoolPresentation): ExplanationProfilePresentationView {
  const { owners, metadata, scalars, symbols, aliases, results, coverage, completion, introductions, signatures, ...data } = checked;
  const detached = <V>(entries: ReadonlyMap<string, V>): ReadonlyMap<string, V> =>
    new Map([...entries].map(([key, value]) => [key, immutable(value)] as const));
  return Object.freeze({
    ...immutable({ ...data, kind: 'explanation-profile-diagnostics' as const }),
    owners: detached(owners),
    metadata: detached(metadata),
    scalars: detached(scalars),
    symbols: detached(symbols),
    aliases: detached(aliases),
    results: detached(results),
    coverage: detached(coverage),
    completion: detached(completion),
    introductions: detached(introductions),
    signatures: detached(signatures),
  });
}

function retainedFrame(admission: AdmittedExplanationProfile): ExplanationProfileFrame {
  const frame = admissions.get(admission);
  if (!frame) throw Error('Explanation profile: admission has not been checked');
  return frame;
}

/** Always replay original source authority, method and curriculum with the existing primitive rules. */
export function admitExplanationProfile(requestInput: ExplanationProfileRequest): ExplanationProfileAdmission {
  const request = immutable(requestInput);
  const checked = replay(
    request.snapshot,
    request.candidate,
    request.store,
    EXPLANATION_PROFILE_RULES,
    {
      applications: 32,
      depth: 32,
      auxiliaries: 0,
      replayOperations: 32768,
    },
    FIGURE_AUTHORITY,
    { context: request.context },
  );
  if (!checked.ok) {
    const limited = new Set([
      'Replay operation budget',
      'Replay depth budget',
      'Replay input budget',
      'Application arity budget',
      'Goal corner budget',
      'Auxiliary point budget',
    ]).has(checked.error);
    return { ok: false, status: limited ? 'inconclusive' : 'not-admitted', stage: 'replay', reason: checked.error };
  }
  try {
    const proof = checked.proof;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    const actual =
      root.kind === 'length-sq'
        ? { kind: root.kind, segment: canonicalLine(root.segment) }
        : root.kind === 'distance-sq'
          ? { kind: root.kind, point: root.point, plane: root.plane }
          : null;
    const goal = request.goal.kind === 'length-sq' ? { ...request.goal, segment: canonicalLine(request.goal.segment) } : request.goal;
    if (stableKey(actual) !== stableKey(goal)) throw Error('Explanation profile: original goal mismatch');
    const presentation = prepareSchoolPresentation(
      request.snapshot,
      proof,
      EXPLANATION_PROFILE_RULES,
      'canonical',
      [],
      EXPLANATION_PROFILE,
    );
    const graph = schoolPresentationGraph(presentation);
    const plan = buildGraphRenderPlan(graph, { anchors: new Set(graph.order) });
    validateGraphRenderPlan(graph, plan);
    const result: AdmittedExplanationProfile = Object.freeze({
      ok: true,
      profile: EXPLANATION_PROFILE,
      presentation: presentationView(presentation),
      publication: 'independent-final-artifact-check-required',
    });
    admissions.set(result, Object.freeze({ request, checked: presentation, graph, plan }));
    return result;
  } catch (error) {
    return { ok: false, status: 'not-admitted', stage: 'profile', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** A copied semantic record is not an admission certificate. */
export function explanationProfileRequest(admission: AdmittedExplanationProfile): ExplanationProfileRequest {
  return retainedFrame(admission).request;
}

/** Rendering consumes the private authenticated frame, never the mutable diagnostic map containers. */
export function renderExplanationProfile(admission: AdmittedExplanationProfile): ExplanationProfileArtifact {
  const frame = retainedFrame(admission);
  return renderCheckedExplanationProfile(frame.request.snapshot, frame.checked, frame.graph, frame.plan);
}
