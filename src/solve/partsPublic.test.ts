import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { referencePartInput, fixedPartProof } from './parts/testSupport';
import { createPartRenderPolicy } from './parts/renderPolicy';
import { renderPartSolution } from './parts/templates';
import { PART_RULES } from './parts/registry';
import * as family from './parts/solve';
import * as preparation from './parts/prepare';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import * as search from './claim/search';
import type { SearchStats } from './claim/types';
import * as school from './school';
import * as coordinate from './coordinate';
import * as lettering from './cueLabels';
import { solve, solveAmong } from './solvers';
import { getMethodOptions } from './methods';
import { partsOutcome, supportsPartVolume } from './partsPublic';
import { applyMeasureScale } from './dimensions';
import { packAnswerDefinitions } from './answerDefinitions';
import type { SolveInput, TaskKind } from './types';

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./partsPublic', async (original) => {
  const actual = await original<typeof import('./partsPublic')>();
  activation.production = actual.PARTS_ACTIVATION_ENABLED;
  return { ...actual, partsOutcome: (kind: TaskKind, input: SolveInput) => actual.partsOutcome(kind, input, activation.enabled) };
});
type PublicPartKind = 'volume-ratio' | 'solid-volume';
const stats: SearchStats = {
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  pruned: [],
  caps: [],
};
function input(kind: PublicPartKind): SolveInput {
  const source = referencePartInput(
    'parts-box',
    kind === 'volume-ratio' ? { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'W' } : { kind: 'solid-volume', body: 'H' },
  );
  const slots = Object.fromEntries(Object.entries(source.targetSlots!).map(([key, id]) => [key, [id]]));
  return { ...assembleSolveInput({ scene: source.scene!, taskKind: kind, slots }), method: 'synthetic' };
}
const certificates = new Map<string, Extract<family.PartOutcome, { status: 'proved' }>>();
/** Short explicit certificates test the public seam; no private matrix or common search runs. */
function certificate(kind: PublicPartKind, source = input(kind)): Extract<family.PartOutcome, { status: 'proved' }> {
  const key = JSON.stringify([kind, source.targetSlots]);
  const cached = certificates.get(key);
  if (cached) return cached;
  const privateKind = kind === 'volume-ratio' ? 'solid-volume-ratio' : kind;
  const fixed = fixedPartProof(source, privateKind);
  const rendered = renderPartSolution(
    fixed.snapshot,
    fixed.proof,
    PART_RULES,
    fixed.task.question,
    createPartRenderPolicy([fixed.snapshot]),
  );
  const root = fixed.proof.applications.find((app) => app.id === fixed.proof.root.app)!.outputs[fixed.proof.root.output];
  const value = family.requestedPartValue(fixed.task.question, root);
  if (!value) throw Error('Missing requested selected-volume root');
  const result: Extract<family.PartOutcome, { status: 'proved' }> = {
    ...fixed,
    status: 'proved',
    finish: 'semantic-proof',
    solution: rendered.solution,
    rendered: rendered.rendered,
    renderPlan: rendered.plan,
    planId: fixed.recipe.id,
    value,
    attempts: [],
    stats,
    search: 'bounded',
    proofBlocks: rendered.plan.blocks.length,
    visibleSteps: rendered.solution.steps.length,
  };
  certificates.set(key, result);
  return result;
}
function spies() {
  return {
    prepare: vi.spyOn(preparation, 'preparePartVolume'),
    family: vi.spyOn(family, 'solvePreparedPartVolume'),
    school: vi.spyOn(school, 'solveSchool'),
    coordinate: vi.spyOn(coordinate, 'solveCoordinate'),
  };
}
beforeEach(() => {
  activation.enabled = true;
  vi.spyOn(search, 'search').mockImplementation(() => {
    throw Error('Public parts tests must not run graph search');
  });
});
afterEach(() => {
  activation.enabled = activation.production;
  vi.restoreAllMocks();
});

