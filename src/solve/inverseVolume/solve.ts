/** One original inverse question, one bounded algebra proof, and a fresh replay before presentation. */
import { tr } from '../../i18n/messages';
import { escapeName, lengthAnswer, rootValue } from '../../math/format';
import { RAD_ZERO, radEq, type Rad } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import type { OrdinaryDiscoveryProducer } from '../claim/ordinaryFamilyTypes';
import type { IncrementalGeometryCursor } from '../rules/incrementalGeometry';
import { factKey, immutable } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { finalizePresentation, presentationGaps } from '../claim/presentationFinalize';
import { renderProof } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import { resolvePoint } from '../claim/truth';
import type { Claim, GoalProofPolicy, LineRef, ProofSnapshot, RenderPolicy, SearchLimits } from '../claim/types';
import type { Solution, SolveInput } from '../types';
import { INVERSE_VOLUME_RULES } from './rules';
import { INVERSE_VOLUME_AUTHORITY, inverseSource, prepareInverseSnapshot } from './source';

const INVERSE_VOLUME_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'inverse-volume-original-data-and-algebra-v1',
  partition(proof) {
    return [proof.applications.filter((app) => app.rule === 'inverse.volume-source').map((app) => app.id), [proof.root.app]];
  },
  split: (block) => [block.applications.map((app) => app.id)],
});
export function prepareInverseVolume(input: SolveInput) {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework' as const, reason: 'method' };
  const points = input.slots.segment;
  if (input.route || input.surfaceError || !input.scene || points?.length !== 2 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'outside-framework' as const, reason: 'fields' };
  const segment = points.map((p) => p.id) as unknown as LineRef;
  if (segment[0] === segment[1] || vEq(points[0].position, points[1].position))
    return { status: 'outside-framework' as const, reason: 'geometry' };
  const prepared = prepareInverseSnapshot(input.scene, segment);
  if (!prepared) return { status: 'outside-framework' as const, reason: 'source-or-target' };
  if (
    points.some((p) => {
      const actual = resolvePoint(prepared.snapshot, p.id);
      return prepared.snapshot.points[p.id]?.name !== p.name || !actual || !vEq(p.position, actual);
    })
  )
    return { status: 'outside-framework' as const, reason: 'point-mismatch' };
  return immutable({
    status: 'ready' as const,
    ...prepared,
    context: proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'volumes',
      method: 'synthetic',
      allowBeyondSyllabus: false,
    }),
  });
}
export function inverseVolumeGoalPolicy(snapshot: ProofSnapshot): GoalProofPolicy {
  const source = inverseSource(snapshot);
  return Object.freeze<GoalProofPolicy>({
    id: 'inverse-volume-canonical-length',
    accept(candidate, proof) {
      if (
        !source ||
        candidate.id !== snapshot.id ||
        proof.context.method !== 'synthetic' ||
        proof.context.allowBeyondSyllabus !== false ||
        !INVERSE_VOLUME_AUTHORITY.validate(candidate)
      )
        return false;
      const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      return (
        proof.applications.find((app) => app.id === proof.root.app)?.rule === 'inverse.volume-length' &&
        !!root &&
        root.kind === 'length-sq' &&
        factKey({ ...root, value: RAD_ZERO }) === factKey({ kind: 'length-sq', segment: source.segment, value: RAD_ZERO })
      );
    },
  });
}
/** This source has one elementary formula, whose original checks still own every hypothesis. */
function* inverseVolumeDiscovery(): IncrementalGeometryCursor {}
const inverseVolumeProducer: OrdinaryDiscoveryProducer = {
  id: 'source.inverse-volume-givens-v1',
  *acquire(view) {
    const source = inverseSource(view.source);
    if (!source) return;
    for (const key of source.sourceKeys) {
      yield { kind: 'row', obligation: { binding: { kind: 'inverse.volume-source', source: key }, premises: [], conditions: [] } };
    }
    yield {
      kind: 'row',
      obligation: {
        binding: { kind: 'inverse.volume-length', segment: source.segment },
        premises: source.sourceKeys.map((key) => view.source.sources[key].claim),
        conditions: [],
      },
    };
  },
};

export function solveInverseVolume(input: SolveInput, limits?: Partial<SearchLimits>) {
  const task = prepareInverseVolume(input);
  if (task.status !== 'ready') return task;
  const goal = (claim: Claim) =>
    claim.kind === 'length-sq' &&
    factKey({ ...claim, value: RAD_ZERO }) === factKey({ kind: 'length-sq', segment: task.source.segment, value: RAD_ZERO });
  const finalize = (proof: Parameters<typeof renderProof>[1], plan: Parameters<typeof renderProof>[2], value: Rad) => {
    const semantic = renderSemanticProof(task.snapshot, proof, plan);
    const rendered = semantic.rendered;
    const target = task.source.segment.map((id) => escapeName(rendered.names[id] ?? task.snapshot.points[id].name!)).join('');
    const solution: Solution = {
      method: 'synthetic',
      question: tr('Длина отрезка'),
      steps: [...rendered.steps],
      answerTex: `${target}=${lengthAnswer(rootValue(value))}`,
      cues: [...rendered.steps.at(-1)!.cues],
      warnings: [],
    };
    return finalizePresentation({ solution, rendered, plan: semantic.plan }, proof, task.snapshot);
  };
  const outcome = solveOrdinaryFamily<Rad>({
    task: {
      owner: 'inverse-volume-canonical-length',
      source: task.snapshot,
      context: task.context,
      goal: { kind: 'length-sq', segment: task.source.segment },
    },
    rules: INVERSE_VOLUME_RULES,
    authority: INVERSE_VOLUME_AUTHORITY,
    discovery: inverseVolumeDiscovery,
    discoveryProducers: [inverseVolumeProducer],
    teaching: { domain: 'inverse-volume' },
    goalPolicy: inverseVolumeGoalPolicy,
    renderPolicy: () => INVERSE_VOLUME_RENDER_POLICY,
    limits,
    readValue: (claim) => (claim.kind === 'length-sq' && goal(claim) ? claim.value : null),
    equalValues: radEq,
    gaps: presentationGaps,
    finalize: (_snapshot, proof, plan) => {
      const root = proof.applications.find((application) => application.id === proof.root.app)!.outputs[proof.root.output];
      if (root.kind !== 'length-sq') throw Error('Wrong inverse length target');
      return finalize(proof, plan, root.value);
    },
  });
  if (outcome.status !== 'proved') return outcome;
  return { ...outcome, ...(outcome.finalized as ReturnType<typeof finalize>), status: 'proved' as const };
}
