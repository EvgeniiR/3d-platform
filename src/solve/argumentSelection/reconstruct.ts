/** Reconstruct choices through current theorem checks, independent replay and the common publishers. */
import { radSign } from '../../math/rad';
import { lengthAnswer, rootValue } from '../../math/format';
import { applicationId, factKey, immutable, stableKey } from '../claim/identity';
import { replayAncestorProgram } from '../claim/replay';
import { checkedProofQuality } from '../claim/proofQuality';
import { buildRenderPlan } from '../claim/render';
import { auditPublishedSolution, retainedEvidence } from '../claim/presentationFinalize';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { presentPublicSolution } from '../publicPresentation';
import { publicSolidAnswer } from '../solids/publish';
import type { Application, ApplicationStore, Candidate, ReplayedProof, RuleBinding } from '../claim/types';
import type { SemanticProofDiagnostics, Solution, SolveInput, SolveOutcome } from '../types';
import { argumentIntentIdentity, parseArgumentIntent, validStoredBinding } from './codec';
import { ArgumentInterruption, requireArgumentOperation, type ArgumentOperation, type ArgumentUsage } from './operation';
import {
  ArgumentSourceFailure,
  exactLiteral,
  literalValue,
  mathematicalSourceFingerprint,
  outputRole,
  prepareArgumentOwners,
  type PreparedArgumentOwner,
} from './source';
import { ARGUMENT_PROFILE, type ArgumentKind, type ArgumentNode, type StoredArgumentIntent, type StoredBinding } from './types';

