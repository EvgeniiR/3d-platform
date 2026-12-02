import { afterEach, expect, it, vi } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from './figureSources';
import { POINT_PLANE_RULES } from './pointPlaneRegistry';
import { preparePointPlane } from '../pointPlane/prepare';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import * as framework from '../pointPlane/solve';
import { solve } from '../solvers';
import type { SolveInput } from '../types';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

it.each([
  { a: '6', h: '8', squared: '27', reverse: false, rename: false, locale: 'ru' as const },
  { a: '10', h: '7', squared: '75', reverse: true, rename: true, locale: 'en' as const },
  { a: '14', h: '3', squared: '147', reverse: true, rename: false, locale: 'ru' as const },
])('uses a base altitude and an existing normal carrier for side-face distance ($a, $h)', (variant) => {
  setAppLocale(variant.locale);
  const original = LIBRARY.find((entry) => entry.id === 'school-prism3-distance-side-face')!;
  const task = { ...original, template: { ...original.template, params: { ...original.template.params, a: variant.a, h: variant.h } } };
  const input: SolveInput = structuredClone({ ...libraryInput(task).input, method: 'synthetic' });
  if (variant.reverse) input.slots.plane.reverse();
  if (variant.rename) {
    for (const point of [...Object.values(input.slots).flat(), ...(input.allPoints ?? [])]) point.name = `Q${point.id.replace('1', '₂')}`;
  }
  const search = vi.spyOn(framework, 'solvePreparedPointPlane');
  const published = solve('distance-point-plane', input);
  expect(published.ok).toBe(true);
  if (!published.ok || published.diagnostics?.kind !== 'semantic-proof') throw Error('Expected published school proof');
  expect(published.diagnostics.derivation?.gaps).toEqual([]);
  const raw: framework.PointPlaneOutcome = search.mock.results[0].value;
  if (raw.status !== 'proved') throw Error('Expected the original certificate');
  expect(radEq(raw.squared, parseExact(variant.squared))).toBe(true);
  const rules = raw.checkedProof.applications.map((application) => application.rule);
  const altitude = raw.checkedProof.applications.find((app) => ['metric.isosceles-altitude', 'regular.side-altitude'].includes(app.rule));
  expect(altitude).toBeDefined();
  if (!altitude) throw Error('Expected a checked structural altitude');
  expect(altitude.outputs.some((claim) => claim.kind === 'length-sq')).toBe(true);
  expect(altitude.outputs.some((claim) => claim.kind === 'orthogonal-directions')).toBe(true);
  const altitudeRule = POINT_PLANE_RULES.find((rule) => rule.id === altitude.rule)!;
  const altitudePremises = altitude.premises.map((ref) => raw.applications[ref.app].outputs[ref.output]);
  expect(altitudeRule.check(raw.snapshot, altitude.binding, altitudePremises)?.outputs).toEqual(altitude.outputs);
  for (let missing = 0; missing < altitudePremises.length; missing++)
    expect(
      altitudeRule.check(
        raw.snapshot,
        altitude.binding,
        altitudePremises.filter((_claim, index) => index !== missing),
      ),
    ).toBeNull();
  expect(rules).toContain('perpendicular.plane-direction');
  expect(rules).toContain('perpendicular.two-directions');
  expect(rules).not.toContain('perpendicular.three');
  expect(rules).not.toContain('projection.foot-line');
  expect(rules).not.toContain('projection.foot-plane');
  expect(rules).not.toContain('section.division-solve');
  const prepared = preparePointPlane(input);
  if (prepared.status !== 'ready') throw Error('Expected admitted original source');
  const options = {
    context: raw.checkedProof.context,
    goalPolicy: pointPlaneMethodPolicy(raw.snapshot, prepared.question, raw.argumentPlan),
  };
  expect(replay(raw.snapshot, raw.proof, raw.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
  expect(
    replay(
      raw.snapshot,
      raw.proof,
      raw.applications,
      POINT_PLANE_RULES.filter((rule) => rule.id !== altitude.rule),
      undefined,
      FIGURE_AUTHORITY,
      options,
    ).ok,
  ).toBe(false);
  expect(
    replay(
      raw.snapshot,
      raw.proof,
      raw.applications,
      POINT_PLANE_RULES.filter((rule) => rule.id !== 'definition.prism'),
      undefined,
      FIGURE_AUTHORITY,
      options,
    ).ok,
  ).toBe(false);
});
