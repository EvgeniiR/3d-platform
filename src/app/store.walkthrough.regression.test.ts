import { afterAll, describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { run, stepIds, walking } from './walkthrough.testSupport';

describe('the walkthrough over the whole library', () => {
  let checked = 0;
  afterAll(() => expect(checked).toBeGreaterThan(50));
  it.each(LIBRARY.map((task) => [task.id, task] as const))('%s restores every reveal position after a question edit', (_id, task) => {
    const solved = walking(task, undefined, 0);
    if (!solved) return;
    const ids = stepIds(solved);
    const point = solved.scene.points.find((one) => one.role === 'vertex');
    if (!point) return;
    for (let open = 0; open <= ids.length; open += 1) {
      let state = solved;
      for (let step = 0; step < open; step += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
      const edited = run(state, { type: 'rename-point', id: point.id, name: 'Zq' });
      expect(edited.solved, `${task.id}: the edit restarts the steps`).toBe(false);
      const back = run(edited, { type: 'return-to-walkthrough-start' });
      expect(back.revealed, `${task.id}: ${open} steps`).toBe(open);
      expect(back.activeStepId, `${task.id}: ${open} steps`).toBe(state.activeStepId);
      expect(back.solved).toBe(true);
      expect(back.scene.points.map((one) => one.name)).toEqual(state.scene.points.map((one) => one.name));
    }
    checked += 1;
  });
});
