import { finalizePresentation } from '../claim/presentationFinalize';
import { readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import * as searchModule from '../claim/search';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoal, measureGoalPolicy, solveMeasure, solvePreparedMeasure, type MeasureOutcome } from './solve';
import { renderMeasureSolution } from './templates';
import { measureBlockRows } from './renderPolicy';
import { measureAssembly } from './qualityAssemblies';
import type { MeasureKind, PreparedMeasureTask } from './types';

/** Presentation iterations reuse the exact retained search; ordinary CI still runs the fixed gates. */
function bookOutcome(id: string, task: PreparedMeasureTask): MeasureOutcome {
  if (!process.env.MEASURE_PROOF_REPLAY) return solvePreparedMeasure(task);
  const cached = deserialize(readFileSync(`${process.env.MEASURE_PROOF_REPLAY}/measures-divisions-${id}.bin`)) as {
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

function book(id: string) {
  const source = findLibraryTask(id)!;
  const result = loadLibraryTask(source);
  if (!result.ok) throw Error(result.error);
  return {
    source,
    kind: source.kind as MeasureKind,
    input: {
      ...assembleSolveInput({
        ...result.loaded,
        taskKind: source.kind,
        statement: {
          mode: 'scene' as const,
          nodes: result.loaded.statement,
          edited: false,
          generator: { kind: 'library' as const, taskId: id },
        },
      }),
      method: 'synthetic' as const,
    },
  };
}
afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('authored division measure roots', () => {
  it.each([
    ['school-pyramid4-unequal-edge-ratios', '64/9'],
    ['school-tetrahedron-similar-volume', '81/8'],
    ['school-tetrahedron-midpoint-face-area', '243/16'],
    ['supplement1-tetrahedron-mn', '18'],
    ['supplement1-pyramid-sa-bc', '21'],
    ['supplement1-cube-km', '73'],
  ])('proves the actual %s target with retained premises', (id, squared) => {
    const { input, kind, source } = book(id),
      task = prepareMeasure(kind, input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.plans.length).toBeGreaterThan(0);
    expect(task.plans.length).toBeLessThanOrEqual(8);
    expect(new Set(task.plans.map((plan) => stableKey(plan.recipe.demands))).size).toBe(task.plans.length);
    const outcome = bookOutcome(id, task);
    if (process.env.MEASURE_PROOF_CACHE)
      writeFileSync(`${process.env.MEASURE_PROOF_CACHE}/measures-divisions-${id}.bin`, serialize({ input, task, outcome }));
    expect(outcome.status, 'error' in outcome ? outcome.error : JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe(
      'proved',
    );
    if (outcome.status !== 'proved') throw Error(outcome.status);
    const qualityTargets: Readonly<Record<string, readonly [number, number]>> = {
      'school-tetrahedron-similar-volume': [17, 4],
      'school-tetrahedron-midpoint-face-area': [10, 3],
      'supplement1-cube-km': [10, 2],
    };
    const quality = qualityTargets[id];
    if (quality) {
      expect(outcome.proof.cost).toBe(quality[0]);
      expect(outcome.proofBlocks).toBeLessThanOrEqual(quality[1]);
    }
    if (id === 'school-tetrahedron-similar-volume') expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
    if (id === 'supplement1-cube-km') {
      expect(outcome.proof.applications.filter((app) => app.rule === 'parallel.perpendicular-transfer')).toHaveLength(2);
      expect(outcome.proof.applications.filter((app) => app.rule === 'construction.midpoint')).toHaveLength(1);
    }
    if (id === 'school-tetrahedron-midpoint-face-area') {
      expect(measureAssembly(outcome.proof)).toBe('midline-area');
      const altered = {
        ...outcome.proof,
        applications: outcome.proof.applications.map((app) =>
          app.rule === 'section.thales-converse'
            ? {
                ...app,
                outputs: app.outputs.map((claim) => (claim.kind === 'directed-scale' ? { ...claim, scale: parseExact('1/3') } : claim)),
              }
            : app,
        ),
      };
      expect(measureAssembly(altered)).toBeNull();
    }
    expect(outcome.value.squared).toEqual(parseExact(squared));
    expect(outcome.solution.answerTex).toBe(source.expected);
    expect(outcome.proof.context).toEqual(task.context);
    const root = outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output];
    expect(measureGoal(task.question)(root)).toBe(true);
    expect(holds(outcome.snapshot, root)).toBe(true);
    const options = { context: task.context, goalPolicy: measureGoalPolicy(outcome.snapshot, task.question) };
    expect(replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
    for (const app of outcome.proof.applications) {
      const archive = { ...outcome.store };
      delete archive[app.id];
      expect(replay(outcome.snapshot, outcome.candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      if (
        ![
          'section.thales-converse',
          'section.scale-length',
          'volume.affine-scale',
          'metric.isosceles-altitude',
          'metric.affine-length',
          'metric.pythagoras',
        ].includes(app.rule)
      )
        continue;
      const rule = MEASURE_RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
      // Delete a semantic fact, including any duplicate reference to that fact.
      for (const omitted of new Set(premises.map(factKey)))
        expect(
          rule.check(
            outcome.snapshot,
            app.binding,
            premises.filter((claim) => factKey(claim) !== omitted),
          ),
        ).toBeNull();
    }
    for (const attempt of outcome.attempts) expect(attempt.allocatedLimits.auxiliaries).toBe(3);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, task.question, outcome.renderPlan);
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const [index, step] of rendered.solution.steps.entries()) {
        const rows = step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
        expect(rows).toBeLessThanOrEqual(9);
        if (quality) expect(rows).toBeLessThanOrEqual(measureBlockRows(rendered.plan.blocks[index].applications, outcome.proof));
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
    }
  });
  it('allows an actual given length as the answer and preserves ad-hoc context', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['B', 'A'] } });
    const task = prepareMeasure('segment-length', input);
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    const outcome = solvePreparedMeasure(task);
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact('4'));
    expect(outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)?.rule).toBe('source.admit');
    expect(outcome.proof.cost).toBe(0);
    expect(measureGoal({ kind: 'segment-length', segment: ['A', 'C'] })(outcome.store[outcome.candidate.root.app].outputs[0])).toBe(false);
    expect(outcome.solution.steps[0].note).toBe('Используем заданные длины.');
  });
  it('refuses missing authored source and unsupported routes or methods before search', () => {
    const { input, kind } = book('supplement1-cube-km'),
      search = vi.spyOn(searchModule, 'search');
    for (const method of ['volume', 'coordinate'] as const)
      expect(solveMeasure(kind, { ...input, method }).status).toBe('outside-framework');
    expect(solveMeasure(kind, { ...input, route: { kind: 'traces', sections: [] } }).status).toBe('outside-framework');
    const scene = structuredClone(input.scene!);
    scene.points = scene.points.filter((point) => point.id !== input.slots.segment[0].id);
    expect(solveMeasure(kind, { ...input, scene }).status).toBe('outside-framework');
    expect(search).not.toHaveBeenCalled();
  });
});
