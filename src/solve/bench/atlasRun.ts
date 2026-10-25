/**
 * Measurement of atlas inputs through the public solver path (the same collector as the benchmark),
 * timed per method, and the assembly of a comparison export. A script supplies the subset policy and the
 * checkpointing; everything that decides what a record means lives here and in `comparisonExport.ts`.
 */
import type { LibraryTask } from '../../tasks/library';
import { ANGLE_ACTIVATION_ENABLED } from '../angles/registry';
import { COORDINATE_SECTION_ACTIVATION_ENABLED } from '../coordinates/publicAdapter';
import { MEASURE_ACTIVATION_ENABLED } from '../measures/registry';
import { PARTS_ACTIVATION_ENABLED } from '../partsPublic';
import { PERPENDICULAR_ACTIVATION_ENABLED } from '../perpendicularPublic';
import { POINT_LINE_ACTIVATION_ENABLED } from '../pointLine/registry';
import { POINT_PLANE_ACTIVATION_ENABLED } from '../rules/pointPlaneRegistry';
import { SECTION_ACTIVATION_ENABLED } from '../sections/publicAdapter';
import { SKEW_ACTIVATION_ENABLED } from '../skew/registry';
import { SOLID_ACTIVATION_ENABLED } from '../solids/registry';
import { CORPUS_METHODS, collectCorpus, type CorpusRecord, type CorpusServices } from './corpus';
import type { SolutionMethod } from '../types';
import { PREFERENCES } from './preferences';
import { BENCHMARK_REFERENCES } from './references';
import { referenceCeiling } from './scorer';
import { deriveExpectation, type AtlasExpectation } from './atlasOracle';
import type { AtlasProbe } from './atlasProbes';
import {
  COMPARISON_EXPORT_SCHEMA,
  buildRecord,
  inputIdentity,
  notMeasuredRecord,
  type ComparisonExport,
  type ExportInput,
  type ExportRecord,
  type ExportRevision,
  type InputReference,
  type InputSource,
  type ReferenceTable,
} from './comparisonExport';

export interface AtlasInput {
  readonly source: InputSource;
  readonly task: LibraryTask;
  readonly probe?: AtlasProbe;
  /** A grid question: its independent answer (null when the oracle has none), structural class, figure and dimension set. */
  readonly grid?: {
    readonly expectation: AtlasExpectation | null;
    readonly structure: string;
    readonly group: string;
    readonly variant: string;
    readonly orbitSize: number;
  };
}

/** Coarse figure domain of a template, the denominator axis shared by every input source. */
function figureDomain(templateId: string): string {
  if (['cube', 'box', 'parallelepiped'].includes(templateId)) return 'cube/box';
  if (['tetrahedron', 'general-tetrahedron'].includes(templateId)) return 'tetrahedron';
  if (['prism', 'trapezoid-prism', 'general-prism'].includes(templateId)) return 'prism';
  if (['pyramid', 'parallelogram-pyramid', 'general-triangular-pyramid'].includes(templateId)) return 'pyramid';
  if (templateId === 'octahedron') return 'octahedron';
  if (['cylinder', 'cone', 'sphere'].includes(templateId)) return 'round';
  return templateId === 'empty' ? 'free-vertices' : 'other';
}
function libraryStructure(task: LibraryTask): string {
  const defs = [...new Set((task.extras ?? []).map(({ def }) => def.kind))].sort().join('+') || 'native';
  const forms = [...new Set(Object.values(task.slots).flatMap((v) => (Array.isArray(v) ? [] : [v.form])))].sort().join('+') || 'points';
  const bodies = task.polyhedra?.length ? `${task.polyhedra.length}-bodies` : 'no-bodies';
  const volumeUnknown =
    task.template.params.volumeUnknown && task.template.params.volumeUnknown !== 'none'
      ? `/inverse-${task.template.params.volumeUnknown}`
      : '';
  return `${task.collection ?? 'core'}/${task.kind}/${task.template.id}/${defs}/${forms}/${bodies}${volumeUnknown}`;
}
const CONFIGURATION_ID = /^configuration\/([^/]+)\/(?:baseline|alternative)\/\d-\d\/(.+)$/;

