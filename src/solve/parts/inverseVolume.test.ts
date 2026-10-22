import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { replay } from '../claim/replay';
import type { PartRole, Square } from '../claim/types';
import { PARTS_ACTIVATION_ENABLED, partsOutcome } from '../partsPublic';
import { pyramidPartVertices } from '../rules/pyramidParts';
import { inverseVolumeFixture } from '../solids/inverseVolume.testSupport';
import { partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { PART_RULES } from './registry';
import { partGoalPolicy, solvePartVolume } from './solve';
import type { PartSolveInput } from './types';

const roles: PartRole[] = ['whole', 'small', 'remainder'];
function fixture(a = '6', h = '4', t = '1/2', reverse = false, renamed = false) {
  const source = inverseVolumeFixture(4, a, h, 'apothem', renamed),
    base: Square = ['A', 'B', 'C', 'D'],
    cut: Square = ['E', 'F', 'G', 'H'],
    vertices = pyramidPartVertices('S', base, cut);
  let scene = source.scene;
  cut.forEach((id, at) =>
    scene.points.push({
      id,
      name: renamed ? `Y${at + 1}` : id,
      role: 'aux',
      def: {
        kind: 'on-line',
        a: reverse ? base[at] : 'S',
        b: reverse ? 'S' : base[at],
        t: reverse ? radToPlain(parseExact(`1-(${t})`)) : t,
      },
    }),
  );
  for (const refs of Object.values(vertices)) scene = withPolyhedron(scene, refs);
  if (reverse) scene.polyhedra.forEach((body) => body.refs.reverse());
  const input = (numerator: PartRole, denominator?: PartRole): PartSolveInput => ({
    scene,
    slots: {},
    method: 'synthetic',
    targetSlots: denominator
      ? { numerator: polyhedronId(vertices[numerator]), denominator: polyhedronId(vertices[denominator]) }
      : { body: polyhedronId(vertices[numerator]) },
  });
  const factor = (role: PartRole) => (role === 'whole' ? '1' : role === 'small' ? `(${t})^3` : `1-(${t})^3`);
  return { scene, input, wholeSquared: source.expectedSquared, factor };
}
afterEach(() => setAppLocale('ru'));
describe('selected square-pyramid volumes from the original apothem', () => {
  it('uses one real centre, original source authority and fresh replay for every selected role', () => {
    for (const [a, h, t, reverse, renamed] of [
      ['6', '4', '1/2', false, false],
      ['2', '3/2', '1/5', true, false],
      ['sqrt(2)', '4', '4/5', false, true],
    ] as const) {
      const f = fixture(a, h, t, reverse, renamed);
      for (const role of roles) {
        const input = f.input(role),
          prepared = preparePartVolume('solid-volume', input),
          outcome = solvePartVolume('solid-volume', input),
          publicResult = partsOutcome('solid-volume', input);
        expect(outcome.status, `${a}/${h}/${t}/${role}: ${'error' in outcome ? outcome.error : ''}`).toBe('proved');
        expect(publicResult?.ok).toBe(true);
        if (outcome.status !== 'proved' || prepared.status !== 'ready') throw Error('Missing original-source selected volume');
        expect(
          'squared' in outcome.value && radEq(outcome.value.squared, radMul(f.wholeSquared, radSquare(parseExact(f.factor(role))))),
        ).toBe(true);
        expect(outcome.visibleSteps).toBeLessThanOrEqual(7);
        expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
        expect(Object.values(outcome.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(1);
        expect(outcome.proof.applications.some((app) => app.rule === 'pyramid.apothem-height')).toBe(true);
        expect(
          outcome.proof.applications.some((app) => app.rule === 'pyramid.stated-height' || app.rule === 'pyramid.stated-apothem'),
        ).toBe(false);
        expect(outcome.stats.caps).toEqual([...new Set(outcome.attempts.flatMap((attempt) => attempt.found.stats.caps))].sort());
        if (outcome.stats.caps.length) expect(outcome.search).toBe('bounded');
        const check = (store = outcome.store) =>
          replay(outcome.snapshot, outcome.candidate, store, PART_RULES, undefined, partSourceAuthority(prepared.question), {
            context: outcome.proof.context,
            goalPolicy: partGoalPolicy(outcome.snapshot, prepared.question),
          });
        expect(check().ok).toBe(true);
        const height = outcome.proof.applications.find((app) => app.rule === 'pyramid.apothem-height')!,
          withoutHeight = { ...outcome.store };
        delete withoutHeight[height.id];
        expect(check(withoutHeight).ok).toBe(false);
        for (const ref of height.premises) {
          const omitted = { ...outcome.store };
          delete omitted[ref.app];
          expect(check(omitted).ok).toBe(false);
        }
      }
      for (const numerator of roles)
        for (const denominator of roles) {
          const input = f.input(numerator, denominator),
            outcome = solvePartVolume('solid-volume-ratio', input),
            publicResult = partsOutcome('volume-ratio', input);
          expect(publicResult?.ok).toBe(true);
          if (outcome.status !== 'proved') throw Error(`${numerator}/${denominator}: ${outcome.status}`);
          expect(
            'ratio' in outcome.value && radEq(outcome.value.ratio, parseExact(`(${f.factor(numerator)})/(${f.factor(denominator)})`)),
          ).toBe(true);
          expect(outcome.visibleSteps).toBeLessThanOrEqual(numerator === denominator ? 1 : 3);
          expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(0);
        }
    }
    expect(PARTS_ACTIVATION_ENABLED).toBe(true);
  });
  it('retains readable bilingual whole-to-part arguments within the original row, note and naming limits', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const out = solvePartVolume('solid-volume', fixture().input('remainder'));
      if (out.status !== 'proved') throw Error(out.status);
      expect(out.solution.answerTex).toContain('42');
      const formulas = out.solution.steps.flatMap((step) => step.lines).join('\n');
      expect(formulas).toContain('\\rho^{2}');
      // The existing partition ratio r stays dimensionless; the inradius has its own symbol.
      expect(formulas).not.toMatch(/(?:^|\n)r\^\{2\}/);
      expect(out.visibleSteps).toBeLessThanOrEqual(7);
      expect(new Set(out.solution.steps.map((step) => step.title)).size).toBe(out.visibleSteps);
      const defined = out.solution.steps.flatMap((step) => step.defines ?? []);
      expect(defined).toHaveLength(1);
      for (const step of out.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
      }
      if (locale === 'en') expect(out.solution.steps.map((step) => step.note).join(' ')).not.toMatch(/[А-Яа-я]/);
    }
  });
  it('keeps the native square and strict common-share boundaries', () => {
    for (const n of [3, 6] as const) {
      const f = inverseVolumeFixture(n);
      const refs = f.scene.points.map((point) => point.id),
        scene = withPolyhedron(f.scene, refs);
      expect(
        preparePartVolume('solid-volume', { scene, slots: {}, method: 'synthetic', targetSlots: { body: polyhedronId(refs) } }).status,
      ).toBe('outside-framework');
    }
    for (const t of ['0', '1', '-1/3', '4/3', '1/3']) {
      const f = fixture();
      f.scene.points.find((point) => point.id === 'F')!.def = { kind: 'on-line', a: 'S', b: 'B', t };
      expect(preparePartVolume('solid-volume', f.input('small')).status).not.toBe('ready');
    }
  });
});
