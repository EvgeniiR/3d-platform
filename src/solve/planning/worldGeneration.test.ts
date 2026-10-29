import { expect, it } from 'vitest';
import type { CompiledGoalGraph, GoalGraphJob } from './goalGraph';
import { groundWorlds } from './worldGeneration';

const complete = {} as CompiledGoalGraph;
function ready(): GoalGraphJob {
  let examined = 0;
  return {
    resume() {
      examined++;
      return complete;
    },
    get examined() {
      return examined;
    },
    resourcePause: [],
  };
}
it('retains one blocked world while completing later independent worlds', () => {
  let opened = 0;
  const events = [
    ...groundWorlds([
      {
        id: 'blocked',
        open: () => {
          opened++;
          return { work: 1, pause: 'source-cap' };
        },
      },
      {
        id: 'later',
        open: () => {
          opened++;
          return { work: 1, job: ready(), finish: () => 'later-plan' };
        },
      },
    ]),
  ];
  expect(events.filter((event) => event.kind === 'plan')).toEqual([{ kind: 'plan', plan: 'later-plan' }]);
  expect(events.at(-1)).toEqual({ kind: 'resource-pause', reason: 'world-frontiers:source-cap' });
  expect(opened).toBe(2);
});
it('prioritizes only a freshly enumerated requested descriptor and bounds simultaneous paused frontiers', () => {
  const opened: string[] = [];
  const worlds = ['one', 'two', 'three', 'four', 'five'].map((id) => ({
    id,
    open: () => {
      opened.push(id);
      return { work: 1, pause: 'row-cap' };
    },
  }));
  const events = [...groundWorlds(worlds, 'three', 2)];
  expect(opened).toEqual(['three', 'one']);
  expect(events.at(-1)).toEqual({ kind: 'resource-pause', reason: 'world-frontiers:row-cap' });
});
