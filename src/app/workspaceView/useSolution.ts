import { argumentSelectionKey } from '../../solve/argumentSelection/codec';
import { solutionSourceFingerprint } from '../solutionProgress';
import { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/messages';
import { plainName } from '../../math/format';
import type { ResolvedBody } from '../../model/bodies';
import type { FigureGeometry } from '../../model/figure';
import type { ResolvedPolyhedron } from '../../model/polyhedra';
import { appLocale } from '../../i18n/locale';
import type { SolutionMethodOption } from '../../solve/methods';
import { getSolutionMethodSpec, SOLUTION_METHODS } from '../../solve/solutionMethodSpecs';
import { solutionPointLabels } from '../../solve/solutionLabels';
import type { Solution, SolveInput, SolveOutcome, SolveProofDiagnostics } from '../../solve/types';
import { reconcileLiveProgress, reconcileLiveStepPlane } from './stepProgress';
import type { Cue, Pt } from '../../solve/types';
import type { ResolvedScene, Scene } from '../../model/types';
import { describeLessonChanges, type LessonChanges } from '../lessonChanges';
import { questionScene } from '../questionScene';
import { buildSolveInput } from '../solveInput';
import { type Action, type AppState, draftSnapshot } from '../store';
import { useTaskComputation } from '../taskComputation';
import { FIGURE_TARGET, usesBodyFormulas } from '../../solve/types';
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
  selected: { readonly key: string; readonly solution: Solution; readonly evidence?: SolveProofDiagnostics } | null = null,
  sourceScene?: Scene,
  sourceEpoch = 0,
  argumentRecheck?: { source: string; selection: string; attempt: number },
  teacherView: Solution | null = null,
) {
  const { resolved, geometry, points, bodies, polyhedra } = model;
  // Scene definitions supply the provenance needed for school-theorem proofs, and the naming
  // sources are part of the task: editing a face token in the statement renames the face in the solution.
  const solveInput = useMemo<SolveInput>(
    () => buildSolveInput(state, { resolved, geometry, points, bodies, polyhedra }, sourceScene),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of `state` that the input reads
    [
      state.slots,
      state.taskKind,
      state.solidMeasure,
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
      sourceScene,
    ],
  );
  // Solver identity follows exact premises, not scene object identity. Styling,
  // visibility, titles, and sketch ink cannot rebuild three complete school proofs.
  const taskKey = useMemo(
    () =>
      JSON.stringify([
        state.taskKind,
        solveInput.chapter,
        solveInput.solidMeasure,
        state.slots,
        questionScene(solveInput.scene!),
        solveInput.planeNames?.map((source) => source.map((point) => point.id)),
      ]),
    [state.taskKind, state.slots, solveInput],
  );
  const locale = appLocale();
  const sourceKey = JSON.stringify([
    state.documentId,
    sourceEpoch,
    taskKey,
    state.solutionMethod,
    state.solutionRoute ?? null,
    state.scale,
    locale,
    (solveInput.bodies ?? []).map((body) => body.label),
  ]);
  const savedSelection = state.solutionProgress?.walkthrough?.selection;
  const argument = savedSelection?.kind === 'argument' ? savedSelection.argument : undefined;
  const selectionKey = argument ? argumentSelectionKey(argument) : null;
  const recheck = Boolean(
    argumentRecheck &&
    selectionKey === argumentRecheck.selection &&
    argumentRecheck.source === solutionSourceFingerprint(state, sourceScene),
  );
  const explanationKey = argument ? JSON.stringify([sourceKey, selectionKey, recheck ? argumentRecheck!.attempt : null]) : sourceKey;
  const taskReady = taskIsReady(state);
  // One authority feeds the card, answer, cues, projection, names and reveal reconciliation.
  // A selected checked argument is usable only for its exact current source and locale.
  const selectedSolution = selected?.key === explanationKey ? selected.solution : null;
  const selectedInvalid = selected !== null && selected.key !== explanationKey;
  const solverRequest = taskReady
    ? {
        key: explanationKey,
        kind: state.taskKind,
        input: { ...solveInput, method: state.solutionMethod, route: state.solutionRoute, scale: state.scale },
        locale,
        ...(argument
          ? { selection: { kind: 'argument' as const, argument, check: recheck ? ('recheck' as const) : ('restore' as const) } }
          : {}),
      }
    : null;
  const computation = useTaskComputation(solverRequest, state.dragging && !state.followAnswer, state.followAnswer && state.dragging);
  // A refusal may recommend alternatives only after their availability is known.
  const workerOutcome = computation.outcome;
  const currentOutcome: SolveOutcome | null =
    selectedInvalid || (argument && !selectedSolution)
      ? null
      : selectedSolution
        ? { ok: true, solution: selectedSolution, diagnostics: selected?.evidence }
        : computation.outcome?.ok === false && computation.methods === null
          ? null
          : computation.outcome;
  const computationPending =
    !selectedSolution && (computation.pending || (!computation.error && computation.outcome?.ok === false && computation.methods === null));
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const opening = openingKey === explanationKey;
  // An opening request belongs to the exact task that was pressed, including its method.
  useEffect(() => {
    if (openingKey !== null && !opening) setOpeningKey(null);
    if (opening && currentOutcome && !currentOutcome.ok) {
      setOpeningKey(null);
      dispatch({ type: 'solve' });
    }
  }, [openingKey, opening, currentOutcome, dispatch]);
  const bodyFormulas = usesBodyFormulas(state.taskKind, solveInput.targets?.[state.taskKind] ?? FIGURE_TARGET);
  const discoveredMethods: readonly SolutionMethodOption[] =
    computation.methods ??
    SOLUTION_METHODS.map(({ method }) => ({
      ...getSolutionMethodSpec(method, state.taskKind, bodyFormulas),
      available: method === state.solutionMethod && currentOutcome?.ok === true,
    }));
  // Discovery checks default routes. The chosen route's continuation comes only from its
  // own result, including while discovery is pending or a saved legacy route is followed.
  const methodOptions = discoveredMethods.map((option) =>
    option.method === state.solutionMethod
      ? {
          ...option,
          ...(selectedSolution || (argument && workerOutcome?.ok) ? { available: true, reason: undefined } : {}),
          argument: currentOutcome?.ok ? currentOutcome.solution.argument : undefined,
        }
      : option,
  );
  const methodsPending = taskReady && computation.methods === null && !computation.argument;
  const selectedMethodUnavailable =
    !selectedSolution &&
    taskReady &&
    computation.methods?.some((option) => option.method === state.solutionMethod && !option.available) === true;
  // A task nobody has chosen a method for never ends in a refusal while another method answers it:
  // the coordinate method, else the first that does, takes over and the message says so. A method the
  // teacher chose, or a saved document stores, stays and says why it cannot answer (`MethodChooser`).
  const fallbackMethod =
    !state.methodDefaulted || !selectedMethodUnavailable || computation.pending || state.dragging
      ? undefined
      : (['coordinate', ...SOLUTION_METHODS.map(({ method }) => method)] as const).find((method) =>
          computation.methods?.some((option) => option.method === method && option.available),
        );
  useEffect(() => {
    if (fallbackMethod === undefined) return;
    dispatch({ type: 'set-solution-method', method: fallbackMethod, fallback: true });
    dispatch({
      type: 'set-message',
      message: tr('Метод «{{0}}» не решает эту задачу; решение построено методом «{{1}}».', [
        getSolutionMethodSpec(state.solutionMethod, state.taskKind, bodyFormulas).label,
        getSolutionMethodSpec(fallbackMethod, state.taskKind, bodyFormulas).label,
      ]),
    });
    // The pair is dispatched once for the method that has just been found unable to answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallbackMethod]);
  // The teacher's own steps (D-104) are a second source of the same card: while they are presented the solver's
  // result is only kept to know whether the other source can be offered, and nothing is solved or requested again.
  const teaching = state.walkthroughSource === 'teacher' && state.walkthrough !== null;
  const outcome = !teaching && (state.solved || opening) ? currentOutcome : null;
  const incomingSolution = currentOutcome?.ok ? currentOutcome.solution : null;
  const incomingLabels = useMemo(() => [...solutionPointLabels(incomingSolution)].sort(), [incomingSolution]);
  // Lesson additions remain outside the question, but their authored names still belong
  // to the drawing. Never show a proof that gives one of those names another meaning.
  const solutionNameConflict = useMemo(() => {
    if (!incomingSolution || state.walkthrough === null) return null;
    const questionIds = new Set(solveInput.scene!.points.map((point) => point.id));
    const reserved = new Set(incomingLabels);
    const point = state.scene.points.find((point) => !questionIds.has(point.id) && reserved.has(plainName(point.name)));
    return point ? { id: point.id, name: point.name } : null;
  }, [incomingSolution, incomingLabels, solveInput.scene, state.scene, state.walkthrough]);
  const solution = state.solved && solutionNameConflict === null ? incomingSolution : null;

  // Re-enter the hidden explanation after a task/method change inside the walkthrough.
  useEffect(() => {
    if (state.walkthrough !== null && !teaching && !state.solved && !state.dragging && currentOutcome?.ok) {
      dispatch({ type: 'solve' });
    }
  }, [state.walkthrough, teaching, state.solved, state.dragging, currentOutcome, dispatch]);

  /*
   * What differs from the drawing the walkthrough began with, in words: the card says it while the
   * walkthrough lasts, the strip offers to remove or keep it afterwards. Comparing the drawing
   * with its checkpoint waits until the drag ends.
   */
  const lastChanges = useRef<LessonChanges | null>(null);
  const changes = useMemo(() => {
    const checkpoint = state.lessonCheckpoint;
    if (checkpoint === null) return null;
    if (state.dragging) return lastChanges.current;
    return describeLessonChanges(checkpoint.document, draftSnapshot(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of `state` that the description reads
  }, [
    state.lessonCheckpoint,
    state.scene,
    state.taskKind,
    state.solidMeasure,
    state.slots,
    state.statement,
    state.scale,
    state.figureEdited,
    state.dragging,
  ]);
  lastChanges.current = changes;
  const exitOffer = state.walkthrough === null ? changes : null;

  // A pending recompute must not release names that the returning proof may still use.
  // On a collision, reserve both the previous proof and the incoming proof until recovery.
  useEffect(() => {
    if (incomingSolution && state.solved) {
      const labels = solutionNameConflict ? [...new Set([...state.reservedLabels, ...incomingLabels])].sort() : incomingLabels;
      dispatch({ type: 'sync-solution-labels', labels });
    } else if (state.solved && (computationPending || computation.error || state.followAnswer)) {
      return;
    } else {
      dispatch({ type: 'sync-solution-labels', labels: [] });
    }
  }, [
    incomingSolution,
    incomingLabels,
    solutionNameConflict,
    state.solved,
    state.reservedLabels,
    state.followAnswer,
    computationPending,
    computation.error,
    dispatch,
  ]);

  /*
   * The solution is visible only in the walkthrough (D-099). Outside it no step and no answer
   * is drawn anywhere — not in the scene, the net, the projection, nor in the statement's
   * tokens — although the solution and the steps reached are kept: entering again draws the
   * cues of the step reached.
   */
  const displayed = teaching ? teacherView : solution;
  const drawnSolution = drawnSolutionOf(displayed, state.walkthrough !== null);
  const framingCues = useMemo<readonly Cue[]>(() => (drawnSolution ? drawnSolution.cues : []), [drawnSolution]);
  const revealedCues = useMemo(
    () => revealedCuesOf(drawnSolution, state.revealed, state.revealedStage),
    [drawnSolution, state.revealed, state.revealedStage],
  );
  const framingSteps = useMemo(() => framingStepsOf(drawnSolution), [drawnSolution]);
  const cues = useMemo(
    () => activeCuesOf(drawnSolution, state.revealed, state.activeStepId, state.revealedStage),
    [drawnSolution, state.activeStepId, state.revealed, state.revealedStage],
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
  const shownSteps = useRef<Solution['steps']>([]);
  useEffect(() => {
    const nextSteps = solution?.steps ?? [];
    const nextIds = nextSteps.map((step) => step.id);
    const previousSteps = shownSteps.current;
    const previousIds = previousSteps.map((step) => step.id);
    if (
      nextIds.length === 0 &&
      (computation.pending || state.followAnswer || solutionNameConflict !== null || (state.solved && currentOutcome === null))
    )
      return;
    shownSteps.current = nextSteps;
    if (previousIds.length === 0 || nextIds.length === 0) return;

    const next = reconcileLiveProgress(
      previousIds,
      nextIds,
      {
        revealed: state.revealed,
        activeStepId: state.activeStepId,
        stage: state.revealedStage,
      },
      state.followAnswer,
    );
    const stepPlaneId = reconcileLiveStepPlane(previousSteps, nextSteps, state.stepPlaneId, next.revealed, state.followAnswer);
    dispatch({ type: 'sync-step-progress', revealed: next.revealed, activeStepId: next.activeStepId, stage: next.stage, stepPlaneId });
    if (next.dropped) {
      dispatch({ type: 'set-message', message: tr('Решение пересчитано: часть шагов изменилась') });
    }
    // We react to a change of the solution itself; progress is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solution]);

  return {
    solverRequest,
    computedSolution: argument ? (workerOutcome?.ok ? workerOutcome.solution : null) : incomingSolution,
    computedDiagnostics: argument
      ? workerOutcome?.ok
        ? workerOutcome.diagnostics
        : undefined
      : currentOutcome?.ok
        ? currentOutcome.diagnostics
        : undefined,
    argumentResult: computation.argument,
    outcome,
    methodOptions,
    taskReady,
    solution: displayed,
    readSolution: displayed,
    /** The solver has an argument for the task as it stands: what the card's switch between the two sources asks. */
    solverAvailable: incomingSolution !== null,
    changes,
    exitOffer,
    framingCues,
    revealedCues,
    framingSteps,
    cues,
    methodsPending,
    selectedMethodUnavailable,
    computationPending,
    computationError: computation.error,
    solutionNameConflict,
    retryComputation: computation.retry,
    opening,
    walkthroughPrepared: opening && currentOutcome?.ok === true && solutionNameConflict === null,
    finishOpening: () => setOpeningKey(null),
    prepareExplanation: () => {
      setOpeningKey(explanationKey);
      if (computation.status === 'error') computation.retry();
    },
  };
}
