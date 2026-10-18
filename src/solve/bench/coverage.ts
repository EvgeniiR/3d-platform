/** A source-aware coverage map. Missing measurements never become refusals or successes. */
import type { LibraryTask } from '../../tasks/library';
import { collectCorpus, CORPUS_METHODS, type CorpusRecord } from './corpus';
import { inspectProofDiagnostics } from './proofDiagnostics';
import type { SolutionMethod, TaskKind } from '../types';

export interface CoverageIdentity {
  id: string;
  revision: string | null;
  dirty: boolean | null;
  collectedAt: string | null;
  selection: string;
}
export type CoverageConfiguration =
  | { family: 'inverse-volume'; unknown: string; target: 'recovered-dimension' | 'derived-segment' }
  | {
      family: 'section-parts';
      construction: 'section-two-polyhedra';
      target: 'negative-volume' | 'positive-volume' | 'ordered-ratio';
      shift?: string;
    };
export type CoverageCase = LibraryTask & { coverage?: CoverageConfiguration };
export interface CoverageTask {
  task: string;
  kind: TaskKind;
  template: string;
  collection: string;
  /** These fields describe the input domain, not a support promise. */
  parameters?: Record<string, string>;
  configuration?: CoverageConfiguration;
  pointDefinitions?: string[];
  planeForms?: string[];
  selectedPolyhedra?: number;
}
export interface CoverageSource {
  schemaVersion: 1;
  type: 'solver-coverage-source';
  source: CoverageIdentity;
  manifest: CoverageTask[];
  records: CorpusRecord[];
}
export function coverageManifest(tasks: readonly LibraryTask[]): CoverageTask[] {
  return tasks.map((task) => ({
    task: task.id,
    kind: task.kind,
    template: task.template.id,
    collection: task.collection ?? 'core',
    parameters: { ...task.template.params },
    ...((task as CoverageCase).coverage ? { configuration: (task as CoverageCase).coverage } : {}),
    pointDefinitions: [...new Set((task.extras ?? []).map(({ def }) => def.kind))].sort(),
    planeForms: [...new Set(Object.values(task.slots).flatMap((value) => (Array.isArray(value) ? [] : [value.form])))].sort(),
    selectedPolyhedra: task.polyhedra?.length ?? 0,
  }));
}
export function collectCoverageSource(tasks: readonly LibraryTask[], source: CoverageIdentity): CoverageSource {
  return {
    schemaVersion: 1,
    type: 'solver-coverage-source',
    source,
    manifest: coverageManifest(tasks),
    records: collectCorpus(tasks).records,
  };
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const statuses = ['ok', 'refused', 'error', 'load-error', 'input-error'];
/** Strict membership checks prevent a filtered dump from masquerading as a whole corpus. */
export function validateCoverageSource(value: unknown): asserts value is CoverageSource {
  if (
    !object(value) ||
    value.schemaVersion !== 1 ||
    value.type !== 'solver-coverage-source' ||
    !object(value.source) ||
    !text(value.source.id) ||
    !text(value.source.selection) ||
    !('revision' in value.source) ||
    !(value.source.revision === null || text(value.source.revision)) ||
    !(value.source.dirty === null || typeof value.source.dirty === 'boolean') ||
    !(value.source.collectedAt === null || (text(value.source.collectedAt) && Number.isFinite(Date.parse(value.source.collectedAt)))) ||
    !Array.isArray(value.manifest) ||
    !value.manifest.length ||
    !Array.isArray(value.records)
  )
    throw new Error('Invalid coverage source envelope');
  const tasks = new Map<string, Record<string, unknown>>();
  for (const task of value.manifest) {
    if (!object(task) || ![task.task, task.kind, task.template, task.collection].every(text) || tasks.has(task.task as string))
      throw new Error('Invalid or duplicate coverage task');
    if (task.configuration !== undefined) {
      const config = task.configuration;
      if (
        !object(config) ||
        !(
          (config.family === 'inverse-volume' &&
            text(config.unknown) &&
            ['recovered-dimension', 'derived-segment'].includes(config.target as string)) ||
          (config.family === 'section-parts' &&
            config.construction === 'section-two-polyhedra' &&
            ['negative-volume', 'positive-volume', 'ordered-ratio'].includes(config.target as string) &&
            (config.shift === undefined || text(config.shift)))
        )
      )
        throw new Error('Invalid coverage configuration metadata');
    }
    tasks.set(task.task as string, task);
  }
  const pairs = new Set<string>();
  for (const record of value.records) {
    if (!object(record) || !text(record.task)) throw new Error('Invalid coverage record');
    const task = tasks.get(record.task);
    const key = JSON.stringify([record.task, record.method]);
    if (
      !task ||
      !CORPUS_METHODS.includes(record.method as SolutionMethod) ||
      !statuses.includes(record.status as string) ||
      record.kind !== task.kind ||
      record.template !== task.template ||
      record.collection !== task.collection ||
      pairs.has(key) ||
      !Number.isSafeInteger(record.stepCount) ||
      (record.stepCount as number) < 0 ||
      !Array.isArray(record.steps) ||
      record.steps.length !== record.stepCount ||
      !object(record.diagnostics) ||
      (record.status === 'ok' ? !object(record.answer) : record.stepCount !== 0 || !text(record.reason)) ||
      (record.scope !== undefined && !['in-scope', 'kind-outside-method', 'body-formulas'].includes(record.scope as string)) ||
      (record.argument !== undefined && record.argument !== null && !['school', 'traces-coordinate'].includes(record.argument as string))
    )
      throw new Error(`Invalid, duplicate or undeclared coverage record: ${key}`);
    pairs.add(key);
  }
}

export function refusalDiagnostic(record: CorpusRecord) {
  if (record.status === 'ok') return null;
  const search = record.diagnostics.search;
  // Stable execution fields carry the actual mathematical boundary; prose is not parsed into codes.
  const code =
    record.status !== 'refused'
      ? record.status
      : record.scope === 'kind-outside-method'
        ? 'kind-outside-method'
        : record.scope === 'body-formulas'
          ? 'body-formulas'
          : search && search.status !== 'unavailable'
            ? `configuration:${search.family}:${search.outcome}:${search.reason ?? 'unspecified'}`
            : record.scope === 'in-scope'
              ? 'configuration-not-certified'
              : 'unclassified-legacy-refusal';
  return {
    code,
    detail: record.reason,
    specificity: search && search.status !== 'unavailable' ? 'structured-boundary' : 'unreviewed',
    search: search ?? null,
  };
}
export function argumentEvidence(record: CorpusRecord) {
  if (record.status !== 'ok' || record.method === 'coordinate') return 'not-school' as const;
  if (record.argument === 'traces-coordinate') return 'coordinate-tail' as const;
  const proof = inspectProofDiagnostics(record.diagnostics.semanticProof, record.steps, record.method);
  if (proof.status === 'invalid') return 'invalid-school-evidence' as const;
  if (proof.status === 'measured') return 'replayed-school' as const;
  return record.argument === 'school' ? ('declared-school' as const) : ('unmeasured-school' as const);
}
const schoolStates = [
  'school-certified',
  'school-declared',
  'school-unmeasured',
  'coordinate-tail',
  'coordinate-only',
  'unsupported',
  'execution-failure',
  'unmeasured',
] as const;
type SchoolState = (typeof schoolStates)[number];
function schoolState(records: CorpusRecord[], missing: SolutionMethod[]): SchoolState {
  if (missing.length) return 'unmeasured';
  const evidence = records.map(argumentEvidence);
  if (evidence.includes('replayed-school')) return 'school-certified';
  if (evidence.includes('declared-school')) return 'school-declared';
  if (evidence.includes('unmeasured-school')) return 'school-unmeasured';
  if (evidence.includes('coordinate-tail')) return 'coordinate-tail';
  if (evidence.includes('invalid-school-evidence') || records.some((r) => !['ok', 'refused'].includes(r.status)))
    return 'execution-failure';
  return records.some((r) => r.method === 'coordinate' && r.status === 'ok') ? 'coordinate-only' : 'unsupported';
}
function counts(records: CorpusRecord[]) {
  return {
    taskMethodPairs: records.length,
    ok: records.filter((r) => r.status === 'ok').length,
    refused: records.filter((r) => r.status === 'refused').length,
    failures: records.filter((r) => !['ok', 'refused'].includes(r.status)).length,
    invalidSchoolEvidencePairs: records.filter((r) => argumentEvidence(r) === 'invalid-school-evidence').length,
    inScopePairs: records.filter((r) => r.scope === 'in-scope').length,
    offScopePairs: records.filter((r) => r.scope && r.scope !== 'in-scope').length,
    unknownScopePairs: records.filter((r) => !r.scope).length,
  };
}
function groups(records: CorpusRecord[], fields: readonly ('collection' | 'template' | 'kind' | 'method')[]) {
  const grouped = new Map<string, CorpusRecord[]>();
  for (const record of records) {
    const key = JSON.stringify(fields.map((field) => record[field]));
    grouped.set(key, [...(grouped.get(key) ?? []), record]);
  }
  return [...grouped]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([, rows]) => ({
      ...Object.fromEntries(fields.map((field) => [field, rows[0][field]])),
      ...counts(rows),
      tasks: new Set(rows.map((row) => row.task)).size,
    }));
}

