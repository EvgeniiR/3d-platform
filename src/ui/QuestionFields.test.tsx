// @vitest-environment happy-dom
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { QuestionFields } from './QuestionFields';
import { useQuestionInput } from './useQuestionInput';

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
});

async function render(initial = createInitialState()) {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  let current = initial;
  let send: (action: Action) => void = () => undefined;
  const actions: Action[] = [];
  function LiveQuestion() {
    const [state, dispatch] = useReducer(reducer, initial);
    current = state;
    send = dispatch;
    const input = useQuestionInput(state, (action) => {
      actions.push(action);
      dispatch(action);
    });
    const figure = computeFigure(state.scene, resolveScene(state.scene));
    return (
      <QuestionFields
        input={input}
        state={state}
        faces={figure.faces}
        bodies={[]}
        polyhedra={[]}
        onFocus={() => undefined}
        dispatch={(action) => {
          actions.push(action);
          dispatch(action);
        }}
      />
    );
  }
  await act(async () => root!.render(<LiveQuestion />));
  return { host, state: () => current, actions, send: (action: Action) => send(action) };
}
const field = (host: HTMLElement, key: string) => host.querySelector<HTMLElement>(`[data-slot-key="${key}"]`)!;
const names = (host: HTMLElement, key: string) => field(host, key).querySelector<HTMLButtonElement>('button[aria-controls]')!;
const option = (host: HTMLElement, key: string, text: string) =>
  [...field(host, key).querySelectorAll<HTMLButtonElement>('.question-operand-picker__options button')].find(
    (button) => button.textContent === text,
  )!;

it('hands an explicit name request between canonical fields and preserves partial operands and authored wording', async () => {
  const initial: AppState = {
    ...createInitialState(),
    statement: { mode: 'plain', text: 'Teacher text.  Preserve spacing.', edited: true },
  };
  const view = await render(initial);
  await act(async () => names(view.host, 'l1').click());
  expect(view.state().activeSlot).toBe('l1');
  expect(document.activeElement).toBe(field(view.host, 'l1').querySelector('input'));
  await act(async () => option(view.host, 'l1', 'Точка A').click());
  expect(view.state().slots.l1).toEqual(['A']);
  expect(view.state().activeSlot).toBe('l1');
  expect(field(view.host, 'l1').querySelector('.question-operand-picker')).not.toBeNull();
  await act(async () => names(view.host, 'l2').click());
  expect(field(view.host, 'l1').querySelector('.question-operand-picker')).toBeNull();
  expect(view.state().activeSlot).toBe('l2');
  await act(async () => option(view.host, 'l2', 'Прямая AB').click());
  expect(view.state().slots.l2).toEqual(['A', 'B']);
  expect(view.state().activeSlot).toBe('l1');
  expect(field(view.host, 'l2').querySelector('.question-operand-picker')).toBeNull();
  expect(document.activeElement).toBe(field(view.host, 'l1').querySelector('input'));
  expect(view.state().slots.l1).toEqual(['A']);
  await act(async () => option(view.host, 'l1', 'Точка C').click());
  expect(view.state().activeSlot).toBeNull();
  expect(view.host.querySelector('.question-operand-picker')).toBeNull();
  expect(view.state().statement).toEqual(initial.statement);
});

it('names the whole-figure default without offering an empty denominator or a no-op clear', async () => {
  const view = await render(reducer(createInitialState(), { type: 'set-task-kind', kind: 'volume-ratio' }));
  const denominator = field(view.host, 'denominator');
  const select = denominator.querySelector('select')!;
  expect(select.value).toBe('figure');
  expect(select.selectedOptions[0].textContent).toBe('Многогранник фигуры');
  expect([...select.options].some((option) => option.value === '')).toBe(false);
  expect(denominator.querySelector('button[aria-label^="Очистить"]')).toBeNull();
  expect(field(view.host, 'numerator').querySelector('select')?.value).toBe('');
});

