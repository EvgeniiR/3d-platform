/** Source-owned selected arguments reconstruct without enumerating discovery plans. */
import { freezeSnapshot, stableKey } from '../claim/identity';
import { mathematicalPlane } from '../claim/sourceLifecycle';
import { figureVertices } from '../claim/sectionTruth';
import { finalizePresentation, type PresentationRecord } from '../claim/presentationFinalize';
import type {
  GoalProofPolicy,
  ProofContext,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleBinding,
  RuleRegistry,
  SearchLimits,
  SourceAuthority,
} from '../claim/types';
import { scopeRefusal } from '../methodScope';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { ordinaryConstructorFrame, ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { prepareAngleSource } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { createAngleRenderPolicy, renderAngleSolution } from '../angles/templates';
import { preparePointPlaneSource } from '../pointPlane/prepare';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { pointPlaneSemanticRenderPolicy, publishPointPlaneSemanticArgument } from '../pointPlane/publish';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointLineSource } from '../pointLine/prepare';
import { pointLineGoalPolicy } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { POINT_LINE_RENDER_POLICY } from '../pointLine/renderPolicy';
import { renderPointLineSolution } from '../pointLine/templates';
import { prepareSkewSource } from '../skew/prepare';
import { skewMethodPolicy } from '../skew/methodPolicy';
import { SKEW_RULES } from '../skew/registry';
import { SKEW_RENDER_POLICY } from '../skew/renderPolicy';
import { renderSkewSolution } from '../skew/templates';
import { prepareMeasureSource } from '../measures/prepare';
import { measureGoalPattern, measureGoalPolicy } from '../measures/solve';
import { MEASURE_RULES } from '../measures/registry';
import { createMeasureRenderPolicy } from '../measures/renderPolicy';
import { renderMeasureSolution } from '../measures/templates';
import { prepareSolidSource } from '../solids/prepare';
import { solidGoalPolicy } from '../solids/solve';
import { SOLID_RULES } from '../solids/registry';
import { createSolidRenderPolicy } from '../solids/renderPolicy';
import { publishSolidArgument } from '../solids/publish';
import { preparePositionSource } from '../positions/prepare';
import { positionGoalPolicy } from '../positions/solve';
import { POSITION_ADAPTER_RULES } from '../positions/registry';
import { positionRenderPolicy } from '../positions/renderPolicy';
import { renderPositionSolution } from '../positions/templates';
import { preparePerpendicularSource } from '../perpendicular/prepare';
import { perpendicularGoalPolicy } from '../perpendicular/solve';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { PERPENDICULAR_RENDER_POLICY } from '../perpendicular/renderPolicy';
import { renderPerpendicularSolution } from '../perpendicular/templates';
import { prepareSectionSource } from '../sections/prepare';
import { authenticateSectionArgumentSnapshot } from '../sections/argumentSource';
import { publishSectionSemanticArgument } from '../sections/finalize';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { createSectionRenderPolicy } from '../sections/renderPolicy';
import { SECTION_RULES } from '../sections/registry';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { DEFAULT_SECTION_AUXILIARIES } from '../sections/types';
import { preparePartSource } from '../parts/prepare';
import { partSourceAuthority } from '../parts/authority';
import { partGoalPolicy } from '../parts/solve';
import { PART_RULES } from '../parts/registry';
import { createPartRenderPolicy } from '../parts/renderPolicy';
import { renderPartSolution } from '../parts/templates';
import { partGoalPattern } from '../parts/discovery';
import { partTargetCues } from '../parts/targetCues';
import {
  prepareClassificationSource,
  classificationAuthority,
  classificationGoalPolicy,
  CLASSIFICATION_REGISTRY,
} from '../classification/solve';
import { classificationRenderPolicy, renderClassificationFromProof } from '../classification/templates';
import {
  prepareTraceMeasureSource,
  traceMeasureQuestion,
  traceMeasureGoalPolicy,
  traceMeasureRenderPolicy,
  TRACE_MEASURE_RULES,
} from '../traceSchoolContinuation';
import { withDistinctTitles } from '../restatedLines';
import { FIGURE_TARGET, type Solution, type SolveInput } from '../types';
import { requireArgumentOperation, type ArgumentOperation } from './operation';
import { ArgumentSourceFailure, restoredChoice } from './choices';
import { ownerDescriptor, outputRole, selectedArgumentOwner } from './ownerFrame';
import { ANGLE_ARGUMENT_OWNER, type ArgumentFamily, type ArgumentKind, type ArgumentOwner, type OutputRole } from './types';
export { ArgumentSourceFailure, exactLiteral, literalValue } from './choices';
export { ownerDescriptor, outputRole, mathematicalSourceFingerprint, selectedArgumentOwner } from './ownerFrame';

