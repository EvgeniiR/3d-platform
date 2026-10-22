import { describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { enumerateAtlasProbes } from './atlasProbes';
import { assembleExport, describeInput, measureInput, referenceTable } from './atlasRun';
import {
  classifyFailure,
  compareExports,
  identityHash,
  inputIdentity,
  validateComparisonExport,
  type ComparisonExport,
  type ExportRevision,
} from './comparisonExport';
import type { CorpusRecord } from './corpus';

const revision = (role: ExportRevision['role'], commit: string): ExportRevision => ({
  role,
  commit,
  branch: null,
  dirty: false,
  collectedAt: null,
});
const conditions = { process: 'test', node: null, cache: 'cold', note: 'unit test' };
const policy = { name: 'unit', description: 'two cheap inputs', selection: {} };

function exportOf(commit: string, role: ExportRevision['role'] = 'atlas'): ComparisonExport {
  const task = findLibraryTask('supplement1-cube-ab-cc1')!;
  const probe = enumerateAtlasProbes().find((p) => p.task.kind === 'lines-position')!;
  const measured = [
    measureInput({ source: 'library', task }, referenceTable()),
    measureInput({ source: 'probe', task: probe.task, probe }, referenceTable()),
  ];
  return assembleExport(revision(role, commit), policy, conditions, measured);
}

const refused = (search: unknown, extra: Partial<CorpusRecord> = {}): Pick<CorpusRecord, 'status' | 'scope' | 'reason' | 'diagnostics'> =>
  ({
    status: 'refused',
    scope: 'in-scope',
    reason: 'x',
    diagnostics: {
      search,
      oneDimensionSteps: { status: 'heuristic', stepIds: [] },
      volumeMethodHonesty: { status: 'not-applicable', volumeFormulaStepIds: [], finding: null },
    },
    ...extra,
  }) as never;

describe('comparison export', () => {
  it('derives a stable identity from authored data, not from names', () => {
    const task = findLibraryTask('supplement1-cube-ab-cc1')!;
    expect(inputIdentity(task)).toBe(inputIdentity({ ...task, id: 'other', title: 'other', statement: 'other' }));
    expect(inputIdentity(task)).not.toBe(inputIdentity({ ...task, slots: { l1: ['A', 'B'], l2: ['C', 'D'] } }));
    expect(identityHash({ b: 1, a: [1, 2] })).toBe(identityHash({ a: [1, 2], b: 1 }));
  });

  it('classifies failures by stable stage vocabulary and keeps mixed diagnoses mixed', () => {
    const stage = (search: unknown, extra?: Partial<CorpusRecord>) => classifyFailure(refused(search, extra));
    expect(stage(undefined)).toMatchObject({ stage: 'unclassified', diagnosis: 'unknown' });
    expect(stage({ status: 'not-searched', family: 'public', outcome: 'method-scope' })).toMatchObject({
      stage: 'method-scope',
      diagnosis: 'isolated',
    });
    expect(stage({ status: 'not-searched', family: 'section', outcome: 'invalid-input', reason: 'definitions' })).toMatchObject({
      stage: 'source-admission',
      diagnosis: 'isolated',
    });
    expect(stage({ status: 'not-searched', family: 'perpendicular', outcome: 'outside-framework', reason: 'source-mode' })).toMatchObject({
      stage: 'source-admission',
    });
    expect(stage({ status: 'not-searched', family: 'point-plane', outcome: 'outside-framework', reason: 'configuration' })).toMatchObject({
      stage: 'structure-recognition',
      diagnosis: 'mixed',
    });
    expect(stage({ status: 'not-searched', family: 'traces', outcome: 'deterministic-construction' })).toMatchObject({
      stage: 'construction-generation',
      diagnosis: 'mixed',
    });
    expect(
      stage({ status: 'not-searched', family: 'traces', outcome: 'deterministic-construction', reason: 'generation-budget' }),
    ).toMatchObject({ diagnosis: 'isolated' });
    expect(stage({ status: 'searched', family: 'measure', outcome: 'not-found', reason: 'presentation' })).toMatchObject({
      stage: 'formatting',
    });
    expect(stage({ status: 'searched', family: 'positions', outcome: 'not-found', reason: 'budget' })).toMatchObject({
      stage: 'inference-search',
      diagnosis: 'isolated',
    });
    expect(stage({ status: 'searched', family: 'positions', outcome: 'not-found' })).toMatchObject({
      stage: 'inference-search',
      diagnosis: 'mixed',
    });
    expect(classifyFailure({ ...refused(undefined), status: 'load-error' })).toMatchObject({ stage: 'source-admission' });
    expect(classifyFailure({ ...refused(undefined), status: 'error' })).toMatchObject({ stage: 'runtime' });
    expect(classifyFailure({ ...refused(undefined), status: 'ok' })).toBeNull();
  });

  it('exports every method of every input with separate verdict, agreement and readability fields', () => {
    const doc = exportOf('aaaa');
    validateComparisonExport(doc);
    expect(doc.records).toHaveLength(doc.inputs.length * 4);
    const library = doc.records.filter((r) => r.inputId === doc.inputs[0].inputId);
    const synthetic = library.find((r) => r.method === 'synthetic')!;
    expect(synthetic).toMatchObject({
      outcome: 'success',
      verdict: 'exact-success',
      argument: 'replayed-school',
      readability: 'not-assessed',
    });
    expect(synthetic.proofIdentity).toMatch(/^semantic:/);
    expect(doc.inputs[0].timing.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(library.find((r) => r.method === 'traces')).toMatchObject({
      outcome: 'refused',
      verdict: 'unsupported',
      failure: { stage: 'method-scope' },
    });
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it('rejects exports that hide a failure, a missing method or a readability claim', () => {
    const doc = exportOf('aaaa');
    expect(() => validateComparisonExport({ ...doc, records: doc.records.slice(1) })).toThrow(/missing record/);
    expect(() => validateComparisonExport({ ...doc, records: doc.records.map((r, i) => (i ? r : { ...r, readability: 'good' })) })).toThrow(
      /readability/,
    );
    expect(() =>
      validateComparisonExport({ ...doc, records: doc.records.map((r, i) => (i ? r : { ...r, failure: null, outcome: 'refused' })) }),
    ).toThrow(/failure\/outcome/);
    expect(() => validateComparisonExport({ ...doc, inputs: [...doc.inputs, doc.inputs[0]] })).toThrow(/duplicate input/);
  });

  it('compares two revisions record by record and reports unmatched inputs', () => {
    const base = exportOf('aaaa', 'baseline');
    const same = compareExports(base, exportOf('bbbb', 'candidate'));
    expect(same.counts).toMatchObject({ gained: 0, lost: 0, 'proof-changed': 0, 'presentation-changed': 0 });
    expect(same.baseline.commit).toBe('aaaa');
    expect(same.candidate.commit).toBe('bbbb');
    const broken: ComparisonExport = {
      ...base,
      revision: revision('candidate', 'cccc'),
      records: base.records.map((r) =>
        r.method === 'synthetic' && r.outcome === 'success'
          ? {
              ...r,
              outcome: 'refused',
              verdict: 'unsupported',
              proofIdentity: null,
              presentationIdentity: null,
              failure: { stage: 'inference-search', diagnosis: 'mixed', code: 'x', detail: null },
            }
          : r,
      ),
    };
    const lost = compareExports(base, broken);
    expect(lost.counts.lost).toBeGreaterThan(0);
    const reidentified = compareExports(base, {
      ...base,
      inputs: base.inputs.slice(0, 1),
      records: base.records.filter((r) => r.inputId === base.inputs[0].inputId),
    });
    expect(reidentified.onlyInBaseline).toEqual([base.inputs[1].inputId]);
  });

  it('describes probes with their package, group and independent expectation', () => {
    const probe = enumerateAtlasProbes().find((p) => p.group)!;
    const { exportInput, reference } = describeInput({ source: 'probe', task: probe.task, probe });
    expect(exportInput).toMatchObject({ package: probe.package, group: probe.group, variant: probe.variant, source: 'probe' });
    expect(reference.kind).toBe('oracle');
  });
});
