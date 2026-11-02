import { expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePointPlane } from './prepare';
import { solvePreparedPointPlane } from './solve';

const input = () => ({ ...libraryInput(findLibraryTask('school-pyramid4-centre-face-distance')!).input, method: 'synthetic' as const });

it('admits an authentic source independently of a caller theorem registry', () => {
  const task = preparePointPlane(input());
  if (task.status !== 'ready') throw Error(task.status);
  expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
  expect(task.ordinary.source).toBe(task.source);
  expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
  expect(solvePreparedPointPlane(task, { rules: [] })).toMatchObject({ status: 'not-found', reason: 'closure-exhausted' });
});
it('reports the retained ordinary owner when no original theorem checker is available', () => {
  const task = preparePointPlane(input());
  if (task.status !== 'ready') throw Error(task.status);
  const result = solvePreparedPointPlane(task, { rules: [] });
  if (result.status !== 'not-found') throw Error(result.status);
  expect(result.reason).toBe('closure-exhausted');
  expect(result.planDiagnostics.map((attempt) => attempt.planId)).toEqual([task.ordinary.owner]);
  expect(result.planDiagnostics.every((attempt) => attempt.outcome === 'not-found' && Object.keys(attempt.applications).length === 0)).toBe(
    true,
  );
});