export interface PreparedArgumentOwner {
  readonly descriptor: ArgumentOwner;
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly goal: OutputRole;
  readonly goalPolicy: GoalProofPolicy;
  readonly rules: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly replayLimits?: Partial<SearchLimits>;
  readonly renderPolicy: RenderPolicy;
  publish(
    proof: ReplayedProof,
    plan: RenderPlan,
  ): { readonly solution: Solution; readonly rendered: import('../claim/types').RenderedProof; readonly derivation: PresentationRecord };
}
type Configuration = Omit<PreparedArgumentOwner, 'descriptor' | 'snapshot' | 'context' | 'authority'>;
interface FamilySource {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly family: ArgumentFamily;
  readonly owner: string;
  readonly argument: string;
  readonly volume: boolean;
  readonly authority: SourceAuthority;
  realize?(requested: ArgumentOwner): ProofSnapshot | null;
  configure(snapshot: ProofSnapshot): Configuration;
}
function ready<T extends { readonly status: string }>(task: T): Extract<T, { readonly status: 'ready' }> {
  if (task.status !== 'ready')
    throw new ArgumentSourceFailure(
      task.status === 'invalid-input' ? 'invalid' : 'unsupported',
      `preparation:${'reason' in task ? task.reason : task.status}`,
    );
  return task as Extract<T, { readonly status: 'ready' }>;
}
export function argumentFamily(kind: ArgumentKind, input: SolveInput): ArgumentFamily {
  if (kind.startsWith('angle-') || kind === 'dihedral-edge') return 'angle';
  if (kind === 'distance-point-plane') return 'point-plane';
  if (kind === 'distance-point-line') return 'point-line';
  if (kind === 'distance-skew-lines') return 'skew';
  if (['segment-length', 'segment-ratio', 'triangle-area', 'tetrahedron-volume'].includes(kind)) return 'measure';
  if (kind === 'polyhedron-kind') return prepareClassificationSource(input).status === 'ready' ? 'classification' : 'part';
  if (kind === 'volume-ratio') return 'part';
  if (kind === 'solid-volume' || kind === 'solid-surface-area')
    return (input.targetSlots?.body ?? input.targets?.[kind] ?? FIGURE_TARGET) === FIGURE_TARGET ? 'solid' : 'part';
  if (kind === 'section' || kind === 'section-kind') return 'section';
  if (kind === 'segment-plane-ratio' || kind === 'segment-plane-length') return 'trace-measure';
  return kind.includes('perpendicular') ? 'perpendicular' : 'position';
}
export function semanticArgumentOwner(kind: ArgumentKind, input: SolveInput): string {
  const family = argumentFamily(kind, input);
  return family === 'angle' ? ANGLE_ARGUMENT_OWNER : family === 'section' ? 'ordinary.section.semantic-v1' : `ordinary.${family}.v1`;
}
function definitions(owner: ArgumentOwner): ProofSnapshot['points'] {
  const names = Object.fromEntries((owner.names ?? []).map((entry) => [entry.point, entry.name]));
  return Object.fromEntries(
    owner.auxiliaries.map(({ id, definition }) => [
      id,
      {
        origin: 'auxiliary' as const,
        definition: restoredChoice<ProofSnapshot['points'][string]['definition']>(definition),
        ...(names[id] ? { preferredName: names[id] } : {}),
      },
    ]),
  );
}
function planes(owner: ArgumentOwner): ProofSnapshot['planes'] {
  return Object.fromEntries(owner.planes.map((entry) => [entry.id, 'triple' in entry ? { triple: entry.triple } : entry.definition]));
}
function familySource(kind: ArgumentKind, input: SolveInput, requestedGoal?: OutputRole, requestedBinding?: RuleBinding): FamilySource {
  const argument = input.method === 'volume' ? 'volume' : 'geometry',
    family = argumentFamily(kind, input),
    owner = semanticArgumentOwner(kind, input);
  if (kind === 'angle-lines' || kind === 'angle-line-plane' || kind === 'angle-planes' || kind === 'dihedral-edge') {
    const task = ready(prepareAngleSource(kind, input));
    return {
      base: task.base,
      context: task.context,
      family,
      owner,
      argument,
      volume: input.method === 'volume',
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => ({
        goal: { kind: 'angle', target: task.parsed.question.target },
        goalPolicy: angleMethodPolicy(snapshot, task.parsed.question, argument),
        rules: ANGLE_RULES,
        renderPolicy: createAngleRenderPolicy(snapshot, ANGLE_RULES, task.parsed.question),
        publish: (proof, plan) =>
          finalizePresentation(renderAngleSolution(snapshot, proof, ANGLE_RULES, task.parsed.question, plan), proof, snapshot),
      }),
    };
  }
  if (kind === 'distance-point-plane') {
    const task = ready(preparePointPlaneSource(input));
    return {
      base: task.source,
      context: task.context,
      family,
      owner,
      argument,
      volume: input.method === 'volume',
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => ({
        goal: { kind: 'distance-sq', point: task.question.point, plane: task.question.plane },
        goalPolicy: pointPlaneMethodPolicy(snapshot, task.question, input.method === 'volume' ? 'volume' : undefined),
        rules: POINT_PLANE_RULES,
        renderPolicy: pointPlaneSemanticRenderPolicy,
        publish: (proof, plan) => publishPointPlaneSemanticArgument(snapshot, proof, POINT_PLANE_RULES, task.question, plan),
      }),
    };
  }
  if (kind === 'distance-point-line') {
    const task = ready(preparePointLineSource(input));
    return {
      base: task.source,
      context: task.context,
      family,
      owner,
      argument,
      volume: false,
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => ({
        goal: { kind: 'distance-to-line-sq', point: task.question.point, line: task.question.line },
        goalPolicy: pointLineGoalPolicy(snapshot, task.question),
        rules: POINT_LINE_RULES,
        renderPolicy: POINT_LINE_RENDER_POLICY,
        publish: (proof, plan) =>
          finalizePresentation(renderPointLineSolution(snapshot, proof, POINT_LINE_RULES, task.question, plan), proof, snapshot),
      }),
    };
  }
  if (kind === 'distance-skew-lines') {
    const task = ready(prepareSkewSource(input));
    return {
      base: task.source,
      context: task.context,
      family,
      owner,
      argument,
      volume: input.method === 'volume',
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => ({
        goal: { kind: 'distance-between-lines-sq', first: task.question.first, second: task.question.second },
        goalPolicy: skewMethodPolicy(snapshot, task.question, input.method === 'volume' ? 'volume' : undefined),
        rules: SKEW_RULES,
        renderPolicy: SKEW_RENDER_POLICY,
        publish: (proof, plan) =>
          finalizePresentation(renderSkewSolution(snapshot, proof, SKEW_RULES, task.question, plan), proof, snapshot),
      }),
    };
  }
  if (kind === 'segment-length' || kind === 'segment-ratio' || kind === 'triangle-area' || kind === 'tetrahedron-volume') {
    const task = ready(prepareMeasureSource(kind, input));
    return {
      base: task.base,
      context: task.context,
      family,
      owner,
      argument: kind,
      volume: kind === 'tetrahedron-volume',
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => ({
        goal: outputRole(measureGoalPattern(task.question)),
        goalPolicy: measureGoalPolicy(snapshot, task.question),
        rules: MEASURE_RULES,
        renderPolicy: createMeasureRenderPolicy(snapshot, MEASURE_RULES),
        publish: (proof, plan) =>
          finalizePresentation(renderMeasureSolution(snapshot, proof, MEASURE_RULES, task.question, plan), proof, snapshot),
      }),
    };
  }
  if ((kind === 'solid-volume' || kind === 'solid-surface-area') && family === 'solid') {
    const task = ready(prepareSolidSource(kind, input));
    return {
      base: task.base,
      context: task.context,
      family,
      owner,
      argument: kind,
      volume: kind === 'solid-volume',
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => {
        const policy = createSolidRenderPolicy([snapshot]);
        return {
          goal:
            kind === 'solid-volume'
              ? { kind: 'solid-volume-sq', vertices: task.question.vertices }
              : { kind: 'solid-surface-area', vertices: task.question.vertices },
          goalPolicy: solidGoalPolicy(snapshot, task.question),
          rules: SOLID_RULES,
          renderPolicy: policy,
          publish: (proof, plan) => publishSolidArgument(snapshot, proof, SOLID_RULES, task.question, policy, plan),
        };
      },
    };
  }
  if (kind === 'segment-plane-ratio' || kind === 'segment-plane-length') {
    const task = ready(prepareTraceMeasureSource(kind, input));
    if (!requestedBinding || requestedBinding.kind !== 'measure.trace-meeting')
      throw new ArgumentSourceFailure('invalid', 'trace-measure-root');
    const question = traceMeasureQuestion(task, requestedBinding);
    if (!question) throw new ArgumentSourceFailure('invalid', 'trace-measure-header');
    const target = requestedBinding;
    return {
      base: task.base,
      context: task.context,
      family,
      owner,
      argument: kind,
      volume: false,
      authority: SECTION_AUTHORITY,
      realize: (request) =>
        authenticateSectionArgumentSnapshot(task, {
          auxiliaries: definitions(request),
          planes: planes(request),
          goalCorners: request.section?.goalCorners ?? [],
          sourcePoints: request.points,
        }),
      configure: (snapshot) => ({
        goal: outputRole(measureGoalPattern(question)),
        goalPolicy: traceMeasureGoalPolicy(snapshot, question, target),
        rules: TRACE_MEASURE_RULES,
        renderPolicy: traceMeasureRenderPolicy,
        replayLimits: { auxiliaries: DEFAULT_SECTION_AUXILIARIES, goalCorners: snapshot.section!.goalCorners.length },
        publish: (proof, plan) => {
          const rendered = finalizePresentation(
            renderMeasureSolution(snapshot, proof, TRACE_MEASURE_RULES, question, plan, {}, true),
            proof,
            snapshot,
          );
          return {
            ...rendered,
            solution: { ...rendered.solution, steps: withDistinctTitles(rendered.solution.steps), argument: 'school' },
          };
        },
      }),
    };
  }
  if (kind === 'section' || kind === 'section-kind') {
    const task = ready(prepareSectionSource(input, kind));
    return {
      base: task.base,
      context: task.context,
      family,
      owner,
      argument: kind,
      volume: false,
      authority: SECTION_AUTHORITY,
      realize: (request) =>
        authenticateSectionArgumentSnapshot(task, {
          auxiliaries: definitions(request),
          planes: planes(request),
          goalCorners: request.section?.goalCorners ?? [],
          sourcePoints: request.points,
        }),
      configure: (snapshot) => {
        const policy = createSectionRenderPolicy([snapshot]);
        return {
          goal: requestedGoal ?? { kind: kind === 'section' ? 'section-area-sq' : 'section-kind', plane: task.question.plane, cycle: [] },
          goalPolicy: sectionGoalPolicy(snapshot, task.context),
          rules: SECTION_RULES,
          renderPolicy: policy,
          replayLimits: { auxiliaries: DEFAULT_SECTION_AUXILIARIES, goalCorners: snapshot.section!.goalCorners.length },
          publish: (proof, plan) => publishSectionSemanticArgument(task, snapshot, proof, plan, SECTION_RULES, input),
        };
      },
    };
  }
  if (kind === 'polyhedron-kind' && family === 'classification') {
    const task = ready(prepareClassificationSource(input));
    return {
      base: task.source,
      context: task.context,
      family,
      owner,
      argument: kind,
      volume: false,
      authority: classificationAuthority(task.target),
      configure: (snapshot) => ({
        goal: requestedGoal ?? { kind: 'polyhedron-kind', vertices: task.target.vertices },
        goalPolicy: classificationGoalPolicy(snapshot, task.target),
        rules: CLASSIFICATION_REGISTRY,
        renderPolicy: classificationRenderPolicy(),
        publish: (proof, plan) =>
          finalizePresentation(renderClassificationFromProof(snapshot, proof, CLASSIFICATION_REGISTRY, task.target, plan), proof, snapshot),
      }),
    };
  }
  if (kind === 'solid-volume' || kind === 'volume-ratio' || kind === 'solid-surface-area' || kind === 'polyhedron-kind') {
    const task = ready(preparePartSource(kind === 'volume-ratio' ? 'solid-volume-ratio' : kind, input));
    return {
      base: task.snapshot,
      context: task.context,
      family: 'part',
      owner,
      argument: kind,
      volume: kind === 'solid-volume' || kind === 'volume-ratio',
      authority: partSourceAuthority(task.question),
      configure: (snapshot) => {
        const policy = createPartRenderPolicy([snapshot]);
        return {
          goal: requestedGoal ?? outputRole(partGoalPattern(task.question, task.configuration)),
          goalPolicy: partGoalPolicy(snapshot, task.question),
          rules: PART_RULES,
          renderPolicy: policy,
          publish: (proof, plan) => {
            const rendered = finalizePresentation(
              renderPartSolution(snapshot, proof, PART_RULES, task.question, policy, plan),
              proof,
              snapshot,
            );
            return { ...rendered, solution: { ...rendered.solution, cues: [...rendered.solution.cues, ...partTargetCues(task.question)] } };
          },
        };
      },
    };
  }
  if (kind === 'prove-lines-perpendicular' || kind === 'prove-line-plane-perpendicular' || kind === 'prove-planes-perpendicular') {
    const task = ready(preparePerpendicularSource(kind, input));
    return {
      base: task.source!,
      context: task.context,
      family,
      owner,
      argument,
      volume: false,
      authority: FIGURE_AUTHORITY,
      configure: (snapshot) => ({
        goal: outputRole(task.goal!),
        goalPolicy: perpendicularGoalPolicy(snapshot, task.question),
        rules: PERPENDICULAR_RULES,
        renderPolicy: PERPENDICULAR_RENDER_POLICY,
        publish: (proof, plan) =>
          finalizePresentation(renderPerpendicularSolution(snapshot, proof, PERPENDICULAR_RULES, task.question, plan), proof, snapshot),
      }),
    };
  }
  const task = ready(preparePositionSource(kind, input));
  return {
    base: task.source!,
    context: task.context,
    family,
    owner,
    argument,
    volume: false,
    authority: FIGURE_AUTHORITY,
    configure: (snapshot) => ({
      goal: requestedGoal ?? outputRole(task.goal!),
      goalPolicy: positionGoalPolicy(snapshot, task.question),
      rules: POSITION_ADAPTER_RULES,
      renderPolicy: positionRenderPolicy(snapshot),
      publish: (proof, plan) =>
        finalizePresentation(renderPositionSolution(snapshot, proof, POSITION_ADAPTER_RULES, task.question, plan), proof, snapshot),
    }),
  };
}

