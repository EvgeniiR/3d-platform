import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { NOTE_BUDGET } from '../types';
import { solve } from '../solvers';
import { affineVolumeStages } from './affineVolumeTeaching';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solveMeasure } from './solve';
import { renderMeasureSolution } from './templates';

function original() {
  return libraryInput(findLibraryTask('school-pyramid4-unequal-edge-ratios')!).input;
}
afterEach(() => setAppLocale('ru'));

describe('successive common-base volume comparisons', () => {
  it('prints the complete unequal-share proof and independently replays every original premise', () => {
    const outcome = solveMeasure('tetrahedron-volume', { ...original(), method: 'synthetic' });
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact('64/9'));
    expect(outcome.solution.steps).toHaveLength(4);
    const comparison = outcome.solution.steps.at(-1)!;
    expect(comparison.lines).toHaveLength(9);
    expect(comparison.lines.slice(0, 3)).toEqual([
      '\\dfrac{SM}{SA}=\\dfrac{1}{2}',
      '\\dfrac{SN}{SB}=\\dfrac{1}{3}',
      '\\dfrac{SK}{SC}=\\dfrac{2}{3}',
    ]);
    expect(comparison.cues.filter((cue) => cue.kind === 'plane')).toHaveLength(3);
    expect(outcome.proof.quality?.computations).toBe(5);
    const stages = affineVolumeStages(outcome.proof)!;
    expect(stages).toHaveLength(4);
    expect(new Set(stages.flatMap((stage) => stage.map((app) => app.id)))).toEqual(
      new Set(outcome.proof.applications.map((app) => app.id)),
    );
    const comparisons = outcome.proof.applications.filter((app) => app.rule === 'volume.affine-scale');
    expect(comparisons).toHaveLength(3);
    const goalPolicy = measureGoalPolicy(outcome.snapshot, { kind: 'tetrahedron-volume', tetra: ['S', 'M', 'N', 'K'] });
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: outcome.proof.context,
        goalPolicy,
      }).ok,
    ).toBe(true);
    for (const app of outcome.proof.applications.filter((app) => app.rule === 'source.admit' || app.rule === 'volume.affine-scale')) {
      const archive = { ...outcome.store };
      delete archive[app.id];
      expect(
        replay(outcome.snapshot, outcome.candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: outcome.proof.context,
          goalPolicy,
        }).ok,
      ).toBe(false);
    }
    const publicOutcome = solve('tetrahedron-volume', { ...original(), method: 'synthetic' });
    expect(publicOutcome.ok).toBe(true);
    if (!publicOutcome.ok) throw Error(publicOutcome.error);
    expect(publicOutcome.diagnostics?.kind).toBe('semantic-proof');
    expect(publicOutcome.solution.steps).toHaveLength(4);
    expect(publicOutcome.solution.answerTex).toBe(outcome.solution.answerTex);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderMeasureSolution(
        outcome.snapshot,
        outcome.proof,
        MEASURE_RULES,
        { kind: 'tetrahedron-volume', tetra: ['S', 'M', 'N', 'K'] },
        outcome.renderPlan,
      );
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const step of rendered.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.lines.length).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
      }
    }
  });
});
