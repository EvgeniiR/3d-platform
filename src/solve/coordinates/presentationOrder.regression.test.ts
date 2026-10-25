/** Shared corner names must also read in their polygon order when the proof is folded. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { crossSection } from '../../geometry/section';
import { plainName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { planeOfSlot } from '../givenPlane';
import { sectionLabels } from '../helpers';
import { sectionInNamedOrder } from '../planeNames';
import { canonicalFaces } from '../solveInputFaces';
import { solve } from '../solvers';
import { coordinatePhysicalRows } from './templates';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const sources = [
  'school-pyramid4-parallel-midsection',
  'supplement1-cube-kl-parallel-bd1',
  'supplement1-cube-nm-parallel-ab1',
  'supplement1-prism-parallel-a1n-mb',
  'supplement1-cube-parallel-d1cek',
  'supplement1-cube-hexagon',
  'supplement1-prism-parallel-bcc1',
  'supplement1-cube-parallel-aa1c1c',
  'supplement1-cube-parallel-a1bc1',
];
afterEach(() => setAppLocale('ru'));
describe('coordinate teaching order', () => {
  it.each(sources)('%s preserves the common cycle and introduces its new numbered corners in order', (id) => {
    const input = canonicalFaces(libraryInput(LIBRARY.find((task) => task.id === id)!).input);
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw Error(given);
    const exact = crossSection(input.faces!, given.plane);
    if (!exact.ok || exact.section.kind !== 'polygon') throw Error('Expected source polygon');
    const polygon = sectionInNamedOrder(exact.section.polygon, input.planeNames),
      labels = sectionLabels(polygon, input.allPoints);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const result = solve('section', { ...input, method: 'coordinate' });
      if (!result.ok) throw Error(result.error);
      expect(result.diagnostics?.kind).toBe('coordinate-proof');
      const order: number[] = [];
      for (const step of result.solution.steps) {
        if (locale === 'ru') expect(step.title).not.toMatch(/^Координаты точек [^,]+$/);
        else expect(step.title).not.toMatch(/^Coordinates of points [^,]+$/);
        for (const match of [step.title, ...step.lines, step.note ?? ''].join('\n').matchAll(/P_\{(\d+)\}|P([₁-₉])/g)) {
          const number = match[1] ? Number(match[1]) : '₀₁₂₃₄₅₆₇₈₉'.indexOf(match[2]);
          if (!order.includes(number)) order.push(number);
        }
        expect(coordinatePhysicalRows(step.lines)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
      }
      expect(order).toEqual([...order].sort((a, b) => a - b));
      for (const [i, at] of polygon.entries()) {
        const shown = result.solution.steps
          .flatMap((step) => step.cues)
          .flatMap((cue) => (cue.kind === 'point' && cue.label && vEq(at, cue.at) ? [plainName(cue.label)] : []));
        expect(shown).toContain(plainName(labels[i].display));
      }
      const authored = new Set(input.allPoints!.map((point) => plainName(point.name)));
      const defined = result.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
      expect(new Set(defined).size).toBe(defined.length);
      expect(defined.every((name) => !authored.has(plainName(name)))).toBe(true);
    }
  });
});
