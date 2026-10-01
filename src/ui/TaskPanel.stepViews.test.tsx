// @vitest-environment happy-dom

/**
 * The two presses a step with a viewpoint carries under its card: «Взглянуть …» on every
 * such step, «Вынести на плоскость …» where the step's figure lies across the view. They
 * stand under the active step only — the one whose cues are on the drawing — from the
 * step's question on, and in presentation as in preparation.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { getMethodOptions } from '../solve/methods';
import { solve } from '../solve/solvers';
import type { Solution, SolutionStep } from '../solve/types';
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

const DIHEDRAL = LIBRARY.find((task) => task.id === 'cube-dihedral-abc1')!;

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function explain(state: AppState): { solution: Solution; input: Parameters<typeof getMethodOptions>[1] } {
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const points = toSolvePoints(figure);
  const input = { scene: state.scene, slots: slotsToPoints(state.slots, points).slots, allPoints: points, faces: figure.faces.map((face) => face.positions) };
  const outcome = solve(state.taskKind, { ...input, method: state.solutionMethod });
  if (!outcome.ok) throw new Error(outcome.error);
  return { solution: outcome.solution, input };
}

async function renderPanel(
  state: AppState,
  pressed: { look: SolutionStep[]; flat: SolutionStep[] },
  readOnly = false,
  edit: (solution: Solution) => Solution = (solution) => solution,
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const points = toSolvePoints(figure);
  const explained = explain(state);
  const solution = edit(explained.solution);
  const { input } = explained;
  await act(async () => {
    root!.render(
      <TaskPanel
        state={state}
        points={points}
        outcome={{ ok: true, solution }}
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
        onLookAlong={(step) => pressed.look.push(step)}
        onFlatten={(step) => pressed.flat.push(step)}
        dispatch={() => undefined}
      />,
    );
  });
  return container;
}

const cards = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('.steps > li')];
const viewButtons = (card: HTMLElement): HTMLButtonElement[] => [...card.querySelectorAll<HTMLButtonElement>('.step__views button')];

describe('a step viewpoint on the step card', () => {
  it('stands under the active step only, and offers «Взглянуть …» and «Вынести на плоскость …» there', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: DIHEDRAL }, { type: 'solve' });
    const { solution } = explain(solved);
    expect(solution.steps.some((step) => step.view?.trueShape)).toBe(true);
    expect(solution.steps.some((step) => !step.view)).toBe(true);
    const all = run(solved, { type: 'reveal-all', stepIds: solution.steps.map((step) => step.id) });
    for (const readOnly of [false, true]) {
      // Every step open and none of them active — the final drawing: no presses at all.
      const overview = await renderPanel(all, { look: [], flat: [] }, readOnly);
      expect(cards(overview)).toHaveLength(solution.steps.length);
      expect(overview.querySelectorAll('.step__views button')).toHaveLength(0);

      for (const [index, step] of solution.steps.entries()) {
        const pressed = { look: [] as SolutionStep[], flat: [] as SolutionStep[] };
        const host = await renderPanel(run(all, { type: 'set-active-step', id: step.id }), pressed, readOnly);
        const shown = cards(host);
        // The other cards carry nothing.
        for (const [other, card] of shown.entries()) {
          if (other !== index) expect(viewButtons(card), `${step.id}: card ${other}`).toHaveLength(0);
        }
        const buttons = viewButtons(shown[index]);
        // Never a press inside the card's own button: that only re-selects the step.
        expect(shown[index].querySelector('.step button')).toBeNull();
        if (!step.view) {
          expect(buttons, step.id).toHaveLength(0);
          continue;
        }
        expect(buttons[0].textContent).toBe(`Взглянуть ${step.view.along}`);
        expect(buttons[0].textContent).toBe('Взглянуть вдоль ребра AB');
        if (step.view.trueShape) {
          // A short name is written on the press itself, and it is the press's name.
          expect(step.view.plane.short).toBe('∠ при AB');
          expect(buttons[1].textContent).toBe('Вынести на плоскость ∠ при AB');
          expect(buttons[1].getAttribute('aria-label')).toBeNull();
          expect(buttons[1].title).toContain(step.view.plane.name);
        } else {
          expect(buttons, step.id).toHaveLength(1);
        }
        await act(async () => buttons[0].click());
        expect(pressed.look.at(-1)?.id).toBe(step.id);
        if (buttons[1]) {
          await act(async () => buttons[1].click());
          expect(pressed.flat.at(-1)?.id).toBe(step.id);
        }
      }
    }
  });

  it('keeps a long plane name off the press, in its accessible name and title', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: DIHEDRAL }, { type: 'solve' });
    const { solution } = explain(solved);
    const step = solution.steps.find((candidate) => candidate.view?.trueShape)!;
    const long = 'линейный угол при ребре AB';
    const host = await renderPanel(
      run(solved, { type: 'reveal-all', stepIds: solution.steps.map((candidate) => candidate.id) }, { type: 'set-active-step', id: step.id }),
      { look: [], flat: [] },
      false,
      (shown) => ({
        ...shown,
        steps: shown.steps.map((candidate) => candidate.view?.trueShape
          ? { ...candidate, view: { ...candidate.view, plane: { ...candidate.view.plane, short: long } } }
          : candidate),
      }),
    );
    const press = [...host.querySelectorAll<HTMLButtonElement>('.step__views button')]
      .find((button) => button.textContent?.startsWith('Вынести'))!;
    expect(press.textContent).toBe('Вынести на плоскость');
    expect(press.getAttribute('aria-label')).toBe(`Вынести на плоскость: ${step.view!.trueShape ? step.view!.plane.name : ''}`);
    expect(press.title).toContain(step.view!.trueShape ? step.view!.plane.name : '');
  });

  it('is there from the question stage of a two-press reveal on', async () => {
    const solved = run(createInitialState(),
      { type: 'load-library-task', task: DIHEDRAL },
      { type: 'set-step-reveal', value: 'question' },
      { type: 'solve' });
    const { solution } = explain(solved);
    const ids = solution.steps.map((step) => step.id);
    const index = solution.steps.findIndex((step) => step.view);
    let state = solved;
    // Every step before it in full, then this one at its question — the active step.
    for (let press = 0; press < index * 2 + 1; press += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
    expect(state.revealedStage).toBe('question');
    expect(state.activeStepId).toBe(ids[index]);
    const host = await renderPanel(state, { look: [], flat: [] });
    const waiting = cards(host)[index];
    expect(waiting.querySelector<HTMLElement>('.step')!.dataset.stepStage).toBe('question');
    expect(viewButtons(waiting).map((button) => button.textContent)).toContain('Взглянуть вдоль ребра AB');
    for (const card of cards(host).slice(0, index)) expect(viewButtons(card)).toHaveLength(0);
  });
});
