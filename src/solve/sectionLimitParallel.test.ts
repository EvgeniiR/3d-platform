/**
 * The length limit of the geometric section (`sectionLimit.test.ts`) on a section a teacher draws by parallelism: a
 * regular triangular pyramid cut through K on SA and the midpoint L of SB, parallel to SC. The traces of this section
 * give the geometric solution its corners, so it stays within one and a half times the coordinate-vector solution
 * and is shown; the limit is the single reason the geometric method would be refused here.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { getMethodOptions } from './methods';
import { solve } from './solvers';

const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state);
const id = (state: AppState, name: string) => state.scene.points.find((point) => point.name === name)!.id;

function pyramidThroughKLParallelToSC() {
  let state = run(
    createInitialState(),
    { type: 'set-template', id: 'pyramid' },
    { type: 'set-template-param', key: 'n', value: '3' },
    { type: 'set-template-param', key: 'a', value: '6' },
    { type: 'set-template-param', key: 'h', value: '6' },
  );
  state = run(
    state,
    { type: 'add-derived-point', def: { kind: 'ratio', a: id(state, 'S'), b: id(state, 'A'), m: '1', n: '2' }, name: 'K' },
    { type: 'add-derived-point', def: { kind: 'midpoint', a: id(state, 'S'), b: id(state, 'B') }, name: 'L' },
  );
  state = run(state, {
    type: 'add-section',
    plane: { refs: [id(state, 'K'), id(state, 'L'), id(state, 'S'), id(state, 'C')], form: 'parallel-line' },
  });
  state = run(state, { type: 'set-task-from-section', id: state.scene.sections[0].id });
  return assembleSolveInput(state);
}

describe('the length limit on a section by parallelism', () => {
  const input = pyramidThroughKLParallelToSC();

  it('shows the geometric solution while it is at most 1.5 times as long as the coordinate-vector one, with the same answer', () => {
    const geometric = solve('section', { ...input, method: 'synthetic' });
    const coordinate = solve('section', { ...input, method: 'coordinate' });
    expect(geometric.ok).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!geometric.ok || !coordinate.ok) return;
    expect(geometric.solution.steps.length * 2).toBeLessThanOrEqual(coordinate.solution.steps.length * 3);
    expect(geometric.solution.answerTex).toBe(coordinate.solution.answerTex);
  });

  it('offers all three methods', () => {
    expect(getMethodOptions('section', input).map((option) => [option.method, option.available])).toEqual(
      expect.arrayContaining([
        ['synthetic', true],
        ['traces', true],
        ['coordinate', true],
      ]),
    );
  });
});
