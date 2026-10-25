/**
 * Measurement of grid questions through the public solver and the records `grid.md` section 3 adds to the
 * comparison export: the estimate, the winning plan and its tier, the detours found in the published proof,
 * whether they are unnatural for the question's class, and the consistency of a question with its image under a
 * symmetry of the figure. The summary (cells, headline) and the gate against a baseline live here too.
 */
import { vApprox } from '../../math/vec3';
import { solve } from '../solvers';
import type { SolveOutcome } from '../types';
import { dot, sub } from './atlasOracle';
import { assembleExport, measureInput, type MeasuredInput } from './atlasRun';
import {
  compareExports,
  type ComparisonExport,
  type ExportInput,
  type ExportRecord,
  type ExportRevision,
  type ReferenceTable,
} from './comparisonExport';
import { GRID_FIGURES, gridCaseId, gridExpectation, gridTask, type GridCase } from './grid';
import type { Closing } from './gridClasses';
import { buildFigure, type GridFigure } from './gridGeometry';
import { REVIEW_TASKS, type ReviewTask } from './gridReview';

export const DETOUR_CODES = ['law-of-cosines', 'heron', 'converse-pythagoras', 'median-formula', 'exterior-point'] as const;
export type DetourCode = (typeof DETOUR_CODES)[number];
export type PlanTier = 'technique' | 'fallback' | 'volume' | 'legacy-recipe';

export interface GridFields {
  /** Teacher board lines of the class (or of the review reference); null when the class has none. */
  readonly estimate: number | null;
  readonly overEstimate: boolean | null;
  /** The winning plan id and its tier; null when nothing was published. */
  readonly technique: string | null;
  readonly tier: PlanTier | null;
  readonly detours: readonly DetourCode[];
  readonly closing: Closing | null;
  /** Null for the review group, whose tasks have no oracle class. */
  readonly unnatural: boolean | null;
  /** The image of the question under a symmetry of the figure, solved too; null when the orbit was not sampled. */
  readonly symmetry: { readonly image: string; readonly consistent: boolean } | null;
}

/** A plan id starts with its tier: `technique.<id>#<role>`, `goal.*` for the general search; everything else is a recipe. */
export function tierOf(winner: string | null): PlanTier | null {
  if (!winner) return null;
  if (winner.startsWith('technique.')) return 'technique';
  if (winner.startsWith('goal.')) return 'fallback';
  if (winner.startsWith('volume')) return 'volume';
  return 'legacy-recipe';
}

// ---- detours ----------------------------------------------------------------------------------

function proofOf(outcome: SolveOutcome | null) {
  return outcome?.ok && outcome.diagnostics?.kind === 'semantic-proof' ? outcome.diagnostics.proof : null;
}
/** The rules of the published proof, sorted: the rule multiset used to compare symmetric questions. */
export function proofRules(outcome: SolveOutcome | null): string[] {
  return (proofOf(outcome)?.applications ?? []).map((app) => app.rule).sort();
}
export function detourCodes(outcome: SolveOutcome | null, hull: GridFigure['hull'] | null): DetourCode[] {
  const proof = proofOf(outcome);
  if (!proof) return [];
  const found = new Set<DetourCode>();
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  for (const app of proof.applications) {
    if (app.rule === 'angle.cosine' || app.rule === 'length.cosine') found.add('law-of-cosines');
    if (app.rule === 'area.heron') found.add('heron');
    if (app.rule === 'metric.translation-length') found.add('median-formula');
    for (const premise of app.premises) {
      const source = byId.get(premise.app);
      if (source?.rule === 'metric.pythagoras-converse' && source.outputs[premise.output]?.kind === 'orthogonal-directions')
        found.add('converse-pythagoras');
    }
    if (hull)
      for (const id of app.introduces) {
        const at = proof.points[id];
        if (at && hull.some((face) => dot(sub(vApprox(at), face.point), face.normal) > 1e-7)) found.add('exterior-point');
      }
  }
  return DETOUR_CODES.filter((code) => found.has(code));
}

