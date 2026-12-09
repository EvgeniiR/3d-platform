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
import { compareExports, type ComparisonExport, type ExportInput, type ExportRecord, type ReferenceTable } from './comparisonExport';
import { GRID_FIGURES, gridCaseId, gridExpectation, gridTask, type GridCase } from './grid';
import type { Closing } from './gridClasses';
import { buildFigure, type GridFigure } from './gridGeometry';
import { REVIEW_TASKS, type ReviewTask } from './gridReview';

const DETOUR_CODES = ['law-of-cosines', 'heron', 'converse-pythagoras', 'median-formula', 'exterior-point'] as const;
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
function proofRules(outcome: SolveOutcome | null): string[] {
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
/** A qualitative conclusion is invariant under renaming its points and carriers. */
function answerOf(record: ExportRecord, outcome: SolveOutcome | null): string {
  const proof = proofOf(outcome);
  const conclusion = proof?.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
  if (conclusion?.kind === 'line-position') return `${conclusion.kind}:${conclusion.value}`;
  if (conclusion?.kind === 'orthogonal-directions' || conclusion?.kind === 'planes-parallel') return conclusion.kind;
  const tex = record.answer.tex ?? '';
  const before = tex.split('\\approx')[0];
  return `${before.slice(before.lastIndexOf('=') + 1).trim()}|${record.answer.text ?? ''}`;
}
export function symmetryFingerprint(record: ExportRecord, outcome: SolveOutcome | null): Fingerprint {
  return {
    outcome: record.outcome,
    answer: record.outcome === 'success' ? answerOf(record, outcome) : '',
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
      consistent: sameFingerprint(
        symmetryFingerprint(measured.records[0], outcome),
        symmetryFingerprint(again.measured.records[0], again.outcome),
      ),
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
const percentile = (values: readonly number[], p: number): number => {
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

type GridRegressionKind = 'wrong-answer' | 'new-error' | 'new-refusal' | 'lost-success' | 'unnatural-proof' | 'symmetry-mismatch';
interface GridRegression {
  readonly kind: GridRegressionKind;
  readonly inputId: string;
  readonly taskId: string;
  readonly method: ExportRecord['method'];
  readonly previousVerdict: ExportRecord['verdict'] | null;
  readonly verdict: ExportRecord['verdict'];
  readonly image?: string;
}

export interface GateResult {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly regressions: readonly GridRegression[];
  readonly counts: ReturnType<typeof compareExports>['counts'];
  readonly coverage: {
    readonly comparedRecords: number;
    readonly baselineOnlyInputs: number;
    readonly candidateOnlyInputs: number;
    readonly unmeasuredRecords: number;
    readonly comparedSymmetryPairs: number;
    readonly baselineOnlySymmetryPairs: number;
    readonly candidateOnlySymmetryPairs: number;
    readonly timingConditions: 'matching' | 'different' | 'unrecorded';
    readonly timingSkipped: readonly string[];
  };
}

function gridSelection(doc: ComparisonExport): string {
  const { tier, stride = 1, figures = null, kinds = null, review = !figures && !kinds, methods, disabledRecipes } = doc.policy.selection;
  const order = (values: unknown) => (Array.isArray(values) ? [...new Set(values)].sort() : null);
  return JSON.stringify([tier, stride, order(figures), order(kinds), review, order(methods), order(disabledRecipes)]);
}

function timingConditions(baseline: ComparisonExport, candidate: ComparisonExport): GateResult['coverage']['timingConditions'] {
  const identity = ({ conditions }: ComparisonExport) => {
    const { node, cache, locale, gridRuntime } = conditions;
    if (!node || !gridRuntime?.cpu || !gridRuntime.platform || !gridRuntime.arch) return null;
    const { platform, arch, cpu, batch } = gridRuntime;
    if (!Number.isSafeInteger(batch) || batch < 1) return null;
    return JSON.stringify([node, cache, locale, platform, arch, cpu, batch]);
  };
  const before = identity(baseline);
  const after = identity(candidate);
  return !before || !after ? 'unrecorded' : before === after ? 'matching' : 'different';
}

/** The `grid.md` section 6 gate: what a merged slice may not do on `core` against the baseline. */
export function gridGate(baseline: ComparisonExport, candidate: ComparisonExport): GateResult {
  const compared = compareExports(baseline, candidate);
  const sameSelection = gridSelection(baseline) === gridSelection(candidate);
  const baselineInputs = new Map(baseline.inputs.map((input) => [input.inputId, input]));
  const candidateInputs = new Map(candidate.inputs.map((input) => [input.inputId, input]));
  const rowKey = (record: Pick<ExportRecord, 'inputId' | 'method'>) => `${record.inputId}/${record.method}`;
  const baselineRecords = new Map(baseline.records.map((record) => [rowKey(record), record]));
  const lostSuccesses = new Set(compared.transitions.filter((row) => row.transition === 'lost').map(rowKey));
  const regressions: GridRegression[] = [];
  const timingSkipped: string[] = [];
  const coverage = {
    comparedRecords: 0,
    baselineOnlyInputs: compared.onlyInBaseline.length,
    candidateOnlyInputs: compared.onlyInCandidate.length,
    unmeasuredRecords: compared.notComparable.length,
    comparedSymmetryPairs: 0,
    baselineOnlySymmetryPairs: 0,
    candidateOnlySymmetryPairs: 0,
    timingConditions: timingConditions(baseline, candidate),
    timingSkipped,
  };
  const untimed = new Set<string>();

  for (const record of candidate.records) {
    const key = rowKey(record);
    const previous = baselineRecords.get(key);
    const input = candidateInputs.get(record.inputId)!;
    const regression = (kind: GridRegressionKind, image?: string) =>
      regressions.push({
        kind,
        inputId: record.inputId,
        taskId: input.taskId,
        method: record.method,
        previousVerdict: previous?.verdict ?? null,
        verdict: record.verdict,
        ...(image ? { image } : {}),
      });
    const wrong = ['wrong-answer', 'weaker-answer', 'unsound-proof'].includes(record.verdict);
    if (wrong) regression('wrong-answer');
    if (!previous || record.outcome === 'not-measured' || previous.outcome === 'not-measured') continue;
    coverage.comparedRecords++;
    if (record.outcome === 'error' && previous.outcome !== 'error') regression('new-error');
    else if (record.outcome === 'refused' && previous.outcome === 'success') regression('new-refusal');
    else if (lostSuccesses.has(key) && !wrong) regression('lost-success');
    if (previous.grid?.unnatural === false && record.grid?.unnatural === true) regression('unnatural-proof');
    const oldPair = previous.grid?.symmetry;
    const newPair = record.grid?.symmetry;
    if (oldPair && newPair && oldPair.image === newPair.image) {
      coverage.comparedSymmetryPairs++;
      if (oldPair.consistent && !newPair.consistent) regression('symmetry-mismatch', newPair.image);
    } else {
      if (oldPair) coverage.baselineOnlySymmetryPairs++;
      if (newPair) coverage.candidateOnlySymmetryPairs++;
    }
    const earlier = baselineInputs.get(record.inputId)!;
    if (input.group !== 'review' && (earlier.timing.elapsedMs === null || input.timing.elapsedMs === null)) {
      untimed.add(input.kind);
      untimed.add('total');
    }
  }

  const failures: string[] = [];
  if (!coverage.comparedRecords) failures.push('No measured records match the baseline');
  if (sameSelection && (coverage.baselineOnlyInputs || coverage.unmeasuredRecords || coverage.baselineOnlySymmetryPairs))
    failures.push('The run is missing baseline measurements for the same selection');
  const labels: Record<GridRegressionKind, string> = {
    'wrong-answer': 'wrong/weaker/unsound record(s)',
    'new-error': 'new execution error(s)',
    'new-refusal': 'new refusal(s)',
    'lost-success': 'lost success verdict(s)',
    'unnatural-proof': 'new unnatural proof(s)',
    'symmetry-mismatch': 'new symmetry mismatch(es)',
  };
  for (const [kind, label] of Object.entries(labels)) {
    const count = regressions.filter((row) => row.kind === kind).length;
    if (count) failures.push(`${count} ${label}`);
  }
  const rowsBefore = new Map(headline(summarizeGrid(baseline)).map((r) => [r.label, r]));
  const sameTimingInputs =
    sameSelection &&
    !coverage.baselineOnlySymmetryPairs &&
    !coverage.candidateOnlySymmetryPairs &&
    coverage.comparedRecords === baseline.records.length &&
    coverage.comparedRecords === candidate.records.length &&
    baseline.records.every((record, at) => rowKey(record) === rowKey(candidate.records[at]));
  for (const row of headline(summarizeGrid(candidate))) {
    if (row.label === 'review') continue;
    const old = rowsBefore.get(row.label);
    // A different selection also changes which measurements warm each child process.
    if (!sameTimingInputs || coverage.timingConditions !== 'matching' || !old?.p95 || old.n !== row.n || untimed.has(row.label)) {
      timingSkipped.push(row.label);
      continue;
    }
    if (row.label === 'total') {
      if (row.totalMs > 1.1 * old.totalMs)
        failures.push(`total time ${Math.round(old.totalMs)} -> ${Math.round(row.totalMs)} ms (limit +10%)`);
    } else if (row.p95 > 1.25 * old.p95)
      failures.push(`${row.label}: p95 ${Math.round(old.p95)} -> ${Math.round(row.p95)} ms (limit +25%)`);
  }
  return { ok: failures.length === 0, failures, regressions, counts: compared.counts, coverage };
}

/** A candidate export of the whole grid: the pieces measured by the runner, in a fixed order. */
export function gridPolicy(
  tier: string,
  figures: readonly string[] | null,
  kinds: readonly string[] | null,
  stride = 1,
  switches: { readonly disabledRecipes: readonly string[] } = { disabledRecipes: [] },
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
