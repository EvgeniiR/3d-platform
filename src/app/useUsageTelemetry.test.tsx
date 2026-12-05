// @vitest-environment happy-dom
import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PRACTICE_FIRST_STEP_REVEALED, PRACTICE_SECTION_BUILT, PRACTICE_STEPS } from './practice';
import * as telemetry from './telemetry';
import { usePracticeTelemetry } from './useUsageTelemetry';

function PracticeAttempt({ active, step }: { active: boolean; step: number }) {
  usePracticeTelemetry(active, step);
  return null;
}

it('counts a practice attempt once when the first solution step is revealed', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
  const root = createRoot(document.createElement('div'));
  const render = (active: boolean, step: number, generation = 0) =>
    act(async () => {
      root.render(
        <StrictMode>
          <PracticeAttempt key={generation} active={active} step={step} />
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
    await render(true, PRACTICE_STEPS);
    expect(report.mock.calls).toEqual([['guide-started'], ['guide-completed']]);

    await render(true, 0, 1);
    await render(true, PRACTICE_FIRST_STEP_REVEALED, 1);
    expect(report.mock.calls).toEqual([['guide-started'], ['guide-completed'], ['guide-started'], ['guide-completed']]);
  } finally {
    await act(async () => root.unmount());
    report.mockRestore();
    vi.unstubAllGlobals();
  }
});