/** `law-of-cosines` is natural when the teacher closes in a general triangle, an exterior point in `parallel-intersection`. */
export function isUnnatural(
  detours: readonly DetourCode[],
  cls: string,
  closing: Closing | null,
  options: { readonly edgeLengthsOnly?: boolean } = {},
): boolean {
  if (cls === 'other') return false;
  return detours.some(
    (code) =>
      !(
        (code === 'law-of-cosines' && closing === 'general') ||
        (code === 'converse-pythagoras' && options.edgeLengthsOnly) ||
        (code === 'exterior-point' && cls === 'parallel-intersection')
      ),
  );
}

// ---- symmetry ---------------------------------------------------------------------------------

interface Fingerprint {
  readonly outcome: string;
  readonly answer: string;
  readonly steps: number;
  readonly rules: readonly string[];
}
/** The answer right of the last `=` and before `\approx`, plus its words: independent of the point names. */
function answerOf(record: ExportRecord): string {
  const tex = record.answer.tex ?? '';
  const before = tex.split('\\approx')[0];
  return `${before.slice(before.lastIndexOf('=') + 1).trim()}|${record.answer.text ?? ''}`;
}
function fingerprint(record: ExportRecord, outcome: SolveOutcome | null): Fingerprint {
  return {
    outcome: record.outcome,
    answer: record.outcome === 'success' ? answerOf(record) : '',
    steps: record.stepCount,
    rules: proofRules(outcome),
  };
}
const sameFingerprint = (a: Fingerprint, b: Fingerprint): boolean => JSON.stringify(a) === JSON.stringify(b);

// ---- measurement ------------------------------------------------------------------------------

const NO_REFERENCES: ReferenceTable = { ceilings: new Map(), preferredRefusals: new Set() };
const METHODS = ['synthetic'] as const;

function measure(input: Parameters<typeof measureInput>[0]): { measured: MeasuredInput; outcome: SolveOutcome | null } {
  let outcome: SolveOutcome | null = null;
  const measured = measureInput(input, NO_REFERENCES, {
    methods: METHODS,
    services: {
      solve: (kind, request) => {
        outcome = solve(kind, request);
        return outcome;
      },
    },
  });
  return { measured, outcome };
}
function attach(
  measured: MeasuredInput,
  outcome: SolveOutcome | null,
  info: { estimate: number | null; cls: string | null; closing: Closing | null; symmetry: GridFields['symmetry'] },
  hull: GridFigure['hull'] | null,
  idPrefix = '',
): MeasuredInput {
  const [record] = measured.records;
  const search = outcome?.search;
  const technique = record.outcome === 'success' && search && 'winner' in search && search.winner ? search.winner : null;
  const detours = record.outcome === 'success' ? detourCodes(outcome, hull) : [];
  const grid: GridFields = {
    estimate: info.estimate,
    overEstimate: info.estimate === null || record.outcome !== 'success' ? null : record.stepCount > info.estimate,
    technique,
    tier: tierOf(technique),
    detours,
    closing: info.closing,
    unnatural: info.cls === null ? null : isUnnatural(detours, info.cls, info.closing),
    symmetry: info.symmetry,
  };
  const elapsedMs = Math.round(measured.elapsedMs);
  return {
    exportInput: {
      ...measured.exportInput,
      inputId: idPrefix + measured.exportInput.inputId,
      timing: { ...measured.exportInput.timing, elapsedMs },
    },
    // The search budget of a solved case is not part of the grid; refusals keep theirs.
    records: [{ ...record, inputId: idPrefix + record.inputId, budget: record.outcome === 'success' ? null : record.budget, grid }],
    elapsedMs,
  };
}

