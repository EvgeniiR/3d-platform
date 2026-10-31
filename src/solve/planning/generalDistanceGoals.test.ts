import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { NOTE_BUDGET } from '../types';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { preparePointLine } from '../pointLine/prepare';
import { solvePreparedPointLine } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { withPointLineSchemes } from '../pointLine/goals';
import { prepareSkew } from '../skew/prepare';
import { solvePreparedSkew } from '../skew/solve';
import { SKEW_RULES } from '../skew/registry';
import { withTechniques } from './techniques/registry';
import { withCompetitionScope } from '../claim/competitionScope';
import { parseExact } from '../../math/parse';

afterEach(() => setAppLocale('ru'));

function hasCheckedFootLength(proof: { applications: readonly import('../claim/types').Application[] }) {
  return proof.applications.some(
    ({ id, rule, outputs }) =>
      ['metric.foot-line-lengths', 'metric.right-triangle-altitude'].includes(rule) &&
      outputs.some(
        (claim, output) =>
          claim.kind === 'length-sq' &&
          proof.applications.some((consumer) => consumer.premises.some((ref) => ref.app === id && ref.output === output)),
      ),
  );
}

it('publishes a checked skew perpendicular from the general goal domain with every technique plan removed', () => {
  const scene = templateScene('cube', { a: '4' });
  const task = withTechniques([], () =>
    prepareSkew({
      ...assembleSolveInput({ scene, slots: { l1: ['A', 'B'], l2: ['C', 'C1'] } }),
      method: 'synthetic',
    }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = solvePreparedSkew(task, { rules: SKEW_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('16'));
  expect(result.proof.applications.some(({ rule }) => rule === 'distance.lines-common-perpendicular')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
});

it('proves the skew distance of an edge and a diagonal through the centre of the face as their common perpendicular', () => {
  const scene = templateScene('cube', { a: '4' });
  const task = withTechniques([], () =>
    prepareSkew({
      ...assembleSolveInput({ scene, slots: { l1: ['A', 'A1'], l2: ['B', 'D'] } }),
      method: 'synthetic',
    }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = solvePreparedSkew(task, { rules: SKEW_RULES.filter(({ id }) => id !== 'distance.lines-volume') });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('8'));
  // The foot of A on BD is the centre of the face, which the search takes as the midpoint of the other diagonal.
  expect(result.proof.applications.some(({ rule }) => rule === 'square.diagonals')).toBe(true);
  expect(result.proof.applications.some(({ rule }) => rule === 'distance.lines-common-perpendicular')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
});

it.each(
  (
    [
      ['3/2', '9/8', 'ru'],
      ['3/2', '9/8', 'en'],
      ['4', '8', 'ru'],
      ['4', '8', 'en'],
      ['sqrt(2)', '1', 'ru'],
      ['sqrt(2)', '1', 'en'],
    ] as const
  ).flatMap(
    ([edge, squared, locale]) =>
      [
        [edge, squared, locale, false],
        [edge, squared, locale, true],
      ] as const,
  ),
)(
  'reaches the BD point-line foot through the general graph without family schemes at %s in %s/%s (projection formula only: %s)',
  (edge, squared, locale, projectionOnly) => {
    setAppLocale(locale);
    const scene = templateScene('cube', { a: edge });
    if (locale === 'en')
      scene.points.forEach((point, index) => {
        point.name = `Vertex${index}`;
      });
    const task = withTechniques([], () =>
      withPointLineSchemes([], () =>
        preparePointLine({
          ...assembleSolveInput({ scene, slots: { point: ['A'], line: ['B', 'D'] } }),
          method: 'synthetic',
        }),
      ),
    );
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.ordinary.goal?.kind).toBe('distance-to-line-sq');
    const result = withCompetitionScope(
      {
        id: `declared-foot-${projectionOnly}`,
        accept: (_owner, _snapshot, proof) =>
          proof.applications.some(({ rule }) => rule === 'construction.foot-line') && hasCheckedFootLength(proof),
      },
      () =>
        solvePreparedPointLine(task, {
          rules: projectionOnly ? POINT_LINE_RULES.filter(({ id }) => id !== 'metric.right-triangle-altitude') : POINT_LINE_RULES,
        }),
    );
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.squared).toEqual(parseExact(squared));
    expect(result.proof.applications.some(({ rule }) => rule === 'construction.foot-line')).toBe(true);
    expect(hasCheckedFootLength(result.proof)).toBe(true);
    if (projectionOnly) expect(result.proof.applications.some(({ rule }) => rule === 'metric.foot-line-lengths')).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    for (const step of result.solution.steps) {
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(step.lines.reduce((rows, line) => rows + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
    }
  },
);
