// The optimality gate: solves every in-scope task-book entry by the geometric method (and by volume where advertised),
// compares the proof with the textbook routes (`src/solve/bench/textbook-routes.json`) and prints a proxy verdict per entry.
// See `src/solve/bench/optimality.ts` for the definition. Takes a few minutes; worker processes share the entries.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, normalizePath } from 'vite';
import { identifySolverSource } from './sourceIdentity.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const METHOD_BASELINE = join(root, 'src/solve/bench/optimality-method-baseline.json');
const LEGACY_BASELINE = join(root, 'src/solve/bench/optimality-baseline.json');
const OBSERVER = '/src/solve/bench/optimality.ts';
const BASELINE_TOOLS = '/src/solve/bench/optimalityBaseline.ts';
const usage = `Usage: npm run solve:optimality -- [options]
  --jobs <n>            worker processes (default: 1)
  --tasks <a,b>         only these entries
  --baseline <file>     compare with a saved baseline and exit 1 on regressions (default: both committed baselines)
  --no-baseline         do not compare
  --write-baseline [f]  save method evidence; without a path, update the committed method baseline after passing both gates
  --reference <rev>     measure an archived revision with the current observer and matching dependencies
  --audit <f,...>       agent audit tables (jsonl) to calibrate the proxy against
  --json <file>         write the full rows
  --enroll-all          rank every domain by the teaching objective (measures the enrollment table)
  --verbose             list every entry`;
const usageError = (message) => {
  console.error(`${message}\n${usage}`);
  process.exit(2);
};

const args = process.argv.slice(2);
const options = {
  jobs: 1,
  tasks: null,
  baseline: undefined,
  write: null,
  reference: null,
  audit: [],
  json: null,
  verbose: false,
};
let worker = null;
for (let i = 0; i < args.length; i += 1) {
  const flag = args[i];
  const value = () => {
    const next = args[++i];
    if (!next || next.startsWith('--')) usageError(`Missing value for ${flag}`);
    return next;
  };
  if (flag === '--help') {
    console.log(usage);
    process.exit(0);
  } else if (flag === '--jobs') options.jobs = Number(value());
  else if (flag === '--tasks') options.tasks = value().split(',');
  else if (flag === '--baseline') options.baseline = value();
  else if (flag === '--no-baseline') options.baseline = null;
  else if (flag === '--write-baseline') options.write = args[i + 1] && !args[i + 1].startsWith('--') ? value() : METHOD_BASELINE;
  else if (flag === '--reference') options.reference = value();
  else if (flag === '--audit') options.audit = value().split(',');
  else if (flag === '--json') options.json = value();
  else if (flag === '--verbose') options.verbose = true;
  else if (flag === '--enroll-all') options.enrollAll = true;
  else if (flag === '--worker') worker = { index: Number(value()), count: Number(value()), out: value() };
  else usageError(`Unknown option ${flag}`);
}
if (!Number.isSafeInteger(options.jobs) || options.jobs < 1) usageError('--jobs must be a positive integer');
if (options.tasks && (options.tasks.some((task) => !task) || new Set(options.tasks).size !== options.tasks.length))
  usageError('--tasks must contain distinct task IDs');
if (options.reference && (options.jobs !== 1 || worker)) usageError('--reference measures in one process');

// Resolve parent directory aliases. Baseline publication replaces the final path atomically.
function outputPath(file) {
  const path = resolve(file);
  try {
    return join(realpathSync(dirname(path)), basename(path));
  } catch (error) {
    if (error.code === 'ENOENT') usageError(`Output directory does not exist: ${dirname(path)}`);
    throw error;
  }
}
if (options.write) options.write = outputPath(options.write);
if (options.json) options.json = outputPath(options.json);
const writeCommitted = options.write === METHOD_BASELINE;
if (options.write === LEGACY_BASELINE || [METHOD_BASELINE, LEGACY_BASELINE].includes(options.json))
  usageError('Use --write-baseline to publish the committed method baseline and keep the historical baseline intact');
if (options.write && options.write === options.json) usageError('--json and --write-baseline require different paths');
if (writeCommitted && (options.tasks || options.enrollAll || options.reference || options.baseline !== undefined))
  usageError('Updating the committed method baseline requires the full production task book and both committed gates');
const source = options.write && !options.reference ? identifySolverSource(root) : null;
if (writeCommitted && source.worktree !== null) usageError('Updating the committed method baseline requires a clean committed tree');
const observerSource = options.write || options.reference ? readFileSync(join(root, OBSERVER), 'utf8') : null;

