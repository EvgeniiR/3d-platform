/** Command-clock and memo boundaries use controlled refusals; they never supply mathematical proof authority. */
import { afterEach, expect, it, vi } from 'vitest';
import * as solvers from '../solve/solvers';
import * as methods from '../solve/methods';
import { SearchSuspended, activeSearchAllowance } from '../solve/claim/searchAllowance';
import { memoized } from '../solve/solveMemo';
import { createSolverExecutor, executeSolverCommand } from './solverExecution';
import type { SolverCommand, SolverResponse } from './solverProtocol';

const command = (): SolverCommand => ({
  id: 1,
  request: { key: 'clock-fixture', kind: 'segment-length', locale: 'ru', input: { slots: {}, faces: [], method: 'synthetic' } },
});
const refusal = { ok: false as const, error: 'Controlled refusal' };
afterEach(() => vi.restoreAllMocks());

it('shares one command clock between selected search, availability and refusal advice', () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const allowances: ReturnType<typeof activeSearchAllowance>[] = [];
  vi.spyOn(solvers, 'solve').mockImplementation(() => {
    allowances.push(activeSearchAllowance());
    now = 2600;
    return refusal;
  });
  vi.spyOn(methods, 'getMethodOptions').mockImplementation(() => {
    allowances.push(activeSearchAllowance());
    expect(activeSearchAllowance()?.exhausted()).toBe(true);
    return [];
  });
  vi.spyOn(solvers, 'solveAmong').mockImplementation(() => {
    allowances.push(activeSearchAllowance());
    expect(activeSearchAllowance()?.exhausted()).toBe(true);
    return refusal;
  });
  executeSolverCommand(command(), () => {});
  expect(allowances).toHaveLength(3);
  expect(allowances[0]).not.toBeNull();
  expect(allowances.every((allowance) => allowance === allowances[0])).toBe(true);
  expect(activeSearchAllowance()).toBeNull();
});

it('leaves nothing of a handed-back solve in the memo, and a resume runs with no clock', () => {
  const clocks: boolean[] = [];
  let selected = 0,
    alternative = 0;
  vi.spyOn(solvers, 'solve').mockImplementation((kind, input) => {
    clocks.push(activeSearchAllowance() !== null);
    memoized('solve', kind, { ...input, method: 'coordinate' }, () => ++alternative);
    return memoized('solve', kind, input, () => {
      selected++;
      if (activeSearchAllowance()) throw new SearchSuspended();
      return refusal;
    });
  });
  vi.spyOn(solvers, 'solveAmong').mockReturnValue(refusal);
  vi.spyOn(methods, 'getMethodOptions').mockReturnValue([]);
  const execute = createSolverExecutor();
  const responses: SolverResponse[] = [];
  execute(structuredClone(command()), (response) => responses.push(response));
  expect(responses.at(-1)).toMatchObject({ type: 'methods', continuing: true });
  execute(structuredClone(command()), (response) => responses.push(response), { resume: true });
  expect(responses.at(-1)).toMatchObject({ type: 'methods', outcome: refusal });
  expect(responses.at(-1)).not.toHaveProperty('continuing');
  expect([selected, alternative]).toEqual([2, 1]);
  expect(clocks).toEqual([true, false]);
});

it('asks for a resume while a method of the list is undecided, also under a published proof', () => {
  const proof = { ok: true as const, solution: { question: 'Checked', answerTex: '1', steps: [], cues: [], warnings: [] } };
  vi.spyOn(solvers, 'solve').mockReturnValue(proof);
  const option = { ...methods.getSolutionMethodSpec('traces'), available: false };
  const list = vi.spyOn(methods, 'getMethodOptions').mockReturnValue([{ ...option, undecided: true }]);
  const responses: SolverResponse[] = [];
  const execute = createSolverExecutor();
  execute(structuredClone(command()), (response) => responses.push(response));
  expect(responses.at(-1)).toMatchObject({ type: 'methods', continuing: true });
  list.mockReturnValue([{ ...option, available: true }]);
  execute(structuredClone(command()), (response) => responses.push(response), { resume: true });
  expect(responses.at(-1)).not.toHaveProperty('continuing');
});
