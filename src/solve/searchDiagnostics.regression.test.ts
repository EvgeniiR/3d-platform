/** Public source -> real search -> native-worker payload evidence for the frozen acceptance domains. */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { executeSolverCommand, type SolverExecutionOptions } from '../app/solverExecution';
import type { SolverResponse } from '../app/solverProtocol';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { taskSolveInput } from '../tasks/taskSolveInput';
import { INVERSE_DIMENSION_REFERENCES } from './bench/references.inverse-dimensions';
import type { SolveSearchDiagnostics } from './searchDiagnostics';
import type { SolutionMethod } from './types';

const cases = [
  ['cube-face-diagonals', 'synthetic'],
  ['cube-distance-point-line', 'synthetic'],
  ['school-pyramid4-far-vertex-face-distance', 'volume'],
  ['inverse-held-cube-space-oblique', 'synthetic'],
  ['inverse-held-box-faces-oblique', 'synthetic'],
  ['supplement1-cube-parallel-a1bc1', 'traces'],
  ['supplement1-pyramid-mc-parallel-bd', 'traces'],
  ['school-prism6-ratio-diagonal', 'volume'],
] as const satisfies readonly (readonly [string, SolutionMethod])[];
function evidence(value: SolveSearchDiagnostics | undefined) {
  expect(value).toBeDefined();
  if (!value) throw Error('Missing execution evidence');
  expect(value.status).not.toBe('unavailable');
  if (value.status === 'searched') {
    expect(value.attempts.length).toBeGreaterThan(0);
    expect(value.context).toMatchObject({ allowBeyondSyllabus: false });
    for (const attempt of value.attempts) {
      // The ordinary family reports no per-plan execution record (null means unknown, never an empty rule set).
      if (attempt.execution) expect(attempt.execution.producers).toMatch(/^(all|first|first-then-all)$/);
      expect(Object.values(attempt.allocatedLimits).every((n) => Number.isSafeInteger(n) && n >= 0)).toBe(true);
      for (const cap of attempt.stats.caps) expect(cap in attempt.allocatedLimits).toBe(true);
    }
  }
  return value;
}

describe('public worker execution search evidence', () => {
  it.each(cases)('%s/%s retains selected and method-discovery budgets without changing public activation', (id, method) => {
    setAppLocale('ru');
    const source =
      LIBRARY.find((task) => task.id === id) ?? INVERSE_DIMENSION_REFERENCES.find((reference) => reference.task === id)?.source;
    if (!source) throw Error(`Missing frozen source ${id}`);
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots, statement } = loaded.loaded;
    if (id.startsWith('inverse-held-')) {
      scene.points.forEach((point, at) => (point.name = ['K', 'L', 'M', 'N', 'K1', 'L1', 'M1', 'N1'][at]));
      scene.points.reverse();
      slots.plane = [...(slots.plane as string[])].reverse();
    }
    const built = taskSolveInput({
      scene,
      slots,
      taskKind: source.kind,
      scale: { kind: 'plain' },
      statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: source.id } },
    });
    if (!built) throw Error('Incomplete frozen source');
    const command = { id: 1, request: { key: `${id}/${method}`, kind: source.kind, locale: 'ru' as const, input: { ...built, method } } };
    const run = (options?: SolverExecutionOptions) => {
      const responses: SolverResponse[] = [];
      executeSolverCommand(command, (message) => responses.push(structuredClone(message)), options);
      return responses;
    };
    // The page clock may stop the first pass on a slow machine, and the worker then resumes it: evidence is read from what settles.
    const first = run();
    const last = first.at(-1);
    const messages = last?.type === 'methods' && last.continuing ? run({ resume: true }) : first;
    expect(messages.map((message) => message.type)).toEqual(['selected', 'methods']);
    const selected = messages[0],
      completed = messages[1];
    if (selected.type !== 'selected' || completed.type !== 'methods') throw Error('Unexpected response order');
    const search = evidence(selected.outcome.search);
    // A proved request carries searched evidence; a refusal carries evidence too, whether or not the method was searched.
    // The trace method is answered by the section family, which reports no search record.
    if (selected.outcome.ok && method !== 'traces') {
      expect(search.status).toBe('searched');
      if (search.status === 'searched') expect(search.completion).toMatch(/^(bounded|exhausted)$/);
    }
    expect(completed.methods.map((option) => option.method)).toEqual(['synthetic', 'traces', 'volume', 'coordinate']);
    for (const option of completed.methods) evidence(option.search);
    if (completed.outcome) expect(completed.outcome.search).toEqual(selected.outcome.search);
  });
});
