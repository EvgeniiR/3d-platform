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

it('keeps the collapsed answer complete and clears notation on hiding, replacement and exit', async () => {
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
  const toggle = (): HTMLButtonElement | null => host.querySelector('.answer-definitions__toggle');
  await render();
  expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
  await act(async () => toggle()!.click());
  expect(host.querySelectorAll('.answer-definitions__row')).toHaveLength(12);
  expect(dispatch).not.toHaveBeenCalled();
  await render(state, { ...solution });
  expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
  await render({ ...state, hideAnswer: true });
  expect(toggle()).toBeNull();
  await render();
  expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
  await render(state, null);
  expect(toggle()).toBeNull();
  await render({ ...state, walkthrough: null });
  expect(toggle()).toBeNull();
});
