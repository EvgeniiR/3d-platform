import type { State } from '../../engine/timeline';
import type { DiagramFrame, DiagramView } from '../../stage/diagram';
import { auxiliary } from './auxiliary';
import { box } from './box';
import { finiteFace, pointPlane } from './plane';
import { tracks } from './tracks';

/** Only the change of physical model dissolves. Inside a construction every named point follows its own path. */
function dissolve(view: DiagramView, strength: number): DiagramView {
  const fade = <T extends { opacity?: number }>(value: T): T => ({ ...value, opacity: (value.opacity ?? 1) * strength });
  return {
    ...view,
    solids: view.solids?.map(fade),
    faces: view.faces?.map(fade),
    lines: view.lines?.map(fade),
    points: view.points?.map(fade),
    labels: view.labels?.map(fade),
  };
}

export function frame(state: State, step: string): DiagramFrame {
  const picture =
    state.scene === 0
      ? state.auxiliary > 0
        ? auxiliary(state, step)
        : tracks(state, step)
      : state.scene === 1
        ? pointPlane(state)
        : state.scene === 2
          ? finiteFace(state)
          : box(state, step);
  return state.ink >= 1
    ? picture
    : {
        ...picture,
        views: picture.views.map((v) => ({ ...dissolve(v, state.ink), handles: [] })),
        rows: state.ink < 0.5 ? {} : picture.rows,
      };
}