/** Measure one grid case (and, when the orbit is sampled, one image of it) through the public synthetic path. */
export function measureGridCase(c: GridCase): MeasuredInput {
  const def = GRID_FIGURES.find((d) => d.id === c.figure)!;
  const fig = buildFigure(def, c.variant);
  const task = gridTask(def, c.variant, c.question, gridCaseId(def, c.variant, c.question));
  const { measured, outcome } = measure({
    source: 'grid',
    task,
    grid: {
      expectation: gridExpectation(task),
      structure: c.cls,
      group: c.figure,
      variant: c.variant,
      orbitSize: c.orbitSize,
    },
  });
  let symmetry: GridFields['symmetry'] = null;
  if (c.image) {
    const imageTask = gridTask(def, c.variant, c.image, gridCaseId(def, c.variant, c.image, '~image'));
    const again = measure({
      source: 'grid',
      task: imageTask,
      grid: { expectation: null, structure: c.cls, group: c.figure, variant: c.variant, orbitSize: 1 },
    });
    symmetry = {
      image: imageTask.id,
      consistent: sameFingerprint(fingerprint(measured.records[0], outcome), fingerprint(again.measured.records[0], again.outcome)),
    };
  }
  return attach(measured, outcome, { estimate: c.estimate, cls: c.cls, closing: c.closing, symmetry }, fig.hull);
}

/** Measure one task of the review group; its reference replaces the class estimate and no class is assigned. */
export function measureReviewTask(review: ReviewTask): MeasuredInput {
  const { measured, outcome } = measure({
    source: 'grid',
    task: review.task,
    grid: {
      expectation: gridExpectation(review.task),
      structure: `review/${review.task.kind}`,
      group: 'review',
      variant: review.task.id,
      orbitSize: 1,
    },
  });
  return attach(measured, outcome, { estimate: review.ref, cls: null, closing: null, symmetry: null }, null, 'review:');
}
export const REVIEW_INPUTS = REVIEW_TASKS;

// ---- aggregates and gate -----------------------------------------------------------------------

export interface GridCell {
  readonly figure: string;
  readonly kind: string;
  readonly cls: string;
  n: number;
  refused: number;
  errors: number;
  wrong: number;
  weaker: number;
  unsound: number;
  overEstimate: number;
  withEstimate: number;
  unnatural: number;
  sampled: number;
  mismatches: number;
  detours: Record<string, number>;
  steps: number[];
  ms: number[];
}
export const percentile = (values: readonly number[], p: number): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};
const cellKey = (input: ExportInput) => `${input.group}|${input.kind}|${input.structure}`;

/** Fold an export into cells keyed by figure, kind and class (the `review` group is one figure). */
export function summarizeGrid(doc: ComparisonExport): Map<string, GridCell> {
  const inputs = new Map(doc.inputs.map((input) => [input.inputId, input]));
  const cells = new Map<string, GridCell>();
  for (const record of doc.records) {
    const input = inputs.get(record.inputId);
    if (!input || record.outcome === 'not-measured') continue;
    const key = cellKey(input);
    let cell = cells.get(key);
    if (!cell)
      cells.set(
        key,
        (cell = {
          figure: input.group ?? '?',
          kind: input.kind,
          cls: input.structure,
          n: 0,
          refused: 0,
          errors: 0,
          wrong: 0,
          weaker: 0,
          unsound: 0,
          overEstimate: 0,
          withEstimate: 0,
          unnatural: 0,
          sampled: 0,
          mismatches: 0,
          detours: {},
          steps: [],
          ms: [],
        }),
      );
    cell.n += 1;
    if (record.outcome === 'refused') cell.refused += 1;
    if (record.outcome === 'error') cell.errors += 1;
    if (record.verdict === 'wrong-answer') cell.wrong += 1;
    if (record.verdict === 'weaker-answer') cell.weaker += 1;
    if (record.verdict === 'unsound-proof') cell.unsound += 1;
    const grid = record.grid;
    if (grid) {
      if (grid.overEstimate !== null) cell.withEstimate += 1;
      if (grid.overEstimate) cell.overEstimate += 1;
      if (grid.unnatural) cell.unnatural += 1;
      for (const code of grid.detours) cell.detours[code] = (cell.detours[code] ?? 0) + 1;
      if (grid.symmetry) {
        cell.sampled += 1;
        if (!grid.symmetry.consistent) cell.mismatches += 1;
      }
    }
    if (record.outcome === 'success') cell.steps.push(record.stepCount);
    if (input.timing.elapsedMs !== null) cell.ms.push(input.timing.elapsedMs);
  }
  return cells;
}

