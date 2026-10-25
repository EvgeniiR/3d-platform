/**
 * The gate of `grid.md` section 6 on the `core` grid: no wrong answer, no new refusal, no loss of success, no more
 * unnatural proofs or symmetry mismatches, and the time limits, against `grid-baseline.json`. The grid takes about
 * half an hour and its own child processes, so it runs only under `DEEP=1` (`npm run test:deep`); it is also
 * `npm run solve:grid -- --tier core --out DIR --compare src/solve/bench/grid-baseline.json`.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEEP } from '../../test/deep.testSupport';
import { validateComparisonExport } from './comparisonExport';

describe.skipIf(!DEEP)('core grid against its baseline', () => {
  it('keeps the gate', { timeout: 3 * 60 * 60 * 1000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'solve-grid-'));
    const baseline = new URL('./grid-baseline.json', import.meta.url).pathname;
    const run = spawnSync(
      process.execPath,
      ['--max-old-space-size=2500', 'tools/solve/grid.mjs', '--tier', 'core', '--out', out, '--compare', baseline],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
    expect(run.stdout, run.stderr).toContain('gate: ok');
    expect(run.status, run.stdout).toBe(0);
    validateComparisonExport(JSON.parse(readFileSync(join(out, 'grid-core.json'), 'utf8')));
  });
});
