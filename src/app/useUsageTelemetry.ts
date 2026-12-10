import { useEffect, useRef } from 'react';
import { PRACTICE_FIRST_STEP_REVEALED } from './practice';
import type { AppState } from './store';
import { reportTelemetry } from './telemetry';

export function useUsageTelemetry({
  practice,
  hydrated,
  state,
  documentEpoch,
}: {
  practice: boolean;
  hydrated: boolean;
  state: AppState;
  documentEpoch: number;
}): void {
  const previous = useRef<{ state: AppState; documentEpoch: number } | null>(null);
  useEffect(() => {
    if (practice) return;
    // A board kept open for days, shown and turned but not edited, is still used each day.
    // The reporter sends once per day, so the extra calls cost a date comparison.
    const opened = () => {
      if (document.visibilityState === 'visible') reportTelemetry('application-opened');
    };
    opened();
    document.addEventListener('visibilitychange', opened);
    document.addEventListener('pointerdown', opened, { capture: true, passive: true });
    document.addEventListener('keydown', opened, { capture: true, passive: true });
    return () => {
      document.removeEventListener('visibilitychange', opened);
      document.removeEventListener('pointerdown', opened, { capture: true });
      document.removeEventListener('keydown', opened, { capture: true });
    };
  }, [practice]);
  useEffect(() => {
    if (!hydrated || practice || state.dragging) return;
    const before = previous.current;
    previous.current = { state, documentEpoch };
    if (
      !before ||
      before.documentEpoch !== documentEpoch ||
      before.state.documentId !== state.documentId ||
      before.state.revision === state.revision
    )
      return;
    // Restoring a solution or changing a display preference can advance the revision too.
    const old = before.state;
    if (
      old.scene !== state.scene ||
      old.statement !== state.statement ||
      old.taskKind !== state.taskKind ||
      old.slots !== state.slots ||
      old.scale !== state.scale ||
      old.classVariants !== state.classVariants
    ) {
      reportTelemetry('scene-edited');
    }
  }, [hydrated, practice, state, documentEpoch]);
}

/** The practice workspace survives leaving and resuming, and is remounted only for a new run. */
export function usePracticeTelemetry(active: boolean, step: number): void {
  const stage = useRef<'idle' | 'started' | 'completed'>('idle');
  const firstStepRevealed = step >= PRACTICE_FIRST_STEP_REVEALED;
  useEffect(() => {
    if (!active) return;
    if (stage.current === 'idle') {
      stage.current = 'started';
      reportTelemetry('guide-started');
    }
    if (firstStepRevealed && stage.current === 'started') {
      stage.current = 'completed';
      reportTelemetry('guide-completed');
    }
  }, [active, firstStepRevealed]);
}

/** Observe the attached workspace, including when adopting the example unmounts practice. */
export function usePracticeReturnTelemetry(active: boolean, generation: number): void {
  const attempt = useRef<{ generation: number; returned: boolean } | null>(null);
  useEffect(() => {
    if (active) {
      if (attempt.current?.generation !== generation) attempt.current = { generation, returned: false };
      return;
    }
    if (attempt.current && !attempt.current.returned) {
      attempt.current.returned = true;
      reportTelemetry('guide-workspace-opened');
    }
  }, [active, generation]);
}
