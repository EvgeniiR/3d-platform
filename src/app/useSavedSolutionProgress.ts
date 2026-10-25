import { argumentSelectionKey } from '../solve/argumentSelection/codec';
import type { StoredArgumentIntent } from '../solve/argumentSelection/types';
import type { SolverArgumentResult } from './solverProtocol';
import { useEffect, useRef, useState } from 'react';
import { tr } from '../i18n/messages';
import type { Scene } from '../model/types';
import type { Solution, SolveProofDiagnostics } from '../solve/types';
import type { ExplorationCompletion } from '../solve/exploration/types';
import { stableKey } from '../solve/claim/identity';
import type { SolverRequest } from './solverProtocol';
import type { Action, AppState } from './store';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  isStoredNativeExplorationProgress,
  isStoredSchoolProofExplorationProgress,
  restoreWalkthroughProgress,
  solutionProgressCompatibility,
  solutionSourceFingerprint,
  validateSolutionProgressCapture,
  type StoredAnyExplorationProgress,
  type StoredSolutionProgress,
} from './solutionProgress';
import { useSolutionExploration } from './useSolutionExploration';
import { hasPendingConstruction } from './store/pending';
import { captureExplorationIntent } from './explorationIntent';

interface SelectedExploration {
  readonly kind: 'exploration';
  readonly key: string;
  readonly solution: Solution;
  readonly intent: StoredAnyExplorationProgress;
  readonly evidence: ExplorationCompletion['evidence'];
}

interface SelectedArgument {
  readonly kind: 'argument';
  readonly key: string;
  readonly solution: Solution;
  readonly intent: StoredArgumentIntent;
  readonly evidence: SolveProofDiagnostics;
}
export type SelectedSolution = SelectedExploration | SelectedArgument;

/** Native recovery waits for its checked facade, including an independently saved active prefix. */
export function hasNativeExplorationIntent(progress: StoredSolutionProgress | null | undefined): boolean {
  const selection = progress?.walkthrough?.selection;
  const selected = selection?.kind === 'exploration' ? selection.exploration : undefined;
  return Boolean(
    (progress?.exploration && isStoredNativeExplorationProgress(progress.exploration)) ||
    (selected && isStoredNativeExplorationProgress(selected)),
  );
}

interface Options {
  state: AppState;
  dispatch: (action: Action) => void;
  epoch: number;
  hydrated: boolean;
  source: Scene;
  request: SolverRequest | null;
  solution: Solution | null;
  diagnostics?: SolveProofDiagnostics;
  ordinaryError?: string | null;
  argumentResult?: SolverArgumentResult;
  explorationKey?: string;
  onRecheckArgument?: () => void;
  onRetryOrdinary?: () => void;
  exploration: ReturnType<typeof useSolutionExploration>;
  explorationOpen: boolean;
  selected: SelectedSolution | null;
  onSelected: (selected: SelectedSolution | null) => void;
  onOpenExploration: () => void;
  onEnterSurface: () => void;
}

