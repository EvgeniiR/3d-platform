import type { DiagramAuthor } from '../../stage/diagram';
import { axesFrame } from './axes';
import { comparison } from './comparison';
import { distanceFrame } from './distance';
import { laboratory } from './laboratory';

export const frame: DiagramAuthor = (state, step, branch) => {
  if (state.plate === 0) return comparison(state);
  if (state.plate === 1) return axesFrame(state, step);
  return state.plate === 2 ? laboratory(state, step) : distanceFrame(state, step, branch);
};
