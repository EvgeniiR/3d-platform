/** Resource pauses retain the exact face-walk frontier and cumulative paid work. */
import { expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { prepareSectionSource } from './prepare';
import { sourceTraceSectionBoundaryCursor } from './sourceTraceSectionStrategies';

it('resumes at every early allowance boundary with the same proposals and no paid prefix replay', () => {
  const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === 'school-tetrahedron-midpoint-square-section')!);
  if (!loaded.ok) throw Error(loaded.error);
  const source = prepareSectionSource(
    { ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }), method: 'synthetic' },
    'section',
  );
  if (source.status !== 'ready') throw Error(source.status);
  const request = { base: source.base, context: source.context, question: source.question };
  let referenceWork = 0;
  const uninterrupted = sourceTraceSectionBoundaryCursor(request, { spend: () => (++referenceWork, true) });
  const expected: string[] = [];
  let reference = uninterrupted.next();
  while (!reference.done) {
    if (reference.value.kind === 'proposal') expected.push(stableKey(reference.value.proposal));
    reference = uninterrupted.next(false);
  }
  expect(expected.length).toBeGreaterThan(0);
  for (let offset = 0; offset <= 12; offset++) {
    let credits = offset,
      paid = 0;
    const cursor = sourceTraceSectionBoundaryCursor(request, { spend: () => credits > 0 && (--credits, ++paid, true) });
    const actual: string[] = [];
    let next = cursor.next(),
      pauses = 0;
    while (!next.done) {
      if (next.value.kind === 'checkpoint') {
        credits += 7;
        pauses++;
      } else actual.push(stableKey(next.value.proposal));
      expect(pauses).toBeLessThan(1000);
      next = cursor.next(false);
    }
    expect(actual, `offset ${offset}`).toEqual(expected);
    expect(next.value.stats, `offset ${offset}`).toEqual(reference.value.stats);
    expect(paid, `offset ${offset}`).toBe(referenceWork);
  }
});
