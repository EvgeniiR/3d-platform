/** The handlers of every module as one table, and the generated premises kept aligned with the scene. */
import { libraryPremisesChanged } from '../libraryPremises';

import type { StatementNode } from '../document';
import { createSceneStatement } from '../../tasks/statement';
import type { BaseAction } from './actions';
import { documentHandlers } from './document';
import { figureHandlers } from './figure';
import { objectHandlers } from './objects';
import { presentationHandlers } from './presentation';
import { markHandlers } from './marks';
import { teacherSolutionHandlers } from './teacherSolution';
import { sectionHandlers } from './sections';
import { sketchHandlers } from './sketch';
import { taskHandlers } from './task';
import { toolHandlers } from './tools';
import type { AppState, Handlers } from './types';
import { walkthroughHandlers } from './walkthrough';
import { progressHandlers } from './progress';

/** Keep the generated premise closure aligned before undo captures the action. */
export function baseReducer(state: AppState, action: BaseAction): AppState {
  const next = applyBaseAction(state, action);
  const statement = next.statement;
  if (
    next === state ||
    (next.scene === state.scene && next.slots === state.slots && next.solidMeasure === state.solidMeasure) ||
    statement !== state.statement ||
    statement.mode !== 'scene' ||
    statement.edited
  )
    return next;
  if (statement.generator?.kind === 'library') {
    return next.solidMeasure !== state.solidMeasure || libraryPremisesChanged(statement.generator.taskId, state, next)
      ? { ...next, statement: createSceneStatement(next) }
      : next;
  }
  if (statement.generator?.kind !== 'scene') return next;
  const refreshed = createSceneStatement(next);
  if (refreshed.mode !== 'scene') return next;
  // Unrelated construction edits do not change the question's premises. Preserve
  // the existing nodes and their editing identities when their meaning is equal.
  const meaning = (nodes: StatementNode[]) => JSON.stringify(nodes.map(({ id: _id, ...node }) => node));
  return meaning(statement.nodes) === meaning(refreshed.nodes) ? next : { ...next, statement: refreshed };
}

const handlers: Handlers<BaseAction> = {
  ...figureHandlers,
  ...objectHandlers,
  ...toolHandlers,
  ...sectionHandlers,
  ...markHandlers,
  ...teacherSolutionHandlers,
  ...sketchHandlers,
  ...taskHandlers,
  ...walkthroughHandlers,
  ...presentationHandlers,
  ...documentHandlers,
  ...progressHandlers,
};

/** The action applied to the state, with no history, revision or invariant around it. */
function applyBaseAction(state: AppState, action: BaseAction): AppState {
  const handle = handlers[action.type] as (state: AppState, action: BaseAction) => AppState;
  return handle(state, action);
}
