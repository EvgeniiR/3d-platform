// @vitest-environment happy-dom

/**
 * The two presses a step with a viewpoint carries on the walkthrough's card: “View …” on every
 * such step, “Draw in true shape” where the step's figure lies across the view. They stand under
 * the step in focus only — the active one, or with the final drawing chosen the last open one
 * — from the step's question on.
 */

import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import type { SolutionStep } from '../solve/types';
import { createInitialState } from '../app/store';
import { cleanup, renderCard, solutionOf } from './walkthroughRender.testSupport';
import { run } from '../test/storeHarness';

afterEach(cleanup);

/** A solution with true-shape steps beside steps that have no view: the card offers a view only where the step has one. */
const TRUE_SHAPE_TASK = LIBRARY.find((task) => task.id === 'cube-line-plane')!;

const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('.steps > li')];
const viewButtons = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('.walkthrough__views button')];

describe('a step viewpoint on the card', () => {
  it('stands under the step in focus only, and offers “View …” and “Draw in true shape” there', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: TRUE_SHAPE_TASK }, { type: 'solve' });
    const realSolution = solutionOf(solved);
    // The no-view branch is explicit UI data, independent of which steps a solver currently annotates.
    const solution = {
      ...realSolution,
      steps: [...realSolution.steps, { ...realSolution.steps[0], id: 'fixture-without-view', view: undefined }],
    };
    expect(realSolution.steps.some((step) => step.view?.trueShape)).toBe(true);
    expect(solution.steps.some((step) => !step.view)).toBe(true);
    const all = run(solved, { type: 'reveal-all', stepIds: solution.steps.map((step) => step.id) });

    for (const [index, step] of solution.steps.entries()) {
      const look: SolutionStep[] = [];
      const flat: SolutionStep[] = [];
      const { host } = await renderCard(run(all, { type: 'set-active-step', id: step.id }), {
        outcome: (outcome) => (outcome?.ok ? { ok: true, solution } : outcome),
        onLookAlong: (pressed) => look.push(pressed),
        onFlatten: (pressed) => flat.push(pressed),
      });
      const shown = rows(host);
      expect(shown).toHaveLength(solution.steps.length);
      // Only the step in focus carries the presses, under its row.
      expect(shown.filter((row) => row.querySelector('.walkthrough__views'))).toHaveLength(step.view ? 1 : 0);
      const buttons = viewButtons(host);
      // Never a press inside the row's own button: that only re-selects the step.
      expect(shown[index].querySelector('.step button')).toBeNull();
      expect(shown[index].classList.contains('is-current')).toBe(true);
      if (!step.view) {
        expect(buttons, step.id).toHaveLength(0);
        continue;
      }
      expect(shown[index].querySelector('.walkthrough__views')).not.toBeNull();
      expect(buttons[0].textContent).toBe(`Взглянуть ${step.view.along}`);
      if (step.view.trueShape) {
        // A short name is written on the press itself, and it is the press's name.
        expect(buttons[1].textContent).toBe(`Вынести на плоскость ${step.view.plane.short}`);
        expect(buttons[1].getAttribute('aria-label')).toBeNull();
        expect(buttons[1].title).toContain(step.view.plane.name);
      } else {
        expect(buttons, step.id).toHaveLength(1);
      }
      await act(async () => buttons[0].click());
      expect(look.at(-1)?.id).toBe(step.id);
      if (buttons[1]) {
        await act(async () => buttons[1].click());
        expect(flat.at(-1)?.id).toBe(step.id);
      }
    }
  });

  it('is for the last open step while the final drawing is chosen', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: TRUE_SHAPE_TASK }, { type: 'solve' });
    const solution = solutionOf(solved);
    const ids = solution.steps.map((step) => step.id);
    const all = run(solved, { type: 'reveal-all', stepIds: ids });
    expect(all.activeStepId).toBeNull();
    const { host } = await renderCard(all, { onLookAlong: () => undefined, onFlatten: () => undefined });
    const last = solution.steps.at(-1)!;
    expect(rows(host).at(-1)!.classList.contains('is-current')).toBe(true);
    expect(viewButtons(host).length > 0).toBe(Boolean(last.view));
  });

  it('keeps a long plane name off the press, in its accessible name and title', async () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: TRUE_SHAPE_TASK }, { type: 'solve' });
    const solution = solutionOf(solved);
    const step = solution.steps.find((candidate) => candidate.view?.trueShape)!;
    const long = 'очень длинное название плоскости для проверки';
    const state = run(
      solved,
      { type: 'reveal-all', stepIds: solution.steps.map((candidate) => candidate.id) },
      { type: 'set-active-step', id: step.id },
    );
    const { host } = await renderCard(state, {
      onLookAlong: () => undefined,
      onFlatten: () => undefined,
      outcome: (outcome) =>
        outcome && outcome.ok
          ? {
              ok: true,
              solution: {
                ...outcome.solution,
                steps: outcome.solution.steps.map((candidate) =>
                  candidate.view?.trueShape
                    ? { ...candidate, view: { ...candidate.view, plane: { ...candidate.view.plane, short: long } } }
                    : candidate,
                ),
              },
            }
          : outcome,
    });
    const press = [...host.querySelectorAll<HTMLButtonElement>('.walkthrough__views button')].find((button) =>
      button.textContent?.startsWith('Вынести'),
    )!;
    expect(press.textContent).toBe('Вынести на плоскость');
    expect(press.getAttribute('aria-label')).toBe(`Вынести на плоскость: ${step.view!.trueShape ? step.view!.plane.name : ''}`);
    expect(press.title).toContain(step.view!.trueShape ? step.view!.plane.name : '');
  });

  it('is there from the question stage of a two-press reveal on', async () => {
    const solved = run(
      createInitialState(),
      { type: 'load-library-task', task: TRUE_SHAPE_TASK },
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'solve' },
    );
    const solution = solutionOf(solved);
    const ids = solution.steps.map((step) => step.id);
    const index = solution.steps.findIndex((step) => step.view);
    let state = solved;
    // Every step before it in full, then this one at its question — the active step.
    for (let press = 0; press < index * 2 + 1; press += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
    expect(state.revealedStage).toBe('question');
    expect(state.activeStepId).toBe(ids[index]);
    const { host } = await renderCard(state, { onLookAlong: () => undefined, onFlatten: () => undefined });
    const waiting = rows(host)[index];
    expect(waiting.querySelector<HTMLElement>('.step')!.dataset.stepStage).toBe('question');
    expect(viewButtons(host).map((button) => button.textContent)).toContain(`Взглянуть ${solution.steps[index].view!.along}`);
    for (const row of rows(host).slice(0, index)) expect(row.querySelector('.walkthrough__views')).toBeNull();
  });
});
