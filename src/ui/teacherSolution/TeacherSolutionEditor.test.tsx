// @vitest-environment happy-dom

/** The editor of the teacher's solution: edits are reducer actions, captures are started by the teacher, keys insert at the caret. */

import { act, useReducer, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormOperandRequest } from '../../app/formOperand';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { run } from '../../test/storeHarness';
import { TeacherSolutionEditor } from './TeacherSolutionEditor';
import { insertAtCaret, texKeys } from './texKeypad';

let root: Root | null = null;
let host: HTMLElement | null = null;
let latest: AppState = createInitialState();
const started: FormOperandRequest[] = [];
const cancelled: (string | undefined)[] = [];
const calls: string[] = [];

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  started.length = 0;
  cancelled.length = 0;
  calls.length = 0;
});

function Harness({ initial }: { initial: AppState }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const [request, setRequest] = useState<FormOperandRequest | null>(null);
  latest = state;
  return (
    <TeacherSolutionEditor
      state={state}
      dispatch={dispatch}
      formOperand={request}
      onStartFormOperand={(next) => {
        started.push(next);
        setRequest(next);
      }}
      onCancelFormOperand={(owner) => {
        cancelled.push(owner);
        setRequest(null);
      }}
      onClose={() => calls.push('close')}
      onPresent={() => calls.push('present')}
    />
  );
}

async function mount(initial: AppState = createInitialState()): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Harness initial={initial} />));
  return host;
}

const button = (within: ParentNode, text: string): HTMLButtonElement => {
  const found = [...within.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === text || candidate.getAttribute('aria-label') === text,
  );
  if (!found) throw new Error(`no button "${text}"`);
  return found;
};

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const solutionOf = () => latest.scene.teacherSolution;