/** Saved intent is interpreted only by fresh ordinary publication or fresh issued exploration choices. */
export function useSavedSolutionProgress(options: Options) {
  const {
    state,
    dispatch,
    epoch,
    hydrated,
    source,
    request,
    solution,
    diagnostics,
    ordinaryError,
    argumentResult,
    explorationKey = request?.key,
    onRecheckArgument,
    onRetryOrdinary,
    exploration,
    explorationOpen,
    selected,
    onSelected,
    onOpenExploration,
    onEnterSurface,
  } = options;
  const token = `${state.documentId}:${epoch}`;
  const initialized = useRef<string | null>(null);
  const restoreLock = useRef<string | null>(null);
  const rejectedInitial = useRef(false);
  const [pending, setPending] = useState<{ token: string; progress: StoredSolutionProgress; requestKey?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);
  const refusedBasis = useRef<string | null>(null);
  const currentPending = pending?.token === token ? pending : null;
  const nativeRecoveryRequired = hasNativeExplorationIntent(currentPending?.progress);
  const savedSelection = currentPending?.progress.walkthrough?.selection;
  const argumentIntent = savedSelection?.kind === 'argument' ? savedSelection.argument : undefined;
  const storedSelectionIntent = savedSelection?.kind === 'exploration' ? savedSelection.exploration : undefined;
  const selectionIntent =
    storedSelectionIntent && isStoredSchoolProofExplorationProgress(storedSelectionIntent) ? storedSelectionIntent : undefined;
  const nativeSelectionIntent =
    storedSelectionIntent && isStoredNativeExplorationProgress(storedSelectionIntent) ? storedSelectionIntent : undefined;
  // A selected argument and the editable exploration prefix may diverge. Their live sessions
  // stay independent; this temporary session exists only to re-publish the selected argument.
  const selectionRecovery = useSolutionExploration(
    request && selectionIntent && !nativeRecoveryRequired
      ? { ...request, key: `${request.key}:selected-recovery`, constraints: { method: 'synthetic' } }
      : null,
    Boolean(selectionIntent),
    () => undefined,
    selectionIntent,
  );

  useEffect(() => {
    if (!hydrated || initialized.current === token) return;
    initialized.current = token;
    restoreLock.current = null;
    rejectedInitial.current = false;
    setPending(null);
    setNotice(null);
    setCaptureNotice(null);
    refusedBasis.current = null;
    const compatibility = solutionProgressCompatibility(state.solutionProgress, state, source);
    if ((compatibility === 'ready' || state.solutionProgress?.walkthrough?.selection.kind === 'argument') && state.solutionProgress) {
      const progress = state.solutionProgress;
      restoreLock.current = token;
      setPending({ token, progress, requestKey: request?.key });
      if (progress.surface === 'exploration') {
        onEnterSurface();
        onOpenExploration();
      }
    } else if (compatibility !== 'absent') {
      rejectedInitial.current = true;
      setNotice(tr('Сохранённый путь не подходит к текущей задаче. Откройте новый разбор или исследование.'));
      dispatch({ type: 'set-solution-progress', documentId: state.documentId, progress: null });
    }
    // A document application or Save As starts a new ownership epoch. Later automatic
    // progress updates must not re-run a saved path in the running lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, token]);

  useEffect(() => {
    const progress = state.solutionProgress;
    if (!hydrated || initialized.current !== token) return;
    if (progress?.walkthrough?.selection.kind !== 'argument') {
      if (currentPending?.progress.walkthrough?.selection.kind === 'argument') {
        setPending(null);
        restoreLock.current = null;
        setNotice(null);
      }
      return;
    }
    if (!request || (selected?.kind === 'argument' && selected.key === request.key)) return;
    if (currentPending?.requestKey === request.key) return;
    restoreLock.current = token;
    setNotice(null);
    setPending({ token, progress, requestKey: request.key });
    if (progress.surface === 'exploration') {
      onEnterSurface();
      onOpenExploration();
    }
    // The request key includes exact input, complete selector, document epoch and locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, token, request?.key, state.solutionProgress?.walkthrough?.selection.kind]);

  useEffect(() => {
    if (refusedBasis.current !== null && refusedBasis.current !== solutionSourceFingerprint(state, source)) {
      refusedBasis.current = null;
      setCaptureNotice(null);
    }
  }, [state, source]);

  useEffect(() => {
    if (!currentPending) return;
    if (!request) {
      if (argumentIntent) setNotice(tr('Данные задачи заполнены не полностью.'));
      return;
    }
    if (argumentIntent && (currentPending.requestKey !== request.key || state.solutionProgress?.walkthrough?.selection.kind !== 'argument'))
      return;
    // A background result must not settle the teacher's current pointer transaction.
    // Keep the fresh publication pending until the same ordinary interaction ends.
    if (state.dragging || hasPendingConstruction(state)) return;
    if (!argumentIntent && solutionProgressCompatibility(currentPending.progress, state, source) !== 'ready') {
      setNotice(tr('Сохранённый путь не подходит к текущей задаче. Откройте новый разбор или исследование.'));
      onSelected(null);
      dispatch({ type: 'set-solution-progress', documentId: state.documentId, progress: null });
      setPending(null);
      restoreLock.current = null;
      return;
    }
    const activeIntent = currentPending.progress.exploration;
    const saved = currentPending.progress.walkthrough;
    const failed = (status: string, rejection: unknown): boolean => status === 'error' || status === 'cancelled' || Boolean(rejection);
    const recoveryFailure = () => setNotice(tr('Не удалось восстановить ход решения. Повторите проверку или откройте новый разбор.'));
    if (argumentIntent) {
      if (ordinaryError || (argumentResult && argumentResult.status !== 'published')) {
        setNotice(
          argumentResult?.status === 'stale'
            ? tr('Условие изменилось. Проверьте выбранный ход для текущих данных или выберите автоматический поиск.')
            : tr('Не удалось проверить выбранный ход решения. Повторите проверку или выберите автоматический поиск.'),
        );
        return;
      }
      if (!argumentResult || argumentResult.status !== 'published' || argumentResult.selectionKey !== argumentSelectionKey(argumentIntent))
        return;
    }
    if (saved?.selection.kind === 'ordinary' && ordinaryError) {
      recoveryFailure();
      return;
    }
    // A recognized stored language never supplies proof authority or permits falling
    // through to a different language's worker or ordinary publication.
    if (nativeRecoveryRequired) {
      if (
        (activeIntent && !isStoredNativeExplorationProgress(activeIntent)) ||
        (storedSelectionIntent && !nativeSelectionIntent) ||
        exploration.status === 'unsupported'
      ) {
        setNotice(tr('Для этих данных исследование пока недоступно. Можно открыть обычный разбор решения.'));
        return;
      }
      if (failed(exploration.status, exploration.rejection)) {
        recoveryFailure();
        return;
      }
      if (
        exploration.status !== 'supported' ||
        exploration.key !== explorationKey ||
        exploration.busy ||
        exploration.restoring ||
        exploration.view?.binding.profile !== 'native-section-area-exploration-v1'
      )
        return;
      if (nativeSelectionIntent && !exploration.restoredSelection) {
        recoveryFailure();
        return;
      }
    }
    if (activeIntent) {
      if (exploration.status === 'unsupported' || failed(exploration.status, exploration.rejection)) {
        recoveryFailure();
        return;
      }
      if (
        exploration.status !== 'supported' ||
        exploration.key !== explorationKey ||
        exploration.busy ||
        exploration.restoring ||
        !exploration.view
      )
        return;
      const { activeGoal: freshFocus, ...freshPrefix } = captureExplorationIntent(exploration.view);
      const { activeGoal: savedFocus, ...savedPrefix } = activeIntent;
      if (stableKey(freshPrefix) !== stableKey(savedPrefix) || (savedFocus && stableKey(freshFocus) !== stableKey(savedFocus))) {
        recoveryFailure();
        return;
      }
    }
    if (!saved) {
      restoreLock.current = null;
      setPending(null);
      return;
    }
    if (selectionIntent) {
      if (failed(selectionRecovery.status, selectionRecovery.rejection) || selectionRecovery.status === 'unsupported') {
        setNotice(tr('Не удалось восстановить выбранное решение. Повторите проверку или откройте новый разбор.'));
        return;
      }
      if (
        selectionRecovery.status === 'supported' &&
        !selectionRecovery.busy &&
        !selectionRecovery.restoring &&
        selectionRecovery.view?.status === 'ready' &&
        !selectionRecovery.completion
      ) {
        selectionRecovery.complete();
        return;
      }
      // A full stored proof can already reach the goal without any automatic suffix.
      if (
        selectionRecovery.status === 'supported' &&
        !selectionRecovery.busy &&
        !selectionRecovery.restoring &&
        selectionRecovery.view?.status === 'complete' &&
        !selectionRecovery.completion
      ) {
        selectionRecovery.complete();
        return;
      }
    }
    const recovered = nativeSelectionIntent
      ? exploration.restoredSelection?.solution
      : selectionIntent
        ? selectionRecovery.completion?.solution
        : solution;
    const evidence = nativeSelectionIntent
      ? exploration.restoredSelection?.evidence
      : selectionIntent
        ? selectionRecovery.completion?.evidence
        : diagnostics;
    if (!recovered) return;
    const restored = restoreWalkthroughProgress(saved, recovered, evidence);
    if (argumentIntent && argumentResult?.status === 'published' && evidence) {
      const changed = restored.status !== 'ready';
      const reveal =
        restored.status === 'ready'
          ? restored.reveal
          : {
              revealed: 0,
              revealedStage: 'full' as const,
              activeStepId: null,
              stepPlaneId: null,
              hideAnswer: true,
              walkthrough: saved.view,
            };
      const fresh: StoredSolutionProgress = {
        ...currentPending.progress,
        basis: solutionSourceFingerprint(state, source),
        source: captureSolutionSource(state, source),
        walkthrough: captureWalkthroughProgress(
          { ...state, ...reveal },
          recovered,
          { kind: 'argument', argument: argumentResult.intent },
          evidence,
        ),
      };
      const captured = validateSolutionProgressCapture(fresh, state);
      if (captured.status !== 'ready') {
        setCaptureNotice(
          captured.reason === 'capacity'
            ? tr('Прогресс этого решения слишком велик для сохранения. Условие и построения по-прежнему можно сохранить.')
            : tr('Не удалось сохранить прогресс решения. Условие и построения по-прежнему можно сохранить.'),
        );
        return;
      }
      // Both providers have verified their current inputs. Publish selection and disclosure together.
      onSelected({ kind: 'argument', key: request.key, solution: recovered, intent: argumentResult.intent, evidence });
      dispatch({ type: 'set-solution-progress', documentId: state.documentId, progress: captured.progress });
      if (fresh.surface === 'walkthrough') onEnterSurface();
      dispatch({
        type: 'restore-walkthrough-progress',
        documentId: state.documentId,
        basis: fresh.basis,
        proof: fresh.walkthrough!.proof,
        reveal,
      });
      setNotice(changed ? tr('Сохранённый разбор изменился. Новый разбор начнётся со скрытыми шагами и ответом.') : null);
      setPending(null);
      restoreLock.current = null;
      return;
    }
    if (restored.status !== 'ready') {
      setNotice(tr('Сохранённый разбор изменился. Новый разбор начнётся со скрытыми шагами и ответом.'));
      dispatch({
        type: 'set-solution-progress',
        documentId: state.documentId,
        progress: currentPending.progress.exploration
          ? {
              ...currentPending.progress,
              surface: currentPending.progress.surface === 'walkthrough' ? null : currentPending.progress.surface,
              walkthrough: undefined,
            }
          : null,
      });
      setPending(null);
      restoreLock.current = null;
      return;
    }
    const restoredCompletion = nativeSelectionIntent ? exploration.restoredSelection : selectionRecovery.completion;
    const restoredIntent = nativeSelectionIntent ?? selectionIntent;
    if (restoredIntent && restoredCompletion)
      onSelected({
        kind: 'exploration',
        key: request.key,
        solution: recovered,
        intent: structuredClone(restoredIntent),
        evidence: restoredCompletion.evidence,
      });
    if (currentPending.progress.surface === 'walkthrough') onEnterSurface();
    dispatch({
      type: 'restore-walkthrough-progress',
      documentId: state.documentId,
      basis: currentPending.progress.basis,
      proof: saved.proof,
      reveal: restored.reveal,
    });
    setPending(null);
    restoreLock.current = null;
    // Published proof identity is checked before adopting reveal. The snapshot changes on
    // each completed worker command; callbacks are workspace wiring, not mathematical inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentPending,
    request?.key,
    solution,
    diagnostics,
    ordinaryError,
    argumentResult,
    explorationKey,
    argumentIntent,
    nativeRecoveryRequired,
    storedSelectionIntent,
    nativeSelectionIntent,
    selectionIntent,
    selectionRecovery,
    exploration,
    state,
  ]);

  useEffect(() => {
    if (!hydrated || initialized.current !== token || restoreLock.current === token || currentPending || state.dragging) return;
    const previous = state.solutionProgress;
    if (previous?.walkthrough?.selection.kind === 'argument' && (selected?.kind !== 'argument' || selected.key !== request?.key)) return;
    if (rejectedInitial.current && previous) return;
    rejectedInitial.current = false;
    const active =
      exploration.status === 'supported' && !exploration.restoring && (explorationOpen || previous?.exploration) ? exploration.view : null;
    const hasWalkthrough = state.solved && solution !== null;
    if (!active && !hasWalkthrough && !previous) return;
    const next: StoredSolutionProgress = {
      version: 1,
      basis: solutionSourceFingerprint(state, source),
      source: captureSolutionSource(state, source),
      surface: explorationOpen ? 'exploration' : state.walkthrough !== null ? 'walkthrough' : null,
      ...(active ? { exploration: captureExplorationIntent(active) } : previous?.exploration ? { exploration: previous.exploration } : {}),
      ...(hasWalkthrough
        ? {
            walkthrough: captureWalkthroughProgress(
              state,
              solution,
              selected && selected.key === request?.key
                ? selected.kind === 'argument'
                  ? { kind: 'argument', argument: selected.intent }
                  : { kind: 'exploration', exploration: structuredClone(selected.intent) }
                : { kind: 'ordinary' },
              diagnostics,
            ),
          }
        : previous?.walkthrough
          ? { walkthrough: previous.walkthrough }
          : {}),
    };
    const checked = validateSolutionProgressCapture(next, state);
    if (checked.status === 'refused') {
      refusedBasis.current = next.basis;
      setCaptureNotice(
        checked.reason === 'capacity'
          ? tr('Прогресс этого решения слишком велик для сохранения. Условие и построения по-прежнему можно сохранить.')
          : tr('Не удалось сохранить прогресс решения. Условие и построения по-прежнему можно сохранить.'),
      );
      return;
    }
    refusedBasis.current = null;
    setCaptureNotice(null);
    if (stableKey(checked.progress) !== stableKey(previous))
      dispatch({ type: 'set-solution-progress', documentId: state.documentId, progress: checked.progress });
    // The captures are whitelist projections. Current document state is intentionally read
    // here: the reducer owns durable disclosure updates after each real reveal action.
  }, [
    hydrated,
    token,
    currentPending,
    state,
    source,
    exploration,
    explorationOpen,
    selected,
    request?.key,
    solution,
    diagnostics,
    dispatch,
  ]);

  return {
    notice,
    captureNotice,
    restoring: currentPending !== null,
    retryable:
      Boolean(argumentIntent && request) ||
      selectionRecovery.status === 'error' ||
      selectionRecovery.status === 'cancelled' ||
      Boolean(selectionRecovery.rejection) ||
      (currentPending !== null &&
        (Boolean(ordinaryError) || exploration.status === 'error' || exploration.status === 'cancelled' || Boolean(exploration.rejection))),
    retry: () => {
      if (argumentIntent && !request) return;
      setNotice(null);
      selectionRecovery.retry();
      if (currentPending) {
        exploration.retry();
        if (argumentIntent) onRecheckArgument?.();
        else if (ordinaryError) onRetryOrdinary?.();
      }
    },
    automatic: () => {
      setPending(null);
      setNotice(null);
      onSelected(null);
      restoreLock.current = null;
      dispatch({ type: 'automatic-solution-choice' });
    },
    discard: () => {
      if (state.solved) dispatch({ type: 'solve' });
      setPending(null);
      setNotice(null);
      onSelected(null);
      restoreLock.current = null;
      rejectedInitial.current = true;
      exploration.reset();
      dispatch({ type: 'set-solution-progress', documentId: state.documentId, progress: null });
    },
  };
}
