import { factKey } from '../claim/identity';
import { isProofMethod, proofContext } from '../claim/policy';
import type { EvidenceRef, ProofContext } from '../claim/types';
import type { ProofQuality } from '../claim/proofQuality';
import type { SemanticProofDiagnostics, SolutionMethod, SolutionStep } from '../types';

type ProofStep = Pick<SolutionStep, 'id' | 'dependsOn'>;
interface DiagnosticApplication {
  id: string;
  snapshot: string;
  rule: string;
  revision: number;
  premises: EvidenceRef[];
  /** Canonical fact identities preserve output-index checks without copying raw claim objects. */
  outputs: string[];
  introduces: string[];
}
interface ProofStructuralIssue {
  code: string;
  at: string;
}
export interface SerializedProofDiagnostics {
  kind: 'semantic-proof';
  coreReplay: 'completed';
  replayScope: 'reachable-checked-dag';
  generatedProse: 'unreviewed';
  pedagogy: 'unreviewed';
  snapshot: string;
  context: ProofContext;
  cost: number;
  quality?: ProofQuality;
  root: EvidenceRef;
  applications: DiagnosticApplication[];
  blocks: Record<string, string[]>;
  usedRuleIds: string[];
  /** Informational in a dump; scoring always recomputes these checks. */
  structuralIssues: ProofStructuralIssue[];
}
export interface ProofAssessment {
  status: 'measured' | 'unmeasured' | 'invalid';
  coreReplay: 'completed' | 'unmeasured' | 'invalid-evidence';
  verification: 'structural-only';
  generatedProse: 'unreviewed';
  pedagogy: 'unreviewed';
  cost: number | null;
  quality?: ProofQuality;
  context: ProofContext | null;
  usedRuleIds: string[];
  applicationCount: number;
  blockCount: number;
  structuralIssues: ProofStructuralIssue[];
  forwardReferences: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.every(isId);
const isEvidence = (value: unknown): value is EvidenceRef =>
  isRecord(value) && isId(value.app) && isCount(value.output) && isId(value.fact);
function isQuality(value: unknown): value is ProofQuality {
  if (!isRecord(value)) return false;
  const keys = ['theoremCost', 'computations', 'auxiliaryPoints', 'auxiliaryLines', 'auxiliaryPlanes', 'drawingComplexity', 'cost'];
  if (!keys.every((key) => isCount(value[key]))) return false;
  const arithmetic = value.arithmetic;
  if (!isRecord(arithmetic) || !['operations', 'fractions', 'radicals', 'work'].every((key) => isCount(arithmetic[key]))) return false;
  if (arithmetic.manifest !== 'school-operation-dag-v1') return false;
  if (!Array.isArray(arithmetic.unknown) || !arithmetic.unknown.every((rule) => typeof rule === 'string')) return false;
  if (arithmetic.work !== (arithmetic.operations as number) + (arithmetic.fractions as number) + (arithmetic.radicals as number))
    return false;
  return (
    value.drawingComplexity ===
      2 * (value.auxiliaryPoints as number) + (value.auxiliaryLines as number) + (value.auxiliaryPlanes as number) &&
    value.cost === (value.theoremCost as number) + (value.computations as number) + (value.drawingComplexity as number)
  );
}
function validContext(value: unknown): boolean {
  try {
    proofContext(value as ProofContext);
    return true;
  } catch {
    return false;
  }
}
function hasShape(value: unknown): value is SerializedProofDiagnostics {
  if (!isRecord(value)) return false;
  const context = value.context;
  return (
    value.kind === 'semantic-proof' &&
    value.coreReplay === 'completed' &&
    value.replayScope === 'reachable-checked-dag' &&
    value.generatedProse === 'unreviewed' &&
    value.pedagogy === 'unreviewed' &&
    isId(value.snapshot) &&
    isCount(value.cost) &&
    (value.quality === undefined || isQuality(value.quality)) &&
    validContext(context) &&
    isRecord(context) &&
    typeof context.chapter === 'string' &&
    ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'].includes(context.chapter) &&
    isProofMethod(context.method) &&
    context.allowBeyondSyllabus === false &&
    isEvidence(value.root) &&
    isIds(value.usedRuleIds) &&
    Array.isArray(value.applications) &&
    value.applications.every(
      (app) =>
        isRecord(app) &&
        isId(app.id) &&
        isId(app.snapshot) &&
        isId(app.rule) &&
        isCount(app.revision) &&
        app.revision >= 1 &&
        Array.isArray(app.premises) &&
        app.premises.every(isEvidence) &&
        isIds(app.outputs) &&
        isIds(app.introduces),
    ) &&
    isRecord(value.blocks) &&
    Object.values(value.blocks).every(isIds)
  );
}

/** This checks retained structure, not rule truth or arbitrary generated mathematical prose. */
export function inspectProofDiagnostics(value: unknown, steps: readonly ProofStep[], method: SolutionMethod): ProofAssessment {
  const result: ProofAssessment = {
    status: 'unmeasured',
    coreReplay: 'unmeasured',
    verification: 'structural-only',
    generatedProse: 'unreviewed',
    pedagogy: 'unreviewed',
    cost: null,
    context: null,
    usedRuleIds: [],
    applicationCount: 0,
    blockCount: 0,
    structuralIssues: [],
    forwardReferences: 0,
  };
  if (value === undefined) return result;
  const issues = result.structuralIssues;
  const issue = (code: string, at: string) => issues.push({ code, at });
  if (!hasShape(value)) {
    issue('invalid-schema', 'semanticProof');
  } else {
    const proof = value;
    if (proof.context.method !== method) issue('context-method-mismatch', 'context');
    const apps = new Map(proof.applications.map((app, index) => [app.id, { app, index }]));
    if (!apps.size) issue('empty-proof', 'applications');
    if (apps.size !== proof.applications.length) issue('duplicate-application', 'applications');
    const ruleIds = [...new Set(proof.applications.map((app) => app.rule))].sort();
    if (JSON.stringify([...proof.usedRuleIds].sort()) !== JSON.stringify(ruleIds)) issue('rule-id-mismatch', 'usedRuleIds');
    const checkEvidence = (ref: EvidenceRef, at: string) => {
      const producer = apps.get(ref.app);
      if (!producer) issue('missing-producer', at);
      else if (producer.app.outputs[ref.output] !== ref.fact) issue('invalid-output-reference', at);
    };
    checkEvidence(proof.root, 'root');
    const introduced = new Set<string>();
    for (const [index, app] of proof.applications.entries()) {
      if (app.snapshot !== proof.snapshot) issue('snapshot-mismatch', app.id);
      if (!app.outputs.length || new Set(app.outputs).size !== app.outputs.length) issue('empty-or-duplicate-outputs', app.id);
      for (const point of app.introduces) {
        if (introduced.has(point)) issue('duplicate-introduction', app.id);
        introduced.add(point);
      }
      for (const premise of app.premises) {
        checkEvidence(premise, app.id);
        if ((apps.get(premise.app)?.index ?? -1) >= index) issue('application-forward-reference', app.id);
      }
    }
    const reachable = new Set<string>();
    const pending = [proof.root.app];
    while (pending.length) {
      const id = pending.pop()!;
      if (reachable.has(id) || !apps.has(id)) continue;
      reachable.add(id);
      pending.push(...apps.get(id)!.app.premises.map((ref) => ref.app));
    }
    for (const id of apps.keys()) if (!reachable.has(id)) issue('unreachable-application', id);

    const printed = new Map(steps.map((step, index) => [step.id, { step, index }]));
    if (printed.size !== steps.length || steps.some((step) => !isId(step.id))) issue('duplicate-or-empty-step', 'steps');
    for (const [index, step] of steps.entries()) {
      if (step.dependsOn !== undefined && !isIds(step.dependsOn)) {
        issue('invalid-step-dependencies', step.id);
        continue;
      }
      if (new Set(step.dependsOn).size !== (step.dependsOn?.length ?? 0)) issue('duplicate-step-dependency', step.id);
      for (const parent of step.dependsOn ?? []) {
        if (!printed.has(parent)) issue('missing-step-dependency', step.id);
        else if (printed.get(parent)!.index >= index) issue('step-forward-reference', step.id);
      }
    }
    const owner = new Map<string, { block: string; index: number }>();
    for (const [block, members] of Object.entries(proof.blocks)) {
      if (!isId(block) || !printed.has(block)) issue('unknown-printed-block', block);
      if (!members.length) issue('empty-block', block);
      for (const [index, id] of members.entries()) {
        if (!apps.has(id)) issue('unknown-block-application', block);
        if (owner.has(id)) issue('repeated-block-application', block);
        owner.set(id, { block, index });
      }
    }
    for (const app of proof.applications) {
      const consumer = owner.get(app.id);
      if (!consumer) {
        issue('unassigned-application', app.id);
        continue;
      }
      for (const premise of app.premises) {
        const producer = owner.get(premise.app);
        if (!producer) continue;
        if (producer.block === consumer.block) {
          if (producer.index >= consumer.index) issue('block-application-forward-reference', consumer.block);
        } else {
          const child = printed.get(consumer.block);
          const parent = printed.get(producer.block);
          if (child && parent && parent.index >= child.index) issue('block-forward-reference', consumer.block);
          if (!isIds(child?.step.dependsOn) || !child.step.dependsOn.includes(producer.block))
            issue('missing-block-dependency', consumer.block);
        }
      }
    }
    for (const [block, members] of Object.entries(proof.blocks)) {
      const parents = new Set(members.flatMap((id) => apps.get(id)?.app.premises.map((ref) => owner.get(ref.app)?.block) ?? []));
      const dependencies = printed.get(block)?.step.dependsOn;
      if (isIds(dependencies))
        for (const parent of dependencies)
          if (Object.hasOwn(proof.blocks, parent) && !parents.has(parent)) issue('unjustified-block-dependency', block);
    }
    result.context = { ...proof.context };
    result.usedRuleIds = ruleIds;
    result.applicationCount = proof.applications.length;
    result.blockCount = Object.keys(proof.blocks).length;
    if (!issues.length) {
      result.cost = proof.cost;
      if (proof.quality) result.quality = { ...proof.quality };
    }
  }
  result.status = issues.length ? 'invalid' : 'measured';
  result.coreReplay = issues.length ? 'invalid-evidence' : 'completed';
  result.forwardReferences = issues.filter((entry) => entry.code.endsWith('forward-reference')).length;
  return result;
}

/** Retains the public solver's replay result; never invents evidence or costs for legacy steps. */
export function serializeProofDiagnostics(
  diagnostics: SemanticProofDiagnostics,
  steps: readonly ProofStep[],
  method: SolutionMethod,
): SerializedProofDiagnostics {
  const { proof } = diagnostics;
  const result: SerializedProofDiagnostics = {
    kind: diagnostics.kind,
    coreReplay: 'completed',
    replayScope: 'reachable-checked-dag',
    generatedProse: 'unreviewed',
    pedagogy: 'unreviewed',
    snapshot: proof.snapshot,
    context: {
      chapter: proof.context.chapter,
      method: proof.context.method,
      allowBeyondSyllabus: proof.context.allowBeyondSyllabus,
    },
    cost: proof.cost,
    ...(proof.quality ? { quality: { ...proof.quality } } : {}),
    root: { ...proof.root },
    applications: proof.applications.map((app) => ({
      id: app.id,
      snapshot: app.snapshot,
      rule: app.rule,
      revision: app.revision,
      premises: app.premises.map((ref) => ({ ...ref })),
      outputs: app.outputs.map(factKey),
      introduces: [...app.introduces],
    })),
    blocks: Object.fromEntries(Object.entries(diagnostics.blocks).map(([id, members]) => [id, [...members]])),
    usedRuleIds: [...new Set(proof.applications.map((app) => app.rule))].sort(),
    structuralIssues: [],
  };
  result.structuralIssues = inspectProofDiagnostics(result, steps, method).structuralIssues;
  return result;
}
