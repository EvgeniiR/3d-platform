// The measurement grid (docs: src/solve/bench/grid.ts). Manual tool: one child process per figure chunk, checkpoints per case.
// Never run it together with vitest or a second grid run; results go to --out, only --write-baseline writes into the repository.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = fileURLToPath(import.meta.url);
const BASELINE = join(root, 'src/solve/bench/grid-baseline.json');
const MORE_WORK = 75;
const usage = `Usage: NODE_OPTIONS=--max-old-space-size=2500 npm run solve:grid -- --tier core|mid|full --out DIR
         [--figure cube,box,prism-3,...] [--kind angle-lines,...] [--compare baseline.json] [--write-baseline]
         [--batch N] [--stride N] [--no-review] [--fresh] [--disable-recipes id,id] [--no-tier]
--out        directory of checkpoints and results (outside the repository); a finished chunk is skipped on a rerun
--compare    gate the run against a baseline (default: none); exit status 1 when the gate fails
--write-baseline  the core run on all figures and kinds becomes src/solve/bench/grid-baseline.json
--stride     measure every N-th case of each chunk (a sample of the large tiers)
--fresh      discard the checkpoints of --out first
--disable-recipes  drop these recipe ids (and their alternatives) from every plan pool, to compare a retirement; not a baseline
--no-tier    search all plans of a family in one pool, as if no family were tiered (the audit run of the tiering policy); not a baseline`;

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
    disabled: [],
    noTier: false,
    child: null,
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
    else if (flag === '--disable-recipes') options.disabled = list(value());
    else if (flag === '--no-tier') options.noTier = true;
    else if (flag === '--child') options.child = value();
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
  if (options.write && (options.tier !== 'core' || options.figure || options.kind || options.review === false || options.stride !== 1))
    throw new Error('--write-baseline needs the whole core run: no --figure, --kind, --stride or --no-review');
  if (options.write && (options.disabled.length || options.noTier))
    throw new Error('--write-baseline records the production configuration: no --disable-recipes or --no-tier');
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
const switchesOf = (options) => ({ disabledRecipes: [...options.disabled].sort(), noTier: options.noTier });
/** Checkpoints of runs with other switches never mix: the directory name carries them. */
const disabledTag = (options) => {
  const joined = [...options.disabled].sort().join('+');
  return joined.length <= 60 ? joined : `${joined.slice(0, 40)}~${createHash('sha1').update(joined).digest('hex').slice(0, 12)}`;
};
const tierDir = (options) =>
  `${options.tier}${options.stride > 1 ? `-s${options.stride}` : ''}${options.disabled.length ? `-no-${disabledTag(options)}` : ''}${options.noTier ? '-notier' : ''}`;
const checkpointOf = (options, chunk) => join(options.out, 'chunks', tierDir(options), `${chunk.replace('/', '__')}.jsonl`);
const readLines = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

// ---- child: measure the unmeasured cases of one chunk ------------------------------------------------

