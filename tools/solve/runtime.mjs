// Latency observations, never a wall-clock acceptance gate. Run on an otherwise idle machine.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { availableParallelism, cpus, freemem, loadavg, platform, release, totalmem } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const execute = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
export const RUNTIME_CASES = [
  ...[
    ['cube-face-diagonals', 'synthetic'],
    ['cube-planes-angle', 'synthetic'],
    ['cube-distance-point-line', 'synthetic'],
    ['school-pyramid4-far-vertex-face-distance', 'synthetic'],
    ['school-pyramid4-far-vertex-face-distance', 'volume'],
    ['cube-section-triangle', 'coordinate'],
    ['supplement1-hexprism-a1b1d', 'synthetic'],
  ].map(([task, method]) => ({ id: `${task}/${method}`, scope: 'public-solve', task, method })),
  ...['cube', 'pyramid'].map((family) => ({
    id: `standalone-section/${family}`,
    scope: 'standalone-section',
    family,
    method: 'synthetic',
  })),
];
const usage = `Usage: npm run --silent solve:runtime -- [--cases id,id] [--samples N] [--cold-samples N] [--warmup N] [--memo-calls N] [--format table|json]
       npm run --silent solve:runtime -- --list
Defaults: samples=10, cold-samples=3, warmup=2, memo-calls=1000, format=table.
Cold process includes Node/Vite startup, imports, input assembly and first solve; cold solve excludes setup.
Uncached solves clone inputs before timing; memo samples time a batch and report milliseconds per call.
Standalone sections bypass public dispatch and have no memo mode. Results are observations, not performance targets.`;

export function parseRuntimeArguments(args) {
  if (args.length === 1 && ['--help', '--list'].includes(args[0])) return { action: args[0].slice(2) };
  const options = { samples: 10, coldSamples: 3, warmup: 2, memoCalls: 1000, format: 'table', cases: RUNTIME_CASES.map(({ id }) => id) };
  const integers = { '--samples': 'samples', '--cold-samples': 'coldSamples', '--warmup': 'warmup', '--memo-calls': 'memoCalls' };
  const seen = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i],
      value = args[i + 1];
    if (seen.has(flag) || value === undefined) throw new Error(`Missing value or duplicate option: ${flag}`);
    seen.add(flag);
    if (Object.hasOwn(integers, flag)) {
      const n = Number(value);
      if (!/^\d+$/u.test(value) || !Number.isSafeInteger(n) || n < (flag === '--warmup' ? 0 : 1))
        throw new Error(`Expected ${flag === '--warmup' ? 'a nonnegative' : 'a positive'} safe integer for ${flag}`);
      options[integers[flag]] = n;
    } else if (flag === '--format' && ['table', 'json'].includes(value)) options.format = value;
    else if (flag === '--cases') {
      const ids = value.split(',');
      if (!ids.length || new Set(ids).size !== ids.length || ids.some((id) => !RUNTIME_CASES.some((entry) => entry.id === id)))
        throw new Error('Expected distinct case IDs from --list');
      options.cases = ids;
    } else throw new Error(`Unknown option or invalid value: ${flag}`);
  }
  return { action: 'measure', ...options };
}

/** Nearest-rank percentiles retain every measured sample; no interpolation or discarded outliers. */
export function runtimeDistribution(samplesMs) {
  if (!samplesMs.length || samplesMs.some((n) => !Number.isFinite(n) || n < 0))
    throw new Error('Expected finite nonnegative timing samples');
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
  return { samples: sorted.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95), minMs: sorted[0], maxMs: sorted.at(-1), samplesMs };
}

export function runtimeObservations(values) {
  const groups = new Map();
  for (const value of values) {
    const key = JSON.stringify(value);
    const known = groups.get(key);
    if (known) known.samples += 1;
    else groups.set(key, { samples: 1, ...value });
  }
  return [...groups.values()];
}

const environment = () => ({
  node: process.version,
  platform: platform(),
  release: release(),
  architecture: process.arch,
  cpu: cpus()[0]?.model ?? null,
  logicalCpus: cpus().length,
  availableParallelism: availableParallelism(),
  totalMemoryBytes: totalmem(),
  freeMemoryBytes: freemem(),
  loadAverage: loadavg(),
});

