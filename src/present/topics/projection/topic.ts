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
  base: BASE,
  steps: STEPS,
  branches: BRANCHES,
  table: TABLE,
  workspace: WORKSPACE,
  createStage: (mounts, theme, tier) => new ProjectionStage(mounts, theme, tier, TABLE, sunAtEndOf),
};