it('returns keyboard focus to the persistent field action on Escape', async () => {
  const view = await render();
  await act(async () => names(view.host, 'l1').click());
  const search = field(view.host, 'l1').querySelector('input')!;
  expect(document.activeElement).toBe(search);
  await act(async () => search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(view.state().activeSlot).toBeNull();
  expect(field(view.host, 'l1').querySelector('input')).toBeNull();
  expect(document.activeElement).toBe(names(view.host, 'l1'));
});

for (const plane of [
  { refs: ['A', 'B', 'C'] },
  { refs: ['A', 'B', 'C', 'C1'], form: 'parallel-line' as const },
  { refs: ['A1', 'A', 'B', 'A', 'D'], form: 'parallel-lines' as const },
  { refs: ['A1', 'A', 'B', 'C'], form: 'parallel-plane' as const },
]) {
  it(`chooses an existing ${plane.form ?? 'three-point'} section plane by name without changing its definition`, async () => {
    const sectionState = reducer(createInitialState(), { type: 'add-section', plane });
    expect(sectionState.scene.sections).toHaveLength(1);
    const view = await render(reducer(sectionState, { type: 'set-task-kind', kind: 'section' }));
    await act(async () => names(view.host, 'plane').click());
    const choice = [...field(view.host, 'plane').querySelectorAll<HTMLButtonElement>('.question-operand-picker__options button')].find(
      (button) => button.textContent?.startsWith('Плоскость сечения'),
    )!;
    expect(choice).toBeTruthy();
    await act(async () => choice.click());
    expect(view.state().slots.plane).toEqual(plane.form ? plane : plane.refs);
    expect(view.state().activeSlot).toBeNull();
  });
}

it('clears a completed field before a fresh drawing request and resumes partial operands intentionally', async () => {
  const view = await render({ ...createInitialState(), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } });
  const original = structuredClone(view.state().slots);
  await act(async () =>
    field(view.host, 'l1').querySelector<HTMLButtonElement>('button[aria-label="Изменить поле «Первая прямая»"]')!.click(),
  );
  expect(view.state().slots).toEqual(original);
  expect(view.state().activeSlot).toBeNull();
  const again = field(view.host, 'l1').querySelector<HTMLButtonElement>('button[aria-label="Выбрать заново: На чертеже: Первая прямая"]')!;
  await act(async () => again.click());
  expect(view.state().slots.l1).toEqual([]);
  expect(view.state().slots.l2).toEqual(['C', 'D']);
  expect(view.state().activeSlot).toBe('l1');
  await act(async () => names(view.host, 'l1').click());
  await act(async () => option(view.host, 'l1', 'Точка C').click());
  expect(view.state().slots.l1).toEqual(['C']);
  const stop = names(view.host, 'l1');
  await act(async () => stop.click());
  expect(view.state().activeSlot).toBeNull();
  expect(view.state().slots.l1).toEqual(['C']);
  await act(async () =>
    field(view.host, 'l1').querySelector<HTMLButtonElement>('button[aria-label="Выбрать на чертеже: На чертеже: Первая прямая"]')!.click(),
  );
  expect(view.state().slots.l1).toEqual(['C']);
  expect(view.host.querySelector('.question-operand-picker')).toBeNull();
});

it('keeps the name route across a required target then a plane without opening a drawing-only gap', async () => {
  const start = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
  const base = reducer(start, { type: 'set-task-kind', kind: 'section' });
  const initial = { ...base, slots: { target: [], plane: [] }, activeSlot: null };
  const view = await render(initial);
  await act(async () => names(view.host, 'target').click());
  const bodyChoice = [...field(view.host, 'target').querySelectorAll<HTMLButtonElement>('.question-operand-picker__options button')].find(
    (button) => button.textContent?.includes('шар'),
  )!;
  expect(bodyChoice).toBeTruthy();
  await act(async () => bodyChoice.click());
  expect(view.state().activeSlot).toBe('plane');
  expect(field(view.host, 'plane').querySelector('.question-operand-picker')).not.toBeNull();
  expect(document.activeElement).toBe(field(view.host, 'plane').querySelector('input'));
});

it('never focuses a name picker in a retained hidden Problem panel during drawing handoff', async () => {
  const view = await render();
  await act(async () => names(view.host, 'l1').click());
  const outside = document.createElement('button');
  document.body.append(outside);
  view.host.hidden = true;
  outside.focus();
  await act(async () => view.send({ type: 'pick-segment', ids: ['A', 'B'] }));
  expect(view.state().activeSlot).toBe('l2');
  expect(document.activeElement).toBe(outside);
});

it('does not reopen an old name preference when another drawing request starts after cancellation', async () => {
  const view = await render();
  await act(async () => names(view.host, 'l1').click());
  await act(async () => names(view.host, 'l1').click());
  expect(view.state().activeSlot).toBeNull();
  await act(async () => view.send({ type: 'set-active-slot', key: 'l2' }));
  expect(view.state().activeSlot).toBe('l2');
  expect(view.host.querySelector('.question-operand-picker')).toBeNull();
  expect(field(view.host, 'l2').querySelector('button[aria-label="Остановить выбор: На чертеже: Вторая прямая"]')).not.toBeNull();
});

it('undoes a full-field Choose again without restoring a picker or capture', async () => {
  const view = await render({ ...createInitialState(), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } });
  await act(async () => names(view.host, 'l1').click());
  expect(view.state().slots.l1).toEqual([]);
  expect(view.state().activeSlot).toBe('l1');
  await act(async () => view.send({ type: 'undo' }));
  expect(view.state().slots.l1).toEqual(['A', 'B']);
  expect(view.state().activeSlot).toBeNull();
  expect(view.host.querySelector('.question-operand-picker')).toBeNull();
});

it('keeps empty operand guidance visible and includes drawing button wording in its accessible name', async () => {
  const view = await render();
  expect(field(view.host, 'l1').querySelector<HTMLElement>('.slot__chips')!.hidden).toBe(false);
  expect(field(view.host, 'l1').querySelector('.question-field__empty')?.textContent).toContain('две точки');
  const drawing = field(view.host, 'l1').querySelector<HTMLButtonElement>('.question-field__actions button')!;
  expect(drawing.getAttribute('aria-label')).toContain(drawing.textContent);
});
