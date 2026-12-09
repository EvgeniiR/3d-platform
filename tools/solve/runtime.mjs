import { DEVELOPMENT_CASES, DEVELOPMENT_CORPUS, DEVELOPMENT_CORPUS_ID, FOCUSED_DEVELOPMENT_IDS } from './development-corpus.mjs';
// Latency observations, never a wall-clock acceptance gate. Run on an otherwise idle machine.
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, cpus, freemem, loadavg, platform, release, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
const worker = fileURLToPath(new URL('./runtime-worker.mjs', import.meta.url));
export const RUNTIME_CASES = [
  ...DEVELOPMENT_CASES,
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
const usage = `Usage: npm run --silent solve:runtime -- [--cases id,id] [--samples N] [--cold-samples N] [--warmup N] [--memo-calls N] [--format table|json] [--profile on|off]
       [--baseline-root PATH] [--pause-ms N] [--heap-mib N]
       npm run --silent solve:runtime -- --list|--manifest|--focused
Development cases are opt-in via --cases development or named IDs; --focused runs a small diagnostic sample, including refusals.
Defaults: samples=10, cold-samples=3, warmup=2, memo-calls=1000, format=table.
Cold process includes Node/Vite startup, imports, input assembly and first solve; cold solve excludes setup.
Samples set to zero skip the repeated modes. Cold samples run in separate processes.
Warm answer-cache misses clone inputs outside the timer and may reuse the source agenda.
Workers run serially with a 1536 MiB old-space cap and report process peak RSS. A baseline root is sampled in alternating order.
Standalone sections bypass public dispatch and have no memo mode. Results are observations, not performance targets.`;

export function parseRuntimeArguments(args) {
  if (args.length === 1 && ['--help', '--list', '--manifest', '--focused'].includes(args[0]))
    return args[0] === '--focused'
      ? {
          ...parseRuntimeArguments([
            '--cases',
            FOCUSED_DEVELOPMENT_IDS.join(','),
            '--samples',
            '1',
            '--cold-samples',
            '1',
            '--warmup',
            '0',
            '--memo-calls',
            '1',
            '--profile',
            'on',
          ]),
          focused: true,
        }
      : { action: args[0].slice(2) };
  const options = {
    samples: 10,
    coldSamples: 3,
    warmup: 2,
    memoCalls: 1000,
    pauseMs: 0,
    heapMiB: 1536,
    format: 'table',
    profile: 'off',
    cases: RUNTIME_CASES.filter((entry) => !DEVELOPMENT_CASES.includes(entry)).map(({ id }) => id),
  };
  const integers = {
    '--samples': 'samples',
    '--cold-samples': 'coldSamples',
    '--warmup': 'warmup',
    '--memo-calls': 'memoCalls',
    '--pause-ms': 'pauseMs',
    '--heap-mib': 'heapMiB',
  };
  const allowZero = new Set(['--samples', '--warmup', '--pause-ms']);
  const seen = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i],
      value = args[i + 1];
    if (seen.has(flag) || value === undefined) throw new Error(`Missing value or duplicate option: ${flag}`);
    seen.add(flag);
    if (Object.hasOwn(integers, flag)) {
      const n = Number(value);
      if (!/^\d+$/u.test(value) || !Number.isSafeInteger(n) || n < (allowZero.has(flag) ? 0 : 1))
        throw new Error(`Expected ${allowZero.has(flag) ? 'a nonnegative' : 'a positive'} safe integer for ${flag}`);
      if (flag === '--pause-ms' && n > 2_147_483_647) throw new Error('Pause exceeds the Node timer range');
      options[integers[flag]] = n;
    } else if (flag === '--format' && ['table', 'json'].includes(value)) options.format = value;
    else if (flag === '--profile' && ['on', 'off'].includes(value)) options.profile = value;
    else if (flag === '--baseline-root' && value.trim()) options.baselineRoot = value;
    else if (flag === '--cases') {
      const ids = value === 'development' ? DEVELOPMENT_CASES.map(({ id }) => id) : value.split(',');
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

function checkoutMetadata(path, output) {
  const git = (...args) => {
    const stdout = openSync(output, 'w');
    try {
      const result = spawnSync('git', args, { cwd: path, stdio: ['ignore', stdout, 'ignore'] });
      return result.status === 0 ? readFileSync(output, 'utf8').trim() : null;
    } finally {
      closeSync(stdout);
    }
  };
  const revision = git('rev-parse', 'HEAD');
  return { root: path, revision, dirty: revision === null ? null : git('status', '--porcelain') !== '' };
}

/** Alternate order for sequential pairs so one checkout does not always follow the other. */
export function pairedRuntimeOrder(index) {
  return index % 2 === 0 ? ['baseline', 'current'] : ['current', 'baseline'];
}

/** A result file keeps timing inputs and potentially large observations independent of child stdout. */
async function runWorker(options, request, output) {
  rmSync(output, { force: true });
  const start = performance.now();
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [`--max-old-space-size=${options.heapMiB}`, worker, JSON.stringify({ ...request, output })], {
      cwd: request.root,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`Worker exited with ${signal ?? code} for ${request.id} at ${request.root}`));
    });
  });
  const elapsed = performance.now() - start;
  return { ...JSON.parse(readFileSync(output, 'utf8')), elapsed };
}

