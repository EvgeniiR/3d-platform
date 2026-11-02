import { PLAIN_SCALE } from '../math/dimension';
/** The public decoration pipeline shared by published answers and retained-candidate audits. */
import { getTaskSpec, type GivenPlane, type Solution, type SolveInput, type TaskKind } from './types';
import { planeOfSlot } from './givenPlane';
import { withStepViews } from './stepViews';
import { inTaskPlaneOrder } from './planeNameOrder';
import { solutionQuestion } from './question';
import { letterBuiltPoints } from './cueLabels';
import { applyMeasureScale } from './dimensions';

export function presentPublicSolution(
  kind: TaskKind,
  input: SolveInput,
  proof: Solution,
  semantic: boolean,
  restoreScale = false,
): Solution {
  const planes: Record<string, GivenPlane> = {};
  for (const slot of getTaskSpec(kind).slots) {
    if (!slot.plane) continue;
    const plane = planeOfSlot(input, slot.key);
    if (typeof plane !== 'string') planes[slot.key] = plane;
  }
  const viewed = withStepViews(kind, input.slots, planes, proof);
  const decorated: Solution = {
    ...(semantic ? inTaskPlaneOrder(viewed, input) : viewed),
    question: solutionQuestion(kind, input, proof.question),
    method: input.method ?? 'coordinate',
  };
  const named = semantic
    ? decorated
    : letterBuiltPoints(
        decorated,
        (input.allPoints ?? []).map((point) => point.position),
      );
  return restoreScale ? applyMeasureScale(named, kind, input.scale ?? PLAIN_SCALE) : named;
}
