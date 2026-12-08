import { yieldSweep } from '../../test/sweep';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as ordinary from '../claim/ordinaryFamily';
import { replay, searchLimits } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { applyMeasureScale } from '../dimensions';
import { withStepViews } from '../stepViews';
import { prepareSkew } from './prepare';
import { SKEW_RULES } from './registry';
import { auditSkewMethod, skewMethodPolicy } from './methodPolicy';
import { SKEW_RENDER_POLICY } from './renderPolicy';
import { solvePreparedSkew, solveSkew } from './solve';
import * as templates from './templates';
import { VOLUME_IDEA_ID } from '../templates/volumeIntro';
import type { SkewOutcome } from './solve';

const input = () => ({
  ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } }),
  method: 'synthetic' as const,
  chapter: 'perpendicularity' as const,
  scale: SYMBOL_SCALE,
});
function proved(result: SkewOutcome) {
  if (result.status !== 'proved')
    throw new Error(JSON.stringify(result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)));
  return result;
}
function ready() {
  const task = prepareSkew(input());
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return task;
}

describe('standalone skew assembly through the common retained runtime', () => {
  let result: ReturnType<typeof proved>, volume: ReturnType<typeof proved>;
  let diagnostics: ordinary.OrdinaryFamilyDiagnostics;
  beforeAll(async () => {
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    try {
      await yieldSweep();
      result = proved(solveSkew(input(), { rules: SKEW_RULES }));
      const checked = execute.mock.results[0];
      if (checked.type !== 'return') throw Error('The common executor did not return');
      diagnostics = checked.value.ordinary;
      await yieldSweep();
      volume = proved(solveSkew({ ...input(), method: 'volume' }, { rules: SKEW_RULES }));
      expect(execute).toHaveBeenCalledTimes(2);
    } finally {
      execute.mockRestore();
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setAppLocale('ru');
  });

  it('keeps both independently checked methods, shared quotas, exact reading and original authority', () => {
    const task = ready(),
      slots = input().slots;
    const [a, b, c, d] = [...slots.l1, ...slots.l2].map((p) => p.position);
    const normal = vCross(vSub(b, a), vSub(d, c));
    const geometricRoot = result.proof.applications.find(({ id }) => id === result.proof.root.app);
    expect(['distance.lines-plane', 'distance.lines-common-perpendicular']).toContain(geometricRoot?.rule);
    expect(volume.proof.applications.some((app) => app.rule === 'distance.lines-volume' || app.rule === 'distance.from-volume')).toBe(true);
    const limits = searchLimits({ proposals: ordinary.ORDINARY_WORK });
    const work = ['proposals', 'combinations', 'expansions', 'goals', 'facts', 'applications'] as const;
    for (const checked of [result, volume]) {
      expect(radEq(checked.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
      expect(checked.finish).toBe('semantic-proof');
      const [owner, ...rivals] = checked.attempts;
      expect(owner.id).toBe(task.ordinary.owner);
      expect(owner.allocatedLimits).toEqual(limits);
      expect(checked.attempts.some(({ found }) => found.status === 'proved')).toBe(true);
      expect(rivals.every(({ id }) => id.startsWith(`${task.ordinary.owner}.`))).toBe(true);
      expect(new Set(checked.attempts.map(({ id }) => id)).size).toBe(checked.attempts.length);
      for (const cap of checked.stats.caps) expect(checked.attempts.some((attempt) => attempt.found.stats.caps.includes(cap))).toBe(true);
      expect(checked.stats.pruned).toEqual([]);
      // Retained repairs have their own bounded agenda and extraction, while the reported totals add the work of all attempts.
      expect(checked.stats.proposals).toBeLessThanOrEqual(ordinary.ORDINARY_WORK);
      for (const key of work) expect(checked.stats[key]).toBe(checked.attempts.reduce((sum, attempt) => sum + attempt.found.stats[key], 0));
      const context = checked.proof.context;
      expect(auditSkewMethod(checked.snapshot, checked.proof, task.originalSkewQuestion).ok).toBe(true);
      for (const attempt of checked.attempts) {
        const { snapshot, allocatedLimits } = attempt;
        if (!snapshot) throw Error(`Missing replay snapshot for ${attempt.id}`);
        const policy = skewMethodPolicy(snapshot, task.originalSkewQuestion);
        for (const key of ['facts', 'applications', 'auxiliaries'] as const) expect(allocatedLimits[key]).toBe(limits[key]);
        for (const key of work) {
          expect(allocatedLimits[key], `${attempt.id} ${key} allowance`).toBeLessThanOrEqual(limits[key]);
          expect(attempt.found.stats[key], `${attempt.id} ${key} spent`).toBeLessThanOrEqual(allocatedLimits[key]);
        }
        if (attempt.found.status !== 'proved') continue;
        const found = attempt.found;
        expect(
          replay(snapshot, found.candidate, found.store, SKEW_RULES, allocatedLimits, FIGURE_AUTHORITY, {
            context,
            goalPolicy: policy,
          }).ok,
        ).toBe(true);
        expect(
          replay(
            snapshot,
            found.candidate,
            found.store,
            SKEW_RULES,
            allocatedLimits,
            { validate: () => false },
            { context, goalPolicy: policy },
          ).ok,
        ).toBe(false);
        const omitted = { ...found.store };
        const source = found.proof.applications.find((app) => app.rule === 'source.admit')!;
        delete omitted[source.id];
        expect(
          replay(snapshot, found.candidate, omitted, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context, goalPolicy: policy }).ok,
        ).toBe(false);
        expect(skewMethodPolicy(snapshot, { ...task.originalSkewQuestion, second: ['C', 'D'] }).accept(snapshot, found.proof)).toBe(false);
      }
    }
    const geometryOnly = proved(
      solveSkew(input(), { rules: SKEW_RULES.filter(({ id }) => id !== 'distance.lines-volume' && id !== 'distance.from-volume') }),
    );
    expect(
      skewMethodPolicy(geometryOnly.snapshot, task.originalSkewQuestion, 'volume').accept(geometryOnly.snapshot, geometryOnly.proof),
    ).toBe(false);
    expect(
      replay(volume.snapshot, volume.candidate, volume.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
        context: { ...task.context, method: 'volume' },
        goalPolicy: skewMethodPolicy(volume.snapshot, task.originalSkewQuestion, 'volume'),
      }).ok,
    ).toBe(true);
  });

  it('leaves views and dimensional scaling to the semantic finish exactly once', () => {
    expect(result.solution.steps.every((step) => !step.view)).toBe(true);
    expect(result.solution.steps.some((step) => step.id === 'scale-normalization' || step.id === 'scale-restore')).toBe(false);
    const viewed = withStepViews('distance-skew-lines', input().slots, {}, result.solution);
    const scaled = applyMeasureScale(viewed, 'distance-skew-lines', SYMBOL_SCALE);
    expect(scaled.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(scaled.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
    expect(scaled.answerTex).toContain('a');
    expect(result.visibleSteps).toBe(result.proofBlocks + (result.solution.steps[0]?.id === VOLUME_IDEA_ID ? 1 : 0));
  });

  it('passes raw limits and the original context through one executor and keeps failures without retries', () => {
    const task = ready(),
      limits = { proposals: 0 };
    const failure = { status: 'not-found', reason: 'budget', attempts: [], stats: result.stats, ordinary: diagnostics } as const;
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockReturnValue(failure);
    expect(solvePreparedSkew(task, { rules: SKEW_RULES, limits })).toEqual(failure);
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.limits).toBe(limits);
    expect(request.task).toBe(task.ordinary);
    expect(request.task.context).toBe(task.context);
    expect(request.task.owner).toBe('ordinary.skew.v1');
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.renderPolicy(result.snapshot)).toBe(SKEW_RENDER_POLICY);
    expect(request.goalPolicy(result.snapshot).accept(result.snapshot, result.proof)).toBe(true);
    expect(auditSkewMethod(result.snapshot, result.proof, task.originalSkewQuestion).ok).toBe(true);
    const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!.outputs[result.proof.root.output];
    expect(request.readValue(root)).toEqual(result.squared);
    if (root.kind !== 'distance-between-lines-sq') throw Error('Expected original-pair distance');
    expect(request.readValue({ ...root, second: ['C', 'D'] })).toBeNull();
  });

  it('retains checked attempts on finalization failure and never relabels geometry as public volume', () => {
    const task = ready();
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockImplementation((request) => {
      try {
        return { ...result, ordinary: diagnostics, finalized: request.finalize(result.snapshot, result.proof, result.renderPlan) };
      } catch (error) {
        return {
          status: 'not-found',
          reason: 'presentation',
          attempts: result.attempts,
          stats: result.stats,
          ordinary: diagnostics,
          finalizationRejected: [{ plan: request.task.owner, root: result.proof.root, error: String(error) }],
        };
      }
    });
    vi.spyOn(templates, 'renderSkewSolution').mockImplementation(() => {
      throw new Error('Injected fragment failure');
    });
    const failed = solvePreparedSkew(task, { rules: SKEW_RULES });
    expect(failed).toMatchObject({ status: 'not-found', reason: 'presentation' });
    if (failed.status !== 'not-found') throw Error(failed.status);
    expect(failed.attempts).toBe(result.attempts);
    expect(failed.finalizationRejected?.[0].root).toBe(result.proof.root);
    execute.mockClear();
    const relabelled = {
      ...task,
      context: { ...task.context, method: 'volume' as const },
    };
    expect(solvePreparedSkew(relabelled, { rules: SKEW_RULES })).toMatchObject({ status: 'invalid-input' });
    expect(execute).not.toHaveBeenCalled();
  });
});