describe('the editor', () => {
  it('starts empty, adds a step and presents only when there is one', async () => {
    const view = await mount();
    expect(button(view, 'Показать моё решение').disabled).toBe(true);
    await act(async () => button(view, 'Добавить шаг').click());
    expect(solutionOf()?.steps).toHaveLength(1);
    expect(button(view, 'Показать моё решение').disabled).toBe(false);
    await act(async () => button(view, 'Показать моё решение').click());
    await act(async () => button(view, '‹ К задаче').click());
    expect(calls).toEqual(['present', 'close']);
  });

  it('folds the typing of one field into one undo step and keeps the text verbatim', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    const before = latest.history.past.length;
    const title = view.querySelector<HTMLInputElement>('input[aria-label="Заголовок шага 1"]')!;
    for (const value of ['П', 'Пр', 'Про  ве']) await type(title, value);
    expect(solutionOf()?.steps[0].title).toBe('Про  ве');
    expect(latest.history.past.length).toBe(before + 1);
  });

  it('moves and removes steps, and removing is undoable', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }, { type: 'teacher-step-add' }));
    await act(async () => button(view.querySelectorAll('[data-testid="teacher-step"]')[0] as HTMLElement, 'Ниже').click());
    expect(solutionOf()?.steps.map((step) => step.id)).toEqual(['s2', 's1']);
    await act(async () => button(view.querySelectorAll('[data-testid="teacher-step"]')[0] as HTMLElement, 'Удалить шаг').click());
    expect(solutionOf()?.steps.map((step) => step.id)).toEqual(['s1']);
    await act(async () => {
      latest = reducer(latest, { type: 'undo' });
    });
    expect(latest.scene.teacherSolution?.steps).toHaveLength(2);
  });

  it('writes a formula with the keypad where the caret was, and shows a preview', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    await act(async () => button(view, 'Добавить строку').click());
    const line = view.querySelector<HTMLInputElement>('input[aria-label="Формула 1 шага 1"]')!;
    await type(line, 'a=b');
    line.setSelectionRange(2, 2);
    await act(async () => line.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'ArrowLeft' })));
    await act(async () => button(view, 'Корень').click());
    expect(solutionOf()?.steps[0].lines[0]).toBe('a=\\sqrt{}b');
    expect(view.querySelector('[data-testid="teacher-line-preview"] .katex')).not.toBeNull();
  });

  it('says in words that a formula is unfinished, beside the line and beside the present button', async () => {
    const view = await mount(
      run(createInitialState(), { type: 'teacher-step-add' }, { type: 'teacher-step-line-add', id: 's1', value: '\\frac{1}{' }),
    );
    expect(view.querySelector('[data-testid="teacher-line-preview"] [role="alert"]')?.textContent).toMatch(/не закончена|unfinished/i);
    expect(view.querySelector('[data-testid="teacher-unfinished"]')).not.toBeNull();
    expect(view.querySelector('input[aria-label="Формула 1 шага 1"]')?.getAttribute('aria-invalid')).toBe('true');
    const line = view.querySelector<HTMLInputElement>('input[aria-label="Формула 1 шага 1"]')!;
    await type(line, '\\frac{1}{2}');
    expect(view.querySelector('[data-testid="teacher-unfinished"]')).toBeNull();
  });

  it('folds a step to its title and unfolds it again without changing the solution', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    const before = latest.scene.teacherSolution;
    const step = view.querySelector('[data-testid="teacher-step"]') as HTMLElement;
    expect(step.querySelector('input[aria-label="Заголовок шага 1"]')).not.toBeNull();
    await act(async () => button(step, 'Свернуть шаг').click());
    expect(step.querySelector('input[aria-label="Заголовок шага 1"]')).toBeNull();
    await act(async () => button(step, 'Развернуть шаг').click());
    expect(step.querySelector('input[aria-label="Заголовок шага 1"]')).not.toBeNull();
    expect(latest.scene.teacherSolution).toBe(before);
  });

  it('puts a key into a new line when the step has none', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    await act(async () => button(view, 'Угол').click());
    expect(solutionOf()?.steps[0].lines).toEqual(['\\angle ']);
  });

  it('offers every key a teacher needs', () => {
    expect(texKeys().map((key) => key.label)).toEqual([
      'a⁄b',
      '√',
      'xⁿ',
      'xₙ',
      '·',
      '°',
      '∠',
      '△',
      '⊥',
      '∥',
      '≈',
      'sin',
      'cos',
      'tg',
      'ctg',
      'a⃗',
      'x̄',
      '≠',
      '≤',
      '≥',
      'π',
    ]);
    expect(insertAtCaret('ab', 1, 1, '\\frac{}{}', 6)).toEqual({ value: 'a\\frac{}{}b', caret: 7 });
    expect(insertAtCaret('abc', 1, 2, 'X')).toEqual({ value: 'aXc', caret: 2 });
    expect(insertAtCaret('abc', 9, 99, 'X').value).toBe('abcX');
  });

  it('adds objects only by a capture the teacher starts, and keeps it open until it is stopped', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    expect(started).toHaveLength(0);
    const show = view.querySelector<HTMLElement>('[data-testid="teacher-objects-show"]')!;
    await act(async () => button(show, 'Добавить с чертежа').click());
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({ keep: true, accepts: expect.arrayContaining(['point', 'face']) });
    expect(button(show, 'Остановить выбор')).toBeTruthy();
    expect(started[0].pick({ kind: 'point', id: 'A' })).toBe(true);
    expect(started[0].pick({ kind: 'edge', key: 'A|B', pointIds: ['A', 'B'] })).toBe(true);
    expect(started[0].pick({ kind: 'axis', axis: 'x' })).toBe(false);
    await act(async () => undefined);
    expect(solutionOf()?.steps[0].show).toEqual([
      { kind: 'point', id: 'A' },
      { kind: 'edge', a: 'A', b: 'B' },
    ]);
    await act(async () => button(show, 'Остановить выбор').click());
    expect(cancelled).toContain('teacher-objects:s1:show');
  });

  it('refuses a vertex of the figure in the list of what appears, in words', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    const appears = view.querySelector<HTMLElement>('[data-testid="teacher-objects-appears"]')!;
    await act(async () => button(appears, 'Добавить с чертежа').click());
    expect(started[0].accepts).not.toContain('face');
    started[0].pick({ kind: 'point', id: 'A' });
    await act(async () => undefined);
    expect(solutionOf()?.steps[0].appears).toEqual([]);
    expect(latest.message?.text).toMatch(/не могут появляться/);
  });

  it('adds by name, and the name list leaves out a vertex for what appears', async () => {
    const view = await mount(run(createInitialState(), { type: 'teacher-step-add' }));
    const show = view.querySelector<HTMLElement>('[data-testid="teacher-objects-show"]')!;
    await act(async () => button(show, 'По имени').click());
    const row = [...show.querySelectorAll('.construction-operand-picker__options button')].find(
      (candidate) => candidate.textContent === 'точка A',
    )!;
    await act(async () => (row as HTMLButtonElement).click());
    expect(solutionOf()?.steps[0].show).toEqual([{ kind: 'point', id: 'A' }]);
    const appears = view.querySelector<HTMLElement>('[data-testid="teacher-objects-appears"]')!;
    await act(async () => button(appears, 'По имени').click());
    expect(appears.textContent).not.toContain('точка A');
  });

  it('shows an object that is gone as such, with a way to drop it', async () => {
    const view = await mount(
      run(
        createInitialState(),
        { type: 'teacher-step-add' },
        { type: 'teacher-step-object-add', id: 's1', list: 'show', object: { kind: 'point', id: 'nope' } },
      ),
    );
    const show = view.querySelector<HTMLElement>('[data-testid="teacher-objects-show"]')!;
    expect(show.textContent).toContain('объект удалён');
    await act(async () => button(show, 'Убрать из списка').click());
    expect(solutionOf()?.steps[0].show).toEqual([]);
  });

  it('writes a point’s name into the formula from the drawing, in the formula notation', async () => {
    const view = await mount(
      run(createInitialState(), { type: 'teacher-step-add' }, { type: 'teacher-step-line-add', id: 's1', value: 'x=' }),
    );
    await act(async () => button(view, 'Имя точки с чертежа').click());
    const request = started.at(-1)!;
    expect(request).toMatchObject({ keep: true, accepts: ['point'] });
    expect(request.pick({ kind: 'point', id: 'A1' })).toBe(true);
    await act(async () => undefined);
    expect(solutionOf()?.steps[0].lines[0]).toBe('x=A_{1}');
  });

  it('writes the answer', async () => {
    const view = await mount();
    await type(view.querySelector<HTMLInputElement>('input[aria-label="Ответ учителя: формула"]')!, '60^\\circ');
    await type(view.querySelector<HTMLInputElement>('input[aria-label="Ответ учителя: слова"]')!, 'шестьдесят');
    expect(solutionOf()).toMatchObject({ answer: '60^\\circ', answerText: 'шестьдесят' });
  });
});
