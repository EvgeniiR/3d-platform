import { describe, expect, it } from 'vitest';
import { solve } from '../solve/solvers';
import { LIBRARY } from '../tasks/library';
import { buildSolveInput } from './solveInput';
import { questionScene } from './questionScene';
import { TEACHER_SOLUTION_LIMITS as LIMITS, type TeacherStepObject } from '../model/teacherSolution';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { createInitialState, reducer, toDocumentState } from './store';
import type { Action, AppState } from './store';

const run = (state: AppState, ...actions: Action[]): AppState => actions.reduce(reducer, state);
const solutionOf = (state: AppState) => state.scene.teacherSolution;

/** A cube with two steps, objects in both lists and an answer. */
function written(): AppState {
  return run(
    createInitialState(),
    { type: 'teacher-step-add' },
    { type: 'teacher-step-add' },
    { type: 'teacher-step-text', id: 's1', field: 'title', value: 'Проведём диагональ' },
    { type: 'teacher-step-text', id: 's1', field: 'text', value: 'Диагональ грани' },
    { type: 'teacher-step-line-add', id: 's1', value: 'AC=a\\sqrt{2}' },
    { type: 'teacher-step-object-add', id: 's1', list: 'show', object: { kind: 'edge', a: 'A', b: 'B' } },
    { type: 'teacher-step-object-add', id: 's1', list: 'show', object: { kind: 'face', refs: ['A', 'B', 'C', 'D'] } },
    { type: 'teacher-step-text', id: 's2', field: 'title', value: 'Ответ' },
    { type: 'teacher-answer', field: 'answer', value: '60^\\circ' },
    { type: 'teacher-answer', field: 'answerText', value: 'шестьдесят градусов' },
  );
}

