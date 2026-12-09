/** Reconstruct choices through current theorem checks, independent replay and the common publishers. */
import { lengthAnswer, plainName, rootValue } from '../../math/format';
import { radSign } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { applicationId, canonicalLine, factKey, immutable, stableKey } from '../claim/identity';
import { auditPublishedSolution, retainedEvidence } from '../claim/presentationFinalize';
import { checkedProofQuality, proofSemanticSignature } from '../claim/proofQuality';
import { buildPublicationRenderPlan, withRenderNamePins } from '../claim/render';
import { replayAcyclicProgram } from '../claim/replay';
import type { Application, Claim, LineRef, ReplayedProof, RuleBinding } from '../claim/types';
import { valueFreeKey } from '../claim/valueFree';
import { presentPublicSolution } from '../publicPresentation';
import { routeKey } from '../routes';
import { checkedSectionTraceRoute } from '../sections/traceRoute';
import { publicSolidAnswer } from '../solids/publish';
import { traceMeasureRoute } from '../traceSchoolContinuation';
import type { SemanticProofDiagnostics, Solution, SolveInput, SolveOutcome } from '../types';
import { restoredChoice, storedChoice } from './choices';
import { argumentIntentIdentity, parseArgumentIntent, validStoredBindingV2 } from './codec';
import { ArgumentInterruption, requireArgumentOperation, type ArgumentOperation, type ArgumentUsage } from './operation';
import { encodeTraceSectionIntent, expandTraceSectionIntent, TRACE_SECTION_SELECTOR_NODES } from './traceSectionEncoding';
import {
  argumentFamily,
  ArgumentSourceFailure,
  mathematicalSourceFingerprint,
  outputRole,
  prepareArgumentOwners,
  selectedArgumentOwner,
  semanticArgumentOwner,
  type PreparedArgumentOwner,
} from './source';
import {
  ARGUMENT_PROFILE,
  LEGACY_ARGUMENT_PROFILE,
  TRACE_SECTION_ARGUMENT_PROFILE,
  type ArgumentChoices,
  type ArgumentKind,
  type ArgumentNode,
  type StoredArgumentIntent,
  type StoredBinding,
} from './types';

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
/**
 * An angle between lines, or between a line and a plane, is asked of lines, not of the order of their endpoints. An argument
 * saved before the question admitted a line by its canonical pair holds the endpoints as the teacher wrote them; it is read
 * as the same goal. The stored data is not rewritten.
 */
