import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import * as methods from '../solve/methods';
import * as coordinate from '../solve/coordinates/publicAdapter';
import * as pointPlane from '../solve/pointPlane/solve';
import { solve, solveAmong } from '../solve/solvers';
import type { SolutionMethod, SolveOutcome } from '../solve/types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { createSolverExecutor, executeSolverCommand } from './solverExecution';
import type { SolverCommand, SolverResponse } from './solverProtocol';

function fixture(id: string) {
  const task = LIBRARY.find((entry) => entry.id === id)!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return { kind: task.kind, input: assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots, taskKind: task.kind }) };
}

// These contracts are about what a command settles on. Its clock has its own controlled tests, so a slow machine must not stop one here.
beforeEach(() => void vi.spyOn(performance, 'now').mockReturnValue(0));
afterEach(() => vi.mocked(performance.now).mockRestore());

describe('worker solver execution', () => {
  it('reuses discovered proofs across cloned messages and method switches without trusting the caller key', () => {
    const { kind, input } = fixture('cube-section-triangle');
    const execute = createSolverExecutor();
    const asked = vi.spyOn(coordinate, 'coordinateSectionOutcome');
    const run = (key: string, selected = input) => {
      const command: SolverCommand = structuredClone({ id: 1, request: { key, kind, locale: 'ru', input: selected } });
      const responses: SolverResponse[] = [];
      execute(command, (response) => responses.push(structuredClone(response)));
      const selectedResponse = responses[0];
      if (selectedResponse.type !== 'selected') throw Error('Expected selected response');
      // A search session's id numbers the sessions of the process: the independent comparison opens its own.
      const sameSession = (outcome: SolveOutcome) =>
        outcome.search?.lifecycle
          ? { ...outcome, search: { ...outcome.search, lifecycle: { ...outcome.search.lifecycle, id: '' } } }
          : outcome;
      expect(sameSession(selectedResponse.outcome)).toEqual(sameSession(solve(kind, command.request.input)));
      return responses;
    };
    try {
      run('first', { ...input, method: 'synthetic' });
      const first = asked.mock.calls.length;
      expect(first).toBeGreaterThan(0);
      // The synchronous comparison above uses other objects and also solves once.
      asked.mockClear();
      const second = run('another-key', { ...input, method: 'coordinate' });
      // Only the independent synchronous comparison executes the coordinate method.
      expect(asked).toHaveBeenCalledTimes(1);
      expect(second.map((response) => response.type)).toEqual(['selected', 'methods']);
      asked.mockClear();
      run('another-key', { ...input, chapter: 'volumes', method: 'coordinate' });
      expect(asked).toHaveBeenCalledTimes(2);
      asked.mockClear();
      const restricted = run('same-key', {
        ...input,
        method: 'coordinate',
        curriculum: { provenance: 'explicit', chapters: ['foundations'] },
      });
      expect(asked).not.toHaveBeenCalled();
      if (restricted[0].type !== 'selected') throw Error('Expected selected response');
      expect(restricted[0].outcome.ok).toBe(false);
      expect(restricted[0].outcome.search?.reason).toBe('explicit-curriculum-unverified');
    } finally {
      asked.mockRestore();
    }
  });

  it('partitions supported school proofs by explicit material across cloned messages with the same caller key', () => {
    const { kind, input } = fixture('cube-distance-point-plane');
    const execute = createSolverExecutor();
    const asked = vi.spyOn(pointPlane, 'solvePreparedPointPlane');
    const syntheticCalls = () => asked.mock.calls.filter(([prepared]) => prepared.context.method === 'synthetic').length;
    const run = (curriculum?: typeof input.curriculum) => {
      const responses: SolverResponse[] = [];
      execute(
        structuredClone({
          id: 1,
          request: { key: 'same-key', kind, locale: 'ru', input: { ...input, method: 'synthetic', ...(curriculum ? { curriculum } : {}) } },
        }),
        (response) => responses.push(response),
      );
      if (responses[0].type !== 'selected') throw Error('Expected selected response');
      return responses[0].outcome;
    };
    const curriculum = {
      provenance: 'explicit' as const,
      chapters: ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra'] as const,
    };
    try {
      const unrestricted = run();
      expect(unrestricted.ok).toBe(true);
      expect(syntheticCalls()).toBe(1);
      expect(run()).toEqual(unrestricted);
      expect(syntheticCalls()).toBe(1);
      const restricted = run(curriculum);
      expect(restricted.ok).toBe(true);
      expect(syntheticCalls()).toBe(2);
      if (!restricted.ok || restricted.diagnostics?.kind !== 'semantic-proof') throw Error('Missing school certificate');
      expect(restricted.diagnostics.proof.context.curriculum).toEqual(curriculum);
      expect(run(structuredClone(curriculum))).toEqual(restricted);
      expect(syntheticCalls()).toBe(2);
      expect(run()).toEqual(unrestricted);
      expect(syntheticCalls()).toBe(2);
      const excluded = { provenance: 'explicit' as const, chapters: ['foundations'] as const };
      expect(run(excluded).ok).toBe(false);
      expect(syntheticCalls()).toBe(3);
      expect(run(excluded).ok).toBe(false);
      expect(syntheticCalls()).toBe(3);
      expect(run(curriculum)).toEqual(restricted);
      expect(syntheticCalls()).toBe(3);
    } finally {
      asked.mockRestore();
    }
  });

  it('evicts old tasks, owns retained inputs and keeps language, routes, names and scales distinct', () => {
    const { kind, input } = fixture('cube-section-triangle');
    const execute = createSolverExecutor();
    const asked = vi.spyOn(coordinate, 'coordinateSectionOutcome');
    const run = (patch: Partial<SolverCommand['request']> = {}) => {
      const request = { key: 'same-key', kind, locale: 'ru' as const, input: { ...input, method: 'coordinate' as const }, ...patch };
      setAppLocale(request.locale);
      const responses: SolverResponse[] = [];
      execute({ id: 1, request }, (response) => responses.push(structuredClone(response)));
      return responses;
    };
    try {
      const original = run();
      asked.mockClear();
      expect(run({ input: { ...structuredClone(input), method: 'coordinate' } })).toEqual(original);
      expect(asked).not.toHaveBeenCalled();
      for (const scale of [SYMBOL_SCALE, unitScale('cm')]) {
        const responses = run({ input: { ...input, method: 'coordinate', scale } });
        const selected = responses[0];
        if (selected.type !== 'selected') throw Error('Expected selected response');
        expect(selected.outcome).toEqual(solve(kind, { ...input, method: 'coordinate', scale }));
      }
      const renamed = structuredClone(input);
      renamed.slots.plane[0].name = 'Teacher';
      run({ input: { ...renamed, method: 'coordinate' } });
      renamed.slots.plane[0].name = 'Changed';
      const fresh = structuredClone(input);
      fresh.slots.plane[0].name = 'Teacher';
      asked.mockClear();
      run({ input: { ...fresh, method: 'coordinate' } });
      expect(asked).not.toHaveBeenCalled();
      run({ locale: 'en' });
      setAppLocale('ru');
      const route = { kind: 'traces' as const, sections: [] };
      const routed = run({ input: { ...input, method: 'coordinate', route } })[0];
      if (routed.type !== 'selected') throw Error('Expected selected response');
      expect(routed.outcome).toEqual(solve(kind, { ...input, method: 'coordinate', route }));
      for (let i = 0; i < 4; i++) run({ input: { ...input, surfaceError: `Configuration ${i}`, method: 'coordinate' } });
      asked.mockClear();
      run();
      expect(asked).toHaveBeenCalledTimes(1);
    } finally {
      asked.mockRestore();
      setAppLocale('ru');
    }
  });

  it('publishes the selected explanation first and preserves the synchronous exact contract through structured clone', () => {
    const { kind, input } = fixture('cube-face-diagonals');
    const availability = vi.spyOn(methods, 'getMethodOptions');
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        for (const method of ['synthetic', 'coordinate', 'volume', 'traces'] as SolutionMethod[]) {
          for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
            availability.mockClear();
            const command: SolverCommand = structuredClone({
              id: 1,
              request: { key: `${locale}-${method}-${scale.kind}`, kind, locale, input: { ...input, method, scale } },
            });
            const responses: SolverResponse[] = [];
            const published: SolverResponse[] = [];
            executeSolverCommand(command, (response) => {
              if (response.type === 'selected') expect(availability).not.toHaveBeenCalled();
              published.push(response);
              responses.push(structuredClone(response));
            });
            // Every search diagnostic and exact BigInt survives the worker transport intact.
            expect(responses).toEqual(published);
            expect(responses.map((response) => response.type)).toEqual(['selected', 'methods']);
            const selected = responses[0];
            const completed = responses[1];
            if (selected.type !== 'selected' || completed.type !== 'methods') throw new Error('Expected ordered solver responses');
            const expected = solve(kind, command.request.input);
            expect(selected.outcome).toEqual(expected);
            expect(completed.methods).toEqual(
              methods.getMethodOptions(
                kind,
                { ...command.request.input, route: undefined },
                selected.outcome.ok ? { method, outcome: selected.outcome } : undefined,
              ),
            );
            if (!expected.ok) {
              const answering = completed.methods.filter((option) => option.available).map((option) => option.method);
              expect(completed.outcome).toEqual(solveAmong(kind, command.request.input, answering));
            }
          }
        }
      }
    } finally {
      availability.mockRestore();
      setAppLocale('ru');
    }
  });

  it('keeps a saved trace route and its exact construction unchanged across the worker boundary', () => {
    const { kind, input } = fixture('supplement1-prism-construct-section-pentagon');
    const command: SolverCommand = structuredClone({
      id: 2,
      request: { key: 'trace-route', kind, locale: 'ru', input: { ...input, method: 'traces', route: { kind: 'traces', sections: [] } } },
    });
    const responses: SolverResponse[] = [];
    executeSolverCommand(command, (response) => responses.push(structuredClone(response)));
    const selected = responses[0];
    if (selected.type !== 'selected') throw new Error('Expected selected result');
    expect(selected.outcome).toEqual(solve(kind, command.request.input));
  });

  it.each(['cube-face-diagonals', 'cube-distance-point-plane', 'cube-distance-point-line'])(
    'keeps supported methods available when %s carries an unrelated saved route',
    (id) => {
      const { kind, input } = fixture(id);
      const selectedInput = { ...input, method: 'synthetic' as const, route: { kind: 'traces' as const, sections: [] } };
      const command: SolverCommand = structuredClone({ id: 3, request: { key: id, kind, locale: 'ru', input: selectedInput } });
      const responses: SolverResponse[] = [];
      executeSolverCommand(command, (response) => responses.push(structuredClone(response)));
      const selected = responses[0];
      const completed = responses[1];
      if (selected.type !== 'selected' || completed.type !== 'methods') throw new Error('Expected ordered solver responses');

      expect(selected.outcome.ok).toBe(false);
      expect(selected.outcome).toEqual(solve(kind, command.request.input));
      // Availability shares the exact cloned request source and its discovered method memo.
      expect(completed.methods).toEqual(methods.getMethodOptions(kind, { ...command.request.input, route: undefined }));
      expect(completed.methods.find((option) => option.method === 'synthetic')?.available).toBe(true);
      const answering = completed.methods.filter((option) => option.available).map((option) => option.method);
      expect(completed.outcome).toEqual(solveAmong(kind, command.request.input, answering));
    },
  );
});
