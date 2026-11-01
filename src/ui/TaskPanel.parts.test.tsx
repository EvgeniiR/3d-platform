// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { resolveScene } from '../model/resolveScene';
import { computeFigure, toSolvePoints } from '../model/figure';
import { referencePartInput } from '../solve/parts/testSupport';
import * as search from '../solve/claim/search';
import { TaskPanel } from './TaskPanel';

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function fixture(): AppState {
  const source = referencePartInput('parts-box', { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'W' });
  const state = reducer({ ...createInitialState(), scene: source.scene! }, { type: 'set-task-kind', kind: 'volume-ratio' });
  return { ...state, activeSlot: null, statement: { mode: 'plain', text: 'Choose an ordered quotient of volumes.', edited: true } };
}
async function render(state: AppState, actions: Action[]) {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const resolved = resolveScene(state.scene),
    figure = computeFigure(state.scene, resolved);
  await act(async () =>
    root!.render(
      <TaskPanel
        state={state}
        points={toSolvePoints(figure)}
        outcome={null}
        methodOptions={[]}
        solveBlocked={null}
        faces={figure.faces}
        resolved={resolved}
        bodies={[{ id: 'body-round', label: 'Round solid' }]}
        polyhedra={state.scene.polyhedra.map((body) => ({ id: body.id, label: body.refs.join(''), error: null }))}
        sceneHoverPointId={null}
        onStatementReferenceFocus={() => undefined}
        statementPickActive={false}
        pickedStatementReference={null}
        onStartStatementPick={() => undefined}
        onCancelStatementPick={() => undefined}
        onOpenWalkthrough={() => undefined}
        dispatch={(action) => actions.push(action)}
      />,
    ),
  );
  return host;
}

describe('ordered volume target controls', () => {
  it('shows independent labeled selectors, an empty numerator and a visible main-figure denominator', async () => {
    const noSearch = vi.spyOn(search, 'search').mockImplementation(() => {
      throw Error('Target controls must not search');
    });
    const state = fixture(),
      actions: Action[] = [],
      host = await render(state, actions);
    const numerator = host.querySelector<HTMLSelectElement>('select[aria-label="Тело в числителе"]')!;
    const denominator = host.querySelector<HTMLSelectElement>('select[aria-label="Тело в знаменателе"]')!;
    expect(numerator.value).toBe('');
    expect(denominator.value).toBe('figure');
    for (const select of [numerator, denominator]) {
      expect([...select.options].map((option) => option.value)).toContain('figure');
      expect([...select.options].map((option) => option.value)).not.toContain('body-round');
    }
    const selected = state.scene.polyhedra[0].id;
    await act(async () => {
      numerator.value = selected;
      numerator.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(actions.at(-1)).toEqual({ type: 'set-slot-target', key: 'numerator', value: selected });
    const pick = [...numerator.closest('.slot')!.querySelectorAll('button')].find((button) => button.textContent === 'На чертеже')!;
    await act(async () => pick.click());
    expect(actions.at(-1)).toEqual({ type: 'set-active-slot', key: 'numerator' });
    expect(reducer(state, actions.at(-1)!).activeSlot).toBe('numerator');
    expect(noSearch).not.toHaveBeenCalled();
  });
});
