/** Fresh family ownership and source compatibility; no stored record can supply a snapshot. */
import { immutable, stableKey } from '../claim/identity';
import type {
  Claim,
  GoalProofPolicy,
  ProofContext,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleRegistry,
} from '../claim/types';
import { scopeRefusal } from '../methodScope';
import { preparePointPlane } from '../pointPlane/prepare';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { publishPointPlaneArgument } from '../pointPlane/publish';
import { POINT_PLANE_RENDER_POLICY } from '../pointPlane/templates';
import { DISTANCE_RENDER_POLICY } from '../templates/distanceMath';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { prepareSolid } from '../solids/prepare';
import { solidGoalPolicy } from '../solids/solve';
import { publishSolidArgument } from '../solids/publish';
import { createSolidRenderPolicy } from '../solids/renderPolicy';
import { SOLID_RULES } from '../solids/registry';
import type { Solution, SolveInput } from '../types';
import type { PresentationRecord } from '../claim/presentationFinalize';
import { validOutputRole, validStoredDefinition } from './codec';
import { requireArgumentOperation, type ArgumentOperation } from './operation';
import type { ArgumentKind, ArgumentOwner, ExactLiteral, OutputRole, StoredDefinition } from './types';
import type { Rad } from '../../math/rad';

export class ArgumentSourceFailure extends Error {
  constructor(
    readonly status: 'unsupported' | 'invalid' | 'stale' | 'capacity' | 'inconclusive',
    reason: string,
  ) {
    super(reason);
  }
}
export function exactLiteral(value: Rad): ExactLiteral {
  return { terms: value.terms.map((t) => ({ r: String(t.r), n: String(t.c.n), d: String(t.c.d) })) };
}
export function literalValue(value: ExactLiteral): Rad {
  return immutable({ terms: value.terms.map((t) => ({ r: BigInt(t.r), c: { n: BigInt(t.n), d: BigInt(t.d) } })) });
}
export function outputRole(claim: Claim): OutputRole {
  const { value: _value, t: _t, ...role } = claim as Claim & { readonly value?: unknown; readonly t?: unknown };
  if (!validOutputRole(role)) throw new ArgumentSourceFailure('unsupported', `output-language:${claim.kind}`);
  return role as OutputRole;
}
function storedDefinition(definition: ProofSnapshot['points'][string]['definition']): StoredDefinition {
  const stored = definition.kind === 'division' ? { ...definition, t: exactLiteral(definition.t) } : definition;
  if (!validStoredDefinition(stored)) throw new ArgumentSourceFailure('unsupported', `definition-language:${definition.kind}`);
  return stored as StoredDefinition;
}
function ownerDescriptor(
  snapshot: ProofSnapshot,
  family: ArgumentOwner['family'],
  plan: string,
  argument: string,
  volume: boolean,
): ArgumentOwner {
  return immutable({
    family,
    plan,
    argument,
    requiredChapters: volume ? ['volumes' as const] : [],
    points: Object.keys(snapshot.points)
      .filter((id) => snapshot.points[id].origin === 'given')
      .sort(),
    givenDefinitions: Object.keys(snapshot.points)
      .filter((id) => snapshot.points[id].origin === 'given' && snapshot.points[id].definition.kind !== 'fixed')
      .sort()
      .map((id) => ({ id, definition: storedDefinition(snapshot.points[id].definition) })),
    auxiliaries: Object.keys(snapshot.points)
      .filter((id) => snapshot.points[id].origin === 'auxiliary')
      .sort()
      .map((id) => ({ id, definition: storedDefinition(snapshot.points[id].definition) })),
    planes: Object.keys(snapshot.planes)
      .sort()
      .map((id) => {
        const plane = snapshot.planes[id];
        if (!('triple' in plane)) throw new ArgumentSourceFailure('unsupported', 'plane-language');
        return { id, triple: plane.triple };
      }),
    sources: Object.keys(snapshot.sources)
      .sort()
      .map((id) => {
        const source = snapshot.sources[id],
          origin = source.origin;
        return {
          id,
          role: outputRole(source.claim),
          origin: `${origin.kind}:${origin.kind === 'template' ? origin.clause : origin.kind === 'point-definition' ? origin.point : origin.plane}`,
        };
      }),
  });
}
/** Names and presentation order never affect mathematical compatibility. Numeric givens do. */
export function mathematicalSourceFingerprint(snapshot: ProofSnapshot, context: ProofContext, goal: OutputRole): string {
  return digest({
    figure: snapshot.figure,
    points: Object.fromEntries(Object.entries(snapshot.points).map(([id, p]) => [id, { origin: p.origin, definition: p.definition }])),
    planes: Object.fromEntries(Object.entries(snapshot.planes).map(([id, p]) => [id, 'triple' in p ? { triple: p.triple } : p])),
    sources: snapshot.sources,
    selected: snapshot.admission?.selected,
    context,
    goal,
  });
}
function digest(value: unknown): string {
  const text = stableKey(value);
  let a = 2166136261,
    b = 2246822519;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b ^ text.charCodeAt(i), 3266489917);
  }
  return `as1:${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}
export interface PreparedArgumentOwner {
  readonly descriptor: ArgumentOwner;
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly goal: OutputRole;
  readonly goalPolicy: GoalProofPolicy;
  readonly rules: RuleRegistry;
  readonly renderPolicy: RenderPolicy;
  publish(
    proof: ReplayedProof,
    plan: RenderPlan,
  ): { readonly solution: Solution; readonly rendered: import('../claim/types').RenderedProof; readonly derivation: PresentationRecord };
}
/** Unsupported alternative owners do not prevent capturing an admitted owner. */
export function prepareArgumentOwners(
  kind: ArgumentKind,
  input: SolveInput,
  operation: ArgumentOperation,
): readonly PreparedArgumentOwner[] {
  requireArgumentOperation(operation);
  if (scopeRefusal(kind, input) !== null) throw new ArgumentSourceFailure('unsupported', 'public-method-scope');
  operation.charge('preparations');
  const result: PreparedArgumentOwner[] = [];
  const add = (snapshot: ProofSnapshot, make: () => PreparedArgumentOwner) => {
    operation.charge('preparedBytes', new TextEncoder().encode(stableKey(snapshot)).length);
    try {
      result.push(make());
    } catch (error) {
      if (!(error instanceof ArgumentSourceFailure) || error.status !== 'unsupported') throw error;
    }
  };
  if (kind === 'distance-point-plane') {
    const task = preparePointPlane(input);
    if (task.status !== 'ready')
      throw new ArgumentSourceFailure(task.status === 'invalid-input' ? 'invalid' : 'unsupported', `preparation:${task.reason}`);
    for (const p of task.plans)
      add(p.snapshot, () => ({
        descriptor: ownerDescriptor(p.snapshot, 'point-plane', p.recipe?.id ?? p.argumentPlan, p.argumentPlan, p.argumentPlan === 'volume'),
        snapshot: p.snapshot,
        context: p.context,
        goal: { kind: 'distance-sq', point: p.roles.target, plane: p.roles.targetPlane },
        goalPolicy: pointPlaneMethodPolicy(p.snapshot, { point: p.roles.target, plane: p.roles.targetPlane }, p.argumentPlan),
        rules: POINT_PLANE_RULES,
        renderPolicy: p.recipe ? DISTANCE_RENDER_POLICY : POINT_PLANE_RENDER_POLICY,
        publish: (proof, plan) => publishPointPlaneArgument(p, proof, POINT_PLANE_RULES, plan),
      }));
  } else {
    const task = prepareSolid(kind, input);
    if (task.status !== 'ready')
      throw new ArgumentSourceFailure(task.status === 'invalid-input' ? 'invalid' : 'unsupported', `preparation:${task.reason}`);
    const policy = createSolidRenderPolicy(task.plans.map((p) => p.snapshot));
    for (const p of task.plans)
      add(p.snapshot, () => ({
        descriptor: ownerDescriptor(p.snapshot, 'solid', p.recipe.id, p.recipe.argument, true),
        snapshot: p.snapshot,
        context: task.context,
        goal: { kind: 'solid-volume-sq', vertices: task.question.vertices },
        goalPolicy: solidGoalPolicy(p.snapshot, task.question),
        rules: SOLID_RULES,
        renderPolicy: policy,
        publish: (proof, plan) => publishSolidArgument(p.snapshot, proof, SOLID_RULES, task.question, policy, plan),
      }));
  }
  if (!result.length) throw new ArgumentSourceFailure('unsupported', 'owner-language');
  return result;
}
