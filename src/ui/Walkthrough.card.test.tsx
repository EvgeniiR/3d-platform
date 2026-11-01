// @vitest-environment happy-dom

/**
 * The card of the solution walkthrough (D-099): what it lists, what it presses, and what it
 * says when there is no solution to read.
 */

import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { createSceneStatement } from '../tasks/statement';
import type { LessonChanges } from '../app/lessonChanges';
import { createInitialState, type Action, type AppState } from '../app/store';
import { cleanup, renderCard, solutionOf } from './walkthroughRender.testSupport';
import { run } from '../test/storeHarness';

afterEach(cleanup);

const PRISM = LIBRARY.find((task) => task.id === 'school-prism3-oblique-plane-distance')!;

function solvedPrism(): AppState {
  return run(
    createInitialState(),
    { type: 'load-library-task', task: PRISM },
    { type: 'set-solution-method', method: 'coordinate' },
    { type: 'solve' },
  );
}

function opened(count: number, ...more: Action[]): AppState {
  const solved = solvedPrism();
  const ids = solutionOf(solved).steps.map((step) => step.id);
  let state = solved;
  for (let press = 0; press < count; press += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
  return run(state, ...more);
}

const text = (host: HTMLElement): string => host.textContent ?? '';
const buttonNamed = (host: HTMLElement, name: string | RegExp): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
    typeof name === 'string' ? button.textContent?.trim() === name : name.test(button.textContent?.trim() ?? ''),
  );

describe('the steps on the card', () => {
  it('lists one row for every revealed step and writes out the one in focus', async () => {
    for (let count = 0; count <= 4; count += 1) {
      const state = opened(count);
      const { host } = await renderCard(state);
      const rows = [...host.querySelectorAll('.steps .step')];
      expect(rows, `${count} open`).toHaveLength(count);
      expect(host.querySelectorAll('[data-testid="walkthrough-step"]'), `${count} open`).toHaveLength(count > 0 ? 1 : 0);
      if (count > 0) {
        // With no step chosen the last open one is in focus.
        expect(rows.at(-1)!.getAttribute('aria-current')).toBe('step');
        expect(host.querySelectorAll('.step[aria-current]')).toHaveLength(1);
      }
    }
  });

  it('puts the step the class chose in focus, wherever it stands in the list', async () => {
    const state = opened(3);
    const solution = solutionOf(state);
    const { host } = await renderCard(run(state, { type: 'set-active-step', id: solution.steps[0].id }));
    const rows = [...host.querySelectorAll<HTMLElement>('.steps .step')];
    expect(rows[0].getAttribute('aria-current')).toBe('step');
    expect(rows[0].getAttribute('aria-pressed')).toBe('true');
    expect(rows[2].getAttribute('aria-current')).toBeNull();
  });

  it('presses the step it is told to when a row is pressed', async () => {
    const state = opened(2);
    const { host, dispatched } = await renderCard(state);
    await act(async () => host.querySelectorAll<HTMLElement>('.steps .step')[0].click());
    expect(dispatched).toContainEqual({ type: 'set-active-step', id: solutionOf(state).steps[0].id });
  });

  it('counts the steps still closed and the open ones in the indicator', async () => {
    const total = solutionOf(solvedPrism()).steps.length;
    const { host } = await renderCard(opened(2));
    // What is left is said once, by the counter and its dots: no second count under the list.
    expect(text(host)).not.toContain('Ещё шагов');
    expect(text(host)).toContain(`Шаг 2 из ${total}`);
    expect(host.querySelectorAll('.walkthrough__dot')).toHaveLength(total);
    expect(host.querySelectorAll('.walkthrough__dot.is-open')).toHaveLength(2);
    expect(host.querySelector('.walkthrough__counter')?.textContent).toBe(`Шаг 2 из ${total}`);
    expect(host.querySelector('.walkthrough__dots')?.getAttribute('aria-label')).toBe(`Открыто шагов: 2 из ${total}`);
  });

  it('asks for the first step before any is open, and steps back only from the second', async () => {
    const { host } = await renderCard(opened(0));
    expect(text(host)).toContain('Нажмите «Показать первый шаг»');
    expect(buttonNamed(host, /^‹ Шаг назад/)!.disabled).toBe(true);
    const { host: second } = await renderCard(opened(2));
    expect(buttonNamed(second, /^‹ Шаг назад/)!.disabled).toBe(false);
  });
});

describe('the question beside the statement', () => {
  it('omits the duplicate only for an untouched complete canonical linked request', async () => {
    const base = run(solvedPrism(), { type: 'set-solution-method', method: 'coordinate' }, { type: 'solve' });
    const canonical = createSceneStatement(base);
    if (canonical.mode !== 'scene') throw new Error('Expected linked generated statement');
    const statements = [
      [canonical, false],
      [{ ...canonical, edited: true }, true],
      [{ ...canonical, generator: { kind: 'library', taskId: PRISM.id } }, true],
      [{ ...canonical, nodes: canonical.nodes.filter((node) => node.kind !== 'reference' || node.reference.kind !== 'taskField') }, true],
      [{ mode: 'plain', text: 'Teacher-authored wording', edited: true }, true],
    ] as const;
    for (const [statement, expected] of statements) {
      const { host } = await renderCard({ ...base, statement });
      expect(host.querySelector('.solution__question') !== null).toBe(expected);
      expect(host.querySelector('.statement')?.textContent).toBeTruthy();
    }
  });
});

