import { describe, expect, it } from 'vitest';
import { solutionSourceFingerprint } from '../app/solutionProgress';
import { createInitialState, reducer } from '../app/store';
import { solverFrameView } from '../model/frameView';
import { sceneMarks } from '../model/markDefinition';
import { solve } from '../solve/solvers';
import { assembleSolveInput } from './taskSolveInput';

/** A teacher's mark is an annotation: the solvers, the class variants and the saved progress never see it. */
describe('the solver is blind to marks', () => {
  const plain = createInitialState();
  const marked = reducer(reducer(plain, { type: 'add-mark', mark: { kind: 'right-angle', at: 'A', a: 'B', b: 'D' } }), {
    type: 'add-mark',
    mark: {
      kind: 'equal',
      lines: [
        ['A', 'B'],
        ['A', 'D'],
      ],
      ticks: 1,
    },
  });

  it('hands the solver the same scene object when there is no mark, and a scene without the field when there is one', () => {
    expect(sceneMarks(marked.scene)).toHaveLength(2);
    expect(solverFrameView(plain.scene).scene).toBe(plain.scene);
    expect('marks' in solverFrameView(marked.scene).scene).toBe(false);
    expect(solverFrameView(marked.scene).excluded.size).toBe(0);
  });

  it('solves a cube task identically with and without marks, under the same progress fingerprint', () => {
    const input = (state: typeof plain) => ({ ...assembleSolveInput(state), method: state.solutionMethod, scale: state.scale });
    const a = solve(plain.taskKind, input(plain));
    const b = solve(marked.taskKind, input(marked));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(solutionSourceFingerprint(marked)).toBe(solutionSourceFingerprint(plain));
  });
});