async function measure(options) {
  const before = environment();
  const revision = (await execute('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim();
  const dirty = Boolean((await execute('git', ['status', '--porcelain'], { cwd: root })).stdout.trim());
  const cases = [];
  for (const id of options.cases) {
    const processTimes = [],
      coldTimes = [],
      observations = [];
    let repeated;
    for (let index = 0; index < options.coldSamples; index++) {
      console.error(`solve:runtime: ${id}, fresh process ${index + 1}/${options.coldSamples}`);
      const start = performance.now();
      const { stdout } = await execute(
        process.execPath,
        [
          fileURLToPath(new URL('./runtime-worker.mjs', import.meta.url)),
          JSON.stringify({ id, samples: 0, warmup: 0, memoCalls: options.memoCalls }),
        ],
        { cwd: root, maxBuffer: 16 * 1024 * 1024 },
      );
      const elapsed = performance.now() - start;
      const result = JSON.parse(stdout);
      processTimes.push(elapsed);
      coldTimes.push(result.coldMs);
      observations.push(result.coldObservation);
    }
    console.error(`solve:runtime: ${id}, warmed repeated modes`);
    const { stdout } = await execute(
      process.execPath,
      [
        fileURLToPath(new URL('./runtime-worker.mjs', import.meta.url)),
        JSON.stringify({ id, samples: options.samples, warmup: options.warmup, memoCalls: options.memoCalls }),
      ],
      { cwd: root, maxBuffer: 16 * 1024 * 1024 },
    );
    repeated = JSON.parse(stdout);
    cases.push({
      ...RUNTIME_CASES.find((entry) => entry.id === id),
      metadata: repeated.metadata,
      coldProcess: { ...runtimeDistribution(processTimes), observations: runtimeObservations(observations) },
      coldSolve: runtimeDistribution(coldTimes),
      uncached: repeated.uncached,
      memoized: repeated.memoized,
    });
  }
  return {
    schemaVersion: 1,
    timestamp: new Date().toISOString(),
    revision,
    dirty,
    environment: { before, after: environment() },
    options,
    methodology: {
      clock: 'node:perf_hooks performance.now; milliseconds',
      percentiles: 'nearest-rank; no outliers removed',
      coldProcess: 'fresh Node process through imports, input assembly, first solve and shutdown; no later repeats in that process',
      coldSolve: 'first solve after imports/input assembly in each fresh process; no warmup',
      uncached:
        'warmup then solve on a fresh structuredClone of the input per sample; cloning outside timer; includes preparation/search/replay/rendering/public decoration',
      memoized:
        'public solve on the already solved immutable input, timed in batches; per-call elapsed; includes public wrapper/decorations',
      order: 'serial cases; cold-only processes followed by one separate process for warm repeated modes',
      limits:
        'production defaults; standalone and searched public outcomes retain actual allocated per-plan limits and cap hits; public pre-search refusals are explicit',
      scope:
        'representative probes, not task-book exhaustiveness; Vite SSR tooling overhead is not browser startup; OS filesystem caches are not cleared',
      interpretation: 'machine observations only; no accepted product latency target or statistical confidence claim',
      garbageCollection: 'not forced; runtime, JIT and GC effects retained',
    },
    cases,
  };
}

function formatTable(report) {
  const lines = [
    `Node ${report.environment.before.node} | ${report.environment.before.cpu} | ${report.revision}${report.dirty ? ' (dirty)' : ''}`,
    'case | mode | n | p50 ms | p95 ms',
  ];
  for (const entry of report.cases) {
    for (const mode of ['coldProcess', 'coldSolve', 'uncached', 'memoized']) {
      const result = entry[mode];
      lines.push(
        `${entry.id} | ${mode} | ${result?.samples ?? '-'} | ${result?.p50Ms.toFixed(4) ?? '-'} | ${result?.p95Ms.toFixed(4) ?? '-'}`,
      );
    }
    lines.push(
      `  metadata: ${JSON.stringify(entry.metadata)}`,
      `  cold observations: ${JSON.stringify(entry.coldProcess.observations)}`,
      `  uncached observations: ${JSON.stringify(entry.uncached.observations)}`,
    );
  }
  lines.push(
    'Fresh-process timings include Vite/tooling. Use --format json for raw samples, actual search limits/caps or explicit no-search outcomes, environment and full methodology.',
  );
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let options;
  try {
    options = parseRuntimeArguments(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.message}\n${usage}`);
    process.exitCode = 2;
  }
  if (options?.action === 'help') console.log(usage);
  else if (options?.action === 'list') console.log(RUNTIME_CASES.map(({ id, scope }) => `${id} | ${scope}`).join('\n'));
  else if (options) {
    try {
      const report = await measure(options);
      console.log(options.format === 'json' ? JSON.stringify(report, null, 2) : formatTable(report));
      if (report.cases.some((entry) => [...entry.coldProcess.observations, ...entry.uncached.observations].some((value) => !value.success)))
        process.exitCode = 1;
    } catch (error) {
      console.error(`solve:runtime: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