describe('disabled public parts dispatch', () => {
  it('returns the identity quotient for equal selected targets with one unambiguous body cue', () => {
    const source = input('volume-ratio');
    const same = { ...source, targetSlots: { numerator: source.targetSlots!.numerator, denominator: source.targetSlots!.numerator } };
    const checked = certificate('volume-ratio', same),
      s = spies();
    s.family.mockReturnValue(checked);
    const result = solve('volume-ratio', same);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toMatch(/=1$/);
    expect(result.solution.cues.filter((cue) => cue.kind === 'body')).toEqual([
      { kind: 'body', id: same.targetSlots.numerator, color: 'result' },
    ]);
    expect(s.school).not.toHaveBeenCalled();
  });
  it('keeps ratio activation false and leaves existing selected-volume dispatch intact while disabled', () => {
    expect(activation.production).toBe(false);
    activation.enabled = false;
    const s = spies();
    s.school.mockReturnValue({ ok: false, error: 'Legacy selected-volume fixture' });
    expect(solve('volume-ratio', input('volume-ratio')).ok).toBe(false);
    expect(solve('solid-volume', input('solid-volume'))).toEqual({ ok: false, error: 'Legacy selected-volume fixture' });
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
    expect(s.school).toHaveBeenCalledTimes(1);
  });

  it('preserves native whole-volume and existing coordinate methods when the new family is enabled', () => {
    const s = spies(),
      source = input('solid-volume');
    s.school.mockReturnValue({ ok: false, error: 'Native whole-volume fixture' });
    s.coordinate.mockReturnValue({ ok: false, error: 'Coordinate volume fixture' });
    expect(solve('solid-volume', { ...source, targetSlots: { body: 'figure' }, targets: { 'solid-volume': 'figure' } })).toEqual({
      ok: false,
      error: 'Native whole-volume fixture',
    });
    expect(solve('solid-volume', { ...source, method: 'coordinate' })).toEqual({ ok: false, error: 'Coordinate volume fixture' });
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
    expect(s.school).toHaveBeenCalledTimes(1);
    expect(s.coordinate).toHaveBeenCalledTimes(1);
  });

  it('retains the existing selected-volume argument outside the new family capability', () => {
    const s = spies();
    s.prepare.mockReturnValue({ status: 'outside-framework', reason: 'configuration' });
    s.school.mockReturnValue({ ok: false, error: 'Existing selected-volume argument' });
    expect(solve('solid-volume', input('solid-volume'))).toEqual({ ok: false, error: 'Existing selected-volume argument' });
    expect(s.family).not.toHaveBeenCalled();
    expect(s.school).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported ratio methods and missing role fields before the family', () => {
    const s = spies();
    for (const method of ['coordinate', 'volume', 'traces', undefined] as const) {
      const result = solveAmong('volume-ratio', { ...input('volume-ratio'), method }, []);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(30);
    }
    const source = input('volume-ratio');
    const incomplete: SolveInput['targetSlots'][] = [
      undefined,
      { numerator: source.targetSlots!.numerator },
      { denominator: source.targetSlots!.denominator },
    ];
    for (const targetSlots of incomplete) {
      expect(solve('volume-ratio', { ...source, targetSlots, targets: { 'volume-ratio': source.targetSlots!.numerator } }).ok).toBe(false);
    }
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
    expect(s.school).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it('uses exact family preparation for support and refuses figure-target ratios without selecting hidden bodies', () => {
    const source = input('volume-ratio'),
      s = spies();
    expect(supportsPartVolume('volume-ratio', source)).toBe(true);
    const whole = { ...source, targetSlots: { ...source.targetSlots!, denominator: 'figure' } };
    expect(supportsPartVolume('volume-ratio', whole)).toBe(false);
    expect(solve('volume-ratio', whole).ok).toBe(false);
    expect(whole.targetSlots.denominator).toBe('figure');
    s.prepare.mockReturnValue({ status: 'invalid-input', reason: 'point-mismatch' });
    expect(supportsPartVolume('volume-ratio', source)).toBe(false);
    expect(solve('volume-ratio', source).ok).toBe(false);
    expect(s.family).not.toHaveBeenCalled();
    expect(s.school).not.toHaveBeenCalled();
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)('owns admitted %s refusals without legacy rescue', (reason) => {
    const s = spies();
    s.family.mockReturnValue({ status: 'not-found', reason, attempts: [], stats });
    for (const kind of ['volume-ratio', 'solid-volume'] as const) expect(solve(kind, input(kind)).ok).toBe(false);
    expect(s.family).toHaveBeenCalledTimes(2);
    expect(s.school).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it.each(['volume-ratio', 'solid-volume'] as const)(
    'finishes a checked %s root once, preserving diagnostics and applying only its dimension',
    (kind) => {
      const checked = certificate(kind),
        s = spies();
      s.family.mockReturnValue(checked);
      const letter = vi.spyOn(lettering, 'letterBuiltPoints');
      const source = input(kind),
        result = solve(kind, { ...source, scale: SYMBOL_SCALE });
      if (!result.ok) throw Error(result.error);
      expect(result.diagnostics?.proof).toBe(checked.proof);
      expect(result.diagnostics?.blocks).toBe(checked.rendered.diagnostics);
      expect(result.solution.method).toBe('synthetic');
      expect(s.family).toHaveBeenCalledExactlyOnceWith(expect.anything(), { rules: PART_RULES });
      expect(s.prepare.mock.calls[0][0]).toBe(kind === 'volume-ratio' ? 'solid-volume-ratio' : kind);
      const targets = Object.values(source.targetSlots!);
      expect(result.solution.cues.filter((cue) => cue.kind === 'body').map((cue) => cue.id)).toEqual(targets);
      if (kind === 'volume-ratio') {
        expect(result.solution.steps.map((step) => step.id)).toEqual(checked.solution.steps.map((step) => step.id));
        expect(result.solution.answerTex).toBe(checked.solution.answerTex);
        expect(result.solution.cues.filter((cue) => cue.kind === 'body').map((cue) => cue.color)).toEqual(['a', 'b']);
      } else {
        expect(result.solution.answerTex).toContain('a^{3}');
        expect(result.solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
        expect(result.solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
      }
      expect(letter).not.toHaveBeenCalled();
      expect(s.school).not.toHaveBeenCalled();
      expect(s.coordinate).not.toHaveBeenCalled();
    },
  );

  it('keeps render, replay and defensive post-admission outside results terminal', () => {
    const checked = certificate('volume-ratio'),
      s = spies();
    for (const outcome of [
      { status: 'invalid-input', reason: 'replay', attempts: [], stats },
      { status: 'outside-framework', reason: 'configuration' },
      { ...checked, status: 'render-error', reason: 'presentation', error: 'Fixture presentation failure' },
    ] satisfies family.PartOutcome[]) {
      s.family.mockReturnValue(outcome);
      expect(solve('volume-ratio', input('volume-ratio')).ok).toBe(false);
    }
    expect(s.school).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
    activation.enabled = false;
    const options = getMethodOptions('volume-ratio', input('volume-ratio'));
    expect(options).toHaveLength(4);
    for (const option of options) {
      expect(option.available).toBe(false);
      expect(option.reason?.length).toBeGreaterThan(30);
    }
  });

  it('keeps dimension-zero answer aliases numeric and adds no scale step for ratios', () => {
    const base = certificate('volume-ratio').solution;
    const answerDefinitions = packAnswerDefinitions({
      roots: ['r'],
      unscaledAnswerTex: 'R=r',
      rows: [{ id: 'ratio-r', symbol: 'r', uses: [], tex: 'r=1/24', profile: { physicalRows: 1, maxSummands: 1 } }],
    });
    const solution = { ...base, answerTex: 'R=r', answerDefinitions };
    for (const scale of [SYMBOL_SCALE, { kind: 'unit', unit: 'cm' }] as const) {
      expect(applyMeasureScale(solution, 'volume-ratio', scale)).toBe(solution);
      expect(solution.answerDefinitions.scale).toBeNull();
    }
    expect(partsOutcome('angle-lines', input('volume-ratio'))).toBeNull();
  });
});
