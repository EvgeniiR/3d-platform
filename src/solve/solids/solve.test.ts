import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import type * as competition from '../claim/competition';
import { factKey, stableKey } from '../claim/identity';
import * as ordinary from '../claim/ordinaryFamily';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { ApplicationStore, Candidate } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { SolidMeasureRenderingLimit } from '../templates/solidMeasures';
import { prepareSolid } from './prepare';
import { SOLID_RULES } from './registry';
import { createSolidRenderPolicy } from './renderPolicy';
import { solidGoal, solidGoalPolicy, solvePreparedSolid, solveSolid, type SolidOutcome } from './solve';
import * as templates from './templates';
import type { PreparedSolidTask, SolidValue } from './types';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
const cases = [
  ['pyramid4-volume', '2304', 2],
  ['cube-native', '8', 5],
  ['box-native-volume', '900', 5],
  ['pyramid-native-volume', '25/16', 2],
] as const;
function inputFor(id: string) {
  if (id === 'pyramid4-volume') return { ...libraryInput(findLibraryTask(id)!).input, method: 'synthetic' as const };
  const family = id.startsWith('cube') ? 'cube' : id.startsWith('box') ? 'box' : 'pyramid';
  const scene = templateScene(
    family,
    family === 'cube' ? { a: 'sqrt(2)' } : family === 'box' ? { a: '2', b: '3', c: '5' } : { n: '4', a: '3/2', h: '5/3' },
  );
  // Display names and array order are not semantic vertex roles.
  scene.points.forEach((point, at) => {
    point.name = `P${at + 1}`;
  });
  scene.points.reverse();
  return {
    ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }),
    method: family === 'cube' ? ('synthetic' as const) : ('volume' as const),
  };
}
function goalCandidates(task: PreparedSolidTask, outcome: SolidOutcome) {
  if (!('attempts' in outcome)) return [];
  return outcome.attempts.flatMap((attempt) => {
    if (attempt.found.status === 'proved' && attempt.found.completedGoals?.length)
      return attempt.found.completedGoals.map((completed) => ({
        planId: attempt.id,
        candidate: completed.candidate,
        store: completed.store ?? attempt.found.store,
      }));
    const store: ApplicationStore = attempt.found.store;
    return Object.values(store).flatMap((app) =>
      app.outputs.flatMap((claim, output) => {
        if (!solidGoal(task.question)(claim)) return [];
        const reached = new Set<string>();
        const visit = (id: string) => {
          if (reached.has(id)) return;
          reached.add(id);
          store[id].premises.forEach((ref) => visit(ref.app));
        };
        visit(app.id);
        const candidate: Candidate = { root: { app: app.id, output, fact: factKey(claim) }, applications: [...reached].sort() };
        return [{ planId: attempt.id, candidate, store }];
      }),
    );
  });
}
function gate(id: string) {
  const path = process.env.SOLID_PROOF_CACHE && `${process.env.SOLID_PROOF_CACHE}/solid-${id}.bin`;
  if (path && existsSync(path)) {
    const saved = deserialize(readFileSync(path)) as {
      task: PreparedSolidTask;
      outcome: SolidOutcome | competition.CompetitionResult<SolidValue>;
      goals: ReturnType<typeof goalCandidates>;
    };
    // A core-owner gate can supply the actual competition certificate. Completing
    // presentation from it is a cache-only check, never a second search.
    if (saved.outcome.status === 'proved' && !('finish' in saved.outcome)) {
      const result = templates.renderSolidSolution(
        saved.outcome.snapshot,
        saved.outcome.proof,
        SOLID_RULES,
        saved.task.question,
        createSolidRenderPolicy([saved.outcome.snapshot]),
        saved.outcome.renderPlan,
      );
      saved.outcome = {
        ...saved.outcome,
        finish: 'semantic-proof',
        solution: result.solution,
        rendered: result.rendered,
        proofBlocks: result.plan.blocks.length,
        visibleSteps: result.solution.steps.length,
      };
    }
    return { ...saved, outcome: saved.outcome as SolidOutcome };
  }
  const input = inputFor(id),
    task = prepareSolid('solid-volume', input);
  if (task.status !== 'ready') throw Error(JSON.stringify(task));
  const outcome = solvePreparedSolid(task),
    goals = goalCandidates(task, outcome);
  if (path) writeFileSync(path, serialize({ input, task, outcome, goals }));
  return { task, outcome, goals };
}

