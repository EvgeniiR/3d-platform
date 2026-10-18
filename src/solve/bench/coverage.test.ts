import { describe, expect, it } from 'vitest';
import { coverageManifest, coverageReport, refusalDiagnostic, validateCoverageSource, type CoverageSource } from './coverage';
import { CORPUS_METHODS, corpusDiagnostics, type CorpusRecord } from './corpus';
import type { SolutionMethod } from '../types';
import { LIBRARY } from '../../tasks/library';
// @ts-expect-error The CLI is JavaScript; test its public argument parser.
import { parseCoverageArgs } from '../../../tools/solve/coverage.mjs';
const record = (task: string, method: SolutionMethod, patch: Partial<CorpusRecord> = {}): CorpusRecord => ({
  task,
  method,
  kind: 'section',
  template: 'cube',
  collection: 'core',
  title: task,
  status: 'refused',
  scope: 'in-scope',
  reason: 'The given plane has no admitted measurement argument.',
  stepCount: 0,
  steps: [],
  answer: null,
  question: null,
  route: null,
  routes: [],
  routeFallback: false,
  warnings: [],
  diagnostics: corpusDiagnostics(method, [], false),
  ...patch,
});
const success = (task: string, method: SolutionMethod, patch: Partial<CorpusRecord> = {}) =>
  record(task, method, {
    status: 'ok',
    reason: null,
    answer: { tex: '4', text: null },
    ...patch,
  });
const source = (records: CorpusRecord[], tasks = [...new Set(records.map((r) => r.task))], id = 'library'): CoverageSource => ({
  schemaVersion: 1,
  type: 'solver-coverage-source',
  source: { id, revision: 'abc123', dirty: false, collectedAt: '2026-10-18T00:00:00Z', selection: 'explicit fixture' },
  manifest: tasks.map((task) => ({ task, kind: 'section', template: 'cube', collection: 'core' })),
  records,
});
const all = (task: string) => CORPUS_METHODS.map((method) => record(task, method));

