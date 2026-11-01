// @vitest-environment happy-dom

/**
 * One source of truth for "the step in focus": the card, the strip under the drawing, the step
 * remote and the caption over the drawing say the same number for every count of open steps and
 * every step in focus (`stepProgress`).
 */

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { createInitialState, type AppState } from '../app/store';
import { StepCaption, StepRemote } from './Walkthrough';
import { stepStatusText } from './stepProgress';
import { cleanup, renderCard, solutionOf } from './walkthroughRender.testSupport';
import { run } from '../test/storeHarness';

afterEach(cleanup);

const TASK = LIBRARY.find((task) => task.id === 'school-prism3-oblique-plane-distance')!;

async function text(element: React.ReactElement): Promise<string> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(element));
  const content = host.textContent ?? '';
  await act(async () => root.unmount());
  host.remove();
  return content;
}

describe('the step in focus across the card, the strip, the remote and the caption', () => {
  it('is one number for every count of open steps and every step in focus', async () => {
    const solved = run(
      createInitialState(),
      { type: 'load-library-task', task: TASK },
      { type: 'set-solution-method', method: 'coordinate' },
      { type: 'solve' },
      { type: 'enter-walkthrough', solve: true },
    );
    const solution = solutionOf(solved);
    const ids = solution.steps.map((step) => step.id);
    const total = ids.length;
    expect(total).toBeGreaterThan(3);
    for (let open = 0; open <= total; open += 1) {
      // No step chosen (the final drawing) and each open step chosen.
      const choices: (string | null)[] = [null, ...ids.slice(0, open)];
      for (const chosen of choices) {
        const state: AppState = { ...solved, revealed: open, revealedStage: 'full', activeStepId: chosen, hideAnswer: true };
        const focus = chosen === null ? open : ids.indexOf(chosen) + 1;
        const where = `${open} open, focus ${chosen}`;

        const card = (await renderCard(state)).host.querySelector('.walkthrough__counter')!.textContent!;
        const strip = stepStatusText(state, ids);
        const remote = await text(
          <StepRemote state={state} solution={solution} dispatch={() => undefined} onExpand={() => undefined} onExit={() => undefined} />,
        );
        const caption = await text(<StepCaption state={state} solution={solution} />);

        const number = (value: string, pattern: RegExp): number => Number(pattern.exec(value)?.[1]);
        if (open === 0) {
          expect(card, where).toBe(`Шагов: ${total}`);
          expect(number(strip, /шаг (\d+) из/), where).toBe(0);
          expect(remote, where).toContain(`шаг 0 из ${total}`);
          expect(caption, where).toBe('');
          continue;
        }
        expect(number(card, /Шаг (\d+) из/), `card: ${where}`).toBe(focus);
        expect(number(strip, /шаг (\d+) из/), `strip: ${where}`).toBe(focus);
        expect(number(remote, /шаг (\d+) из/), `remote: ${where}`).toBe(focus);
        expect(card, where).toContain(`из ${total}`);
        // The caption names a step only when one is chosen; it then says the same number.
        if (chosen === null) expect(caption, where).toBe('');
        else expect(number(caption, /^(\d+)\//), `caption: ${where}`).toBe(focus);
      }
    }
  });
});