async function runChild(options) {
  const server = await openServer();
  try {
    const load = (name) => server.ssrLoadModule(`/src/solve/bench/${name}.ts`);
    const grid = await load('grid');
    const record = await load('gridRecord');
    const legacy = await server.ssrLoadModule('/src/solve/planning/techniques/legacy.ts');
    const tiers = await server.ssrLoadModule('/src/solve/planning/techniques/tiers.ts');
    const scoped = (run) =>
      legacy.withDisabledRecipes(options.disabled, () => (options.noTier ? tiers.withTiering(() => false, run) : run()));
    const file = checkpointOf(options, options.child);
    mkdirSync(dirname(file), { recursive: true });
    const done = new Set(readLines(file).map((line) => line.key));
    let todo;
    if (options.child === 'review/review')
      todo = record.REVIEW_INPUTS.map((review) => ({ key: review.task.id, run: () => scoped(() => record.measureReviewTask(review)) }));
    else {
      const [figure, variant] = options.child.split('/');
      const def = grid.GRID_FIGURES.find((d) => d.id === figure);
      const { cases } = grid.enumerateGrid(def, variant, {
        constructed: grid.gridConstructed(options.tier),
        kinds: options.kind ?? undefined,
      });
      todo = cases
        .filter((_, at) => at % options.stride === 0)
        .map((c) => ({ key: c.key, run: () => scoped(() => record.measureGridCase(c)) }));
    }
    const pending = todo.filter((item) => !done.has(item.key));
    for (const item of pending.slice(0, options.batch)) {
      const measured = item.run();
      appendFileSync(file, `${JSON.stringify({ key: item.key, measured: { ...measured, elapsedMs: Math.round(measured.elapsedMs) } })}\n`);
    }
    if (pending.length > options.batch) return MORE_WORK;
    writeFileSync(`${file}.done`, `${todo.length}\n`);
    return 0;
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
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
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
  const server = await openServer();
  let grid, record, comparison;
  try {
    grid = await server.ssrLoadModule('/src/solve/bench/grid.ts');
    record = await server.ssrLoadModule('/src/solve/bench/gridRecord.ts');
    comparison = await server.ssrLoadModule('/src/solve/bench/comparisonExport.ts');
  } finally {
    await server.close();
  }
  mkdirSync(options.out, { recursive: true });
  const lock = join(options.out, '.lock');
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'));
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {
      /* stale lock */
    }
    if (alive) throw new Error(`Another grid run (pid ${pid}) owns ${options.out}`);
  }
  writeFileSync(lock, String(process.pid));
  try {
    if (options.fresh) rmSync(join(options.out, 'chunks', tierDir(options)), { recursive: true, force: true });
    const chunks = plan(options, grid);
    const started = Date.now();
    for (const chunk of chunks) {
      const file = checkpointOf(options, chunk);
      while (!existsSync(`${file}.done`)) {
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
          ...(options.kind ? ['--kind', options.kind.join(',')] : []),
          ...(options.disabled.length ? ['--disable-recipes', options.disabled.join(',')] : []),
          ...(options.noTier ? ['--no-tier'] : []),
        ];
        const result = spawnSync(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'], cwd: root });
        const status = result.status;
        console.error(
          `[${Math.round((Date.now() - started) / 1000)}s] ${chunk}: ${readLines(file).length} measured${status === MORE_WORK ? ', continuing' : ''}`,
        );
        if (status !== 0 && status !== MORE_WORK) throw new Error(`Chunk ${chunk} failed (status ${status ?? result.signal})`);
      }
    }
    const measured = chunks.flatMap((chunk) => readLines(checkpointOf(options, chunk)).map((line) => line.measured));
    const ids = new Set();
    for (const m of measured) {
      if (ids.has(m.exportInput.inputId)) throw new Error(`Duplicate input ${m.exportInput.inputId} (${m.exportInput.taskId})`);
      ids.add(m.exportInput.inputId);
    }
    const sha = git(['rev-parse', 'HEAD']);
    const doc = record.assembleGridExport(
      {
        role: options.write ? 'baseline' : 'candidate',
        commit: sha,
        branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
        dirty: !!git(['status', '--porcelain']),
        collectedAt: null,
      },
      record.gridPolicy(options.tier, options.figure, options.kind, options.stride, switchesOf(options)),
      {
        process: 'node tools/solve/grid.mjs, one child process per figure chunk',
        node: process.version,
        cache: 'cold per child process',
        note: 'synthetic method only',
      },
      measured,
    );
    const text = stringifyLines(doc);
    const suffix = `${options.disabled.length ? `-no-${disabledTag(options)}` : ''}${options.noTier ? '-notier' : ''}${options.figure || options.kind ? `-${[...(options.figure ?? []), ...(options.kind ?? [])].join('+')}` : ''}${options.stride > 1 ? `-s${options.stride}` : ''}`;
    writeFileSync(join(options.out, `grid-${options.tier}${suffix}.json`), text);
    if (options.write) writeFileSync(BASELINE, text);
    const cells = record.summarizeGrid(doc);
    const summary = [record.formatHeadline(record.headline(cells)), record.formatReview(doc)].filter(Boolean).join('\n\n');
    writeFileSync(join(options.out, `summary-${options.tier}${suffix}.txt`), `${summary}\n\n${record.formatCells(cells)}\n`);
    console.log(summary);
    console.error(`${measured.length} inputs in ${Math.round((Date.now() - started) / 1000)} s; results in ${options.out}`);
    if (options.compare) {
      const baseline = JSON.parse(readFileSync(options.compare, 'utf8'));
      const gate = record.gridGate(baseline, doc);
      const report = [
        `transitions: ${JSON.stringify(gate.counts)}`,
        gate.ok ? 'gate: ok' : `gate: FAILED\n  ${gate.failures.join('\n  ')}`,
      ].join('\n');
      writeFileSync(join(options.out, `gate-${options.tier}${suffix}.txt`), `${report}\n`);
      console.log(`\n${report}`);
      if (!gate.ok) process.exitCode = 1;
    }
  } finally {
    rmSync(lock, { force: true });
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
