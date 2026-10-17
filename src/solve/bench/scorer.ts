import type { CorpusRecord } from './corpus';
import { answerDefinitionsKey, inspectAnswerDefinitions } from '../answerDefinitions';
import { inspectProofDiagnostics, type ProofAssessment } from './proofDiagnostics';
import { COORDINATE_MANIFEST, inspectCoordinateProofDiagnostics, type CoordinateProofAssessment } from './coordinateProofDiagnostics';
import type { TeacherReference } from './references';

/** Per-case ratchet: measured proof cost precedes printed length; legacy cases retain their step guard. */
interface ScoredCase {
  task: string;
  method: string;
  kind: string;
  status: CorpusRecord['status'];
  stepCount: number;
  answer?: NonNullable<CorpusRecord['answer']>;
  oneDimensionSteps: number;
  volumeFormulaMissing: boolean;
  /** Optional in schema 1; only a valid measured core proof supplies this value. */
  pedagogicalCost?: number;
  coordinateCost?: { manifest: typeof COORDINATE_MANIFEST; value: number };
  coordinateProofBlocks?: number;
}

interface BenchmarkBaseline {
  schemaVersion: 1;
  records: ScoredCase[];
}

/** A length yardstick, not a proof oracle. References are validated independently before scoring. */
export type ReferenceYardstick = Pick<TeacherReference, 'task' | 'method' | 'teacherSteps' | 'keyRules'>;
export type ScorerRecord = Pick<CorpusRecord, 'task' | 'method' | 'kind' | 'status' | 'stepCount' | 'steps' | 'answer' | 'diagnostics'>;

interface FamilyScore {
  family: string;
  n: number;
  cases: number;
  medianSteps: number | null;
  p90Steps: number | null;
  referenced: number;
  overReference: number;
  oneDimensionSteps: number;
  volumeFormulaMissing: number;
  unjustified: 'unmeasured';
  forwardReferences: 'unmeasured';
  proofProvenance: {
    measured: number;
    unmeasured: number;
    invalid: number;
    coreReplayCompleted: number;
    totalCost: number | null;
    applications: number;
    blocks: number;
    structuralIssues: number;
    forwardReferences: number;
  };
  coordinateProofProvenance: {
    manifest: typeof COORDINATE_MANIFEST;
    measured: number;
    unmeasured: number;
    invalid: number;
    totalCost: number | null;
    applications: number;
    presentationNodes: number;
    blocks: number;
    publicSteps: number;
    scaleWrappers: number;
    answerDefinitions: { measured: number; unmeasured: number; invalid: number; rows: number; blocks: number };
    structuralIssues: number;
  };
  expectedRefusals: number;
  newRefusals: number;
  errors: number;
}

interface BenchmarkScore {
  families: FamilyScore[];
  total: FamilyScore;
  regressions: string[];
  proofDiagnostics: ({ task: string; method: string } & ProofAssessment)[];
  coordinateProofDiagnostics: ({ task: string; method: string } & CoordinateProofAssessment)[];
  keyRuleDiagnostics: {
    task: string;
    method: string;
    expectedRules: readonly string[];
    observedTitles: string[];
    status: ProofAssessment['status'];
    observedRuleIds?: string[];
    keyRuleCoverage?: 'unreviewed';
  }[];
}

export function caseKey(record: { task: string; method: string }): string {
  return JSON.stringify([record.task, record.method]);
}

function definitionKey(answer: ScorerRecord['answer'] | undefined): string | undefined {
  const definitions = answer?.definitions;
  return definitions === undefined
    ? undefined
    : inspectAnswerDefinitions(definitions).length
      ? 'invalid-answer-definitions'
      : answerDefinitionsKey(definitions);
}

function indexCases<T extends { task: string; method: string }>(records: readonly T[], label: string): Map<string, T> {
  const result = new Map<string, T>();
  for (const record of records) {
    if (!record.task || !record.method) throw new Error(`${label}: empty task or method`);
    const key = caseKey(record);
    if (result.has(key)) throw new Error(`${label}: duplicate case ${key}`);
    result.set(key, record);
  }
  return result;
}