function writeAtomic(file, contents) {
  const stage = mkdtempSync(join(dirname(file), '.optimality-'));
  try {
    const pending = join(stage, 'output.json');
    writeFileSync(pending, contents);
    renameSync(pending, file);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function archiveReference(ref) {
  const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const revision = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).toString().trim();
  if (!git('show', `${revision}:package-lock.json`).equals(readFileSync(join(root, 'package-lock.json'))))
    throw Error('The reference revision requires a different package lock. Install its dependencies in a dedicated checkout.');
  const directory = mkdtempSync(join(tmpdir(), 'optimality-reference-'));
  try {
    const tar = join(directory, 'source.tar');
    git('archive', '--format=tar', '--output', tar, revision, 'src');
    execFileSync('tar', ['-xf', tar, '-C', directory], { stdio: ['ignore', 'pipe', 'pipe'] });
    rmSync(tar);
    symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'), 'junction');
    copyFileSync(join(root, BASELINE_TOOLS), join(directory, BASELINE_TOOLS));
    return { directory, revision };
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

async function load(reference) {
  const measurementRoot = reference?.directory ?? root;
  const observerId = normalizePath(join(measurementRoot, OBSERVER));
  const server = await createServer({
    configFile: false,
    root: measurementRoot,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    logLevel: 'silent',
    ...(reference && {
      plugins: [
        {
          name: 'reference-optimality-observer',
          enforce: 'pre',
          load: (id) => (id === observerId ? observerSource : null),
        },
      ],
    }),
  });
  try {
    const gate = await server.ssrLoadModule(OBSERVER);
    return { server, gate };
  } catch (error) {
    await server.close();
    throw error;
  }
}

const wanted = options.tasks ? new Set(options.tasks) : null;
const selectedTasks = (gate) => gate.gateTasks().filter((task) => !wanted || wanted.has(task.id));

if (worker) {
  const { server, gate } = await load();
  try {
    const tasks = selectedTasks(gate).filter((_, at) => at % worker.count === worker.index);
    writeFileSync(worker.out, JSON.stringify(tasks.map((task) => gate.measureTask(task, options.enrollAll))));
  } finally {
    await server.close();
  }
  process.exit(0);
}

async function measureWorkers(jobs) {
  const folder = mkdtempSync(join(tmpdir(), 'optimality-'));
  const workers = [];
  try {
    for (let index = 0; index < jobs; index += 1) {
      const out = join(folder, `rows-${index}.json`);
      const child = spawn(
        process.execPath,
        [
          ...process.execArgv,
          fileURLToPath(import.meta.url),
          '--worker',
          String(index),
          String(jobs),
          out,
          ...(options.tasks ? ['--tasks', options.tasks.join(',')] : []),
          ...(options.enrollAll ? ['--enroll-all'] : []),
        ],
        { stdio: ['ignore', 'inherit', 'inherit'] },
      );
      const done = new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => (code === 0 ? resolve() : reject(Error(`worker ${index} exited with ${code ?? signal}`))));
      });
      workers.push({ child, done, out });
    }
    await Promise.all(workers.map(({ done }) => done));
    return workers.flatMap(({ out }) => JSON.parse(readFileSync(out, 'utf8')));
  } finally {
    for (const { child } of workers) {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
    await Promise.allSettled(workers.map(({ done }) => done));
    rmSync(folder, { recursive: true, force: true });
  }
}

const started = performance.now();
const jobs = Math.min(options.jobs, options.tasks?.length ?? options.jobs);
let reference;
let server;
try {
  if (options.reference) reference = archiveReference(options.reference);
  const workerRows = jobs > 1 ? await measureWorkers(jobs) : null;
  const measurement = await load(reference);
  server = measurement.server;
  await report(measurement.gate, server, workerRows, started, reference);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
} finally {
  try {
    await server?.close();
  } finally {
    if (reference) rmSync(reference.directory, { recursive: true, force: true });
  }
}

async function report(gate, server, workerRows, started, reference) {
  const tasks = selectedTasks(gate);
  const order = new Map(tasks.map((task, at) => [task.id, at]));
  const unknown = options.tasks?.filter((task) => !order.has(task)) ?? [];
  if (unknown.length) throw Error(`Unknown or out-of-scope tasks: ${unknown.join(', ')}`);
  const baselineTools = await server.ssrLoadModule(BASELINE_TOOLS);
  const baselineFiles =
    options.baseline === undefined
      ? options.write && !writeCommitted
        ? []
        : [METHOD_BASELINE, LEGACY_BASELINE]
      : options.baseline
        ? [resolve(options.baseline)]
        : [];
  const selected = wanted ?? undefined;
  const baselines = baselineFiles.map((file) => ({
    file,
    baseline: baselineTools.parseOptimalityBaseline(JSON.parse(readFileSync(file, 'utf8'))),
  }));
  const methodReference = baselines.find(({ file }) => file === METHOD_BASELINE)?.baseline;
  if (methodReference) baselineTools.assertProductionOptimalityBaseline(methodReference);
  if (selected && options.baseline && !baselines[0].baseline.rows.some((row) => selected.has(row.task)))
    throw Error('The explicit baseline has no entries for the selected tasks');
  const rows = workerRows
    ? workerRows.sort((a, b) => order.get(a.task) - order.get(b.task))
    : tasks.map((task) => gate.measureTask(task, options.enrollAll));
  if (rows.length !== tasks.length || rows.some((row, at) => row.task !== tasks[at].id)) {
    throw Error('The workers did not return exactly the requested task rows');
  }
  const seconds = (performance.now() - started) / 1000;
  const verdicts = ['optimal', 'too-long', 'extra-tool', 'published-gaps', 'unmeasured', 'refused'];

  const pad = (text, width) => String(text).padEnd(width);
  const summary = gate.summarize(rows);
  const line = (name, s) =>
    `${pad(name, 12)} entries ${s.entries}  solved ${s.solved}  ${verdicts.map((key) => `${key} ${s.byVerdict[key]}`).join('  ')}  | entries with an extra tool ${s.extraToolEntries}, with any general tool ${s.toolEntries}`;
  console.log(`optimality gate: ${rows.length} in-scope entries in ${seconds.toFixed(0)} s`);
  console.log(line('all', summary));
  for (const collection of [...new Set(rows.map((row) => row.collection))])
    console.log(line(collection, gate.summarize(rows.filter((row) => row.collection === collection))));
  console.log('extra tools by class:', JSON.stringify(summary.extraToolsByClass));
  const slow = rows.flatMap((row) => row.runs.filter((run) => run.solved).map((run) => run.ms)).sort((a, b) => a - b);
  if (slow.length)
    console.log(
      `total solve time of ${slow.length} solves: median ${slow[Math.floor(slow.length / 2)].toFixed(0)} ms, max ${slow[slow.length - 1].toFixed(0)} ms, sum ${slow.reduce((a, b) => a + b, 0).toFixed(0)} ms`,
    );
  if (options.verbose)
    for (const row of rows)
      console.log(
        `${pad(row.task, 52)} ${pad(row.verdict, 11)} ideas ${row.ideas ?? '-'} / board ${row.boardSteps ?? '-'}  tools [${row.tools}]  extra [${row.extraTools}]`,
      );
  else
    for (const row of rows.filter((entry) => !['optimal', 'refused', 'out-of-scope'].includes(entry.verdict)))
      console.log(
        `  ${pad(row.verdict, 10)} ${pad(row.task, 52)} ideas ${row.ideas ?? '-'} / board ${row.boardSteps}  extra [${row.extraTools}]`,
      );

  function reportBaseline({ file, baseline }) {
    const baselineRows = baseline.rows.filter((row) => !selected || selected.has(row.task));
    const before = gate.summarize(baselineRows);
    const baselineTasks = new Set(baselineRows.map((row) => row.task));
    const comparableRows = rows.filter((row) => baselineTasks.has(row.task));
    const after = gate.summarize(comparableRows);
    const diff = (a, b) => (a === b ? `${b}` : `${a} -> ${b}`);
    console.log(`\nagainst baseline ${baseline.revision ?? '?'} (${file}):`);
    console.log(`  ${comparableRows.length} of ${rows.length} measured tasks have baseline entries.`);
    if (baseline.schemaVersion === 1)
      console.log('  Legacy baseline records only the best task verdict. Per-method evidence is unavailable.');
    else if (baseline.measurement)
      console.log(
        `  Per-method evidence from ${baseline.measurement.ranking}, ${baseline.measurement.scope}${baseline.measurement.worktree ? ' (modified tree)' : ''}.`,
      );
    for (const key of verdicts) console.log(`  ${pad(key, 11)} ${diff(before.byVerdict[key], after.byVerdict[key])}`);
    console.log(
      `  entries with an extra tool ${diff(before.extraToolEntries, after.extraToolEntries)}; with any general tool ${diff(before.toolEntries, after.toolEntries)}`,
    );
    const changes = gate.compareRows(baselineRows, comparableRows);
    console.log(`  changed entries ${changes.length}`);
    for (const change of changes)
      console.log(`    ${pad(change.task, 52)} ${change.from} [${change.fromTools}] -> ${change.to} [${change.toTools}]`);
    const losses = baselineTools.optimalityRegressions(baseline, rows, selected);
    const previousLosses =
      baseline.schemaVersion === 1 && methodReference
        ? baselineTools.historicalOptimalityLosses(baseline, methodReference, selected)
        : new Set();
    const carried = losses.filter((loss) => previousLosses.has(loss));
    if (carried.length)
      console.log(`  ${carried.length} historical loss(es) already present at ${methodReference.revision}\n    ${carried.join('\n    ')}`);
    const regressions = losses.filter((loss) => !previousLosses.has(loss));
    if (regressions.length) {
      console.error(`Optimality gate: ${regressions.length} regression(s)\n  ${regressions.join('\n  ')}`);
      process.exitCode = 1;
    } else if (options.baseline && !comparableRows.length) throw Error('The explicit baseline has no entries for the measured tasks');
    return baselineRows;
  }
  const [baselineRows] = baselines.map(reportBaseline);

  if (options.audit.length) {
    const audit = gate.bestAudit(
      options.audit
        .flatMap((file) =>
          readFileSync(file, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((text) => JSON.parse(text)),
        )
        .filter((row) => row.method === 'synthetic' || row.method === 'volume'),
    );
    const agreement = gate.auditAgreement(rows, audit);
    console.log(
      `\naudit calibration: ${agreement.agree} of ${agreement.compared} entries agree (${((100 * agreement.agree) / agreement.compared).toFixed(1)}%)`,
    );
    console.log('  audit>proxy', JSON.stringify(agreement.matrix));
    const byTask = new Map(rows.map((row) => [row.task, row]));
    for (const item of agreement.disagreements) {
      const row = byTask.get(item.task);
      console.log(
        `    ${pad(item.task, 52)} audit ${pad(item.audit, 11)} proxy ${pad(row.verdict, 10)} ideas ${row.ideas ?? '-'} / board ${row.boardSteps}  tools [${row.tools}]`,
      );
    }
    const groups = new Map();
    const base = baselineRows ? new Map(baselineRows.map((row) => [row.task, row])) : null;
    for (const row of rows) {
      const reference = audit.get(row.task);
      if (!reference?.causeGroup) continue;
      const group = groups.get(reference.causeGroup) ?? { entries: 0, notOptimal: 0, baselineNotOptimal: 0, extra: 0, baselineExtra: 0 };
      group.entries++;
      if (['too-long', 'extra-tool', 'published-gaps'].includes(row.verdict)) group.notOptimal++;
      if (row.extraTools.length) group.extra++;
      const earlier = base?.get(row.task);
      if (earlier && ['too-long', 'extra-tool', 'published-gaps'].includes(earlier.verdict)) group.baselineNotOptimal++;
      if (earlier?.extraTools.length) group.baselineExtra++;
      groups.set(reference.causeGroup, group);
    }
    console.log('  by audit cause group (core): entries, proxy not-optimal (baseline -> now), extra tool (baseline -> now)');
    for (const [name, g] of [...groups].sort())
      console.log(
        `    ${pad(name, 4)} ${pad(g.entries, 4)} ${base ? `${g.baselineNotOptimal} -> ` : ''}${g.notOptimal}   ${base ? `${g.baselineExtra} -> ` : ''}${g.extra}`,
      );
  }

  if (options.write && !process.exitCode) {
    if (!reference) {
      const currentSource = identifySolverSource(root);
      if (currentSource.revision !== source.revision || currentSource.worktree !== source.worktree)
        throw Error('The source changed during measurement. Rerun before writing an optimality baseline.');
    }
    const observer = createHash('sha256').update(observerSource).digest('hex');
    const saved = baselineTools.createOptimalityBaseline(rows, reference?.revision ?? source.revision, {
      ranking: options.enrollAll ? 'enroll-all' : 'production',
      scope: selected ? 'selected' : 'task-book',
      observer,
      node: process.version,
      worktree: reference ? null : source.worktree,
    });
    writeAtomic(options.write, JSON.stringify(saved).replace(/\{"task"/g, '\n{"task"') + '\n');
    console.log(`\nwrote baseline ${options.write}`);
  }
  if (options.json) writeAtomic(options.json, JSON.stringify(rows));
}
