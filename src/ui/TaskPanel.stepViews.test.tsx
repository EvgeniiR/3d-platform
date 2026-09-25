// @vitest-environment happy-dom

/**
 * The two presses a step with a viewpoint carries under its card: «Взглянуть …» on every
 * such step, «Вынести на плоскость» where the step's figure lies across the view. Both are
 * there from the step's question on, and in presentation as in preparation.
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

async function renderPanel(state: AppState, pressed: { look: SolutionStep[]; flat: SolutionStep[] }, readOnly = false): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const points = toSolvePoints(figure);
  const { solution, input } = explain(state);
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
  it('offers «Взглянуть …» on every step with a view and «Вынести на плоскость» on those with a plane', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: DIHEDRAL }, { type: 'solve' });
    const { solution } = explain(solved);
    expect(solution.steps.some((step) => step.view?.trueShape)).toBe(true);
    expect(solution.steps.some((step) => !step.view)).toBe(true);
    for (const readOnly of [false, true]) {
      const pressed = { look: [] as SolutionStep[], flat: [] as SolutionStep[] };
      const host = await renderPanel(run(solved, { type: 'reveal-all', stepIds: solution.steps.map((step) => step.id) }), pressed, readOnly);
      const shown = cards(host);
      expect(shown).toHaveLength(solution.steps.length);
      for (const [index, step] of solution.steps.entries()) {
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
          expect(buttons[1].textContent).toBe('Вынести на плоскость');
          expect(buttons[1].getAttribute('aria-label')).toBe(`Вынести на плоскость: ${step.view.plane.name}`);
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

  it('is there from the question stage of a two-press reveal on', async () => {
    const solved = run(createInitialState(),
      { type: 'load-library-task', task: DIHEDRAL },
      { type: 'set-step-reveal', value: 'question' },
      { type: 'solve' });
    const { solution } = explain(solved);
    const ids = solution.steps.map((step) => step.id);
    const index = solution.steps.findIndex((step) => step.view);
    let state = solved;
    // Every step before it in full, then this one at its question.
    for (let press = 0; press < index * 2 + 1; press += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
    expect(state.revealedStage).toBe('question');
    const host = await renderPanel(state, { look: [], flat: [] });
    const waiting = cards(host)[index];
    expect(waiting.querySelector<HTMLElement>('.step')!.dataset.stepStage).toBe('question');
    expect(viewButtons(waiting).map((button) => button.textContent)).toContain('Взглянуть вдоль ребра AB');
  });
});
