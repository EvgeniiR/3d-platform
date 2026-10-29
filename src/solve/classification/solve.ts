/** Source-authenticated cube face-centre classification, with open theorem discovery and semantic publication. */
import { boxCentreFrame } from '../rules/faceCentreBodies';
import { vEq } from '../../math/vec3';
import { factKey, immutable, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { Claim, GoalProofPolicy, ProofSnapshot, RuleRegistry, SearchLimits, SourceAuthority } from '../claim/types';
import { finalizePresentation, presentationGaps, type Finalized } from '../claim/presentationFinalize';
import { solveOrdinaryFamily, ordinarySourceChecks, type OrdinaryFamilyTask } from '../claim/ordinaryFamily';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { requestedPartBody } from '../parts/authority';
import { checkedFigureSource, createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import type { SolveInput } from '../types';
import { CLASSIFICATION_RULES, cubeCentreBody } from './rules';
import { classificationRenderPolicy, renderClassificationFromProof } from './templates';

export interface ClassificationTarget {
  readonly kind: 'polyhedron-kind';
  readonly body: string;
  readonly vertices: readonly string[];
}
export const CLASSIFICATION_OWNER = 'ordinary.classification.v1';
export const CLASSIFICATION_REGISTRY: RuleRegistry = [sourceAdmit, constructionMidpoint, boxCentreFrame, ...CLASSIFICATION_RULES];
/** Admission establishes givens and the selected body, without choosing a helper, theorem sequence or render plan. */
export function prepareClassificationSource(input: SolveInput) {
  const fail = (reason: string) => ({ status: 'outside-framework' as const, reason });
  if (input.method !== 'synthetic' || input.route) return fail('method');
  if (!input.scene || input.surfaceError || Object.keys(input.unresolved ?? {}).length || Object.values(input.slots).some((p) => p.length))
    return fail('definitions');
  const scene = structuredClone(input.scene),
    figure = checkedFigureSource(scene),
    id = input.targetSlots?.body ?? input.targets?.['polyhedron-kind'];
  if (!figure || !id || id === 'figure') return fail('target');
  const body = requestedPartBody(scene, id, figure);
  if (!body || body.vertices.length !== 6) return fail('target');
  const native = figure.kind === 'box' ? [...figure.bottom, ...figure.top] : [];
  const selected = [...native, ...body.vertices];
  const initial = createFigureSnapshot(scene, selected, {}, {}, 'definition-arena-v1');
  const configuration = initial && cubeCentreBody(initial, body.vertices);
  if (!initial || !configuration) return fail('configuration');
  const source = ordinaryConstructorFrame(declareMetricSourcePlanes(initial));
  if (!source) return fail('definitions');
  if (
    input.allPoints &&
    (new Set(input.allPoints.map((p) => p.id)).size !== input.allPoints.length ||
      Object.entries(source.points).some(
        ([point, p]) =>
          p.origin === 'given' && !input.allPoints!.some((q) => q.id === point && vEq(q.position, resolvePoint(source, point)!)),
      ))
  )
    return fail('point-mismatch');
  if (
    input.polyhedra &&
    (input.polyhedra.filter((p) => p.id === id).length !== 1 ||
      !input.polyhedra.some((p) => p.id === id && !p.error && stableKey([...p.refs].sort()) === stableKey(body.vertices)))
  )
    return fail('definitions');
  const target: ClassificationTarget = { kind: 'polyhedron-kind', body: id, vertices: body.vertices };
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'polyhedra',
    method: 'synthetic',
    allowBeyondSyllabus: false,
  });
  const ordinary: OrdinaryFamilyTask = {
    owner: CLASSIFICATION_OWNER,
    source,
    context,
    question: target,
    goal: { kind: 'polyhedron-kind', vertices: target.vertices, value: 'regular-octahedron' },
  };
  return immutable({ status: 'ready' as const, source, snapshot: source, configuration, target, context, ordinary });
}
/** Compatibility import name; it performs source admission only. */
export const prepareClassification = prepareClassificationSource;
const authorities = new Map<string, SourceAuthority>();
export function classificationAuthority(target: ClassificationTarget): SourceAuthority {
  const frozen = immutable(target),
    key = stableKey(frozen),
    known = authorities.get(key);
  if (known) {
    authorities.delete(key);
    authorities.set(key, known);
    return known;
  }
  const authority = Object.freeze({
    validate(snapshot: ProofSnapshot) {
      if (!FIGURE_AUTHORITY.validate(snapshot) || !snapshot.admission || frozen.kind !== 'polyhedron-kind') return false;
      const body = requestedPartBody(snapshot.admission.scene, frozen.body, snapshot.figure);
      return !!body && stableKey(body.vertices) === stableKey(frozen.vertices) && !!cubeCentreBody(snapshot, body.vertices);
    },
  });
  authorities.set(key, authority);
  while (authorities.size > 16) authorities.delete(authorities.keys().next().value!);
  return authority;
}
export function requestedClassification(target: ClassificationTarget, claim: Claim): Extract<Claim, { kind: 'polyhedron-kind' }> | null {
  return claim.kind === 'polyhedron-kind' &&
    claim.value === 'regular-octahedron' &&
    stableKey([...claim.vertices].sort()) === stableKey([...target.vertices].sort())
    ? claim
    : null;
}
export function classificationGoalPolicy(snapshot: ProofSnapshot, target: ClassificationTarget): GoalProofPolicy {
  const authority = classificationAuthority(target);
  return Object.freeze<GoalProofPolicy>({
    id: `classification:${stableKey(target)}`,
    accept(current, proof) {
      if (
        current.id !== snapshot.id ||
        proof.snapshot !== snapshot.id ||
        proof.context.method !== 'synthetic' ||
        !authority.validate(current)
      )
        return false;
      const claim = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      return !!claim && proof.root.fact === factKey(claim) && !!requestedClassification(target, claim);
    },
  });
}
export interface ClassificationSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export function solveClassification(input: SolveInput, options: ClassificationSolveOptions = {}) {
  const prepared = prepareClassificationSource(input);
  if (prepared.status !== 'ready') return prepared;
  const rules = options.rules ?? CLASSIFICATION_REGISTRY;
  // These original criteria read the full authenticated cube source but preserve their bound conclusions when unrelated definitions grow.
  const stableChecks = [
    ...ordinarySourceChecks(rules),
    ...CLASSIFICATION_REGISTRY.filter((original) => rules.some((rule) => rule.id === original.id && rule.check === original.check)).map(
      (rule) => rule.check,
    ),
  ];
  const result = solveOrdinaryFamily<Extract<Claim, { kind: 'polyhedron-kind' }>>({
    task: prepared.ordinary,
    rules,
    authority: classificationAuthority(prepared.target),
    stableChecks,
    goalPolicy: (snapshot) => classificationGoalPolicy(snapshot, prepared.target),
    renderPolicy: () => classificationRenderPolicy(),
    limits: { ...options.limits, auxiliaries: Math.min(options.limits?.auxiliaries ?? 1, 1) },
    candidateBudget: options.candidateBudget,
    readValue: (claim) => requestedClassification(prepared.target, claim),
    equalValues: (first, second) => factKey(first) === factKey(second),
    gaps: presentationGaps,
    finalize: (snapshot, proof, plan) =>
      finalizePresentation(renderClassificationFromProof(snapshot, proof, rules, prepared.target, plan), proof, snapshot),
  });
  if (result.status !== 'proved') return result;
  const rendered = result.finalized as Finalized<ReturnType<typeof renderClassificationFromProof>>;
  return { ...result, target: prepared.target, ...rendered, renderPlan: rendered.plan };
}
