import { afterEach, describe, expect, it } from 'vitest';
import { statementTextNode } from '../app/document';
import { encodeDocumentPayload } from '../app/documentPayload';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from '../app/store';
import type { StatementQuestionParts } from '../app/statementQuestionParts';
import { taskFieldsMissingFromStatement } from '../app/statementTokens';
import { setAppLocale } from '../i18n/locale';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { documentStatement } from '../ui/taskCollection';
import { createSceneStatement, statementParts, statementText } from './statement';
import { statementSolvedPart } from './statementQuestions';
import { solveTaskWith, taskSolveInput } from './taskSolveInput';

function sceneTask(partial: Partial<AppState>): AppState {
  const base = { ...createInitialState(), ...partial };
  return { ...base, statement: createSceneStatement(base) };
}

function withParts(state: AppState, parts: StatementQuestionParts): AppState {
  return reducer(state, { type: 'set-statement-parts', parts });
}

function reopen(state: AppState): AppState {
  const document = parseDocument(JSON.parse(JSON.stringify(encodeDocumentPayload(toDocumentState(state)))));
  if (!document.ok) throw new Error(JSON.stringify(document.errors));
  return applyDocumentState(createInitialState(), document.document);
}

describe('ordered problem parts', () => {
  afterEach(() => setAppLocale('ru'));

  it('stores authored prompts verbatim while numbering and generating the solved question in the interface language', () => {
    const base = sceneTask({ taskKind: 'segment-length', slots: { segment: ['A', 'B'] } });
    const prompt = 'Докажите, что грань ABCD — квадрат.\n  Запишите основание.';
    const given = 'Для вычисления используйте AB.';
    const state = withParts(base, [
      { kind: 'prompt', text: prompt },
      { kind: 'solve', given },
    ]);
    expect(statementText(state)).toContain(`а) ${prompt}\nб) ${given} Найдите длину отрезка AB.`);
    expect(statementSolvedPart(state.statement.parts)).toBe('б)');
    expect(toDocumentState(state).statement).toEqual({
      mode: 'generated',
      generator: { kind: 'scene' },
      parts: state.statement.parts,
    });
    setAppLocale('en');
    const reopened = reopen(state);
    expect(statementText(reopened)).toContain(`a) ${prompt}\nb) ${given} Find the length of segment AB.`);
    expect(statementSolvedPart(reopened.statement.parts)).toBe('b)');
    expect(documentStatement(toDocumentState(reopened))).toBe(statementText(reopened));
  });

  it('retains the calculated answer and labels it by the position of the live question', () => {
    const base = sceneTask({ taskKind: 'segment-length', slots: { segment: ['A', 'B'] } });
    const answerOf = (state: AppState) => {
      const input = taskSolveInput(state);
      if (!input) throw new Error('Expected a valid task scene');
      const result = solveTaskWith(state, input, state.solutionMethod, { scale: state.scale });
      if (!result.ok) throw new Error(result.error);
      return result.solution.answerTex;
    };
    const solved = reducer(reducer(base, { type: 'solve' }), { type: 'toggle-hide-answer' });
    const part = { kind: 'prompt', text: 'Докажите, что ABCD — квадрат.' } as const;
    const state = withParts(solved, [{ kind: 'solve' }, part]);
    expect(state.solved).toBe(true);
    expect(statementSolvedPart(state.statement.parts)).toBe('а)');
    expect(answerOf(state)).toBe(answerOf(base));
    const moved = withParts(state, [part, { kind: 'solve' }]);
    expect(moved.solved).toBe(true);
    expect(moved.hideAnswer).toBe(false);
    expect(statementSolvedPart(moved.statement.parts)).toBe('б)');
    expect(answerOf(moved)).toBe(answerOf(base));
    const undone = reducer(moved, { type: 'undo' });
    expect(undone.statement.parts).toEqual(state.statement.parts);
    expect(reducer(undone, { type: 'redo' }).statement.parts).toEqual(moved.statement.parts);
  });

  it('separates an explicit construction from a section area and adds only the area action after a proof', () => {
    const base = sceneTask({ taskKind: 'section', slots: { target: [], plane: ['A', 'B', 'C'] } });
    expect(statementText(base)).toContain('Постройте сечение');
    const construction = { kind: 'section-construction' } as const;
    const solve = { kind: 'solve' } as const;
    const ordered = withParts(base, [construction, solve]);
    expect(statementText(ordered)).toMatch(/а\) Постройте сечение .+ABC\.\s+б\) Найдите площадь этого сечения\./u);
    const proof = withParts(base, [{ kind: 'prompt', text: 'Докажите, что сечение — квадрат.' }, solve]);
    expect(statementText(proof)).toMatch(/а\) Докажите, что сечение — квадрат\.\s+б\) Найдите площадь сечения .+ABC\./u);
    expect(statementText(proof)).not.toContain('Постройте');
    const reversed = withParts(ordered, [solve, construction]);
    expect(statementText(reversed)).toMatch(/а\) Найдите площадь сечения .+ABC\.\s+б\) Постройте/u);
  });

  it('keeps the target, scope and ordered prompts when the shared round-body givens are authored', () => {
    const scene = templateScene('cylinder', { r: '2', h: '3' });
    const base = sceneTask({ scene, taskKind: 'solid-surface-area', slots: { body: [scene.bodies[0].id] } });
    const parts = [{ kind: 'prompt', text: 'Докажите, что осевое сечение — прямоугольник.' }, { kind: 'solve' }] as const;
    const options = { surface: 'lateral', divideByPi: true } as const;
    const givens = 'Высота цилиндра равна 3, а радиус основания равен 2.';
    const scoped = reducer(withParts(base, parts), { type: 'set-solid-measure', options });
    const authored = reducer(scoped, { type: 'set-statement-givens', text: givens });
    const restored = reopen(authored);

    expect(restored.solidMeasure).toEqual(options);
    expect(restored.statement.parts).toEqual(parts);
    expect(statementText(restored)).toBe(statementText(authored));
    expect(statementText(restored)).toContain(
      `а) ${parts[0].text}\nб) Найдите площадь боковой поверхности цилиндра OO₁ и разделите её на π.`,
    );
    expect(taskFieldsMissingFromStatement(restored)).toEqual([]);
    expect(statementText(reducer(authored, { type: 'undo' }))).toBe(statementText(scoped));
    expect(statementText(reducer(authored, { type: 'set-statement-givens', text: null }))).toBe(statementText(scoped));
  });

  it('retains the section and plane references when the common condition is authored', () => {
    const base = sceneTask({ taskKind: 'section', slots: { target: [], plane: ['A', 'B', 'C'] } });
    const authored = reducer(base, { type: 'set-statement-givens', text: 'Дан куб.' });
    const parts = [{ kind: 'section-construction' }, { kind: 'solve' }] as const;
    const restored = reopen(withParts(authored, parts));

    expect(statementText(restored)).toMatch(/а\) Постройте сечение куба .+ плоскостью ABC\.\s+б\) Найдите площадь этого сечения\./u);
    expect(taskFieldsMissingFromStatement(restored)).toEqual([]);
  });

  it('names a proof-only midpoint before the questions and follows reference edits and deletions', () => {
    const initial = createInitialState();
    const { scene, id } = addPoint(initial.scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const base = sceneTask({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'B'] } });
    const state = withParts(base, [
      {
        kind: 'proof',
        claim: 'perpendicular-lines',
        operands: [
          [id, 'C'],
          ['A', 'B'],
        ],
      },
      { kind: 'solve' },
    ]);
    expect(statementText(state)).toMatch(/M — середина AB\.\s+а\) Докажите, что прямые (?:MC|CM) и AB перпендикулярны/u);
    const renamed = reducer(state, { type: 'rename-point', id, name: 'T' });
    expect(statementText(renamed)).toMatch(/прямые (?:TC|CT) и AB/u);
    const removed = reducer(renamed, { type: 'remove-point', id });
    expect(statementParts(reopen(removed)).some((part) => part.kind === 'reference' && part.broken)).toBe(true);
  });

  it('retains question order and the computed wording on authored stem edits and plain conversion', () => {
    const base = sceneTask({ taskKind: 'segment-length', slots: { segment: ['A', 'B'] } });
    const parts = [{ kind: 'prompt', text: 'Обоснуйте результат.' }, { kind: 'solve' }] as const;
    const state = withParts(base, parts);
    if (state.statement.mode !== 'scene') throw new Error('Expected a linked statement');
    const edited = reducer(state, { type: 'set-scene-statement', nodes: [...state.statement.nodes, statementTextNode('Заданы вершины.')] });
    expect(statementText(reopen(edited))).toBe(statementText(edited));
    const plain = reducer(edited, { type: 'set-statement-mode', mode: 'plain' });
    expect(reopen(plain).statement.parts).toEqual(parts);
    expect(statementText(reopen(plain))).toBe(statementText(edited));
    expect(documentStatement(toDocumentState(plain))).toBe(statementText(edited));
  });

  it('validates the calculation marker and operand shape and opens v44 single questions intact', () => {
    const state = sceneTask({ taskKind: 'segment-length', slots: { segment: ['A', 'B'] } });
    const document = toDocumentState(state);
    const read = parseDocument({ ...document, version: 44 });
    if (!read.ok) throw new Error(JSON.stringify(read.errors));
    expect(read.document.statement).toEqual(document.statement);
    for (const parts of [
      [{ kind: 'solve' }, { kind: 'solve' }],
      [{ kind: 'section-construction' }, { kind: 'solve' }],
      [
        {
          kind: 'proof',
          claim: 'perpendicular-planes',
          operands: [
            ['A', 'B'],
            ['A', 'C', 'D'],
          ],
        },
        { kind: 'solve' },
      ],
    ]) {
      const invalid = parseDocument({ ...document, statement: { ...document.statement, parts } });
      if (invalid.ok) throw new Error('Expected an invalid statement');
      expect(invalid.errors[0].path).toMatch(/^statement\.parts/u);
    }
  });
});
