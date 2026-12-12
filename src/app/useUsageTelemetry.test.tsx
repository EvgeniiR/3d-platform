// @vitest-environment happy-dom
import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { PRACTICE_FIRST_STEP_REVEALED, PRACTICE_SECTION_BUILT, PRACTICE_STEPS } from './practice';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import * as telemetry from './telemetry';
import { usePracticeReturnTelemetry, usePracticeTelemetry, useUsageTelemetry } from './useUsageTelemetry';

function Workspace({ state, documentEpoch, practice }: { state: AppState; documentEpoch: number; practice: boolean }) {
  useUsageTelemetry({ state, documentEpoch, practice, hydrated: true });
  return null;
}

it('counts committed edits and actual teacher walkthroughs, excluding temporary geometry, reloads, display and practice', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
  const root = createRoot(document.createElement('div'));
  const render = (state: AppState, documentEpoch = 0, practice = false) =>
    act(async () => root.render(<Workspace state={state} documentEpoch={documentEpoch} practice={practice} />));
  try {
    const start = reducer(createInitialState(), { type: 'set-mode', mode: 'draw' });
    await render(start);
    report.mockClear();
    const saved = reducer(start, {
      type: 'apply-saved',
      document: { ...toDocumentState(start), scene: { ...start.scene, title: 'Title in the save dialog' }, revision: start.revision + 1 },
      base: start.revision,
      sourceDocumentId: start.documentId,
    });
    await render(saved);
    await render(start, 1);
    const points = resolveScene(start.scene).byId;
    const a = vApprox(points.get('A')!.position!);
    const b = vApprox(points.get('B')!.position!);
    const at = a.map((value, axis) => (value + b[axis]) / 2) as [number, number, number];
    const provisional = reducer(start, { type: 'pick-segment', ids: ['A', 'B'], at });
    expect(provisional.pendingSegmentPointIds).toHaveLength(1);
    await render(provisional, 1);
    await render(reducer(provisional, { type: 'set-presentation', key: 'centerView', value: 'net' }), 1);
    const task = reducer(start, { type: 'set-task-kind', kind: 'solid-surface-area' });
    await render(task, 2);
    const dragging = reducer(task, { type: 'drag-start', id: 'A' });
    const moved = reducer(dragging, { type: 'drag-move', id: 'A', at: [4, 1, 0] });
    await render(moved, 2);
    await render(reducer(moved, { type: 'drag-cancel' }), 2);
    expect(report).not.toHaveBeenCalled();
    await render(reducer(task, { type: 'set-solid-measure', options: { surface: 'lateral' } }), 2);
    expect(report.mock.calls).toEqual([['scene-edited']]);
    const written = reducer(task, { type: 'teacher-step-add' });
    await render(written, 3);
    const teaching = reducer(written, { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    await render(teaching, 3);
    await render(reducer(teaching, { type: 'reveal-next', stepIds: ['s1'] }), 3);
    await render(reducer(teaching, { type: 'exit-walkthrough' }), 3);
    await render(teaching, 3);
    await render(task, 4, true);
    await render(teaching, 4, true);
    expect(report.mock.calls).toEqual([['scene-edited'], ['teacher-solution-opened'], ['teacher-solution-opened']]);
  } finally {
    await act(async () => root.unmount());
    report.mockRestore();
    vi.unstubAllGlobals();
  }
});

function PracticeAttempt({ active, step }: { active: boolean; step: number }) {
  usePracticeTelemetry(active, step);
  return null;
}

function PracticeSessions({ active, generation, step }: { active: boolean; generation: number; step: number }) {
  usePracticeReturnTelemetry(active, generation);
  return <PracticeAttempt key={generation} active={active} step={step} />;
}

it('counts the first solution step and the first return to the workspace per practice attempt', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
  const root = createRoot(document.createElement('div'));
  const render = (active: boolean, step: number, generation = 0) =>
    act(async () => {
      root.render(
        <StrictMode>
          <PracticeSessions active={active} generation={generation} step={step} />
        </StrictMode>,
      );
    });

  try {
    await render(false, 0);
    expect(report).not.toHaveBeenCalled();

    await render(true, 0);
    await render(true, PRACTICE_SECTION_BUILT);
    expect(report.mock.calls).toEqual([['guide-started']]);
    await render(true, PRACTICE_FIRST_STEP_REVEALED - 1);
    expect(report.mock.calls).toEqual([['guide-started']]);

    await render(true, PRACTICE_FIRST_STEP_REVEALED);
    expect(report.mock.calls).toEqual([['guide-started'], ['guide-completed']]);

    await render(false, PRACTICE_FIRST_STEP_REVEALED);
    expect(report.mock.calls).toEqual([['guide-started'], ['guide-completed'], ['guide-workspace-opened']]);
    await render(true, PRACTICE_STEPS);
    await render(false, PRACTICE_STEPS);
    expect(report.mock.calls).toEqual([['guide-started'], ['guide-completed'], ['guide-workspace-opened']]);

    await render(true, 0, 1);
    await render(false, 0, 1);
    expect(report.mock.calls.slice(3)).toEqual([['guide-started'], ['guide-workspace-opened']]);
  } finally {
    await act(async () => root.unmount());
    report.mockRestore();
    vi.unstubAllGlobals();
  }
});