function coordinateAssessment(record: ScorerRecord): CoordinateProofAssessment {
  const result = inspectCoordinateProofDiagnostics(record.diagnostics?.coordinateProof, record.steps, record.method, record.answer);
  if (record.diagnostics?.coordinateProof !== undefined && record.diagnostics.semanticProof !== undefined) {
    result.status = 'invalid';
    result.coreReplay = 'invalid-evidence';
    result.cost = null;
    result.structuralIssues.push({ code: 'simultaneous-proof-languages', at: 'diagnostics' });
  }
  return result;
}

function summarize(record: ScorerRecord, proof: ProofAssessment, coordinate: CoordinateProofAssessment): ScoredCase {
  if (record.status === 'ok' && (!record.steps || !record.answer || !record.diagnostics)) {
    throw new Error(`Solved case lacks steps, answer or diagnostics: ${caseKey(record)}`);
  }
  if (record.stepCount !== record.steps.length) throw new Error(`Inconsistent printed step count: ${caseKey(record)}`);
  return {
    task: record.task,
    method: record.method,
    kind: record.kind,
    status: record.status,
    stepCount: record.steps?.length ?? 0,
    ...(record.answer ? { answer: { ...record.answer } } : {}),
    oneDimensionSteps: record.diagnostics?.oneDimensionSteps.stepIds.length ?? 0,
    volumeFormulaMissing: record.diagnostics?.volumeMethodHonesty.finding === 'formula-not-detected',
    ...(record.status === 'ok' && proof.status === 'measured' ? { pedagogicalCost: proof.cost! } : {}),
    ...(record.status === 'ok' && coordinate.status === 'measured'
      ? { coordinateCost: { manifest: COORDINATE_MANIFEST, value: coordinate.cost! }, coordinateProofBlocks: coordinate.blockCount }
      : {}),
  };
}

/** Creation is explicit; the caller supplies the complete task/method inventory independently. */
export function createBaseline(
  records: readonly ScorerRecord[],
  inventory: readonly { task: string; method: string }[],
): BenchmarkBaseline {
  const current = indexCases(records, 'Corpus');
  const expected = indexCases(inventory, 'Inventory');
  if (expected.size === 0) throw new Error('Empty benchmark inventory');
  for (const key of expected.keys()) if (!current.has(key)) throw new Error(`Corpus: missing case ${key}`);
  for (const key of current.keys()) if (!expected.has(key)) throw new Error(`Corpus: unknown case ${key}`);
  const summaries = records.map((record) => {
    const proof = inspectProofDiagnostics(record.diagnostics?.semanticProof, record.steps, record.method);
    if (proof.status === 'invalid') throw new Error(`Cannot baseline invalid semantic proof diagnostics: ${caseKey(record)}`);
    const coordinate = coordinateAssessment(record);
    if (coordinate.status === 'invalid') throw new Error(`Cannot baseline invalid coordinate proof diagnostics: ${caseKey(record)}`);
    return summarize(record, proof, coordinate);
  });
  for (const record of summaries) {
    if (record.status !== 'ok' && record.status !== 'refused')
      throw new Error(`Cannot baseline an error: ${caseKey(record)} (${record.status})`);
  }
  return parseBaseline({ schemaVersion: 1, records: summaries.sort((a, b) => caseKey(a).localeCompare(caseKey(b), 'en')) });
}

