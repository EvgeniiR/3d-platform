/** Deterministic printed evidence, with optional checked-DAG provenance from the public solver. */
import { appLocale, setAppLocale } from '../../i18n/locale';
import { copyPublicAnswer, type SerializedPublicAnswer } from './answerDefinitions';
import { stepDefinedLabels } from '../solutionLabels';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { getMethodOptions } from '../methods';
import { solve } from '../solvers';
import { KIND_METHODS } from '../methodSupport';
import { usesBodyFormulas, FIGURE_TARGET } from '../types';
import type { SolveSearchDiagnostics } from '../searchDiagnostics';
import type { Solution, SolutionMethod, SolutionStep, TaskKind } from '../types';
import { serializeProofDiagnostics, type SerializedProofDiagnostics } from './proofDiagnostics';
import { serializeCoordinateProofDiagnostics, type SerializedCoordinateProofDiagnostics } from './coordinateProofDiagnostics';

export const CORPUS_METHODS = ['synthetic', 'traces', 'volume', 'coordinate'] as const satisfies readonly SolutionMethod[];
export type CorpusStatus = 'ok' | 'refused' | 'error' | 'load-error' | 'input-error';
export type CorpusTuple = [task: string, method: SolutionMethod, kind: TaskKind, status: CorpusStatus, steps: number];
export type PrintedStep = Pick<SolutionStep, 'id' | 'title' | 'lines' | 'note' | 'defines' | 'definedPoints' | 'group' | 'dependsOn'>;

export interface CorpusDiagnostics {
  /** Absent from legacy outcomes and older schema-1 caches. */
  semanticProof?: SerializedProofDiagnostics;
  search?: SolveSearchDiagnostics;
  coordinateProof?: SerializedCoordinateProofDiagnostics;
  oneDimensionSteps: { status: 'heuristic'; stepIds: string[] };
  volumeMethodHonesty: {
    status: 'heuristic' | 'not-applicable';
    volumeFormulaStepIds: string[];
    finding: 'formula-present' | 'formula-not-detected' | null;
  };
}

export interface CorpusRecord {
  task: string;
  method: SolutionMethod;
  kind: TaskKind;
  title: string;
  collection: string;
  template: string;
  /** Available only in newly collected records; never inferred from refusal prose. */
  scope?: 'in-scope' | 'kind-outside-method' | 'body-formulas';
  argument?: 'school' | 'traces-coordinate' | null;
  status: CorpusStatus;
  reason: string | null;
  stepCount: number;
  steps: PrintedStep[];
  answer: SerializedPublicAnswer | null;
  question: string | null;
  route: NonNullable<Solution['route']> | null;
  routes: NonNullable<Solution['routes']>;
  routeFallback: boolean;
  warnings: string[];
  diagnostics: CorpusDiagnostics;
}

export interface CorpusSnapshot {
  schemaVersion: 1;
  locale: 'ru';
  methods: readonly SolutionMethod[];
  records: CorpusRecord[];
  tuples: CorpusTuple[];
}

/** Injectable boundaries let small failure tests exercise the same collector as the CLI. */
export interface CorpusServices {
  load: typeof loadLibraryTask;
  input: typeof taskSolveInput;
  options: typeof getMethodOptions;
  solve: typeof solve;
}
const services: CorpusServices = { load: loadLibraryTask, input: taskSolveInput, options: getMethodOptions, solve };

const DIMENSION_GROUPS = new Set([
  'edge',
  'face-diagonal',
  'space-diagonal',
  'octahedron-diagonal',
  'base-side',
  'base-radius',
  'apex-height',
  'lateral-edge',
  'lateral-face-diagonal',
  'prism-diagonal',
]);

/** Balanced TeX subscripts are notation only; detecting V = ... proves no volume ancestry. */
function hasVolumeAssignment(line: string): boolean {
  for (const match of line.matchAll(/\bV/gu)) {
    let end = match.index + 1;
    if (line[end] === '_') {
      end += 1;
      if (line[end] === '{') {
        let depth = 0;
        do {
          if (line[end] === '{') depth += 1;
          if (line[end] === '}') depth -= 1;
          end += 1;
        } while (end < line.length && depth > 0);
        if (depth !== 0) continue;
      } else {
        const subscript = /^[A-Za-z0-9]+/u.exec(line.slice(end));
        if (!subscript) continue;
        end += subscript[0].length;
      }
    }
    if (/^\s*=/u.test(line.slice(end))) return true;
  }
  return false;
}

export function corpusDiagnostics(method: SolutionMethod, steps: readonly PrintedStep[], answered: boolean): CorpusDiagnostics {
  // A family of equal dimensions still counts as one printed step. This deliberately does not
  // decide whether the derivation is necessary: group tags and short length titles are review cues.
  const dimensionSteps = steps.filter(
    (step) =>
      !stepDefinedLabels(step).length &&
      ((step.group && (DIMENSION_GROUPS.has(step.group.code) || step.group.code.startsWith('base-diagonal'))) ||
        (step.lines.length === 1 && /^(?:Длина .+ на отрезке |Length .+ on (?:the )?segment )/u.test(step.title))),
  );
  const applicable = method === 'volume' && answered;
  // Merely detects a displayed assignment to V. A hit does not establish an independent
  // volume argument, and a miss may be alternative notation; this heuristic ignores provenance.
  const volumeSteps = applicable ? steps.filter((step) => step.lines.some(hasVolumeAssignment)) : [];
  return {
    oneDimensionSteps: { status: 'heuristic', stepIds: dimensionSteps.map((step) => step.id) },
    volumeMethodHonesty: {
      status: applicable ? 'heuristic' : 'not-applicable',
      volumeFormulaStepIds: volumeSteps.map((step) => step.id),
      finding: applicable ? (volumeSteps.length ? 'formula-present' : 'formula-not-detected') : null,
    },
  };
}

