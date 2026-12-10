// @vitest-environment happy-dom

/**
 * The problem column ends in one press, «Разбор решения», and one line under it that says why
 * it cannot be pressed or what the press will do. The column never shows the solution itself.
 */

import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSolveInput } from '../app/solveInput';
import { createInitialState, reducer, type AppState, type Action } from '../app/store';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { getMethodOptions } from '../solve/methods';
import { solve } from '../solve/solvers';
import { kindsAwaitingActivation } from '../solve/kindActivation';
import { getTaskSpec, TASK_SPECS } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { classVariantsRefusalText, type ClassVariantsRefusal } from '../tasks/classVariants';
import { TaskPanel } from './TaskPanel';
import { run } from '../test/storeHarness';

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
});

const PRISM = LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!;

async function renderPanel(
  state: AppState,
  options: {
    actions?: Action[];
    live?: boolean;
    solveBlocked?: string | null;
    methodsPending?: boolean;
    opened?: string[];
    cancelled?: string[];
    solutionNameConflict?: { id: string; name: string };
    teacher?: boolean;
  } = {},
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const input = buildSolveInput(state);
  const outcome = state.solved ? solve(state.taskKind, { ...input, method: state.solutionMethod, scale: state.scale }) : null;
  function Panel() {
    const [current, update] = useReducer(reducer, state);
    return (
      <TaskPanel
        state={options.live ? current : state}
        points={toSolvePoints(figure)}
        outcome={outcome}
        solutionNameConflict={options.solutionNameConflict}
        onInspectNameConflict={(id) => options.opened?.push(`point:${id}`)}
        methodOptions={getMethodOptions(state.taskKind, input)}
        methodsPending={options.methodsPending}
        solveBlocked={options.solveBlocked ?? null}
        faces={figure.faces}
        resolved={resolved}
        bodies={input.bodies ?? []}
        polyhedra={[]}
        sceneHoverPointId={null}
        onStatementReferenceFocus={() => undefined}
        statementPickActive={false}
        pickedStatementReference={null}
        onStartStatementPick={() => undefined}
        onCancelStatementPick={() => options.cancelled?.push('statement')}
        onOpenWalkthrough={() => options.opened?.push('walkthrough')}
        onOpenClassVariants={() => options.opened?.push('variants')}
        onEditTeacherSolution={options.teacher ? () => options.opened?.push('teacher-edit') : undefined}
        onOpenTeacherWalkthrough={options.teacher ? () => options.opened?.push('teacher-open') : undefined}
        dispatch={(action) => {
          options.actions?.push(action);
          if (options.live) update(action);
        }}
      />
    );
  }
  await act(async () => root!.render(<Panel />));
  return container;
}

const entry = (host: HTMLElement): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>('.solve-row button')].find((button) => button.textContent === 'Разбор решения')!;
const hint = (host: HTMLElement): string => host.querySelector('[data-testid="walkthrough-hint"]')?.textContent ?? '';
const variantsEntry = (host: HTMLElement): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>('.task-variants button')].find((button) => button.textContent === 'Варианты задачи')!;

describe('the entry into problem variants', () => {
  const loaded = () => run(createInitialState(), { type: 'load-library-task', task: PRISM });

  it('omits variants until task data are complete and leaves one primary incomplete status', async () => {
    const opened: string[] = [];
    const state = { ...loaded(), slots: {} };
    const host = await renderPanel(state, { opened });
    expect(host.querySelector('.task-variants')).toBeNull();
    expect(hint(host)).toBe(
      `Укажите данные: ${getTaskSpec(state.taskKind)
        .slots.map((field) => field.label)
        .join(', ')}.`,
    );
    expect(opened).toEqual([]);
  });

  it.each([
    {
      reason: 'plain-statement',
      change: (state) => ({ ...state, statement: { mode: 'plain', text: 'Teacher-authored problem', edited: true } }),
    },
    { reason: 'no-stated-lengths', change: (state) => ({ ...state, statement: { mode: 'scene', nodes: [], edited: true } }) },
  ] satisfies { reason: ClassVariantsRefusal; change: (state: AppState) => AppState }[])(
    'keeps the disabled button and explains $reason',
    async ({ reason, change }) => {
      const opened: string[] = [];
      const button = variantsEntry(await renderPanel(change(loaded()), { opened }));
      expect(button.disabled).toBe(true);
      expect(button.parentElement?.querySelector('.hint')?.textContent).toBe(classVariantsRefusalText(reason));
      await act(async () => button.click());
      expect(opened).toEqual([]);
    },
  );

  it('enables the button when the task data are complete and opens the dialog', async () => {
    const opened: string[] = [];
    const button = variantsEntry(await renderPanel(loaded(), { opened }));
    expect(button.disabled).toBe(false);
    expect(button.parentElement?.querySelector('.hint')).toBeNull();
    await act(async () => button.click());
    expect(opened).toEqual(['variants']);
  });
});