function lineOrderFree<T>(goal: T): T {
  const role = goal as unknown as { kind?: string; target?: { kind?: string; line?: LineRef; first?: LineRef; second?: LineRef } };
  if (role?.kind !== 'angle' || !role.target) return goal;
  const { target } = role;
  if (target.kind === 'line-plane' && target.line)
    return { ...role, target: { ...target, line: canonicalLine(target.line) } } as unknown as T;
  if (target.kind === 'lines' && target.first && target.second)
    return { ...role, target: { ...target, first: canonicalLine(target.first), second: canonicalLine(target.second) } } as unknown as T;
  return goal;
}
function locate(kind: ArgumentKind, input: SolveInput, intent: ArgumentChoices, operation: ArgumentOperation): PreparedArgumentOwner {
  if (input.method !== intent.context.method) throw new ArgumentSourceFailure('stale', 'method');
  if (stableKey(input.route ?? null) !== stableKey(intent.route)) throw new ArgumentSourceFailure('stale', 'route');
  if (kind !== intent.kind) throw new ArgumentSourceFailure('stale', 'task-kind');
  const owners = prepareArgumentOwners(
    kind,
    input,
    operation,
    intent.owner,
    intent.goal,
    intent.profile === LEGACY_ARGUMENT_PROFILE,
    actualBinding(intent.nodes[intent.root.producer].binding),
  ).filter(
    (p) =>
      stableKey(p.descriptor) === stableKey(intent.owner) &&
      stableKey(p.context) === stableKey(intent.context) &&
      stableKey(lineOrderFree(p.goal)) === stableKey(lineOrderFree(intent.goal)),
  );
  if (owners.length !== 1) throw new ArgumentSourceFailure('unsupported', owners.length ? 'ambiguous-owner' : 'owner-unavailable');
  return owners[0];
}
function actualBinding(binding: StoredBinding): RuleBinding {
  return restoredChoice<RuleBinding>(binding);
}
function storedBinding(binding: RuleBinding): StoredBinding {
  const result = storedChoice(binding);
  if (!validStoredBindingV2(result)) throw new ArgumentSourceFailure('unsupported', `binding-language:${binding.kind}`);
  return result;
}
function checkedCandidate(
  owner: PreparedArgumentOwner,
  intent: ArgumentChoices,
  operation: ArgumentOperation,
  applicationLimit: number,
): ReplayedProof {
  const { snapshot, rules, context, goalPolicy } = owner;
  if (context.curriculum && !owner.descriptor.requiredChapters.every((chapter) => context.curriculum!.chapters.includes(chapter)))
    throw new ArgumentSourceFailure('invalid', 'required-chapters');
  if (!owner.authority.validate(snapshot)) throw new ArgumentSourceFailure('invalid', 'source-authority');
  const registry = new Map(rules.map((r) => [r.id, r]));
  if (registry.size !== rules.length) throw new ArgumentSourceFailure('invalid', 'duplicate-rule');
  const applications: Application[] = [];
  const store: Record<string, Application> = {};
  for (const node of intent.nodes) {
    if (node.rule === 'angle.dihedral-half-plane' && node.revision === 1)
      throw new ArgumentSourceFailure('unsupported', 'half-plane-membership-required');
    const rule = registry.get(node.rule);
    const apothemUpgrade = node.rule === 'pyramid.stated-apothem' && node.revision === 1 && rule?.revision === 2;
    const bimedianUpgrade = node.rule === 'section.parallelogram-bimedian' && node.revision === 1 && rule?.revision === 2;
    if (!rule || (rule.revision !== node.revision && !apothemUpgrade && !bimedianUpgrade))
      throw new ArgumentSourceFailure('unsupported', 'rule-unavailable');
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
    // Each known historical change appends one specific relation to its unchanged
    // port. Recheck the exact complete new bundle; never accept arbitrary prefixes.
    if (
      apothemUpgrade &&
      (binding.kind !== 'pyramid.stated-apothem' ||
        checked.outputs.length !== 2 ||
        checked.outputs[0].kind !== 'length-sq' ||
        checked.outputs[1].kind !== 'orthogonal-directions' ||
        factKey(checked.outputs[1]) !==
          factKey({ kind: 'orthogonal-directions', first: [binding.apex, binding.midpoint], second: binding.side }) ||
        checked.introduces.length !== 0 ||
        node.outputs.length !== 1)
    )
      throw new ArgumentSourceFailure('invalid', 'output-bundle');
    if (
      bimedianUpgrade &&
      (binding.kind !== 'section.parallelogram-bimedian' ||
        checked.outputs.length !== 2 ||
        checked.outputs[0].kind !== 'division' ||
        factKey(checked.outputs[0]) !==
          factKey({ kind: 'division', point: binding.centre, a: binding.first, b: binding.second, t: parseExact('1/2') }) ||
        checked.outputs[1].kind !== 'on-line' ||
        factKey(checked.outputs[1]) !== factKey({ kind: 'on-line', point: binding.second, line: [binding.first, binding.centre] }) ||
        checked.introduces.length !== 0 ||
        node.outputs.length !== 1)
    )
      throw new ArgumentSourceFailure('invalid', 'output-bundle');
    const storedRoles = apothemUpgrade || bimedianUpgrade ? [outputRole(checked.outputs[0])] : checked.outputs.map(outputRole);
    if (stableKey(storedRoles) !== stableKey(node.outputs) || stableKey(checked.introduces) !== stableKey(node.introduces))
      throw new ArgumentSourceFailure('invalid', 'output-bundle');
    const payload = immutable({ snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises, ...checked });
    const app = immutable({ ...payload, id: applicationId(payload) });
    if (store[app.id]) throw new ArgumentSourceFailure('invalid', 'duplicate-application');
    store[app.id] = app;
    applications.push(app);
  }
  const rootApp = applications[intent.root.producer],
    rootClaim = rootApp?.outputs[intent.root.output];
  // The asked quantity, not the vertex order a rule happened to print it in: a tetrahedron's volume has no first vertex.
  if (!rootClaim || valueFreeKey(lineOrderFree(rootClaim)) !== valueFreeKey(lineOrderFree(owner.goal as Claim)))
    throw new ArgumentSourceFailure('invalid', 'goal');
  if (
    intent.profile === LEGACY_ARGUMENT_PROFILE &&
    intent.kind !== 'angle-planes' &&
    (!('value' in rootClaim) || typeof rootClaim.value !== 'object' || !('terms' in rootClaim.value) || radSign(rootClaim.value) <= 0)
  )
    throw new ArgumentSourceFailure('invalid', 'positive-quantity');
  const candidate = {
    root: { app: rootApp.id, output: intent.root.output, fact: factKey(rootClaim) },
    applications: applications.map((a) => a.id),
  };
  let last = 0;
  const replayed = replayAcyclicProgram(
    snapshot,
    candidate,
    immutable(store),
    rules,
    {
      applications: applicationLimit,
      facts: 2048,
      depth: 32,
      auxiliaries: 4,
      ...owner.replayLimits,
      replayOperations: Math.min(1_000_000, operation.remaining('replayOperations')),
    },
    owner.authority,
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
  // Replay validates the complete program; retain its stored topological order for
  // presentation, since snapshot-bound application hashes can reorder siblings.
  const selected = { ...replayed.proof, applications };
  const proof = immutable({ ...selected, quality: checkedProofQuality(snapshot, selected, rules) });
  return proof;
}
function selectedTraceRoute(owner: PreparedArgumentOwner, proof: ReplayedProof, intent: ArgumentChoices) {
  const stored = intent.selectedRoute;
  if (!stored) return undefined;
  if (intent.owner.family !== 'section') return traceMeasureRoute(owner.snapshot, proof, stored);
  if (intent.route && routeKey(intent.route) !== routeKey(stored)) return undefined;
  const selected = checkedSectionTraceRoute(owner.snapshot, proof);
  if (!selected.ok || routeKey(selected.route) !== routeKey(stored)) return undefined;
  return { route: selected.route, routeLabel: selected.routeLabel };
}

function publish(
  owner: PreparedArgumentOwner,
  intent: ArgumentChoices,
  input: SolveInput,
  operation: ArgumentOperation,
  stored: StoredArgumentIntent = intent,
): ArgumentPublication {
  const checkedTraceSection =
    stored.profile === TRACE_SECTION_ARGUMENT_PROFILE && owner.descriptor.family === 'section' && owner.context.method === 'traces';
  const applicationLimit = checkedTraceSection ? TRACE_SECTION_SELECTOR_NODES : 128;
  const proof = checkedCandidate(owner, intent, operation, applicationLimit);
  operation.charge('publications');
  if (new Set((intent.owner.names ?? []).map(({ name }) => plainName(name))).size !== (intent.owner.names?.length ?? 0))
    throw new ArgumentSourceFailure('invalid', 'conflicting-selected-aliases');
  const reserved = new Set(
    [
      ...owner.snapshot.reservedNames,
      ...Object.values(owner.snapshot.points)
        .filter((point) => point.origin === 'given')
        .flatMap((point) => (point.name ? [point.name] : [])),
    ].map(plainName),
  );
  const displayPins =
    intent.profile === ARGUMENT_PROFILE ? intent.owner.names?.filter(({ name }) => !reserved.has(plainName(name))) : intent.owner.names;
  const printed = withRenderNamePins(
    intent.owner.names ? { points: Object.fromEntries((displayPins ?? []).map(({ point, name }) => [point, name])) } : undefined,
    () => {
      const plan = buildPublicationRenderPlan(owner.snapshot, proof, owner.rules, owner.renderPolicy);
      return owner.publish(proof, plan);
    },
  );
  const route = selectedTraceRoute(owner, proof, intent);
  if (intent.selectedRoute && !route) throw new ArgumentSourceFailure('invalid', 'selected-trace-route');
  const routed = route
    ? {
        ...printed.solution,
        ...route,
        ...(intent.route && stableKey(intent.route) !== stableKey(route.route) ? { routeFallback: true as const } : {}),
      }
    : printed.solution;
  const raw =
    (intent.kind === 'solid-volume' || intent.kind === 'solid-surface-area') && intent.owner.family === 'solid'
      ? publicSolidAnswer(intent.kind, routed, proof)
      : routed;
  const solution = presentPublicSolution(intent.kind, input, raw, true, true);
  const diagnostics = retainedEvidence(proof, printed.rendered, owner.snapshot, printed.derivation);
  const derivation = auditPublishedSolution(solution, diagnostics);
  if (intent.profile === ARGUMENT_PROFILE && derivation.semantics.contract !== 'semantic-explanation-v1')
    throw new ArgumentSourceFailure('unsupported', 'semantic-publication-unavailable');
  const root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
  if (
    intent.profile === LEGACY_ARGUMENT_PROFILE &&
    intent.kind !== 'angle-planes' &&
    (!('value' in root) ||
      typeof root.value !== 'object' ||
      !('terms' in root.value) ||
      raw.answerTex !== `${intent.kind === 'solid-volume' ? 'V' : 'd'} = ${lengthAnswer(rootValue(root.value))}`)
  )
    throw new ArgumentSourceFailure('invalid', 'quantity-scale');
  return {
    status: 'published',
    solution,
    diagnostics: { ...diagnostics, derivation },
    intent: stored,
    argumentIdentity: argumentIntentIdentity(stored),
    optimization: 'not-requested',
    usage: operation.usage(),
  };
}
/** Same exact mathematical source only; current names and language are selected at publication. */
export function reconstructArgument(kind: ArgumentKind, input: SolveInput, value: unknown, operation: ArgumentOperation): ArgumentResult {
  try {
    requireArgumentOperation(operation);
    const stored = decode(value, operation);
    const intent = expandTraceSectionIntent(stored),
      owner = locate(kind, input, intent, operation);
    // The fingerprint of a goal written in the stored line order is the stored one: `locate` has shown the goals are one.
    if (
      mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal) !== intent.sourceFingerprint &&
      mathematicalSourceFingerprint(owner.snapshot, owner.context, intent.goal) !== intent.sourceFingerprint
    )
      throw new ArgumentSourceFailure('stale', 'source-fingerprint');
    return publish(owner, intent, input, operation, stored);
  } catch (error) {
    return failure(error, operation);
  }
}
/**
 * The solution as capture compares it: the selected route's text and numbers exactly, the drawing up to its order.
 * A drawing lists its segments in the order of the proof's applications, whose ties are broken by snapshot-bound ids,
 * and a flat view passes through whichever point of its plane comes first; neither is part of the argument.
 */