describe('the teacher solution in the store', () => {
  it('adds, edits, moves and removes steps, each as one ordinary edit', () => {
    let state = written();
    expect(solutionOf(state)?.steps.map((step) => step.id)).toEqual(['s1', 's2']);
    expect(solutionOf(state)?.steps[0]).toMatchObject({ title: 'Проведём диагональ', lines: ['AC=a\\sqrt{2}'] });
    state = run(state, { type: 'teacher-step-move', id: 's2', by: -1 });
    expect(solutionOf(state)?.steps.map((step) => step.id)).toEqual(['s2', 's1']);
    expect(run(state, { type: 'teacher-step-move', id: 's2', by: -1 }).scene).toBe(state.scene);
    state = run(state, { type: 'teacher-step-remove', id: 's2' });
    expect(solutionOf(state)?.steps.map((step) => step.id)).toEqual(['s1']);
    expect(state.message?.undo).toBe(true);
    state = run(state, { type: 'undo' });
    expect(solutionOf(state)?.steps).toHaveLength(2);
  });

  it('gives a new step an id no earlier step has had at hand', () => {
    const state = run(written(), { type: 'teacher-step-remove', id: 's1' }, { type: 'teacher-step-add' });
    const ids = solutionOf(state)!.steps.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('folds one run of typing into one undo step and a new run into another', () => {
    let state = run(createInitialState(), { type: 'teacher-step-add' });
    const before = state.history.past.length;
    for (const value of ['Д', 'До', 'Док']) {
      state = run(state, { type: 'teacher-step-text', id: 's1', field: 'title', value, gesture: 'g1' });
    }
    expect(state.history.past.length).toBe(before + 1);
    state = run(state, { type: 'teacher-step-text', id: 's1', field: 'title', value: 'Доказ', gesture: 'g2' });
    expect(state.history.past.length).toBe(before + 2);
    state = run(state, { type: 'undo' });
    expect(solutionOf(state)!.steps[0].title).toBe('Док');
    state = run(state, { type: 'undo' });
    expect(solutionOf(state)!.steps[0].title).toBe('');
  });

  it('keeps the bounds', () => {
    let state = createInitialState();
    for (let index = 0; index < LIMITS.steps + 3; index += 1) state = run(state, { type: 'teacher-step-add' });
    expect(solutionOf(state)!.steps).toHaveLength(LIMITS.steps);
    expect(state.message?.text).toMatch(/не больше 40 шагов/);
    state = run(state, { type: 'teacher-step-text', id: 's1', field: 'title', value: 'x'.repeat(LIMITS.title + 50) });
    expect(solutionOf(state)!.steps[0].title).toHaveLength(LIMITS.title);
    for (let index = 0; index < LIMITS.lines + 2; index += 1) state = run(state, { type: 'teacher-step-line-add', id: 's1' });
    expect(solutionOf(state)!.steps[0].lines).toHaveLength(LIMITS.lines);
  });

  it('lets only constructions and marks appear, never a vertex, an edge or a face of the figure', () => {
    const state = run(createInitialState(), { type: 'teacher-step-add' });
    const vertexOfTheFigure: TeacherStepObject[] = [
      { kind: 'point', id: 'A' },
      { kind: 'edge', a: 'A', b: 'B' },
      { kind: 'face', refs: ['A', 'B', 'C', 'D'] },
    ];
    for (const object of vertexOfTheFigure) {
      const refused = run(state, { type: 'teacher-step-object-add', id: 's1', list: 'appears', object });
      expect(solutionOf(refused)!.steps[0].appears).toEqual([]);
      expect(refused.message?.text).toBeTruthy();
    }
    const built = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const aux = built.scene.points.find((point) => point.role === 'aux');
    if (!aux) throw new Error('no construction was made');
    const ok = run(built, { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: { kind: 'point', id: aux.id } });
    expect(solutionOf(ok)!.steps[0].appears).toEqual([{ kind: 'point', id: aux.id }]);
    const twice = run(ok, { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: { kind: 'point', id: aux.id } });
    expect(twice.scene).toBe(ok.scene);
  });

  it('never blocks the deletion of an object it names, and leaves the reference alone', () => {
    const state = run(
      written(),
      { type: 'teacher-step-object-add', id: 's2', list: 'show', object: { kind: 'point', id: 'C1' } },
      { type: 'remove-point', id: 'C1' },
    );
    expect(state.scene.points.some((point) => point.id === 'C1')).toBe(false);
    expect(solutionOf(state)!.steps[1].show).toEqual([{ kind: 'point', id: 'C1' }]);
  });

  it('does not touch the question of the task', () => {
    const base = createInitialState();
    expect(questionScene(written().scene)).toBe(questionScene(base.scene));
  });

  it('is dropped when it is empty again', () => {
    const state = run(createInitialState(), { type: 'teacher-step-add' }, { type: 'teacher-step-remove', id: 's1' });
    expect(state.scene.teacherSolution).toBeUndefined();
  });

  it('removes the whole solution, the answer with its steps, and undoes it', () => {
    let state = run(written(), { type: 'teacher-answer', field: 'answer', value: '60^\\circ' });
    state = run(state, { type: 'teacher-solution-remove' });
    expect(state.scene.teacherSolution).toBeUndefined();
    expect(state.message?.undo).toBe(true);
    expect(run(state, { type: 'teacher-solution-remove' }).scene).toBe(state.scene);
    state = run(state, { type: 'undo' });
    expect(solutionOf(state)?.answer).toBe('60^\\circ');
    expect(solutionOf(state)?.steps).toHaveLength(2);
  });

  it('survives a resize of the figure and goes with a new problem', () => {
    const resized = run(written(), { type: 'set-template-param', key: 'a', value: '7' });
    expect(solutionOf(resized)).toEqual(solutionOf(written()));
    const fresh = run(written(), { type: 'reset-figure' });
    expect(fresh.scene.teacherSolution).toBeUndefined();
    const other = run(written(), { type: 'set-template', id: 'tetrahedron' });
    expect(solutionOf(other)).toEqual(solutionOf(written()));
  });
});

describe('the teacher solution in the document', () => {
  it('round-trips through the file with its version', () => {
    const state = written();
    const file = JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(state))));
    expect(file.version).toBe(DOCUMENT_VERSION);
    const parsed = parseDocument(file);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.teacherSolution).toEqual(solutionOf(state));
  });

  const authored = (version: number, teacherSolution?: unknown) => ({
    format: DOCUMENT_FORMAT,
    version,
    scene: { template: { id: 'cube', params: { a: '4' } }, ...(teacherSolution === undefined ? {} : { teacherSolution }) },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: '',
  });
  const errorsOf = (teacherSolution: unknown): string[] => {
    const parsed = parseDocument(authored(DOCUMENT_VERSION, teacherSolution));
    return parsed.ok ? [] : parsed.errors.map((issue) => issue.path);
  };

  it('opens a version 40 document with none', () => {
    const parsed = parseDocument(authored(40));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.teacherSolution).toBeUndefined();
  });

  it('keeps a reference to an object that is not in the scene', () => {
    const parsed = parseDocument(
      authored(DOCUMENT_VERSION, {
        steps: [{ id: 'a', title: 't', show: [{ kind: 'point', id: 'gone' }], appears: [{ kind: 'mark', id: 'm:x' }] }],
      }),
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.teacherSolution?.steps[0]).toMatchObject({
      id: 'a',
      text: '',
      lines: [],
      show: [{ kind: 'point', id: 'gone' }],
    });
  });

  it('gives a step written without an id one that no step states', () => {
    const parsed = parseDocument(authored(DOCUMENT_VERSION, { steps: [{ title: 'x' }, { id: 's1', title: 'y' }] }));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.teacherSolution?.steps.map((step) => step.id)).toEqual(['s2', 's1']);
  });

  it('reports every bound and every malformed part by its path', () => {
    const step = (patch: Record<string, unknown>) => ({ steps: [{ id: 'a', ...patch }] });
    expect(errorsOf({ steps: Array.from({ length: LIMITS.steps + 1 }, (_, index) => ({ id: `s${index}` })) })).toEqual([
      'scene.teacherSolution.steps',
    ]);
    expect(errorsOf(step({ title: 'x'.repeat(LIMITS.title + 1) }))).toEqual(['scene.teacherSolution.steps[0].title']);
    expect(errorsOf(step({ text: 'x'.repeat(LIMITS.text + 1) }))).toEqual(['scene.teacherSolution.steps[0].text']);
    expect(errorsOf(step({ lines: Array.from({ length: LIMITS.lines + 1 }, () => 'a') }))).toEqual([
      'scene.teacherSolution.steps[0].lines',
    ]);
    expect(errorsOf(step({ lines: ['a', 'x'.repeat(LIMITS.line + 1)] }))).toEqual(['scene.teacherSolution.steps[0].lines[1]']);
    expect(errorsOf({ steps: [], answer: 'x'.repeat(LIMITS.answer + 1) })).toEqual(['scene.teacherSolution.answer']);
    expect(errorsOf({ steps: [], answerText: 7 })).toEqual(['scene.teacherSolution.answerText']);
    expect(errorsOf(step({ show: [{ kind: 'wavy' }] }))).toEqual(['scene.teacherSolution.steps[0].show[0].kind']);
    expect(errorsOf(step({ appears: [{ kind: 'face', refs: ['A'] }] }))).toEqual(['scene.teacherSolution.steps[0].appears[0]']);
    expect(errorsOf({ steps: [{ id: 'a' }, { id: 'a' }] })).toEqual(['scene.teacherSolution.steps[1].id']);
    expect(errorsOf('x')).toEqual(['scene.teacherSolution']);
  });

  it('accepts text exactly at the bounds', () => {
    const parsed = parseDocument(
      authored(DOCUMENT_VERSION, {
        steps: [
          {
            id: 'a',
            title: 'x'.repeat(LIMITS.title),
            text: 'y'.repeat(LIMITS.text),
            lines: Array.from({ length: LIMITS.lines }, () => 'z'.repeat(LIMITS.line)),
          },
        ],
        answer: 'q'.repeat(LIMITS.answer),
      }),
    );
    expect(parsed.ok).toBe(true);
  });
});