export interface GridHeadline {
  readonly label: string;
  readonly n: number;
  readonly refused: number;
  readonly unnatural: number;
  readonly overEstimate: number;
  readonly withEstimate: number;
  readonly sampled: number;
  readonly mismatches: number;
  readonly wrong: number;
  readonly p95: number;
  readonly totalMs: number;
}
/** Headline rows: one per kind, one for the whole run, and one for the review group. */
export function headline(cells: ReadonlyMap<string, GridCell>): GridHeadline[] {
  const rows = new Map<string, GridCell[]>();
  const push = (label: string, cell: GridCell) => rows.set(label, [...(rows.get(label) ?? []), cell]);
  for (const cell of cells.values()) {
    if (cell.figure === 'review') push('review', cell);
    else {
      push(cell.kind, cell);
      push('total', cell);
    }
  }
  return [...rows].map(([label, group]) => {
    const sum = (pick: (c: GridCell) => number) => group.reduce((s, c) => s + pick(c), 0);
    const ms = group.flatMap((c) => c.ms);
    return {
      label,
      n: sum((c) => c.n),
      refused: sum((c) => c.refused + c.errors),
      unnatural: sum((c) => c.unnatural),
      overEstimate: sum((c) => c.overEstimate),
      withEstimate: sum((c) => c.withEstimate),
      sampled: sum((c) => c.sampled),
      mismatches: sum((c) => c.mismatches),
      wrong: sum((c) => c.wrong + c.weaker + c.unsound),
      p95: percentile(ms, 0.95),
      totalMs: ms.reduce((s, v) => s + v, 0),
    };
  });
}

const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
/** The headline table of a run, one row per kind. */
export function formatHeadline(rows: readonly GridHeadline[]): string {
  const head = ['kind', 'n', 'refused', 'refusal', 'wrong', 'unnatural', 'overEstimate', 'asym', 'p95 ms'];
  const body = rows
    .slice()
    .sort((a, b) => (a.label === 'total' ? 1 : b.label === 'total' ? -1 : a.label < b.label ? -1 : 1))
    .map((r) => [
      r.label,
      String(r.n),
      String(r.refused),
      pct(r.refused, r.n),
      String(r.wrong),
      `${r.unnatural}`,
      `${r.overEstimate}/${r.withEstimate} ${pct(r.overEstimate, r.withEstimate)}`,
      `${r.mismatches}/${r.sampled}`,
      String(Math.round(r.p95)),
    ]);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const line = (row: readonly string[]) => row.map((cell, i) => cell.padEnd(widths[i])).join('  ');
  return [line(head), line(widths.map((w) => '-'.repeat(w))), ...body.map(line)].join('\n');
}

export interface GateResult {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly counts: ReturnType<typeof compareExports>['counts'];
}
/** The `grid.md` section 6 gate: what a merged slice may not do on `core` against the baseline. */
export function gridGate(baseline: ComparisonExport, candidate: ComparisonExport): GateResult {
  const compared = compareExports(baseline, candidate);
  const before = summarizeGrid(baseline);
  const after = summarizeGrid(candidate);
  const failures: string[] = [];
  for (const [key, cell] of after) {
    const old = before.get(key);
    if (!old) continue;
    const worse = (name: string, now: number, was: number) => now > was && failures.push(`${key}: ${name} ${was} -> ${now}`);
    worse('wrong/weaker/unsound', cell.wrong + cell.weaker + cell.unsound, old.wrong + old.weaker + old.unsound);
    worse('refusals', cell.refused + cell.errors, old.refused + old.errors);
    worse('unnatural', cell.unnatural, old.unnatural);
    worse('symmetry mismatches', cell.mismatches, old.mismatches);
  }
  if (compared.counts.lost) failures.push(`${compared.counts.lost} record(s) lost their success`);
  const rowsBefore = new Map(headline(before).map((r) => [r.label, r]));
  for (const row of headline(after)) {
    const old = rowsBefore.get(row.label);
    // A subset run is compared only where it measured exactly what the baseline measured.
    if (!old || !old.p95 || old.n !== row.n) continue;
    if (row.label === 'total') {
      if (row.totalMs > 1.1 * old.totalMs)
        failures.push(`total time ${Math.round(old.totalMs)} -> ${Math.round(row.totalMs)} ms (limit +10%)`);
    } else if (row.label !== 'review' && row.p95 > 1.25 * old.p95)
      failures.push(`${row.label}: p95 ${Math.round(old.p95)} -> ${Math.round(row.p95)} ms (limit +25%)`);
  }
  return { ok: failures.length === 0, failures, counts: compared.counts };
}