function summarizeCase(entry, cold, repeated) {
  return {
    ...entry,
    metadata: cold[0].metadata,
    coldProcess: {
      ...runtimeDistribution(cold.map((sample) => sample.elapsed)),
      observations: runtimeObservations(cold.map((sample) => sample.coldObservation)),
    },
    coldSolve: runtimeDistribution(cold.map((sample) => sample.coldMs)),
    warmAnswerMiss: repeated?.warmAnswerMiss ?? null,
    memoized: repeated?.memoized ?? null,
    peakRssKiB: { coldProcesses: cold.map((sample) => sample.peakRssKiB), repeatedProcess: repeated?.peakRssKiB ?? null },
  };
}

async function measure(options) {
  const before = environment();
  const directory = mkdtempSync(join(tmpdir(), 'solve-runtime-'));
  let current, baseline;
  try {
    const output = join(directory, 'result.json');
    current = { ...checkoutMetadata(root, output), cases: [] };
    if (options.baselineRoot) {
      const baselineRoot = realpathSync(options.baselineRoot);
      if (baselineRoot === root) throw new Error('Baseline root must be a different checkout or source archive');
      baseline = { ...checkoutMetadata(baselineRoot, output), cases: [] };
    }
    const checkouts = { current, baseline };
    let runIndex = 0;
    const order = () => (baseline ? pairedRuntimeOrder(runIndex++) : ['current']);
    let firstWorker = true;
    const sample = async (name, id, samples, warmup, label) => {
      if (!firstWorker && options.pauseMs) await pause(options.pauseMs);
      firstWorker = false;
      console.error(`solve:runtime: ${name}, ${id}, ${label}`);
      return runWorker(
        options,
        { root: checkouts[name].root, id, samples, warmup, memoCalls: options.memoCalls, profile: options.profile },
        output,
      );
    };
    for (const id of options.cases) {
      const cold = { current: [], baseline: [] };
      const repeated = {};
      for (let index = 0; index < options.coldSamples; index++)
        for (const name of order()) cold[name].push(await sample(name, id, 0, 0, `fresh process ${index + 1}/${options.coldSamples}`));
      if (options.samples)
        for (const name of order()) repeated[name] = await sample(name, id, options.samples, options.warmup, 'warm repeats');
      const entry = RUNTIME_CASES.find((item) => item.id === id);
      current.cases.push(summarizeCase(entry, cold.current, repeated.current));
      if (baseline) baseline.cases.push(summarizeCase(entry, cold.baseline, repeated.baseline));
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  return {
    schemaVersion: 3,
    corpus: { id: DEVELOPMENT_CORPUS_ID, version: DEVELOPMENT_CORPUS.version },
    timestamp: new Date().toISOString(),
    revision: current.revision,
    dirty: current.dirty,
    environment: { before, after: environment() },
    options,
    methodology: {
      profiling:
        'Opt-in synchronous nested spans. Agenda cursor resumes time theorem proposals and premise enumeration. Construction acquisition includes optional definition admission, and inference admission includes original checks and record storage. Proof extraction, candidate materialization and verification, independent replay, presentation and final formatting have separate spans. Inclusive times overlap and exclusive times subtract instrumented children. Spans include alternative methods run to explain a refusal. Search counters describe the retained outcome. Timings include observation overhead.',
      clock: 'node:perf_hooks performance.now; milliseconds',
      percentiles: 'nearest-rank; no outliers removed',
      coldProcess: 'fresh Node process through imports, input assembly, first solve and shutdown; no later repeats in that process',
      coldSolve: 'first solve after imports/input assembly in each fresh process; no warmup',
      warmAnswerMiss:
        'warmup, then clone the input outside the timer for each solve. Public answer memo misses, but a retained source agenda or other solver caches may be reused. Standalone cases can also reuse internal solver state.',
      memoized:
        'public solve on the already solved immutable input, timed in batches; per-call elapsed; includes public wrapper/decorations',
      order:
        'serial workers with the requested pause outside the timer. For a baseline, pair each case and cold sample and alternate which checkout goes first. A separate process measures all warm repeats.',
      peakRssKiB:
        'OS process high-water resident memory, including Node, Vite and all solves in that worker. The heap cap applies to V8 old space, which is part of RSS.',
      limits:
        'production defaults; standalone and searched public outcomes retain actual allocated per-plan limits and cap hits; public pre-search refusals are explicit',
      scope:
        'representative probes, not task-book exhaustiveness; Vite SSR tooling overhead is not browser startup; OS filesystem caches are not cleared',
      interpretation: 'machine observations only; no accepted product latency target or statistical confidence claim',
      garbageCollection: 'not forced; runtime, JIT and GC effects retained',
    },
    coverage: {
      measuredCaseIds: options.cases,
      unmeasuredDevelopmentCaseIds: DEVELOPMENT_CASES.filter(({ id }) => !options.cases.includes(id)).map(({ id }) => id),
    },
    cases: current.cases,
    ...(baseline ? { baseline } : {}),
  };
}

function formatTable(report) {
  const lines = [
    `Node ${report.environment.before.node} | ${report.environment.before.cpu} | ${report.revision}${report.dirty ? ' (dirty)' : ''}`,
    `Development corpus ${report.corpus.id} | measured ${report.coverage.measuredCaseIds.length} | unmeasured development cases ${report.coverage.unmeasuredDevelopmentCaseIds.length}`,
    ...(report.baseline ? [`Baseline ${report.baseline.root} | ${report.baseline.revision ?? 'source archive'}`] : []),
    'case | checkout | mode | n | p50 ms | p95 ms',
  ];
  for (const [name, cases] of [
    ['current', report.cases],
    ['baseline', report.baseline?.cases ?? []],
  ])
    for (const entry of cases) {
      for (const mode of ['coldProcess', 'coldSolve', 'warmAnswerMiss', 'memoized']) {
        const result = entry[mode];
        lines.push(
          `${entry.id} | ${name} | ${mode} | ${result?.samples ?? '-'} | ${result?.p50Ms.toFixed(4) ?? '-'} | ${result?.p95Ms.toFixed(4) ?? '-'}`,
        );
      }
      lines.push(
        `  metadata: ${JSON.stringify(entry.metadata)}`,
        `  process peak RSS (KiB): ${JSON.stringify(entry.peakRssKiB)}`,
        `  cold observations: ${JSON.stringify(entry.coldProcess.observations)}`,
        ...(entry.warmAnswerMiss ? [`  warm answer-cache misses: ${JSON.stringify(entry.warmAnswerMiss.observations)}`] : []),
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
  else if (options?.action === 'manifest') console.log(JSON.stringify({ id: DEVELOPMENT_CORPUS_ID, ...DEVELOPMENT_CORPUS }, null, 2));
  else if (options?.action === 'list') console.log(RUNTIME_CASES.map(({ id, scope }) => `${id} | ${scope}`).join('\n'));
  else if (options) {
    try {
      const report = await measure(options);
      console.log(options.format === 'json' ? JSON.stringify(report, null, 2) : formatTable(report));
      if (
        !options.focused &&
        report.cases.some((entry) =>
          [...entry.coldProcess.observations, ...(entry.warmAnswerMiss?.observations ?? [])].some((value) => !value.success),
        )
      )
        process.exitCode = 1;
    } catch (error) {
      console.error(`solve:runtime: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