describe('the entry into the walkthrough', () => {
  it('offers the existing point inspector when a solution name conflicts with an added point', async () => {
    const opened: string[] = [];
    const state = run(createInitialState(), { type: 'load-library-task', task: PRISM });
    const node = await renderPanel(state, { opened, solutionNameConflict: { id: 'lesson-point', name: 'P1' } });
    expect(node.textContent).toContain('В решении используется имя P₁');
    const button = [...node.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'Открыть свойства точки P₁',
    )!;
    expect(button).toBeTruthy();
    await act(async () => button.click());
    expect(opened).toEqual(['point:lesson-point']);
  });

  it("is the column's primary press and opens the walkthrough", async () => {
    const opened: string[] = [];
    const host = await renderPanel(run(createInitialState(), { type: 'load-library-task', task: PRISM }), { opened });
    expect(entry(host)).toBeDefined();
    expect(entry(host).classList.contains('btn--primary')).toBe(true);
    expect(entry(host).disabled).toBe(false);
    expect(hint(host)).toBe('');
    await act(async () => entry(host).click());
    expect(opened).toEqual(['walkthrough']);
    expect(host.textContent).not.toContain('Решить');
  });

  it('is disabled, with the reason beside it, while the data are incomplete', async () => {
    const host = await renderPanel(createInitialState());
    expect(entry(host).disabled).toBe(true);
    expect(hint(host)).toBe('Укажите данные: Первая прямая, Вторая прямая.');
  });

  it('is disabled with the reason a blocked surface gives', async () => {
    const host = await renderPanel(run(createInitialState(), { type: 'load-library-task', task: PRISM }), {
      solveBlocked: 'Фигура не замкнута',
    });
    expect(entry(host).disabled).toBe(true);
    expect(hint(host)).toBe('Фигура не замкнута');
  });

  it('says where the walkthrough will go on, and when it will begin again', async () => {
    const loaded = run(createInitialState(), { type: 'load-library-task', task: PRISM }, { type: 'solve' });
    const ids = await (async () => {
      const outcome = solve(loaded.taskKind, { ...buildSolveInput(loaded), method: loaded.solutionMethod, scale: loaded.scale });
      return outcome.ok ? outcome.solution.steps.map((step) => step.id) : [];
    })();
    const progressed = run(loaded, { type: 'reveal-next', stepIds: ids }, { type: 'reveal-next', stepIds: ids });
    expect(hint(await renderPanel(progressed))).toBe(`Разбор продолжится с шага 2 из ${ids.length}`);
    const stale = { ...loaded, solved: false, solutionStale: true };
    expect(hint(await renderPanel(stale))).toBe('Задача изменилась — разбор начнётся заново.');
    const drawn = { ...stale, solutionStaleCause: 'drawing' as const };
    expect(hint(await renderPanel(drawn))).toBe('Чертёж изменился — разбор начнётся с первого шага.');
  });

  it('never draws the solution in the column', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: PRISM }, { type: 'solve' });
    const host = await renderPanel(solved);
    expect(host.querySelector('.steps')).toBeNull();
    expect(host.querySelector('.answer')).toBeNull();
    expect(host.querySelector('.task-edit')?.textContent).toBe('Изменить задачу');
    // The task stays available for explicit editing, solved or not.
    expect(host.querySelector('.task-setup')).not.toBeNull();
  });
});

