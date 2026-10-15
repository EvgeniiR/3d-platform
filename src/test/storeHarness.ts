/**
 * Shared helpers for tests that drive the application reducer: a state after a run of actions
 * and the context the object-action catalogue is asked in. Scenes and faces without the state
 * are in `scenes.ts`.
 */
import type { ObjectActionContext } from '../app/objectActions';
import { reducer, type Action, type AppState } from '../app/store';
import type { ProjectionBase } from '../geometry/project';
import type { ScenePickHit } from '../scene/renderFigure';
import { facesOf } from './scenes';

/** The state after the actions, applied in order by the real reducer. */
export function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/** What the object-action catalogue is asked about: the state, its faces and, when given, a ray hit and a projection. */
export function objectContext(
  state: AppState,
  hit: ScenePickHit | null = null,
  projectionBase: ProjectionBase | null = null,
): ObjectActionContext {
  return { state, faces: facesOf(state), hit, projectionBase };
}
