import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import type { Claim, PlaneRecord } from '../claim/types';
import { incidenceConvexTriangle, incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createIncidenceSeparationTemplate, incidenceSeparationNoteProfile, incidenceSeparationProfile } from './incidenceSeparation';

afterEach(() => setAppLocale('ru'));
it('renders actual noncollinearity as triangle convexity in both reviewed locales', () => {
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(2, 0, 0), C: fixed(0, 2, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const f = fragmentFixture(
    snapshot,
    [{ kind: 'noncollinear', triangle: ['B', 'A', 'C'] }],
    { kind: 'incidence.convex-triangle', triangle: ['C', 'B', 'A'] },
    incidenceConvexTriangle,
  );
  const render = createIncidenceSeparationTemplate(f.snapshot, f.proof, f.math);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragment = render(f.root, f.context)!;
    expect(fragment.lines).toEqual(['\\triangle CBA']);
    expect(fragment.lines).toHaveLength(incidenceSeparationProfile(f.root, new Map())!);
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(incidenceSeparationNoteProfile(f.root)!);
    expect(new Set(fragment.uses)).toEqual(new Set(['A', 'B', 'C']));
    expect(fragment.segments).toHaveLength(3);
    if (locale === 'en') expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
  }
  expect(() => render({ ...f.root }, f.context)).toThrow('outside its checked proof');
});
describe('checked plane-separation fragments', () => {
  it.each([false, true])('renders the actual two memberships and exclusion in RU/EN; relative plane=%s', (relative) => {
    const plane: PlaneRecord = relative
      ? { definition: { form: 'parallel-plane', point: 'P', reference: ['U', 'V', 'W'] } }
      : { triple: ['P', 'Q', 'X'] };
    const base = freezeSnapshot({
      points: {
        P: fixed(0, 0, 0),
        Q: fixed(2, 0, 0),
        X: fixed(0, 1, 0),
        R: fixed(1, 1, 2),
        U: fixed(0, 0, 2),
        V: fixed(2, 0, 2),
        W: fixed(0, 2, 2),
      },
      planes: { alpha: plane },
      sources: {},
      reservedNames: [],
    });
    const premises: Claim[] = [
      { kind: 'in-plane', point: 'P', plane: 'alpha' },
      { kind: 'in-plane', point: 'Q', plane: 'alpha' },
      { kind: 'not-in-plane', point: 'R', plane: 'alpha' },
    ];
    const f = fragmentFixture(
        base,
        premises,
        { kind: 'incidence.noncollinear-plane', triangle: ['P', 'Q', 'R'], plane: 'alpha' },
        incidenceNoncollinearPlane,
      ),
      render = createIncidenceSeparationTemplate(f.snapshot, f.proof, f.math);
    const outputs = (['ru', 'en'] as const).map((locale) => {
      setAppLocale(locale);
      const used: string[] = [],
        fragment = render(f.root, { ...f.context, onUse: (point) => used.push(point) })!;
      expect(fragment.lines).toHaveLength(incidenceSeparationProfile(f.root, new Map())!);
      expect(fragment.lines[0]).toMatch(/^P,Q\\in/);
      expect(fragment.lines[1]).toMatch(/^R\\notin/);
      expect(fragment.lines[2]).toBe('R\\notin (PQ)');
      fragment.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(incidenceSeparationNoteProfile(f.root)!);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      expect(fragment.planes).toEqual(['alpha']);
      expect(fragment.segments).toHaveLength(3);
      expect(new Set(used)).toEqual(new Set(fragment.uses));
      if (locale === 'en') expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(semanticPlaneCue(f.snapshot, f.context.naming, 'alpha')).toBeDefined();
      return fragment;
    });
    expect(outputs[0].lines).toEqual(outputs[1].lines);
    expect(() => render({ ...f.root }, f.context)).toThrow('outside its checked proof');
    const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(render(source, f.context)).toBeNull();
    expect(incidenceSeparationNoteProfile(source)).toBeNull();
  });
});
