import { describe, expect, it } from 'vitest';
import { dimensionalPlain, PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { statementReferenceNode, statementTextNode } from '../app/document';
import { createInitialState, reducer } from '../app/store';
import { choiceLabel, defaultParams, TEMPLATES } from '../model/templates';
import { LIBRARY, libraryStatementText } from './library';
import {
  resolveStatementReference,
  statementParts,
  statementText,
  statementReferencesFigure,
  statementWithoutFigureReference,
} from './statement';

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

  it('«Объём тела» называет измеряемое тело полем задачи, и слова идут за выбором', () => {
    const state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    const text = statementText(state);
    // Размеры заготовки — отдельным предложением, само тело — полем: имя фигуры не
    // повторяется дважды, и вопрос начинается с прописной буквы.
    expect(text).toBe('Дана фигура с параметрами длина ребра = 4. Найдите объём тела: ABCDA₁B₁C₁D₁.');
    expect(text).not.toContain('круглого тела');
    expect(text).not.toMatch(/\s\./);

    const surface = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-surface-area' });
    expect(statementText(surface))
      .toBe('Дана фигура с параметрами длина ребра = 4. Найдите площадь полной поверхности тела: ABCDA₁B₁C₁D₁.');
  });

  it('на сцене с многогранником и круглым телом условие следует за выбранным телом', () => {
    let state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    state = reducer(state, { type: 'add-body', body: { kind: 'sphere', center: 'A', radius: { kind: 'expr', value: '1' } } });
    expect(statementText(state)).toContain('Найдите объём тела: ABCDA₁B₁C₁D₁');
    const body = state.scene.bodies[0];
    state = reducer(state, { type: 'set-slot-target', key: 'body', value: body.id });
    // Текст не остаётся при многограннике, когда решается шар.
    const switched = statementText(state);
    expect(switched).not.toContain('ABCDA₁B₁C₁D₁.');
    expect(switched).toContain('шар');
  });

  it('на пустой сцене условие не называет несуществующую фигуру', () => {
    const empty = reducer(createInitialState(), { type: 'set-template', id: 'empty' });
    const state = reducer(empty, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(statementText(state)).toBe('Найдите объём тела.');
  });

  it('на сцене из одного круглого тела то же поле называет само тело', () => {
    const empty = reducer(createInitialState(), { type: 'set-template', id: 'cone' });
    const state = reducer(empty, { type: 'set-task-kind', kind: 'solid-volume' });
    const text = statementText(state);
    expect(text.startsWith('Дан конус')).toBe(true);
    expect(text).toContain('найдите его объём');
    expect(text).not.toContain('многогранника');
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
    expect(text).toContain(', найдите его объём');
    // И единственное тело сцены уже подставлено в поле задачи.
    expect(text).not.toContain('тело не выбрано');
  });
});