/** Validate JSON before trusting it as a regression boundary. */
export function parseBaseline(value: unknown, inventory?: readonly { task: string; method: string }[]): BenchmarkBaseline {
  if (
    !value ||
    typeof value !== 'object' ||
    !('schemaVersion' in value) ||
    value.schemaVersion !== 1 ||
    !('records' in value) ||
    !Array.isArray(value.records)
  ) {
    throw new Error('Invalid benchmark baseline schema');
  }
  for (const record of value.records) {
    if (
      !record ||
      typeof record !== 'object' ||
      typeof record.task !== 'string' ||
      typeof record.method !== 'string' ||
      typeof record.kind !== 'string' ||
      !['ok', 'refused'].includes(record.status) ||
      !Number.isSafeInteger(record.stepCount) ||
      record.stepCount < 0 ||
      !Number.isSafeInteger(record.oneDimensionSteps) ||
      record.oneDimensionSteps < 0 ||
      typeof record.volumeFormulaMissing !== 'boolean' ||
      (record.pedagogicalCost !== undefined &&
        (typeof record.pedagogicalCost !== 'number' ||
          !Number.isFinite(record.pedagogicalCost) ||
          record.pedagogicalCost < 0 ||
          record.status !== 'ok' ||
          !['synthetic', 'volume'].includes(record.method))) ||
      (record.coordinateCost !== undefined &&
        (!record.coordinateCost ||
          typeof record.coordinateCost !== 'object' ||
          record.coordinateCost.manifest !== COORDINATE_MANIFEST ||
          !Number.isSafeInteger(record.coordinateCost.value) ||
          record.coordinateCost.value < 0 ||
          record.status !== 'ok' ||
          record.method !== 'coordinate' ||
          record.pedagogicalCost !== undefined ||
          !Number.isSafeInteger(record.coordinateProofBlocks) ||
          record.coordinateProofBlocks < 1 ||
          record.coordinateProofBlocks > record.stepCount)) ||
      (record.coordinateCost === undefined && record.coordinateProofBlocks !== undefined) ||
      record.oneDimensionSteps > record.stepCount ||
      (record.volumeFormulaMissing && record.method !== 'volume') ||
      (record.status === 'refused' &&
        (record.stepCount !== 0 || record.oneDimensionSteps !== 0 || record.volumeFormulaMissing || record.answer !== undefined)) ||
      (record.status === 'ok' &&
        (!record.answer ||
          typeof record.answer !== 'object' ||
          typeof record.answer.tex !== 'string' ||
          !(record.answer.text === null || typeof record.answer.text === 'string'))) ||
      (record.answer !== undefined &&
        (!record.answer ||
          typeof record.answer !== 'object' ||
          (record.answer.tex !== undefined && typeof record.answer.tex !== 'string') ||
          (record.answer.text !== null && typeof record.answer.text !== 'string')))
    ) {
      throw new Error('Invalid benchmark baseline record');
    }
    if (record.answer?.definitions !== undefined && inspectAnswerDefinitions(record.answer.definitions).length)
      throw new Error('Invalid benchmark answer definitions');
  }
  const baseline = value as BenchmarkBaseline;
  if (baseline.records.length === 0) throw new Error('Empty benchmark baseline');
  const cases = indexCases(baseline.records, 'Baseline');
  if (inventory) {
    const expected = indexCases(inventory, 'Inventory');
    if (expected.size === 0) throw new Error('Empty benchmark inventory');
    for (const key of expected.keys()) if (!cases.has(key)) throw new Error(`Baseline: missing case ${key}`);
    for (const key of cases.keys()) if (!expected.has(key)) throw new Error(`Baseline: unknown case ${key}`);
  }
  return baseline;
}

/** Historical corpus convention: sorted[floor(n * p)], including the upper median. */
function statistics(counts: number[]): { medianSteps: number | null; p90Steps: number | null } {
  if (counts.length === 0) return { medianSteps: null, p90Steps: null };
  counts.sort((a, b) => a - b);
  const middle = Math.floor(counts.length / 2);
  return {
    medianSteps: counts[middle],
    p90Steps: counts[Math.floor(counts.length * 0.9)],
  };
}

