import type { AppState } from './store';

/**
 * The names already taken for a new auxiliary point: the scene's and, while the task is
 * solved, the labels the shown solution writes (`AppState.reservedLabels`).
 *
 * The reducer reserves the same letters around every action (`withReservedPointNames`); this
 * is for a reader that has to say a letter before the point exists — the guided
 * introduction promises “point N” while the request is still collecting, and the letter it
 * names must be the one the drawing will show.
 */
export function usedPointNames(state: Pick<AppState, 'scene' | 'solved' | 'reservedLabels'>): Set<string> {
  const used = new Set(state.scene.points.map((point) => point.name));
  if (state.solved) for (const label of state.reservedLabels) used.add(label);
  return used;
}
