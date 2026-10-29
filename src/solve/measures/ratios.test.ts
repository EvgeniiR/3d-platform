import { measurePlanId } from './ruleDemands';
import { finalizePresentation } from '../claim/presentationFinalize';
import { readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Candidate } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoal, measureGoalPolicy, solvePreparedMeasure, type MeasureOutcome } from './solve';
import { renderMeasureSolution } from './templates';
import { measureBlockRows } from './renderPolicy';
import type { PreparedMeasureTask } from './types';

function bookOutcome(id: string, task: PreparedMeasureTask): MeasureOutcome {
  if (!process.env.MEASURE_PROOF_REPLAY) return solvePreparedMeasure(task);
  const cached = deserialize(readFileSync(`${process.env.MEASURE_PROOF_REPLAY}/measures-ratio-${id}.bin`)) as {
    task: PreparedMeasureTask;
    outcome: MeasureOutcome;
  };
  expect(stableKey(cached.task)).toBe(stableKey(task));
  const outcome = cached.outcome;
  if (outcome.status !== 'proved' && outcome.status !== 'render-error') return outcome;
  const rendered = finalizePresentation(
    renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, task.question),
    outcome.proof,
    outcome.snapshot,
  );
  return {
    ...outcome,
    status: 'proved',
    finish: 'semantic-proof',
    solution: rendered.solution,
    rendered: rendered.rendered,
    derivation: rendered.derivation,
    renderPlan: rendered.plan,
    proofBlocks: rendered.plan.blocks.length,
    visibleSteps: rendered.solution.steps.length,
  };
}
afterEach(() => setAppLocale('ru'));

describe('retained ratio measure roots', () => {
  it.each([
    ['supplement1-tetrahedron-midline', '1/4', 2],
    ['supplement1-cube-diagonals-ratio', '3/2', 4],
  ] as const)('proves %s from its actual semantic premises', (id, squared, blockLimit) => {
    const source = findLibraryTask(id)!,
      loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({
        ...loaded.loaded,
        taskKind: 'segment-ratio',
        statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: id } },
      }),
      task = prepareMeasure('segment-ratio', input);
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.plans.length).toBeGreaterThan(0);
    expect(new Set(task.plans.map((plan) => measurePlanId(plan))).size).toBe(task.plans.length);
    const outcome = bookOutcome(id, task);
    const cache = process.env.MEASURE_PROOF_CACHE ? `${process.env.MEASURE_PROOF_CACHE}/measures-ratio-${id}.bin` : null;
    if (cache) writeFileSync(cache, serialize({ input, task, outcome }));
    expect(outcome.status, 'error' in outcome ? outcome.error : JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe(
      'proved',
    );
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact(squared));
    expect(outcome.solution.answerTex).toBe(source.expected);
    expect(outcome.proofBlocks).toBeLessThanOrEqual(blockLimit);
    expect(outcome.proof.context).toEqual(task.context);
    const root = outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output];
    expect(root.kind).toBe('length-ratio-sq');
    expect(holds(outcome.snapshot, root)).toBe(true);
    if (task.question.kind !== 'segment-ratio') throw Error('Expected an ordered ratio question');
    const inverted = { ...task.question, numerator: task.question.denominator, denominator: task.question.numerator };
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
        goalPolicy: measureGoalPolicy(outcome.snapshot, inverted),
      }).ok,
    ).toBe(false);
    if (id === 'supplement1-tetrahedron-midline') {
      expect(outcome.proof.applications.filter((app) => app.rule === 'section.thales-converse')).toHaveLength(1);
      expect(outcome.proof.applications.some((app) => app.rule === 'section.scale-length')).toBe(false);
      expect(outcome.proof.applications.flatMap((app) => app.outputs).some((claim) => claim.kind === 'length-sq')).toBe(false);
    }
    const allGoals = [];
    for (const attempt of outcome.attempts) {
      expect(attempt.allocatedLimits.auxiliaries).toBe(3);
      const snapshot = task.plans.find((plan) => measurePlanId(plan) === attempt.id)!.snapshot,
        store = attempt.found.store,
        goal = measureGoal(task.question),
        options = { context: task.context, goalPolicy: measureGoalPolicy(snapshot, task.question) };
      for (const app of Object.values(store))
        for (const [output, claim] of app.outputs.entries())
          if (goal(claim)) {
            const used = new Set<string>();
            const visit = (id: string) => {
              if (used.has(id)) return;
              used.add(id);
              store[id].premises.forEach((ref) => visit(ref.app));
            };
            visit(app.id);
            const candidate: Candidate = { root: { app: app.id, output, fact: factKey(claim) }, applications: [...used].sort() };
            const checked = replay(snapshot, candidate, store, MEASURE_RULES, attempt.allocatedLimits, FIGURE_AUTHORITY, options);
            expect(checked.ok).toBe(true);
            if (!checked.ok) throw Error('Retained ratio failed independent replay');
            for (const retained of checked.proof.applications) {
              const archive = { ...store };
              delete archive[retained.id];
              expect(replay(snapshot, candidate, archive, MEASURE_RULES, attempt.allocatedLimits, FIGURE_AUTHORITY, options).ok).toBe(
                false,
              );
              if (!['section.thales-converse', 'metric.pythagoras', 'measure.ratio-scale', 'measure.ratio-lengths'].includes(retained.rule))
                continue;
              const premises = retained.premises.map((ref) => store[ref.app].outputs[ref.output]),
                rule = MEASURE_RULES.find((rule) => rule.id === retained.rule)!;
              for (const omitted of new Set(premises.map(factKey)))
                expect(
                  rule.check(
                    snapshot,
                    retained.binding,
                    premises.filter((claim) => factKey(claim) !== omitted),
                  ),
                ).toBeNull();
            }
            const presentation = renderMeasureSolution(snapshot, checked.proof, MEASURE_RULES, task.question);
            allGoals.push({ planId: attempt.id, snapshot, candidate, proof: checked.proof, presentation });
          }
    }
    expect(allGoals.length).toBeGreaterThan(0);
    expect(Math.min(...allGoals.map((goal) => goal.proof.quality!.cost))).toBe(outcome.proof.quality!.cost);
    const renderedCurrent = renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, task.question, outcome.renderPlan);
    if (cache) writeFileSync(cache, serialize({ input, task, outcome, renderedCurrent, allGoals }));
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, task.question, outcome.renderPlan);
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const [index, step] of rendered.solution.steps.entries()) {
        const rows = step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
        expect(rows).toBeLessThanOrEqual(9);
        expect(rows).toBeLessThanOrEqual(measureBlockRows(rendered.plan.blocks[index].applications, outcome.proof));
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
    }
  });
});
