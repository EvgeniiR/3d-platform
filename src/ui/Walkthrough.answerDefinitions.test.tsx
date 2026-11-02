// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, type AppState } from '../app/store';
import type { Solution, SolveOutcome } from '../solve/types';
import { WalkthroughCard, type WalkthroughCardProps } from './Walkthrough';
import { definitionFixture } from '../solve/answerDefinitions.testSupport';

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

const answer = (value = '20'): Solution => {
  const answerDefinitions = definitionFixture(value);
  return {
    question: 'Fixture section area',
    answerTex: answerDefinitions.unscaledAnswerTex,
    answerDefinitions,
    steps: [{ id: 'first', title: 'Unrevealed proof', lines: ['x=3'], note: 'Frozen step', cues: [] }],
    cues: [],
    warnings: [],
  };
};
function fixture(): WalkthroughCardProps {
  const solution = answer();
  return {
    state: { ...createInitialState(), walkthrough: 'card', solved: true, hideAnswer: false, revealed: 0 },
    solution,
    outcome: { ok: true, solution },
    ready: true,
    methodOptions: [],
    faces: [],
    sceneHoverPointId: null,
    changes: null,
    fullscreen: { available: false, active: false, toggle: vi.fn() },
    onStatementReferenceFocus: vi.fn(),
    onLookAlong: vi.fn(),
    onFlatten: vi.fn(),
    onMethod: vi.fn(),
    onRoute: vi.fn(),
    onCollapse: vi.fn(),
    onExit: vi.fn(),
    onReturnToStart: vi.fn(),
    dispatch: vi.fn(),
  };
}
const render = async (props: WalkthroughCardProps): Promise<void> => {
  await act(async () => root.render(<WalkthroughCard {...props} />));
};
const button = (): HTMLButtonElement | null => host.querySelector('.answer-definitions__toggle');
const open = async (): Promise<void> => {
  await act(async () => button()!.click());
};
const rows = (): string[] => [...host.querySelectorAll('.answer-definitions annotation')].map((el) => el.textContent!);

describe('walkthrough answer-local notation with frozen outcomes', () => {
  it('shows the full closure at zero steps without a lesson or camera action, outside aria-live', async () => {
    const props = fixture();
    await render(props);
    await open();
    expect(rows()).toHaveLength(12);
    expect(host.querySelector('.answer-definitions')!.closest('[aria-live]')).toBeNull();
    expect(host.querySelectorAll('[data-testid="walkthrough-step"]')).toHaveLength(0);
    expect(props.state.revealed).toBe(0);
    expect(props.dispatch).not.toHaveBeenCalled();
    expect(props.onLookAlong).not.toHaveBeenCalled();
    expect(props.onFlatten).not.toHaveBeenCalled();
    expect(props.onMethod).not.toHaveBeenCalled();
    expect(props.onRoute).not.toHaveBeenCalled();
  });

  it('unmounts on hide, closes on reveal and reopening the card, and leaves plain answers unchanged', async () => {
    const props = fixture();
    await render(props);
    await open();
    await render({ ...props, state: { ...props.state, hideAnswer: true } });
    expect(button()).toBeNull();
    expect(rows()).toEqual([]);
    await render(props);
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
    await open();
    await act(async () => root.render(null));
    await render(props);
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
    await render({ ...props, solution: { ...props.solution!, answerDefinitions: undefined, answerTex: 'S=6' } });
    expect(button()).toBeNull();
    expect(host.querySelector('.answer__value annotation')?.textContent).toBe('S=6');
  });

  it('closes on solution, question and method replacement', async () => {
    let props = fixture();
    await render(props);
    await open();
    props = { ...props, solution: { ...props.solution! } };
    await render(props);
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
    props = { ...props, state: { ...props.state, followAnswer: true } };
    await render(props);
    await open();
    props = { ...props, solution: { ...props.solution!, question: 'Another question' } };
    await render(props);
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
    await open();
    await render({ ...props, state: { ...props.state, solutionMethod: 'coordinate' } });
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
  });

  it('follows a whole replacement and clears the closure on refusal', async () => {
    const props = fixture();
    const state: AppState = { ...props.state, followAnswer: true };
    await render({ ...props, state });
    await open();
    const solution = answer('37');
    await render({ ...props, state, solution });
    expect(button()!.getAttribute('aria-expanded')).toBe('true');
    expect(rows()[0]).toBe('q_0=37');
    expect(rows()).not.toContain('q_0=20');
    const outcome: SolveOutcome = { ok: false, error: 'Frozen refusal' };
    await render({ ...props, state, outcome, solution: null });
    expect(button()).toBeNull();
    expect(rows()).toEqual([]);
    expect(host.querySelector('[data-testid="answer-refusal"]')?.textContent).toBe('Frozen refusal');
    await render({ ...props, state });
    expect(button()!.getAttribute('aria-expanded')).toBe('false');
  });
});
