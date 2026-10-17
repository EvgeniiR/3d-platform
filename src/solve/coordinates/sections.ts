import { requireCoordinateC1Proof } from './c1Compatibility';
/** Standalone C1 consumer; production routing and final scale/view application remain outside this module. */
import type { MeasureScale } from '../../math/dimension';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { stableKey } from '../claim/identity';
import { renderGraphProof } from '../claim/renderGraph';
import { coordinateSymbols } from '../dimensions';
import { planeOfSlot } from '../givenPlane';
import type { Solution, SolveInput } from '../types';
import { buildCoordinateAnswerDefinitions } from './answerDefinitions';
import type { CheckedCoordinatePresentation } from './presentationTypes';
import { planCoordinate } from './plan';
import { buildCoordinateRenderPlan } from './renderPolicy';
import { replayCoordinate } from './replay';
import { prepareCoordinate } from './sources';
import { coordinateAreaTex, coordinateScalarNames, createCoordinateTemplate } from './templates';
import type { CheckedCoordinateProof, CoordinateLimits, CoordinatePreparation, CoordinatePlanningResult } from './types';

export function renderCoordinateSection(
  proof: CheckedCoordinateProof,
  scale?: MeasureScale | null,
  retainedPresentation?: CheckedCoordinatePresentation,
) {
  requireCoordinateC1Proof(proof);
  const { graph, scene, plan, presentation } = buildCoordinateRenderPlan(proof, retainedPresentation);
  const names = coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  );
  const rendered = renderGraphProof(graph, scene, plan, createCoordinateTemplate(proof, presentation, coordinateSymbols(scale), names));
  const area = coordinateAreaTex(proof, presentation, names),
    answerTex = `S = ${area.answer}`;
  const { definitions, evidence } = buildCoordinateAnswerDefinitions(
    proof,
    presentation,
    { tex: answerTex, symbolUses: area.symbolUses },
    names,
  );
  const boundary = proof.applications.find((app) => app.output.kind === 'boundary')?.output;
  if (boundary?.kind !== 'boundary') throw new Error('Missing checked coordinate section');
  const planeName = proof.source.target.displayOrder.map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: 'coordinate',
    question: tr('Сечение плоскостью {{0}}', [planeName]),
    steps: [...rendered.steps],
    answerTex,
    ...(definitions ? { answerDefinitions: definitions } : {}),
    cues: [{ kind: 'polygon', points: boundary.cycle.map((corner) => corner.position), color: 'result' }],
    warnings: [],
  };
  const rank: readonly [number, number, string] = [proof.cost, plan.blocks.length, stableKey([...graph.signatures.values()].sort())];
  return {
    proof,
    presentation,
    manifest: 'coordinate-native-v1' as const,
    solution,
    rendered,
    plan,
    rank,
    value: proof.value,
    cost: proof.cost,
    proofBlocks: plan.blocks.length,
    diagnostics: {
      kind: 'coordinate-proof' as const,
      proof,
      presentation,
      blocks: rendered.diagnostics,
      ...(evidence ? { answerDefinitions: evidence } : {}),
    },
  };
}
type CoordinateRendered = ReturnType<typeof renderCoordinateSection>;
export type CoordinateSectionOutcome =
  | Exclude<CoordinatePreparation, { status: 'ready' }>
  | Exclude<CoordinatePlanningResult, { status: 'complete' }>
  | ({ status: 'proved'; finish: 'semantic-proof' } & CoordinateRendered)
  | { status: 'invalid'; reason: string }
  | { status: 'render-error'; reason: 'presentation'; proof: CheckedCoordinateProof; error: string };

/** Exactly one finite recipe; an admitted failure stays a failure, with no legacy retry. */
export function solveCoordinateSection(input: SolveInput, limits?: Partial<CoordinateLimits>): CoordinateSectionOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { status: 'refused', reason: 'plane' };
  const prepared = prepareCoordinate(input, { kind: 'section', given });
  if (prepared.status !== 'ready') return prepared;
  const planned = planCoordinate(prepared.source, limits);
  if (planned.status !== 'complete') return planned;
  if (planned.candidates.length !== 1) return { status: 'invalid', reason: 'single-candidate-contract' };
  const checked = replayCoordinate(prepared.source, planned.candidates[0]);
  if (checked.status !== 'ok') return checked;
  try {
    return { status: 'proved', finish: 'semantic-proof', ...renderCoordinateSection(checked.proof, input.scale) };
  } catch (error) {
    return {
      status: 'render-error',
      reason: 'presentation',
      proof: checked.proof,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