export function scoreCorpus(
  records: readonly ScorerRecord[],
  baseline: BenchmarkBaseline,
  references: readonly ReferenceYardstick[],
  coverage: 'full' | 'references' = 'full',
  declaredRefusals: readonly { task: string; method: string }[] = [],
): BenchmarkScore {
  parseBaseline(baseline);
  const declared = new Set(declaredRefusals.map(caseKey));
  const previous = indexCases(baseline.records, 'Baseline');
  const current = indexCases(records, 'Corpus');
  const yardsticks = indexCases(references, 'References');
  const regressions: string[] = [];
  for (const [key, reference] of yardsticks) {
    if (!previous.has(key)) throw new Error(`Reference names unknown task/method: ${key}`);
    if (reference.teacherSteps.length === 0) throw new Error(`Reference has no teacher steps: ${key}`);
  }
  const required = coverage === 'full' ? previous : yardsticks;
  if (required.size === 0) throw new Error('Empty benchmark selection');
  for (const key of required.keys()) if (!current.has(key)) regressions.push(`Missing case ${key}`);
  for (const key of current.keys()) {
    if (!previous.has(key)) regressions.push(`Unknown case ${key}`);
    else if (!required.has(key)) regressions.push(`Unexpected case outside selection ${key}`);
  }

  const keyRuleDiagnostics: BenchmarkScore['keyRuleDiagnostics'] = [];
  const proofDiagnostics: BenchmarkScore['proofDiagnostics'] = records.map((record) => ({
    task: record.task,
    method: record.method,
    ...inspectProofDiagnostics(record.diagnostics?.semanticProof, record.steps, record.method),
  }));
  const proofs = new Map(proofDiagnostics.map((record) => [caseKey(record), record]));
  const coordinateProofDiagnostics: BenchmarkScore['coordinateProofDiagnostics'] = records.map((record) => ({
    task: record.task,
    method: record.method,
    ...coordinateAssessment(record),
  }));
  const coordinates = new Map(coordinateProofDiagnostics.map((record) => [caseKey(record), record]));
  for (const record of coordinateProofDiagnostics) {
    const key = caseKey(record);
    for (const issue of record.structuralIssues) regressions.push(`${key}: coordinate proof ${issue.code} at ${issue.at}`);
    if (record.status !== 'unmeasured' && current.get(key)!.status !== 'ok')
      regressions.push(`${key}: coordinate proof evidence on an unsolved case`);
  }
  for (const record of proofDiagnostics) {
    const key = caseKey(record);
    for (const issue of record.structuralIssues) regressions.push(`${key}: semantic proof ${issue.code} at ${issue.at}`);
    if (record.status !== 'unmeasured' && current.get(key)!.status !== 'ok')
      regressions.push(`${key}: semantic proof evidence on an unsolved case`);
  }
  const groups = new Map<string, ScoredCase[]>();
  const all = records.map((record) => summarize(record, proofs.get(caseKey(record))!, coordinates.get(caseKey(record))!));
  for (const record of all) {
    const key = caseKey(record);
    const old = previous.get(key);
    const family = `${record.kind} × ${record.method}`;
    const group = groups.get(family) ?? [];
    group.push(record);
    groups.set(family, group);
    if (record.status !== 'ok' && record.status !== 'refused') regressions.push(`${key}: ${record.status}`);
    if (!old) continue;
    if (record.kind !== old.kind) regressions.push(`${key}: kind changed from ${old.kind} to ${record.kind}`);
    if (record.status !== old.status && record.status !== 'ok' && !(record.status === 'refused' && declared.has(key)))
      regressions.push(`${key}: new ${record.status} (was ${old.status})`);
    if (old.pedagogicalCost !== undefined && record.pedagogicalCost === undefined && !(record.status === 'refused' && declared.has(key)))
      regressions.push(`${key}: measured semantic proof missing or invalid for pedagogical cost baseline`);
    if (old.coordinateCost !== undefined && record.coordinateCost === undefined)
      regressions.push(`${key}: measured coordinate proof missing or invalid for coordinate cost baseline`);
    if (record.status === 'ok' && old.status === 'ok') {
      if (
        record.answer?.tex !== old.answer?.tex ||
        record.answer?.text !== old.answer?.text ||
        definitionKey(record.answer) !== definitionKey(old.answer)
      )
        regressions.push(`${key}: answer changed`);
      if (old.coordinateCost !== undefined && record.coordinateCost !== undefined) {
        if (record.coordinateCost.value > old.coordinateCost.value)
          regressions.push(`${key}: coordinate cost worsened ${old.coordinateCost.value} → ${record.coordinateCost.value}`);
        else if (record.coordinateCost.value === old.coordinateCost.value && record.coordinateProofBlocks! > old.coordinateProofBlocks!)
          regressions.push(`${key}: coordinate proof blocks worsened ${old.coordinateProofBlocks} → ${record.coordinateProofBlocks}`);
      } else if (old.pedagogicalCost !== undefined && record.pedagogicalCost !== undefined && record.pedagogicalCost > old.pedagogicalCost)
        regressions.push(`${key}: pedagogical cost worsened ${old.pedagogicalCost} → ${record.pedagogicalCost}`);
      else if (
        record.stepCount > old.stepCount &&
        (old.pedagogicalCost === undefined || record.pedagogicalCost === undefined || record.pedagogicalCost === old.pedagogicalCost)
      )
        regressions.push(`${key}: steps worsened ${old.stepCount} → ${record.stepCount}`);
      if (record.oneDimensionSteps > old.oneDimensionSteps)
        regressions.push(`${key}: one-dimension steps worsened ${old.oneDimensionSteps} → ${record.oneDimensionSteps}`);
      if (record.volumeFormulaMissing && !old.volumeFormulaMissing) regressions.push(`${key}: volume formula no longer detected`);
    }
    const reference = yardsticks.get(key);
    if (reference && record.status === 'ok') {
      const titles = current.get(key)!.steps.map((step) => step.title);
      keyRuleDiagnostics.push({
        task: record.task,
        method: record.method,
        status: proofs.get(key)!.status,
        expectedRules: reference.keyRules,
        observedTitles: titles,
        ...(proofs.get(key)!.status === 'unmeasured'
          ? {}
          : { observedRuleIds: proofs.get(key)!.usedRuleIds, keyRuleCoverage: 'unreviewed' as const }),
      });
    }
  }

  function aggregate(family: string, cases: ScoredCase[]): FamilyScore {
    const solved = cases.filter((record) => record.status === 'ok');
    const referenced = solved.filter((record) => yardsticks.has(caseKey(record)));
    const provenance = solved.map((record) => proofs.get(caseKey(record))!);
    const measured = provenance.filter((record) => record.status === 'measured');
    const coordinateProvenance = solved.map((record) => coordinates.get(caseKey(record))!);
    const coordinateMeasured = coordinateProvenance.filter((record) => record.status === 'measured');
    return {
      family,
      n: solved.length,
      cases: cases.length,
      ...statistics(solved.map((record) => record.stepCount)),
      referenced: referenced.length,
      overReference: referenced.filter(
        (record) =>
          record.stepCount >
          Math.max(yardsticks.get(caseKey(record))!.teacherSteps.length + 1, yardsticks.get(caseKey(record))!.teacherSteps.length * 1.25),
      ).length,
      oneDimensionSteps: solved.reduce((sum, record) => sum + record.oneDimensionSteps, 0),
      volumeFormulaMissing: solved.filter((record) => record.volumeFormulaMissing).length,
      unjustified: 'unmeasured',
      forwardReferences: 'unmeasured',
      proofProvenance: {
        measured: measured.length,
        unmeasured: provenance.filter((record) => record.status === 'unmeasured').length,
        invalid: provenance.filter((record) => record.status === 'invalid').length,
        coreReplayCompleted: measured.length,
        totalCost: measured.length ? measured.reduce((sum, record) => sum + record.cost!, 0) : null,
        applications: measured.reduce((sum, record) => sum + record.applicationCount, 0),
        blocks: measured.reduce((sum, record) => sum + record.blockCount, 0),
        structuralIssues: provenance.reduce((sum, record) => sum + record.structuralIssues.length, 0),
        forwardReferences: provenance.reduce((sum, record) => sum + record.forwardReferences, 0),
      },
      coordinateProofProvenance: {
        manifest: COORDINATE_MANIFEST,
        measured: coordinateMeasured.length,
        unmeasured: coordinateProvenance.filter((r) => r.status === 'unmeasured').length,
        invalid: coordinateProvenance.filter((r) => r.status === 'invalid').length,
        totalCost: coordinateMeasured.length ? coordinateMeasured.reduce((n, r) => n + r.cost!, 0) : null,
        applications: coordinateMeasured.reduce((n, r) => n + r.applicationCount, 0),
        presentationNodes: coordinateMeasured.reduce((n, r) => n + r.presentationNodeCount, 0),
        blocks: coordinateMeasured.reduce((n, r) => n + r.blockCount, 0),
        publicSteps: coordinateMeasured.reduce((n, r) => n + r.publicStepCount, 0),
        scaleWrappers: coordinateMeasured.reduce((n, r) => n + r.scaleWrapperCount, 0),
        answerDefinitions: {
          measured: coordinateProvenance.filter((r) => r.answerDefinitions?.status === 'measured').length,
          unmeasured: coordinateProvenance.filter((r) => r.answerDefinitions?.status === 'unmeasured').length,
          invalid: coordinateProvenance.filter((r) => r.answerDefinitions?.status === 'invalid').length,
          rows: coordinateProvenance.reduce((n, r) => n + (r.answerDefinitions?.rowCount ?? 0), 0),
          blocks: coordinateProvenance.reduce((n, r) => n + (r.answerDefinitions?.blockCount ?? 0), 0),
        },
        structuralIssues: coordinateProvenance.reduce((n, r) => n + r.structuralIssues.length, 0),
      },
      expectedRefusals: cases.filter(
        (record) => record.status === 'refused' && (previous.get(caseKey(record))?.status === 'refused' || declared.has(caseKey(record))),
      ).length,
      newRefusals: cases.filter(
        (record) => record.status === 'refused' && previous.get(caseKey(record))?.status !== 'refused' && !declared.has(caseKey(record)),
      ).length,
      errors: cases.filter((record) => record.status !== 'ok' && record.status !== 'refused').length,
    };
  }
  return {
    families: [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([family, cases]) => aggregate(family, cases)),
    total: aggregate('TOTAL', all),
    regressions,
    keyRuleDiagnostics,
    proofDiagnostics,
    coordinateProofDiagnostics,
  };
}

