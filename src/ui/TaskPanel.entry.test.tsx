// @vitest-environment happy-dom

/**
 * The problem column ends in one press, «Разбор решения», and one line under it that says why
 * it cannot be pressed or what the press will do. The column never shows the solution itself.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSolveInput } from '../app/solveInput';
import { createInitialState, type AppState } from '../app/store';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { getMethodOptions } from '../solve/methods';
import { solve } from '../solve/solvers';
import { kindsAwaitingActivation } from '../solve/kindActivation';
import { TASK_SPECS } from '../solve/types';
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
  options: { solveBlocked?: string | null; opened?: string[]; solutionNameConflict?: { id: string; name: string } } = {},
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
  await act(async () => {
    root!.render(
      <TaskPanel
        state={state}
        points={toSolvePoints(figure)}
        outcome={outcome}
        solutionNameConflict={options.solutionNameConflict}
        onInspectNameConflict={(id) => options.opened?.push(`point:${id}`)}
        methodOptions={getMethodOptions(state.taskKind, input)}
        solveBlocked={options.solveBlocked ?? null}
        faces={figure.faces}
        resolved={resolved}
        bodies={[]}
        polyhedra={[]}
        sceneHoverPointId={null}
        onStatementReferenceFocus={() => undefined}
        statementPickActive={false}
        pickedStatementReference={null}
        onStartStatementPick={() => undefined}
        onCancelStatementPick={() => undefined}
        onOpenWalkthrough={() => options.opened?.push('walkthrough')}
        onOpenClassVariants={() => options.opened?.push('variants')}
        dispatch={() => undefined}
      />,
    );
  });
  return container;
}

const entry = (host: HTMLElement): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>('.solve-row button')].find((button) => button.textContent === 'Разбор решения')!;
const hint = (host: HTMLElement): string => host.querySelector('[data-testid="walkthrough-hint"]')?.textContent ?? '';
const variantsEntry = (host: HTMLElement): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>('.solve-row button')].find((button) => button.textContent === 'Варианты задачи')!;

describe('the entry into problem variants', () => {
  const loaded = () => run(createInitialState(), { type: 'load-library-task', task: PRISM });

  it('stays visible and cannot open the dialog until all task data are filled', async () => {
    const opened: string[] = [];
    // The statement and dimensions are valid; the missing task fields alone must block the press.
    const state = { ...loaded(), slots: {} };
    const button = variantsEntry(await renderPanel(state, { opened }));
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Заполните все данные задачи, чтобы подобрать варианты.');
    await act(async () => button.click());
    expect(opened).toEqual([]);
  });

  it.each([
    { reason: 'no-template', change: (state) => ({ ...state, scene: { ...state.scene, template: null } }) },
    {
      reason: 'plain-statement',
      change: (state) => ({ ...state, statement: { mode: 'plain', text: 'Teacher-authored problem', edited: true } }),
    },
    { reason: 'no-stated-lengths', change: (state) => ({ ...state, statement: { mode: 'scene', nodes: [], edited: true } }) },
    {
      reason: 'scale-only',
      change: () =>
        run(createInitialState(), { type: 'load-library-task', task: LIBRARY.find((task) => task.id === 'cube-diagonals-perpendicular')! }),
    },
  ] satisfies { reason: ClassVariantsRefusal; change: (state: AppState) => AppState }[])(
    'keeps the disabled button and explains $reason',
    async ({ reason, change }) => {
      const opened: string[] = [];
      const button = variantsEntry(await renderPanel(change(loaded()), { opened }));
      expect(button.disabled).toBe(true);
      expect(button.title).toBe(classVariantsRefusalText(reason));
      await act(async () => button.click());
      expect(opened).toEqual([]);
    },
  );

  it('enables the button when the task data are complete and opens the dialog', async () => {
    const opened: string[] = [];
    const button = variantsEntry(await renderPanel(loaded(), { opened }));
    expect(button.disabled).toBe(false);
    expect(button.title).toBe('Подобрать варианты этой задачи с другими числовыми данными.');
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
    expect(hint(host)).toBe('Ответ и шаги останутся скрытыми, пока вы их не откроете');
    await act(async () => entry(host).click());
    expect(opened).toEqual(['walkthrough']);
    expect(host.textContent).not.toContain('Решить');
  });

  it('is disabled, with the reason beside it, while the data are incomplete', async () => {
    const host = await renderPanel(createInitialState());
    expect(entry(host).disabled).toBe(true);
    expect(hint(host)).toBe('Заполните все данные задачи.');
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
    expect(host.textContent).not.toContain('Изменить');
    // The task stays an authoring form, solved or not.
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
