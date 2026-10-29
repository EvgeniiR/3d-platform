import { describe, expect, it } from 'vitest';
import { approximateBytes, RETENTION_CEILINGS } from './schoolProofAccounting';
import { atCeiling, runSearchSlice, runWaves, type SearchProgress, type WaveOutcome } from './schoolProofSearchControl';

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

describe('resumable search allowances', () => {
  it('continues through silent slices and the old final-wave boundary until the producer reports completion', () => {
    const run = source([...Array.from({ length: 12 }, () => ({})), { end: 'exhausted' }]);
    expect(runWaves(run.run, start)).toMatchObject({ end: 'exhausted', progress: { wave: 14, quiet: 13 } });
    expect(run.ran).toHaveLength(13);
  });
  it('streams each completed allowance with cumulative retention and the next cursor', () => {
    const seen: SearchProgress[] = [];
    const run = source(
      [{ found: ['a'], newChoices: 1, macros: 2, bytes: 10 }, { end: 'generator-limit' }],
      (_, progress) => void seen.push(progress),
    );
    expect(runWaves(run.run, start)).toMatchObject({ end: 'generator-limit' });
    expect(seen[0]).toMatchObject({ wave: 2, quiet: 0, retention: { witnesses: 2, macros: 6, bytes: 1010 } });
    expect(seen[1]).toMatchObject({ wave: 3, quiet: 1 });
  });
  it('returns after one slice without declaring pending work exhausted', () => {
    const run = source([]);
    expect(runSearchSlice(run.run, { ...start, wave: 20, quiet: 19 })).toEqual({ progress: { ...start, wave: 21, quiet: 20 } });
    expect(run.ran).toEqual([20]);
  });
  it('abandons immediately when the receiver rejects a batch', () => {
    const run = source([{ found: ['a'] }], () => false);
    expect(runWaves(run.run, start)).toBe('abandoned');
    expect(run.ran).toEqual([1]);
  });
});

describe('the memory ceilings', () => {
  it('stops before a wave once the accounted retention reaches a ceiling', () => {
    const heavy = source([{ found: ['a'], newChoices: 3, macros: 10, bytes: RETENTION_CEILINGS.bytes }]);
    const result = runWaves(heavy.run, start);
    expect(result).toMatchObject({ end: 'ceiling' });
    expect(heavy.ran).toEqual([1]);
  });

  it('keeps the source-owned aggregate recovery inventory distinct from ordinary retention', () => {
    const retention = { witnesses: RETENTION_CEILINGS.witnesses, macros: RETENTION_CEILINGS.macros, bytes: RETENTION_CEILINGS.bytes };
    const ceilings = { witnesses: 2 * retention.witnesses, macros: 2 * retention.macros, bytes: 2 * retention.bytes };
    const run = source([{ end: 'generator-limit' }]);
    expect(runSearchSlice({ ...run.run, ceilings }, { ...start, retention })).toMatchObject({ end: 'generator-limit' });
    expect(run.ran).toEqual([1]);
    expect(atCeiling(retention)).toBe(true);
    expect(atCeiling(retention, ceilings)).toBe(false);
    expect(atCeiling(ceilings, ceilings)).toBe(true);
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