export type ArgumentFailure = {
  readonly status: 'stale' | 'unsupported' | 'invalid' | 'inconclusive' | 'capacity';
  readonly reason: string;
  readonly usage: ArgumentUsage;
};
export interface ArgumentPublication {
  readonly status: 'published';
  readonly solution: Solution;
  readonly diagnostics: SemanticProofDiagnostics;
  readonly intent: StoredArgumentIntent;
  readonly argumentIdentity: string;
  readonly optimization: 'not-requested';
  readonly usage: ArgumentUsage;
}
export type ArgumentResult = ArgumentPublication | ArgumentFailure;
function failure(error: unknown, operation: ArgumentOperation): ArgumentFailure {
  return {
    status: error instanceof ArgumentInterruption ? 'inconclusive' : error instanceof ArgumentSourceFailure ? error.status : 'invalid',
    reason: error instanceof Error ? error.message : 'reconstruction',
    usage: operation.usage(),
  };
}
function decode(intent: unknown, operation: ArgumentOperation): StoredArgumentIntent {
  const parsed = parseArgumentIntent(intent);
  if (parsed.status !== 'ready') throw new ArgumentSourceFailure(parsed.status, `intent:${parsed.reason}`);
  operation.charge('selectorBytes', parsed.bytes);
  return parsed.intent;
}
function locate(kind: ArgumentKind, input: SolveInput, intent: StoredArgumentIntent, operation: ArgumentOperation): PreparedArgumentOwner {
  if (input.method !== intent.context.method) throw new ArgumentSourceFailure('stale', 'method');
  if (kind !== intent.kind) throw new ArgumentSourceFailure('stale', 'task-kind');
  const owners = prepareArgumentOwners(kind, input, operation).filter(
    (p) =>
      stableKey(p.descriptor) === stableKey(intent.owner) &&
      stableKey(p.context) === stableKey(intent.context) &&
      stableKey(p.goal) === stableKey(intent.goal),
  );
  if (owners.length !== 1) throw new ArgumentSourceFailure('unsupported', owners.length ? 'ambiguous-owner' : 'owner-unavailable');
  return owners[0];
}
function actualBinding(binding: StoredBinding): RuleBinding {
  return binding.kind === 'construction.division' ? { ...binding, t: literalValue(binding.t) } : binding;
}
function storedBinding(binding: RuleBinding): StoredBinding {
  const result = binding.kind === 'construction.division' ? { ...binding, t: exactLiteral(binding.t) } : binding;
  if (!validStoredBinding(result)) throw new ArgumentSourceFailure('unsupported', `binding-language:${binding.kind}`);
  return result as StoredBinding;
}
function checkedCandidate(
  owner: PreparedArgumentOwner,
  intent: StoredArgumentIntent,
  operation: ArgumentOperation,
): { proof: ReplayedProof; store: ApplicationStore; candidate: Candidate } {
  const { snapshot, rules, context, goalPolicy } = owner;
  if (context.curriculum && !owner.descriptor.requiredChapters.every((chapter) => context.curriculum!.chapters.includes(chapter)))
    throw new ArgumentSourceFailure('invalid', 'required-chapters');
  if (!FIGURE_AUTHORITY.validate(snapshot)) throw new ArgumentSourceFailure('invalid', 'source-authority');
  const registry = new Map(rules.map((r) => [r.id, r]));
  if (registry.size !== rules.length) throw new ArgumentSourceFailure('invalid', 'duplicate-rule');
  const applications: Application[] = [];
  const store: Record<string, Application> = {};
  for (const node of intent.nodes) {
    const rule = registry.get(node.rule);
    if (!rule || rule.revision !== node.revision) throw new ArgumentSourceFailure('unsupported', 'rule-unavailable');
    const premises = node.premises.map((p) => {
      const app = applications[p.producer],
        claim = app?.outputs[p.output];
      if (!claim) throw new ArgumentSourceFailure('invalid', 'producer-port');
      return { app: app.id, output: p.output, fact: factKey(claim) };
    });
    const binding = immutable(actualBinding(node.binding));
    operation.charge('ruleChecks');
    const checked = rule.check(
      snapshot,
      binding,
      premises.map((p) => store[p.app].outputs[p.output]),
    );
    if (!checked) throw new ArgumentSourceFailure('invalid', `hypotheses:${rule.id}`);
    operation.charge('outputSlots', checked.outputs.length);
    if (
      stableKey(checked.outputs.map(outputRole)) !== stableKey(node.outputs) ||
      stableKey(checked.introduces) !== stableKey(node.introduces)
    )
      throw new ArgumentSourceFailure('invalid', 'output-bundle');
    const payload = immutable({ snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises, ...checked });
    const app = immutable({ ...payload, id: applicationId(payload) });
    if (store[app.id]) throw new ArgumentSourceFailure('invalid', 'duplicate-application');
    store[app.id] = app;
    applications.push(app);
  }
  const rootApp = applications[intent.root.producer],
    rootClaim = rootApp?.outputs[intent.root.output];
  if (!rootClaim || stableKey(outputRole(rootClaim)) !== stableKey(owner.goal)) throw new ArgumentSourceFailure('invalid', 'goal');
  if (!('value' in rootClaim) || typeof rootClaim.value !== 'object' || !('terms' in rootClaim.value) || radSign(rootClaim.value) <= 0)
    throw new ArgumentSourceFailure('invalid', 'positive-quantity');
  const candidate = {
    root: { app: rootApp.id, output: intent.root.output, fact: factKey(rootClaim) },
    applications: applications.map((a) => a.id),
  };
  let last = 0;
  const replayed = replayAncestorProgram(
    snapshot,
    candidate,
    immutable(store),
    rules,
    {
      applications: 128,
      facts: 2048,
      depth: 32,
      auxiliaries: 4,
      replayOperations: Math.min(1_000_000, operation.remaining('replayOperations')),
    },
    FIGURE_AUTHORITY,
    { context, goalPolicy },
    (stats) => {
      operation.charge('replayOperations', stats.operations - last);
      last = stats.operations;
    },
  );
  operation.charge('replayOperations', replayed.stats.operations - last);
  if (!replayed.ok)
    throw new ArgumentSourceFailure(replayed.kind === 'inconclusive' ? 'inconclusive' : 'invalid', `replay:${replayed.error}`);
  if (replayed.proof.applications.length !== applications.length) throw new ArgumentSourceFailure('invalid', 'nonclosed-program');
  const proof = immutable({ ...replayed.proof, quality: checkedProofQuality(snapshot, replayed.proof, rules) });
  return { proof, store: immutable(store), candidate };
}
function publish(
  owner: PreparedArgumentOwner,
  intent: StoredArgumentIntent,
  input: SolveInput,
  operation: ArgumentOperation,
): ArgumentPublication {
  const { proof } = checkedCandidate(owner, intent, operation);
  operation.charge('publications');
  const plan = buildRenderPlan(owner.snapshot, proof, owner.rules, { policy: owner.renderPolicy });
  const printed = owner.publish(proof, plan);
  const raw = intent.kind === 'solid-volume' ? publicSolidAnswer(intent.kind, printed.solution, proof) : printed.solution;
  const solution = presentPublicSolution(intent.kind, input, raw, true, true);
  const diagnostics = retainedEvidence(proof, printed.rendered, owner.snapshot, printed.derivation);
  const derivation = auditPublishedSolution(solution, diagnostics);
  const root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
  if (
    !('value' in root) ||
    typeof root.value !== 'object' ||
    !('terms' in root.value) ||
    raw.answerTex !== `${intent.kind === 'solid-volume' ? 'V' : 'd'} = ${lengthAnswer(rootValue(root.value))}`
  )
    throw new ArgumentSourceFailure('invalid', 'quantity-scale');
  return {
    status: 'published',
    solution,
    diagnostics: { ...diagnostics, derivation },
    intent,
    argumentIdentity: argumentIntentIdentity(intent),
    optimization: 'not-requested',
    usage: operation.usage(),
  };
}
/** Same exact mathematical source only; current names and language are selected at publication. */
export function reconstructArgument(kind: ArgumentKind, input: SolveInput, value: unknown, operation: ArgumentOperation): ArgumentResult {
  try {
    requireArgumentOperation(operation);
    const intent = decode(value, operation),
      owner = locate(kind, input, intent, operation);
    if (mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal) !== intent.sourceFingerprint)
      throw new ArgumentSourceFailure('stale', 'source-fingerprint');
    return publish(owner, intent, input, operation);
  } catch (error) {
    return failure(error, operation);
  }
}
export type CaptureArgumentResult =
  | {
      readonly status: 'ready';
      readonly intent: StoredArgumentIntent;
      readonly publication: ArgumentPublication;
      readonly usage: ArgumentUsage;
    }
  | ArgumentFailure;
