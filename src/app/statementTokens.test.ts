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

/** Узел условия, в котором стоит плейсхолдер этого поля. */
function tokenOf(state: AppState, key: string): string {
  if (state.statement.mode !== 'scene') throw new Error('условие должно быть связанным');
  const node = state.statement.nodes.find(
    (candidate) => candidate.kind === 'reference'
      && candidate.reference.kind === 'taskField'
      && candidate.reference.key === key,
  );
  if (!node) throw new Error(`условие не называет поле ${key}`);
  return node.id;
}

const FIELD = (key: string) => ({ kind: 'taskField', key }) as const;

describe('крестик у плейсхолдера поля задачи', () => {
  it('у пустого поля предлагает убрать упоминание, у заполненного — стереть значение', () => {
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

  it('частично заполненное поле тоже сначала стирается, а не убирается из текста', () => {
    const state = createInitialState();
    const [a] = state.scene.points.map((point) => point.id);
    const partial = run(state, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: a });
    expect(partial.slots.l1).toEqual([a]);
    expect(statementNodeRemoval(partial, tokenOf(partial, 'l1'), FIELD('l1')).kind).toBe('reset-slot');
  });

  it('«что сечём» по умолчанию значения не имеет: крестик убирает упоминание', () => {
    const cylinder = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!cylinder.ok) throw new Error(cylinder.error);
    const state = run(
      { ...createInitialState(), scene: cylinder.scene },
      { type: 'set-task-kind', kind: 'section' },
    );
    // Плейсхолдер рисует тело или многогранник, но само поле никто не трогал — правило
    // крестика читает значение поля, а не подпись плейсхолдера.
    const plain = { ...state, slots: { ...state.slots, target: [] } };
    expect(statementNodeRemoval(plain, 'node-1', FIELD('target'))).toEqual({ kind: 'remove-node', id: 'node-1' });

    const chosen = run(plain, { type: 'set-slot-target', key: 'target', value: state.scene.bodies[0].id });
    expect(statementNodeRemoval(chosen, 'node-1', FIELD('target')).kind).toBe('reset-slot');
  });

  it('плейсхолдер поля, которого у задачи больше нет, только убирается', () => {
    const state = createInitialState();
    const id = tokenOf(state, 'l1');
    expect(referencedSlot(state, FIELD('нет-такого'))).toBeNull();
    expect(statementNodeRemoval(state, id, FIELD('нет-такого'))).toEqual({ kind: 'remove-node', id });
  });

  it('обычная ссылка на объект остаётся обычным удалением', () => {
    const state = createInitialState();
    expect(statementNodeRemoval(state, 'node-1', { kind: 'figure' })).toEqual({ kind: 'remove-node', id: 'node-1' });
  });
});

describe('условие и данные задачи как два вида одного состояния', () => {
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

  it('стартовое условие называет каждое поле задачи', () => {
    const state = createInitialState();
    expect(taskFieldsMissingFromStatement(state)).toEqual([]);
    expect(statementNamesTaskField(state, 'l1')).toBe(true);
  });

  it('поле, убранное из текста, названо в панели и возвращается одним действием', () => {
    const state = createInitialState();
    if (state.statement.mode !== 'scene') throw new Error('условие должно быть связанным');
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
    // Возврат упоминания — правка условия, а не другая задача: решение не сбрасывается.
    expect(back.slots).toEqual(without.slots);
  });

  it('вернуть уже названное поле нечем — состояние не меняется', () => {
    const state = createInitialState();
    expect(run(state, { type: 'mention-task-field', key: 'l1' })).toBe(state);
    expect(run(state, { type: 'mention-task-field', key: 'нет-такого' })).toBe(state);
  });

  it('условие обычным текстом площадка не разбирает и полей в нём не ищет', () => {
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
