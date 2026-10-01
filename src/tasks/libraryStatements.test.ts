import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/scene';
import { getTemplate } from '../model/templates';
import { LIBRARY, libraryStatementText, type LibraryTask } from './library';
import { givenRoundBodyHeight } from './bodyStatement';
import { statementParts, statementText } from './statement';
import { slotIds } from '../solve/types';

function opened(task: LibraryTask) {
  return reducer(createInitialState(), { type: 'load-library-task', task });
}

describe('complete authored task statements', () => {
  it.each(LIBRARY)('resolves the real topology and givens for $id', (task) => {
    const state = opened(task);
    const figure = computeFigure(state.scene, resolveScene(state.scene));
    const parts = statementParts(state, figure.faces.map((face) => face.ids));
    expect(parts.filter((part) => part.kind === 'reference' && !part.valid)).toEqual([]);
    for (const text of [libraryStatementText(task), parts.map((part) => part.text).join('')]) {
      expect(text).not.toMatch(/\{[^}]+\}|undefined|NaN|недоступна|удалён|не выбран/);
      expect(text).not.toContain(task.expected);
      if (task.expectedText) expect(text).not.toContain(task.expectedText);
    }

    // Dimensions are actual linked givens, not numbers accidentally found in a point name.
    const explicit = [...task.statement.matchAll(/\{param:([^}]+)\}/g)].map((match) => match[1]);
    for (const parameter of getTemplate(task.template.id)!.params.filter((parameter) => parameter.kind === 'expr')) {
      if (explicit.includes(parameter.key)) continue;
      if (parameter.key === 'r' && task.statement.includes('{body:')) continue;
      if (parameter.key === 'h' && task.statement.includes('{body:') && state.scene.bodies.some((body) => givenRoundBodyHeight(state.scene, body) === task.template.params.h)) continue;
      // An angle between two base lines of a right prism is independent of its height.
      expect([task.template.id, task.kind, parameter.key]).toEqual(['prism', 'angle-lines', 'h']);
      const baseIds = state.scene.points.filter((point) => point.role === 'vertex').slice(0, Number(task.template.params.n)).map((point) => point.id);
      expect(Object.values(state.slots).flatMap(slotIds).every((id) => baseIds.includes(id))).toBe(true);
    }

    const givens = task.statement.split(/Найдите|Постройте|Составьте/)[0];
    for (const extra of task.extras ?? []) {
      expect(givens).toContain(`{point:${extra.name}}`);
      if (extra.def.kind === 'midpoint' || extra.def.kind === 'ratio') {
        expect(givens).toContain(`{line:${extra.def.a},${extra.def.b}}`);
      } else if (extra.def.kind === 'on-body') {
        expect(givens).toContain('середины трёх различных образующих');
        expect(extra.def.t).toBe('1/2');
      }
    }
  });

  it.each(['cylinder-volume', 'cone-surface-area', 'cylinder-transverse-section'])('keeps both dimensions linked in preview and lesson: %s', (id) => {
    const original = LIBRARY.find((task) => task.id === id)!;
    for (const r of ['1/3', '√2', '7']) for (const h of ['1/2', '√3', '11']) {
      const task = { ...original, template: { ...original.template, params: { ...original.template.params, r, h } } };
      const state = opened(task);
      for (const text of [libraryStatementText(task), statementText(state)]) {
        expect(text).toContain(r);
        expect(text).toContain(`высота равна ${h}`);
      }
      const resized = reducer(state, { type: 'set-template-param', key: 'h', value: '13/2' });
      expect(statementText(resized)).toContain('высота равна 13/2');
      expect(statementText(resized)).not.toContain('Ответ');
    }
  });

  it('fixes the coordinate frame and keeps renamed dihedral points live', () => {
    const equation = libraryStatementText(LIBRARY.find((task) => task.id === 'cube-plane-equation')!);
    expect(equation).toContain('прямоугольную систему координат');
    expect(equation).toContain('Положительные полуоси x, y, z');
    expect(equation).toContain('AB, AD, AA₁ соответственно');
    const task = LIBRARY.find((task) => task.id === 'cube-dihedral-abc1')!;
    let state = opened(task);
    state = reducer(state, { type: 'rename-point', id: 'D', name: 'P' });
    state = reducer(state, { type: 'rename-point', id: 'C1', name: 'Q' });
    expect(statementText(state)).toContain('грани которого содержат точки P и Q');
  });
});
