/**
 * Handlers for the teacher's own solution (D-104): its steps, their text, formulas and objects, and the answer.
 *
 * Every edit is an ordinary document edit and so one undo step; a run of typing in one field folds into one
 * step by its `gesture` (`editKey`), as a slider does. Nothing here reads or resets the solver's solution:
 * the teacher's text is not part of the question (`questionScene`), and a reference to an object that is gone
 * is neither refused nor cascaded — it is ignored where it is drawn.
 */
import { tr } from '../../i18n/messages';
import {
  emptyTeacherSolution,
  emptyTeacherStep,
  mayAppear,
  nextTeacherStepId,
  sameTeacherObject,
  TEACHER_SOLUTION_LIMITS as LIMITS,
  withTeacherSolution,
  type TeacherSolution,
  type TeacherStep,
  type TeacherStepObject,
} from '../../model/teacherSolution';
import { note, undoable } from './messages';
import type { AppState, Handlers } from './types';

/** Which list of objects of a step: lit while it is active, or absent until it is revealed. */
export type TeacherObjectList = 'show' | 'appears';

export type TeacherSolutionAction =
  /** A new empty step at the end. */
  | { type: 'teacher-step-add' }
  /** The whole solution: its steps and its answer. */
  | { type: 'teacher-solution-remove' }
  | { type: 'teacher-step-remove'; id: string }
  | { type: 'teacher-step-move'; id: string; by: -1 | 1 }
  /** The title or the prose of a step. `gesture` names one run of typing in the field. */
  | { type: 'teacher-step-text'; id: string; field: 'title' | 'text'; value: string; gesture?: string }
  | { type: 'teacher-step-line'; id: string; index: number; value: string; gesture?: string }
  | { type: 'teacher-step-line-add'; id: string; value?: string }
  | { type: 'teacher-step-line-remove'; id: string; index: number }
  | { type: 'teacher-step-object-add'; id: string; list: TeacherObjectList; object: TeacherStepObject }
  | { type: 'teacher-step-object-remove'; id: string; list: TeacherObjectList; object: TeacherStepObject }
  /** The answer, as a TeX formula or in words. */
  | { type: 'teacher-answer'; field: 'answer' | 'answerText'; value: string; gesture?: string };

const solutionOf = (state: AppState): TeacherSolution => state.scene.teacherSolution ?? emptyTeacherSolution();

function stored(state: AppState, solution: TeacherSolution | null): AppState {
  return { ...state, scene: withTeacherSolution(state.scene, solution) };
}

/** The solution with one step replaced; the same state when the step is not there or nothing changed. */
function editStep(state: AppState, id: string, change: (step: TeacherStep) => TeacherStep | null): AppState {
  const solution = solutionOf(state);
  const at = solution.steps.findIndex((step) => step.id === id);
  if (at < 0) return state;
  const next = change(solution.steps[at]);
  if (next === null || next === solution.steps[at]) return state;
  return stored(state, { ...solution, steps: solution.steps.map((step, index) => (index === at ? next : step)) });
}

export const teacherSolutionHandlers: Handlers<TeacherSolutionAction> = {
  'teacher-step-add': (state) => {
    const solution = solutionOf(state);
    if (solution.steps.length >= LIMITS.steps) {
      return { ...state, message: note(tr('В решении не больше {{0}} шагов.', [LIMITS.steps])) };
    }
    const step = emptyTeacherStep(nextTeacherStepId(solution.steps));
    return stored(state, { ...solution, steps: [...solution.steps, step] });
  },

  'teacher-solution-remove': (state) =>
    state.scene.teacherSolution === undefined ? state : { ...stored(state, null), message: undoable(tr('Решение учителя удалено.')) },

  'teacher-step-remove': (state, action) => {
    const solution = solutionOf(state);
    if (!solution.steps.some((step) => step.id === action.id)) return state;
    return {
      ...stored(state, { ...solution, steps: solution.steps.filter((step) => step.id !== action.id) }),
      message: undoable(tr('Шаг решения удалён.')),
    };
  },

  'teacher-step-move': (state, action) => {
    const solution = solutionOf(state);
    const from = solution.steps.findIndex((step) => step.id === action.id);
    const to = from + action.by;
    if (from < 0 || to < 0 || to >= solution.steps.length) return state;
    const steps = [...solution.steps];
    [steps[from], steps[to]] = [steps[to], steps[from]];
    return stored(state, { ...solution, steps });
  },

  'teacher-step-text': (state, action) =>
    editStep(state, action.id, (step) => {
      const value = action.value.slice(0, LIMITS[action.field]);
      return step[action.field] === value ? null : { ...step, [action.field]: value };
    }),

  'teacher-step-line': (state, action) =>
    editStep(state, action.id, (step) => {
      const value = action.value.slice(0, LIMITS.line);
      if (action.index < 0 || action.index >= step.lines.length || step.lines[action.index] === value) return null;
      return { ...step, lines: step.lines.map((line, index) => (index === action.index ? value : line)) };
    }),

  'teacher-step-line-add': (state, action) => {
    const added = editStep(state, action.id, (step) =>
      step.lines.length >= LIMITS.lines ? null : { ...step, lines: [...step.lines, (action.value ?? '').slice(0, LIMITS.line)] },
    );
    return added === state && solutionOf(state).steps.find((step) => step.id === action.id)?.lines.length === LIMITS.lines
      ? { ...state, message: note(tr('В шаге не больше {{0}} строк.', [LIMITS.lines])) }
      : added;
  },

  'teacher-step-line-remove': (state, action) =>
    editStep(state, action.id, (step) =>
      action.index < 0 || action.index >= step.lines.length
        ? null
        : { ...step, lines: step.lines.filter((_, index) => index !== action.index) },
    ),

  'teacher-step-object-add': (state, action) => {
    if (action.list === 'appears' && !mayAppear(state.scene, action.object)) {
      return {
        ...state,
        message: note(tr('Вершина, ребро и грань фигуры не могут появляться по шагам: появляются только построения и отметки.')),
      };
    }
    return editStep(state, action.id, (step) =>
      step[action.list].some((object) => sameTeacherObject(object, action.object))
        ? null
        : { ...step, [action.list]: [...step[action.list], action.object] },
    );
  },

  'teacher-step-object-remove': (state, action) =>
    editStep(state, action.id, (step) => {
      const rest = step[action.list].filter((object) => !sameTeacherObject(object, action.object));
      return rest.length === step[action.list].length ? null : { ...step, [action.list]: rest };
    }),

  'teacher-answer': (state, action) => {
    const solution = solutionOf(state);
    const value = action.value.slice(0, LIMITS[action.field]);
    return solution[action.field] === value ? state : stored(state, { ...solution, [action.field]: value });
  },
};
