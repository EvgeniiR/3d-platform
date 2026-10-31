// The optimality gate: solves every in-scope task-book entry by the geometric method (and by volume where advertised),
// compares the proof with the textbook routes (`src/solve/bench/textbook-routes.json`) and prints a proxy verdict per entry.
// See `src/solve/bench/optimality.ts` for the definition. Takes a few minutes; worker processes share the entries.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_BASELINE = join(root, 'src/solve/bench/optimality-baseline.json');
const usage = `Usage: npm run solve:optimality -- [options]
  --jobs <n>            worker processes (default: half the cores, at most 8)
  --tasks <a,b>         only these entries
  --baseline <file>     compare with a saved baseline (default src/solve/bench/optimality-baseline.json when present)
  --no-baseline         do not compare
  --write-baseline <f>  save the rows as a baseline (default file when no path follows)
  --audit <f,...>       agent audit tables (jsonl) to calibrate the proxy against
  --json <file>         write the full rows
  --enroll-all          rank every domain by the teaching objective (measures the enrollment table)
  --verbose             list every entry`;

const args = process.argv.slice(2);
const options = {
  jobs: Math.min(8, Math.max(1, Math.floor(cpus().length / 2))),
  tasks: null,
  baseline: undefined,
  write: null,
  audit: [],
  json: null,
  verbose: false,
};
let worker = null;
for (let i = 0; i < args.length; i += 1) {
  const flag = args[i];
  const value = () => args[++i];
  if (flag === '--help') {
    console.log(usage);
    process.exit(0);
  } else if (flag === '--jobs') options.jobs = Number(value());
  else if (flag === '--tasks') options.tasks = value().split(',');
  else if (flag === '--baseline') options.baseline = value();
  else if (flag === '--no-baseline') options.baseline = null;
  else if (flag === '--write-baseline') options.write = args[i + 1] && !args[i + 1].startsWith('--') ? value() : DEFAULT_BASELINE;
  else if (flag === '--audit') options.audit = value().split(',');
  else if (flag === '--json') options.json = value();
  else if (flag === '--verbose') options.verbose = true;
  else if (flag === '--enroll-all') options.enrollAll = true;
  else if (flag === '--worker') worker = { index: Number(value()), count: Number(value()), out: value() };
  else {
    console.error(usage);
    process.exit(2);
  }
}

async function load() {
  const server = await createServer({
    configFile: false,
    root,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    logLevel: 'silent',
  });
  const gate = await server.ssrLoadModule('/src/solve/bench/optimality.ts');
  return { server, gate };
}

if (worker) {
  const { server, gate } = await load();
  const wanted = options.tasks ? new Set(options.tasks) : null;
  const tasks = gate.gateTasks().filter((task, at) => at % worker.count === worker.index && (!wanted || wanted.has(task.id)));
  const rows = [];
  for (const task of tasks) rows.push(gate.measureTask(task, options.enrollAll));
  writeFileSync(worker.out, JSON.stringify(rows));
  await server.close();
  process.exit(0);
}

const folder = mkdtempSync(join(tmpdir(), 'optimality-'));
const started = performance.now();
const outputs = Array.from({ length: options.jobs }, (_, index) => join(folder, `rows-${index}.json`));
await Promise.all(
  outputs.map(
    (out, index) =>
      new Promise((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [
            fileURLToPath(import.meta.url),
            '--worker',
            String(index),
            String(options.jobs),
            out,
            ...(options.tasks ? ['--tasks', options.tasks.join(',')] : []),
            ...(options.enrollAll ? ['--enroll-all'] : []),
          ],
          { stdio: ['ignore', 'inherit', 'inherit'] },
        );
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`worker ${index} exited with ${code}`))));
      }),
  ),
);
const { server, gate } = await load();
const order = new Map(gate.gateTasks().map((task, at) => [task.id, at]));
const rows = outputs.flatMap((file) => JSON.parse(readFileSync(file, 'utf8'))).sort((a, b) => order.get(a.task) - order.get(b.task));
rmSync(folder, { recursive: true, force: true });
const seconds = (performance.now() - started) / 1000;

const pad = (text, width) => String(text).padEnd(width);
const summary = gate.summarize(rows);
const line = (name, s) =>
  `${pad(name, 12)} entries ${s.entries}  solved ${s.solved}  optimal ${s.byVerdict.optimal}  too-long ${s.byVerdict['too-long']}  extra-tool ${s.byVerdict['extra-tool']}  refused ${s.byVerdict.refused}  | entries with an extra tool ${s.extraToolEntries}, with any general tool ${s.toolEntries}`;
console.log(`optimality gate: ${rows.length} in-scope entries in ${seconds.toFixed(0)} s`);
console.log(line('all', summary));
for (const collection of [...new Set(rows.map((row) => row.collection))])
  console.log(line(collection, gate.summarize(rows.filter((row) => row.collection === collection))));