describe('the controls of the card', () => {
  it('keeps rare disclosure preferences off the card without revealing the answer', async () => {
    const initial = run(solvedPrism(), { type: 'set-solution-method', method: 'coordinate' }, { type: 'solve' });
    const { host, dispatched } = await renderCard(initial);
    expect(host.textContent).not.toContain('Шаг в два касания');
    expect(buttonNamed(host, 'Показать ответ')).toBeDefined();
    expect(host.querySelector('[data-testid="walkthrough-answer"] .answer__hidden')?.textContent).toBe('скрыт');
    expect(host.querySelector('.walkthrough__answer')).toBeNull();
    expect(host.querySelector('.walkthrough__nav [data-testid="walkthrough-answer"]')).not.toBeNull();
    expect(dispatched).toEqual([]);
  });

  it('has the five presses of the lesson, none of them small', async () => {
    const { host, dispatched } = await renderCard(opened(1));
    const names = ['‹ Шаг назад', 'Следующий шаг ›', 'Показать ответ', 'Показать все шаги'];
    for (const name of names) expect(buttonNamed(host, name), name).toBeDefined();
    await act(async () => buttonNamed(host, 'Действия разбора')!.click());
    for (const name of ['Во весь экран', 'Свернуть', 'Вернуться к задаче']) expect(buttonNamed(document.body, name), name).toBeDefined();
    for (const button of host.querySelectorAll('.walkthrough__head button, .walkthrough__nav button')) {
      expect(button.classList.contains('btn--sm'), button.textContent ?? '').toBe(false);
    }
    await act(async () => buttonNamed(host, 'Показать ответ')!.click());
    expect(dispatched).toContainEqual({ type: 'toggle-hide-answer' });
  });

  it('calls the workspace for the fold, the way out and the full screen', async () => {
    const calls: string[] = [];
    const { host } = await renderCard(opened(1), { calls });
    for (const name of ['Во весь экран', 'Свернуть', 'Вернуться к задаче']) {
      await act(async () => buttonNamed(host, 'Действия разбора')!.click());
      await act(async () => buttonNamed(document.body, name)!.click());
      expect(document.querySelector('.popover__panel')).toBeNull();
    }
    expect(calls).toEqual(['fullscreen', 'collapse', 'exit']);
  });

  it('leaves out the full screen where the browser has none', async () => {
    const { host } = await renderCard(opened(1), { fullscreenAvailable: false });
    await act(async () => buttonNamed(host, 'Действия разбора')!.click());
    expect(buttonNamed(document.body, 'Во весь экран')).toBeUndefined();
  });

  it('keeps the next press as a statement once every step is open', async () => {
    const total = solutionOf(solvedPrism()).steps.length;
    const { host } = await renderCard(opened(total));
    expect(buttonNamed(host, 'Все шаги показаны')!.disabled).toBe(true);
    expect(buttonNamed(host, 'Свернуть шаги')).toBeDefined();
  });
});

describe('what was drawn during the walkthrough', () => {
  const changes: LessonChanges = { added: ['точка M', 'отрезок AC'], removed: [], moved: [], changed: [], restyled: [], problem: [] };

  it('is a row with the words and the way back, only when something differs', async () => {
    const { host: quiet } = await renderCard(opened(1));
    expect(quiet.querySelector('[data-testid="lesson-changes"]')).toBeNull();

    const calls: string[] = [];
    const { host } = await renderCard(opened(1), { changes, calls });
    const row = host.querySelector('[data-testid="lesson-changes"]')!;
    expect(row.textContent).toContain('Изменено во время разбора');
    expect(row.textContent).toContain('Добавлено: точка M, отрезок AC');
    await act(async () => buttonNamed(host, 'Вернуть чертёж к началу разбора')!.click());
    expect(calls).toEqual(['return']);
  });
});

describe('when there is no solution to read', () => {
  it('says the data are incomplete and offers the way back to the task', async () => {
    const start = run(createInitialState(), { type: 'set-task-kind', kind: 'angle-lines' });
    const calls: string[] = [];
    const { host } = await renderCard({ ...start, walkthrough: 'card' }, { calls });
    expect(text(host)).toContain('Данные задачи заполнены не полностью.');
    expect(host.querySelectorAll('.steps')).toHaveLength(0);
    expect(host.querySelector('.walkthrough__nav')).toBeNull();
    const back = [...host.querySelectorAll<HTMLButtonElement>('.callout button')].find(
      (button) => button.textContent === 'Вернуться к задаче',
    )!;
    await act(async () => back.click());
    expect(calls).toEqual(['exit']);
  });

  it('shows the reason of a refusal in the place of the steps', async () => {
    const { host } = await renderCard(opened(0), { outcome: () => ({ ok: false, error: 'Нельзя решить это' }) });
    expect(host.querySelector('.callout--error')?.textContent).toBe('Нельзя решить это');
    expect(host.querySelectorAll('.steps')).toHaveLength(0);
  });

  it('keeps the method line while the solution is being prepared', async () => {
    const solved = solvedPrism();
    const { host } = await renderCard(solved, { outcome: () => null });
    expect(host.querySelector('.method-line')).not.toBeNull();
  });
});
