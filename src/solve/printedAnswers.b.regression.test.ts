import { describe, expect, it } from 'vitest';
import { DEEP } from '../test/deep.testSupport';
import { WORLDS, newStats, spaces, sweepKind } from './printedAnswers.testSupport';

/**
 * Part b of the sweep of printed answers outside the task book (see
 * `printedAnswers.testSupport.ts`): one test per figure and kind, three files so that the
 * figures are swept in parallel workers. The default tier samples 6 cells per figure and
 * kind (3 for `section`); `DEEP=1` samples 120.
 */
describe('the answers the platform prints, swept outside the task book (part b)', () => {
  const stats = newStats();
  const worlds = [3, 4, 5].map((index) => WORLDS()[index]);
  for (const w of worlds) {
    describe(w.label, () => {
      for (const [kind, space] of spaces(w)) {
        it(`${kind}: methods agree and print the figure's number`, async () => {
          await sweepKind(w, kind, space, stats);
        }, 1_800_000);
      }
    });
  }

  it('agrees across methods, prints the number the figure has, and reads every answer', () => {
    expect(stats.disagreements.slice(0, 10)).toEqual([]);
    expect(stats.wrong.slice(0, 10)).toEqual([]);
    expect(stats.unread.slice(0, 10)).toEqual([]);
    // Every configured figure/kind keeps its bounded sample; most of it solves and is checked
    // against the independent arithmetic oracle.
    expect(stats.solved).toBeGreaterThan(stats.scheduled * 1.2);
    expect(stats.checked).toBeGreaterThan(stats.scheduled * 1.2);
    expect(stats.compared).toBeGreaterThan(0);
    // The trace method is compared in part a (the default sample of this part holds too few plane-and-segment cells); `DEEP=1` compares all four here.
    expect(stats.comparedMethods).toEqual(
      new Set(DEEP ? ['coordinate', 'synthetic', 'volume', 'traces'] : ['coordinate', 'synthetic', 'volume']),
    );
    // The trace method really answers the plane-and-segment questions on edges, and is compared there.
    if (DEEP) expect(stats.tracedSegments).toBeGreaterThan(0);
  });
});