function selectedSolution(solution: Solution) {
  const { routes: _availability, ...selected } = solution;
  return {
    ...selected,
    steps: selected.steps.map((step) => ({
      ...step,
      cues: step.cues.map((cue) => stableKey(cue)).sort(),
      ...(step.view?.trueShape ? { view: { ...step.view, plane: { name: step.view.plane.name, short: step.view.plane.short } } } : {}),
    })),
  };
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
    const family = argumentFamily(kind, input);
    const argument =
      family === 'angle' ||
      family === 'point-plane' ||
      family === 'point-line' ||
      family === 'skew' ||
      family === 'position' ||
      family === 'perpendicular'
        ? input.method === 'volume'
          ? 'volume'
          : 'geometry'
        : kind;
    const requested = selectedArgumentOwner(
      snapshot,
      proof,
      family,
      semanticArgumentOwner(kind, input),
      argument,
      published.diagnostics.names,
    );
    const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
    if (!root) throw new ArgumentSourceFailure('invalid', 'published-root');
    const owners = prepareArgumentOwners(
      kind,
      input,
      operation,
      requested,
      outputRole(root),
      false,
      proof.applications.find((app) => app.id === proof.root.app)!.binding,
    ).filter((p) => stableKey(p.context) === stableKey(proof.context));
    if (owners.length !== 1) throw new ArgumentSourceFailure('unsupported', owners.length ? 'ambiguous-owner' : 'owner-unavailable');
    const owner = owners[0];
    // Keep the checked producer order of the selected root closure: independent
    // siblings can determine the displayed order of exact arithmetic operands.
    const applications: Application[] = [];
    {
      const archive = new Map(proof.applications.map((app) => [app.id, app]));
      const visited = new Set<string>();
      const append = (id: string) => {
        if (visited.has(id)) return;
        const app = archive.get(id);
        if (!app) throw new ArgumentSourceFailure('invalid', 'foreign-producer');
        visited.add(id);
        app.premises.forEach((premise) => append(premise.app));
      };
      append(proof.root.app);
      applications.push(...proof.applications.filter((app) => visited.has(app.id)));
    }
    const indices = new Map(applications.map((a, i) => [a.id, i]));
    if (indices.size !== proof.applications.length) throw new ArgumentSourceFailure('invalid', 'duplicate-application');
    const port = (ref: ReplayedProof['root']) => {
      const producer = indices.get(ref.app);
      if (producer === undefined) throw new ArgumentSourceFailure('invalid', 'foreign-producer');
      const claim = applications[producer]?.outputs[ref.output];
      if (!claim || factKey(claim) !== ref.fact) throw new ArgumentSourceFailure('invalid', 'foreign-output');
      return { producer, output: ref.output };
    };
    const nodes: ArgumentNode[] = applications.map((a) => ({
      rule: a.rule as StoredBinding['kind'],
      revision: a.revision,
      binding: storedBinding(a.binding),
      premises: a.premises.map(port),
      outputs: a.outputs.map(outputRole),
      introduces: [...a.introduces],
    }));
    const intent = decode(
      encodeTraceSectionIntent({
        profile: ARGUMENT_PROFILE,
        kind,
        context: proof.context,
        route: input.route ?? null,
        ...((family === 'trace-measure' || (family === 'section' && proof.context.method === 'traces')) && published.solution.route
          ? { selectedRoute: published.solution.route }
          : {}),
        sourceFingerprint: mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal),
        owner: owner.descriptor,
        nodes,
        root: port(proof.root),
        goal: owner.goal,
      }),
      operation,
    );
    const publication = publish(owner, expandTraceSectionIntent(intent), input, operation, intent);
    // Capture accepts the displayed argument, not just a same-shaped theorem graph supplied by a caller.
    if (
      proofSemanticSignature(publication.diagnostics.proof) !== proofSemanticSignature(proof) ||
      stableKey(selectedSolution(publication.solution)) !== stableKey(selectedSolution(published.solution))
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
    const stored = decode(value, operation);
    const intent = expandTraceSectionIntent(stored),
      owner = locate(kind, input, intent, operation);
    const refreshed = decode(
      { ...stored, sourceFingerprint: mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal) },
      operation,
    );
    return publish(owner, expandTraceSectionIntent(refreshed), input, operation, refreshed);
  } catch (error) {
    return failure(error, operation);
  }
}
