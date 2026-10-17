import assert from 'node:assert/strict';
import { test } from 'vitest';
// @ts-expect-error The Node CLI is JavaScript; exercise its runtime validation through the public entry points.
import { summarizeCorpus, runStats } from '../../../tools/solve/stats.mjs';

const cli = (args: string[], input?: string) => {
  let stdout = '',
    stderr = '';
  const status = runStats(args, {
    read: () => input,
    out: (text: string) => {
      stdout += text;
    },
    err: (text: string) => {
      stderr += text;
    },
  });
  return { status, stdout, stderr };
};
const tuple = (task: string, count: number, status = 'ok') => [task, 'coordinate', 'angle-lines', status, count];
const diagnostic = {
  oneDimensionSteps: { status: 'heuristic', stepIds: ['edge'] },
  volumeMethodHonesty: { status: 'not-applicable', volumeFormulaStepIds: [], finding: null },
};

test('historical upper median, p90, maximum and stable first longest task', () => {
  const stats = summarizeCorpus([tuple('a', 2), tuple('b', 12), tuple('c', 4), tuple('d', 12), tuple('e', 0, 'refused')]);
  assert.deepEqual(stats.totals, { ok: 4, refused: 1, error: 0, 'load-error': 0, 'input-error': 0, records: 5, tasks: 5, failures: 0 });
  assert.equal(stats.families[0].median, 12);
  assert.equal(stats.families[0].p90, 12);
  assert.equal(stats.families[0].longestTask, 'b');
  assert.equal(stats.methods[0].share12Plus, 0.5);
  assert.equal(stats.diagnostics.status, 'unavailable');
  assert.equal(stats.diagnostics.oneDimensionSteps, null);
});

test('empty and refusal-only groups never fabricate length or heuristic statistics', () => {
  assert.deepEqual(summarizeCorpus([]).families, []);
  const family = summarizeCorpus([tuple('a', 0, 'refused')]).families[0];
  assert.equal(family.n, 0);
  assert.equal(family.median, null);
  assert.equal(family.max, null);
});

test('every failure category contributes to failures and none contributes to refusals', () => {
  const stats = summarizeCorpus(['error', 'load-error', 'input-error'].map((status) => tuple(status, 0, status)));
  assert.equal(stats.totals.failures, 3);
  assert.equal(stats.totals.refused, 0);
  assert.equal(stats.families[0].failures, 3);
});

test('complete records report heuristic counts with the same length aggregation as tuples', () => {
  const record = {
    task: 'a',
    method: 'coordinate',
    kind: 'angle-lines',
    status: 'ok',
    stepCount: 1,
    steps: [{ id: 'edge' }],
    diagnostics: diagnostic,
  };
  const stats = summarizeCorpus({ schemaVersion: 1, records: [record] });
  assert.equal(stats.families[0].median, summarizeCorpus([tuple('a', 1)]).families[0].median);
  assert.deepEqual(stats.diagnostics, {
    status: 'heuristic',
    oneDimensionSteps: 1,
    solutionsWithOneDimensionSteps: 1,
    volumeFormulaNotDetected: [],
  });
  assert.throws(() => summarizeCorpus({ schemaVersion: 1, records: [{ ...record, steps: [] }] }), /Invalid printed record/);
});

test('invalid or duplicate input cannot silently disappear', () => {
  for (const input of [
    null,
    {},
    [tuple('a', -1)],
    [tuple('a', 1.5)],
    [tuple('a', 1, 'refused')],
    [tuple('a', 0, 'unexpected')],
    [tuple('a', 1), tuple('a', 2)],
  ]) {
    assert.throws(() => summarizeCorpus(input));
  }
});

test('stats CLI emits only JSON on stdout, separates failures, and has distinct input exit codes', () => {
  const success = cli(['-'], JSON.stringify([tuple('a', 1)]));
  assert.equal(success.status, 0);
  assert.equal(success.stderr, '');
  assert.equal(JSON.parse(success.stdout).totals.ok, 1);
  const failed = cli(['-'], JSON.stringify([tuple('a', 0, 'load-error')]));
  assert.equal(failed.status, 1);
  assert.equal(JSON.parse(failed.stdout).totals.failures, 1);
  assert.match(failed.stderr, /failed task\/method/);
  const malformed = cli(['-'], '{bad');
  assert.equal(malformed.status, 2);
  assert.equal(malformed.stdout, '');
  assert.match(malformed.stderr, /solve:stats:/);
  assert.equal(cli([]).status, 2);
});

test('stats CLI supports help and rejects unsupported output formats without reading data', () => {
  assert.equal(cli(['--help']).status, 0);
  assert.equal(cli(['-', '--format', 'unknown'], '[]').status, 2);
  assert.match(cli(['-', '--format', 'table'], JSON.stringify([tuple('a', 1)])).stdout, /kind \| method/);
  const errors: string[] = [];
  assert.equal(
    runStats(['missing.json'], {
      read: () => {
        throw new Error('Missing input');
      },
      out: () => assert.fail('Unexpected stdout'),
      err: (s: string) => errors.push(s),
    }),
    2,
  );
  assert.match(errors[0], /Missing input/);
});

test('quantiles use the historical floor index for odd, even and ten-row groups', () => {
  const row = (n: number) => tuple(String(n), n);
  assert.equal(summarizeCorpus([1, 2, 3].map(row)).families[0].median, 2);
  assert.equal(summarizeCorpus([1, 2, 3, 4].map(row)).families[0].median, 3);
  const ten = summarizeCorpus(Array.from({ length: 10 }, (_, n) => row(n))).families[0];
  assert.equal(ten.median, 5);
  assert.equal(ten.p90, 9);
});
