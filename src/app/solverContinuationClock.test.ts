/** Command-clock and memo boundaries use controlled refusals; they never supply mathematical proof authority. */
import { afterEach, expect, it, vi } from 'vitest';
import * as solvers from '../solve/solvers';
import * as methods from '../solve/methods';
import { activeSearchAllowance } from '../solve/claim/searchAllowance';
import { memoized } from '../solve/solveMemo';
import { createSolverExecutor, executeSolverCommand } from './solverExecution';
import type { SolverCommand } from './solverProtocol';

const command = (): SolverCommand => ({ id: 1, request: { key: 'clock-fixture', kind: 'segment-length', locale: 'ru',
  input: { slots: {}, faces: [], method: 'synthetic' } } });
const refusal = { ok: false as const, error: 'Controlled refusal' };
afterEach(() => vi.restoreAllMocks());

it('shares one command clock between selected search, availability and refusal advice', () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const allowances: ReturnType<typeof activeSearchAllowance>[] = [];
  vi.spyOn(solvers, 'solve').mockImplementation(() => { allowances.push(activeSearchAllowance()); now = 2600; return refusal; });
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

it('refreshes only selected answers while retaining prepared source and other-method memo across cloned slices', () => {
  let selected = 0, prepared = 0, alternative = 0;
  const owners: object[] = [];
  vi.spyOn(solvers, 'solve').mockImplementation((kind, input) => {
    owners.push(memoized('prepared-source-fixture', kind, input, () => { prepared++; return {}; }));
    memoized('solve', kind, { ...input, method: 'coordinate' }, () => ++alternative);
    return memoized('solve', kind, input, () => { selected++; return refusal; });
  });
  vi.spyOn(methods, 'getMethodOptions').mockReturnValue([]);
  vi.spyOn(solvers, 'solveAmong').mockReturnValue(refusal);
  const execute = createSolverExecutor();
  execute(structuredClone(command()), () => {});
  execute(structuredClone(command()), () => {});
  expect([prepared, selected, alternative]).toEqual([1, 1, 1]);
  execute(structuredClone(command()), () => {}, { resume: true, milliseconds: 250 });
  expect([prepared, selected, alternative]).toEqual([1, 2, 1]);
  expect(owners.every((owner) => owner === owners[0])).toBe(true);
});
