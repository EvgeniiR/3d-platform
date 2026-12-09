/**
 * The optimality gate: how far the published geometric proofs of the task book are from the textbook routes, computed and
 * repeatable (`npm run solve:optimality`). Per entry it takes the general-purpose tools that the proof uses and no textbook
 * route of the entry names (`claim/toolClasses.ts`), and the number of teaching ideas against the routes' board steps.
 * The verdict is a proxy: the routes are agent-drafted and unreviewed (`textbookRoutes.ts`), and an idea count does not see
 * every detour. It is calibrated against the agent audit of 2026-10-30 (`docs/solver-direction.md`, section 2), never a proof
 * of optimality; answers are checked elsewhere and never enter it.
 */
import { setAppLocale, appLocale } from '../../i18n/locale';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { repeatedFactApplications } from '../claim/teachingObjective';
import { withTeachingActivation } from '../claim/teachingEnrollment';
import { observeRankedPools } from '../observation';
import type { CompetitionPool } from '../claim/competition';
import { routeAllows, toolClassOf, type GeneralToolClass } from '../claim/toolClasses';
import { solve } from '../solvers';
import type { SolutionMethod } from '../types';
import { textbookEntry, type TextbookEntry } from './textbookRoutes';

export type OptimalityVerdict = 'optimal' | 'too-long' | 'extra-tool' | 'published-gaps' | 'unmeasured' | 'refused' | 'out-of-scope';
/** From the best to the worst: an entry takes the best verdict of the methods that were run. */
const VERDICT_ORDER: readonly OptimalityVerdict[] = [
  'optimal',
  'too-long',
  'extra-tool',
  'published-gaps',
  'unmeasured',
  'refused',
  'out-of-scope',
];
/**
 * A proof with at least this many teaching ideas per board step of the shortest route is too long. The objective counts
 * every construction and incidence idea that the board omits, so ideas run 2-5 times the board steps of an optimal proof; the
 * ratio is calibrated on the audit, where no smaller ratio separates its optimal proofs from the longer ones.
 */
const TOO_LONG_RATIO = 6;

/** One solve of one method, reduced to what the verdict reads. */
export interface OptimalityRun {
  readonly method: SolutionMethod;
  readonly solved: boolean;
  readonly reason: string | null;
  readonly ms: number;
  /** The general-purpose tool classes the proof applies, sorted. */
  readonly tools: readonly GeneralToolClass[];
  readonly toolsMeasured: boolean;
  /** The rules behind `tools`, sorted. */
  readonly toolRules: readonly string[];
  /** Applications of each of those classes in the proof. */
  readonly toolCounts: Readonly<Partial<Record<GeneralToolClass, number>>>;
  /** Applications that derive a fact an earlier application already derived. */
  readonly repeated: number;
  readonly ideas: number | null;
  /** A null value means no checked displayed-derivation record was retained. */
  readonly presentationGaps: readonly string[] | null;
  /** The proof's rules in application order, without definitions, incidences and source admissions. */
  readonly rules: readonly string[];
  readonly printedSteps: number;
  readonly applications: number;
  readonly cost: number | null;
}
export interface OptimalityRow {
  readonly task: string;
  readonly collection: string;
  readonly kind: string;
  readonly verdict: OptimalityVerdict;
  /** The method of the best run. */
  readonly method: SolutionMethod | null;
  readonly extraTools: readonly GeneralToolClass[];
  readonly tools: readonly GeneralToolClass[];
  readonly ideas: number | null;
  /** The fewest board steps among the routes. */
  readonly boardSteps: number | null;
  readonly printedSteps: number | null;
  readonly runs: readonly (OptimalityRun & { readonly verdict: OptimalityVerdict; readonly extraTools: readonly GeneralToolClass[] })[];
}

/** General-purpose tool classes of a proof's rules. */
export function proofTools(rules: Iterable<string>): {
  readonly tools: GeneralToolClass[];
  readonly toolRules: string[];
  readonly counts: Partial<Record<GeneralToolClass, number>>;
} {
  const counts: Partial<Record<GeneralToolClass, number>> = {},
    used = new Set<string>();
  for (const rule of rules) {
    const tool = toolClassOf(rule as never);
    if (!tool) continue;
    counts[tool] = (counts[tool] ?? 0) + 1;
    used.add(rule);
  }
  return { tools: (Object.keys(counts) as GeneralToolClass[]).sort(), toolRules: [...used].sort(), counts };
}