export function coverageReport(sources: readonly CoverageSource[], requiredSources: readonly string[] = []) {
  const ids = new Set<string>();
  for (const source of sources) {
    validateCoverageSource(source);
    if (ids.has(source.source.id)) throw new Error(`Duplicate coverage source: ${source.source.id}`);
    ids.add(source.source.id);
  }
  const reports = sources.map(({ source, manifest, records }) => {
    const recordsByTask = new Map<string, CorpusRecord[]>();
    for (const record of records) recordsByTask.set(record.task, [...(recordsByTask.get(record.task) ?? []), record]);
    const taskMap = manifest.map((task) => {
      const measured = recordsByTask.get(task.task) ?? [];
      const missingMethods = CORPUS_METHODS.filter((method) => !measured.some((record) => record.method === method));
      return {
        ...task,
        school: schoolState(measured, missingMethods),
        missingMethods,
        methods: CORPUS_METHODS.map((method) => {
          const record = measured.find((record) => record.method === method);
          return record
            ? {
                method,
                status: record.status,
                scope: record.scope ?? 'unknown',
                stepCount: record.stepCount,
                argument: argumentEvidence(record),
                reason: refusalDiagnostic(record),
              }
            : { method, status: 'unmeasured' };
        }),
      };
    });
    const inputFamily = (task: CoverageTask) =>
      task.configuration?.family ??
      (task.parameters?.volumeUnknown && task.parameters.volumeUnknown !== 'none'
        ? 'inverse-volume'
        : task.parameters
          ? 'ordinary'
          : 'unclassified');
    const inputFamilies = [...new Set(manifest.map(inputFamily))].sort();
    const byInputFamily = inputFamilies.map((family) => {
      const tasks = taskMap.filter((task) => inputFamily(task) === family);
      const rows = tasks.flatMap((task) => recordsByTask.get(task.task) ?? []);
      return {
        family,
        tasks: tasks.length,
        ...counts(rows),
        unmeasuredTaskMethodPairs: tasks.length * CORPUS_METHODS.length - rows.length,
        school: Object.fromEntries(schoolStates.map((state) => [state, tasks.filter((task) => task.school === state).length])),
      };
    });
    const refusalGroups = new Map<string, CorpusRecord[]>();
    for (const record of records.filter((r) => r.status !== 'ok')) {
      const reason = refusalDiagnostic(record)!;
      const key = JSON.stringify([record.method, reason.code, reason.detail]);
      refusalGroups.set(key, [...(refusalGroups.get(key) ?? []), record]);
    }
    return {
      source,
      measurement: taskMap.some((task) => task.missingMethods.length) ? 'incomplete' : 'complete',
      totals: {
        tasks: manifest.length,
        expectedTaskMethodPairs: manifest.length * CORPUS_METHODS.length,
        ...counts(records),
        unmeasuredTaskMethodPairs: manifest.length * CORPUS_METHODS.length - records.length,
        school: Object.fromEntries(schoolStates.map((state) => [state, taskMap.filter((task) => task.school === state).length])),
      },
      byInputFamily,
      byCollection: groups(records, ['collection']),
      byFigure: groups(records, ['template']),
      byQuestion: groups(records, ['kind']),
      byMethod: groups(records, ['method']),
      configurationMap: groups(records, ['collection', 'template', 'kind', 'method']),
      reasons: [...refusalGroups]
        .sort(([a], [b]) => a.localeCompare(b, 'en'))
        .map(([, rows]) => ({
          method: rows[0].method,
          ...refusalDiagnostic(rows[0]),
          tasks: rows.map((r) => r.task).sort(),
          count: rows.length,
        })),
      tasks: taskMap,
    };
  });
  const unavailableSources = [...new Set(requiredSources)].filter((id) => !ids.has(id));
  return {
    schemaVersion: 1,
    type: 'solver-coverage-report',
    measurement: unavailableSources.length || reports.some((source) => source.measurement !== 'complete') ? 'incomplete' : 'complete',
    denominator: {
      task: 'source-id/task-id',
      taskMethodPair: 'source-id/task-id/method',
      methods: CORPUS_METHODS,
      schoolCertified:
        'At least one successful school argument with retained valid replay structure; prose and pedagogy remain unreviewed.',
      schoolDeclared: 'Explicit school argument without retained replay evidence.',
      coordinateTail: 'Explicit trace construction with coordinate measurement and no other school argument.',
      legacy: 'Unknown scope and argument evidence remain unknown; no inference from printed formulas.',
    },
    unavailableSources,
    sources: reports,
  };
}
