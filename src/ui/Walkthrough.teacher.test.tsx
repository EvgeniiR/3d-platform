// @vitest-environment happy-dom

/** The card over the teacher's own solution (D-104): the label, the answer's heading, no solver states, hostile TeX. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { teacherSolutionView } from '../app/teacherSolutionView';
import { createInitialState, type Action, type AppState } from '../app/store';
import { modelOf } from '../app/workspaceView/model.testSupport';
import { run } from '../test/storeHarness';
import { WalkthroughCard } from './Walkthrough';

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
});

function stateOf(options: { lines?: string[]; answer?: string; open?: number; shown?: boolean } = {}): AppState {
  const steps = ['s1', 's2'];
  let state = run(
    createInitialState(),
    { type: 'teacher-step-add' },
    { type: 'teacher-step-add' },
    { type: 'teacher-step-text', id: 's1', field: 'title', value: 'Проведём AC' },
    { type: 'teacher-step-text', id: 's1', field: 'text', value: 'Диагональ грани' },
    ...(options.lines ?? []).map((value): Action => ({ type: 'teacher-step-line-add', id: 's1', value })),
    ...(options.answer ? ([{ type: 'teacher-answer', field: 'answer', value: options.answer }] as Action[]) : []),
    { type: 'enter-walkthrough', solve: false, source: 'teacher' },
  );
  for (let index = 0; index < (options.open ?? 0); index += 1) state = run(state, { type: 'reveal-next', stepIds: steps });
  return options.shown ? run(state, { type: 'toggle-hide-answer' }) : state;
}

async function render(state: AppState, solverAvailable = false, ready = false): Promise<{ host: HTMLElement; dispatched: Action[] }> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const dispatched: Action[] = [];
  const model = modelOf(state);
  const solution = teacherSolutionView(state.scene.teacherSolution!, { scene: state.scene, ...model });
  await act(async () => {
    root!.render(
      <WalkthroughCard
        state={state}
        outcome={null}
        solution={solution}
        methodOptions={[]}
        ready={ready}
        faces={model.geometry.faces}
        referenceScene={{
          scene: state.scene,
          ...model.geometry,
          hidden: model.hidden,
          sections: model.sections,
          polyhedra: model.polyhedra,
        }}
        sceneHoverPointId={null}
        changes={null}
        fullscreen={{ available: false, active: false, toggle: () => undefined }}
        onStatementReferenceFocus={() => undefined}
        onMethod={() => undefined}
        onRoute={() => undefined}
        onCollapse={() => undefined}
        onExit={() => undefined}
        onReturnToStart={() => undefined}
        solverAvailable={solverAvailable}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  return { host, dispatched };
}

describe('the card over the teacher solution', () => {
  it('says whose it is, outside the reveal, with no task and no method', async () => {
    const { host } = await render(stateOf());
    expect(host.querySelector('[data-testid="teacher-solution-label"]')?.textContent).toBe('Решение учителя · площадка его не проверяла');
    expect(host.textContent).not.toContain('Данные задачи заполнены не полностью');
    expect(host.querySelector('.method-chooser')).toBeNull();
  });

  it('writes the step in focus and heads the answer as the teacher’s, only once it is revealed', async () => {
    const hidden = await render(stateOf({ lines: ['AC=a\\sqrt{2}'], answer: '60^\\circ', open: 1 }));
    expect(hidden.host.textContent).toContain('Проведём AC');
    expect(hidden.host.textContent).toContain('Диагональ грани');
    expect(hidden.host.querySelector('.katex')).not.toBeNull();
    expect(hidden.host.textContent).toContain('Ответ учителя');
    expect(hidden.host.querySelector('[data-testid="walkthrough-answer"] .answer__hidden')).not.toBeNull();
    expect(hidden.host.querySelector('.answer__value')).toBeNull();
    const shown = await render(stateOf({ lines: ['AC'], answer: '60^\\circ', open: 1, shown: true }));
    expect(shown.host.querySelector('.answer__value')).not.toBeNull();
  });

  it('offers no answer when none is written', async () => {
    const { host } = await render(stateOf({ open: 1 }));
    expect(host.querySelector('[data-testid="walkthrough-answer"]')).toBeNull();
    expect(host.textContent).not.toContain('Показать ответ');
  });

  it('links a teacher’s title, mixed prose and formula without changing the lesson', async () => {
    const state = stateOf({ lines: ['Диагональ AC=4\\sqrt{2}'], answer: 'BD', open: 1 });
    const original = structuredClone(state.scene.teacherSolution);
    const { host, dispatched } = await render(state);
    const title = host.querySelector<HTMLElement>('.step__title [data-solution-ref]')!;
    const formula = host.querySelector<HTMLElement>('.walkthrough__lines [data-solution-ref]')!;
    expect(title.textContent).toBe('AC');
    expect(formula.dataset.solutionRef).toBe(title.dataset.solutionRef);
    expect(host.querySelector('.answer__value [data-solution-ref]')).toBeNull();
    await act(async () => formula.click());
    expect(title.hasAttribute('data-highlighted')).toBe(true);
    await act(async () => host.querySelector<HTMLButtonElement>('.walkthrough__clear')!.click());
    expect(title.hasAttribute('data-highlighted')).toBe(false);
    expect(dispatched).toEqual([]);
    expect(state.scene.teacherSolution).toEqual(original);
  });

  it('starts a preview on mouse movement, even if the step first opened under a stationary pointer', async () => {
    const { host } = await render(stateOf({ lines: ['AC'], open: 1 }));
    const formula = host.querySelector<HTMLElement>('.walkthrough__lines [data-solution-ref]')!;
    const pointer = (name: string) =>
      act(() => {
        formula.dispatchEvent(new PointerEvent(name, { bubbles: true, pointerType: 'mouse' }));
      });
    await pointer('pointerover');
    expect(formula.hasAttribute('data-highlighted')).toBe(false);
    await pointer('pointermove');
    expect(formula.hasAttribute('data-highlighted')).toBe(true);
    await pointer('pointerout');
    expect(formula.hasAttribute('data-highlighted')).toBe(false);
  });

  it('reveals step by step through the ordinary actions', async () => {
    const { host, dispatched } = await render(stateOf());
    const next = [...host.querySelectorAll('button')].find((button) => button.textContent?.startsWith('Показать первый шаг'))!;
    await act(async () => next.click());
    expect(dispatched).toEqual([{ type: 'reveal-next', stepIds: ['s1', 's2'] }]);
  });

  it('draws a line KaTeX cannot parse as its source in the error style and never as markup', async () => {
    const { host } = await render(
      stateOf({ lines: ['\\frac{1}{', '<img src=x onerror=alert(1)>', '\\href{javascript:alert(1)}{x}'], open: 1 }),
    );
    expect(host.querySelector('.katex-error')).not.toBeNull();
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('a')).toBeNull();
  });

  it('shows no half-filled statement of the default question, but a complete or a typed one', async () => {
    const started = stateOf({ open: 1 });
    expect(started.statement.edited).toBe(false);
    expect((await render(started)).host.querySelector('.statement')).toBeNull();
    expect((await render(started, false, true)).host.querySelector('.statement')).not.toBeNull();
    const typed = run(started, { type: 'set-statement-mode', mode: 'plain' });
    expect(typed.statement.edited).toBe(true);
    expect((await render(typed)).host.querySelector('.statement')).not.toBeNull();
  });

  it('reads a step as the editor writes it, title then prose then formulas, and leaves out the solver’s legend', async () => {
    const { host } = await render(stateOf({ lines: ['AC=a'], open: 1 }));
    const text = host.querySelector('[data-testid="walkthrough-step"]')!;
    const note = text.querySelector('.step__note')!;
    const lines = text.querySelector('.walkthrough__lines')!;
    expect(note.compareDocumentPosition(lines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector('.steps-footer .legend')).toBeNull();
    expect(host.querySelector('.steps-footer')).not.toBeNull();
  });

  it('sets the words of a line upright with their spaces', async () => {
    const { host } = await render(stateOf({ lines: ['tg α = 3, угол равен 45'], open: 1 }));
    expect(host.querySelector('.walkthrough__lines .katex-html .text')?.textContent).toMatch(/угол\s+равен/);
  });

  it('offers the switch to the solver’s argument only when it has one', async () => {
    expect((await render(stateOf())).host.querySelector('[data-testid="walkthrough-source"]')).toBeNull();
    const { host, dispatched } = await render(stateOf(), true);
    const group = host.querySelector('[data-testid="walkthrough-source"]')!;
    const buttons = [...group.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    await act(async () => buttons[1].click());
    expect(dispatched).toEqual([{ type: 'set-walkthrough-source', source: 'solver' }]);
  });
});
