// Historical tuple arrays and versioned printed-record dumps share the same length statistics.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STATUSES = ['ok', 'refused', 'error', 'load-error', 'input-error'];
const METHODS = ['synthetic', 'traces', 'volume', 'coordinate'];
const validCount = (value) => Number.isSafeInteger(value) && value >= 0;
const nonempty = (value) => typeof value === 'string' && value.length > 0;

export function summarizeCorpus(input) {
  const complete = !Array.isArray(input);
  if (complete && (input?.schemaVersion !== 1 || !Array.isArray(input.records)))
    throw new Error('Expected a schemaVersion 1 corpus or historical tuple array');
  const rows = complete ? input.records : input;
  const seen = new Set();
  const records = rows.map((row, index) => {
    const r = complete
      ? row
      : Array.isArray(row) && row.length === 5
        ? { task: row[0], method: row[1], kind: row[2], status: row[3], stepCount: row[4] }
        : null;
    if (
      !r ||
      !nonempty(r.task) ||
      !METHODS.includes(r.method) ||
      !nonempty(r.kind) ||
      !STATUSES.includes(r.status) ||
      !validCount(r.stepCount) ||
      (r.status !== 'ok' && r.stepCount !== 0)
    )
      throw new Error(`Invalid corpus row ${index}`);
    const key = JSON.stringify([r.task, r.method]);
    if (seen.has(key)) throw new Error(`Duplicate task/method at row ${index}`);
    seen.add(key);
    if (complete) {
      const diagnostic = r.diagnostics;
      if (
        !Array.isArray(r.steps) ||
        r.steps.length !== r.stepCount ||
        diagnostic?.oneDimensionSteps?.status !== 'heuristic' ||
        !Array.isArray(diagnostic.oneDimensionSteps.stepIds) ||
        !diagnostic.oneDimensionSteps.stepIds.every(nonempty) ||
        !['heuristic', 'not-applicable'].includes(diagnostic?.volumeMethodHonesty?.status) ||
        !['formula-present', 'formula-not-detected', null].includes(diagnostic.volumeMethodHonesty.finding)
      )
        throw new Error(`Invalid printed record at row ${index}`);
    }
    return r;
  });
  const totals = Object.fromEntries(STATUSES.map((status) => [status, records.filter((r) => r.status === status).length]));
  totals.records = records.length;
  totals.tasks = new Set(records.map((r) => r.task)).size;
  totals.failures = totals.error + totals['load-error'] + totals['input-error'];
  const grouped = (keyOf) => {
    const groups = new Map();
    for (const r of records) {
      const key = keyOf(r);
      const group = groups.get(key) ?? [];
      group.push(r);
      groups.set(key, group);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([, group]) => lengthStats(group, complete));
  };
  return {
    schemaVersion: 1,
    source: complete ? 'records' : 'tuples',
    totals,
    families: grouped((r) => `${r.kind} | ${r.method}`),
    methods: grouped((r) => r.method).map(({ kind: _kind, ...s }) => s),
    diagnostics: diagnostics(records, complete),
  };
}

function lengthStats(records, complete) {
  const ok = records.filter((r) => r.status === 'ok');
  const ns = ok.map((r) => r.stepCount).sort((a, b) => a - b);
  // Matches historical stats.mjs, including its upper median for even-sized families.
  const q = (p) => (ns.length ? ns[Math.min(ns.length - 1, Math.floor(p * ns.length))] : null);
  const longest = ok.reduce((best, r) => (!best || r.stepCount > best.stepCount ? r : best), null);
  return {
    kind: records[0].kind,
    method: records[0].method,
    n: ok.length,
    median: q(0.5),
    p90: q(0.9),
    max: q(1),
    longestTask: longest?.task ?? null,
    share12Plus: ok.length ? ok.filter((r) => r.stepCount >= 12).length / ok.length : null,
    refused: records.filter((r) => r.status === 'refused').length,
    failures: records.filter((r) => !['ok', 'refused'].includes(r.status)).length,
    diagnostics: diagnostics(records, complete),
  };
}

function diagnostics(records, complete) {
  if (!complete)
    return { status: 'unavailable', oneDimensionSteps: null, solutionsWithOneDimensionSteps: null, volumeFormulaNotDetected: null };
  const ok = records.filter((r) => r.status === 'ok');
  return {
    status: 'heuristic',
    oneDimensionSteps: ok.reduce((n, r) => n + r.diagnostics.oneDimensionSteps.stepIds.length, 0),
    solutionsWithOneDimensionSteps: ok.filter((r) => r.diagnostics.oneDimensionSteps.stepIds.length).length,
    volumeFormulaNotDetected: ok.filter((r) => r.diagnostics.volumeMethodHonesty.finding === 'formula-not-detected').map((r) => r.task),
  };
}

function table(stats) {
  return [
    'kind | method | n | median | p90 | max | longest task',
    ...stats.families
      .filter((s) => s.n)
      .map((s) => `${s.kind} | ${s.method} | ${s.n} | ${s.median} | ${s.p90} | ${s.max} | ${s.longestTask}`),
    '--- by method: n, median, p90, max, share of solutions with 12+ steps',
    ...stats.methods.filter((s) => s.n).map((s) => `${s.method} ${s.n} ${s.median} ${s.p90} ${s.max} ${s.share12Plus.toFixed(2)}`),
    `--- refused: ${stats.totals.refused} errors: ${stats.totals.failures}`,
    `--- diagnostics: ${JSON.stringify(stats.diagnostics)}`,
  ].join('\n');
}

/** Injectable I/O exercises CLI exit codes without starting solver or subprocess workers. */
export function runStats(
  args,
  io = { read: (path) => readFileSync(path === '-' ? 0 : path, 'utf8'), out: console.log, err: console.error },
) {
  const usage = 'Usage: npm run --silent solve:stats -- <dump.json|-> [--format json|table]';
  if (args.length === 1 && args[0] === '--help') {
    io.out(usage);
    return 0;
  }
  if (![1, 3].includes(args.length) || (args.length === 3 && (args[1] !== '--format' || !['json', 'table'].includes(args[2])))) {
    io.err(usage);
    return 2;
  }
  try {
    const stats = summarizeCorpus(JSON.parse(io.read(args[0])));
    io.out(args[2] === 'table' ? table(stats) : JSON.stringify(stats, null, 2));
    if (stats.totals.failures) {
      io.err(`solve:stats: ${stats.totals.failures} failed task/method records (see stdout)`);
      return 1;
    }
    return 0;
  } catch (error) {
    io.err(`solve:stats: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runStats(process.argv.slice(2));
}
