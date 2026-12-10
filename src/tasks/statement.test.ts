import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { statementReferenceNode, statementTextNode } from '../app/document';
import { createInitialState, rebuildLoss, reducer } from '../app/store';
import { activeParams, choiceLabel, defaultParams, TEMPLATES } from '../model/templates';
import { statedQuantity } from './statementProse';
import { presentTemplate } from '../model/templatePresentation';
import { addPoint } from '../model/sceneObjects';
import { facesOf } from '../test/scenes';
import { LIBRARY, libraryStatementText } from './library';
import {
  createSceneStatement,
  resolveStatementReference,
  statementParts,
  statementText,
  statementReferencesFigure,
  statementWithoutFigureReference,
} from './statement';

describe('document statement', () => {
  it('a new task gets an editable template with the solver fields', () => {
    const state = createInitialState();
    expect(state.statement.mode).toBe('scene');
    if (state.statement.mode !== 'scene') return;
    expect(state.statement.edited).toBe(false);
    expect(state.statement.nodes.some((node) => node.kind === 'reference' && node.reference.kind === 'taskField')).toBe(true);
    expect(statementText(state)).toContain('первая прямая');
    expect(statementText(state)).toContain('вторая прямая');
  });

  it('keeps an incomplete line as a named placeholder rather than presenting one point as a line', () => {
    const state = { ...createInitialState(), slots: { l1: ['A'], l2: ['A', 'B'] } };
    const field = resolveStatementReference(state, { kind: 'taskField', key: 'l1' });
    expect(field.text).toBe('первая прямая');
    expect(field.valid).toBe(false);
    expect(field.pointIds).toEqual(['A']);
  });

  it('the taskbook loads the exact authored wording as explicit nodes', () => {
    const task = LIBRARY[0];
    const state = reducer(createInitialState(), { type: 'load-library-task', task });
    expect(statementText(state)).toBe(libraryStatementText(task));
    expect(state.statement.mode).toBe('scene');
    expect(statementParts(state).some((part) => part.kind === 'reference')).toBe(true);
  });

  it('“Volume of a solid” names the measured body as a task field, and the words follow the choice', () => {
    const state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    const text = statementText(state);
    // The givens state the figure's mathematical kind; the measured object stays a live field.
    expect(text).toBe('Дан куб ABCDA₁B₁C₁D₁. Длина ребра равна 4. Найдите объём куба.');
    expect(text).not.toContain('круглого тела');
    expect(text).not.toMatch(/\s\./);

    const surface = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-surface-area' });
    expect(statementText(surface)).toBe('Дан куб ABCDA₁B₁C₁D₁. Длина ребра равна 4. Найдите площадь полной поверхности куба.');
  });

  it('on a scene with a polyhedron and a round body the statement follows the chosen body', () => {
    let state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    state = reducer(state, { type: 'add-body', body: { kind: 'sphere', center: 'A', radius: { kind: 'expr', value: '1' } } });
    expect(statementText(state)).toContain('Найдите объём куба.');
    const body = state.scene.bodies[0];
    state = reducer(state, { type: 'set-slot-target', key: 'body', value: body.id });
    // The text does not stay with the polyhedron when a sphere is being solved.
    const switched = statementText(state);
    expect(switched).not.toContain('Найдите объём куба');
    expect(switched).toContain('шар');
  });

  it('on an empty scene the statement does not name a nonexistent figure', () => {
    const empty = reducer(createInitialState(), { type: 'set-template', id: 'empty' });
    const state = reducer(empty, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(statementText(state)).toBe('Найдите объём тела.');
  });

  it('on a scene with a single round body the same field names the body itself', () => {
    const empty = reducer(createInitialState(), { type: 'set-template', id: 'cone' });
    const state = reducer(empty, { type: 'set-task-kind', kind: 'solid-volume' });
    const text = statementText(state);
    expect(text.startsWith('Дан конус')).toBe(true);
    expect(text).toContain('Найдите его объём');
    expect(text).not.toContain('многогранника');
  });

  it('plain text belongs to the teacher and does not change with the figure', () => {
    const initial = reducer(createInitialState(), { type: 'set-statement-mode', mode: 'plain' });
    const written = reducer(initial, { type: 'set-plain-statement', text: 'Моё условие' });
    const changed = reducer(written, { type: 'set-scale', scale: SYMBOL_SCALE });
    expect(statementText(changed)).toBe('Моё условие');
    expect(changed.statement).toMatchObject({ mode: 'plain', edited: true });
  });

  it('a reference updates the name and shows a deleted point as an error', () => {
    const initial = createInitialState();
    const point = initial.scene.points[0];
    const linked = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('Дана точка '), statementReferenceNode({ kind: 'point', pointId: point.id }), statementTextNode('.')],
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

  it('uses the same face names for grouped premises in previews and on the board', () => {
    const initial = createInitialState();
    const lower = addPoint(initial.scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'face-center', definition: 'parallelogram-diagonals', refs: ['B', 'C', 'D', 'A'] },
    });
    const upper = addPoint(lower.scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'face-center', definition: 'parallelogram-diagonals', refs: ['B1', 'C1', 'D1', 'A1'] },
    });
    const task = { ...initial, scene: upper.scene, taskKind: 'segment-length' as const, slots: { segment: [lower.id, upper.id] } };
    const state = { ...task, statement: createSceneStatement(task) };
    const faces = facesOf(state).map(({ ids }) => ids);
    const text = statementText(state);
    expect(text).toContain('Точки M и N — центры граней ABCD и A₁B₁C₁D₁ соответственно.');
    expect(
      statementParts(state, faces)
        .map(({ text }) => text)
        .join(''),
    ).toBe(text);
  });

  it('the statement field reads the solver data, and changing the type creates a new template', () => {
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

  it('converts references to plain text in one undoable action', () => {
    const initial = createInitialState();
    const flattened = reducer(initial, { type: 'set-statement-mode', mode: 'plain' });
    expect(flattened.statement).toMatchObject({ mode: 'plain', edited: true });
    expect(statementText(flattened)).toBe(statementText(initial));

    const restored = reducer(flattened, { type: 'undo' });
    expect(restored.statement.mode).toBe('scene');
    expect(statementParts(restored).some((part) => part.kind === 'reference')).toBe(true);
  });

  it('editing the wording does not invalidate the solution, while editing the data does', () => {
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

describe('statement of a scene with a round body', () => {
  it('names the body once and is not broken up by a parameter list', () => {
    const start = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const state = reducer(start, { type: 'set-task-kind', kind: 'solid-volume' });
    const text = statementText(state);

    // The dimensions are already named in the body itself: “Given a sphere with centre O and radius 3, find…”.
    expect(text).toMatch(/^Дан шар/);
    expect(text).not.toContain('Радиус = ');
    expect(text).not.toMatch(/,\s*[А-ЯA-Z][а-яa-z]+ = /);
    expect(text).toContain('. Найдите его объём');
    // And the scene's only body is already substituted into the task field.
    expect(text).not.toContain('тело не выбрано');
  });
});

describe('statement of a scene without a figure', () => {
  it('the figure is removed in an unedited scene — the statement starts with the question, not with “For the figure”', () => {
    // Default statement is untouched (edited: false), so removing the figure regenerates
    // it from scratch instead of leaving a hole where “For the figure” used to be.
    const emptied = reducer(createInitialState(), { type: 'set-template', id: 'empty' });
    expect(emptied.statement).toMatchObject({ mode: 'scene', edited: false });
    const text = statementText(emptied);
    expect(text).not.toContain('фигура не задана');
    expect(text.startsWith('Найдите')).toBe(true);
  });

  it('the figure is removed from a document whose statement the teacher edited — the figure reference goes away with it', () => {
    const initial = createInitialState();
    const withFigureMention = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('В фигуре '), statementReferenceNode({ kind: 'figure' }), statementTextNode(' найдите что-нибудь.')],
    });
    expect(withFigureMention.statement).toMatchObject({ mode: 'scene', edited: true });
    expect(statementReferencesFigure(withFigureMention.statement)).toBe(true);

    const emptied = reducer(withFigureMention, { type: 'set-template', id: 'empty' });
    // The teacher's own wording is kept — only the reference that can now only ever
    // resolve to “figure is undefined” is removed, not the whole hand-written sentence.
    expect(emptied.statement).toMatchObject({ mode: 'scene', edited: true });
    expect(statementReferencesFigure(emptied.statement)).toBe(false);
    expect(statementParts(emptied).some((part) => part.kind === 'reference' && part.broken)).toBe(false);
    expect(statementText(emptied)).toBe('В фигуре  найдите что-нибудь.');
  });

  it('removes old figure and point references on source replacement while preserving authored text and Undo', () => {
    const initial = createInitialState();
    const point = initial.scene.points[0];
    const withBothMentions = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [
        statementTextNode('В фигуре '),
        statementReferenceNode({ kind: 'figure' }),
        statementTextNode(' дана точка '),
        statementReferenceNode({ kind: 'point', pointId: point.id }),
        statementTextNode('.'),
      ],
    });

    if (withBothMentions.statement.mode !== 'scene') throw Error('Expected an authored scene statement');
    const loss = rebuildLoss(withBothMentions, 'empty', {})!;
    expect(loss.figureReference).toBe(true);
    expect(loss.statementReferences).toBe(1);
    const emptied = reducer(withBothMentions, { type: 'set-template', id: 'empty' });
    expect(statementReferencesFigure(emptied.statement)).toBe(false);
    expect(statementParts(emptied).filter((part) => part.kind === 'reference')).toEqual([]);
    expect(emptied.statement).toEqual({
      ...withBothMentions.statement,
      nodes: withBothMentions.statement.nodes.filter((node) => node.kind === 'text'),
    });
    expect(statementText(emptied)).toBe('В фигуре  дана точка .');
    expect(emptied.message?.text).toContain('упоминание фигуры в условии');
    expect(emptied.message?.text).toContain('ссылки в условии: 1');
    expect(emptied.message?.undo).toBe(true);
    expect(reducer(emptied, { type: 'undo' }).statement).toEqual(withBothMentions.statement);
  });

  it('statementWithoutFigureReference leaves alone a statement that does not name the figure by itself', () => {
    const initial = createInitialState();
    const point = initial.scene.points[0];
    const withPointMention = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('Дана точка '), statementReferenceNode({ kind: 'point', pointId: point.id }), statementTextNode('.')],
    });
    if (withPointMention.statement.mode !== 'scene') throw new Error('expected scene statement');
    expect(statementWithoutFigureReference(withPointMention.statement)).toBe(withPointMention.statement);
  });
});

