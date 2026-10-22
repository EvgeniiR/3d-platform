import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as searchModule from '../claim/search';
import { stableKey } from '../claim/identity';
import { ANGLE_ACTIVATION_ENABLED, ANGLE_RULES } from './registry';
import { prepareAngle } from './prepare';
import { solveAngle, solvePreparedAngle } from './solve';
import { renderAngleSolution } from './templates';
import type { AngleKind } from './types';

function book(id: string) {
  const task = findLibraryTask(id)!;
  const result = loadLibraryTask(task);
  if (!result.ok) throw Error(result.error);
  return {
    task,
    input: {
      ...assembleSolveInput({
        ...result.loaded,
        taskKind: task.kind,
        statement: { mode: 'scene', nodes: result.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
      }),
      method: 'synthetic' as const,
    },
  };
}
afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('standalone angle assembly', () => {
  it.each(['cube-midpoint-angle', 'school-box-diagonal-base', 'cube-planes-angle', 'school-octahedron-obtuse-dihedral'])(
    'renders an actual checked %s proof through its registered family',
    (id) => {
      const { task, input } = book(id);
      const outcome = solveAngle(task.kind as AngleKind, input, { rules: ANGLE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.finish).toBe('semantic-proof');
      expect(outcome.solution.answerTex).toBe(task.expected);
      expect(outcome.proof.context).toEqual({ chapter: input.chapter, method: 'synthetic', allowBeyondSyllabus: false });
      expect(outcome.solution.steps.some((step) => step.view)).toBe(false);
      if (id === 'cube-midpoint-angle') expect(outcome.proofBlocks).toBeLessThanOrEqual(5);
      const prepared = prepareAngle(task.kind as AngleKind, input);
      if (prepared.status !== 'ready') throw Error('Preparation changed');
      const before = stableKey([outcome.snapshot, outcome.proof]);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = renderAngleSolution(outcome.snapshot, outcome.proof, ANGLE_RULES, prepared.question, outcome.renderPlan);
        const steps = rendered.solution.steps;
        expect(new Set(steps.map((step) => step.title)).size).toBe(steps.length);
        for (const step of steps) {
          expect(step.cues.length).toBeGreaterThan(0);
          expect((step.note ?? '').length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
        }
        expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      }
      expect(stableKey([outcome.snapshot, outcome.proof])).toBe(before);
    },
    30000,
  );
  it('stops at the supplied work budget without retries and keeps the public context unchanged', () => {
    const { task, input } = book('cube-midpoint-angle');
    const prepared = prepareAngle(task.kind as AngleKind, { ...input, chapter: 'volumes' });
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const search = vi.spyOn(searchModule, 'search');
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES, limits: { proposals: 2, combinations: 2, expansions: 2 } });
    expect(outcome.status).toBe('not-found');
    if (outcome.status !== 'not-found') throw Error(outcome.status);
    expect(outcome.reason).toBe('budget');
    expect(search).toHaveBeenCalledTimes(outcome.attempts.length);
    expect(outcome.attempts.length).toBeGreaterThan(0);
    expect(outcome.attempts.length).toBeLessThanOrEqual(prepared.plans.length);
    expect(new Set(outcome.attempts.map((attempt) => attempt.id)).size).toBe(outcome.attempts.length);
    for (const [request] of search.mock.calls) expect(request.context).toEqual(prepared.context);
    expect(outcome.stats.proposals).toBeLessThanOrEqual(2);
    expect('solution' in outcome).toBe(false);
    expect(ANGLE_ACTIVATION_ENABLED).toBe(true);
  });
});
