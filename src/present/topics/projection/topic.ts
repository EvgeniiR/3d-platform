import type { Topic } from '../../engine/topic';
import { compile } from '../../engine/timeline';
import { ProjectionStage } from './projectionStage';
import { BASE, BRANCHES, PARTS, STEPS, TABLE, TITLE, WORKSPACE } from './story';

/** The sun at the end of a step: the timelines before it decide it, so it is read off them. */
function sunAtEndOf(id: string): readonly [number, number] {
  let state = BASE;
  for (const step of STEPS) {
    state = compile(step.actions, state).end;
    if (step.id === id) break;
  }
  return [state.u, state.v];
}

export const topic: Topic = {
  title: TITLE,
  parts: PARTS,
  guide: {
    prerequisites: 'Рёбра и грани куба, параллельные прямые, середина отрезка и медианы треугольника.',
    outcomes:
      'Направьте лучи на каркас куба. По его тени класс выяснит, каким свойствам чертежа можно доверять, а затем применит их при построении пирамиды.',
  },
  base: BASE,
  steps: STEPS,
  branches: BRANCHES,
  table: TABLE,
  workspace: WORKSPACE,
  createStage: (mounts, theme, tier) => new ProjectionStage(mounts, theme, tier, TABLE, sunAtEndOf),
};
