// The measurement grid (docs: src/solve/bench/grid.ts). Manual tool: a child process per batch of a figure chunk.
// Never run it together with vitest or a second grid run; results go to --out, only --write-baseline writes into the repository.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  assertGridSource,
  gridCheckpointPath,
  gridRunPath,
  identifyGridRun,
  lockGridOutput,
  openGridCheckpoints,
  publishGridCheckpoint,
  readGridCheckpoint,
} from './gridCheckpoints.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = fileURLToPath(import.meta.url);
const BASELINE = join(root, 'src/solve/bench/grid-baseline.json');
const MORE_WORK = 75;
const usage = `Usage: NODE_OPTIONS=--max-old-space-size=2500 npm run solve:grid -- --tier core|mid|full --out DIR
         [--figure cube,box,prism-3,...] [--kind angle-lines,...] [--compare baseline.json] [--write-baseline]
         [--batch N] [--stride N] [--no-review] [--fresh]
--out        directory outside the repository; checkpoints resume for the same code, scope, runtime and batch size
--compare    gate the run against a baseline (default: none); exit status 1 when the gate fails
--write-baseline  the core run on all figures and kinds becomes src/solve/bench/grid-baseline.json
--stride     measure every N-th case of each chunk (a sample of the large tiers)
--fresh      discard checkpoints for this run before measuring`;

function parse(argv) {
  const options = {
    tier: null,
    out: null,
    figure: null,
    kind: null,
    compare: null,
    write: false,
    batch: 200,
    stride: 1,
    review: null,
    fresh: false,
    child: null,
    run: null,
    stage: null,
  };
  const list = (v) => v.split(',').filter(Boolean);
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`Missing value for ${flag}`);
      return v;
    };
    if (flag === '--tier') options.tier = value();
    else if (flag === '--out') options.out = resolve(value());
    else if (flag === '--figure') options.figure = list(value());
    else if (flag === '--kind') options.kind = list(value());
    else if (flag === '--compare') options.compare = resolve(value());
    else if (flag === '--batch') options.batch = Number(value());
    else if (flag === '--stride') options.stride = Number(value());
    else if (flag === '--write-baseline') options.write = true;
    else if (flag === '--no-review') options.review = false;
    else if (flag === '--fresh') options.fresh = true;
    else if (flag === '--disable-recipes')
      throw new Error('--disable-recipes is retired; the current solver does not expose recipe-disable experiments.');
    else if (flag === '--child') options.child = value();
    else if (flag === '--run') options.run = value();
    else if (flag === '--stage') options.stage = value();
    else throw new Error(`Unknown option ${flag}`);
  }
  if (
    !['core', 'mid', 'full'].includes(options.tier) ||
    !options.out ||
    !Number.isInteger(options.batch) ||
    options.batch < 1 ||
    !Number.isInteger(options.stride) ||
    options.stride < 1
  )
    throw new Error('Expected --tier core|mid|full, --out DIR, a positive --batch and a positive --stride');
  const outFromRoot = relative(root, options.out);
  if (!isAbsolute(outFromRoot) && outFromRoot !== '..' && !outFromRoot.startsWith(`..${sep}`))
    throw new Error('--out must be outside the repository');
  if (options.write && (options.tier !== 'core' || options.figure || options.kind || options.review === false || options.stride !== 1))
    throw new Error('--write-baseline needs the whole core run: no --figure, --kind, --stride or --no-review');
  if (
    options.child
      ? !/^[\w-]+\/[\w-]+$/.test(options.child) || !/^[a-f\d]{64}$/.test(options.run ?? '') || !/^batch-[\w-]+$/.test(options.stage ?? '')
      : options.run || options.stage
  )
    throw new Error('Invalid internal checkpoint arguments');
  options.review ??= !options.figure && !options.kind;
  return options;
}

async function openServer() {
  return createServer({
    configFile: false,
    root,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    logLevel: 'silent',
  });
}
// ---- child: measure the unmeasured cases of one chunk ------------------------------------------------

