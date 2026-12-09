import type { GeneralToolClass } from '../claim/toolClasses';
import type { SolutionMethod } from '../types';
import type { OptimalityRow, OptimalityVerdict } from './optimality';

type BaselineEntry = Pick<
  OptimalityRow,
  'task' | 'collection' | 'verdict' | 'method' | 'tools' | 'extraTools' | 'ideas' | 'boardSteps' | 'printedSteps'
>;
type BaselineRun = {
  readonly method: SolutionMethod;
  readonly verdict: OptimalityVerdict;
  readonly tools: readonly GeneralToolClass[] | null;
  readonly presentationGaps: readonly string[] | null;
};
type BaselineEntryWithMethods = BaselineEntry & { readonly runs: readonly BaselineRun[] };
export interface OptimalityMeasurement {
  readonly ranking: 'production' | 'enroll-all';
  readonly scope: 'task-book' | 'selected';
  readonly observer: string;
  readonly node: string;
  readonly worktree: string | null;
}
type MethodBaseline = {
  readonly schemaVersion: 2;
  readonly revision: string;
  /** Older external v2 exports may omit the measurement record. */
  readonly measurement?: OptimalityMeasurement;
  readonly rows: readonly BaselineEntryWithMethods[];
};
export type OptimalityBaseline =
  { readonly schemaVersion: 1; readonly revision?: string; readonly rows: readonly BaselineEntry[] } | MethodBaseline;

export function createOptimalityBaseline(
  rows: readonly OptimalityRow[],
  revision: string,
  measurement: OptimalityMeasurement,
): MethodBaseline {
  return {
    schemaVersion: 2,
    revision,
    measurement,
    rows: rows.map(({ kind: _kind, runs, ...row }) => ({
      ...row,
      runs: runs.map(({ method, verdict, tools, toolsMeasured, presentationGaps }) => ({
        method,
        verdict,
        tools: toolsMeasured ? tools : null,
        presentationGaps,
      })),
    })),
  };
}

const verdicts = new Set(['optimal', 'too-long', 'extra-tool', 'published-gaps', 'unmeasured', 'refused', 'out-of-scope']);
const strings = (value: unknown): boolean => Array.isArray(value) && value.every((item) => typeof item === 'string');
const method = (value: unknown): boolean => value === 'synthetic' || value === 'volume';
const numberOrNull = (value: unknown): boolean => value === null || (typeof value === 'number' && Number.isFinite(value));
const fingerprint = (value: unknown): boolean => typeof value === 'string' && /^[a-f\d]{64}$/.test(value);

function validMeasurement(value: unknown): value is OptimalityMeasurement {
  if (!value || typeof value !== 'object') return false;
  const { ranking, scope, observer, node, worktree } = value as Partial<OptimalityMeasurement>;
  return (
    (ranking === 'production' || ranking === 'enroll-all') &&
    (scope === 'task-book' || scope === 'selected') &&
    fingerprint(observer) &&
    typeof node === 'string' &&
    /^v\d+\.\d+\.\d+/.test(node) &&
    (worktree === null || fingerprint(worktree))
  );
}

export function parseOptimalityBaseline(value: unknown): OptimalityBaseline {
  if (!value || typeof value !== 'object' || !('schemaVersion' in value) || !('rows' in value)) throw Error('Invalid optimality baseline');
  const { schemaVersion, rows } = value;
  if ((schemaVersion !== 1 && schemaVersion !== 2) || !Array.isArray(rows) || !rows.length) throw Error('Invalid optimality baseline');
  if (schemaVersion === 2) {
    if (!('revision' in value) || typeof value.revision !== 'string' || !value.revision)
      throw Error('Missing optimality baseline revision');
    if ('measurement' in value && !validMeasurement(value.measurement)) throw Error('Invalid optimality baseline measurement');
  }
  const tasks = new Set<string>();
  for (const row of rows) {
    if (
      !row ||
      typeof row.task !== 'string' ||
      !row.task ||
      tasks.has(row.task) ||
      typeof row.collection !== 'string' ||
      !verdicts.has(row.verdict) ||
      (row.method !== null && !method(row.method)) ||
      !strings(row.tools) ||
      !strings(row.extraTools) ||
      !numberOrNull(row.ideas) ||
      !numberOrNull(row.boardSteps) ||
      !numberOrNull(row.printedSteps)
    )
      throw Error('Invalid optimality baseline entry');
    tasks.add(row.task);
    if (schemaVersion === 2) {
      if (!Array.isArray(row.runs) || !row.runs.length) throw Error(`Missing method evidence in optimality baseline: ${row.task}`);
      const methods = new Set<SolutionMethod>();
      for (const run of row.runs) {
        if (
          !run ||
          !method(run.method) ||
          methods.has(run.method) ||
          !verdicts.has(run.verdict) ||
          (run.tools !== null && !strings(run.tools)) ||
          (run.presentationGaps !== null && !strings(run.presentationGaps))
        )
          throw Error(`Invalid method evidence in optimality baseline: ${row.task}`);
        methods.add(run.method);
      }
    }
  }
  return value as OptimalityBaseline;
}

