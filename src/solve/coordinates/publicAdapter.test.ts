import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radFromInt } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as legacy from '../coordinate';
import * as context from '../coordinateSections';
import * as views from '../stepViews';
import * as questions from '../question';
import * as scale from '../dimensions';
import * as lettering from '../cueLabels';
import * as school from '../school';
import * as sections from './sections';
import * as replay from './replay';
import { planCoordinate } from './plan';
import { prepareCoordinate } from './sources';
import { planeOfSlot } from '../givenPlane';
import { solve } from '../solvers';
import type { SolveInput } from '../types';
import { coordinateSectionOutcome } from './publicAdapter';

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./publicAdapter', async (original) => {
  const actual = await original<typeof import('./publicAdapter')>();
  activation.production = actual.COORDINATE_SECTION_ACTIVATION_ENABLED;
  return {
    ...actual,
    coordinateSectionOutcome: (kind: Parameters<typeof actual.coordinateSectionOutcome>[0], input: SolveInput) =>
      actual.coordinateSectionOutcome(kind, input, activation.enabled),
  };
});
beforeEach(() => {
  activation.enabled = true;
});
afterEach(() => {
  activation.enabled = activation.production;
  vi.restoreAllMocks();
});
function input(): SolveInput {
  return {
    ...assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '12' }),
      slots: { plane: ['A', 'C', 'A1'] },
      taskKind: 'section',
    }),
    method: 'coordinate',
  };
}
let cached: ReturnType<typeof sections.renderCoordinateSection> | undefined;
function rendered() {
  if (cached) return cached;
  const source = input(),
    given = planeOfSlot(source, 'plane');
  if (typeof given === 'string') throw Error(given);
  const prepared = prepareCoordinate(source, { kind: 'section', given });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const planned = planCoordinate(prepared.source);
  if (planned.status !== 'complete') throw Error(planned.status);
  const checked = replay.replayCoordinate(prepared.source, planned.candidates[0]);
  if (checked.status !== 'ok') throw Error(checked.reason);
  cached = sections.renderCoordinateSection(checked.proof, SYMBOL_SCALE);
  return cached;
}

