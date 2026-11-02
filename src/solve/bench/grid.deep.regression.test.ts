/**
 * The gate of `grid.md` section 6 on the `core` grid: no wrong answer, no new refusal, no loss of success, no more
 * unnatural proofs or symmetry mismatches, and the time limits, against `grid-baseline.json`. The grid takes about
 * half an hour and its own child processes, so it runs only under `DEEP=1` (`npm run test:deep`); it is also
 * `npm run solve:grid -- --tier core --out DIR --compare src/solve/bench/grid-baseline.json`.
 */
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { capturedProcess } from '../../test/capturedProcess';
import { DEEP } from '../../test/deep.testSupport';
import { validateComparisonExport } from './comparisonExport';

describe.skipIf(!DEEP)('core grid against its baseline', () => {
  it('keeps the gate', { timeout: 3 * 60 * 60 * 1000 }, async () => {
    const out = mkdtempSync(join(tmpdir(), 'solve-grid-'));
    const baseline = new URL('./grid-baseline.json', import.meta.url).pathname;
    const child = capturedProcess(process.execPath, [
      '--max-old-space-size=2500',
      'tools/solve/grid.mjs',
      '--tier',
      'core',
      '--out',
      out,
      '--compare',
      baseline,
    ]);
    onTestFinished(child.kill);
    const run = await child.result;
    expect(run.stdout, run.stderr).toContain('gate: ok');
    expect(run.status, run.stdout).toBe(0);
    validateComparisonExport(JSON.parse(readFileSync(join(out, 'grid-core.json'), 'utf8')));
  });
});