export function formatScore(score: BenchmarkScore): string {
  const header =
    '| Family (kind × method) | n solved | cases | median steps | p90 | over reference / measured | one-dimension (heuristic) | P2 | P3 | refusals expected / new | volume formula missing (heuristic) | errors | proof measured / unmeasured / invalid | pedagogical cost (measured) | structural issues / forward references |';
  const rows = [...score.families, score.total].map(
    (row) =>
      `| ${row.family} | ${row.n} | ${row.cases} | ${row.medianSteps ?? '—'} | ${row.p90Steps ?? '—'} | ${row.overReference} / ${row.referenced} | ${row.oneDimensionSteps} | ${row.unjustified} | ${row.forwardReferences} | ${row.expectedRefusals} / ${row.newRefusals} | ${row.volumeFormulaMissing} | ${row.errors} | ${row.proofProvenance.measured} / ${row.proofProvenance.unmeasured} / ${row.proofProvenance.invalid} | ${row.proofProvenance.totalCost ?? 'unmeasured'} | ${row.proofProvenance.structuralIssues} / ${row.proofProvenance.forwardReferences} |`,
  );
  return [
    header,
    `|${Array(15).fill('---').join('|')}|`,
    ...rows,
    'Reference lengths are diagnostics, not absolute gates. Measured baseline costs are primary; printed length breaks equal-cost ties. Legacy baselines retain printed-length guards. Provenance reports completed independent core replay from solver outcomes; scoring rechecks retained DAG/block structure only. P2/P3 for all generated prose and pedagogy remain unreviewed. Legacy proof costs are unmeasured. Reference key-rule coverage is unreviewed; actual rule IDs are observed from applications, never titles.',
    ...score.proofDiagnostics
      .filter((record) => record.status !== 'unmeasured')
      .map(
        (record) =>
          `Proof ${caseKey(record)}: ${record.status}; core replay ${record.coreReplay}; cost ${record.cost ?? 'unmeasured'}; context ${JSON.stringify(record.context)}; rules ${JSON.stringify(record.usedRuleIds)}; structural issues ${JSON.stringify(record.structuralIssues)}.`,
      ),
    ...score.keyRuleDiagnostics.map(
      (record) =>
        `Rules ${caseKey(record)}: expected ${JSON.stringify(record.expectedRules)}; observed ${record.observedRuleIds ? JSON.stringify(record.observedRuleIds) : 'unmeasured'} (${record.status}); reference key-rule coverage unreviewed.`,
    ),
    ...score.coordinateProofDiagnostics
      .filter((r) => r.status !== 'unmeasured')
      .map(
        (r) =>
          `Coordinate proof ${caseKey(r)}: ${r.status}; manifest ${r.manifest}; producer replay ${r.coreReplay}; verification ${r.verification}; cost ${r.cost ?? 'unmeasured'}; applications ${r.applicationCount}; presentation nodes ${r.presentationNodeCount}; proof blocks ${r.blockCount}; public steps ${r.publicStepCount}; scale wrappers ${r.scaleWrapperCount}; operations ${JSON.stringify(r.operationKinds)}; structural issues ${JSON.stringify(r.structuralIssues)}.`,
      ),
    ...[...score.families, score.total]
      .filter((r) => r.coordinateProofProvenance.measured || r.coordinateProofProvenance.invalid)
      .map(
        (r) =>
          `Coordinate totals ${r.family}: ${JSON.stringify(r.coordinateProofProvenance)}. Coordinate costs are separate from school pedagogical costs; prose and pedagogy remain unreviewed.`,
      ),
    ...score.regressions.map((regression) => `REGRESSION: ${regression}`),
  ].join('\n');
}
