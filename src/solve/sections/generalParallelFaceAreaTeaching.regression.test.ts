import { sectionProofFixture } from './proof.testSupport';
import { sectionTraceProofCertificate } from './traceCertificate';
import { sectionArgumentFrame } from './argumentSource';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';
/** Source-to-replay acceptance for complete general-solid area arguments. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { SECTION_RULES } from './registry';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
describe('searched general-source complete area teaching', () => {
  it.each([
    ['supplement1-parallelogram-pyramid-abk', 5, 1024, 3],
    ['supplement1-parallelepiped-a1d1-midpoint', 4, 144, 1],
  ] as const)(
    '%s retains every checked theorem within %i full steps',
    (id, limit, numerator, denominator) => {
      const input = { ...libraryInput(LIBRARY.find((t) => t.id === id)!).input, method: 'traces' as const };
      const found = sectionProofFixture(input, 'traces');
      const { snapshot, proof } = found;
      expect(sectionTraceProofCertificate(snapshot, proof)).not.toBeNull();
      const goal = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
      expect(goal.kind).toBe('section-area-sq');
      if (goal.kind === 'section-area-sq') expect(radEq(goal.value, radFromRat(rat(numerator, denominator)))).toBe(true);
      const before = JSON.stringify(proof, (_k, v) => (typeof v === 'bigint' ? String(v) : v));
      const frame = sectionArgumentFrame(snapshot, proof);
      const render = (argument: typeof proof) =>
        renderSectionSolution(snapshot, argument, SECTION_RULES, frame, createSectionRenderPolicy([snapshot])).rendered;
      expect(render({ ...proof, applications: [...proof.applications].reverse() }).steps).toEqual(render(proof).steps);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const rendered = render(proof);
        expect(rendered.steps.length).toBeLessThanOrEqual(limit);
        expect(new Set(Object.values(rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((a) => a.id)));
        expect(Object.values(rendered.diagnostics).flat()).toHaveLength(proof.applications.length);
        for (const step of rendered.steps) {
          expect(step.lines.reduce((n, l) => n + 1 + (l.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          for (const line of step.lines) {
            expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
            const holder = new Window().document.createElement('div');
            holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
            expect(holder.querySelector('mfrac mfrac')).toBeNull();
            expect(line).not.toMatch(/ : 2(?:$|=)/);
            for (const side of line.split('=')) expect((side.match(/[+]/g) ?? []).length).toBeLessThanOrEqual(1);
          }
          if (locale === 'en') {
            expect(step.note).not.toMatch(/[А-Яа-яЁё]/);
            expect(step.title).not.toMatch(/[А-Яа-яЁё]/);
          }
        }
      }
      expect(JSON.stringify(proof, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).toBe(before);
    },
    120_000,
  );
});