describe('the kind chooser', () => {
  it('offers every task kind but those whose family is not activated yet', async () => {
    const host = await renderPanel(createInitialState());
    const values = [...host.querySelectorAll<HTMLOptionElement>('select[aria-label="Что найти"] option')].map((option) => option.value);
    const awaiting = kindsAwaitingActivation();
    expect(values.filter((value) => awaiting.some((kind) => kind === value))).toEqual([]);
    expect(new Set(values)).toEqual(new Set(TASK_SPECS.map((spec) => spec.kind).filter((kind) => !awaiting.includes(kind))));
  });
});

describe('the readable task condition', () => {
  it('keeps operand chips actionable and reveals prose, mode and removal controls explicitly', async () => {
    const host = await renderPanel(createInitialState(), { live: true });
    const surface = () => host.querySelector<HTMLElement>('.statement-editor__surface')!;
    const edit = () => host.querySelector<HTMLButtonElement>('.statement-mode__actions button')!;
    expect(surface().getAttribute('contenteditable')).toBe('false');
    expect(host.querySelector('.statement-token__remove')).toBeNull();
    expect(host.querySelector('.statement-editor__toolbar')).toBeNull();
    expect(host.querySelector('.segmented')).toBeNull();
    const prose = surface().textContent;
    const chip = host.querySelector<HTMLButtonElement>('.statement-token--taskField button')!;
    await act(async () => chip.click());
    expect(host.querySelector('.question-operand-picker')).not.toBeNull();
    await act(async () => edit().click());
    expect(surface().getAttribute('contenteditable')).toBe('true');
    expect(host.querySelector('.statement-token__remove')).not.toBeNull();
    expect(host.querySelector('.statement-editor__toolbar')).not.toBeNull();
    await act(async () => edit().click());
    expect(surface().textContent).toBe(prose);
    expect(host.querySelector('.statement-picker')).toBeNull();
    expect(host.querySelector('.statement-token__remove')).toBeNull();
  });

  it('reads teacher-authored plain text verbatim and opens its editor explicitly', async () => {
    const text = 'Teacher wording\nAB = 5.  Keep spacing.';
    const host = await renderPanel({ ...createInitialState(), statement: { mode: 'plain', text, edited: true } });
    expect(host.querySelector('.statement--plain-reading')?.textContent).toBe(text);
    expect(host.querySelector('.statement-givens')).toBeNull();
    expect(host.querySelector('textarea')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('.statement-mode__actions button')!.click());
    expect(host.querySelector('textarea')?.value).toBe(text);
    expect(document.activeElement).toBe(host.querySelector('textarea'));
  });

  it('applies and clears only the common givens while keeping question references live', async () => {
    const text = '  Дан куб.\nСторона равна 4.  ';
    const actions: Action[] = [];
    const state = { ...createInitialState(), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } };
    const host = await renderPanel(state, { live: true, actions });
    const editor = host.querySelector<HTMLElement>('.statement-givens')!;
    const trigger = editor.querySelector<HTMLButtonElement>('button')!;
    const givensActions = () => actions.filter((action) => action.type === 'set-statement-givens');
    expect(editor.hidden).toBe(true);
    await act(async () => host.querySelector<HTMLButtonElement>('.task-edit')!.click());
    await act(async () => trigger.click());
    const input = editor.querySelector('textarea')!;
    expect(document.activeElement).toBe(input);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    });
    expect(givensActions()).toEqual([]);
    await act(async () => editor.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(givensActions()).toEqual([{ type: 'set-statement-givens', text }]);
    const surface = host.querySelector('.statement-editor__surface')!;
    expect(surface.textContent).toContain('  Дан куб.');
    expect(surface.textContent).toContain('Сторона равна 4.  ');
    expect(surface.querySelector('br')).not.toBeNull();
    expect([...surface.querySelectorAll('.statement-token--taskField .statement-token__label')].map((label) => label.textContent)).toEqual([
      'AB',
      'CD',
    ]);
    expect(document.activeElement).toBe(trigger);
    await act(async () => trigger.click());
    expect(editor.querySelector('textarea')?.value).toBe(text);
    await act(async () =>
      [...editor.querySelectorAll('button')].find((button) => button.textContent === 'Вернуть автоматические данные')!.click(),
    );
    expect(givensActions()).toEqual([
      { type: 'set-statement-givens', text },
      { type: 'set-statement-givens', text: null },
    ]);
    expect(surface.querySelector('.statement-token--parameter')).not.toBeNull();
  });
});

