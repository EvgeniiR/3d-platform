import { expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solveSection } from './solve';

it('proves the fourth equatorial vertex of a regular octahedron by the definition of the octahedron', () => {
  const task = findLibraryTask('school-octahedron-equatorial-section')!;
  const outcome = solveSection({ ...libraryInput(task).input, method: 'synthetic' }, 'section');
  if (outcome.status !== 'proved' || outcome.kind !== 'section')
    throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  // The equator is the square ABCD of side 4 (area 16); its fourth vertex lies in the plane ABC by the definition of the octahedron.
  expect(outcome.proof.applications.some((app) => app.rule === 'definition.octahedron')).toBe(true);
  expect(outcome.solution.answerTex).toBe('S = 16');
});
