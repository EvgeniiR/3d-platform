import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { inSampledBook, libraryInput, retiredLibraryMethod } from '../../tasks/libraryCorpus.testSupport';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { canonicalFaces } from '../solveInputFaces';
import { prepareOrdinarySection as prepareSection } from './ordinary';

import { solvePreparedSection } from './solve';
import { SECTION_RULES } from './registry';

afterEach(() => setAppLocale('ru'));

/** Every sampled polyhedral section retains its original source, teaching-work and publication contracts. */
const tasks = LIBRARY.filter(
  (task) =>
    (task.kind === 'section' || task.kind === 'section-kind') &&
    !/cylinder|cone|sphere/.test(task.id) &&
    !retiredLibraryMethod(task, 'synthetic'),
).filter(inSampledBook);
const OURS =
  /^Error: (Conclusion is not stated|Operand is not displayed|Missing finite displayed witness|Missing unique theorem owner|Missing theorem stage|Missing displayed name|Displayed (equation is false|relation uses a quantity|dependency order))/;

const covered = { tasks: 0, arguments: 0 };
const incomplete: string[] = [];
const KNOWN_INCOMPLETE: string[] = [];

describe('published section evidence and teaching work over the declared source domain', () => {
  it.each(tasks.map((task, index) => [task.id, task, index] as const))(
    '%s publishes a fully measured original school argument without semantic rejection',
    (_id, task, index) => {
      const rejected: string[] = [];
      for (const locale of DEEP || index % 4 === 0 ? (['en', 'ru'] as const) : (['en'] as const)) {
        setAppLocale(locale);
        const input = canonicalFaces({ ...libraryInput(task).input, method: 'synthetic' as const });
        const prepared = prepareSection({ ...input, route: undefined }, task.kind as 'section');
        if (prepared.status !== 'ready') return;
        const outcome = solvePreparedSection(prepared);
        // An entry that offers only the traces or the coordinates owes no school argument; when it has one, the argument is checked.
        if (outcome.status === 'not-found' && !task.methods?.includes('synthetic')) return;
        expect(outcome.status, task.id).toBe('proved');
        if (outcome.status !== 'proved') throw Error(`${task.id}: ${outcome.status}`);
        const quality = checkedTeachingQuality(outcome.snapshot, outcome.proof, SECTION_RULES);
        expect(quality.status === 'measured' ? [] : quality.unknown).toEqual([]);
        if (locale === 'en') {
          covered.tasks++;
          covered.arguments++;
          if (outcome.derivation.gaps.length) incomplete.push(task.id);
        }
        for (const gap of outcome.derivation.gaps)
          if (!OURS.test('Error: ' + gap) && !gap.startsWith('Semantic explanation: ')) rejected.push(gap.slice(0, 200));
      }
      expect(rejected).toEqual([]);
    },
    120_000,
  );
  it('retains the declared list of tasks without a complete published argument', () => {
    expect(incomplete.sort()).toEqual(KNOWN_INCOMPLETE);
  });
  it('covers the sampled source domain without relying on retired rival-pool counters', () => {
    expect(covered.tasks).toBeGreaterThanOrEqual(sweepSize(3, 40));
    expect(covered.arguments).toBeGreaterThanOrEqual(sweepSize(3, 40));
  });
});