/**
 * A given used to reach the statement as a bare number even under a labelled
 * scale — “the base side is 6” beside an answer in `cm`. Swept over every
 * template and scale kind instead of the one template (the cube) the defect was
 * reported against, so a future template cannot reintroduce it unnoticed.
 */
describe('a figure parameter carries the quantity label', () => {
  const scales = [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')];

  it('expr parameters carry the `dimensionalPlain` label, choice parameters show the label of the option', () => {
    for (const template of TEMPLATES) {
      const values = defaultParams(template);
      for (const scale of scales) {
        let state = reducer(createInitialState(), { type: 'set-template', id: template.id });
        state = reducer(state, { type: 'set-scale', scale });
        for (const param of activeParams(presentTemplate(template, state.scene), values)) {
          const where = `${template.id}.${param.key} @ ${scale.kind}`;
          const result = resolveStatementReference(state, { kind: 'parameter', key: param.key });
          const value = values[param.key];
          // The rule is read off the parameter's own `kind`, never a list of keys: an
          // `expr` length matches the answer's own labelling, a `choice` never gains one.
          const expectedText = param.kind === 'expr' ? statedQuantity(value, param.dimensionPower ?? 1, scale) : choiceLabel(param, value);
          expect(result.text, where).toBe(expectedText);
          expect(result.label, where).toBe(`${param.label}: ${result.text}`);
          if (param.kind === 'choice') expect(result.text, `${where} (choice takes no unit)`).toBe(choiceLabel(param, value));
        }
      }
    }
  });

  it('keeps an ordinary choice reference short while the generated given states the full mathematical premise', () => {
    const state = reducer(createInitialState(), { type: 'set-template', id: 'general-triangular-pyramid' });
    expect(resolveStatementReference(state, { kind: 'parameter', key: 'foot' }).text).toBe('пересечение медиан');
    expect(resolveStatementReference(state, { kind: 'parameter', key: 'foot', clause: true }).text).toBe(
      'вершина S проектируется в точку пересечения медиан треугольника ABC',
    );
    expect(statementText(state)).toContain('вершина S проектируется в точку пересечения медиан треугольника ABC');
  });
});

describe('toggles set in the statement', () => {
  function textFor(id: string, params: Record<string, string>): string {
    let state = reducer(createInitialState(), { type: 'set-template', id });
    for (const [key, value] of Object.entries(params)) state = reducer(state, { type: 'set-template-param', key, value });
    state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    return statementText(state);
  }

  it('lists a given choice by its option label and never by its stored code', () => {
    const text = textFor('parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'mid-AB' });
    expect(text).toContain('AB = 4, AD = 3 и ∠BAD = 60°. Высота равна 4. При этом вершина A₁ проектируется в середину AB');
    expect(text).not.toContain('mid-AB');
  });

  it('states a projection into the base vertex A as the edge perpendicular to the base', () => {
    const wanted: Record<string, string> = {
      parallelepiped: 'Высота равна 4. При этом боковое ребро AA₁ перпендикулярно плоскости основания',
      'general-prism': 'Высота равна 4. При этом боковое ребро AA₁ перпендикулярно плоскости основания',
      'parallelogram-pyramid': 'Высота равна 4. При этом боковое ребро SA перпендикулярно плоскости основания',
      'general-triangular-pyramid': 'Высота равна 4. При этом боковое ребро SA перпендикулярно плоскости основания',
      'general-tetrahedron': 'ребро DA перпендикулярно плоскости ABC, а высота из вершины D равна 4.',
    };
    for (const [id, phrase] of Object.entries(wanted)) {
      const text = textFor(id, { h: '4', foot: 'A' });
      expect(text, id).toContain(phrase);
      expect(text, id).not.toContain('проектируется');
    }
    // Another option keeps the projection wording, and the tetrahedron's own vertex D is named.
    expect(textFor('general-tetrahedron', { h: '4', foot: 'centroid' })).toContain(
      'вершина D проектируется в точку пересечения медиан треугольника ABC, а высота из вершины D равна 4.',
    );
  });

  it('follows the foot when it changes under a generated statement', () => {
    let state = reducer(reducer(createInitialState(), { type: 'set-template', id: 'general-prism' }), {
      type: 'set-task-kind',
      kind: 'solid-volume',
    });
    state = reducer(state, { type: 'set-template-param', key: 'foot', value: 'A' });
    expect(statementText(state)).toContain('боковое ребро AA₁ перпендикулярно плоскости основания');
    state = reducer(state, { type: 'set-template-param', key: 'foot', value: 'mid-AC' });
    expect(statementText(state)).toContain('вершина A₁ проектируется в середину AC');
  });

  it('states dimensions as sentences and follows the givens with the question', () => {
    const state = reducer(reducer(createInitialState(), { type: 'set-template', id: 'parallelepiped' }), {
      type: 'set-task-kind',
      kind: 'angle-lines',
    });
    const text = statementText(state);
    expect(text).toMatch(/AB = 4, AD = 3 и ∠BAD = \d+°\. Высота равна 4\. При этом вершина A₁ проектируется в [^,]+\. Найдите угол/);
    // A point-name label keeps its letters, and the question follows the core template's sizes.
    expect(textFor('cube', { a: '4' })).toContain('Длина ребра равна 4.');
    const cube = reducer(reducer(createInitialState(), { type: 'set-template', id: 'cube' }), {
      type: 'set-task-kind',
      kind: 'angle-lines',
    });
    expect(statementText(cube)).toContain('Длина ребра равна ');
    expect(statementText(cube)).toMatch(/Длина ребра равна [^,]+\. Найдите угол/);
  });

  it('does not state a choice that only shapes the drawing', () => {
    const text = textFor('prism', { n: '6', origin: 'center' });
    expect(text).toContain('Сторона основания равна ');
    expect(text).not.toContain('Начало координат');
    expect(text).not.toContain('Сторон в основании');
  });
});