/** A candidate export of the whole grid: the pieces measured by the runner, in a fixed order. */
export function gridPolicy(
  tier: string,
  figures: readonly string[] | null,
  kinds: readonly string[] | null,
  stride = 1,
  switches: { readonly disabledRecipes: readonly string[]; readonly noTier: boolean } = { disabledRecipes: [], noTier: false },
): ComparisonExport['policy'] {
  return {
    name: `grid-${tier}`,
    description: 'Orbit-reduced questions of the supported figures, synthetic method only (grid.md).',
    selection: {
      tier,
      figures,
      kinds,
      stride,
      methods: [...METHODS],
      ...(switches.disabledRecipes.length ? { disabledRecipes: [...switches.disabledRecipes] } : {}),
      ...(switches.noTier ? { noTier: true } : {}),
    },
  };
}
export { assembleExport as assembleGridExport };

/** The per-cell table: figure, kind, class, counts, steps and times. */
export function formatCells(cells: ReadonlyMap<string, GridCell>): string {
  const head = ['figure', 'kind', 'class', 'n', 'refused', 'wrong', 'over/est', 'unnat', 'sym', 'steps p50/p90', 'ms p50/p95', 'detours'];
  const body = [...cells.values()]
    .sort((a, b) => (a.figure + a.kind + a.cls < b.figure + b.kind + b.cls ? -1 : 1))
    .map((c) => [
      c.figure,
      c.kind,
      c.cls,
      String(c.n),
      String(c.refused + c.errors),
      String(c.wrong + c.weaker + c.unsound),
      `${c.overEstimate}/${c.withEstimate}`,
      String(c.unnatural),
      `${c.mismatches}/${c.sampled}`,
      `${percentile(c.steps, 0.5)}/${percentile(c.steps, 0.9)}`,
      `${Math.round(percentile(c.ms, 0.5))}/${Math.round(percentile(c.ms, 0.95))}`,
      Object.entries(c.detours)
        .map(([k, v]) => `${k}:${v}`)
        .join(' '),
    ]);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const line = (row: readonly string[]) =>
    row
      .map((cell, i) => cell.padEnd(widths[i]))
      .join('  ')
      .trimEnd();
  return [line(head), ...body.map(line)].join('\n');
}

/** The review group, one line per task: verdict, steps against the teacher's reference, winner and detours. */
export function formatReview(doc: ComparisonExport): string {
  const inputs = new Map(doc.inputs.map((input) => [input.inputId, input]));
  const rows = doc.records.flatMap((record) => {
    const input = inputs.get(record.inputId);
    if (!input || input.group !== 'review' || !record.grid) return [];
    const ref = record.grid.estimate;
    const mark =
      record.outcome !== 'success'
        ? 'REFUSED'
        : ref !== null && record.stepCount > ref + 1
          ? 'over+1'
          : ref !== null && record.stepCount > ref
            ? 'over'
            : 'ok';
    return [
      [
        input.taskId.replace(/^rv-/, ''),
        record.verdict,
        record.outcome === 'success' ? String(record.stepCount) : '-',
        `ref ${ref}`,
        mark,
        record.grid.technique ?? record.failure?.code ?? '',
        record.grid.detours.join(','),
      ],
    ];
  });
  if (!rows.length) return '';
  const widths = [0, 1, 2, 3, 4, 5, 6].map((i) => Math.max(...rows.map((row) => row[i].length)));
  return [
    'review group:',
    ...rows.map((row) =>
      row
        .map((cell, i) => cell.padEnd(widths[i]))
        .join('  ')
        .trimEnd(),
    ),
  ].join('\n');
}
export type { ExportRevision };