async function runChild(options) {
  const server = await openServer();
  try {
    const grid = await server.ssrLoadModule('/src/solve/bench/gridCli.ts');
    const path = gridRunPath(options.out, options.run);
    const { rows } = readGridCheckpoint(gridCheckpointPath(path, options.child));
    let todo;
    if (options.child === 'review/review')
      todo = grid.REVIEW_INPUTS.map((review) => ({ key: review.task.id, run: () => grid.measureReviewTask(review) }));
    else {
      const [figure, variant] = options.child.split('/');
      const def = grid.GRID_FIGURES.find((d) => d.id === figure);
      const { cases } = grid.enumerateGrid(def, variant, {
        constructed: grid.gridConstructed(options.tier),
        kinds: options.kind ?? undefined,
      });
      todo = cases.filter((_, at) => at % options.stride === 0).map((c) => ({ key: c.key, run: () => grid.measureGridCase(c) }));
    }
    if (rows.some((row, at) => row.key !== todo[at]?.key)) throw new Error(`Checkpoint cases do not match ${options.child}`);
    const pending = todo.slice(rows.length);
    for (const item of pending.slice(0, options.batch)) {
      const measured = item.run();
      rows.push({ key: item.key, measured: { ...measured, elapsedMs: Math.round(measured.elapsedMs) } });
    }
    const complete = rows.length === todo.length;
    writeFileSync(join(path, options.stage, 'pending.json'), JSON.stringify({ complete, rows }), { flag: 'wx' });
    return complete ? 0 : MORE_WORK;
  } finally {
    await server.close();
  }
}

// ---- parent -----------------------------------------------------------------------------------------

function plan(options, grid) {
  const chunks = grid.GRID_FIGURES.filter((def) => !options.figure || options.figure.includes(def.id)).flatMap((def) =>
    grid.variantsOf(def, options.tier).map((variant) => `${def.id}/${variant}`),
  );
  if (options.figure) {
    const known = new Set(grid.GRID_FIGURES.map((d) => d.id));
    const bad = options.figure.filter((id) => !known.has(id));
    if (bad.length) throw new Error(`Unknown figure ${bad.join(', ')}`);
  }
  if (options.kind) {
    const bad = options.kind.filter((k) => !grid.GRID_KINDS.includes(k));
    if (bad.length) throw new Error(`Unknown kind ${bad.join(', ')}`);
  }
  return options.review ? [...chunks, 'review/review'] : chunks;
}

