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
      const notes = rendered.solution.steps.map(({ note }) => note).join(' ');
      expect(notes).toContain(locale === 'en' ? 'shared face' : 'общей гранью');
      expect(notes).toContain('SK : SC');
      expect(notes).toContain('SM : SA');
      expect(notes).toContain('SN : SB');
      const base = locale === 'en' ? 'base' : 'основание';
      const lines = rendered.solution.steps.flatMap((step) => step.lines);
      expect(lines.slice(-6, -4)).toEqual([
        'SM_{1}=4',
        'V_{SCBA}=\\left(S_{CBA}\\cdot SM_{1}\\right):3=\\left(18\\cdot 4\\right):3=24',
      ]);
      expect(lines.slice(-4)).toEqual([
        `\\dfrac{V_{BASK}}{V_{SCBA}}=\\dfrac{SK}{SC},\\quad \\text{${base} SBA}`,
        `\\dfrac{V_{BSKM}}{V_{BASK}}=\\dfrac{SM}{SA},\\quad \\text{${base} BSK}`,
        `\\dfrac{V_{SMKN}}{V_{BSKM}}=\\dfrac{SN}{SB},\\quad \\text{${base} SKM}`,
        'V_{SMKN}=\\dfrac{2}{3}\\cdot \\dfrac{1}{2}\\cdot \\dfrac{1}{3}\\cdot 24=\\dfrac{8}{3}',
      ]);
      expect(notes).toContain(locale === 'en' ? 'halves the square base' : 'делит квадратное основание пополам');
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
