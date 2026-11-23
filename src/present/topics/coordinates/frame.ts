import type { DiagramAuthor } from '../../stage/diagram';
import { axesFrame } from './axes';
import { distanceFrame } from './distance';
import { laboratory } from './laboratory';

export const frame: DiagramAuthor = (state, step) => {
  if (state.plate < 2) return axesFrame(state, step);
  return state.plate === 2 ? laboratory(state, step) : distanceFrame(state, step);
};