function emptyRecord(task: LibraryTask, method: SolutionMethod, status: CorpusStatus, reason: string | null): CorpusRecord {
  return {
    task: task.id,
    method,
    kind: task.kind,
    title: task.title,
    collection: task.collection ?? 'core',
    template: task.template.id,
    status,
    reason,
    stepCount: 0,
    steps: [],
    answer: null,
    question: null,
    route: null,
    routes: [],
    routeFallback: false,
    warnings: [],
    diagnostics: corpusDiagnostics(method, [], false),
  };
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * All four methods, including off-scope refusals; never drops a task that fails to load. A `methods` subset
 * solves only those methods, each once and without the method registry (which solves all four to word its refusals),
 * the way the measurement grid runs the synthetic method alone.
 */
export function collectCorpus(
  tasks: readonly LibraryTask[] = LIBRARY,
  overrides: Partial<CorpusServices> = {},
  methods: readonly SolutionMethod[] = CORPUS_METHODS,
): CorpusSnapshot {
  const api = { ...services, ...overrides };
  const previousLocale = appLocale();
  setAppLocale('ru');
  const records: CorpusRecord[] = [];
  try {
    for (const task of tasks) {
      let stage: CorpusStatus = 'load-error';
      try {
        const loaded = api.load(task);
        if (!loaded.ok) throw new Error(loaded.error);
        stage = 'input-error';
        const { scene, slots, statement } = loaded.loaded;
        const input = api.input({
          scene,
          scale: { kind: 'plain' },
          taskKind: task.kind,
          slots,
          statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: task.id } },
        });
        if (!input) throw new Error('Task scene does not resolve to a solver input');
        stage = 'error';
        const solved = new Map<SolutionMethod, ReturnType<typeof solve>>();
        const options: Pick<ReturnType<typeof getMethodOptions>[number], 'method' | 'available' | 'reason' | 'failure' | 'search'>[] =
          methods === CORPUS_METHODS
            ? api.options(task.kind, input)
            : methods.map((method) => {
                const outcome = api.solve(task.kind, { ...input, method, scale: null });
                solved.set(method, outcome);
                if (outcome.ok) return { method, available: true, ...(outcome.search ? { search: outcome.search } : {}) };
                return {
                  method,
                  available: false,
                  reason: outcome.error,
                  ...(outcome.reason === 'internal-error'
                    ? { failure: { reason: outcome.reason, ...(outcome.detail ? { detail: outcome.detail } : {}) } }
                    : {}),
                  ...(outcome.search ? { search: outcome.search } : {}),
                };
              });
        const scope = (method: SolutionMethod): NonNullable<CorpusRecord['scope']> =>
          !KIND_METHODS[task.kind].includes(method)
            ? 'kind-outside-method'
            : method !== 'coordinate' && usesBodyFormulas(task.kind, input.targets?.[task.kind] ?? FIGURE_TARGET)
              ? 'body-formulas'
              : 'in-scope';
        for (const method of methods) {
          try {
            const option = options.find((candidate) => candidate.method === method);
            if (!option) throw new Error(`Method registry omitted ${method}`);
            if (!option.available) {
              records.push({
                ...emptyRecord(
                  task,
                  method,
                  option.failure ? 'error' : 'refused',
                  option.failure?.detail ?? option.reason ?? 'Method is unavailable',
                ),
                scope: scope(method),
                diagnostics: { ...corpusDiagnostics(method, [], false), ...(option.search ? { search: option.search } : {}) },
              });
              continue;
            }
            const result = solved.get(method) ?? api.solve(task.kind, { ...input, method, scale: null });
            // A failure after the registry advertised support is an error, not a refusal.
            if (!result.ok) throw new Error(result.error);
            const solution = result.solution;
            const steps = solution.steps.map(({ id, title, lines, note, defines, definedPoints, group, dependsOn }) => ({
              id,
              title,
              lines: [...lines],
              ...(note === undefined ? {} : { note }),
              ...(defines === undefined ? {} : { defines }),
              ...(definedPoints === undefined ? {} : { definedPoints: [...definedPoints] }),
              ...(group ? { group: { ...group } } : {}),
              ...(dependsOn ? { dependsOn: [...dependsOn] } : {}),
            }));
            records.push({
              ...emptyRecord(task, method, 'ok', null),
              scope: scope(method),
              argument: solution.argument ?? null,
              steps,
              stepCount: steps.length,
              answer: copyPublicAnswer(solution),
              question: solution.question,
              route: solution.route ?? null,
              routes: solution.routes ?? [],
              routeFallback: !!solution.routeFallback,
              warnings: [...solution.warnings],
              diagnostics: {
                ...corpusDiagnostics(method, steps, true),
                ...((result.search ?? option.search) ? { search: result.search ?? option.search } : {}),
                ...(result.diagnostics?.kind === 'semantic-proof'
                  ? { semanticProof: serializeProofDiagnostics(result.diagnostics, steps, method) }
                  : result.diagnostics?.kind === 'coordinate-proof'
                    ? { coordinateProof: serializeCoordinateProofDiagnostics(result.diagnostics, steps, method, solution) }
                    : {}),
              },
            });
          } catch (error) {
            records.push(emptyRecord(task, method, 'error', errorMessage(error)));
          }
        }
      } catch (error) {
        for (const method of methods) records.push(emptyRecord(task, method, stage, errorMessage(error)));
      }
    }
    return {
      schemaVersion: 1,
      locale: 'ru',
      methods,
      records,
      tuples: records.map((r) => [r.task, r.method, r.kind, r.status, r.stepCount]),
    };
  } finally {
    setAppLocale(previousLocale);
  }
}
