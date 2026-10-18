import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseRuntimeArguments, RUNTIME_CASES, runtimeDistribution, runtimeObservations } from './runtime.mjs';

test('runtime CLI validates all numeric ranges, cases, formats and duplicate flags before loading solvers', () => {
  const defaults = parseRuntimeArguments([]);
  assert.equal(defaults.action, 'measure');
  assert.deepEqual(
    defaults.cases,
    RUNTIME_CASES.map(({ id }) => id),
  );
  assert.deepEqual(parseRuntimeArguments(['--help']), { action: 'help' });
  assert.deepEqual(parseRuntimeArguments(['--list']), { action: 'list' });
  const options = parseRuntimeArguments([
    '--samples',
    '1',
    '--cold-samples',
    '2',
    '--warmup',
    '0',
    '--memo-calls',
    '3',
    '--cases',
    RUNTIME_CASES[0].id,
    '--format',
    'json',
  ]);
  assert.equal(options.samples, 1);
  assert.equal(options.coldSamples, 2);
  assert.equal(options.warmup, 0);
  assert.equal(options.memoCalls, 3);
  assert.equal(options.format, 'json');
  assert.deepEqual(options.cases, [RUNTIME_CASES[0].id]);
  for (const flag of ['--samples', '--cold-samples', '--warmup', '--memo-calls']) {
    for (const value of ['-1', '1.5', 'NaN', 'Infinity', '1e3', '9007199254740992', ''])
      assert.throws(() => parseRuntimeArguments([flag, value]));
    assert.throws(() => parseRuntimeArguments([flag]));
    assert.throws(() => parseRuntimeArguments([flag, '1', flag, '2']));
    if (flag !== '--warmup') assert.throws(() => parseRuntimeArguments([flag, '0']));
  }
  for (const args of [
    ['--cases', ''],
    ['--cases', 'missing'],
    ['--cases', `${RUNTIME_CASES[0].id},${RUNTIME_CASES[0].id}`],
    ['--cases', `${RUNTIME_CASES[0].id},`],
    ['--format', 'csv'],
    ['--unknown', '1'],
    ['--list', '--format', 'json'],
  ])
    assert.throws(() => parseRuntimeArguments(args));
  const cli = fileURLToPath(new URL('./runtime.mjs', import.meta.url));
  const invalid = spawnSync(process.execPath, [cli, '--samples', '0'], { encoding: 'utf8' });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, '');
  assert.match(invalid.stderr, /positive safe integer/u);
  const list = spawnSync(process.execPath, [cli, '--list'], { encoding: 'utf8' });
  assert.equal(list.status, 0);
  for (const { id } of RUNTIME_CASES) assert.ok(list.stdout.includes(id));
});

test('nearest-rank runtime percentiles preserve input order, zeros and outliers without wall-time thresholds', () => {
  const samples = [100, 0, 3, 1, 2];
  assert.deepEqual(runtimeDistribution(samples), { samples: 5, p50Ms: 2, p95Ms: 100, minMs: 0, maxMs: 100, samplesMs: samples });
  assert.deepEqual(samples, [100, 0, 3, 1, 2]);
  assert.equal(runtimeDistribution([1, 2, 3, 4]).p50Ms, 2);
  assert.equal(runtimeDistribution(Array.from({ length: 20 }, (_, i) => i + 1)).p95Ms, 19);
  for (const values of [[], [-1], [NaN], [Infinity]]) assert.throws(() => runtimeDistribution(values));
});

test('runtime diagnostics retain distinct outcomes and unavailable public search data', () => {
  const unmeasured = { success: true, search: null };
  const capped = { success: false, search: { stats: { caps: ['proposals'] } } };
  assert.deepEqual(runtimeObservations([unmeasured, capped, unmeasured]), [
    { samples: 2, ...unmeasured },
    { samples: 1, ...capped },
  ]);
});
