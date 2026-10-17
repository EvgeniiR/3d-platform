import { describe, expect, it, vi } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE, dimensionalEquationTex, unitScale } from '../math/dimension';
import { packAnswerDefinitions } from './answerDefinitions';
import { applyMeasureScale } from './dimensions';
import { memoized } from './solveMemo';
import type { Solution, SolveInput } from './types';

function fixture(): Solution {
  const answerTex = 'S=\\sqrt{Q}';
  return {
    method: 'coordinate',
    question: 'Area',
    answerTex,
    warnings: [],
    cues: [],
    steps: [{ id: 'retained', title: 'Retained calculation', lines: ['Q=2+\\sqrt{3}'], note: 'The exact numeric coefficient.', cues: [] }],
    answerDefinitions: packAnswerDefinitions({
      roots: ['Q'],
      unscaledAnswerTex: answerTex,
      rows: [{ id: 'Q-row', symbol: 'Q', uses: [], tex: 'Q=2+\\sqrt{3}', profile: { physicalRows: 1, maxSummands: 2 } }],
    }),
  };
}

describe('answer definitions at the common dimension finisher', () => {
  it('retains the exact plain solution object and unchanged dimension-zero definitions', () => {
    const solution = fixture();
    expect(applyMeasureScale(solution, 'section', PLAIN_SCALE)).toBe(solution);
    for (const scale of [unitScale('cm'), SYMBOL_SCALE]) {
      const result = applyMeasureScale(solution, 'segment-ratio', scale);
      expect(result.answerTex).toBe(solution.answerTex);
      expect(result.answerDefinitions).toBe(solution.answerDefinitions);
      expect(result.answerDefinitions!.scale).toBeNull();
    }
  });
  it('scales only the final answer and returns a new immutable-data wrapper for each dimension', () => {
    const solution = fixture(),
      before = JSON.stringify(solution);
    for (const [kind, power] of [
      ['segment-length', 1],
      ['triangle-area', 2],
      ['tetrahedron-volume', 3],
    ] as const)
      for (const scale of [unitScale('cm'), SYMBOL_SCALE]) {
        const result = applyMeasureScale(solution, kind, scale);
        expect(result.answerTex).toBe(dimensionalEquationTex(solution.answerTex, power, scale));
        expect(result.answerDefinitions).not.toBe(solution.answerDefinitions);
        expect(result.answerDefinitions).toMatchObject({ unscaledAnswerTex: solution.answerTex, scale: { measure: scale, power } });
        expect(result.answerDefinitions!.blocks).toBe(solution.answerDefinitions!.blocks);
        expect(result.steps.filter((s) => s.id === 'scale-restore')).toHaveLength(scale.kind === 'symbol' ? 1 : 0);
      }
    expect(JSON.stringify(solution)).toBe(before);
  });
  it('finishes repeated memoized outcomes without mutating or recomputing the diagnostic', () => {
    const input: SolveInput = { slots: {} };
    const retained = Object.freeze({ solution: fixture(), diagnostics: Object.freeze({ identity: 'mock-retained-proof' }) });
    const compute = vi.fn(() => retained);
    const results = [unitScale('cm'), unitScale('m'), unitScale('cm')].map((scale) => {
      const cached = memoized('answer-definition-finisher-test', 'section', { ...input, scale }, compute);
      return { solution: applyMeasureScale(cached.solution, 'section', scale), diagnostics: cached.diagnostics };
    });
    expect(compute).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.diagnostics === retained.diagnostics)).toBe(true);
    expect(results[0].solution.answerTex).toBe(results[2].solution.answerTex);
    expect(results[0].solution.answerDefinitions).not.toBe(results[2].solution.answerDefinitions);
    expect(retained.solution.answerDefinitions!.scale).toBeNull();
  });
  it('preserves alias-free answer bytes and does not attach empty definitions', () => {
    const { answerDefinitions: _definitions, ...solution } = fixture();
    solution.answerTex = 'S = 6\\sqrt{2} \\approx 8,4853';
    for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
      const result = applyMeasureScale(solution, 'section', scale);
      expect(result.answerTex).toBe(dimensionalEquationTex(solution.answerTex, 2, scale));
      expect(result).not.toHaveProperty('answerDefinitions');
    }
  });
});
