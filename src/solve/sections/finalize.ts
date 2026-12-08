/** A section's checked graph is named once and published through the common semantic contract. */
import { hexagonalPrismMidlevelView } from '../claim/hexagonalPrismMidlevelReading';
import { renderSemanticProof } from '../claim/semanticPublication';
import { finalizePresentation } from '../claim/presentationFinalize';
import { constructedSection } from '../sectionKind';
import { getTaskSpec } from '../types';
import { SECTION_EXTENSIONS } from './presentationContract';
import { classifyPolygon } from '../../geometry/polygonKind';
import { vEq } from '../../math/vec3';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { stepDefinedLabels } from '../solutionLabels';
import { stableKey } from '../claim/identity';
import type { RenderPlan, ProofSnapshot, ReplayedProof, RuleRegistry } from '../claim/types';
import { sectionKindAnswer } from '../sectionKind';
import { withDistinctTitles } from '../restatedLines';
import type { SolveInput } from '../types';
import { sectionArgumentFrame } from './argumentSource';
import type { PreparedSectionSource } from './prepare';
import { createSectionRenderPolicy } from './renderPolicy';
import { sectionRenderRoot } from './sectionRendering';
import { sectionTaskOrderFrame } from './taskOrderFrame';
import { renderSectionSolution } from './templates';

export type SectionFinalization = ReturnType<typeof renderSectionSolution> & {
  readonly presentation: 'task-order' | 'plain';
};

export function publishSectionSemanticArgument(
  source: PreparedSectionSource,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  plan: RenderPlan,
  registry: RuleRegistry,
  input: SolveInput,
): SectionFinalization {
  const frame = sectionArgumentFrame(snapshot, proof);
  if (stableKey(frame.question) !== stableKey(source.question) || stableKey(proof.context) !== stableKey(source.context))
    throw Error('Section publication differs from its original question');
  const named = sectionTaskOrderFrame(input, snapshot, proof.points, frame.cycle);
  const raw = renderSectionSolution(
    snapshot,
    proof,
    registry,
    frame,
    createSectionRenderPolicy([snapshot]),
    plan,
    named?.fixedNames,
    named?.orderedIds,
  );
  const root = sectionRenderRoot(proof, frame);
  const classification = root.kind === 'section-kind' && named ? classifyPolygon(named.polygon) : undefined;
  if (classification && root.kind === 'section-kind' && classification.code !== root.value)
    throw Error('Named section differs from the proved polygon kind');
  const midlevel = proof.applications.find(({ binding }) => binding.kind === 'section.hexagonal-prism-midlevel');
  const binding = midlevel?.binding;
  const steps =
    midlevel && binding?.kind === 'section.hexagonal-prism-midlevel'
      ? raw.solution.steps.map((step) =>
          raw.rendered.diagnostics[step.id]?.includes(midlevel.id)
            ? hexagonalPrismMidlevelView(step, binding, proof.points, raw.rendered.names)
            : step,
        )
      : raw.solution.steps;
  return {
    ...raw,
    presentation: named ? 'task-order' : 'plain',
    solution: {
      ...raw.solution,
      argument: 'school',
      steps: withDistinctTitles(steps),
      ...(root.kind === 'section-area-sq' ? { answerTex: `S = ${lengthAnswer(rootValue(root.value))}` } : {}),
      ...(classification && named ? sectionKindAnswer(classification, named.labels) : {}),
    },
  };
}

/** A construction stops at its proved complete contour and never opens a metric goal. */
export function publishSectionConstruction(
  source: PreparedSectionSource,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  plan: RenderPlan,
  input: SolveInput,
) {
  const frame = sectionArgumentFrame(snapshot, proof, true);
  if (stableKey(frame.question) !== stableKey(source.question) || stableKey(proof.context) !== stableKey(source.context))
    throw Error('Section construction differs from its original question');
  const names = sectionTaskOrderFrame(input, snapshot, proof.points, frame.cycle);
  if (!names) throw Error('Section construction differs from its exact named contour');
  const semantic = renderSemanticProof(snapshot, proof, plan, names.fixedNames, false, undefined, names.orderedIds);
  const steps = withDistinctTitles(semantic.rendered.steps);
  const closing = steps.at(-1)!;
  // Once the closed contour stands on its own, leave earlier auxiliary points on the cards that use them.
  if (closing.lines.length === 1 && !stepDefinedLabels(closing).length) {
    const helpers = new Set(
      Object.entries(semantic.rendered.names).flatMap(([id, name]) =>
        snapshot.points[id].origin === 'auxiliary' && !names.polygon.some((corner) => vEq(corner, proof.points[id]))
          ? [displayName(name)]
          : [],
      ),
    );
    steps[steps.length - 1] = {
      ...closing,
      cues: closing.cues.filter((cue) => cue.kind !== 'point' || cue.label === undefined || !helpers.has(cue.label)),
    };
  }
  return finalizePresentation(
    {
      ...semantic,
      solution: {
        method: proof.context.method,
        argument: 'school' as const,
        question: getTaskSpec('construct-section').title,
        steps,
        ...constructedSection(names.polygon, names.labels),
        cues: [...steps.at(-1)!.cues],
        warnings: [],
      },
    },
    proof,
    snapshot,
    SECTION_EXTENSIONS,
  );
}
