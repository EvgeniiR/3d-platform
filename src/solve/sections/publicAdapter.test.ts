import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { templateScene } from '../../test/scenes';
import { SYMBOL_SCALE } from '../../math/dimension';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as coordinate from '../coordinate';
import * as coordinates from '../coordinates/publicAdapter';
import * as lettering from '../cueLabels';
import * as dimensions from '../dimensions';
import * as questions from '../question';
import { callsForMethod } from '../refusalProbe.testSupport';
import { solve, solveAmong } from '../solvers';
import * as views from '../stepViews';
import * as traces from '../traces';
import * as schoolTraces from '../traceSchoolMeasurement';
import type { SolveInput } from '../types';
import { sectionInput } from './prepare.testSupport';
import { sectionOutcome } from './publicAdapter';
import * as sections from './solve';

const activation = vi.hoisted(() => ({ enabled: false, production: true }));
vi.mock('./publicAdapter', async (original) => {
  const actual = await original<typeof import('./publicAdapter')>();
  activation.production = actual.SECTION_ACTIVATION_ENABLED;
  return {
    ...actual,
    sectionOutcome: (kind: Parameters<typeof actual.sectionOutcome>[0], input: SolveInput) =>
      actual.sectionOutcome(kind, input, activation.enabled),
  };
});
beforeEach(() => {
  activation.enabled = true;
});
afterEach(() => {
  activation.enabled = activation.production;
  vi.restoreAllMocks();
  setAppLocale('ru');
});
const input = (): SolveInput => ({ ...sectionInput(), method: 'synthetic', chapter: 'perpendicularity' });
const stats = { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0, pruned: [], caps: [] };