it('offers the same field clearing action from a readable operand picker', async () => {
  const actions: Action[] = [];
  const state = { ...createInitialState(), slots: { l1: ['A'] } };
  const host = await renderPanel(state, { actions, live: true });
  await act(async () => host.querySelector<HTMLButtonElement>('.statement-token--taskField button')!.click());
  const clear = [...host.querySelectorAll<HTMLButtonElement>('.question-field button')].find(
    (button) => button.getAttribute('aria-label') === 'Очистить поле «Первая прямая»',
  );
  expect(clear).toBeDefined();
  await act(async () => clear!.click());
  expect(actions).toContainEqual({ type: 'restart-slot', key: 'l1' });
  expect(host.querySelector('.statement-editor__surface')?.getAttribute('contenteditable')).toBe('false');
});

it('accepts pasted prose only after the teacher enters wording editing', async () => {
  const actions: Action[] = [];
  const host = await renderPanel(createInitialState(), { actions });
  const surface = host.querySelector<HTMLElement>('.statement-editor__surface')!;
  const prose = surface.textContent;
  const paste = () => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => 'Teacher paste' } });
    surface.dispatchEvent(event);
  };
  await act(async () => {
    surface.querySelector<HTMLButtonElement>('button')!.focus();
    paste();
    surface.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
    surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'x' }));
  });
  expect(actions.filter((action) => action.type === 'set-scene-statement')).toEqual([]);
  expect(surface.textContent).toBe(prose);
  await act(async () => host.querySelector<HTMLButtonElement>('.statement-mode__actions button')!.click());
  await act(async () => paste());
  expect(actions).toContainEqual(
    expect.objectContaining({
      type: 'set-scene-statement',
      nodes: expect.arrayContaining([expect.objectContaining({ kind: 'text', text: expect.stringContaining('Teacher paste') })]),
    }),
  );
});

