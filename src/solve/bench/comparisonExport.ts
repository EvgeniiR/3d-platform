/**
 * The reusable comparison export of the coverage atlas: one record per (input, method) with a stable
 * input identity, the revision the measurement ran on, the public outcome, the method and argument that
 * actually produced it, proof and presentation identities, missing features, a failure diagnosis by
 * pipeline stage, budget evidence and timing conditions. Two exports of different revisions are compared
 * record by record (`compareExports`), so a later head can be measured against this baseline.
 *
 * Exact public success, reference-preference agreement and readability are separate fields and are
 * never merged: a reference match is not called optimal, and readability is recorded as not assessed
 * until a reviewer supplies it.
 */
import { stableKey } from '../claim/identity';
import { isClaimKind } from '../claims';
import type { SolveSearchDiagnostics } from '../searchDiagnostics';
import type { SolutionMethod, TaskKind } from '../types';
import type { LibraryTask } from '../../tasks/library';
import { argumentEvidence } from './coverage';
import { CORPUS_METHODS, type CorpusRecord } from './corpus';
import { checkAnswer, type AnswerCheck, type AtlasExpectation } from './atlasOracle';
import type { GridFields } from './gridRecord';

export const COMPARISON_EXPORT_SCHEMA = 1;

/** 64-bit FNV-1a over the canonical key; identities are short, stable and platform independent. */
export function identityHash(value: unknown): string {
  let hash = 0xcbf29ce484222325n;
  for (const char of stableKey(value)) {
    hash ^= BigInt(char.codePointAt(0)!);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

export type InputSource = 'library' | 'configuration' | 'probe' | 'grid';
/**
 * Authored data that defines an input, without titles or statements: two inputs with the same
 * canonical content have the same identity whatever they are called.
 */
export function inputIdentity(task: LibraryTask): string {
  return identityHash({
    kind: task.kind,
    template: task.template,
    vertices: task.vertices ?? null,
    extras: task.extras ?? [],
    polyhedra: task.polyhedra ?? [],
    slots: task.slots,
  });
}

export interface ExportInput {
  readonly inputId: string;
  readonly taskId: string;
  readonly source: InputSource;
  readonly kind: TaskKind;
  /** Figure/template domain used for denominators. */
  readonly domain: string;
  /** Structural key without numeric parameters; equivalent authorings are separate structures. */
  readonly structure: string;
  readonly group: string | null;
  readonly variant: string | null;
  /** The roadmap package whose gap the input probes, when it was written to probe one. */
  readonly package: string | null;
  readonly pointDefinitions: readonly string[];
  readonly planeForms: readonly string[];
  readonly reference: {
    readonly answer: 'library-fixture' | 'coordinate-oracle' | 'construction' | 'none';
    readonly summary: string;
  };
  /**
   * Wall-clock of all four methods of this input in the measuring process. A method cannot be timed alone:
   * availability is decided by the search itself, and the later solve call is a memo hit.
   */
  readonly timing: { readonly elapsedMs: number | null; readonly scope: 'all-methods-of-input' };
  /** Grid inputs only: the number of questions the input stands for under the symmetry group of its figure. */
  readonly orbitSize?: number;
}

type ExportOutcome = 'success' | 'refused' | 'error' | 'not-measured';
type FailureStage =
  | 'method-scope'
  | 'source-admission'
  | 'structure-recognition'
  | 'construction-generation'
  | 'theorem-availability'
  | 'inference-search'
  | 'candidate-retention'
  | 'selection'
  | 'formatting'
  | 'runtime'
  | 'unclassified';
export interface FailureDiagnosis {
  readonly stage: FailureStage;
  /** `isolated`: the diagnostic names exactly this stage. `mixed`: several stages produce the same signal. `unknown`: no usable signal. */
  readonly diagnosis: 'isolated' | 'mixed' | 'unknown';
  /** family:outcome:reason as reported, never rewritten. */
  readonly code: string;
  readonly detail: string | null;
}
/** Public verdict against the independent expectation; the first matching row decides. */
type PublicVerdict =
  | 'exact-success'
  | 'weaker-answer'
  | 'wrong-answer'
  | 'unsound-proof'
  | 'sound-refusal'
  | 'unsupported'
  | 'unverified-success'
  | 'contract-observed'
  | 'execution-failure'
  | 'not-measured';

interface ExportBudget {
  readonly searchStatus: string | null;
  readonly family: string | null;
  readonly completion: 'bounded' | 'exhausted' | null;
  readonly candidates: {
    available: number;
    attempted: number;
    completed: number;
    capHit: boolean;
  } | null;
  readonly generationCapHits: readonly string[];
  readonly attempts: number | null;
  readonly searchCaps: readonly string[];
  readonly applications: number | null;
}
export interface ExportRecord {
  readonly inputId: string;
  readonly method: SolutionMethod;
  readonly outcome: ExportOutcome;
  readonly verdict: PublicVerdict;
  /** `school` is a replayed or declared school argument; coordinate and trace-coordinate arguments are named as such. */
  readonly argument:
    'replayed-school' | 'declared-school' | 'unmeasured-school' | 'coordinate-tail' | 'coordinate' | 'invalid-school-evidence' | null;
  readonly route: string | null;
  readonly stepCount: number;
  readonly proofIdentity: string | null;
  readonly presentationIdentity: string | null;
  readonly missingFeatures: readonly string[];
  readonly failure: FailureDiagnosis | null;
  readonly answer: {
    readonly check: AnswerCheck | 'not-applicable' | 'no-reference';
    readonly tex: string | null;
    readonly text: string | null;
  };
  readonly referenceAgreement: {
    readonly status: 'not-enrolled' | 'within-ceiling' | 'over-ceiling' | 'refusal-as-preferred' | 'refusal-not-preferred';
    readonly ceiling: number | null;
  };
  /** Readability needs a reviewer; the exporter never claims it. */
  readonly readability: 'not-assessed';
  readonly budget: ExportBudget | null;
  /** Grid records only: the measurement of `grid.md` section 3. */
  readonly grid?: GridFields;
}
export interface ExportRevision {
  readonly role: 'atlas' | 'baseline' | 'candidate';
  readonly commit: string | null;
  readonly branch: string | null;
  readonly dirty: boolean | null;
  readonly collectedAt: string | null;
}
export interface ComparisonExport {
  readonly schemaVersion: typeof COMPARISON_EXPORT_SCHEMA;
  readonly type: 'solver-comparison-export';
  readonly revision: ExportRevision;
  /** Activation flags and similar switches that change which families answer publicly. */
  readonly activation: Record<string, boolean>;
  readonly conditions: {
    readonly process: string;
    readonly locale: string;
    readonly node: string | null;
    readonly cache: string;
    readonly note: string;
    /** Grid runs restart the process at each batch, which changes the cache warmup per input. */
    readonly gridRuntime?: { readonly platform: string; readonly arch: string; readonly cpu: string | null; readonly batch: number };
  };
  /** The subset policy and per-input budget under which this export was produced. */
  readonly policy: { readonly name: string; readonly description: string; readonly selection: Record<string, unknown> };
  readonly inputs: readonly ExportInput[];
  readonly records: readonly ExportRecord[];
}

// ---- failure classification --------------------------------------------------------------------

/** Stages named by stable outcome/reason vocabulary of the search diagnostics. Nothing is parsed from prose. */
const SOURCE_REASONS = new Set([
  'definitions',
  'geometry',
  'point-mismatch',
  'fields',
  'plans',
  'inconsistent-plans',
  'source-mode',
  'plane-form',
  'template',
  'intersection-source',
  'source',
  'input',
  'plane',
]);
const RECOGNITION_REASONS = new Set([
  'configuration',
  'closure',
  'target',
  'method',
  'route',
  'retained-route',
  'measure-share',
  'kind',
  'explicit-curriculum-unverified',
  'source-or-target',
]);

function searchCode(search: SolveSearchDiagnostics): string {
  return [search.family, search.outcome, 'reason' in search && search.reason ? search.reason : ''].join(':');
}
export function classifyFailure(record: Pick<CorpusRecord, 'status' | 'scope' | 'reason' | 'diagnostics'>): FailureDiagnosis | null {
  if (record.status === 'ok') return null;
  const detail = record.reason;
  if (record.status === 'load-error' || record.status === 'input-error')
    return { stage: 'source-admission', diagnosis: 'isolated', code: record.status, detail };
  if (record.status === 'error') return { stage: 'runtime', diagnosis: 'isolated', code: 'error', detail };
  if (record.scope === 'kind-outside-method' || record.scope === 'body-formulas')
    return { stage: 'method-scope', diagnosis: 'isolated', code: record.scope, detail };
  const search = record.diagnostics.search;
  if (!search || search.status === 'unavailable')
    return { stage: 'unclassified', diagnosis: 'unknown', code: search ? searchCode(search) : 'no-search-diagnostics', detail };
  const code = searchCode(search);
  const reason = 'reason' in search ? search.reason : undefined;
  if (search.status === 'coordinate-budget') return { stage: 'inference-search', diagnosis: 'isolated', code, detail };
  const selection = search.selection;
  if (search.status === 'not-searched') {
    if (['method-scope', 'disabled'].includes(search.outcome)) return { stage: 'method-scope', diagnosis: 'isolated', code, detail };
    if (search.outcome === 'invalid-input' || search.outcome === 'validation')
      return { stage: 'source-admission', diagnosis: 'isolated', code, detail };
    if (search.outcome === 'deterministic-construction' || reason === 'generation-budget')
      return { stage: 'construction-generation', diagnosis: reason === 'generation-budget' ? 'isolated' : 'mixed', code, detail };
    if (search.outcome === 'outside-framework' && reason && SOURCE_REASONS.has(reason))
      return { stage: 'source-admission', diagnosis: 'isolated', code, detail };
    if (search.outcome === 'outside-framework' && (!reason || RECOGNITION_REASONS.has(reason)))
      // The recogniser refused: either the structure is unsupported or its theorem/rule is missing. A probe isolates which.
      return { stage: 'structure-recognition', diagnosis: 'mixed', code, detail };
    return { stage: 'unclassified', diagnosis: 'unknown', code, detail };
  }
  // A search ran.
  if (reason === 'presentation' || search.outcome === 'render-error') return { stage: 'formatting', diagnosis: 'isolated', code, detail };
  if (selection && selection.retained > 0 && selection.rejected.length >= selection.retained)
    return { stage: 'selection', diagnosis: 'isolated', code, detail };
  if (search.candidates && search.candidates.capHit && search.candidates.completed === 0)
    return { stage: 'construction-generation', diagnosis: 'mixed', code, detail };
  if (search.outcome === 'not-found' || search.outcome === 'bounded')
    return {
      stage: 'inference-search',
      diagnosis:
        reason === 'budget' || ('completion' in search && search.completion === 'bounded') || reason === 'closure-exhausted'
          ? 'isolated'
          : 'mixed',
      code,
      detail,
    };
  return { stage: 'unclassified', diagnosis: 'unknown', code, detail };
}

function budgetOf(record: CorpusRecord): ExportBudget | null {
  const search = record.diagnostics.search;
  if (!search) return null;
  const candidates = 'candidates' in search ? search.candidates : undefined;
  const generation = 'generation' in search ? search.generation : undefined;
  const stats = 'stats' in search ? search.stats : undefined;
  return {
    searchStatus: search.status,
    family: search.family,
    completion: 'completion' in search && search.completion ? search.completion : null,
    candidates: candidates
      ? {
          available: candidates.available,
          attempted: candidates.attempted,
          completed: candidates.completed,
          capHit: candidates.capHit,
        }
      : null,
    generationCapHits: (generation ?? []).filter((stage) => stage.capHit).map((stage) => stage.id),
    attempts: 'attempts' in search && search.attempts ? search.attempts.length : null,
    searchCaps: stats ? [...stats.caps] : [],
    applications: stats ? stats.applications : null,
  };
}

// ---- record construction -----------------------------------------------------------------------

export interface ReferenceTable {
  /** Step ceiling of an enrolled reference, per `task/method`. */
  readonly ceilings: ReadonlyMap<string, number>;
  /** Preferred refusals (`refused` rows of the preference table), per `task/method`. */
  readonly preferredRefusals: ReadonlySet<string>;
}
const EMPTY_REFERENCES: ReferenceTable = { ceilings: new Map(), preferredRefusals: new Set() };

/** What the input is checked against: an oracle expectation, or the task book's fixtures. */
export type InputReference =
  | { readonly kind: 'oracle'; readonly expectation: AtlasExpectation }
  | { readonly kind: 'fixture'; readonly tex: string | null; readonly text: string | null }
  | { readonly kind: 'none' };

const QUALITATIVE: readonly TaskKind[] = ['lines-position', 'section-kind', 'polyhedron-kind'];
const normalizeFixture = (kind: TaskKind, tex: string): string => (kind === 'solid-volume' ? tex.slice(tex.indexOf('=') + 1).trim() : tex);
/** The same normalization the task-book sweep applies: an angle is the same written from either arm. */
function armsAlike(tex: string): string {
  const right = tex.replace(/\\angle (?:[A-Z](?:_\{\d+\})?){3}=90\^\\circ/g, '\\angle RIGHT=90^\\circ');
  return right.replace(/\\angle ((?:[A-Z](?:_\{\d+\})?){3})/g, (_whole, points: string) => {
    const [first, vertex, last] = points.match(/[A-Z](?:_\{\d+\})?/g)!;
    return `\\angle ${[first, last].sort().join('')}|${vertex}`;
  });
}

function verdictOf(record: CorpusRecord, reference: InputReference, check: ExportRecord['answer']['check']): PublicVerdict {
  if (record.status === 'load-error' || record.status === 'input-error' || record.status === 'error') return 'execution-failure';
  if (reference.kind === 'oracle' && reference.expectation.type === 'contract-probe') return 'contract-observed';
  if (reference.kind === 'oracle' && reference.expectation.type === 'verdict') {
    if (record.status === 'refused') return reference.expectation.holds ? 'unsupported' : 'sound-refusal';
    return reference.expectation.holds ? 'exact-success' : 'unsound-proof';
  }
  if (record.status === 'refused') return 'unsupported';
  if (check === 'verified') return 'exact-success';
  if (check === 'weaker') return 'weaker-answer';
  if (check === 'mismatch') return 'wrong-answer';
  return 'unverified-success';
}

export function buildRecord(
  input: ExportInput,
  task: LibraryTask,
  reference: InputReference,
  record: CorpusRecord,
  references: ReferenceTable = EMPTY_REFERENCES,
): ExportRecord {
  const solved = record.status === 'ok';
  let check: ExportRecord['answer']['check'] = 'no-reference';
  if (solved && reference.kind === 'oracle')
    check = checkAnswer(reference.expectation, { tex: record.answer!.tex, text: record.answer!.text });
  if (solved && reference.kind === 'fixture' && (reference.tex !== null || reference.text !== null)) {
    const textOk = (record.answer!.text ?? null) === (reference.text ?? null);
    const texOk =
      QUALITATIVE.includes(task.kind) || isClaimKind(task.kind) || reference.tex === null
        ? true
        : armsAlike(normalizeFixture(task.kind, record.answer!.tex)) === armsAlike(normalizeFixture(task.kind, reference.tex));
    check = textOk && texOk ? 'verified' : 'mismatch';
  }
  const evidence = solved ? argumentEvidence(record) : null;
  const proof = record.diagnostics.semanticProof;
  const key = `${task.id}/${record.method}`;
  const ceiling = references.ceilings.get(key) ?? null;
  const preferredRefusal = references.preferredRefusals.has(key);
  const search = record.diagnostics.search;
  const missing = new Set<string>();
  if (search?.selection) for (const rule of search.selection.unknownRules) missing.add(`teaching:${rule}`);
  if (proof?.quality) for (const rule of proof.quality.arithmetic.unknown) missing.add(`arithmetic:${rule}`);
  return {
    inputId: input.inputId,
    method: record.method,
    outcome: solved ? 'success' : record.status === 'refused' ? 'refused' : 'error',
    verdict: verdictOf(record, reference, check),
    argument: !solved
      ? null
      : record.method === 'coordinate'
        ? 'coordinate'
        : evidence === 'not-school'
          ? 'coordinate'
          : evidence === 'replayed-school'
            ? 'replayed-school'
            : evidence === 'declared-school'
              ? 'declared-school'
              : evidence === 'unmeasured-school'
                ? 'unmeasured-school'
                : evidence === 'coordinate-tail'
                  ? 'coordinate-tail'
                  : 'invalid-school-evidence',
    route: record.route ? stableKey(record.route) : null,
    stepCount: record.stepCount,
    proofIdentity: !solved
      ? null
      : proof
        ? `semantic:${identityHash({ snapshot: proof.snapshot, root: proof.root, rules: [...proof.usedRuleIds].sort() })}`
        : record.diagnostics.coordinateProof
          ? `coordinate:${identityHash(record.diagnostics.coordinateProof)}`
          : null,
    presentationIdentity: solved
      ? identityHash(
          record.steps
            .map(({ title, lines, note }) => ({ title, lines, note: note ?? null }))
            .concat([{ title: record.answer!.tex, lines: [], note: record.answer!.text }]),
        )
      : null,
    missingFeatures: [...missing].sort(),
    failure: classifyFailure(record),
    answer: { check, tex: solved ? record.answer!.tex : null, text: solved ? record.answer!.text : null },
    referenceAgreement:
      !ceiling && !preferredRefusal
        ? { status: 'not-enrolled', ceiling: null }
        : solved
          ? ceiling !== null
            ? { status: record.stepCount <= ceiling ? 'within-ceiling' : 'over-ceiling', ceiling }
            : { status: 'refusal-not-preferred', ceiling: null }
          : { status: preferredRefusal ? 'refusal-as-preferred' : 'refusal-not-preferred', ceiling },
    readability: 'not-assessed',
    budget: budgetOf(record),
  };
}

/** One placeholder per method that was not run, so a subset never reads as a refusal. */
export function notMeasuredRecord(input: ExportInput, method: SolutionMethod): ExportRecord {
  return {
    inputId: input.inputId,
    method,
    outcome: 'not-measured',
    verdict: 'not-measured',
    argument: null,
    route: null,
    stepCount: 0,
    proofIdentity: null,
    presentationIdentity: null,
    missingFeatures: [],
    failure: null,
    answer: { check: 'no-reference', tex: null, text: null },
    referenceAgreement: { status: 'not-enrolled', ceiling: null },
    readability: 'not-assessed',
    budget: null,
  };
}

// ---- validation and comparison -----------------------------------------------------------------

const OUTCOMES: readonly ExportOutcome[] = ['success', 'refused', 'error', 'not-measured'];
/** Strict structural validation: a stored or hand-edited export must still describe exactly what ran. */
export function validateComparisonExport(value: unknown): asserts value is ComparisonExport {
  const bad = (message: string): never => {
    throw new Error(`Invalid comparison export: ${message}`);
  };
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!object(value) || value.schemaVersion !== COMPARISON_EXPORT_SCHEMA || value.type !== 'solver-comparison-export') bad('envelope');
  const doc = value as Record<string, unknown>;
  const revision = doc.revision;
  if (!object(revision) || !['atlas', 'baseline', 'candidate'].includes(revision.role as string)) bad('revision role');
  if (!object(doc.policy) || typeof (doc.policy as Record<string, unknown>).name !== 'string') bad('policy');
  if (!object(doc.conditions) || !object(doc.activation)) bad('conditions or activation');
  if (!Array.isArray(doc.inputs) || !Array.isArray(doc.records)) bad('inputs or records');
  const inputs = new Map<string, Record<string, unknown>>();
  for (const input of doc.inputs as unknown[]) {
    if (!object(input) || typeof input.inputId !== 'string' || typeof input.taskId !== 'string' || typeof input.structure !== 'string')
      bad('input shape');
    const row = input as Record<string, unknown>;
    if (inputs.has(row.inputId as string)) bad(`duplicate input ${row.inputId}`);
    inputs.set(row.inputId as string, row);
  }
  const seen = new Set<string>();
  for (const record of doc.records as unknown[]) {
    if (!object(record)) bad('record shape');
    const row = record as Record<string, unknown>;
    const key = `${row.inputId}/${row.method}`;
    if (!inputs.has(row.inputId as string)) bad(`record of an undeclared input ${key}`);
    if (!CORPUS_METHODS.includes(row.method as SolutionMethod)) bad(`method ${key}`);
    if (!OUTCOMES.includes(row.outcome as ExportOutcome)) bad(`outcome ${key}`);
    if (seen.has(key)) bad(`duplicate record ${key}`);
    seen.add(key);
    if (row.readability !== 'not-assessed') bad(`readability claimed without a reviewer ${key}`);
    if ((row.outcome === 'success') !== (row.failure === null) && row.outcome !== 'not-measured') bad(`failure/outcome mismatch ${key}`);
    if (row.outcome === 'success' && row.proofIdentity !== null && typeof row.proofIdentity !== 'string') bad(`proof identity ${key}`);
  }
  // A policy that names the measured methods (the grid measures the synthetic one alone) needs no placeholders for the rest.
  const declared = (doc.policy as { selection?: { methods?: unknown } }).selection?.methods;
  const required =
    Array.isArray(declared) && declared.every((m) => CORPUS_METHODS.includes(m as SolutionMethod))
      ? (declared as SolutionMethod[])
      : CORPUS_METHODS;
  for (const id of inputs.keys())
    for (const method of required) if (!seen.has(`${id}/${method}`)) bad(`missing record ${id}/${method}; use a not-measured placeholder`);
}

type Transition =
  | 'unchanged'
  | 'gained'
  | 'lost'
  | 'proof-changed'
  | 'presentation-changed'
  | 'argument-changed'
  | 'failure-stage-changed'
  | 'answer-changed';
export interface ComparisonResult {
  readonly baseline: ExportRevision;
  readonly candidate: ExportRevision;
  readonly onlyInBaseline: readonly string[];
  readonly onlyInCandidate: readonly string[];
  readonly notComparable: readonly string[];
  readonly transitions: readonly {
    readonly inputId: string;
    readonly taskId: string;
    readonly method: SolutionMethod;
    readonly transition: Transition;
  }[];
  readonly counts: Readonly<Record<Transition, number>>;
}
const solvedVerdicts: readonly PublicVerdict[] = ['exact-success', 'weaker-answer', 'sound-refusal'];
/** Compare two exports over their common inputs. Inputs measured in only one of them are listed, never counted. */
export function compareExports(baseline: ComparisonExport, candidate: ComparisonExport): ComparisonResult {
  validateComparisonExport(baseline);
  validateComparisonExport(candidate);
  const records = (doc: ComparisonExport) => new Map(doc.records.map((r) => [`${r.inputId}/${r.method}`, r]));
  const a = records(baseline);
  const b = records(candidate);
  const taskOf = new Map([...baseline.inputs, ...candidate.inputs].map((i) => [i.inputId, i.taskId]));
  const baseIds = new Set(baseline.inputs.map((i) => i.inputId));
  const candIds = new Set(candidate.inputs.map((i) => i.inputId));
  const counts: Record<Transition, number> = {
    unchanged: 0,
    gained: 0,
    lost: 0,
    'proof-changed': 0,
    'presentation-changed': 0,
    'argument-changed': 0,
    'failure-stage-changed': 0,
    'answer-changed': 0,
  };
  const transitions: ComparisonResult['transitions'][number][] = [];
  const notComparable: string[] = [];
  for (const [key, before] of a) {
    const after = b.get(key);
    if (!after) continue;
    if (before.outcome === 'not-measured' || after.outcome === 'not-measured') {
      notComparable.push(key);
      continue;
    }
    const wasGood = solvedVerdicts.includes(before.verdict);
    const isGood = solvedVerdicts.includes(after.verdict);
    let transition: Transition = 'unchanged';
    if (!wasGood && isGood) transition = 'gained';
    else if (wasGood && !isGood) transition = 'lost';
    else if (before.outcome === 'success' && after.outcome === 'success') {
      if (before.answer.tex !== after.answer.tex || before.answer.text !== after.answer.text) transition = 'answer-changed';
      else if (before.argument !== after.argument) transition = 'argument-changed';
      else if (before.proofIdentity !== after.proofIdentity) transition = 'proof-changed';
      else if (before.presentationIdentity !== after.presentationIdentity) transition = 'presentation-changed';
    } else if (before.failure?.stage !== after.failure?.stage) transition = 'failure-stage-changed';
    counts[transition] += 1;
    if (transition !== 'unchanged')
      transitions.push({ inputId: before.inputId, taskId: taskOf.get(before.inputId)!, method: before.method, transition });
  }
  return {
    baseline: baseline.revision,
    candidate: candidate.revision,
    onlyInBaseline: [...baseIds].filter((id) => !candIds.has(id)).sort(),
    onlyInCandidate: [...candIds].filter((id) => !baseIds.has(id)).sort(),
    notComparable: notComparable.sort(),
    transitions,
    counts,
  };
}
