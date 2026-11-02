import { planeReference, requirePlaneTriple } from '../claim/planes';
/** Raw angle solutions assembled from goal-independent checked mathematical fragments. */
import { tr } from '../../i18n/messages';
import { displayName, rootValue } from '../../math/format';
import { RAD_ONE, RAD_ZERO, radNeg, radSub } from '../../math/rad';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { AngleTarget, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { angleFromValue } from '../helpers';
import { type Solution } from '../types';
import { ANGLE_RENDER_POLICY } from './renderPolicy';
import type { AngleQuestion } from './types';

const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });

/** Teaching partitions are hints; the semantic publisher checks actual bilingual paragraph bounds. */
export function createAngleRenderPolicy(_snapshot: ProofSnapshot, _rules: RuleRegistry, _question: AngleQuestion): RenderPolicy {
  return ANGLE_RENDER_POLICY;
}

/** No scaling, view assignment or legacy deduplication occurs at this boundary. */
export function renderAngleSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: AngleQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || root.kind !== 'angle' || targetKey(root.target) !== targetKey(question.target))
    throw new Error('Angle template root does not match its semantic question');
  const originalPlan =
    suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: createAngleRenderPolicy(snapshot, rules, question) });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan);
  const name = (id: string) => displayName(rendered.names[id]);
  const written = (id: string) => {
    requirePlaneTriple(snapshot, id);
    return planeReference(snapshot.planes[id]).refs.map(name);
  };
  const writtenPlane = (id: string) => {
    const definition = readPlaneRef(planeReference(snapshot.planes[id]));
    if (typeof definition === 'string') throw Error('Invalid checked angle plane');
    return formatPlane(definition, { point: name, line: (a, b) => name(a) + name(b), plane: (ids) => ids.map(name).join('') }, 'field');
  };
  const writtenLines = question.kind === 'angle-lines' || question.kind === 'angle-line-plane' ? question.written : undefined;
  let text: string;
  const target = question.target;
  switch (target.kind) {
    case 'lines':
      text = tr(
        'Угол между прямыми {{0}}{{1}} и {{2}}{{3}}',
        [...(writtenLines?.l1 ?? target.first), ...(writtenLines?.l2 ?? target.second)].map(name),
      );
      break;
    case 'line-plane':
      text = tr('Угол между прямой {{0}} и плоскостью {{1}}', [
        (writtenLines?.line ?? target.line).map(name).join(''),
        writtenPlane(target.plane),
      ]);
      break;
    case 'planes':
      text = tr('Угол между плоскостями {{0}}{{1}}{{2}} и {{3}}{{4}}{{5}}', [...written(target.first), ...written(target.second)]);
      break;
    case 'dihedral':
      text = tr(
        'Двугранный угол при ребре {{0}}{{1}} между гранями с точками {{2}} и {{3}}',
        [...target.edge, target.first, target.second].map(name),
      );
      break;
  }
  const magnitude = rootValue(root.value.cosSquared);
  const cosine =
    root.value.cosSign < 0
      ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
      : magnitude;
  const solution: Solution = {
    method: proof.context.method,
    question: text,
    steps: [...rendered.steps],
    answerTex: `\\varphi = ${question.target.kind === 'line-plane' ? angleFromValue('arcsin', rootValue(radSub(RAD_ONE, root.value.cosSquared))).tex : angleFromValue('arccos', cosine).tex}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
