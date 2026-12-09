/** The retained frame describes exact chosen objects and source roles, independently of a discovery plan. */
import { immutable, stableKey } from '../claim/identity';
import { bindingPoints } from '../claim/replay';
import { planeDependencies } from '../claim/planes';
import { claimPoints, definitionParents } from '../claim/truth';
import type { Claim, ClaimPattern, ProofContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { validOutputRoleV2, validStoredDefinitionV2 } from './codec';
import { ArgumentSourceFailure, storedChoice } from './choices';
import type { ArgumentFamily, ArgumentOwner, OutputRole, StoredDefinition } from './types';

export function outputRole(claim: Claim | ClaimPattern): OutputRole {
  const {
    value: _value,
    t: _t,
    scale: _scale,
    terms: _terms,
    ...role
  } = claim as Claim & { readonly value?: unknown; readonly t?: unknown; readonly scale?: unknown; readonly terms?: unknown };
  if (!validOutputRoleV2(role)) throw new ArgumentSourceFailure('unsupported', `output-language:${claim.kind}`);
  return role as OutputRole;
}
function storedDefinition(definition: ProofSnapshot['points'][string]['definition']): StoredDefinition {
  const stored = storedChoice(definition);
  if (!validStoredDefinitionV2(stored)) throw new ArgumentSourceFailure('unsupported', `definition-language:${definition.kind}`);
  return stored;
}
export function ownerDescriptor(
  snapshot: ProofSnapshot,
  family: ArgumentFamily,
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
        const record = snapshot.planes[id];
        return 'triple' in record ? { id, triple: record.triple } : { id, definition: record };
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
    ...(snapshot.section ? { section: { goalCorners: snapshot.section.goalCorners } } : {}),
  });
}
/** Labels, reserved display names and view traversal are outside the mathematical source. */
export function mathematicalSourceFingerprint(snapshot: ProofSnapshot, context: ProofContext, goal: OutputRole): string {
  const text = stableKey({
    figure: snapshot.figure,
    points: Object.fromEntries(
      Object.entries(snapshot.points).map(([id, record]) => [id, { origin: record.origin, definition: record.definition }]),
    ),
    planes: Object.fromEntries(
      Object.entries(snapshot.planes).map(([id, record]) => [id, 'triple' in record ? { triple: record.triple } : record]),
    ),
    sources: snapshot.sources,
    selected: snapshot.admission?.selected,
    section: snapshot.section,
    context,
    goal,
  });
  let first = 2166136261,
    second = 2246822519;
  for (let index = 0; index < text.length; index++) {
    first = Math.imul(first ^ text.charCodeAt(index), 16777619);
    second = Math.imul(second ^ text.charCodeAt(index), 3266489917);
  }
  return `as1:${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
}

/** Preserve only the complete selected producer closure, including unconsumed cooutput dependencies. */
export function selectedArgumentOwner(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  family: ArgumentFamily,
  owner: string,
  argument: string,
  names: Readonly<Record<string, string>> = {},
): ArgumentOwner {
  const used = new Set(proof.applications.flatMap((app) => app.introduces));
  const referenced = new Set(
    proof.applications.flatMap((app) => [
      ...bindingPoints(snapshot, app.binding),
      ...app.outputs.flatMap((claim) => claimPoints(snapshot, claim)),
    ]),
  );
  const given = new Set(snapshot.admission?.initialSelected ?? snapshot.admission?.selected ?? []);
  function visit(point: string) {
    const record = snapshot.points[point];
    if (!record) throw new ArgumentSourceFailure('invalid', 'missing-selected-definition');
    for (const parent of definitionParents(record.definition)) {
      const target = snapshot.points[parent]?.origin === 'auxiliary' ? used : given;
      if (!target.has(parent)) {
        target.add(parent);
        visit(parent);
      }
    }
  }
  for (const point of referenced) if (snapshot.points[point]?.origin === 'given') given.add(point);
  for (const point of [...used, ...given]) visit(point);
  const retainedPoints = new Set([...given, ...used]);
  // A resident search can declare planes through unused auxiliary candidates.
  // The saved whole proof owns only planes closed over its retained point frame.
  const planes = Object.fromEntries(
    Object.entries(snapshot.planes).filter(([id]) => planeDependencies(snapshot, id).every((point) => retainedPoints.has(point))),
  );
  const restricted = snapshot.admission
    ? createFigureSnapshot(
        snapshot.admission.scene,
        [...given],
        planes,
        Object.fromEntries([...used].map((id) => [id, snapshot.points[id]])),
        'definition-arena-v1',
        snapshot.admission.scope,
      )
    : null;
  if (!restricted) throw new ArgumentSourceFailure('invalid', 'selected-source-closure');
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  const section =
    snapshot.section && root && (root.kind === 'section-area-sq' || root.kind === 'section-kind')
      ? { ...snapshot.section, goalCorners: snapshot.section.goalCorners.filter((corner) => root.cycle.includes(corner.point)) }
      : snapshot.section;
  return {
    ...ownerDescriptor(
      { ...restricted, ...(section ? { section } : {}) },
      family,
      owner,
      argument,
      proof.context.method === 'volume' || ['solid-volume', 'volume-ratio', 'tetrahedron-volume'].includes(argument),
    ),
    names: [...used].sort().map((point) => ({ point, name: names[point] ?? snapshot.points[point].preferredName ?? 'P' })),
  };
}
