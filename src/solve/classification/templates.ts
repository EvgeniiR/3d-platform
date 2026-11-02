/** Complete independently navigable teaching steps over a checked proof partition. */
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { squareBipyramidEdges } from '../../geometry/squareBipyramid';
import { tr } from '../../i18n/messages';
import { displayName, escapeName } from '../../math/format';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { relationChain } from '../helpers';
import type { Solution } from '../types';
import type { CentreBody } from './rules';
import type { ClassificationTarget } from './solve';

export function classificationRenderPolicy(): RenderPolicy {
  return {
    id: 'cube-centres-classification-v1',
    partition(p) {
      const stages = [
        'classification.cube-equator',
        'classification.cube-poles',
        'classification.bipyramid-boundary',
        'classification.cube-centre-edges',
        'classification.regular-octahedron',
      ];
      return stages.map((stage, i) =>
        p.applications
          .filter(
            (a) =>
              a.rule === stage ||
              (i === 0 && (a.rule === 'source.admit' || a.rule === 'construction.midpoint' || a.rule === 'structure.box-centre-frame')),
          )
          .map((a) => a.id),
      );
    },
    split: (block) => [block.applications.map((a) => a.id)],
  };
}

function renderClassification(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  b: CentreBody,
  target: ClassificationTarget,
  originalPlan?: RenderPlan,
) {
  const policy = classificationRenderPolicy();
  const initial = originalPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, initial, {}, true);
  const label = polyhedronKindLabel({ code: 'regular-octahedron', vertices: 6, faces: 8, base: [], top: [], n: 0, apex: null });
  const solution: Solution = {
    method: 'synthetic',
    question: tr('Вид многогранника'),
    steps: [...rendered.steps],
    answerTex: relationChain(
      squareBipyramidEdges(b.equator, b.poles).map(([a, c]) =>
        [a, c].map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)).join(''),
      ),
      '=',
    ),
    answerText: tr('Многогранник {{0}} — {{1}}', [
      target.vertices.map((id) => displayName(snapshot.points[id].name ?? id)).join(''),
      label,
    ]),
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, rendered, plan };
}

/** The publication frame comes from checked applications, independently of source preparation or discovery. */
export function renderClassificationFromProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  target: ClassificationTarget,
  plan: RenderPlan,
) {
  const binding = proof.applications.find((app) => app.binding.kind === 'classification.regular-octahedron')?.binding;
  if (!binding || binding.kind !== 'classification.regular-octahedron') throw Error('Missing checked classification frame');
  return renderClassification(snapshot, proof, rules, binding, target, plan);
}