function git(args) {
  try {
    return execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

/** One input and one record per line, so a committed baseline diffs readably. */
function stringifyLines(doc) {
  const { inputs, records, ...head } = doc;
  const body = JSON.stringify(head).slice(1, -1);
  const lines = (items) => `[\n${items.map((item) => JSON.stringify(item)).join(',\n')}\n]`;
  return `{${body},\n"inputs":${lines(inputs)},\n"records":${lines(records)}}\n`;
}

async function runParent(options) {
  const run = identifyGridRun(root, options);
  const { source } = run.manifest;
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (options.write && source.worktree !== null) throw new Error('--write-baseline requires a clean committed tree');
  const unlock = lockGridOutput(options.out);
  try {
    const server = await openServer();
    let record;
    try {
      record = await server.ssrLoadModule('/src/solve/bench/gridCli.ts');
    } finally {
      await server.close();
    }
    assertGridSource(root, source);
    const chunks = plan(options, record);
    const path = openGridCheckpoints(options.out, run, options.fresh);
    const started = Date.now();
    const measured = [];
    for (const chunk of chunks) {
      const file = gridCheckpointPath(path, chunk);
      let checkpoint = readGridCheckpoint(file);
      while (!checkpoint.complete) {
        const stage = mkdtempSync(join(path, 'batch-'));
        try {
          const args = [
            '--max-old-space-size=2500',
            script,
            '--tier',
            options.tier,
            '--out',
            options.out,
            '--batch',
            String(options.batch),
            '--stride',
            String(options.stride),
            '--child',
            chunk,
            '--run',
            run.id,
            '--stage',
            basename(stage),
            ...(options.kind ? ['--kind', options.kind.join(',')] : []),
          ];
          const result = spawnSync(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'], cwd: root });
          const status = result.status;
          if (status !== 0 && status !== MORE_WORK) throw new Error(`Chunk ${chunk} failed (status ${status ?? result.signal})`);
          publishGridCheckpoint(root, source, join(stage, 'pending.json'), file);
        } finally {
          rmSync(stage, { recursive: true, force: true });
        }
        checkpoint = readGridCheckpoint(file);
        console.error(
          `[${Math.round((Date.now() - started) / 1000)}s] ${chunk}: ${checkpoint.rows.length} measured${checkpoint.complete ? '' : ', continuing'}`,
        );
      }
      for (const row of checkpoint.rows) measured.push(row.measured);
    }
    assertGridSource(root, source);
    const ids = new Set();
    for (const m of measured) {
      if (ids.has(m.exportInput.inputId)) throw new Error(`Duplicate input ${m.exportInput.inputId} (${m.exportInput.taskId})`);
      ids.add(m.exportInput.inputId);
    }
    const policy = record.gridPolicy(options.tier, options.figure, options.kind, options.stride);
    const { node, ...gridRuntime } = run.manifest.runtime;
    const doc = record.assembleGridExport(
      {
        role: options.write ? 'baseline' : 'candidate',
        commit: source.revision,
        branch,
        dirty: source.worktree !== null,
        collectedAt: null,
      },
      { ...policy, selection: { ...policy.selection, review: options.review } },
      {
        process: 'node tools/solve/grid.mjs, one child process per batch of a figure chunk',
        node,
        cache: 'cold per child process',
        note: `synthetic method only; checkpoint run ${run.id}`,
        gridRuntime,
      },
      measured,
    );
    const text = stringifyLines(doc);
    const suffix = `${options.figure || options.kind ? `-${[...(options.figure ?? []), ...(options.kind ?? [])].join('+')}` : options.review ? '' : '-no-review'}${options.stride > 1 ? `-s${options.stride}` : ''}`;
    writeFileSync(join(options.out, `grid-${options.tier}${suffix}.json`), text);
    const cells = record.summarizeGrid(doc);
    const summary = [record.formatHeadline(record.headline(cells)), record.formatReview(doc)].filter(Boolean).join('\n\n');
    writeFileSync(join(options.out, `summary-${options.tier}${suffix}.txt`), `${summary}\n\n${record.formatCells(cells)}\n`);
    console.log(summary);
    console.error(`${measured.length} inputs in ${Math.round((Date.now() - started) / 1000)} s; results in ${options.out}`);
    if (options.compare) {
      const baseline = JSON.parse(readFileSync(options.compare, 'utf8'));
      const gate = record.gridGate(baseline, doc);
      const { coverage } = gate;
      const report = [
        `records compared: ${coverage.comparedRecords}; inputs only in baseline: ${coverage.baselineOnlyInputs}; only in candidate: ${coverage.candidateOnlyInputs}; unmeasured records: ${coverage.unmeasuredRecords}`,
        `symmetry on shared records: ${coverage.comparedSymmetryPairs} pairs compared; only in baseline: ${coverage.baselineOnlySymmetryPairs}; only in candidate: ${coverage.candidateOnlySymmetryPairs}`,
        ...(coverage.timingSkipped.length
          ? [`timings incomparable for: ${coverage.timingSkipped.join(', ')} (runtime conditions: ${coverage.timingConditions})`]
          : []),
        `transitions: ${JSON.stringify(gate.counts)}`,
        gate.ok ? 'gate: ok' : `gate: FAILED\n  ${gate.failures.join('\n  ')}`,
      ].join('\n');
      const details = gate.regressions.map(({ kind, taskId, method, previousVerdict, verdict, image }) => {
        const comparison = previousVerdict ? `${previousVerdict} -> ${verdict}` : verdict;
        return `  ${taskId}/${method}: ${kind} (${comparison})${image ? `; image ${image}` : ''}`;
      });
      writeFileSync(join(options.out, `gate-${options.tier}${suffix}.txt`), [report, ...details, ''].join('\n'));
      console.log(`\n${report}`);
      if (!gate.ok) {
        process.exitCode = 1;
        return;
      }
    }
    if (options.write) {
      assertGridSource(root, source);
      writeFileSync(BASELINE, text);
    }
  } finally {
    unlock();
  }
}

try {
  const options = parse(process.argv.slice(2));
  if (options.child) process.exitCode = await runChild(options);
  else await runParent(options);
} catch (error) {
  if (process.argv.includes('--help')) console.log(usage);
  else {
    console.error(`solve:grid: ${error instanceof Error ? error.message : String(error)}\n${usage}`);
    process.exitCode = 2;
  }
}
