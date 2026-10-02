import { describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../model/scene';
import { statementText } from '../tasks/statement';
import {
  referencedSlot,
  statementNamesTaskField,
  statementNodeRemoval,
  taskFieldsMissingFromStatement,
} from './statementTokens';
import type { StatementNode, StatementReference } from './document';
import { createInitialState, reducer, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/** The statement node holding this field's placeholder. */
function tokenOf(state: AppState, key: string): string {
  if (state.statement.mode !== 'scene') throw new Error('the statement must be linked');
  const node = state.statement.nodes.find(
    (candidate) => candidate.kind === 'reference'
      && candidate.reference.kind === 'taskField'
      && candidate.reference.key === key,
  );
  if (!node) throw new Error(`the statement does not name the field ${key}`);
  return node.id;
}

const FIELD = (key: string) => ({ kind: 'taskField', key }) as const;

describe('the cross on a task-field placeholder', () => {
  it('offers to remove the mention for an empty field and to erase the value for a filled one', () => {
    const empty = createInitialState();
    const id = tokenOf(empty, 'l1');
    expect(statementNodeRemoval(empty, id, FIELD('l1'))).toEqual({ kind: 'remove-node', id });

    const [a, b] = empty.scene.points.map((point) => point.id);
    const filled = run(empty, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-segment', ids: [a, b] });
    expect(statementNodeRemoval(filled, id, FIELD('l1'))).toEqual({
      kind: 'reset-slot',
      slot: referencedSlot(filled, FIELD('l1')),
    });
  });

  it('a partially filled field is erased first too, rather than removed from the text', () => {
    const state = createInitialState();
    const [a] = state.scene.points.map((point) => point.id);
    const partial = run(state, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: a });
    expect(partial.slots.l1).toEqual([a]);
    expect(statementNodeRemoval(partial, tokenOf(partial, 'l1'), FIELD('l1')).kind).toBe('reset-slot');
  });

  it('“what to cut” has no value by default: the cross removes the mention', () => {
    const cylinder = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!cylinder.ok) throw new Error(cylinder.error);
    const state = run(
      { ...createInitialState(), scene: cylinder.scene },
      { type: 'set-task-kind', kind: 'section' },
    );
    // The placeholder draws a body or a polyhedron, but nobody touched the field itself — the
    // cross rule reads the field's value, not the placeholder's label.
    const plain = { ...state, slots: { ...state.slots, target: [] } };
    expect(statementNodeRemoval(plain, 'node-1', FIELD('target'))).toEqual({ kind: 'remove-node', id: 'node-1' });

    const chosen = run(plain, { type: 'set-slot-target', key: 'target', value: state.scene.bodies[0].id });
    expect(statementNodeRemoval(chosen, 'node-1', FIELD('target')).kind).toBe('reset-slot');
  });

  it('a placeholder of a field the task no longer has is only removed', () => {
    const state = createInitialState();
    const id = tokenOf(state, 'l1');
    expect(referencedSlot(state, FIELD('нет-такого'))).toBeNull();
    expect(statementNodeRemoval(state, id, FIELD('нет-такого'))).toEqual({ kind: 'remove-node', id });
  });

  it('an ordinary object reference stays an ordinary deletion', () => {
    const state = createInitialState();
    expect(statementNodeRemoval(state, 'node-1', { kind: 'figure' })).toEqual({ kind: 'remove-node', id: 'node-1' });
  });
});

describe('the statement and the task data as two views of one state', () => {
  it('recognizes an authored object reference only while that object is the selected target', () => {
    const cylinder = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!cylinder.ok) throw new Error(cylinder.error);
    const generated = run(
      { ...createInitialState(), scene: cylinder.scene },
      { type: 'set-task-kind', kind: 'section' },
    );
    if (generated.statement.mode !== 'scene') throw new Error('Expected a linked statement');
    // An authored reference names a fixed body, unlike the live target placeholder.
    const state = run(generated, {
      type: 'set-scene-statement',
      nodes: generated.statement.nodes.map((node) => node.kind === 'reference'
        && node.reference.kind === 'taskField' && node.reference.key === 'target'
        ? { ...node, reference: { kind: 'body', bodyId: cylinder.scene.bodies[0].id } }
        : node),
    });
    expect(statementNamesTaskField(state, 'target')).toBe(true);
    expect(taskFieldsMissingFromStatement(state)).toEqual([]);

    // Clearing the selection restores the polyhedron target, which this body reference does not name.
    const other = { ...state, slots: { ...state.slots, target: [] } };
    expect(statementNamesTaskField(other, 'target')).toBe(false);
  });

  it('keeps the generated target placeholder when its selection is cleared without keeping stale body givens', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'cylinder' },
      { type: 'set-task-kind', kind: 'section' });
    expect(statementText(state)).toContain('высота равна 5');
    const slot = referencedSlot(state, FIELD('target'));
    if (!slot) throw new Error('Expected the section target');
    state = run(state, { type: 'restart-slot', key: slot.key });
    expect(statementNamesTaskField(state, 'target')).toBe(true);
    expect(statementText(state)).not.toContain('цилиндр');
    expect(statementText(state)).not.toContain('высота равна');
  });

  it('the starting statement names every task field', () => {
    const state = createInitialState();
    expect(taskFieldsMissingFromStatement(state)).toEqual([]);
    expect(statementNamesTaskField(state, 'l1')).toBe(true);
  });

  it('a field removed from the text is named in the panel and returned by one action', () => {
    const state = createInitialState();
    if (state.statement.mode !== 'scene') throw new Error('the statement must be linked');
    const id = tokenOf(state, 'l1');
    const without = run(state, {
      type: 'set-scene-statement',
      nodes: state.statement.nodes.filter((node) => node.id !== id),
    });
    expect(statementNamesTaskField(without, 'l1')).toBe(false);
    expect(taskFieldsMissingFromStatement(without).map((slot) => slot.key)).toEqual(['l1']);

    const back = run(without, { type: 'mention-task-field', key: 'l1' });
    expect(taskFieldsMissingFromStatement(back)).toEqual([]);
    expect(statementText(back)).toContain('Первая прямая');
    // Restoring a mention is an edit of the statement, not another task: the solution is not reset.
    expect(back.slots).toEqual(without.slots);
  });

  it('there is nothing to restore for a field that is already named — the state does not change', () => {
    const state = createInitialState();
    expect(run(state, { type: 'mention-task-field', key: 'l1' })).toBe(state);
    expect(run(state, { type: 'mention-task-field', key: 'нет-такого' })).toBe(state);
  });

  it('the platform does not parse a plain-text statement and does not look for fields in it', () => {
    const state = run(createInitialState(), { type: 'set-statement-mode', mode: 'plain' });
    expect(taskFieldsMissingFromStatement(state)).toEqual([]);
    expect(statementNamesTaskField(state, 'l1')).toBe(false);
  });
});