it('leads with the readable statement and keeps wording editing in its heading', async () => {
  const host = await renderPanel(createInitialState());
  const heading = host.querySelector('.statement-mode__head')!;
  expect(heading.querySelector('h3')?.textContent).toBe('Условие');
  expect(heading.querySelector('.explain-toggle')).not.toBeNull();
  const edit = heading.querySelector<HTMLButtonElement>('.statement-mode__actions button')!;
  expect(edit.classList.contains('btn--default')).toBe(true);
  const fields = host.querySelector('#task-data-slots')!;
  expect(fields.querySelectorAll('[data-slot-key]')).toHaveLength(2);
  expect(heading.compareDocumentPosition(fields) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect([...host.querySelectorAll('h3')].some((node) => node.textContent === 'Вопрос задачи')).toBe(true);
  expect(host.querySelector('.statement-token--taskField')).not.toBeNull();
});

it('keeps omitted-field recovery directly visible and keeps section output outside the data form', async () => {
  const missing = { ...createInitialState(), statement: { mode: 'scene' as const, nodes: [], edited: true } };
  const host = await renderPanel(missing);
  expect(host.querySelector('#task-data-slots')).not.toBeNull();
  expect(host.querySelector('.slot__unnamed')?.textContent).toContain('Вернуть в условие');
  const section = run(createInitialState(), { type: 'set-task-kind', kind: 'section' });
  const filled = { ...section, slots: { ...section.slots, plane: ['A', 'B', 'C'] } };
  const next = await renderPanel(filled);
  expect(next.querySelector('#task-data-slots [data-slot-key="plane"]')).not.toBeNull();
  expect(next.querySelector('[data-task-action="add-section"]')).not.toBeNull();
});

it('omits caret-only line breaks when reading while preserving authored newlines', async () => {
  const state = createInitialState();
  const host = await renderPanel({
    ...state,
    statement: {
      mode: 'scene',
      edited: true,
      nodes: [
        { id: 'before', kind: 'text', text: '' },
        { id: 'figure', kind: 'reference', reference: { kind: 'figure' } },
        { id: 'prose', kind: 'text', text: '\nTeacher wording\n' },
        { id: 'after', kind: 'text', text: '' },
      ],
    },
  });
  const surface = host.querySelector('.statement-editor__surface')!;
  expect(surface.querySelector('[data-caret-placeholder]')).toBeNull();
  expect(surface.querySelectorAll('br')).toHaveLength(2);
  await act(async () => host.querySelector<HTMLButtonElement>('.statement-mode__actions button')!.click());
  expect(surface.querySelectorAll('[data-caret-placeholder]')).toHaveLength(2);
});

it('omits numerical variants when the semantic figure or answer cannot vary', async () => {
  const loaded = run(createInitialState(), { type: 'load-library-task', task: PRISM });
  const noTemplate = await renderPanel({ ...loaded, scene: { ...loaded.scene, template: null } });
  expect(noTemplate.querySelector('.task-variants')).toBeNull();
  const fixedAngle = await renderPanel(
    run(createInitialState(), { type: 'load-library-task', task: LIBRARY.find((task) => task.id === 'cube-diagonals-perpendicular')! }),
  );
  expect(fixedAngle.querySelector('.task-variants')).toBeNull();
});

it('waits for method discovery before accepting a walkthrough opening intent', async () => {
  const state = run(createInitialState(), { type: 'load-library-task', task: PRISM });
  const opened: string[] = [];
  const pending = await renderPanel(state, { opened, methodsPending: true });
  expect(entry(pending).disabled).toBe(true);
  expect(hint(pending)).toBe('Проверяем доступные способы…');
  await act(async () => entry(pending).click());
  expect(opened).toEqual([]);
  const ready = await renderPanel(state, { opened, methodsPending: false });
  expect(entry(ready).disabled).toBe(false);
  await act(async () => entry(ready).click());
  expect(opened).toEqual(['walkthrough']);
});

for (const spec of TASK_SPECS) {
  it(`keeps every canonical ${spec.kind} field present with independent plain wording`, async () => {
    const state = {
      ...createInitialState(),
      taskKind: spec.kind,
      slots: {},
      statement: { mode: 'plain' as const, text: 'Teacher authored text.  Keep spacing.', edited: true },
    };
    const host = await renderPanel(state);
    expect([...host.querySelectorAll('[data-slot-key]')].map((node) => node.getAttribute('data-slot-key'))).toEqual(
      spec.slots.map((field) => field.key),
    );
    expect(host.querySelector('.statement--plain-reading')?.textContent).toBe(state.statement.text);
  });
}

it('opens a complete task for explicit editing and closes wording capture with keyboard focus restored', async () => {
  const initial = { ...createInitialState(), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } };
  const cancelled: string[] = [];
  const actions: Action[] = [];
  const host = await renderPanel(initial, { live: true, cancelled, actions });
  const slots = host.querySelector<HTMLElement>('#task-data-slots')!;
  expect(slots.hidden).toBe(true);
  expect(host.querySelector<HTMLElement>('.statement-mode__actions')!.hidden).toBe(true);
  await act(async () => host.querySelector<HTMLButtonElement>('.task-edit')!.click());
  expect(slots.hidden).toBe(false);
  expect(actions).toEqual([]);
  await act(async () => host.querySelector<HTMLButtonElement>('.statement-mode__actions button')!.click());
  expect(host.querySelector('[contenteditable="true"]')).not.toBeNull();
  const done = [...host.querySelectorAll<HTMLButtonElement>('.task-edit-footer button')].find((button) => button.textContent === 'Готово')!;
  await act(async () => {
    done.focus();
    done.click();
  });
  expect(cancelled).toContain('statement');
  expect(slots.hidden).toBe(true);
  expect(host.querySelector('[contenteditable="true"]')).toBeNull();
  expect(document.activeElement).toBe(host.querySelector('.task-edit'));
  expect(actions.filter((action) => action.type === 'restart-slot' || action.type === 'set-scene-statement')).toEqual([]);
});