export function assertProductionOptimalityBaseline(baseline: OptimalityBaseline): void {
  if (
    baseline.schemaVersion !== 2 ||
    !/^(?:[a-f\d]{40}|[a-f\d]{64})$/.test(baseline.revision) ||
    baseline.measurement?.ranking !== 'production' ||
    baseline.measurement.scope !== 'task-book' ||
    baseline.measurement.worktree !== null
  )
    throw Error('The committed method baseline requires a production measurement of the full task book from a clean revision');
}

const solved = (verdict: OptimalityVerdict) => verdict !== 'refused' && verdict !== 'out-of-scope';
type ComparedRun = Pick<OptimalityRow['runs'][number], 'method' | 'solved' | 'verdict' | 'tools' | 'toolsMeasured' | 'presentationGaps'>;
type ComparedRow = { readonly task: string; readonly runs: readonly ComparedRun[] };

/** Apply the legacy promises to the independently measured reference, before considering a changed solver. */
export function historicalOptimalityLosses(
  legacy: Extract<OptimalityBaseline, { readonly schemaVersion: 1 }>,
  reference: MethodBaseline,
  selectedTasks?: ReadonlySet<string>,
): ReadonlySet<string> {
  const recorded = reference.rows.map((row) => ({
    task: row.task,
    runs: row.runs.map((run) => ({
      ...run,
      solved: solved(run.verdict),
      toolsMeasured: run.tools !== null,
      tools: run.tools ?? [],
    })),
  }));
  return new Set(optimalityRegressions(legacy, recorded, selectedTasks));
}

/** Check the recorded promises inside the selected task scope. A legacy baseline only knows the best task verdict. */
export function optimalityRegressions(
  baseline: OptimalityBaseline,
  current: readonly ComparedRow[],
  selectedTasks?: ReadonlySet<string>,
): string[] {
  const byTask = new Map(current.map((row) => [row.task, row]));
  const losses: string[] = [];
  if (baseline.schemaVersion === 1) {
    for (const before of baseline.rows) {
      if ((selectedTasks && !selectedTasks.has(before.task)) || !solved(before.verdict)) continue;
      const live = byTask.get(before.task)?.runs.filter((run) => run.solved && solved(run.verdict)) ?? [];
      if (!live.length) {
        losses.push(`${before.task}: lost solved task`);
        continue;
      }
      // Historic optima with unknown idea counts had no quality evidence. The old artifact
      // also knew nothing about display completeness or the other methods for this task.
      if (before.ideas === null) continue;
      if (before.verdict === 'optimal' && live.every((run) => run.verdict === 'too-long' || run.verdict === 'extra-tool'))
        losses.push(`${before.task}: lost measured optimal verdict`);
      if (!before.tools.length && live.every((run) => run.toolsMeasured && run.tools.length > 0))
        losses.push(`${before.task}: lost verified tool-free argument`);
    }
    return losses;
  }

  for (const before of baseline.rows) {
    if (selectedTasks && !selectedTasks.has(before.task)) continue;
    const after = byTask.get(before.task);
    for (const previous of before.runs) {
      if (!solved(previous.verdict)) continue;
      const label = `${before.task}/${previous.method}`;
      const run = after?.runs.find((item) => item.method === previous.method);
      if (!run?.solved || !solved(run.verdict)) {
        losses.push(`${label}: lost solved method (${run?.verdict ?? 'absent'})`);
        continue;
      }
      if (previous.verdict === 'optimal' && run.verdict !== 'optimal') losses.push(`${label}: lost optimal verdict (${run.verdict})`);
      if (previous.presentationGaps?.length === 0 && run.presentationGaps?.length !== 0)
        losses.push(`${label}: lost checked complete explanation (${run.presentationGaps ? 'published gaps' : 'unmeasured'})`);
      if (previous.tools?.length === 0 && (!run.toolsMeasured || run.tools.length > 0))
        losses.push(`${label}: lost verified tool-free argument (${run.toolsMeasured ? run.tools.join(', ') : 'unmeasured'})`);
    }
  }
  return losses;
}
