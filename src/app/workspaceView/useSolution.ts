import { useEffect, useMemo, useRef } from 'react';
import { tr } from '../../i18n/messages';
import type { ResolvedBody } from '../../model/bodies';
import type { FigureGeometry } from '../../model/figure';
import type { ResolvedPolyhedron } from '../../model/polyhedra';
import { getMethodOptions } from '../../solve/methods';
import { solutionPointLabels } from '../../solve/solutionLabels';
import { solve } from '../../solve/solvers';
import type { SolveInput } from '../../solve/types';
import { reconcileProgress } from '../../solve/steps';
import type { Cue, Pt, Solution } from '../../solve/types';
import type { ResolvedScene } from '../../model/types';
import { describeLessonChanges, type LessonChanges } from '../lessonChanges';
import { questionScene } from '../questionScene';
import { buildSolveInput } from '../solveInput';
import { type Action, type AppState, draftSnapshot } from '../store';
import { createTaskComputationCache } from '../taskComputation';
import { taskIsReady } from '../taskReadiness';
import { activeCuesOf, drawnSolutionOf, framingSteps as framingStepsOf, revealedCuesOf } from './cues';

/**
 * The exact task, its methods and the solution the walkthrough explains.
 *
 * Capability discovery and the selected explanation receive the same exact task. It is read
 * from the question view: inside the walkthrough what the teacher drew after it began and the
 * question does not name is not part of it (D-024), outside nothing is left out.
 */