/** Legacy identifiers are inert compatibility labels; source and original proof checks remain authoritative. */
export function prepareArgumentOwners(
  kind: ArgumentKind,
  input: SolveInput,
  operation: ArgumentOperation,
  requested?: ArgumentOwner,
  requestedGoal?: OutputRole,
  legacy = false,
  requestedBinding?: RuleBinding,
): readonly PreparedArgumentOwner[] {
  requireArgumentOperation(operation);
  if (scopeRefusal(kind, input) !== null) throw new ArgumentSourceFailure('unsupported', 'public-method-scope');
  operation.charge('preparations');
  const family = familySource(kind, input, requestedGoal, requestedBinding);
  if (
    requested &&
    (requested.family !== family.family || (!legacy && (requested.plan !== family.owner || requested.argument !== family.argument)))
  )
    throw new ArgumentSourceFailure('unsupported', 'semantic-owner-locator');
  let snapshot = family.base;
  if (requested) {
    if (family.realize) {
      const realized = family.realize(requested);
      if (!realized) throw new ArgumentSourceFailure('invalid', 'selected-source-definitions');
      snapshot = realized;
    } else {
      const original = family.base.admission;
      if (!original) throw new ArgumentSourceFailure('invalid', 'source-admission');
      const offeredPlanes = planes(requested);
      for (const [id, record] of Object.entries(family.base.planes))
        if (offeredPlanes[id] && stableKey(mathematicalPlane(offeredPlanes[id])) !== stableKey(mathematicalPlane(record)))
          throw new ArgumentSourceFailure('invalid', 'source-plane');
      const native = new Set(family.base.figure ? figureVertices(family.base.figure) : []);
      const admitted = createFigureSnapshot(
        original.scene,
        [...new Set([...original.selected, ...requested.points.filter((id) => !native.has(id))])],
        legacy ? offeredPlanes : { ...offeredPlanes, ...family.base.planes },
        definitions(requested),
        'definition-arena-v1',
      );
      if (!admitted) throw new ArgumentSourceFailure('invalid', 'selected-source-definitions');
      const { id: _id, ...data } = admitted;
      const base = ordinaryConstructorFrame(
        freezeSnapshot({ ...data, admission: { ...admitted.admission!, initialSelected: original.initialSelected ?? original.selected } }),
      );
      if (!base) throw new ArgumentSourceFailure('invalid', 'source-constructor-frame');
      const constructed = admitConstructionWorld(base, definitions(requested), ORDINARY_CONSTRUCTOR_FRAME);
      if (!constructed.ok) throw new ArgumentSourceFailure('invalid', `definitions:${constructed.reason}`);
      snapshot = constructed.snapshot;
    }
  }
  if (!family.authority.validate(snapshot)) throw new ArgumentSourceFailure('invalid', 'source-authority');
  operation.charge('preparedBytes', new TextEncoder().encode(stableKey(snapshot)).length);
  const descriptor = ownerDescriptor(
    snapshot,
    family.family,
    legacy && requested ? requested.plan : family.owner,
    legacy && requested ? requested.argument : family.argument,
    family.volume,
  );
  return [
    {
      ...family.configure(snapshot),
      descriptor: {
        ...descriptor,
        ...(legacy && requested ? { requiredChapters: requested.requiredChapters } : {}),
        ...(requested?.names ? { names: requested.names } : {}),
      },
      snapshot,
      context: family.context,
      authority: family.authority,
    },
  ];
}
export function selectedAngleOwner(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  suppliedNames: Readonly<Record<string, string>> = {},
): ArgumentOwner {
  return selectedArgumentOwner(snapshot, proof, 'angle', ANGLE_ARGUMENT_OWNER, 'geometry', suppliedNames);
}
