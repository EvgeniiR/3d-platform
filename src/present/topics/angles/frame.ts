import type { DiagramAuthor } from '../../stage/diagram';
import { bookFrame } from './book';
import { cubeFrame } from './cube';
import { inclinationFrame } from './inclination';
import { pyramidFrame } from './pyramid';

const scenes: readonly DiagramAuthor[] = [bookFrame, cubeFrame, inclinationFrame, pyramidFrame];

export const anglesFrame: DiagramAuthor = (state, step) => {
  const frame = scenes[state.scene](state, step);
  const visibility = state.visible;
  if (visibility >= 1) return frame;
  if (visibility <= 0) return { views: [] };
  const fade = <T extends { opacity?: number }>(item: T): T => ({ ...item, opacity: (item.opacity ?? 1) * visibility });
  return {
    views: frame.views.map((view) => ({
      ...view,
      solids: view.solids?.map(fade),
      faces: view.faces?.map(fade),
      lines: view.lines?.map(fade),
      points: view.points?.map(fade),
      labels: view.labels?.map(fade),
      handles: [],
    })),
  };
};