console.log('extra tools by class:', JSON.stringify(summary.extraToolsByClass));
const slow = rows.flatMap((row) => row.runs.filter((run) => run.solved).map((run) => run.ms)).sort((a, b) => a - b);
if (slow.length)
  console.log(
    `first-proof time of ${slow.length} solves: median ${slow[Math.floor(slow.length / 2)].toFixed(0)} ms, max ${slow[slow.length - 1].toFixed(0)} ms, sum ${slow.reduce((a, b) => a + b, 0).toFixed(0)} ms`,
  );
if (options.verbose)
  for (const row of rows)
    console.log(
      `${pad(row.task, 52)} ${pad(row.verdict, 11)} ideas ${row.ideas ?? '-'} / board ${row.boardSteps ?? '-'}  tools [${row.tools}]  extra [${row.extraTools}]`,
    );
else
  for (const row of rows.filter((entry) => entry.verdict === 'extra-tool' || entry.verdict === 'too-long'))
    console.log(
      `  ${pad(row.verdict, 10)} ${pad(row.task, 52)} ideas ${row.ideas ?? '-'} / board ${row.boardSteps}  extra [${row.extraTools}]`,
    );

const baselineFile = options.baseline === undefined ? (existsSync(DEFAULT_BASELINE) ? DEFAULT_BASELINE : null) : options.baseline;
const slim = (row) => ({
  task: row.task,
  collection: row.collection,
  verdict: row.verdict,
  method: row.method,
  tools: row.tools,
  extraTools: row.extraTools,
  ideas: row.ideas,
  boardSteps: row.boardSteps,
  printedSteps: row.printedSteps,
});
if (baselineFile && !options.write) {
  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
  const before = gate.summarize(baseline.rows);
  const diff = (a, b) => (a === b ? `${b}` : `${a} -> ${b}`);
  console.log(`\nagainst baseline ${baseline.revision ?? '?'} (${baselineFile}):`);
  for (const key of ['optimal', 'too-long', 'extra-tool', 'refused'])
    console.log(`  ${pad(key, 11)} ${diff(before.byVerdict[key], summary.byVerdict[key])}`);
  console.log(
    `  entries with an extra tool ${diff(before.extraToolEntries, summary.extraToolEntries)}; with any general tool ${diff(before.toolEntries, summary.toolEntries)}`,
  );
  const changes = gate.compareRows(baseline.rows, rows);
  const lost = changes.filter((c) => c.from !== 'refused' && c.from !== 'out-of-scope' && c.to === 'refused');
  console.log(`  changed entries ${changes.length}, solved at baseline and now refused ${lost.length}`);
  for (const change of changes)
    console.log(`    ${pad(change.task, 52)} ${change.from} [${change.fromTools}] -> ${change.to} [${change.toTools}]`);
}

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
  const base =
    baselineFile && !options.write ? new Map(JSON.parse(readFileSync(baselineFile, 'utf8')).rows.map((row) => [row.task, row])) : null;
  for (const row of rows) {
    const reference = audit.get(row.task);
    if (!reference?.causeGroup) continue;
    const group = groups.get(reference.causeGroup) ?? { entries: 0, notOptimal: 0, baselineNotOptimal: 0, extra: 0, baselineExtra: 0 };
    group.entries++;
    if (row.verdict === 'too-long' || row.verdict === 'extra-tool') group.notOptimal++;
    if (row.extraTools.length) group.extra++;
    const earlier = base?.get(row.task);
    if (earlier && (earlier.verdict === 'too-long' || earlier.verdict === 'extra-tool')) group.baselineNotOptimal++;
    if (earlier?.extraTools.length) group.baselineExtra++;
    groups.set(reference.causeGroup, group);
  }
  console.log('  by audit cause group (core): entries, proxy not-optimal (baseline -> now), extra tool (baseline -> now)');
  for (const [name, g] of [...groups].sort())
    console.log(
      `    ${pad(name, 4)} ${pad(g.entries, 4)} ${base ? `${g.baselineNotOptimal} -> ` : ''}${g.notOptimal}   ${base ? `${g.baselineExtra} -> ` : ''}${g.extra}`,
    );
}

if (options.write) {
  const revision = (await import('node:child_process')).execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
  writeFileSync(
    options.write,
    JSON.stringify({ schemaVersion: 1, revision, rows: rows.map(slim) }, null, 0).replace(/\{"task"/g, '\n{"task"') + '\n',
  );
  console.log(`\nwrote baseline ${options.write}`);
}
if (options.json) writeFileSync(options.json, JSON.stringify(rows));
await server.close();
process.exit(0);