it('explains an inherited point question on a round body and retains explicit question choices', async () => {
  const state = run(createInitialState(), { type: 'set-task-kind', kind: 'dihedral-edge' }, { type: 'set-template', id: 'cylinder' });
  const actions: Action[] = [];
  const host = await renderPanel(state, { actions });
  expect(host.textContent).toContain('Сейчас на чертеже доступно: 2');
  expect(host.textContent).toContain('Добавьте точки или измените фигуру.');
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="Что найти"]')!;
  expect(select.value).toBe('dihedral-edge');
  expect([...select.options].every((option) => !option.disabled)).toBe(true);
  const volume = host.querySelector<HTMLButtonElement>('.task-scene-alternatives button')!;
  await act(async () => volume.click());
  expect(actions).toContainEqual({ type: 'set-task-kind', kind: 'solid-volume' });
});

it('describes the whole dihedral question rather than saying its edge needs three points', async () => {
  const initial = createInitialState();
  for (const count of [0, 1, 2]) {
    const state = {
      ...initial,
      taskKind: 'dihedral-edge' as const,
      scene: { ...initial.scene, points: initial.scene.points.slice(0, count) },
    };
    const host = await renderPanel(state);
    expect(host.textContent).toContain(`Для этого вопроса нужны точки: 3. Сейчас на чертеже доступно: ${count}.`);
    expect(host.textContent).not.toContain('Для поля «Ребро угла» нужны точки: 3');
  }
});

describe('the entry into the teacher’s own solution', () => {
  const teacherButton = (host: HTMLElement, text: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('.teacher-solution-entry button')].find((button) => button.textContent === text);

  it('is open to a drawing with no task data, and writing comes before presenting', async () => {
    const opened: string[] = [];
    const bare = { ...createInitialState(), slots: {} };
    const host = await renderPanel(bare, { opened, teacher: true });
    expect(entry(host).disabled).toBe(true);
    expect(teacherButton(host, 'Показать моё решение')).toBeUndefined();
    await act(async () => teacherButton(host, 'Написать решение')!.click());
    expect(opened).toEqual(['teacher-edit']);
  });

  it('offers to present a solution that has a step, whatever the task and the solver say', async () => {
    const opened: string[] = [];
    const written = run({ ...createInitialState(), slots: {} }, { type: 'teacher-step-add' });
    const host = await renderPanel(written, { opened, teacher: true, solveBlocked: 'нельзя', methodsPending: true });
    expect(teacherButton(host, 'Изменить решение')).toBeDefined();
    const present = teacherButton(host, 'Показать моё решение')!;
    expect(present.disabled).toBe(false);
    await act(async () => present.click());
    expect(opened).toEqual(['teacher-open']);
  });

  it('stands above the method block and offers to delete a solution that exists, and only then', async () => {
    const actions: Action[] = [];
    const bare = await renderPanel({ ...createInitialState(), slots: {} }, { teacher: true });
    expect(teacherButton(bare, 'Удалить решение')).toBeUndefined();
    const written = run({ ...createInitialState(), slots: {} }, { type: 'teacher-step-add' });
    const host = await renderPanel(written, { teacher: true, actions });
    const section = host.querySelector('.teacher-solution-entry')!;
    expect(section.compareDocumentPosition(host.querySelector('.solution-setup')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(async () => teacherButton(host, 'Удалить решение')!.click());
    expect(actions).toEqual([{ type: 'teacher-solution-remove' }]);
  });
});
