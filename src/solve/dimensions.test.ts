import { parseExact } from '../math/parse';
import { segmentLength } from '../model/measures';
import { describe, expect, it, vi } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE, dimensionalEquationTex, unitScale } from '../math/dimension';
import { v3int } from '../math/vec3';
import { packAnswerDefinitions } from './answerDefinitions';
import { applyMeasureScale } from './dimensions';
import { memoized } from './solveMemo';
import type { Cue, Solution, SolveInput } from './types';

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

describe('normalization before proof constructions', () => {
  it('retains source context without previewing grouped constructions or their composite cues', () => {
    const a: Cue = { kind: 'point', at: v3int(0, 0, 0), label: 'A', color: 'a' };
    const b: Cue = { kind: 'point', at: v3int(4, 0, 0), label: 'B', color: 'a' };
    const o: Cue = { kind: 'point', at: v3int(2, 2, 0), label: 'O', color: 'aux' };
    const m: Cue = { kind: 'point', at: v3int(2, 0, 0), label: 'M', color: 'aux' };
    const body: Cue = { kind: 'body', id: 'given-body', color: 'aux' };
    const composite: Cue = { kind: 'segment', from: v3int(2, 2, 0), to: v3int(2, 0, 0), label: 'OM', color: 'aux' };
    const solution: Solution = {
      method: 'synthetic',
      question: 'Distance',
      answerTex: 'd=2',
      warnings: [],
      cues: [o, m, composite],
      steps: [
        { id: 'radius', title: 'Centre and side midpoint', definedPoints: ['O', 'M'], lines: ['OM=2'], cues: [a, o, m, composite, body] },
        { id: 'distance', title: 'Distance', lines: ['d=2'], cues: [a, b, o, m, composite, body] },
      ],
    };
    const result = applyMeasureScale(solution, 'distance-point-plane', SYMBOL_SCALE);
    expect(result.steps[0].cues).toEqual([a, body, b]);
    expect(result.steps[1]).toBe(solution.steps[0]);
    expect(result.steps[2]).toBe(solution.steps[1]);
    expect(result.steps.at(-1)!.cues).toBe(solution.cues);
    expect(solution.steps[0].cues).toEqual([a, o, m, composite, body]);
  });

  it('recognizes legacy singleton declarations and equivalent Unicode labels for direct callers', () => {
    const given: Cue = { kind: 'point', at: v3int(0, 0, 0), label: 'A', color: 'a' };
    const built: Cue = { kind: 'point', at: v3int(1, 0, 0), label: 'P₁', color: 'aux' };
    const solution = fixture();
    solution.steps[0] = { ...solution.steps[0], defines: 'P1', cues: [given, built] };
    expect(applyMeasureScale(solution, 'section', SYMBOL_SCALE).steps[0].cues).toEqual([given]);
    expect(applyMeasureScale(solution, 'section', unitScale('cm')).steps[0].cues).toBe(solution.steps[0].cues);
  });

  it('preserves a first drawing when the solution introduces no points', () => {
    const solution = fixture();
    solution.steps[0].cues = [{ kind: 'segment', from: v3int(0, 0, 0), to: v3int(1, 0, 0), label: 'AB', color: 'a' }];
    expect(applyMeasureScale(solution, 'section', SYMBOL_SCALE).steps[0].cues).toBe(solution.steps[0].cues);
  });

  it('refuses missing source context instead of restoring an unsafe construction preview', () => {
    const solution = fixture();
    solution.steps[0] = { ...solution.steps[0], defines: 'H', cues: [{ kind: 'point', at: v3int(0, 0, 0), label: 'H', color: 'aux' }] };
    expect(() => applyMeasureScale(solution, 'section', SYMBOL_SCALE)).toThrow('requires source point or body cues');
  });
});

describe('proof-bound drawing measurements at the public scale boundary', () => {
  it('formats through the shared exact model formatter and is idempotent', () => {
    const cue: Cue = {
      kind: 'segment',
      from: v3int(0, 0, 0),
      to: v3int(3, 4, 0),
      color: 'a',
      label: 'AB',
      labelKind: 'measurement',
      measurementName: 'AB',
    };
    const solution = { ...fixture(), cues: [cue], steps: [{ ...fixture().steps[0], cues: [cue] }] };
    for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
      const finished = applyMeasureScale(solution, 'segment-ratio', scale);
      const displayed = finished.cues[0];
      expect(displayed.kind).toBe('segment');
      if (displayed.kind === 'segment') expect(displayed.label).toBe(`AB = ${segmentLength(cue.from, cue.to, scale, 'exact')}`);
      const again = applyMeasureScale(finished, 'segment-ratio', scale);
      expect(again.cues).toBe(finished.cues);
    }
  });
  it('retains only the mathematical name when an exact length has no supported readable form', () => {
    const cue: Cue = {
      kind: 'segment',
      from: v3int(0, 0, 0),
      to: { x: parseExact('sqrt(2)'), y: parseExact('1+sqrt(3)'), z: parseExact('0') },
      color: 'a',
      label: 'AB',
      labelKind: 'measurement',
      measurementName: 'AB',
    };
    const solution = { ...fixture(), cues: [cue] };
    const result = applyMeasureScale(solution, 'segment-ratio', PLAIN_SCALE);
    if (result.cues[0].kind === 'segment') expect(result.cues[0].label).toBe('AB');
    expect(result.cues[0]).toMatchObject({ measurementName: 'AB' });
    if (result.cues[0].kind === 'segment') expect(result.cues[0].labelKind).toBeUndefined();
    expect(applyMeasureScale(result, 'segment-ratio', PLAIN_SCALE)).toBe(result);
  });
});
