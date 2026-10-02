// @vitest-environment happy-dom

/**
 * The answer card and the step list as the reveal flow leaves them.
 *
 * “Update answer as you edit” stands under a shown answer; while it is on, a position the solver
 * refuses takes the answer's own place instead of a stale number (D-024, D-069).
 * “Reveal steps in two taps” shows the waiting step's title over a closed computation, and the
 * press below says what it opens next.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { getMethodOptions } from '../solve/methods';
import { solve } from '../solve/solvers';
import type { SolveOutcome } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { TaskPanel } from './TaskPanel';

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

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/** The panel as `App` feeds it, with the explanation computed from the state alone. */
async function renderPanel(state: AppState, dispatched: Action[] = [], readOnly = false): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const points = toSolvePoints(figure);
  const { slots, unresolved } = slotsToPoints(state.slots, points, resolved);
  const input = {
    scene: state.scene,
    slots,
    unresolved,
    allPoints: points,
    faces: figure.faces.map((face) => face.positions),
  };
  const outcome: SolveOutcome | null = state.solved
    ? solve(state.taskKind, { ...input, method: state.solutionMethod, scale: state.scale })
    : null;
  await act(async () => {
    root!.render(
      <TaskPanel
        state={state}
        points={points}
        outcome={outcome}
        methodOptions={getMethodOptions(state.taskKind, input)}
        solveBlocked={null}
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
        readOnly={readOnly}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  return container;
}

function stepIds(state: AppState): string[] {
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const points = toSolvePoints(figure);
  const outcome = solve(state.taskKind, {
    scene: state.scene, slots: slotsToPoints(state.slots, points).slots, allPoints: points,
    faces: figure.faces.map((face) => face.positions), method: state.solutionMethod,
  });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution.steps.map((step) => step.id);
}

function solvedPrism(...actions: Action[]): AppState {
  const solved = run(createInitialState(), { type: 'load-library-task', task: PRISM }, ...actions, { type: 'solve' });
  return solved;
}

const followSwitch = (host: HTMLElement): HTMLInputElement | null =>
  [...host.querySelectorAll<HTMLLabelElement>('label.switch')]
    .find((label) => label.textContent?.includes('Следить за ответом'))?.querySelector('input') ?? null;

const buttonTexts = (host: HTMLElement): string[] =>
  [...host.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '');

describe('“Update answer as you edit” in the answer card', () => {
  it('is offered over a shown answer only, in preparation and in presentation alike', async () => {
    const solved = solvedPrism();
    expect(followSwitch(await renderPanel(solved))).toBeNull();
    const shown = run(solved, { type: 'toggle-hide-answer' });
    for (const readOnly of [false, true]) {
      const dispatched: Action[] = [];
      const host = await renderPanel(shown, dispatched, readOnly);
      const input = followSwitch(host);
      expect(input, `read-only: ${readOnly}`).not.toBeNull();
      expect(input!.checked).toBe(false);
      await act(async () => input!.click());
      expect(dispatched).toContainEqual({ type: 'set-exploring', value: true });
    }
  });

  it("shows a refused position in the answer's place and keeps the way out of it", async () => {
    const shown = run(solvedPrism(), { type: 'toggle-hide-answer' }, { type: 'set-exploring', value: true });
    const ids = stepIds(shown);
    const open = run(shown, { type: 'reveal-next', stepIds: ids });
    const live = await renderPanel(open);
    expect(live.querySelector('.answer__value')).not.toBeNull();
    expect(live.querySelectorAll('.steps .step')).toHaveLength(1);

    const refused = run(open, { type: 'set-point-param', id: 'M', key: 'm', value: '1/' });
    expect(refused.exploring).toBe(true);
    const host = await renderPanel(refused);
    const refusal = host.querySelector('[data-testid="answer-refusal"]');
    expect(refusal?.textContent).toBeTruthy();
    expect(host.querySelector('.answer__value')).toBeNull();
    expect(buttonTexts(host)).not.toContain('Скрыть ответ');
    expect(host.querySelectorAll('.steps .step')).toHaveLength(0);
    // Said once, where the answer was — not a second time in an error box beneath it.
    expect(host.querySelector('.callout--error')).toBeNull();
    expect(followSwitch(host)?.checked).toBe(true);
  });

  it('names the point that cannot be placed, not the count of the points left, and says it once', async () => {
    const shown = run(solvedPrism(), { type: 'toggle-hide-answer' }, { type: 'set-exploring', value: true });
    const refused = run(shown, { type: 'set-point-param', id: 'M', key: 'm', value: '1/' });
    const cause = resolveScene(refused.scene).byId.get('M')?.error;
    expect(cause).toBeTruthy();
    const host = await renderPanel(refused);
    const refusal = host.querySelector('[data-testid="answer-refusal"]');
    expect(refusal?.textContent).toBe(`Точка M: ${cause}`);
    expect(host.textContent).not.toContain('Не заполнено');
    // Every method refuses in the same words, so the method is not what refuses: the
    // method field does not repeat the answer card.
    expect(host.querySelector('.solution-method__reason')).toBeNull();
    // Once on the page's face: the folded method comparison lists each method's own state.
    const said = [...host.querySelectorAll<HTMLElement>('*')].filter((node) => node.children.length === 0
      && node.textContent?.includes(`Точка M: ${cause}`) && !node.closest('details.method-details'));
    expect(said).toHaveLength(1);
  });
});

describe('“Reveal steps in two taps” in the step list', () => {
  it("shows the waiting step's title over a closed computation, and names the next press", async () => {
    const solved = solvedPrism({ type: 'set-step-reveal', value: 'question' });
    const ids = stepIds(solved);
    const waiting = run(solved, { type: 'reveal-next', stepIds: ids });
    const host = await renderPanel(waiting);
    const step = host.querySelector<HTMLElement>('.steps .step')!;
    expect(step.dataset.stepStage).toBe('question');
    expect(step.querySelector('.step__title')?.textContent).toBeTruthy();
    expect(step.querySelector('.step__lines')).toBeNull();
    expect(step.querySelector('.step__closed')).not.toBeNull();
    expect(buttonTexts(host)).toContain('Показать вычисление');
    expect(buttonTexts(host)).toContain('Показать все шаги');

    const full = await renderPanel(run(waiting, { type: 'reveal-next', stepIds: ids }));
    const opened = full.querySelector<HTMLElement>('.steps .step')!;
    expect(opened.dataset.stepStage).toBe('full');
    expect(opened.querySelector('.step__lines .formula')).not.toBeNull();
    expect(opened.querySelector('.step__closed')).toBeNull();
    expect(buttonTexts(full)).toContain('Следующий шаг');
  });

  it("keeps the press open until the last step's computation is shown", async () => {
    const solved = solvedPrism({ type: 'set-step-reveal', value: 'question' });
    const ids = stepIds(solved);
    let state = solved;
    for (let press = 0; press < ids.length * 2 - 1; press += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
    const last = await renderPanel(state);
    expect(buttonTexts(last)).toContain('Показать вычисление');
    expect(last.textContent).not.toContain('Все шаги показаны');
    const done = await renderPanel(run(state, { type: 'reveal-next', stepIds: ids }));
    expect(done.textContent).toContain('Все шаги показаны');
    expect(buttonTexts(done)).toContain('Свернуть шаги');
    expect(done.querySelector('.step__closed')).toBeNull();
  });

  it('changes nothing while the option is off', async () => {
    const solved = solvedPrism();
    const ids = stepIds(solved);
    const host = await renderPanel(run(solved, { type: 'reveal-next', stepIds: ids }));
    expect(host.querySelector('.step__closed')).toBeNull();
    expect(host.querySelector('.steps .step .step__lines')).not.toBeNull();
    expect(buttonTexts(host)).toContain('Следующий шаг');
    expect(buttonTexts(host)).not.toContain('Показать вычисление');
  });
});

describe('an answer that is a word, in the answer card', () => {
  /** The default cube, «Взаимное расположение прямых», l1 = AB, l2 = CC₁. */
  function solvedLines(): AppState {
    const start = createInitialState();
    const id = (name: string) => start.scene.points.find((point) => point.name === name)!.id;
    return run(
      start,
      { type: 'set-task-kind', kind: 'lines-position' },
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-segment', ids: [id('A'), id('B')] },
      { type: 'set-active-slot', key: 'l2' },
      { type: 'pick-segment', ids: [id('C'), id('C1')] },
      { type: 'solve' },
    );
  }

  it('keeps the words hidden with the answer and shows them above the formula with it', async () => {
    const solved = solvedLines();
    const hidden = await renderPanel(solved);
    expect(hidden.querySelector('[data-testid="answer-words"]')).toBeNull();
    expect(hidden.querySelector('.answer__hidden')).not.toBeNull();
    expect(hidden.textContent).not.toContain('скрещиваются');

    const shown = await renderPanel(run(solved, { type: 'toggle-hide-answer' }));
    const words = shown.querySelector('[data-testid="answer-words"]');
    expect(words?.textContent).toBe('Прямые AB и CC₁ скрещиваются');
    const value = shown.querySelector('.answer__value')!;
    expect(value.querySelector('.formula')).not.toBeNull();
    // Words first, the certificate beneath them.
    expect(value.firstElementChild).toBe(words);
  });

  it('adds nothing to an answer that has no words', async () => {
    const host = await renderPanel(run(solvedPrism(), { type: 'toggle-hide-answer' }));
    expect(host.querySelector('.answer__value')).not.toBeNull();
    expect(host.querySelector('[data-testid="answer-words"]')).toBeNull();
  });
});
