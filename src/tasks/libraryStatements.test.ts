import { describe, expect, it } from 'vitest';
import { taskFieldsMissingFromStatement } from '../app/statementTokens';
import { createInitialState, reducer } from '../app/store';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { activeParams, getTemplate } from '../model/templates';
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
    const parts = statementParts(
      state,
      figure.faces.map((face) => face.ids),
    );
    expect(parts.filter((part) => part.kind === 'reference' && !part.valid)).toEqual([]);
    for (const text of [libraryStatementText(task), parts.map((part) => part.text).join('')]) {
      expect(text).not.toMatch(/\{[^}]+\}|undefined|NaN|недоступна|удалён|не выбран/);
      expect(text).not.toContain(task.expected);
      if (task.expectedText) expect(text).not.toContain(task.expectedText);
    }

    // Dimensions are actual linked givens, not numbers accidentally found in a point name.
    const explicit = [...task.statement.matchAll(/\{(?:param|given):([^}]+)\}/g)].map((match) => match[1]);
    for (const parameter of activeParams(getTemplate(task.template.id)!, task.template.params).filter(
      (parameter) => parameter.kind === 'expr',
    )) {
      if (explicit.includes(parameter.key)) continue;
      if (parameter.key === 'r' && task.statement.includes('{body:')) continue;
      // The body of a frustum states both radii, the upper one as `r2`.
      if (parameter.key === 'r2' && task.template.id === 'frustum-cone' && task.statement.includes('{body:')) continue;
      if (
        parameter.key === 'h' &&
        task.statement.includes('{body:') &&
        state.scene.bodies.some((body) => givenRoundBodyHeight(state.scene, body) === task.template.params.h)
      )
        continue;
      // An angle between two base lines of a right prism is independent of its height.
      expect([task.template.id, task.kind, parameter.key]).toEqual(['prism', 'angle-lines', 'h']);
      const baseIds = state.scene.points
        .filter((point) => point.role === 'vertex')
        .slice(0, Number(task.template.params.n))
        .map((point) => point.id);
      expect(
        Object.values(state.slots)
          .flatMap(slotIds)
          .every((id) => baseIds.includes(id)),
      ).toBe(true);
    }

    // A given choice (∠BAD, the projection point of a general body) is a stated datum like a length.
    for (const parameter of activeParams(getTemplate(task.template.id)!, task.template.params)) {
      if (parameter.kind === 'choice' && parameter.given) expect(explicit, `${task.id}: ${parameter.key}`).toContain(parameter.key);
    }

    const givens = task.statement.split(/Найдите|Постройте|Составьте/)[0];
    for (const extra of task.extras ?? []) {
      expect(givens).toContain(`{point:${extra.name}}`);
      if (extra.def.kind === 'midpoint' || extra.def.kind === 'ratio') {
        expect(givens).toContain(`{line:${extra.def.a},${extra.def.b}}`);
      } else if (
        extra.def.kind === 'face-center' ||
        extra.def.kind === 'face-incenter' ||
        extra.def.kind === 'face-circumcenter' ||
        extra.def.kind === 'on-face'
      ) {
        // The statement names the face by the same vertex set the definition uses.
        const faces = [...givens.matchAll(/\{face:([^}]+)\}/g)].map((match) => [...match[1].split(',')].sort().join());
        expect(faces, `${task.id}: ${extra.name}`).toContain([...extra.def.refs].sort().join());
      } else if (extra.def.kind === 'on-line') {
        expect(givens).toContain(`{line:${extra.def.a},${extra.def.b}}`);
      } else if (extra.def.kind === 'cross-lines') {
        // The first line is either through two points or through `a` along a named direction.
        const first = extra.def.along ? extra.def.along : [extra.def.a, extra.def.b];
        for (const [a, b] of [first, [extra.def.c, extra.def.d]]) expect(givens).toContain(`{line:${a},${b}}`);
      } else if (extra.def.kind === 'on-body') {
        expect(givens).toContain('середины трёх различных образующих');
        expect(extra.def.t).toBe('1/2');
      }
    }
  });

  /*
   * The panel warns «Условие не называет …» about a field the statement leaves out. A task
   * opened from the library must never meet that warning: the teacher changed nothing, and
   * was shown a fault in data they have not touched.
   */
  it('names every task field in every opened task, so the panel raises no warning about it', () => {
    for (const task of LIBRARY) {
      expect(
        taskFieldsMissingFromStatement(opened(task)).map((slot) => slot.key),
        task.id,
      ).toEqual([]);
    }
  });

  it('states every vertex of a polyhedron given by coordinates', () => {
    const byCoordinates = LIBRARY.filter((task) => task.vertices);
    expect(byCoordinates.length).toBeGreaterThan(0);
    for (const task of byCoordinates) {
      const text = libraryStatementText(task).replace(/-/g, '−');
      for (const vertex of task.vertices!) {
        expect(text, `${task.id}: ${vertex.name}`).toContain(
          `${vertex.name}(${[vertex.x, vertex.y, vertex.z].map((v) => v.replace('-', '−')).join('; ')})`,
        );
      }
    }
  });

  it.each(['cylinder-volume', 'cone-surface-area', 'cylinder-transverse-section'])(
    'keeps both dimensions linked in preview and lesson: %s',
    (id) => {
      const original = LIBRARY.find((task) => task.id === id)!;
      for (const r of ['1/3', '√2', '7'])
        for (const h of ['1/2', '√3', '11']) {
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
    },
  );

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