describe('coordinate section public seam', () => {
  it('keeps production activation enabled and the injected disabled path on existing dispatch', () => {
    expect(activation.production).toBe(true);
    activation.enabled = false;
    const native = vi.spyOn(sections, 'solveCoordinateSection');
    const old = vi.spyOn(legacy, 'solveCoordinate').mockReturnValue({ ok: false, error: 'Legacy fixture' });
    expect(solve('section', input())).toEqual({ ok: false, error: 'Legacy fixture' });
    expect(native).not.toHaveBeenCalled();
    expect(old).toHaveBeenCalledTimes(1);
  });

  it('permits legacy only when the native adapter places the request outside its slice', () => {
    const native = vi.spyOn(sections, 'solveCoordinateSection').mockImplementation((source) => {
      const given = planeOfSlot(source, 'plane');
      if (typeof given === 'string') throw Error(given);
      const prepared = prepareCoordinate(source, { kind: 'section', given });
      if (prepared.status !== 'outside-slice') throw Error(`Unexpected admission: ${prepared.status}`);
      return prepared;
    });
    const old = vi.spyOn(legacy, 'solveCoordinate').mockReturnValue({ ok: false, error: 'Outside fixture' });
    const source = input();
    expect(solve('section', { ...source, targets: { section: 'sphere' } })).toEqual({ ok: false, error: 'Outside fixture' });
    expect(native).toHaveBeenCalledTimes(1);
    expect(old).toHaveBeenCalledTimes(1);
    expect(old.mock.calls[0][1].targets?.section).toBe('sphere');
  });

  it.each(['refused', 'unsupported', 'bounded', 'invalid', 'render-error'] as const)(
    'terminates an admitted %s without legacy rescue',
    (status) => {
      const f = rendered();
      const failures: Record<typeof status, sections.CoordinateSectionOutcome> = {
        refused: { status: 'refused', reason: 'source' },
        unsupported: { status: 'unsupported', reason: 'arithmetic' },
        bounded: { status: 'bounded', candidates: [], cap: 'applications', usage: f.proof.usage },
        invalid: { status: 'invalid', reason: 'target' },
        'render-error': { status: 'render-error', reason: 'presentation', proof: f.proof, error: 'Private rendering detail' },
      };
      const native = vi.spyOn(sections, 'solveCoordinateSection').mockReturnValue(failures[status]);
      const old = vi.spyOn(legacy, 'solveCoordinate');
      const source = input(),
        result = solve('section', source);
      expect(result.ok).toBe(false);
      if (result.ok) throw Error('Expected refusal');
      expect(result.error).toContain('координатное решение сечения');
      expect(result.error).not.toMatch(/Private|budget|applications|replay/);
      expect(result).not.toHaveProperty('diagnostics');
      expect(solve('section', { ...source })).toEqual(result);
      expect(native).toHaveBeenCalledTimes(1);
      expect(old).not.toHaveBeenCalled();
    },
  );

  it('preserves the checked tag, authored names and contextual bodies through a single global finish', () => {
    const f = rendered(),
      native = vi.spyOn(sections, 'solveCoordinateSection').mockReturnValue({ status: 'proved', finish: 'semantic-proof', ...f });
    const replayed = vi.spyOn(replay, 'replayCoordinate');
    const old = vi.spyOn(legacy, 'solveCoordinate'),
      letter = vi.spyOn(lettering, 'letterBuiltPoints');
    const view = vi.spyOn(views, 'withStepViews'),
      question = vi.spyOn(questions, 'solutionQuestion'),
      scaled = vi.spyOn(scale, 'applyMeasureScale');
    const contextReader = vi.spyOn(context, 'otherSections');
    const source = {
      ...input(),
      scale: SYMBOL_SCALE,
      bodies: [
        { id: 'sphere', label: 'Teacher sphere', geometry: { kind: 'sphere' as const, center: v3int(0, 0, 0), radiusSq: radFromInt(1) } },
      ],
    };
    const result = solve('section', source);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.diagnostics).toBe(f.diagnostics);
    expect(result.diagnostics?.kind).toBe('coordinate-proof');
    expect(result.solution.cues.some((cue) => cue.kind === 'circle' && cue.color === 'aux')).toBe(true);
    expect(result.solution.cues.some((cue) => cue.kind === 'plane')).toBe(true);
    expect(result.solution.cues.some((cue) => cue.kind === 'polygon' && cue.color === 'result' && cue.filled)).toBe(true);
    expect(result.solution.answerTex).toContain('a^{2}');
    expect(result.solution.steps.filter((s) => s.id === 'scale-normalization')).toHaveLength(1);
    expect(result.solution.steps.filter((s) => s.id === 'scale-restore')).toHaveLength(1);
    expect(
      result.solution.steps.filter((s) => f.rendered.diagnostics[s.id]).map((s) => [s.id, s.defines, s.definedPoints, s.dependsOn]),
    ).toEqual(f.solution.steps.map((s) => [s.id, s.defines, s.definedPoints, s.dependsOn]));
    expect(native.mock.calls[0][0].scale).toBe(SYMBOL_SCALE);
    for (const spy of [native, view, question, scaled, contextReader]) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of [old, letter, replayed]) expect(spy).not.toHaveBeenCalled();
  });

  it('retains context warnings without invoking a legacy section head', () => {
    const f = rendered();
    vi.spyOn(sections, 'solveCoordinateSection').mockReturnValue({ status: 'proved', finish: 'semantic-proof', ...f });
    vi.spyOn(context, 'otherSections').mockReturnValue({ cues: [], warnings: ['Context fixture warning'] });
    const old = vi.spyOn(legacy, 'solveCoordinate');
    const result = solve('section', input());
    expect(result.ok && result.solution.warnings).toContain('Context fixture warning');
    expect(old).not.toHaveBeenCalled();
  });

  it('leaves missing fields, other coordinate kinds and other methods on their original paths', () => {
    const native = vi.spyOn(sections, 'solveCoordinateSection');
    expect(solve('section', { ...input(), slots: { plane: [] } }).ok).toBe(false);
    expect(coordinateSectionOutcome('section-kind', input())).toBeNull();
    expect(coordinateSectionOutcome('section', { ...input(), method: 'synthetic' })).toBeNull();
    expect(coordinateSectionOutcome('section', { ...input(), method: 'traces' })).toBeNull();
    const old = vi.spyOn(legacy, 'solveCoordinate').mockReturnValue({ ok: false, error: 'Other kind fixture' });
    const source = input();
    const [a, b] = source.slots.plane;
    expect(solve('segment-length', { ...source, slots: { segment: [a, b] } })).toEqual({ ok: false, error: 'Other kind fixture' });
    expect(old).toHaveBeenCalledTimes(1);
    const synthetic = vi.spyOn(school, 'solveSchool').mockReturnValue({ ok: false, error: 'School fixture' });
    expect(solve('section', { ...source, method: 'synthetic' })).toEqual({ ok: false, error: 'School fixture' });
    expect(synthetic).toHaveBeenCalledTimes(1);
    expect(native).not.toHaveBeenCalled();
  });

  it.each([
    { checked: true, schoolSteps: 30, allowed: true },
    { checked: false, schoolSteps: 12, allowed: true },
    { checked: false, schoolSteps: 13, allowed: false },
  ])('preserves school support at the checked/legacy boundary: $checked, $schoolSteps', ({ checked, schoolSteps, allowed }) => {
    const f = rendered();
    activation.enabled = checked;
    const native = vi.spyOn(sections, 'solveCoordinateSection').mockReturnValue({ status: 'proved', finish: 'semantic-proof', ...f });
    const old = vi.spyOn(legacy, 'solveCoordinate').mockReturnValue({ ok: true, solution: f.solution });
    const geometric = vi.spyOn(school, 'solveSchool').mockReturnValue({
      ok: true,
      solution: {
        ...f.solution,
        method: 'synthetic',
        steps: Array.from({ length: schoolSteps }, (_, index) => ({ ...f.solution.steps[0], id: `school-${index}`, dependsOn: [] })),
      },
    });
    const result = solve('section', { ...input(), method: 'synthetic' });
    expect(result.ok).toBe(allowed);
    if (result.ok) expect(result.solution.steps).toHaveLength(schoolSteps);
    else expect(result.error).toContain('намного длиннее координатно-векторного');
    expect(geometric).toHaveBeenCalledTimes(1);
    expect(native).toHaveBeenCalledTimes(checked ? 1 : 0);
    expect(old).toHaveBeenCalledTimes(checked ? 0 : 1);
  });
});
