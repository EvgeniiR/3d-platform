import type { State } from '../../engine/timeline';
import type { DiagramFrame, DiagramView } from '../../stage/diagram';
import { cubeFrame } from './cubeFrame';
import { sweepFrame } from './sweepFrame';
import { tetraFrame } from './tetraFrame';
import { proofFrame } from './proofFrame';

function fadedView(view: DiagramView, alpha: number): DiagramView {
  const fade = <T extends { opacity?: number }>(items: readonly T[] | undefined) =>
    items?.map((item) => ({ ...item, opacity: (item.opacity ?? 1) * alpha }));
  return {
    ...view,
    solids: fade(view.solids),
    lines: fade(view.lines),
    faces: fade(view.faces),
    labels: fade(view.labels),
    points: fade(view.points),
    handles: [],
  };
}

export function sectionFrame(state: State, step: string, branch?: string): DiagramFrame {
  const frame =
    state.scene === 0
      ? state.proof
        ? proofFrame(state)
        : cubeFrame(state, step)
      : state.scene === 1
        ? sweepFrame(state, step, branch)
        : tetraFrame(state, step);
  return state.visible >= 1
    ? frame
    : { views: frame.views.map((view) => fadedView(view, state.visible)), rows: state.visible < 0.5 ? {} : frame.rows };
}
