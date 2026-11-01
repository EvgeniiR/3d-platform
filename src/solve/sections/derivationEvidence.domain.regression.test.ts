import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { inSampledBook, libraryInput, retiredLibraryMethod } from '../../tasks/libraryCorpus.testSupport';
import type { CompetitionPool } from '../claim/competition';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { canonicalFaces } from '../solveInputFaces';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_KIND_PLANNERS } from './registry';
import { solvePreparedSection } from './solve';

afterEach(() => setAppLocale('ru'));

/** The declared domain of the semantic contract: every polyhedral section task of the library, every searched rival. */
// A pair with a recorded engine retirement has no searched rival to measure.
// The default tier searches the sampled tasks of the domain (`inSampledBook`).
const tasks = LIBRARY.filter(
  (task) =>
    (task.kind === 'section' || task.kind === 'section-kind') &&
    !/cylinder|cone|sphere/.test(task.id) &&
    !retiredLibraryMethod(task, 'synthetic'),
).filter(inSampledBook);
const OURS =
  /^Error: (Conclusion is not stated|Operand is not displayed|Missing finite displayed witness|Missing unique theorem owner|Missing theorem stage|Missing displayed name|Displayed (equation is false|relation uses a quantity|dependency order))/;

const covered = { tasks: 0, candidates: 0 };
const incomplete: string[] = [];
const KNOWN_INCOMPLETE: string[] = [];
const teaching = { tasks: 0, candidates: 0 };
/**
 * One search per task serves both contracts: every searched rival is fully measured for teaching
 * work (English pool) and none is rejected by the semantic contract. The Russian finalisation runs
 * on every fourth task in the default tier and on every task with `DEEP=1`.
 */
describe('derivation evidence and teaching-work coverage over the declared section domain', () => {
  it.each(tasks.map((task, index) => [task.id, task, index] as const))(
    '%s: every rival has complete teaching features and none is rejected by the semantic contract',
    (_id, task, index) => {
      const rejected: string[] = [];
      for (const locale of DEEP || index % 4 === 0 ? (['en', 'ru'] as const) : (['en'] as const)) {
        setAppLocale(locale);
        const input = canonicalFaces({ ...libraryInput(task).input, method: 'synthetic' as const });
        const prepared = prepareSection(
          { ...input, route: undefined },
          task.kind as 'section',
          task.kind === 'section' ? SECTION_AREA_PLANNERS : SECTION_KIND_PLANNERS,
        );
        if (prepared.status !== 'ready') return;
        let pool: CompetitionPool | undefined;
        solvePreparedSection(prepared, { observeCandidates: (observed) => (pool = observed) });
        expect(pool?.candidates.length, 'a ready task searches at least one rival').toBeGreaterThan(0);
        if (locale === 'en') {
          covered.tasks++;
          covered.candidates += pool!.candidates.length;
          teaching.tasks++;
          teaching.candidates += pool!.candidates.length;
          const unmeasured = pool!.candidates.flatMap((candidate) => {
            const quality = checkedTeachingQuality(candidate.plan.snapshot, candidate.proof, pool!.registry);
            return quality.status === 'measured' ? [] : quality.unknown;
          });
          expect(JSON.stringify(unmeasured), 'every rival has complete teaching features').toBe('[]');
        }
        let accepted = 0,
          complete = 0;
        for (const candidate of pool!.candidates) {
          try {
            const finalized = candidate.finalize!() as { readonly gaps: readonly string[] };
            accepted++;
            if (!finalized.gaps.length) complete++;
            // A gap is a completeness defect the competition prices; any other message is a false reject.
            // The semantic explanation reports what it cannot yet explain as a priced gap ('Semantic explanation: ...');
            // it is a completeness cost of that rival, not a rejection of the proof by the contract.
            for (const gap of finalized.gaps)
              if (!OURS.test('Error: ' + gap) && !gap.startsWith('Semantic explanation: ')) rejected.push(gap.slice(0, 200));
          } catch (error) {
            if (OURS.test(String(error))) rejected.push(String(error).slice(0, 200));
          }
        }
        expect(accepted, 'at least one rival is publishable').toBeGreaterThan(0);
        if (locale === 'en' && !complete) incomplete.push(task.id);
      }
      expect(rejected).toEqual([]);
    },
    120_000,
  );
  it('lists the tasks without any complete rival', () => {
    expect(incomplete.sort()).toEqual(KNOWN_INCOMPLETE);
  });
  it('is not vacuous: most of the library is ready and searched', () => {
    // The sampled default tier keeps only the tasks the solver proves in this domain, so its floor is three.
    expect(covered.tasks).toBeGreaterThanOrEqual(sweepSize(3, 40));
    expect(covered.candidates).toBeGreaterThanOrEqual(sweepSize(20, 350));
    expect(teaching.tasks).toBeGreaterThanOrEqual(sweepSize(3, 40));
    expect(teaching.candidates).toBeGreaterThanOrEqual(sweepSize(20, 350));
  });
});