describe('условие сцены без фигуры', () => {
  it('фигура убрана в сцене без правок — условие начинается с вопроса, а не с «Для фигуры»', () => {
    // Default statement is untouched (edited: false), so removing the figure regenerates
    // it from scratch instead of leaving a hole where «Для фигуры» used to be.
    const emptied = reducer(createInitialState(), { type: 'set-template', id: 'empty' });
    expect(emptied.statement).toMatchObject({ mode: 'scene', edited: false });
    const text = statementText(emptied);
    expect(text).not.toContain('фигура не задана');
    expect(text.startsWith('Найдите')).toBe(true);
  });

  it('фигура убрана из документа, чьё условие правил учитель — ссылка на фигуру уходит вместе с ней', () => {
    const initial = createInitialState();
    const withFigureMention = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [
        statementTextNode('В фигуре '),
        statementReferenceNode({ kind: 'figure' }),
        statementTextNode(' найдите что-нибудь.'),
      ],
    });
    expect(withFigureMention.statement).toMatchObject({ mode: 'scene', edited: true });
    expect(statementReferencesFigure(withFigureMention.statement)).toBe(true);

    const emptied = reducer(withFigureMention, { type: 'set-template', id: 'empty' });
    // The teacher's own wording is kept — only the reference that can now only ever
    // resolve to «фигура не задана» is removed, not the whole hand-written sentence.
    expect(emptied.statement).toMatchObject({ mode: 'scene', edited: true });
    expect(statementReferencesFigure(emptied.statement)).toBe(false);
    expect(statementParts(emptied).some((part) => part.kind === 'reference' && part.broken)).toBe(false);
    expect(statementText(emptied)).toBe('В фигуре  найдите что-нибудь.');
  });

  it('рядом со ссылкой на фигуру уцелевшая ссылка на удалённую точку остаётся сломанной — эта потеря принадлежит точке, а не фигуре', () => {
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

    const emptied = reducer(withBothMentions, { type: 'set-template', id: 'empty' });
    // The figure reference is removed proactively (it can only ever say «фигура не
    // задана» from here on), but the point reference is left exactly as it was — that
    // loss belongs to the point the teacher built and `set-template('empty')` deleted,
    // not to removing the figure, and stays broken for the warning and the statement
    // editor's own repair path to catch.
    expect(statementReferencesFigure(emptied.statement)).toBe(false);
    const references = statementParts(emptied).filter((part) => part.kind === 'reference');
    expect(references).toHaveLength(1);
    expect(references[0]).toMatchObject({ valid: false, text: 'удалённая точка' });
  });

  it('statementWithoutFigureReference не трогает условие, которое не называет фигуру саму по себе', () => {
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
 * scale — «сторона основания равна 6» beside an answer in `см`. Swept over every
 * template and scale kind instead of the one template (the cube) the defect was
 * reported against, so a future template cannot reintroduce it unnoticed.
 */
describe('параметр фигуры несёт подпись величины', () => {
  const scales = [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')];

  it('expr-параметры несут подпись `dimensionalPlain`, choice-параметры показывают подпись варианта', () => {
    for (const template of TEMPLATES) {
      const values = defaultParams(template);
      for (const scale of scales) {
        let state = reducer(createInitialState(), { type: 'set-template', id: template.id });
        state = reducer(state, { type: 'set-scale', scale });
        for (const param of template.params) {
          const where = `${template.id}.${param.key} @ ${scale.kind}`;
          const result = resolveStatementReference(state, { kind: 'parameter', key: param.key });
          const value = values[param.key];
          // The rule is read off the parameter's own `kind`, never a list of keys: an
          // `expr` length matches the answer's own labelling, a `choice` never gains one.
          const expectedText = param.kind === 'expr' ? dimensionalPlain(value, 1, scale) : choiceLabel(param, value);
          expect(result.text, where).toBe(expectedText);
          expect(result.label, where).toBe(`${param.label}: ${result.text}`);
          // Two properties `dimensionalPlain` composition alone would not catch if it
          // were ever miswired: a choice never gains a unit, and `plain` — which has
          // none — must leave every length exactly as typed.
          if (param.kind === 'choice') expect(result.text, `${where} (choice takes no unit)`).toBe(choiceLabel(param, value));
          if (param.kind === 'expr' && scale.kind === 'plain') expect(result.text, `${where} (plain changes nothing)`).toBe(value);
        }
      }
    }
  });
});

describe('заданные переключатели в условии', () => {
  function textFor(id: string, params: Record<string, string>): string {
    let state = reducer(createInitialState(), { type: 'set-template', id });
    for (const [key, value] of Object.entries(params)) state = reducer(state, { type: 'set-template-param', key, value });
    state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    return statementText(state);
  }

  it('lists a given choice by its option label and never by its stored code', () => {
    const text = textFor('parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'mid-AB' });
    expect(text).toContain('AB = 4, AD = 3, ∠BAD = 60°, высота = 4, вершина A₁ проектируется в середину AB');
    expect(text).not.toContain('mid-AB');
  });

  it('states a projection into the base vertex A as the edge perpendicular to the base', () => {
    const wanted: Record<string, string> = {
      parallelepiped: 'высота = 4, боковое ребро AA₁ перпендикулярно плоскости основания',
      'general-prism': 'высота = 4, боковое ребро AA₁ перпендикулярно плоскости основания',
      'parallelogram-pyramid': 'высота = 4, боковое ребро SA перпендикулярно плоскости основания',
      'general-triangular-pyramid': 'высота = 4, боковое ребро SA перпендикулярно плоскости основания',
      'general-tetrahedron': 'высота = 4, ребро DA перпендикулярно плоскости ABC',
    };
    for (const [id, phrase] of Object.entries(wanted)) {
      const text = textFor(id, { h: '4', foot: 'A' });
      expect(text, id).toContain(phrase);
      expect(text, id).not.toContain('проектируется');
    }
    // Another option keeps the projection wording, and the tetrahedron's own vertex D is named.
    expect(textFor('general-tetrahedron', { h: '4', foot: 'centroid' })).toContain('вершина D проектируется в точку пересечения медиан треугольника ABC');
  });

  it('follows the foot when it changes under a generated statement', () => {
    let state = reducer(reducer(createInitialState(), { type: 'set-template', id: 'general-prism' }), { type: 'set-task-kind', kind: 'solid-volume' });
    state = reducer(state, { type: 'set-template-param', key: 'foot', value: 'A' });
    expect(statementText(state)).toContain('боковое ребро AA₁ перпендикулярно плоскости основания');
    state = reducer(state, { type: 'set-template-param', key: 'foot', value: 'mid-AC' });
    expect(statementText(state)).toContain('вершина A₁ проектируется в середину AC');
  });

  it('keeps a common-noun label lower-case inside the sentence and puts the comma before the clause', () => {
    const state = reducer(reducer(createInitialState(), { type: 'set-template', id: 'parallelepiped' }), { type: 'set-task-kind', kind: 'angle-lines' });
    const text = statementText(state);
    expect(text).toMatch(/с параметрами AB = 4, AD = 3, ∠BAD = \d+°, высота = 4, вершина A₁ проектируется в [^,]+, найдите угол/);
    expect(text).not.toContain('Высота');
    // A point-name label keeps its letters, and the same comma stands after a core template's sizes.
    expect(textFor('cube', { a: '4' })).toContain('параметрами длина ребра = 4.');
    const cube = reducer(reducer(createInitialState(), { type: 'set-template', id: 'cube' }), { type: 'set-task-kind', kind: 'angle-lines' });
    expect(statementText(cube)).toContain('с параметрами длина ребра = ');
    expect(statementText(cube)).toMatch(/длина ребра = [^,]+, найдите угол/);
  });

  it('does not state a choice that only shapes the drawing', () => {
    const text = textFor('prism', { n: '6', origin: 'center' });
    expect(text).toContain('сторона основания = ');
    expect(text).not.toContain('Начало координат');
    expect(text).not.toContain('Сторон в основании');
  });
});
