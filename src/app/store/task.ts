/** Handlers for the task: its kind and fields, the way it is solved, and the statement. */
import {
  isSolidMeasureOptions,
  sameSolidMeasure,
  solidMeasureRefusal,
  solidMeasureSupport,
  type SolidMeasureOptions,
} from '../../solve/solidMeasureOptions';
import { computeFigure } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import {
  getTaskSpec,
  isPlaneSlotValue,
  slotHasValue,
  slotIds,
  targetObjectOf,
  targetTakes,
  taskTarget,
  type SolutionMethod,
  type TaskKind,
} from '../../solve/types';
import { sceneCommonGivens, statementTextNode, type StatementReference, type StatementState, type StatementNode } from '../document';
import { isWellFormedStatementNodes, isWellFormedStatementReference } from '../persist';
import {
  createSceneStatement,
  statementStemParts,
  statementWithQuestionRestored,
  statementWithTaskFieldMention,
} from '../../tasks/statement';
import { areStatementQuestionPartsWellFormed, type StatementQuestionParts } from '../statementQuestionParts';
import { liveSelections, pairTask, type SceneObjectSelections } from '../selection';
import { routeKey, type RouteCode } from '../../solve/routes';
import { defaultMethodFor, KIND_METHODS } from '../../solve/methodSupport';
import { nextIncompleteQuestionField } from '../taskReadiness';
import { armSlot, emptySlots, pushIntoSlot, replacingTask, withOnlyBody } from './slots';
import type { AppState, Handlers, PolyhedronTaskKind } from './types';

export type TaskAction =
  /** Ask the kind, volume or surface of a polyhedron on points: the task kind and its body field, from the object. */
  | { type: 'set-task-from-polyhedron'; id: string; kind: PolyhedronTaskKind }
  | { type: 'set-task-kind'; kind: TaskKind }
  | { type: 'set-solid-measure'; options: SolidMeasureOptions | null }
  /** `fallback` is the replacement of a default method that cannot answer: it keeps the method a default. */
  | { type: 'set-solution-method'; method: SolutionMethod; fallback?: true }
  /** `null` returns to the default route. */
  | { type: 'set-solution-route'; route: RouteCode | null }
  /** Build a supported task directly from the two transiently selected objects. */
  | { type: 'set-task-from-selection'; selections: SceneObjectSelections }
  | { type: 'set-active-slot'; key: string | null }
  | { type: 'slot-add-point'; key: string; id: string }
  | { type: 'slot-remove-point'; key: string; index: number }
  | { type: 'restart-slot'; key: string }
  | { type: 'set-slot-target'; key: string; value: string }
  | { type: 'clear-slots' }
  | { type: 'solve' }
  | { type: 'set-statement-mode'; mode: StatementState['mode'] }
  | { type: 'set-plain-statement'; text: string }
  | { type: 'set-scene-statement'; nodes: StatementNode[] }
  | { type: 'set-statement-givens'; text: string | null }
  | { type: 'set-statement-parts'; parts: StatementQuestionParts | null; typingPart?: number }
  | { type: 'replace-statement-reference'; id: string; reference: StatementReference }
  /** Put back into the statement text the placeholder of a task field that the statement no longer names. */
  | { type: 'mention-task-field'; key: string };

