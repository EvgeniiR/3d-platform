import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareSkew } from '../skew/prepare';
import { solvePreparedSkew } from '../skew/solve';
import { SKEW_RULES } from '../skew/registry';
import { withTechniques } from './techniques/registry';
import { parseExact } from '../../math/parse';

afterEach(() => setAppLocale('ru'));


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