/** The classes that no route of the entry allows. */
function extraTools(entry: Pick<TextbookEntry, 'routes'>, tools: readonly GeneralToolClass[]): GeneralToolClass[] {
  return tools.filter((tool) => !entry.routes.some((route) => routeAllows(route.tools, tool)));
}

export function runVerdict(entry: TextbookEntry, run: OptimalityRun): OptimalityVerdict {
  if (!run.solved) return 'refused';
  if (run.presentationGaps?.length) return 'published-gaps';
  if (!run.toolsMeasured || run.ideas === null || run.presentationGaps === null) return 'unmeasured';
  if (extraTools(entry, run.tools).length) return 'extra-tool';
  const board = Math.min(...entry.routes.map((route) => route.boardSteps));
  return board > 0 && run.ideas >= TOO_LONG_RATIO * board ? 'too-long' : 'optimal';
}

/** The row of an entry: the best verdict of its runs. An entry without routes or outside the scope has no verdict to give. */
export function optimalityRow(
  task: Pick<LibraryTask, 'id' | 'kind'> & { collection?: string },
  runs: readonly OptimalityRun[],
  entry: TextbookEntry | undefined = textbookEntry(task.id),
): OptimalityRow {
  const inScope = entry?.inScope && entry.routes.length > 0;
  const judged = runs.map((run) => ({
    ...run,
    verdict: inScope ? runVerdict(entry, run) : ('out-of-scope' as const),
    extraTools: inScope ? extraTools(entry, run.tools) : [],
  }));
  const base = { task: task.id, collection: task.collection ?? 'core', kind: task.kind, runs: judged };
  if (!inScope)
    return { ...base, verdict: 'out-of-scope', method: null, extraTools: [], tools: [], ideas: null, boardSteps: null, printedSteps: null };
  const best = [...judged].sort((a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict))[0];
  const boardSteps = Math.min(...entry.routes.map((route) => route.boardSteps));
  if (!best) return { ...base, verdict: 'refused', method: null, extraTools: [], tools: [], ideas: null, boardSteps, printedSteps: null };
  return {
    ...base,
    verdict: best.verdict,
    method: best.method,
    extraTools: best.extraTools,
    tools: best.tools,
    ideas: best.ideas,
    boardSteps,
    printedSteps: best.solved ? best.printedSteps : null,
  };
}

/** The methods the gate solves a task by: the geometric one, and the volume method where the entry advertises it. */
const gateMethods = (task: Pick<LibraryTask, 'methods'>): SolutionMethod[] => [
  'synthetic',
  ...(task.methods?.includes('volume') ? (['volume'] as const) : []),
];