export function describeInput(input: AtlasInput): { exportInput: ExportInput; reference: InputReference } {
  const { task, probe, grid } = input;
  const configuration = CONFIGURATION_ID.exec(task.id);
  const defs = [...new Set((task.extras ?? []).map(({ def }) => def.kind))].sort();
  const forms = [...new Set(Object.values(task.slots).flatMap((v) => (Array.isArray(v) ? [] : [v.form])))].sort();
  const derived = probe || grid || task.expected !== undefined || task.expectedText !== undefined ? null : deriveExpectation(task);
  const reference: InputReference = probe
    ? { kind: 'oracle', expectation: probe.expectation }
    : grid
      ? grid.expectation
        ? { kind: 'oracle', expectation: grid.expectation }
        : { kind: 'none' }
      : task.expected !== undefined || task.expectedText !== undefined
        ? { kind: 'fixture', tex: task.expected ?? null, text: task.expectedText ?? null }
        : derived
          ? { kind: 'oracle', expectation: derived }
          : { kind: 'none' };
  const summary = (() => {
    if (reference.kind === 'none') return 'no independent answer';
    if (reference.kind === 'fixture') return 'task-book oracle fixture';
    const e = reference.expectation;
    return e.type === 'value'
      ? `${e.quantity}=${e.value}`
      : e.type === 'text'
        ? `text:${e.anyOf.join('|')}`
        : e.type === 'verdict'
          ? `statement-${e.holds ? 'true' : 'false'}`
          : `contract:${e.note}`;
  })();
  return {
    reference,
    exportInput: {
      inputId: inputIdentity(task),
      taskId: task.id,
      source: input.source,
      kind: task.kind,
      domain: figureDomain(task.template.id),
      structure: probe
        ? probe.structure
        : grid
          ? grid.structure
          : configuration
            ? `configuration/${configuration[1]}/${configuration[2]}`
            : input.source === 'configuration'
              ? task.id
              : libraryStructure(task),
      group: probe?.group ?? grid?.group ?? null,
      variant: probe?.variant ?? grid?.variant ?? null,
      package: probe?.package ?? null,
      pointDefinitions: defs,
      planeForms: forms,
      timing: { elapsedMs: null, scope: 'all-methods-of-input' },
      ...(grid ? { orbitSize: grid.orbitSize } : {}),
      reference: {
        answer:
          reference.kind === 'fixture'
            ? 'library-fixture'
            : reference.kind === 'oracle'
              ? reference.expectation.type === 'contract-probe'
                ? 'none'
                : reference.expectation.type === 'value'
                  ? 'coordinate-oracle'
                  : reference.expectation.source
              : 'none',
        summary,
      },
    },
  };
}

/** Step ceilings of enrolled references and preferred refusals, per `task/method`. */
export function referenceTable(): ReferenceTable {
  const ceilings = new Map<string, number>();
  for (const reference of BENCHMARK_REFERENCES) ceilings.set(`${reference.task}/${reference.method}`, referenceCeiling(reference));
  const preferredRefusals = new Set<string>();
  for (const row of PREFERENCES) {
    const key = `${row.task}/${row.method}`;
    if ('refused' in row) preferredRefusals.add(key);
    else if (!ceilings.has(key) && row.chapter === undefined) ceilings.set(key, row.maxSteps);
  }
  return { ceilings, preferredRefusals };
}

export interface MeasuredInput {
  readonly exportInput: ExportInput;
  readonly records: readonly ExportRecord[];
  readonly elapsedMs: number;
}
/**
 * Run the methods of one input through the public path, timing the solves. A `methods` subset runs only those
 * (the others are not measured, no placeholder), and `services` can observe the public outcomes.
 */
export function measureInput(
  input: AtlasInput,
  references: ReferenceTable,
  options: { readonly methods?: readonly SolutionMethod[]; readonly services?: Partial<CorpusServices> } = {},
): MeasuredInput {
  const { exportInput, reference } = describeInput(input);
  const methods = options.methods ?? CORPUS_METHODS;
  const start = performance.now();
  const snapshot = collectCorpus([input.task], options.services, options.methods);
  const elapsedMs = performance.now() - start;
  const records = methods.map((method) => {
    const found = snapshot.records.find((record: CorpusRecord) => record.method === method);
    return found ? buildRecord(exportInput, input.task, reference, found, references) : notMeasuredRecord(exportInput, method);
  });
  return { exportInput: { ...exportInput, timing: { elapsedMs, scope: 'all-methods-of-input' } }, records, elapsedMs };
}

function activationFlags(): Record<string, boolean> {
  return {
    angle: ANGLE_ACTIVATION_ENABLED,
    coordinateSection: COORDINATE_SECTION_ACTIVATION_ENABLED,
    measure: MEASURE_ACTIVATION_ENABLED,
    parts: PARTS_ACTIVATION_ENABLED,
    perpendicular: PERPENDICULAR_ACTIVATION_ENABLED,
    pointLine: POINT_LINE_ACTIVATION_ENABLED,
    pointPlane: POINT_PLANE_ACTIVATION_ENABLED,
    section: SECTION_ACTIVATION_ENABLED,
    skew: SKEW_ACTIVATION_ENABLED,
    solid: SOLID_ACTIVATION_ENABLED,
  };
}

/** Inputs that were deliberately not run get explicit not-measured placeholders, so a subset never reads as refusal. */
export function assembleExport(
  revision: ExportRevision,
  policy: ComparisonExport['policy'],
  conditions: Omit<ComparisonExport['conditions'], 'locale'>,
  measured: readonly MeasuredInput[],
  skipped: readonly ExportInput[] = [],
): ComparisonExport {
  return {
    schemaVersion: COMPARISON_EXPORT_SCHEMA,
    type: 'solver-comparison-export',
    revision,
    activation: activationFlags(),
    conditions: { ...conditions, locale: 'ru' },
    policy,
    inputs: [...measured.map((m) => m.exportInput), ...skipped],
    records: [
      ...measured.flatMap((m) => m.records),
      ...skipped.flatMap((input) => CORPUS_METHODS.map((method) => notMeasuredRecord(input, method))),
    ],
  };
}
