import { DEVELOPMENT_CASES, DEVELOPMENT_CORPUS, DEVELOPMENT_CORPUS_ID, FOCUSED_DEVELOPMENT_IDS } from './development-corpus.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { pairedRuntimeOrder, parseRuntimeArguments, RUNTIME_CASES, runtimeDistribution, runtimeObservations } from './runtime.mjs';

function runRuntime(args) {
  const directory = mkdtempSync(join(tmpdir(), 'runtime-cli-test-'));
  const stdout = join(directory, 'stdout');
  const stderr = join(directory, 'stderr');
  const descriptors = [];
  try {
    descriptors.push(openSync(stdout, 'w'));
    descriptors.push(openSync(stderr, 'w'));
    const cli = fileURLToPath(new URL('./runtime.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [cli, ...args], { stdio: ['ignore', ...descriptors], timeout: 15_000 });
    assert.ifError(result.error);
    return { status: result.status, stdout: readFileSync(stdout, 'utf8'), stderr: readFileSync(stderr, 'utf8') };
  } finally {
    descriptors.forEach(closeSync);
    rmSync(directory, { recursive: true, force: true });
  }
}

test('runtime CLI validates all numeric ranges, cases, formats and duplicate flags before loading solvers', () => {
  const defaults = parseRuntimeArguments([]);
  assert.equal(defaults.action, 'measure');
  assert.deepEqual(
    defaults.cases,
    RUNTIME_CASES.filter((entry) => !DEVELOPMENT_CASES.includes(entry)).map(({ id }) => id),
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
    '--baseline-root',
    '../previous',
    '--pause-ms',
    '200',
    '--heap-mib',
    '1024',
  ]);
  assert.equal(options.samples, 1);
  assert.equal(options.coldSamples, 2);
  assert.equal(options.warmup, 0);
  assert.equal(options.memoCalls, 3);
  assert.equal(options.format, 'json');
  assert.equal(options.baselineRoot, '../previous');
  assert.equal(options.pauseMs, 200);
  assert.equal(options.heapMiB, 1024);
  assert.deepEqual(options.cases, [RUNTIME_CASES[0].id]);
  for (const flag of ['--samples', '--cold-samples', '--warmup', '--memo-calls', '--pause-ms', '--heap-mib']) {
    for (const value of ['-1', '1.5', 'NaN', 'Infinity', '1e3', '9007199254740992', ''])
      assert.throws(() => parseRuntimeArguments([flag, value]));
    assert.throws(() => parseRuntimeArguments([flag]));
    assert.throws(() => parseRuntimeArguments([flag, '1', flag, '2']));
    if (['--samples', '--warmup', '--pause-ms'].includes(flag)) assert.doesNotThrow(() => parseRuntimeArguments([flag, '0']));
    else assert.throws(() => parseRuntimeArguments([flag, '0']));
  }
  for (const args of [
    ['--cases', ''],
    ['--cases', 'missing'],
    ['--cases', `${RUNTIME_CASES[0].id},${RUNTIME_CASES[0].id}`],
    ['--cases', `${RUNTIME_CASES[0].id},`],
    ['--format', 'csv'],
    ['--baseline-root', ''],
    ['--pause-ms', '2147483648'],
    ['--unknown', '1'],
    ['--list', '--format', 'json'],
  ])
    assert.throws(() => parseRuntimeArguments(args));
  const invalid = runRuntime(['--cold-samples', '0']);
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, '');
  assert.match(invalid.stderr, /positive safe integer/u);
  const list = runRuntime(['--list']);
  assert.equal(list.status, 0);
  for (const { id } of RUNTIME_CASES) assert.ok(list.stdout.includes(id));
});

test('paired runtime trials alternate which checkout runs first', () => {
  assert.deepEqual(
    Array.from({ length: 4 }, (_, index) => pairedRuntimeOrder(index)),
    [
      ['baseline', 'current'],
      ['current', 'baseline'],
      ['baseline', 'current'],
      ['current', 'baseline'],
    ],
  );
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

test('development manifest is fixed, complete and independently partitioned before solving', () => {
  assert.match(DEVELOPMENT_CORPUS_ID, /^[a-f0-9]{64}$/u);
  assert.equal(DEVELOPMENT_CORPUS.boxGrid.configurations, 64);
  const boxes = DEVELOPMENT_CASES.filter((entry) => entry.id.startsWith('development/box/'));
  assert.equal(boxes.length, 128);
  assert.equal(new Set(boxes.map((entry) => entry.fixture.id)).size, 64);
  assert.equal(new Set(RUNTIME_CASES.map((entry) => entry.id)).size, RUNTIME_CASES.length);
  assert.ok(DEVELOPMENT_CASES.every((entry) => ['held-out', 'calibration'].includes(entry.membership) && entry.obligation));
  assert.deepEqual(parseRuntimeArguments(['--focused']).cases, FOCUSED_DEVELOPMENT_IDS);
  assert.ok(FOCUSED_DEVELOPMENT_IDS.length < DEVELOPMENT_CASES.length);
  assert.deepEqual(parseRuntimeArguments(['--manifest']), { action: 'manifest' });
});

test('every fixed development case assembles through the public library input contract without solving', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../../', import.meta.url)),
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const { LIBRARY, loadLibraryTask } = await server.ssrLoadModule('/src/tasks/library.ts');
    const { taskSolveInput } = await server.ssrLoadModule('/src/tasks/taskSolveInput.ts');
    for (const entry of DEVELOPMENT_CASES) {
      const task = entry.fixture ?? LIBRARY.find(({ id }) => id === entry.task);
      assert.ok(task, entry.id);
      const loaded = loadLibraryTask(task);
      assert.ok(loaded.ok, entry.id);
      const { scene, slots, statement } = loaded.loaded;
      assert.ok(
        taskSolveInput({
          scene,
          slots,
          taskKind: task.kind,
          scale: { kind: 'plain' },
          statement: { mode: 'scene', edited: false, nodes: statement },
        }),
        entry.id,
      );
    }
  } finally {
    await server.close();
  }
});