export function useSolution(
  state: AppState,
  dispatch: (action: Action) => void,
  model: {
    resolved: ResolvedScene;
    geometry: FigureGeometry;
    points: Pt[];
    bodies: ResolvedBody[];
    polyhedra: ResolvedPolyhedron[];
  },
) {
  const { resolved, geometry, points, bodies, polyhedra } = model;
  // Scene definitions supply the provenance needed for school-theorem proofs, and the naming
  // sources are part of the task: editing a face token in the statement renames the face in the solution.
  const solveInput = useMemo<SolveInput>(
    () => buildSolveInput(state, { resolved, geometry, points, bodies, polyhedra }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of `state` that the input reads
    [
      state.slots,
      state.taskKind,
      state.scene,
      state.statement,
      state.scale,
      state.walkthrough,
      state.lessonCheckpoint,
      resolved,
      geometry,
      points,
      bodies,
      polyhedra,
    ],
  );
  // Solver identity follows exact premises, not scene object identity. Styling,
  // visibility, titles, and sketch ink cannot rebuild three complete school proofs.
  const taskKey = useMemo(
    () =>
      JSON.stringify([
        state.taskKind,
        state.slots,
        questionScene(solveInput.scene!),
        solveInput.planeNames?.map((source) => source.map((point) => point.id)),
      ]),
    [state.taskKind, state.slots, solveInput],
  );
  const computations = useRef(createTaskComputationCache());
  const methodOptions = computations.current.methods(taskKey, () => getMethodOptions(state.taskKind, solveInput), state.dragging);
  const explanationKey = JSON.stringify([
    taskKey,
    state.solutionMethod,
    state.solutionRoute ?? null,
    state.scale,
    (solveInput.bodies ?? []).map((body) => body.label),
  ]);
  /**
   * The explanation, computed with the key and the function the render uses. `requested`
   * asks for it even when the task has not been solved yet: the walkthrough prepares it
   * where the teacher pressed, so a refusal is shown there.
   */
  const explain = (requested: boolean, dragging: boolean) =>
    computations.current.explanation(
      explanationKey,
      () => solve(state.taskKind, { ...solveInput, method: state.solutionMethod, route: state.solutionRoute, scale: state.scale }),
      requested,
      dragging,
    );
  // A drag hides the intermediate explanations — except while the teacher follows the
  // answer, which is exactly what exploration asks for (D-024). The drag commits one
  // position per snapped step, already coalesced to one per animation frame, and a library
  // solution recomputes in milliseconds, so the answer needs no coalescing of its own.
  const outcome = explain(state.solved, state.dragging && !state.exploring);

  // The walkthrough explains a solution, so while it is open and nothing is solved — the
  // question changed, or another method was chosen — the explanation is prepared again,
  // hidden (D-024), without sending the teacher back to the problem column.
  const taskReady = taskIsReady(state);
  useEffect(() => {
    if (
      state.walkthrough !== null &&
      !state.solved &&
      !state.dragging &&
      taskReady &&
      methodOptions.some((option) => option.method === state.solutionMethod && option.available)
    ) {
      dispatch({ type: 'solve' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dispatch` is the workspace's own
  }, [state.walkthrough, state.solved, state.dragging, state.solutionMethod, taskReady, methodOptions]);

  const solution = outcome?.ok ? outcome.solution : null;

  /*
   * What differs from the drawing the walkthrough began with, in words: the card says it while the
   * walkthrough lasts, the strip offers to remove or keep it afterwards. A key is not computed
   * for every frame of a drag; the answer stands until the pointer is let go.
   */
  const lastChanges = useRef<LessonChanges | null>(null);
  const changes = useMemo(() => {
    const checkpoint = state.lessonCheckpoint;
    if (checkpoint === null) return null;
    if (state.dragging) return lastChanges.current;
    return describeLessonChanges(checkpoint.document, draftSnapshot(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of `state` that the description reads
  }, [state.lessonCheckpoint, state.scene, state.taskKind, state.slots, state.statement, state.scale, state.figureEdited, state.dragging]);
  lastChanges.current = changes;
  const exitOffer = state.walkthrough === null ? changes : null;

  /*
   * What the card and the remote write. A drag hides the explanation for its duration (a proof
   * and its cues must never describe intermediate dragged geometry), but the words around the
   * drawing must not vanish and come back under the teacher's hand: while a pointer holds a
   * point, they keep the solution they had.
   */
  const lastSolution = useRef<Solution | null>(null);
  if (solution) lastSolution.current = solution;
  else if (!state.dragging) lastSolution.current = null;
  const readSolution = solution ?? (state.dragging && state.walkthrough !== null ? lastSolution.current : null);

  // The letters the shown solution writes are taken: a point the teacher draws next must not
  // be called by one of them. Reported whenever the solution changes, empty without one.
  const solutionLabels = useMemo(() => [...solutionPointLabels(solution)].sort(), [solution]);
  useEffect(() => {
    dispatch({ type: 'sync-solution-labels', labels: solutionLabels });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solutionLabels]);

  /*
   * The solution is visible only in the walkthrough (D-099). Outside it no step and no answer
   * is drawn anywhere — not in the scene, the net, the projection, nor in the statement's
   * tokens — although the solution and the steps reached are kept: entering again draws the
   * cues of the step reached.
   */
  const drawnSolution = drawnSolutionOf(solution, state.walkthrough !== null);
  const framingCues = useMemo<readonly Cue[]>(() => (drawnSolution ? drawnSolution.cues : []), [drawnSolution]);
  const revealedCues = useMemo(() => revealedCuesOf(drawnSolution, state.revealed), [drawnSolution, state.revealed]);
  const framingSteps = useMemo(() => framingStepsOf(drawnSolution), [drawnSolution]);
  const cues = useMemo(
    () => activeCuesOf(drawnSolution, state.revealed, state.activeStepId),
    [drawnSolution, state.activeStepId, state.revealed],
  );

  /**
   * The solution has been recomputed — the revealed steps are carried over to the new list by
   * their names. Otherwise switching the length unit on would collapse everything the teacher
   * has already shown the class.
   *
   * While the answer is followed, a position the solver refuses leaves no steps at all,
   * and the reveal waits in the store until a position it accepts again. The list to carry
   * over from is therefore the last one that had steps, not an empty one in between.
   */
  const shownStepIds = useRef<readonly string[]>([]);
  useEffect(() => {
    const nextIds = solution?.steps.map((step) => step.id) ?? [];
    const previousIds = shownStepIds.current;
    if (nextIds.length === 0 && state.exploring) return;
    shownStepIds.current = nextIds;
    if (previousIds.length === 0 || nextIds.length === 0) return;

    const next = reconcileProgress(previousIds, nextIds, {
      revealed: state.revealed,
      activeStepId: state.activeStepId,
      stage: state.revealedStage,
    });
    dispatch({ type: 'sync-step-progress', revealed: next.revealed, activeStepId: next.activeStepId, stage: next.stage });
    if (next.dropped) {
      dispatch({ type: 'set-message', message: tr('Решение пересчитано: часть шагов изменилась') });
    }
    // We react to a change of the solution itself; progress is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solution]);

  return {
    outcome,
    methodOptions,
    taskReady,
    solution,
    readSolution,
    changes,
    exitOffer,
    framingCues,
    revealedCues,
    framingSteps,
    cues,
    /** Computes the explanation now, hidden or not: the walkthrough prepares it where the teacher pressed. */
    prepareExplanation: () => explain(true, false),
  };
}
