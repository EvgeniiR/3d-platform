// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CenterStatus } from './CenterStatus';
import { createInitialState, type AppState } from './store';
import { definitionFixture } from '../solve/answerDefinitions.testSupport';
import type { Solution } from '../solve/types';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('keeps answer content on the solution card while the remote preserves explicit reveal and return', async () => {
  const definitions = definitionFixture();
  const solution: Solution = {
    question: 'Fixture',
    answerTex: definitions.unscaledAnswerTex,
    answerDefinitions: definitions,
    steps: [],
    cues: [],
    warnings: [],
  };
  const state: AppState = { ...createInitialState(), walkthrough: 'collapsed', hideAnswer: false };
  const dispatch = vi.fn();
  const render = async (nextState = state, readSolution: Solution | null = solution): Promise<void> => {
    await act(async () =>
      root.render(
        <CenterStatus
          state={nextState}
          dispatch={dispatch}
          practice={false}
          strip={{ mode: null, message: { solved: true }, kind: 'default' }}
          captureRequest={null}
          readSolution={readSolution}
          sceneReport={{ unfolded: false, folded: false, freeze: null, dragging: false }}
          removalNotice={null}
          exitOffer={null}
          canRepairFigure={false}
          collecting={false}
          collectingAtLeast={undefined}
          collectedCount={0}
          onFinishCollecting={vi.fn()}
          onStopCapture={vi.fn()}
        />,
      ),
    );
  };
  await render();
  expect(host.querySelector('[data-testid="strip-answer"]')).toBeNull();
  expect(host.querySelector('.answer-definitions__toggle')).toBeNull();
  const answer = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Скрыть ответ')!;
  expect(answer).toBeDefined();
  await act(async () => answer.click());
  expect(dispatch).toHaveBeenCalledWith({ type: 'toggle-hide-answer' });
  for (const next of [{ ...state, hideAnswer: true }, state, { ...state, walkthrough: null }]) {
    await render(next as AppState);
    expect(host.querySelector('[data-testid="strip-answer"]')).toBeNull();
    expect(host.querySelector('.answer-definitions__toggle')).toBeNull();
    const guidance = host.querySelector('.center-status__text')?.textContent;
    if (next.walkthrough === null) expect(guidance).toContain('Решение готово — шаги и ответ в «Разборе решения»');
    else expect(guidance).toContain('Разбор решения: шаг 0 из 0');
  }
  await render(state, null);
  const expand = host.querySelector<HTMLButtonElement>('.step-remote__expand')!;
  expect(expand).not.toBeNull();
  await act(async () => expand.click());
  expect(dispatch).toHaveBeenCalledWith({ type: 'set-walkthrough-view', view: 'card' });
});
