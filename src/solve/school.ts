/**
 * Independent school solutions, with coordinates used only to certify constructions.
 *
 * This file only dispatches: what is decided about the figure before a proof is built is in
 * `schoolFigures.ts`, each family of task kinds is a module of its own behind `KindSolver`
 * (`schoolKinds.ts`), the choice between arguments is `schoolChoose.ts`, and the finishing of
 * the printed steps is `schoolFinish.ts`.
 */
import { tr } from '../i18n/messages';
import { SchoolProof } from './schoolProof';
import { SchoolProofError, UnsupportedFigureError } from './schoolProofError';

import { otherMethodsTail, retargetable } from './methodSupport';
import { linesPositionSolution } from './linesPositionSchool';
import { concurrencySolution } from './concurrencySchool';
import { solveSegmentPlaneSchool } from './segmentPlaneSchool';
import { claimProof, type ParallelClaimKind } from './parallelProof';
import { finishSchoolSteps } from './schoolFinish';
import { type SolutionMethod, type SolveOutcome, type TaskKind, type SolveInput } from './types';
import { type RouteEvent, type RouteTrace, type SchoolMethod } from './schoolChoose';
import type { KindSolver } from './schoolKinds';
import { angleLinesSolver } from './angleLinesSchool';
import { distancePointPlaneSolver } from './distancePointPlaneSchool';
import { angleLinePlaneSolver } from './angleLinePlaneSchool';
import { dihedralSolver } from './dihedralSchool';
import { skewLinesSolver } from './skewLinesSchool';
import { sectionSolver } from './sectionSchool';
import { solidSolver } from './solidSchool';
import { FIGURE_HANDLERS, type Handled } from './schoolFigures';
import { segmentMeasureSolvers } from './segmentMeasureSchool';

/**
 * The task kinds and the module that answers each. The four first entries are not plans of routes: the segment-plane
 * solver ranks selectable routes of its own (`routes.ts`), and the claim, lines-position and concurrency solvers
 * search derivations (`cheapest`, `Candidates` of `schoolChoose.ts`), so the route trace of a test does not list them.
 */
export const KIND_SOLVERS: readonly KindSolver[] = [
  {
    kinds: ['segment-plane-ratio', 'segment-plane-length'],
    solve: (kind, input, proof) => solveSegmentPlaneSchool(kind as 'segment-plane-ratio' | 'segment-plane-length', proof, input),
  },
  {
    kinds: ['prove-lines-parallel', 'prove-line-plane-parallel', 'prove-planes-parallel', 'prove-lines-skew'],
    solve: (kind, input, proof) => claimProof(kind as ParallelClaimKind, proof, input).solution,
  },
  { kinds: ['lines-position'], solve: (_kind, input, proof) => linesPositionSolution(proof, input) },
  { kinds: ['prove-segments-concurrent'], solve: (_kind, input, proof) => concurrencySolution(proof, input) },
  solidSolver,
  angleLinesSolver,
  ...segmentMeasureSolvers,
  distancePointPlaneSolver,
  angleLinePlaneSolver,
  dihedralSolver,
  skewLinesSolver,
  sectionSolver,
];

/**
 * One argument: a figure with an argument of its own, otherwise the proof of the figure and the solver of the kind.
 *
 * The proof is first built from the task's own points. A wider one (every point of the scene) can answer what that
 * could not, so a refusal is tried again on it, but only if the first proof left a point of the scene out: otherwise
 * the second proof is the first, and would refuse in the same words. What the figure settles before any proof is built
 * (`schoolFigures.ts`) does not depend on the points, and is asked once.
 */
function argue(kind: TaskKind, input: SolveInput, method: SchoolMethod, trace?: RouteTrace): Handled {
  for (const handler of FIGURE_HANDLERS) {
    const handled = handler(kind, input, method);
    if (handled) return handled;
  }
  const solver = (proof: SchoolProof): Handled => {
    const found = KIND_SOLVERS.find((candidate) => candidate.kinds.includes(kind));
    if (!found) throw new SchoolProofError(tr('Для этого вида задачи выбранный школьный метод пока недоступен.'));
    return { solution: found.solve(kind, input, proof, { method, trace }), proof };
  };
  const own = new SchoolProof(
    input.scene,
    input.allPoints,
    new Set(
      Object.values(input.slots)
        .flat()
        .map((p) => p.id),
    ),
    input.planeNames,
  );
  try {
    return solver(own);
  } catch (error) {
    if (!(error instanceof SchoolProofError) || !own.leftOutPoints) throw error;
  }
  return solver(new SchoolProof(input.scene, input.allPoints, undefined, input.planeNames));
}

/**
 * The outcome of the school method. A refusal keeps the tails that name the other methods open
 * (`wordRefusal` of `methodSupport.ts` fills them in), and one that ends «Выберите координатно-векторный метод»
 * may be redirected to the methods that answer.
 */
export function solveSchool(
  kind: TaskKind,
  input: SolveInput,
  method: Exclude<SolutionMethod, 'coordinate'>,
  trace?: RouteTrace,
): SolveOutcome {
  try {
    const { solution, proof } = argue(kind, input, method, trace);
    return {
      ok: true,
      solution: {
        ...solution,
        steps: finishSchoolSteps(proof, solution.steps, undefined, { foldGivens: kind === 'section' || kind === 'section-kind' }),
      },
    };
  } catch (error) {
    // The figure's missing definition is the same for every task; what to choose instead depends on the task.
    if (error instanceof UnsupportedFigureError) return { ok: false, error: `${error.message} ${otherMethodsTail(kind, method)}` };
    if (error instanceof SchoolProofError) return { ok: false, error: retargetable(error.message, kind, method) };
    return {
      ok: false,
      error: tr('Не удалось завершить точное школьное доказательство для этих данных. Выберите другой метод или уточните построение.'),
    };
  }
}

/**
 * For tests: the outcome together with what every route of every plan did. A refused first pass and the
 * wider second pass both record, so a route may appear twice.
 */
export function solveSchoolTraced(
  kind: TaskKind,
  input: SolveInput,
  method: Exclude<SolutionMethod, 'coordinate'>,
): { outcome: SolveOutcome; events: RouteEvent[] } {
  const events: RouteEvent[] = [];
  return { outcome: solveSchool(kind, input, method, { record: (event) => events.push(event) }), events };
}