export const taskHandlers: Handlers<TaskAction> = {
  /**
   * The bridge into the task from a polyhedron on points: its own task fields, filled from
   * the object. The confirmation of replacing a prepared task is asked by the panel with
   * the same words as every other route into a task (`taskReplacementConfirmation`).
   */
  'set-task-from-polyhedron': (state, action) => {
    const polyhedron = state.scene.polyhedra.find((candidate) => candidate.id === action.id);
    if (!polyhedron) return state;
    const next: AppState = {
      ...state,
      taskKind: action.kind,
      solidMeasure: undefined,
      slots: { body: [polyhedron.id] },
      activeSlot: null,
      solved: false,
      revealed: 0,
      activeStepId: null,
      message: null,
    };
    return replacingTask(state, { ...next, statement: createSceneStatement(next, action.kind, { parts: null }) });
  },

  'set-solution-method': (state, action) => {
    if (action.method === state.solutionMethod) return state;
    return {
      ...state,
      solutionMethod: action.method,
      methodDefaulted: action.fallback ? state.methodDefaulted : false,
      // A route code belongs to its method: another method has other constructions.
      solutionRoute: undefined,
      revealed: 0,
      activeStepId: null,
      hideAnswer: true,
      activeSlot: null,
    };
  },

  // A route changes the constructions, so the steps are others: the reveal restarts exactly
  // as for a method. Changing the data of the task keeps the code; the solver falls back
  // with `routeFallback` when it no longer fits, and the code is not erased from the lesson.
  'set-solution-route': (state, action) => {
    const next = action.route ?? undefined;
    if (next && state.solutionRoute ? routeKey(next) === routeKey(state.solutionRoute) : next === state.solutionRoute) return state;
    return {
      ...state,
      solutionRoute: next,
      revealed: 0,
      activeStepId: null,
      hideAnswer: true,
      activeSlot: null,
    };
  },

  'set-task-kind': (state, action) => {
    const changed: AppState = {
      ...state,
      taskKind: action.kind,
      solidMeasure: undefined,
      // Choosing a different question selects an argument that can answer its kind.
      // Restoring a saved document keeps its explicit method in document.ts.
      solutionMethod:
        state.methodDefaulted || !KIND_METHODS[action.kind].includes(state.solutionMethod)
          ? defaultMethodFor(action.kind)
          : state.solutionMethod,
      solutionRoute: undefined,
      // The scene's only body is filled in by itself: there is nothing to choose from, and
      // without a choice the walkthrough could not start and the column said «тело не выбрано» for a single body.
      slots: withOnlyBody(emptySlots(action.kind), action.kind, state.scene),
      solved: false,
      revealed: 0,
      activeStepId: null,
    };
    const next = armSlot(changed, nextIncompleteQuestionField(changed));
    return replacingTask(state, { ...next, statement: createSceneStatement(next, action.kind, { parts: null }) });
  },

  'set-solid-measure': (state, { options }) => {
    if (options) {
      if (!isSolidMeasureOptions(state.taskKind, options)) return state;
      const addsOption = (options.surface && !state.solidMeasure?.surface) || (options.divideByPi && !state.solidMeasure?.divideByPi);
      const support = solidMeasureSupport(state.scene, taskTarget(state.taskKind, state.slots));
      if (addsOption && solidMeasureRefusal(state.taskKind, options, support)) return state;
    }
    const solidMeasure = options ?? undefined;
    if (sameSolidMeasure(state.solidMeasure, solidMeasure)) return state;
    return { ...state, solidMeasure, hideAnswer: true };
  },

  'set-task-from-selection': (state, action) => {
    const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
    const selections = liveSelections(action.selections, state.scene, faces);
    if (selections.length !== action.selections.length) return state;
    const task = pairTask(selections, state.scene);
    if (!task) return state;
    const next: AppState = {
      ...state,
      taskKind: task.kind,
      solidMeasure: undefined,
      slots: task.slots,
      activeSlot: null,
      solved: false,
      revealed: 0,
      activeStepId: null,
      message: null,
    };
    return replacingTask(state, { ...next, statement: createSceneStatement(next, task.kind, { parts: null }) });
  },

  'set-active-slot': (state, action) => {
    /**
     * Waiting for task data also switches on selection mode.
     *
     * Otherwise a switched-on construction tool kept taking the clicks for itself: the teacher
     * pressed «Выбрать на чертеже», poked two vertices — and got not a filled field but two
     * extra segments, while the board showed two contradictory hints at once.
     */
    if (action.key !== null && !getTaskSpec(state.taskKind).slots.some((slot) => slot.key === action.key)) return state;
    return armSlot(state, action.key);
  },

  'slot-add-point': (state, action) => {
    return pushIntoSlot(state, action.key, [action.id]);
  },

  'slot-remove-point': (state, action) => {
    const current = state.slots[action.key];
    // A plane given by parallelism is one item in the field: removing it clears the field,
    // since dropping one of its ids would leave a construction nobody gave.
    const ids = isPlaneSlotValue(current) ? [] : [...(current ?? [])];
    if (!isPlaneSlotValue(current)) {
      if (action.index < 0 || action.index >= ids.length) return state;
      ids.splice(action.index, 1);
    }
    return armSlot(
      {
        ...state,
        slots: { ...state.slots, [action.key]: ids },
        solved: false,
        revealed: 0,
        activeStepId: null,
      },
      state.activeSlot === action.key ? action.key : null,
    );
  },

  'set-slot-target': (state, action) => {
    const spec = getTaskSpec(state.taskKind).slots.find((slot) => slot.key === action.key);
    if (!spec?.target) return state;
    const object = targetObjectOf(action.value);
    const liveTarget =
      action.value === '' ||
      (targetTakes(spec.target, object) &&
        (object === 'figure'
          ? state.scene.points.some((point) => point.role === 'vertex')
          : object === 'polyhedron'
            ? state.scene.polyhedra.some((polyhedron) => polyhedron.id === action.value)
            : state.scene.bodies.some((body) => body.id === action.value)));
    if (!liveTarget) return state;
    const held = slotIds(state.slots[action.key]);
    if (held[0] === action.value || (action.value === '' && held.length === 0)) {
      return state.activeSlot === action.key && action.value !== ''
        ? armSlot(state, nextIncompleteQuestionField(state, action.key))
        : state;
    }
    const slots = { ...state.slots, [action.key]: action.value ? [action.value] : [] };
    return armSlot(
      {
        ...state,
        slots,
        solved: false,
        revealed: 0,
        activeStepId: null,
      },
      state.activeSlot === action.key && action.value !== '' ? nextIncompleteQuestionField({ ...state, slots }, action.key) : null,
    );
  },

  'restart-slot': (state, action) => {
    if (!getTaskSpec(state.taskKind).slots.some((slot) => slot.key === action.key)) return state;
    if (!slotHasValue(state.slots[action.key])) {
      return armSlot(state, state.activeSlot === action.key ? action.key : null);
    }
    return armSlot(
      {
        ...state,
        slots: { ...state.slots, [action.key]: [] },
        solved: false,
        revealed: 0,
        activeStepId: null,
      },
      state.activeSlot === action.key ? action.key : null,
    );
  },

  'clear-slots': (state) => {
    if (!Object.values(state.slots).some(slotHasValue)) {
      return armSlot(state, null);
    }
    return armSlot(
      {
        ...state,
        slots: emptySlots(state.taskKind),
        solved: false,
        revealed: 0,
        activeStepId: null,
      },
      null,
    );
  },

  solve: (state) => {
    // The teacher's own walkthrough solves nothing and the solver's solution waits outside it (D-104).
    if (state.walkthroughSource === 'teacher' && state.walkthrough !== null) return state;
    // Every new computation starts safely: the answer is opened only by a separate button in
    // an already finished solution and does not inherit the state of the previous showing.
    return {
      ...state,
      solved: true,
      solutionStale: false,
      revealed: 0,
      revealedStage: 'full',
      activeStepId: null,
      hideAnswer: true,
    };
  },

  'set-statement-mode': (state, action) => {
    if (action.mode === state.statement.mode) return state;
    const statement = state.statement;
    const parts = statement.parts ? { parts: statement.parts } : {};
    if (action.mode === 'plain') {
      const text = statementStemParts(state)
        .map((part) => part.text)
        .join('');
      return { ...state, statement: { mode: 'plain', text, edited: true, ...parts } };
    }
    return {
      ...state,
      statement: {
        mode: 'scene',
        nodes: [statementTextNode(statement.mode === 'plain' ? statement.text : '')],
        edited: true,
        ...parts,
      },
    };
  },

  'set-statement-parts': (state, action) => {
    const { statement } = state;
    const { parts } = action;
    if (JSON.stringify(statement.parts ?? null) === JSON.stringify(parts)) return state;
    if (parts && !areStatementQuestionPartsWellFormed(parts, state.taskKind)) return state;
    const generated = statement.mode === 'scene' && !statement.edited && statement.generator?.kind === 'scene';
    if (!parts && statement.parts?.some((part) => part.kind === 'solve' && part.given)) {
      return { ...state, statement: statementWithQuestionRestored(state) };
    }
    if (generated) return { ...state, statement: createSceneStatement(state, state.taskKind, { parts }) };
    if (!parts) return { ...state, statement: statementWithQuestionRestored(state) };
    return { ...state, statement: { ...statement, parts, edited: true } };
  },

  'set-plain-statement': (state, action) => {
    if (state.statement.mode !== 'plain' || state.statement.text === action.text) return state;
    return { ...state, statement: { ...state.statement, text: action.text, edited: true } };
  },

  'set-statement-givens': (state, action) => {
    if (state.statement.mode !== 'scene' || state.statement.edited || state.statement.generator?.kind !== 'scene') return state;
    if (sceneCommonGivens(state.statement) === (action.text ?? undefined)) return state;
    return { ...state, statement: createSceneStatement(state, state.taskKind, { commonGivens: action.text }) };
  },

  'set-scene-statement': (state, action) => {
    if (state.statement.mode !== 'scene') return state;
    if (!isWellFormedStatementNodes(action.nodes)) return state;
    if (state.statement.edited && JSON.stringify(state.statement.nodes) === JSON.stringify(action.nodes)) return state;
    return { ...state, statement: { ...state.statement, nodes: action.nodes, edited: true } };
  },

  'replace-statement-reference': (state, action) => {
    if (state.statement.mode !== 'scene') return state;
    if (!isWellFormedStatementReference(action.reference)) return state;
    {
      const node = state.statement.nodes.find(
        (candidate): candidate is Extract<StatementNode, { kind: 'reference' }> =>
          candidate.id === action.id && candidate.kind === 'reference',
      );
      if (!node || JSON.stringify(node.reference) === JSON.stringify(action.reference)) return state;
    }
    return {
      ...state,
      statement: {
        ...state.statement,
        edited: true,
        nodes: state.statement.nodes.map((node) =>
          node.id === action.id && node.kind === 'reference' ? { ...node, reference: action.reference } : node,
        ),
      },
    };
  },

  'mention-task-field': (state, action) => {
    if (state.statement.mode !== 'scene') return state;
    const slot = getTaskSpec(state.taskKind).slots.find((candidate) => candidate.key === action.key);
    const named = state.statement.nodes.some(
      (node) => node.kind === 'reference' && node.reference.kind === 'taskField' && node.reference.key === action.key,
    );
    if (!slot || named) return state;
    return {
      ...state,
      statement: {
        ...state.statement,
        edited: true,
        nodes: statementWithTaskFieldMention(state.statement.nodes, slot.key, slot.label),
      },
    };
  },
};
