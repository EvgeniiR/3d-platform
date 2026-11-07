import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { segmentLength } from '../../model/measures';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vDot, vEq, vSub } from '../../math/vec3';
import { radIsZero } from '../../math/rad';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { schoolTheoremLabel } from '../claim/schoolProofNames';

afterEach(() => setAppLocale('ru'));
describe('a dihedral construction precedes arithmetic and owns its finite witnesses', () => {
  it.each([
    ['ru', 'school-pyramid4-base-dihedral'],
    ['en', 'school-pyramid4-base-dihedral'],
    ['ru', 'pyramid-dihedral-base'],
    ['en', 'pyramid-dihedral-base'],
  ] as const)(
    'shows the checked linear-angle triangle and its right angle in %s for %s',
    (locale, id) => {
      setAppLocale(locale);
      const task = findLibraryTask(id)!;
      const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(result.error);
      const steps = result.solution.steps;
      const final = steps.at(-1)!;
      const triangle = final.cues.find((cue) => cue.kind === 'polygon' && cue.points.length === 3);
      expect(triangle).toBeDefined();
      expect(
        final.cues
          .filter((cue) => cue.kind === 'angle')
          .some((cue) => cue.kind === 'angle' && radIsZero(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at)))),
      ).toBe(true);
      const measured = final.cues.filter((cue) => cue.kind === 'segment' && cue.label?.includes(' = '));
      expect(measured.length).toBeGreaterThanOrEqual(2);
      if (triangle?.kind === 'polygon')
        for (const at of triangle.points) expect(final.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, at))).toBe(true);
      for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
        const scaled = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic', scale });
        if (!scaled.ok) throw Error(scaled.error);
        const labels = scaled.solution.steps
          .flatMap((step) => step.cues)
          .filter((cue) => (cue.kind === 'segment' || cue.kind === 'vector') && cue.measurementName);
        expect(labels.length).toBeGreaterThan(0);
        for (const cue of labels)
          if (cue.kind === 'segment' || cue.kind === 'vector')
            expect(cue.label).toBe(`${cue.measurementName} = ${segmentLength(cue.from, cue.to, scale, 'exact')}`);
      }
      const text = steps.flatMap((step) => step.lines).join('\n');
      expect(text.indexOf('SH\\perp AB')).toBeGreaterThanOrEqual(0);
      // The step names the linear angle in its title and inside the cosine formula and states the right angle `SO ⟂ HO` before it.
      expect(text.indexOf('SO\\perp HO')).toBeGreaterThanOrEqual(0);
      expect(text.indexOf('\\cos\\angle OHS=')).toBeGreaterThanOrEqual(0);
      expect(text.indexOf('SH\\perp AB')).toBeLessThan(text.indexOf('\\cos\\angle OHS='));
      expect(text.indexOf('SO\\perp HO')).toBeLessThan(text.indexOf('\\cos\\angle OHS='));
      expect(final.note).toMatch(locale === 'ru' ? /линейн\S* угл/ : /plane angle of a dihedral angle/);
      expect(schoolTheoremLabel('angle.dihedral-half-plane')).not.toMatch(locale === 'ru' ? /построить/ : /construct/);
      if (locale === 'en') for (const step of steps) expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
    },
    30_000,
  );
});
