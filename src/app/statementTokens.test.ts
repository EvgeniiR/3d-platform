import { describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../model/scene';
import { statementText } from '../tasks/statement';
import {
  referencedSlot,
  statementNamesTaskField,
  statementNodeRemoval,
  taskFieldsMissingFromStatement,
} from './statementTokens';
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
  it('поле названо и тогда, когда условие называет сам выбранный объект', () => {
    const cylinder = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!cylinder.ok) throw new Error(cylinder.error);
    const state = run(
      { ...createInitialState(), scene: cylinder.scene },
      { type: 'set-task-kind', kind: 'section' },
    );
    // «Дан цилиндр OO₁ …» — плейсхолдера «что сечём» в тексте нет, но сечём именно его.
    expect(statementNamesTaskField(state, 'target')).toBe(true);
    expect(taskFieldsMissingFromStatement(state)).toEqual([]);

    // А вот многогранник, которого текст не называет, — уже расхождение.
    const other = { ...state, slots: { ...state.slots, target: [] } };
    expect(statementNamesTaskField(other, 'target')).toBe(false);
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