/** Solves one task by one method, with the competition's candidate pools collected for the idea count. */
function measureRun(task: LibraryTask, method: SolutionMethod): OptimalityRun {
  const refused = (reason: string, ms: number): OptimalityRun => ({
    method,
    solved: false,
    reason,
    ms,
    tools: [],
    toolsMeasured: false,
    toolRules: [],
    toolCounts: {},
    rules: [],
    repeated: 0,
    ideas: null,
    presentationGaps: null,
    printedSteps: 0,
    applications: 0,
    cost: null,
  });
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) return refused('load: ' + loaded.error, 0);
  const { scene, slots, statement } = loaded.loaded;
  const input = taskSolveInput({
    scene,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    slots,
    statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: task.id } },
  });
  if (!input) return refused('no solver input', 0);
  const pools: CompetitionPool[] = [];
  const started = performance.now();
  let outcome: ReturnType<typeof solve>;
  try {
    outcome = observeRankedPools(
      (pool) => pools.push(pool),
      () => solve(task.kind, { ...input, method, scale: null }),
    );
  } catch (error) {
    return refused('THROW ' + (error instanceof Error ? error.message : String(error)), performance.now() - started);
  }
  const ms = performance.now() - started;
  if (!outcome.ok) return refused(outcome.reason === 'internal-error' ? (outcome.detail ?? outcome.error) : outcome.error, ms);
  const diagnostics = outcome.diagnostics?.kind === 'semantic-proof' ? outcome.diagnostics : undefined;
  const presentationGaps = diagnostics?.derivation?.gaps ?? outcome.search?.selection?.finalization?.published?.gaps ?? null;
  if (!diagnostics)
    return { ...refused('', ms), solved: true, reason: null, presentationGaps, printedSteps: outcome.solution.steps.length };
  const proof = diagnostics.proof;
  const { tools, toolRules, counts: toolCounts } = proofTools(proof.applications.map((application) => application.rule));
  let ideas: number | null = null;
  const pool = pools.find((entry) => entry.candidates.some((candidate) => sameProof(candidate.proof, proof)));
  const candidate = pool?.candidates.find((entry) => sameProof(entry.proof, proof));
  if (pool && candidate) {
    try {
      const quality = checkedTeachingQuality(candidate.plan.snapshot, candidate.proof, pool.registry);
      if (quality.status === 'measured') ideas = quality.features.ideas;
    } catch {
      ideas = null;
    }
  }
  return {
    method,
    solved: true,
    reason: null,
    ms,
    tools,
    toolsMeasured: true,
    toolRules,
    toolCounts,
    rules: proof.applications.map((application) => application.rule).filter((rule) => !/^(source\.|incidence\.|definition\.)/.test(rule)),
    repeated: repeatedFactApplications(proof),
    ideas,
    presentationGaps,
    printedSteps: outcome.solution.steps.length,
    applications: proof.applications.length,
    cost: proof.quality?.cost ?? null,
  };
}
const sameProof = (a: CompetitionPool['candidates'][number]['proof'], b: CompetitionPool['candidates'][number]['proof']) =>
  a.snapshot === b.snapshot &&
  a.root.app === b.root.app &&
  a.root.output === b.root.output &&
  a.applications.length === b.applications.length &&
  a.applications.every((application, at) => application.id === b.applications[at].id);

/** All runs of a task: the gate's unit of work. */
export function measureTask(task: LibraryTask, enrollAll = false): OptimalityRow {
  const previous = appLocale();
  setAppLocale('ru');
  try {
    const run = () =>
      optimalityRow(
        task,
        gateMethods(task).map((method) => measureRun(task, method)),
      );
    // Offline measurement of the enrollment table (D-100): every domain ranks by the teaching objective.
    return enrollAll ? withTeachingActivation(() => 'teaching', run) : run();
  } finally {
    setAppLocale(previous);
  }
}
export const gateTasks = (): readonly LibraryTask[] => LIBRARY.filter((task) => textbookEntry(task.id)?.inScope);

export interface OptimalitySummary {
  readonly entries: number;
  readonly byVerdict: Readonly<Record<OptimalityVerdict, number>>;
  /** Entries whose best proof uses a general-purpose tool that no textbook route names. */
  readonly extraToolEntries: number;
  readonly extraToolsByClass: Readonly<Record<string, number>>;
  /** Entries that use any general-purpose tool, named by the route or not. */
  readonly toolEntries: number;
  readonly solved: number;
}
type SummaryRow = Pick<OptimalityRow, 'verdict' | 'extraTools' | 'tools'>;

export function summarize(rows: readonly SummaryRow[]): OptimalitySummary {
  const byVerdict = Object.fromEntries(VERDICT_ORDER.map((verdict) => [verdict, 0])) as Record<OptimalityVerdict, number>;
  const extraToolsByClass: Record<string, number> = {};
  let extraToolEntries = 0,
    toolEntries = 0;
  for (const row of rows) {
    byVerdict[row.verdict]++;
    if (row.extraTools.length) extraToolEntries++;
    if (row.tools.length) toolEntries++;
    for (const tool of row.extraTools) extraToolsByClass[tool] = (extraToolsByClass[tool] ?? 0) + 1;
  }
  const inScope = rows.filter((row) => row.verdict !== 'out-of-scope');
  return {
    entries: inScope.length,
    byVerdict,
    extraToolEntries,
    extraToolsByClass,
    toolEntries,
    solved: inScope.filter((row) => row.verdict !== 'refused').length,
  };
}

