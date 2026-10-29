import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { SOLID_RULES } from './registry';
import { solidGoalPolicy, solveSolid } from './solve';
import { prepareSolid } from './prepare';
import { inverseVolumeFixture } from './inverseVolume.testSupport';

afterEach(() => setAppLocale('ru'));
describe('concise inverse pyramid whole volumes', () => {
  it('searches and freshly replays original-apothem proofs over the supported base and dimension continuum', () => {
    for (const n of [3, 4, 6] as const)
      for (const a of ['2', '3/2', 'sqrt(2)'])
        for (const h of ['3/2', '4']) {
          const fixture = inverseVolumeFixture(n, a, h, 'apothem', a === 'sqrt(2)'),
            task = prepareSolid('solid-volume', fixture.input),
            out = solveSolid('solid-volume', fixture.input);
          expect(out.status, `${n}/${a}/${h}: ${'error' in out ? out.error : ''}`).toBe('proved');
          if (out.status !== 'proved' || task.status !== 'ready') throw Error('Expected whole-volume certificate');
          expect('squared' in out.value && radEq(out.value.squared, fixture.expectedSquared)).toBe(true);
          const rules = out.proof.applications.map((app) => app.rule);
          expect(
            rules.includes('pyramid.apothem-height') ||
              (rules.includes('pyramid.stated-apothem') && rules.includes('metric.pythagoras-leg')),
          ).toBe(true);
          expect(out.proof.applications.some((app) => app.rule === 'area.heron' || app.rule === 'pyramid.stated-height')).toBe(false);
          expect(new Set(out.proof.applications.flatMap((app) => app.introduces)).size).toBeLessThanOrEqual(n === 3 ? 2 : n === 4 ? 1 : 2);
          expect(Object.values(out.snapshot.points).filter(({ origin }) => origin === 'auxiliary').length).toBeLessThanOrEqual(
            n === 3 ? 2 : n === 4 ? 1 : 2,
          );
          expect(out.visibleSteps).toBeLessThanOrEqual(n === 4 ? 5 : n === 3 ? 6 : 7);
          const fresh = replay(out.snapshot, out.candidate, out.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
            context: out.proof.context,
            goalPolicy: solidGoalPolicy(out.snapshot, task.question),
          });
          expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
          expect(out.stats.caps).toEqual([...new Set(out.attempts.flatMap((attempt) => attempt.found.stats.caps))].sort());
          if (out.stats.caps.length) expect(out.search).toBe('bounded');
        }
  });
  it('prints the intrinsic measures and complete altitude triangle in both languages within unchanged physical bounds', () => {
    for (const n of [3, 4, 6] as const)
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const out = solveSolid('solid-volume', inverseVolumeFixture(n).input);
        if (out.status !== 'proved') throw Error(out.status);
        const text = out.solution.steps.map((step) => step.note).join(' '),
          formulas = out.solution.steps.flatMap((step) => step.lines).join('\n');
        if (n === 6 && !out.proof.applications.some(({ rule }) => rule === 'pyramid.apothem-height')) {
          expect(formulas).toContain('SM=');
          expect(formulas).toContain('OS^{2}=MS^{2}-OM^{2}');
          expect(formulas).toContain('OM\\perp AB');
          expect(formulas).toContain('SO\\perp (ABC)');
          const criterion = out.solution.steps.find((step) => step.note?.includes('SO ⟂ MO'));
          expect(criterion).toBeDefined();
          expect(criterion!.note).toMatch(
            locale === 'en'
              ? /perpendicular to a plane is perpendicular to its lines/
              : /перпендикуляр к плоскости перпендикулярен её прямым/,
          );
          expect(text).toMatch(locale === 'en' ? /midpoint/ : /середин/);
        } else {
          expect(formulas).toContain('l=');
          expect(formulas).toContain('^{2}=l^{2}-\\rho^{2}');
          expect(text).toContain(locale === 'en' ? 'side midpoint' : 'середине стороны');
          expect(text).toContain(locale === 'en' ? 'perpendicular to the height' : 'перпендикулярен высоте');
        }
        expect(text).toContain(locale === 'en' ? 'Pythagoras' : 'Пифагора');
        for (const step of out.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
        }
        if (locale === 'en') expect(text).not.toMatch(/[А-Яа-я]/);
      }
  });
  it('keeps grouped subtraction and factor precedence for exact sums of radicals', () => {
    for (const [n, side] of [
      [3, '4*sqrt(3)+4*sqrt(6)'],
      [4, '4+4*sqrt(2)'],
      [6, '(4*sqrt(3)+4*sqrt(6))/3'],
    ] as const) {
      const f = inverseVolumeFixture(n, side, '2+2*sqrt(2)'),
        out = solveSolid('solid-volume', f.input);
      expect(out.status, 'error' in out ? out.error : '').toBe('proved');
      if (out.status !== 'proved') throw Error(out.status);
      expect('squared' in out.value && radEq(out.value.squared, f.expectedSquared)).toBe(true);
      const formulas = out.solution.steps.flatMap((step) => step.lines).join('\n');
      expect(formulas).toContain(
        n === 6 && !out.proof.applications.some(({ rule }) => rule === 'pyramid.apothem-height')
          ? '24+16\\sqrt{2}-\\left(12+8\\sqrt{2}\\right)'
          : '\\left(24+16\\sqrt{2}\\right)-\\left(12+8\\sqrt{2}\\right)',
      );
      if (n === 6) expect(formulas).toContain('\\left(24\\sqrt{3}+16\\sqrt{6}\\right)\\cdot \\left(2+2\\sqrt{2}\\right)');
      for (const step of out.solution.steps) {
        expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
      }
    }
  });
  it('refuses longer radical source data before a bounded printed theorem is built', () => {
    const source = sceneFromTemplate('pyramid', {
        n: '4',
        a: '(2+3*sqrt(2)+4*sqrt(3)+sqrt(6))/4',
        heightMode: 'apothem',
        apothem: '(6+5*sqrt(2)+4*sqrt(3)-sqrt(6))/8',
        h: 'inactive',
      }),
      input = source.ok ? { scene: source.scene, slots: {}, method: 'synthetic' as const } : null;
    expect(source.ok).toBe(false);
    if (input) expect(solveSolid('solid-volume', input).status).not.toBe('proved');
  });
});