describe('a segment the statement names once', () => {
  const ratio = (from: string[], to: string[], line: [string, string]): AppState => {
    const base = run(createInitialState(), { type: 'set-task-kind', kind: 'segment-plane-ratio' });
    const ref = (reference: StatementReference): StatementNode => ({ id: `n-${Math.random()}`, kind: 'reference', reference });
    return {
      ...base,
      slots: { ...base.slots, from, to },
      statement: {
        mode: 'scene',
        edited: true,
        nodes: [
          ref({ kind: 'taskField', key: 'plane' }),
          ref({ kind: 'line', a: line[0], b: line[1] }),
          ref({ kind: 'taskField', key: 'from' }),
        ],
      },
    };
  };

  it('names both of its ends, so the task does not report the end field as missing', () => {
    const state = ratio(['B'], ['C'], ['B', 'C']);
    expect(statementNamesTaskField(state, 'to')).toBe(true);
    expect(taskFieldsMissingFromStatement(state)).toEqual([]);
  });

  it('does not cover a segment other than the one the fields hold', () => {
    const state = ratio(['B'], ['C'], ['B', 'D']);
    expect(statementNamesTaskField(state, 'to')).toBe(false);
    expect(taskFieldsMissingFromStatement(state).map((slot) => slot.key)).toEqual(['to']);
  });
});
