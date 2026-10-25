import { describe, expect, it } from 'vitest';
import { approximateBytes, RETENTION_CEILINGS } from './schoolProofAccounting';
import { atCeiling, LAST_WAVE, QUIET_WAVES, runWaves, type SearchProgress, type WaveOutcome } from './schoolProofSearchControl';

const none: WaveOutcome<string> = { found: [], newChoices: 0, macros: 0, bytes: 0 };
const start: SearchProgress = { wave: 1, quiet: 0, retention: { witnesses: 1, macros: 4, bytes: 1000 } };

/** A fake search source: wave n answers `outcomes[n - 1]`, or nothing when the script ran out. */
function source(
  outcomes: readonly Partial<WaveOutcome<string>>[],
  stream: (found: readonly string[], progress: SearchProgress) => boolean | void = () => undefined,
) {
  const ran: number[] = [];
  return {
    ran,
    run: {
      wave: (wave: number): WaveOutcome<string> => {
        ran.push(wave);
        return { ...none, ...outcomes[wave - 1] };
      },
      stream,
    },
  };
}

describe('the search waves', () => {
  it('stops after consecutive waves add no method choice, and any wave that adds one starts the count again', () => {
    const quiet = source([{}, { found: ['a'], newChoices: 2 }, {}, {}]);
    const result = runWaves(quiet.run, start);
    expect(result).toMatchObject({ end: 'quiet', progress: { wave: 5, quiet: QUIET_WAVES } });
    // The quiet wave before the fruitful one did not count towards the end.
    expect(quiet.ran).toEqual([1, 2, 3, 4]);
  });

  it('streams every wave at once, with the position from which it would resume', () => {
    const seen: { found: readonly string[]; progress: SearchProgress }[] = [];
    const run = source([{ found: ['a', 'b'], newChoices: 2 }], (found, progress) => void seen.push({ found, progress }));
    runWaves(run.run, start);
    expect(seen.map((entry) => entry.found)).toEqual([['a', 'b'], [], []]);
    expect(seen[0].progress).toMatchObject({ wave: 2, quiet: 0 });
    expect(seen.at(-1)!.progress).toMatchObject({ wave: 4, quiet: 2 });
  });

  it('runs the last wave and no further, however many choices keep appearing', () => {
    const endless = source(Array.from({ length: 20 }, () => ({ found: ['x'], newChoices: 1 })));
    const result = runWaves(endless.run, start);
    expect(result).toMatchObject({ end: 'waves' });
    expect(endless.ran).toEqual(Array.from({ length: LAST_WAVE }, (_, index) => index + 1));
  });

  it('resumes where a paused search was left', () => {
    const resumed = source([]);
    const result = runWaves(resumed.run, { wave: 3, quiet: 1, retention: start.retention });
    expect(resumed.ran).toEqual([3]);
    expect(result).toMatchObject({ end: 'quiet', progress: { wave: 4, quiet: 2 } });
  });

  it('is abandoned the moment the receiver refuses what a wave found', () => {
    const run = source(
      [
        { found: ['a'], newChoices: 1 },
        { found: ['b'], newChoices: 1 },
      ],
      () => false,
    );
    expect(runWaves(run.run, start)).toBe('abandoned');
    expect(run.ran).toEqual([1]);
  });

  it('is bounded by no clock: the same script ends the same way however long a wave takes', () => {
    let spent = 0;
    const slow = source([{ found: ['a'], newChoices: 1 }]);
    const wave = slow.run.wave;
    slow.run.wave = (n) => {
      spent += 10 * 60 * 1000;
      return wave(n);
    };
    expect(runWaves(slow.run, start)).toMatchObject({ end: 'quiet' });
    expect(spent).toBe(3 * 10 * 60 * 1000);
  });
});

describe('the memory ceilings', () => {
  it('stops before a wave once the accounted retention reaches a ceiling', () => {
    const heavy = source([{ found: ['a'], newChoices: 3, macros: 10, bytes: RETENTION_CEILINGS.bytes }]);
    const result = runWaves(heavy.run, start);
    expect(result).toMatchObject({ end: 'ceiling' });
    expect(heavy.ran).toEqual([1]);
  });

  it('counts witnesses, macros and bytes alike and refuses a search that begins at a ceiling', () => {
    const base = { witnesses: 0, macros: 0, bytes: 0 };
    expect(atCeiling(base)).toBe(false);
    expect(atCeiling({ ...base, witnesses: RETENTION_CEILINGS.witnesses })).toBe(true);
    expect(atCeiling({ ...base, macros: RETENTION_CEILINGS.macros })).toBe(true);
    expect(atCeiling({ ...base, bytes: RETENTION_CEILINGS.bytes })).toBe(true);
    const full = source([]);
    expect(runWaves(full.run, { wave: 1, quiet: 0, retention: { ...base, macros: RETENTION_CEILINGS.macros } })).toMatchObject({
      end: 'ceiling',
    });
    expect(full.ran).toEqual([]);
  });

  it('estimates retained bytes of plain data, counting shared structure once', () => {
    const shared = { text: 'x'.repeat(1000) };
    const once = approximateBytes([shared]);
    expect(once).toBeGreaterThanOrEqual(2000);
    expect(approximateBytes([shared, shared])).toBeLessThan(once + 100);
    expect(approximateBytes({ big: 12345678901234567890n, list: [1, 2, 3], map: new Map([['k', 'v']]), flag: true })).toBeGreaterThan(0);
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(approximateBytes(cycle)).toBeGreaterThan(0);
  });
});
