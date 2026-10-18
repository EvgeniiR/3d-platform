/** A user-drawn parallel section retains trace construction and exact coordinates outside the school framework. */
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

describe('method support on a section by parallelism', () => {
  const input = pyramidThroughKLParallelToSC();

  it('refuses the unactivated geometric proof and retains the trace construction with its exact answer', () => {
    const geometric = solve('section', { ...input, method: 'synthetic' });
    expect(geometric.ok).toBe(false);
    if (!geometric.ok) expect(geometric.error.trim().length).toBeGreaterThan(0);
    const traces = solve('section', { ...input, method: 'traces' });
    const coordinate = solve('section', { ...input, method: 'coordinate' });
    expect(traces.ok).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (traces.ok && coordinate.ok) {
      expect(traces.solution.answerTex).toBe(coordinate.solution.answerTex);
      expect(traces.solution.steps.some((step) => step.cues.some((cue) => cue.kind === 'segment'))).toBe(true);
    }
  });

  it('offers the supported methods and explains the geometric limit', () => {
    expect(getMethodOptions('section', input).map((option) => [option.method, option.available])).toEqual(
      expect.arrayContaining([
        ['synthetic', false],
        ['traces', true],
        ['coordinate', true],
      ]),
    );
  });
});
