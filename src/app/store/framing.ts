/**
 * The camera follows certain constructions: the points it created are named in a request the
 * scene answers by fitting the figure when some of them are off the canvas (`Viewport.fitToShow`).
 */

import type { Action } from './actions';
import type { AppState } from './types';

/** The points a construction created, and a counter that makes the request new each time. */
export interface FitRequest {
  token: number;
  pointIds: readonly string[];
}

export const NO_FIT_REQUEST: FitRequest = { token: 0, pointIds: [] };

/** The state after a construction, asking to bring the points it created into view (none created: nothing asked). */
export function withFitRequest(before: AppState, after: AppState): AppState {
  if (after.scene === before.scene) return after;
  const known = new Set(before.scene.points.map((point) => point.id));
  const pointIds = after.scene.points.filter((point) => !known.has(point.id)).map((point) => point.id);
  if (pointIds.length === 0) return after;
  return { ...after, fitRequest: { token: before.fitRequest.token + 1, pointIds } };
}

/**
 * The actions after which the camera follows what they built: the point of the first-point card,
 * the rectangular box (or rectangle), the radius vector's legs and the image of a polygon.
 * Other scene edits leave the view where the teacher put it.
 */
export function followsConstruction(action: Action): boolean {
  return (
    action.type === 'complete-coordinate-box' ||
    action.type === 'decompose-radius-vector' ||
    action.type === 'transform-polygon' ||
    (action.type === 'add-derived-point' && action.reveal === true && action.def.kind === 'coords')
  );
}
