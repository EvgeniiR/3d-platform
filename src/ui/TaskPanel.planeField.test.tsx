// @vitest-environment happy-dom

/**
 * The section task's plane field holding a plane given by parallelism: one chip that names
 * the plane whole, no «n/3» counter, no point picker, and «×» clears the field (D-097).
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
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

async function renderPanel(state: AppState, dispatched: Action[]): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  await act(async () => {
    root!.render(
      <TaskPanel
        state={state}
        points={toSolvePoints(figure)}
        outcome={null}
        methodOptions={[]}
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
        onOpenWalkthrough={() => undefined}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  return container;
}

function withParallelPlane(): AppState {
  const start = reducer(createInitialState(), { type: 'set-task-kind', kind: 'section' });
  const id = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
  return {
    ...start,
    statement: { mode: 'plain', text: 'Teacher-authored condition', edited: true },
    slots: { ...start.slots, plane: { refs: ['A', 'B', 'C', 'C1'].map(id), form: 'parallel-line' } },
  };
}

describe('the plane field in the task panel', () => {
  it('shows one chip with the symbolic name, without a counter or a point picker', async () => {
    const view = await renderPanel(withParallelPlane(), []);
    const slot = view.querySelector('.slot__chips')!.closest('.slot')!;
    const chips = slot.querySelectorAll('.chip');
    expect(chips).toHaveLength(1);
    expect(chips[0].textContent).toContain('(A, B ∥ CC₁)');
    expect(slot.querySelector('.slot__count')).toBeNull();
    expect(slot.querySelector('.slot__picker')).toBeNull();
    expect(slot.classList.contains('is-full')).toBe(true);
  });

  it('«×» on the chip clears the whole field', async () => {
    const dispatched: Action[] = [];
    const state = withParallelPlane();
    const view = await renderPanel(state, dispatched);
    const remove = view.querySelector<HTMLButtonElement>('.slot__chips .chip__remove')!;
    expect(remove.getAttribute('aria-label')).toContain('плоскость');
    await act(async () => {
      remove.click();
    });
    expect(dispatched).toEqual([{ type: 'slot-remove-point', key: 'plane', index: 0 }]);
    expect(reducer(state, dispatched[0]).slots.plane).toEqual([]);
  });

  it('keeps three-point chips and the counter for a plane through points', async () => {
    const start = reducer(createInitialState(), { type: 'set-task-kind', kind: 'section' });
    const ids = ['A', 'B', 'C'].map((name) => start.scene.points.find((point) => point.name === name)!.id);
    const view = await renderPanel(
      { ...start, statement: { mode: 'plain', text: 'Teacher-authored condition', edited: true }, slots: { ...start.slots, plane: ids } },
      [],
    );
    const slot = view.querySelector('.slot__chips')!.closest('.slot')!;
    expect(slot.querySelectorAll('.chip')).toHaveLength(3);
    expect(slot.querySelector('.slot__count')?.textContent).toBe('3/3');
  });
});
