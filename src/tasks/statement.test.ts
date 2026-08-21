import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { statementReferenceNode, statementTextNode } from '../app/document';
import { createInitialState, reducer } from '../app/store';
import { LIBRARY, libraryStatementText } from './library';
import { statementParts, statementText } from './statement';

describe('условие документа', () => {
  it('новая задача получает редактируемый шаблон с полями решателя', () => {
    const state = createInitialState();
    expect(state.statement.mode).toBe('scene');
    if (state.statement.mode !== 'scene') return;
    expect(state.statement.edited).toBe(false);
    expect(state.statement.nodes.some(
      (node) => node.kind === 'reference' && node.reference.kind === 'taskField',
    )).toBe(true);
    expect(statementText(state)).toContain('объект не выбран');
  });

  it('задачник загружает точную авторскую формулировку как явные узлы', () => {
    const task = LIBRARY[0];
    const state = reducer(createInitialState(), { type: 'load-library-task', task });
    expect(statementText(state)).toBe(libraryStatementText(task));
    expect(state.statement.mode).toBe('scene');
    expect(statementParts(state).some((part) => part.kind === 'reference')).toBe(true);
  });

  it('обычный текст принадлежит учителю и не меняется вместе с фигурой', () => {
    const initial = reducer(createInitialState(), { type: 'set-statement-mode', mode: 'plain' });
    const written = reducer(initial, { type: 'set-plain-statement', text: 'Моё условие' });
    const changed = reducer(written, { type: 'set-scale', scale: SYMBOL_SCALE });
    expect(statementText(changed)).toBe('Моё условие');
    expect(changed.statement).toMatchObject({ mode: 'plain', edited: true });
  });

  it('ссылка обновляет имя и показывает удалённую точку ошибкой', () => {
    const initial = createInitialState();
    const point = initial.scene.points[0];
    const linked = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [
        statementTextNode('Дана точка '),
        statementReferenceNode({ kind: 'point', pointId: point.id }),
        statementTextNode('.'),
      ],
    });
    expect(statementText(linked)).toBe('Дана точка A.');

    const renamed = reducer(linked, { type: 'rename-point', id: point.id, name: 'P' });
    expect(statementText(renamed)).toBe('Дана точка P.');

    const removed = reducer(renamed, { type: 'remove-point', id: point.id });
    expect(statementParts(removed).find((part) => part.kind === 'reference')).toMatchObject({
      valid: false,
      text: 'удалённая точка',
    });
  });

  it('поле условия читает данные решателя, а смена типа создаёт новый шаблон', () => {
    const initial = createInitialState();
    const [first, second] = initial.scene.points;
    const filled = reducer(reducer(initial, { type: 'slot-add-point', key: 'l1', id: first.id }), {
      type: 'slot-add-point',
      key: 'l1',
      id: second.id,
    });
    expect(statementText(filled)).toContain('AB');

    const changed = reducer(filled, { type: 'set-task-kind', kind: 'distance-point-plane' });
    expect(changed.statement).toMatchObject({ mode: 'scene', edited: false });
    expect(statementText(changed)).toContain('расстояние от точки');
  });

  it('преобразует ссылки в обычный текст одним отменяемым действием', () => {
    const initial = createInitialState();
    const flattened = reducer(initial, { type: 'set-statement-mode', mode: 'plain' });
    expect(flattened.statement).toMatchObject({ mode: 'plain', edited: true });
    expect(statementText(flattened)).toBe(statementText(initial));

    const restored = reducer(flattened, { type: 'undo' });
    expect(restored.statement.mode).toBe('scene');
    expect(statementParts(restored).some((part) => part.kind === 'reference')).toBe(true);
  });

  it('правка формулировки не инвалидирует решение, а правка данных инвалидирует', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    let state = reducer(initial, { type: 'slot-add-point', key: 'l1', id: a.id });
    state = reducer(state, { type: 'slot-add-point', key: 'l1', id: b.id });
    state = reducer(state, { type: 'slot-add-point', key: 'l2', id: a.id });
    state = reducer(state, { type: 'slot-add-point', key: 'l2', id: c.id });
    state = reducer(state, { type: 'solve' });
    expect(state.solved).toBe(true);

    if (state.statement.mode !== 'scene') return;
    const edited = reducer(state, {
      type: 'set-scene-statement',
      nodes: [...state.statement.nodes, statementTextNode(' Пояснение.')],
    });
    expect(edited.solved).toBe(true);
    expect(edited.solutionStale).toBe(false);

    const changed = reducer(edited, { type: 'slot-remove-point', key: 'l1', index: 0 });
    expect(changed.solved).toBe(false);
    expect(changed.solutionStale).toBe(true);
  });
});

describe('условие сцены с круглым телом', () => {
  it('называет тело один раз и не разрывается списком параметров', () => {
    const start = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const state = reducer(start, { type: 'set-task-kind', kind: 'solid-volume' });
    const text = statementText(state);

    // Размеры уже названы в самом теле: «Дан шар с центром O и радиусом 3, найдите…».
    expect(text).toMatch(/^Дан шар/);
    expect(text).not.toContain('Радиус = ');
    expect(text).not.toMatch(/,\s*[А-ЯA-Z][а-яa-z]+ = /);
    expect(text).toContain(', найдите объём');
    // И единственное тело сцены уже подставлено в поле задачи.
    expect(text).not.toContain('тело не выбрано');
  });
});
