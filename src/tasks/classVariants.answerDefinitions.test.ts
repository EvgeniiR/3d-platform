import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import type { MeasureScale } from '../math/dimension';
import { definitionFixture } from '../solve/answerDefinitions.testSupport';
import * as shape from '../solve/answerShape';
import * as methods from '../solve/methods';
import * as solvers from '../solve/solvers';
import { answerKey, type Solution } from '../solve/types';
import { LIBRARY } from './library';
import * as taskSolver from './taskSolveInput';
import {
  checkTeacherVariant,
  classVariantFromParams,
  solveVariant,
  teacherVariantWarningParts,
  teacherVariantWarningText,
  type ClassVariantsTask,
} from './classVariants';

function task(scale: MeasureScale = { kind: 'plain' }): ClassVariantsTask {
  const state = reducer(createInitialState(), {
    type: 'load-library-task',
    task: LIBRARY.find((t) => t.id === 'cube-distance-point-plane')!,
  });
  return { ...state, scale, solutionMethod: 'coordinate', legacyVariants: true };
}

// DTO propagation stand-ins only. No claim that the variants shape grammar admits scalar aliases.
// Both admission/shape policy and solving are mocked; no candidate search or mathematical solver runs.
function solution(value: string, scale: MeasureScale | null): Solution {
  const plain = definitionFixture(value, 1);
  const answerDefinitions = scale && scale.kind !== 'plain' ? { ...plain, scale: { measure: scale, power: 1 as const } } : plain;
  return {
    question: 'Frozen copy fixture',
    answerTex: scale?.kind === 'symbol' ? `${plain.unscaledAnswerTex}a` : plain.unscaledAnswerTex,
    answerDefinitions,
    answerText: 'Frozen answer',
    steps: [],
    cues: [],
    warnings: [],
  };
}

beforeEach(() => {
  vi.spyOn(solvers, 'solve').mockImplementation(() => {
    throw new Error('A copy test must not solve.');
  });
  vi.spyOn(methods, 'getMethodOptions').mockReturnValue([
    { method: 'coordinate', label: 'Fixture', description: 'Fixture', available: true },
  ]);
  vi.spyOn(shape, 'answerShape').mockReturnValue({ kind: 'radical', fine: 'radical', height: 1 });
  vi.spyOn(taskSolver, 'solveTaskWith').mockImplementation((source, _input, _method, options) => ({
    ok: true,
    solution: solution(source.scene.template!.params.a, options.scale),
  }));
});
afterEach(() => vi.restoreAllMocks());

describe('complete answer copies in variants without generator search', () => {
  it.each([{ kind: 'plain' }, { kind: 'symbol', symbol: 'a' }] satisfies MeasureScale[])(
    'retains definitions through evaluation, document-scale writing and rewording: %j',
    (scale) => {
      const result = classVariantFromParams(task(scale), { a: '5' });
      expect(result.ok, JSON.stringify(result)).toBe(true);
      if (!result.ok) return;
      expect(result.variant.answerDefinitions?.blocks[0].rows[0].tex).toBe('q_0=5');
      expect(result.variant.answerDefinitions?.scale).toEqual(scale.kind === 'plain' ? null : { measure: scale, power: 1 });
      const rewritten = solveVariant(result.variant);
      expect(rewritten).toEqual({
        answerTex: result.variant.answerTex,
        answerText: result.variant.answerText,
        answerDefinitions: result.variant.answerDefinitions,
      });
      expect(solvers.solve).not.toHaveBeenCalled();
    },
  );

  it('compares complete known answers and keeps the fallback evaluation identity complete', () => {
    const source = task();
    const first = classVariantFromParams(source, { a: '5' });
    const second = classVariantFromParams(source, { a: '6' });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.variant.answerTex).toBe(second.variant.answerTex);
    expect(answerKey(first.variant)).not.toBe(answerKey(second.variant));
    const different = checkTeacherVariant(source, { a: '6' }, [{ a: '5' }], [first.variant]);
    expect(different.ok).toBe(true);
    if (!different.ok) return;
    expect(different.warnings.map((w) => w.kind)).not.toContain('same-answer-as-other');
    expect(different.warnings.map((w) => w.kind)).not.toContain('same-answer-as-original');
    const same = checkTeacherVariant(source, { a: '6' }, [], [second.variant]);
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.warnings.map((w) => w.kind)).toContain('same-answer-as-other');
    const fallback = checkTeacherVariant(source, { a: '6' }, [{ a: '5' }]);
    expect(fallback.ok).toBe(true);
    if (!fallback.ok) return;
    expect(fallback.warnings.map((w) => w.kind)).not.toContain('same-answer-as-other');
    expect(solvers.solve).not.toHaveBeenCalled();
  });

  it('quotes exact closures in warning data and plain-text warning copies', () => {
    vi.mocked(shape.answerShape)
      .mockReturnValueOnce({ kind: 'radical', fine: 'radical', height: 1 })
      .mockReturnValue({ kind: 'radical', fine: 'radical', height: 5 });
    const result = checkTeacherVariant(task(), { a: '6' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const warning = result.warnings.find((w) => w.kind === 'heavier-answer');
    expect(warning).toBeDefined();
    if (!warning || warning.kind !== 'heavier-answer') return;
    expect(warning.answer.definitions?.blocks[0].rows[0].tex).toBe('q_0=6');
    expect(warning.original.definitions?.blocks[0].rows[0].tex).toBe('q_0=4');
    expect(
      teacherVariantWarningParts(warning)
        .filter((p) => typeof p !== 'string')
        .map((p) => p.definitions),
    ).toContain(warning.answer.definitions);
    expect(teacherVariantWarningText(warning)).toContain('q₀=6');
    expect(teacherVariantWarningText(warning)).toContain('q₀=4');
  });

  it('omits the optional field for plain answers', () => {
    vi.mocked(taskSolver.solveTaskWith).mockReturnValue({
      ok: true,
      solution: { question: 'Literal', answerTex: 'd=6', steps: [], cues: [], warnings: [] },
    });
    const result = classVariantFromParams(task(), { a: '5' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variant).not.toHaveProperty('answerDefinitions');
    expect(solveVariant(result.variant)).toEqual({ answerTex: 'd=6' });
  });
});