describe('prepared geometric section public boundary', () => {
  it('is active in production, and a closed gate refuses without searching', () => {
    expect(activation.production).toBe(true);
    activation.enabled = false;
    const searched = vi.spyOn(sections, 'solvePreparedSection');
    expect(solve('section', input()).ok).toBe(false);
    // The refusal probes the trace method for its advice, and that method searches sections too; the geometric one never does.
    expect(callsForMethod(searched, 'synthetic')).toHaveLength(0);
  });

  it('carries a real searched proof through one shared finish with its names, order and scale', () => {
    const scene = sectionInput().scene!;
    scene.points.find((p) => p.id === 'K')!.name = 'Teacher point';
    const assembled = assembleSolveInput({
      scene,
      taskKind: 'section',
      slots: { target: ['figure'], plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } },
    });
    const source = { ...assembled, faces: [...assembled.faces!].reverse(), method: 'synthetic' as const, scale: SYMBOL_SCALE };
    const searched = vi.spyOn(sections, 'solvePreparedSection');
    const view = vi.spyOn(views, 'withStepViews');
    const question = vi.spyOn(questions, 'solutionQuestion');
    const scaled = vi.spyOn(dimensions, 'applyMeasureScale');
    const letter = vi.spyOn(lettering, 'letterBuiltPoints');
    const coordinateSolver = vi.spyOn(coordinate, 'solveCoordinate');
    const traceSolver = vi.spyOn(traces, 'solveTraces');
    const result = solve('section', source);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    const native = searched.mock.results[0].value as sections.SectionOutcome;
    if (native.status !== 'proved') throw Error(native.status);
    expect(result.diagnostics).toEqual({ kind: 'semantic-proof', proof: native.proof, blocks: native.rendered.diagnostics });
    expect(result.diagnostics && 'proof' in result.diagnostics && result.diagnostics.proof).toBe(native.proof);
    expect(new Set(Object.values(native.rendered.diagnostics).flat())).toEqual(new Set(native.proof.applications.map((app) => app.id)));
    expect(result.solution.method).toBe('synthetic');
    expect(result.solution.answerTex).toContain('26\\sqrt{3}');
    expect(result.solution.answerTex).toContain('a^{2}');
    expect(result.solution.question).toContain('Teacher point');
    expect(Object.values(native.rendered.names)).toContain('Teacher point');
    expect(result.solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(result.solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
    // The public finish names the corners of the section like every other method does, so the letters differ from the raw proof's; the structure does not.
    const shared = result.solution.steps.filter((step) => native.rendered.diagnostics[step.id]);
    expect(shared.map((step) => [step.id, step.defines === undefined, step.definedPoints?.length, step.dependsOn])).toEqual(
      native.solution.steps.map((step) => [step.id, step.defines === undefined, step.definedPoints?.length, step.dependsOn]),
    );
    for (const spy of [searched, view, question, scaled]) expect(spy).toHaveBeenCalledTimes(1);
    expect(solve('section', { ...source })).toEqual(result);
    expect(searched).toHaveBeenCalledTimes(1);
    for (const spy of [letter, coordinateSolver, traceSolver]) expect(spy).not.toHaveBeenCalled();
  }, 120_000);

  it('never calls segments of one line parallel, in any section task of the book', () => {
    const point = '[A-Z](?:_\\{\\d+\\})?';
    const pair = new RegExp(`(?<![A-Za-z\\\\])(${point})(${point})\\\\parallel (${point})(${point})(?![A-Za-z_])`, 'g');
    const offenders: string[] = [];
    let swept = 0;
    for (const task of LIBRARY.filter((entry) => entry.kind === 'section' || entry.kind === 'section-kind')) {
      const loaded = libraryInput(task).input;
      const result = solve(task.kind, { ...loaded, slots: { ...loaded.slots }, method: 'synthetic', scale: null });
      if (!result.ok) continue;
      swept += 1;
      for (const step of result.solution.steps)
        for (const row of step.lines)
          for (const [, a, b, c, d] of row.matchAll(pair))
            if ([a, b].some((id) => [c, d].includes(id))) offenders.push(`${task.id} / ${step.title}: ${row}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
    expect(swept).toBeGreaterThan(30);
    // The parallel-section task whose proof carries directed ratios along one line: the rows state incidence instead.
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-pyramid-parallel-ak-bk')!;
    const loaded = libraryInput(task).input;
    const rows = solve(task.kind, { ...loaded, slots: { ...loaded.slots }, method: 'synthetic', scale: null });
    if (!rows.ok) throw Error(rows.error);
    const printed = rows.solution.steps.flatMap((step) => step.lines);
    expect(printed).toContain('P_{1}\\in (SB),\\quad SP_{1}=\\dfrac{1}{3}\\,SB');
    expect(printed.some((row) => /BK\\parallel BK|SP(?:_\{1\})?\\parallel SB|P(?:_\{1\})?B\\parallel SB/.test(row))).toBe(false);
  }, 240_000);

  it.each([
    { status: 'invalid-input', reason: 'geometry' },
    ...(['closure-exhausted', 'budget', 'pruned', 'presentation'] as const).map((reason) => ({
      status: 'not-found' as const,
      reason,
      attempts: [],
      stats,
    })),
  ] satisfies sections.SectionOutcome[])('owns an admitted $status/$reason refusal without another argument', (failure) => {
    const searched = vi.spyOn(sections, 'solvePreparedSection').mockReturnValue(failure);
    const coordinateSolver = vi.spyOn(coordinate, 'solveCoordinate');
    const traceSolver = vi.spyOn(traces, 'solveTraces');
    const result = solve('section', input());
    expect(result.ok).toBe(false);
    if (result.ok) throw Error('Expected refusal');
    expect(result.error).toContain('точное школьное доказательство');
    expect(result.error).not.toMatch(/budget|replay|presentation|closure/);
    expect(result).not.toHaveProperty('diagnostics');
    // The refusal advises other methods, so it probes them; the refused method searches once and is never rescued.
    expect(callsForMethod(searched, 'synthetic')).toHaveLength(1);
    for (const spy of [coordinateSolver, traceSolver]) expect(callsForMethod(spy, 'synthetic')).toHaveLength(0);
  });

  it('refuses unsupported saved routes and sources with localized, availability-aware explanations', () => {
    const searched = vi.spyOn(sections, 'solvePreparedSection');
    const routed = solve('section', { ...input(), route: { kind: 'traces', sections: [] } });
    expect(!routed.ok && routed.error).toContain('сохранённому построению');
    setAppLocale('en');
    const outside = solveAmong('section', { ...input(), scene: undefined }, []);
    expect(outside.ok).toBe(false);
    if (outside.ok) throw Error('Expected refusal');
    expect(outside.error).not.toMatch(/[А-Яа-яЁё]|framework|closure/);
    expect(outside.error).toContain('No other method');
    expect(callsForMethod(searched, 'synthetic')).toHaveLength(0);
  });

  it('leaves coordinate, trace, other kinds and missing fields at their existing boundaries', () => {
    vi.spyOn(schoolTraces, 'schoolTraceMeasurement').mockReturnValue(null);
    const searched = vi.spyOn(sections, 'solvePreparedSection');
    const coordinateSolver = vi
      .spyOn(coordinates, 'coordinateSectionOutcome')
      .mockImplementation((_kind, source) => (source.method === 'coordinate' ? { ok: false, error: 'Coordinate fixture' } : null));
    const traceSolver = vi.spyOn(traces, 'solveTraces').mockReturnValue({ ok: false, error: 'Trace fixture' });
    expect(solve('section', { ...input(), method: 'coordinate' })).toEqual({
      ok: false,
      error: 'Coordinate fixture',
      search: { status: 'unavailable', family: 'coordinate', outcome: 'legacy-computation', reason: 'typed-preflight-not-retained' },
    });
    expect(solve('section', { ...input(), method: 'traces' })).toEqual({
      ok: false,
      error: 'Trace fixture',
      search: { status: 'not-searched', family: 'traces', outcome: 'deterministic-construction' },
    });
    expect(sectionOutcome('segment-length', input())).toBeNull();
    expect(sectionOutcome('section', { ...input(), method: 'volume' })).toBeNull();
    expect(coordinateSolver).toHaveBeenCalledTimes(2);
    expect(traceSolver).toHaveBeenCalledTimes(1);
    expect(solve('section', { ...input(), slots: { plane: [] } }).ok).toBe(false);
    // The refusal advises other methods, so it probes them; the refused geometric method itself neither searches nor falls back.
    expect(searched).not.toHaveBeenCalled();
    for (const spy of [coordinateSolver, traceSolver]) expect(callsForMethod(spy, 'synthetic')).toHaveLength(0);
  });
});

describe('enabled native classification public boundary', () => {
  it('finishes a real typed classification once and keeps the label dimensionless', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    scene.points.find((p) => p.id === 'A')!.name = 'Teacher A';
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { target: ['figure'], plane: ['C', 'A1', 'A'] } }),
      method: 'synthetic' as const,
      scale: SYMBOL_SCALE,
    };
    const searched = vi.spyOn(sections, 'solvePreparedSection');
    const coordinateSolver = vi.spyOn(coordinate, 'solveCoordinate');
    const result = solve('section-kind', input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerText).toContain('квадрат');
    expect(result.solution.answerText).toContain('Teacher A');
    expect(result.solution.answerTex).toBeTruthy();
    expect(result.solution.answerTex).not.toContain('a^{2}');
    expect(result.solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(result.solution.steps.some((step) => step.id === 'scale-restore')).toBe(false);
    expect(result.solution.cues.some((cue) => cue.kind === 'polygon')).toBe(true);
    expect(searched).toHaveBeenCalledTimes(1);
    expect(coordinateSolver).not.toHaveBeenCalled();
    expect(result.diagnostics?.kind).toBe('semantic-proof');
  }, 120_000);
  it('refuses a classification without searching while the gate is closed, and owns unsupported cases when it is open', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { target: ['figure'], plane: ['B', 'D', 'A1'] } }),
      method: 'synthetic' as const,
    };
    activation.enabled = false;
    const searched = vi.spyOn(sections, 'solvePreparedSection');
    expect(solve('section-kind', input).ok).toBe(false);
    expect(searched).not.toHaveBeenCalled();
    activation.enabled = true;
    expect(solve('section-kind', { ...input, slots: { ...input.slots } }).ok).toBe(false);
    expect(searched).toHaveBeenCalledTimes(1);
  });
});