describe('whole-native-volume certificates and presentation', () => {
  it.each(cases)('replays and renders the actual %s target in both locales', (id, squared, maxBlocks) => {
    const { task, outcome, goals } = gate(id);
    expect(outcome.status, 'error' in outcome ? outcome.error : stableKey(outcome)).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    if (!('squared' in outcome.value)) throw Error('Expected a volume value');
    expect(outcome.value.squared).toEqual(parseExact(squared));
    expect(outcome.proof.context).toEqual(task.context);
    expect(outcome.finish).toBe('semantic-proof');
    expect(outcome.proofBlocks).toBeLessThanOrEqual(maxBlocks);
    expect(outcome.solution.method).toBe(task.context.method);
    expect(outcome.attempts.length).toBeGreaterThan(0);
    // The first argument is the unrestricted search; any other attempt is a bounded rival that omits one original rule.
    expect(outcome.attempts[0].id).toBe('ordinary.solid.v1');
    expect(outcome.attempts.slice(1).every((attempt) => attempt.id.startsWith('ordinary.solid.v1.without:'))).toBe(true);
    expect(outcome.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
    // Open prerequisite rivals share the ordinary work allowance with the declared move.
    for (const quota of ['proposals', 'combinations', 'expansions', 'goals'] as const)
      expect(outcome.stats[quota]).toBeLessThanOrEqual(outcome.attempts.reduce((sum, attempt) => sum + attempt.allocatedLimits[quota], 0));
    const generationBounded =
      ('generation' in outcome && outcome.generation?.some((stage) => stage.capHit)) ||
      outcome.attempts.some(({ execution }) => execution?.planning?.capHit);
    expect(outcome.search).toBe(
      outcome.stats.caps.length || outcome.stats.pruned.length || outcome.candidates?.capHit || generationBounded ? 'bounded' : 'exhausted',
    );
    expect(goals.length).toBeGreaterThan(0);
    // The common owner reports attempted concrete supports; the competition retains its nondominated completed witnesses.
    expect(goals.length).toBeLessThanOrEqual(outcome.stats.goals);
    const before = stableKey([outcome.snapshot, outcome.proof]);
    const policy = createSolidRenderPolicy([outcome.snapshot]);
    const repeated = templates.renderSolidSolution(
      outcome.snapshot,
      outcome.proof,
      SOLID_RULES,
      task.question,
      policy,
      buildRenderPlan(outcome.snapshot, outcome.proof, SOLID_RULES, { policy }),
    );
    expect(stableKey(repeated.plan)).toBe(stableKey(outcome.renderPlan));
    // A rival searches its own source snapshot, which the competition result does not expose: replay the winner's plan.
    for (const saved of goals.filter(({ planId }) => planId === outcome.planId)) {
      const snapshot = outcome.snapshot,
        store = saved.store,
        checked = replay(snapshot, saved.candidate, store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: solidGoalPolicy(snapshot, task.question),
        });
      expect(checked.ok).toBe(true);
      if (!checked.ok) throw Error(checked.error);
      const plan = buildRenderPlan(snapshot, checked.proof, SOLID_RULES, { policy });
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = templates.renderSolidSolution(snapshot, checked.proof, SOLID_RULES, task.question, policy, plan);
        expect(Object.values(result.rendered.diagnostics).flat().sort()).toEqual(checked.proof.applications.map((a) => a.id).sort());
        for (const step of result.solution.steps) {
          const rows = step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
          expect(rows).toBeLessThanOrEqual(9);
          expect((step.note ?? '').length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
        }
      }
    }
    expect(stableKey([outcome.snapshot, outcome.proof])).toBe(before);
    const root = outcome.proof.applications.find((a) => a.id === outcome.proof.root.app)!;
    const rule = SOLID_RULES.find((r) => r.id === root.rule)!,
      premises = root.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
    premises.forEach((_, omitted) =>
      expect(
        rule.check(
          outcome.snapshot,
          root.binding,
          premises.filter((_, at) => at !== omitted),
        ),
      ).toBeNull(),
    );
    expect(solidGoal({ ...task.question, vertices: task.question.vertices.slice(1) })(root.outputs[0])).toBe(false);
    expect(
      solidGoalPolicy(outcome.snapshot, { ...task.question, vertices: task.question.vertices.slice(1) }).accept(
        outcome.snapshot,
        outcome.proof,
      ),
    ).toBe(false);
    const corrupt = structuredClone(outcome.snapshot),
      firstSource = Object.keys(corrupt.sources)[0];
    Object.assign(corrupt.sources[firstSource], {
      claim: { kind: 'solid-volume-sq', vertices: task.question.vertices, value: outcome.value.squared },
    });
    expect(FIGURE_AUTHORITY.validate(corrupt)).toBe(false);
  });
  it('rejects unsupported and corrupted prepared requests before common search', () => {
    const input = inputFor('box-native-volume'),
      search = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    expect(solveSolid('solid-volume', { ...input, method: 'coordinate' }).status).toBe('outside-framework');
    expect(solveSolid('solid-volume', { ...input, targets: { 'solid-volume': 'chosen-hull' } }).status).toBe('outside-framework');
    const task = prepareSolid('solid-volume', input);
    if (task.status !== 'ready') throw Error(task.reason);
    expect(solvePreparedSolid({ ...task, question: { ...task.question, vertices: task.question.vertices.slice(1) } }).status).toBe(
      'invalid-input',
    );
    expect(search).not.toHaveBeenCalled();
  });
  it('retains checked attempts and typed limits on finalization failure', () => {
    const { task, outcome } = gate('pyramid4-volume');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    const render = vi.spyOn(templates, 'renderSolidSolution').mockImplementation(() => {
      throw new SolidMeasureRenderingLimit('solid.surface-sum', 'arithmetic presentation probe', 30, 57);
    });
    const result = solvePreparedSolid(task);
    expect(render).toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'not-found', reason: 'presentation' });
    if (result.status !== 'not-found') throw Error(result.status);
    const primary = outcome.attempts.find((attempt) => attempt.id === result.attempts[0]?.id);
    expect(primary).toBeDefined();
    expect(result.stats.applications).toBeGreaterThanOrEqual(primary!.found.stats.applications);
    expect(result.finalizationRejected).toContainEqual(
      expect.objectContaining({
        root: expect.objectContaining({ fact: outcome.proof.root.fact }),
        error: expect.stringContaining('arithmetic presentation probe'),
        data: expect.objectContaining({
          code: 'solid-measure-rendering-limit',
          rule: 'solid.surface-sum',
          detail: 'arithmetic presentation probe',
          requiredRows: 30,
          summands: 57,
        }),
      }),
    );
  });
  it('keeps all six caller quotas and clamps only the ordinary auxiliary ceiling', () => {
    const { task, outcome } = gate('pyramid4-volume');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    const competing = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockReturnValue(outcome as never);
    const quotas = { facts: 7, applications: 8, proposals: 9, combinations: 10, expansions: 11, goals: 12 };
    solvePreparedSolid(task, { limits: { ...quotas, auxiliaries: 99 } });
    expect(competing.mock.calls[0][0].limits).toEqual({ ...quotas, auxiliaries: 3 });
    solvePreparedSolid(task, { limits: { ...quotas, auxiliaries: 0 } });
    expect(competing.mock.calls[1][0].limits).toEqual({ ...quotas, auxiliaries: 0 });
  });
});