describe('source-aware coverage map', () => {
  it('separates task, pair and in-scope denominators, including every refusal identity', () => {
    const rows = all('a');
    rows[0] = record('a', 'synthetic', { scope: 'kind-outside-method' });
    rows[3] = success('a', 'coordinate');
    const report = coverageReport([source(rows)]).sources[0];
    expect(report.totals).toMatchObject({
      tasks: 1,
      expectedTaskMethodPairs: 4,
      taskMethodPairs: 4,
      ok: 1,
      refused: 3,
      inScopePairs: 3,
      offScopePairs: 1,
      unknownScopePairs: 0,
      unmeasuredTaskMethodPairs: 0,
    });
    expect(report.tasks[0].school).toBe('coordinate-only');
    expect(report.configurationMap).toHaveLength(4);
    expect(report.reasons.flatMap((reason) => reason.tasks)).toEqual(['a', 'a', 'a']);
    expect(report.reasons.some((reason) => reason.code === 'kind-outside-method')).toBe(true);
  });

  it('keeps declared school, unknown school and explicit coordinate tails distinct', () => {
    const records = ['declared', 'unknown', 'tail'].flatMap((task) => {
      const rows = all(task);
      rows[1] = success(task, 'traces', { argument: task === 'tail' ? 'traces-coordinate' : task === 'declared' ? 'school' : null });
      rows[3] = success(task, 'coordinate');
      return rows;
    });
    const result = coverageReport([source(records)]).sources[0];
    expect(result.tasks.map((task) => task.school)).toEqual(['school-declared', 'school-unmeasured', 'coordinate-tail']);
    expect(result.totals.school['school-certified']).toBe(0);
    expect(result.totals.school['coordinate-tail']).toBe(1);
  });

  it('does not certify malformed proof evidence and never drops execution failures', () => {
    const rows = all('broken');
    rows[0] = success('broken', 'synthetic', {
      diagnostics: {
        ...corpusDiagnostics('synthetic', [], true),
        semanticProof: {} as NonNullable<CorpusRecord['diagnostics']['semanticProof']>,
      },
    });
    expect(coverageReport([source(rows)]).sources[0].tasks[0].school).toBe('execution-failure');
    rows[0] = record('broken', 'synthetic', { status: 'input-error' });
    expect(coverageReport([source(rows)]).sources[0].totals.failures).toBe(1);
  });

  it('preserves historical dates, missing methods and unavailable EGE evidence without fabricating a rate', () => {
    const historical = source([success('a', 'coordinate', { scope: undefined })], ['a', 'missing']);
    historical.source.collectedAt = '2026-10-13T00:00:00Z';
    const report = coverageReport([historical], ['library', 'EGE743']);
    expect(report.measurement).toBe('incomplete');
    expect(report.unavailableSources).toEqual(['EGE743']);
    expect(report.sources[0].source.collectedAt).toBe('2026-10-13T00:00:00Z');
    expect(report.sources[0].totals).toMatchObject({ tasks: 2, taskMethodPairs: 1, unknownScopePairs: 1, unmeasuredTaskMethodPairs: 7 });
    expect(report.sources[0].tasks.every((task) => task.school === 'unmeasured')).toBe(true);
  });

  it('namespaces equal task ids by source and rejects duplicate source identities', () => {
    const a = source(all('same'));
    const b = source(all('same'), ['same'], 'EGE743');
    expect(coverageReport([a, b]).sources).toHaveLength(2);
    expect(() => coverageReport([a, a])).toThrow(/Duplicate coverage source/);
  });

  it('refuses undeclared, duplicate, mismatched or malformed rows instead of silently excluding them', () => {
    for (const invalid of [
      source([record('a', 'synthetic')], []),
      source([record('a', 'synthetic'), record('a', 'synthetic')]),
      source([record('a', 'synthetic', { template: 'box' })]),
      source([record('a', 'synthetic', { reason: '' })]),
      source([success('a', 'synthetic', { stepCount: 1 })]),
      { ...source([]), source: { id: 'legacy', selection: 'unknown' } },
    ])
      expect(() => validateCoverageSource(invalid)).toThrow();
  });

  it('uses structured execution boundaries and preserves exact refusal prose without keyword guesses', () => {
    const rows = record('a', 'synthetic', {
      diagnostics: {
        ...corpusDiagnostics('synthetic', [], false),
        search: { status: 'not-searched', family: 'section', outcome: 'outside-framework', reason: 'plane-definition' },
      },
    });
    expect(refusalDiagnostic(rows)).toMatchObject({
      code: 'configuration:section:outside-framework:plane-definition',
      specificity: 'structured-boundary',
      detail: rows.reason,
    });
    expect(refusalDiagnostic({ ...rows, scope: undefined, diagnostics: corpusDiagnostics('synthetic', [], false) })?.code).toBe(
      'unclassified-legacy-refusal',
    );
  });

  it('groups current inverse and cut-part inputs without promoting declarations or refusals to certified school proofs', () => {
    const inverse: CorpusRecord[] = all('inverse').map((row) => ({
      ...row,
      kind: 'segment-length' as const,
      scope: row.method === 'traces' || row.method === 'volume' ? ('kind-outside-method' as const) : ('in-scope' as const),
    }));
    inverse[0] = success('inverse', 'synthetic', { kind: 'segment-length', argument: 'school' });
    inverse[3] = success('inverse', 'coordinate', { kind: 'segment-length' });
    const parts: CorpusRecord[] = all('parts').map((row) => ({
      ...row,
      kind: 'volume-ratio' as const,
      scope: row.method === 'traces' || row.method === 'volume' ? ('kind-outside-method' as const) : ('in-scope' as const),
    }));
    parts[0] = record('parts', 'synthetic', {
      kind: 'volume-ratio',
      diagnostics: {
        ...corpusDiagnostics('synthetic', [], false),
        search: { status: 'not-searched', family: 'parts', outcome: 'outside-framework', reason: 'configuration' },
      },
    });
    parts[3] = success('parts', 'coordinate', { kind: 'volume-ratio' });
    const input = source([...inverse, ...parts]);
    input.manifest[0] = {
      ...input.manifest[0],
      kind: 'segment-length',
      configuration: { family: 'inverse-volume', unknown: 'a', target: 'recovered-dimension' },
    };
    input.manifest[1] = {
      ...input.manifest[1],
      kind: 'volume-ratio',
      configuration: { family: 'section-parts', construction: 'section-two-polyhedra', target: 'ordered-ratio' },
    };
    const report = coverageReport([input]).sources[0];
    expect(report.byInputFamily).toMatchObject([
      {
        family: 'inverse-volume',
        tasks: 1,
        taskMethodPairs: 4,
        ok: 2,
        refused: 2,
        inScopePairs: 2,
        offScopePairs: 2,
        school: { 'school-certified': 0, 'school-declared': 1 },
      },
      {
        family: 'section-parts',
        tasks: 1,
        taskMethodPairs: 4,
        ok: 1,
        refused: 3,
        inScopePairs: 2,
        offScopePairs: 2,
        school: { 'school-certified': 0, 'coordinate-only': 1 },
      },
    ]);
    expect(report.reasons.some((reason) => reason.code === 'configuration:parts:outside-framework:configuration')).toBe(true);
    const inverseRefusal = refusalDiagnostic(
      record('inverse', 'synthetic', {
        diagnostics: {
          ...corpusDiagnostics('synthetic', [], false),
          search: { status: 'not-searched', family: 'inverse-volume', outcome: 'outside-framework', reason: 'target' },
        },
      }),
    );
    expect(inverseRefusal).toMatchObject({
      code: 'configuration:inverse-volume:outside-framework:target',
      specificity: 'structured-boundary',
    });
  });

  it('describes figures, authored point types, plane forms and chosen bodies independently of outcomes', () => {
    const manifest = coverageManifest(LIBRARY.filter((task) => task.id === 'supplement1-tetrahedron-face-centres-volume'));
    expect(manifest).toHaveLength(1);
    expect(manifest[0]).toMatchObject({ collection: 'supplement-1', pointDefinitions: ['face-center'] });
  });
});

it('requires explicit collection or cached reading and keeps solver-free enumeration separate', () => {
  expect(parseCoverageArgs(['--source', 'configurations', '--manifest'])).toMatchObject({ source: 'configurations', manifest: true });
  expect(parseCoverageArgs(['--read', 'library.json', '--read', 'ege.json', '--require-source', 'EGE743']).reads).toHaveLength(2);
  for (const args of [
    [],
    ['--source', 'library', '--read', 'cache.json'],
    ['--read', 'cache.json', '--manifest'],
    ['--source'],
    ['--unknown'],
    ['--source', 'library', '--source', 'configurations'],
  ])
    expect(() => parseCoverageArgs(args)).toThrow();
});
