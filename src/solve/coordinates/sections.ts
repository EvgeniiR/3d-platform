import { coordinateProofSignature } from './areaAlgebra';
import { requireCoordinateC1Proof } from './c1Compatibility';
import { prepareCoordinatePresentation } from './presentationScalars';
import { coordinatePlaneRoles, coordinateDefinition } from './semanticPlanes';
import { CoordinateBudget } from './budget';
import { replayCoordinateCandidates } from './replay';
/** Checked coordinate section consumers; production routing and final scale/views remain outside this module. */
import type { MeasureScale } from '../../math/dimension';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { compare, immutable } from '../claim/identity';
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
import { coordinateSectionNames, type CoordinateSectionNaming } from './sectionNames';
import { checkCoordinatePointAliases } from './pointAliases';
import { coordinateAreaTex, coordinateScalarNames, createCoordinateTemplate } from './templates';
import type {
  CheckedCoordinateProof,
  CoordinateExecution,
  CoordinateLimits,
  CoordinatePreparation,
  CoordinatePlanningResult,
} from './types';

export function renderCoordinateSection(
  proof: CheckedCoordinateProof,
  scale?: MeasureScale | null,
  retainedPresentation?: CheckedCoordinatePresentation,
  sectionNaming: CoordinateSectionNaming = { names: {}, aliases: [] },
) {
  if (retainedPresentation?.layout !== 'c2a') requireCoordinateC1Proof(proof);
  const { graph, scene, plan, presentation } = buildCoordinateRenderPlan(proof, retainedPresentation, sectionNaming.cornerOrder);
  const names = coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  );
  const aliases = checkCoordinatePointAliases(proof, sectionNaming.aliases);
  const namedScene = {
    ...scene,
    pointAliases: aliases.map((alias) => ({ ...alias, owner: presentation.introductions.get(alias.point)! })),
    points: { ...scene.points },
    positions: { ...scene.positions },
  };
  for (const alias of aliases) {
    namedScene.points[alias.target] = { origin: 'given', name: alias.name, parents: [] };
    namedScene.positions[alias.target] = alias.position;
  }
  const rendered = renderGraphProof(
    graph,
    namedScene,
    plan,
    createCoordinateTemplate(proof, presentation, coordinateSymbols(scale), names, aliases),
    sectionNaming.names,
  );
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
  const planeName = coordinatePlaneRoles(coordinateDefinition(proof.source.target))
    .map((id) => displayName(rendered.names[id]))
    .join('');
  const solution: Solution = {
    method: 'coordinate',
    question: tr('Сечение плоскостью {{0}}', [planeName]),
    steps: [...rendered.steps],
    answerTex,
    ...(definitions ? { answerDefinitions: definitions } : {}),
    cues: [{ kind: 'polygon', points: boundary.cycle.map((corner) => corner.position), color: 'result' }],
    warnings: [],
  };
  const rank: readonly [number, number, string] = [proof.cost, plan.blocks.length, coordinateProofSignature(proof)];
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
      ...(aliases.length ? { pointAliases: aliases } : {}),
      ...(evidence ? { answerDefinitions: evidence } : {}),
    },
  };
}
type CoordinateRendered = ReturnType<typeof renderCoordinateSection>;
/** Printed blocks remain diagnostics; the mathematical certificate alone determines preference. */
export function compareCoordinateSections(a: Pick<CoordinateRendered, 'proof'>, b: Pick<CoordinateRendered, 'proof'>): number {
  return a.proof.cost - b.proof.cost || compare(coordinateProofSignature(a.proof), coordinateProofSignature(b.proof));
}
type CoordinateSectionResult =
  | Exclude<CoordinatePreparation, { status: 'ready' }>
  | Exclude<CoordinatePlanningResult, { status: 'complete' }>
  | ({ status: 'proved'; finish: 'semantic-proof' } & CoordinateRendered)
  | { status: 'invalid'; reason: string }
  | { status: 'render-error'; reason: 'presentation'; proof: CheckedCoordinateProof; error: string };
export type CoordinateSectionOutcome = CoordinateSectionResult & { readonly execution?: CoordinateExecution };

/** Compare independently checked algebra candidates; an admitted failure never retries the legacy solver. */
export function solveCoordinateSection(input: SolveInput, limits?: Partial<CoordinateLimits>, c2 = false): CoordinateSectionOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { status: 'refused', reason: 'plane' };
  const budget = c2 ? new CoordinateBudget(limits) : undefined;
  const finish = (outcome: CoordinateSectionResult, recipes: readonly string[] = []): CoordinateSectionOutcome =>
    budget ? { ...outcome, execution: immutable({ limits: budget.limits, usage: budget.usage, caps: budget.capHits, recipes }) } : outcome;
  const options = c2 ? { slice: 'c2a' as const, budget } : {};
  const prepared = prepareCoordinate(input, { kind: 'section', given }, options);
  if (prepared.status !== 'ready') return finish(prepared);
  const planned = planCoordinate(prepared.source, limits, options);
  const recipes = 'candidates' in planned ? planned.candidates.map((candidate) => candidate.recipe) : [];
  if (planned.status !== 'complete') return finish(planned, recipes);
  if (!c2 && planned.candidates.length !== 1) return finish({ status: 'invalid', reason: 'single-candidate-contract' }, recipes);
  if (c2) {
    const replayed = replayCoordinateCandidates(prepared.source, planned.candidates, limits, { budget });
    if (replayed.status !== 'ok') return finish(replayed, recipes);
    const errors: { proof: CheckedCoordinateProof; error: string }[] = [];
    const rendered = replayed.proofs
      .flatMap((proof) => {
        try {
          return [
            renderCoordinateSection(
              proof,
              input.scale,
              prepareCoordinatePresentation(proof, { layout: 'c2a' }),
              coordinateSectionNames(proof, input),
            ),
          ];
        } catch (error) {
          errors.push({ proof, error: error instanceof Error ? error.message : String(error) });
          return [];
        }
      })
      .sort(compareCoordinateSections);
    if (rendered.length) return finish({ status: 'proved', finish: 'semantic-proof', ...rendered[0] }, recipes);
    return finish({ status: 'render-error', reason: 'presentation', ...errors[0] }, recipes);
  }
  const checked = replayCoordinate(prepared.source, planned.candidates[0]);
  if (checked.status !== 'ok') return finish(checked, recipes);
  try {
    return finish({ status: 'proved', finish: 'semantic-proof', ...renderCoordinateSection(checked.proof, input.scale) }, recipes);
  } catch (error) {
    return finish(
      {
        status: 'render-error',
        reason: 'presentation',
        proof: checked.proof,
        error: error instanceof Error ? error.message : String(error),
      },
      recipes,
    );
  }
}