export interface OptimalityChange {
  readonly task: string;
  readonly from: OptimalityVerdict | 'absent';
  readonly to: OptimalityVerdict | 'absent';
  readonly fromTools: readonly GeneralToolClass[];
  readonly toTools: readonly GeneralToolClass[];
}
/** Entries whose verdict, or whose set of general-purpose tools, differs from the baseline rows. */
type ComparisonRow = Pick<OptimalityRow, 'task' | 'verdict' | 'tools'>;

export function compareRows(baseline: readonly ComparisonRow[], current: readonly ComparisonRow[]): OptimalityChange[] {
  const before = new Map(baseline.map((row) => [row.task, row]));
  const after = new Map(current.map((row) => [row.task, row]));
  const changes: OptimalityChange[] = [];
  for (const task of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(task),
      b = after.get(task);
    if (a?.verdict === b?.verdict && (a?.tools ?? []).join() === (b?.tools ?? []).join()) continue;
    changes.push({
      task,
      from: a?.verdict ?? 'absent',
      to: b?.verdict ?? 'absent',
      fromTools: a?.tools ?? [],
      toTools: b?.tools ?? [],
    });
  }
  return changes.sort((x, y) => (x.task < y.task ? -1 : 1));
}

/** The agent audit's verdict classes, folded onto the proxy's: "same idea with bookkeeping" and "non-optimal" are both not optimal. */
export type AuditClass = 'optimal' | 'not-optimal' | 'refused' | 'out-of-scope';
export interface AuditRow {
  readonly task: string;
  readonly verdict: string;
  readonly causeGroup?: string | null;
}
const AUDIT_BEST: readonly string[] = ['optimal', 'same-idea-bookkeeping', 'non-optimal', 'refused', 'out-of-scope'];
const auditClass = (verdict: string): AuditClass =>
  verdict === 'optimal' ? 'optimal' : verdict === 'refused' ? 'refused' : verdict === 'out-of-scope' ? 'out-of-scope' : 'not-optimal';
const proxyClass = (verdict: Exclude<OptimalityVerdict, 'unmeasured'>): AuditClass =>
  verdict === 'too-long' || verdict === 'extra-tool' || verdict === 'published-gaps' ? 'not-optimal' : verdict;
/** The best audit verdict per task over the methods the audit ran, with the cause group of the first non-optimal row. */
export function bestAudit(rows: readonly AuditRow[]): Map<string, { verdict: AuditClass; causeGroup: string | null }> {
  const best = new Map<string, AuditRow>();
  for (const row of rows) {
    const known = best.get(row.task);
    if (!known || AUDIT_BEST.indexOf(row.verdict) < AUDIT_BEST.indexOf(known.verdict)) best.set(row.task, row);
  }
  return new Map([...best].map(([task, row]) => [task, { verdict: auditClass(row.verdict), causeGroup: row.causeGroup ?? null }] as const));
}
export interface AuditAgreement {
  readonly compared: number;
  readonly agree: number;
  /** Confusion counts keyed `audit>proxy`. */
  readonly matrix: Readonly<Record<string, number>>;
  readonly disagreements: readonly { readonly task: string; readonly audit: AuditClass; readonly proxy: AuditClass }[];
}
/** Agreement of the proxy with the audit over the in-scope entries both have. */
export function auditAgreement(rows: readonly OptimalityRow[], audit: ReadonlyMap<string, { verdict: AuditClass }>): AuditAgreement {
  const matrix: Record<string, number> = {};
  const disagreements: AuditAgreement['disagreements'][number][] = [];
  let compared = 0,
    agree = 0;
  for (const row of rows) {
    const reference = audit.get(row.task);
    if (!reference || reference.verdict === 'out-of-scope' || row.verdict === 'out-of-scope' || row.verdict === 'unmeasured') continue;
    const proxy = proxyClass(row.verdict);
    compared++;
    matrix[`${reference.verdict}>${proxy}`] = (matrix[`${reference.verdict}>${proxy}`] ?? 0) + 1;
    if (reference.verdict === proxy) agree++;
    else disagreements.push({ task: row.task, audit: reference.verdict, proxy });
  }
  return { compared, agree, matrix, disagreements };
}
