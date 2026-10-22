import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { templateScene } from '../../test/scenes';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { exactValue, lengthAnswer } from '../../math/format';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as coordinate from '../coordinate';
import * as coordinates from '../coordinates/publicAdapter';
import * as lettering from '../cueLabels';
import * as dimensions from '../dimensions';
import * as questions from '../question';
import { callsForMethod } from '../refusalProbe.testSupport';
import { solve, solveAmong } from '../solvers';
import { canonicalFaces } from '../solveInputFaces';
import * as views from '../stepViews';
import * as traces from '../traces';
import * as schoolTraces from '../traceSchoolMeasurement';
import type { SolveInput } from '../types';
import { sectionInput } from './prepare.testSupport';
import { stableKey } from '../claim/identity';
import type { CompetitionPool } from '../claim/competition';
import { prepareSection } from './prepare';
import { sectionOutcome } from './publicAdapter';
import { SECTION_AREA_PLANNERS } from './registry';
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
    expect(result.diagnostics).toEqual({
      kind: 'semantic-proof',
      proof: native.proof,
      blocks: native.rendered.diagnostics,
      names: native.rendered.names,
      snapshot: native.snapshot,
      derivation: native.derivation,
    });
    expect(native.derivation.gaps).toEqual([]);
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

  it.each(
    (['ru', 'en'] as const).flatMap((locale) => [PLAIN_SCALE, unitScale('cm'), SYMBOL_SCALE].map((scale) => [locale, scale] as const)),
  )(
    'publishes an offline-reviewed candidate exactly as the public solver answers it in %s with scale %j',
    (locale, scale) => {
      setAppLocale(locale);
      const task = LIBRARY.find((entry) => entry.id === 'supplement1-box-a1d1k')!;
      const source = { ...libraryInput(task).input, method: 'synthetic' as const, scale };
      // The public solver canonicalizes the face order before any method sees the input; a review does the same.
      const prepared = prepareSection(canonicalFaces(source), 'section', SECTION_AREA_PLANNERS);
      if (prepared.status !== 'ready') throw Error(prepared.status);
      let pool: CompetitionPool | undefined;
      const outcome = sections.solvePreparedSection(prepared, { observeCandidates: (observed) => (pool = observed) });
      if (outcome.status !== 'proved') throw Error(outcome.status);
      const winner = pool!.candidates.find(
        (candidate) => candidate.plan.id === outcome.planId && stableKey(candidate.proof.root) === stableKey(outcome.proof.root),
      )!;
      const view = vi.spyOn(views, 'withStepViews');
      const offline = (winner.finalize!() as { publish: () => Parameters<typeof expect>[0] }).publish();
      expect(view).toHaveBeenCalledTimes(1);
      const published = solve('section', source);
      if (!published.ok) throw Error(published.error);
      expect(offline).toEqual(published.solution);
    },
    120_000,
  );

  it.each((['ru', 'en'] as const).flatMap((locale) => ['1/3', '1', 'sqrt(2)'].map((scale) => [locale, scale] as const)))(
    'keeps native box properties beside complete section formulas in %s at scale %s',
    (locale, scale) => {
      setAppLocale(locale);
      const task = LIBRARY.find((entry) => entry.id === 'supplement1-box-a1d1k')!;
      const scaled = {
        ...task,
        template: {
          ...task.template,
          params: Object.fromEntries(
            Object.entries(task.template.params).map(([key, value]) => [
              key,
              ['a', 'b', 'c'].includes(key) ? `(${value})*(${scale})` : value,
            ]),
          ),
        },
      };
      const result = solve('section', { ...libraryInput(scaled).input, method: 'synthetic' });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) throw Error(result.error);
      // The section is a rectangle: 3 times the hypotenuse of the independent 3-4-5 triangle.
      expect(result.solution.answerTex).toBe(`S = ${lengthAnswer(exactValue(parseExact(`15*(${scale})^2`)))}`);
      for (const step of result.solution.steps) {
        expect(step.lines.length, step.title).toBeGreaterThan(0);
        expect(
          step.lines.reduce((count, line) => count + line.split('\\\\').length, 0),
          step.title,
        ).toBeLessThanOrEqual(9);
        expect(step.note!.length, step.title).toBeLessThanOrEqual(340);
        expect(step.cues.length, step.title).toBeGreaterThan(0);
      }
      if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked geometric evidence');
      expect(result.diagnostics.proof.applications.some((app) => app.rule === 'definition.box')).toBe(true);
      expect(new Set(Object.values(result.diagnostics.blocks).flat()).size).toBe(result.diagnostics.proof.applications.length);
    },
  );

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
    expect(callsForMethod(searched, 'synthetic')).toHaveLength(0);
    activation.enabled = true;
    expect(solve('section-kind', { ...input, slots: { ...input.slots } }).ok).toBe(false);
    expect(callsForMethod(searched, 'synthetic')).toHaveLength(1);
  });
});