/** Compile complete current evidence, then round-trip and freshly reconstruct its emitted request. */
export function captureArgument(
  kind: ArgumentKind,
  input: SolveInput,
  published: SolveOutcome,
  operation: ArgumentOperation,
): CaptureArgumentResult {
  try {
    requireArgumentOperation(operation);
    if (!published.ok || published.diagnostics?.kind !== 'semantic-proof' || !published.diagnostics.snapshot)
      throw new ArgumentSourceFailure('unsupported', 'published-typed-argument-required');
    const { proof, snapshot } = published.diagnostics;
    if (proof.snapshot !== snapshot.id) throw new ArgumentSourceFailure('invalid', 'proof-source');
    let owners = prepareArgumentOwners(kind, input, operation).filter(
      (p) => p.snapshot.id === snapshot.id && stableKey(p.context) === stableKey(proof.context),
    );
    // The public solid adapter retains its actual plan id. This is only a locator among current owners.
    const hint = published.search?.status === 'searched' && published.search.family === 'solid' ? published.search.winner : undefined;
    if (hint !== undefined) owners = owners.filter((owner) => owner.descriptor.plan === hint);
    if (owners.length !== 1) throw new ArgumentSourceFailure('unsupported', owners.length ? 'ambiguous-owner' : 'owner-unavailable');
    const owner = owners[0],
      indices = new Map(proof.applications.map((a, i) => [a.id, i]));
    if (indices.size !== proof.applications.length) throw new ArgumentSourceFailure('invalid', 'duplicate-application');
    const port = (ref: ReplayedProof['root']) => {
      const producer = indices.get(ref.app);
      if (producer === undefined) throw new ArgumentSourceFailure('invalid', 'foreign-producer');
      const claim = proof.applications[producer]?.outputs[ref.output];
      if (!claim || factKey(claim) !== ref.fact) throw new ArgumentSourceFailure('invalid', 'foreign-output');
      return { producer, output: ref.output };
    };
    const nodes: ArgumentNode[] = proof.applications.map((a) => ({
      rule: a.rule as StoredBinding['kind'],
      revision: a.revision,
      binding: storedBinding(a.binding),
      premises: a.premises.map(port),
      outputs: a.outputs.map(outputRole),
      introduces: [...a.introduces],
    }));
    const intent = decode(
      {
        profile: ARGUMENT_PROFILE,
        kind,
        context: proof.context,
        route: null,
        sourceFingerprint: mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal),
        owner: owner.descriptor,
        nodes,
        root: port(proof.root),
        goal: owner.goal,
      },
      operation,
    );
    const publication = publish(owner, intent, input, operation);
    // Capture accepts the displayed argument, not just a same-shaped theorem graph supplied by a caller.
    if (
      stableKey(publication.diagnostics.proof.applications) !== stableKey(proof.applications) ||
      stableKey(publication.solution) !== stableKey(published.solution)
    )
      throw new ArgumentSourceFailure('invalid', 'published-argument-mismatch');
    return { status: 'ready', intent, publication, usage: operation.usage() };
  } catch (error) {
    return failure(error, operation);
  }
}
/** Explicit recheck after a source edit; never invoked by same-source restore. */
export function recheckArgument(
  kind: ArgumentKind,
  input: SolveInput,
  value: StoredArgumentIntent,
  operation: ArgumentOperation,
): ArgumentResult {
  try {
    const intent = decode(value, operation),
      owner = locate(kind, input, intent, operation);
    const refreshed = decode(
      { ...intent, sourceFingerprint: mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal) },
      operation,
    );
    return publish(owner, refreshed, input, operation);
  } catch (error) {
    return failure(error, operation);
  }
}