describe('the solver never sees the teacher solution', () => {
  const PRISM = LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!;
  const inputOf = (state: AppState) => buildSolveInput(state);

  it('solves a task identically with and without one, under the same solve key', () => {
    const plain = run(createInitialState(), { type: 'load-library-task', task: PRISM });
    const written = run(plain, { type: 'teacher-step-add' }, { type: 'teacher-step-text', id: 's1', field: 'title', value: 'x' });
    expect(written.scene.teacherSolution).toBeDefined();
    const [one, two] = [inputOf(plain), inputOf(written)];
    expect(two.scene).not.toHaveProperty('teacherSolution');
    expect(questionScene(two.scene!)).toBe(questionScene(one.scene!));
    expect(two.scene).toEqual(one.scene);
    expect(two.allPoints).toEqual(one.allPoints);
    expect(two.allPoints).toHaveLength(one.allPoints!.length);
    const answer = (state: AppState) => {
      const outcome = solve(state.taskKind, { ...inputOf(state), method: state.solutionMethod, scale: state.scale });
      if (!outcome.ok) throw new Error(outcome.error);
      return JSON.stringify([outcome.solution.answerTex, outcome.solution.steps.map((step) => [step.id, step.lines])]);
    };
    expect(answer(written)).toBe(answer(plain));
  });

  it('leaves a scene without one the same object', () => {
    const plain = run(createInitialState(), { type: 'load-library-task', task: PRISM });
    expect(inputOf(plain).scene).toBe(plain.scene);
  });
});
