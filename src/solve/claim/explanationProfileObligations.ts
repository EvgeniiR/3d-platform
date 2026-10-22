/**
 * One bounded opt-in school display grammar. Obligations come from retained root/premise
 * evidence, never from a renderer's coverage declaration. Mathematical replay stays separate.
 */
import { plainName } from '../../math/format';
import { radAsRat } from '../../math/rad';
import { factKey, immutable, stableKey } from './identity';
import { claimPoints } from './truth';
import type { Claim, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof } from './types';
import type { SchoolExplanationObligation, SchoolExplanationProfileId, SchoolExplanationRule } from './schoolPresentationTypes';

export const EXPLANATION_PROFILE = 'perpendicular-distance-pythagoras-v1' as const;
/** These are admission bounds, not evidence of exhaustive proof search or teacher approval. */
export const EXPLANATION_PROFILE_SPEC = immutable({
  id: EXPLANATION_PROFILE,
  compositions: ['box-pythagoras', 'six-edge-tetrahedron-perpendicular-distance'],
  grouping: 'one-whole-application-per-stage',
  orientation: 'both-endpoint-orders-and-both-criterion-direction-orders',
  names: 'distinct-Latin-capitals-with-at-most-one-digit',
  constructors: 'original-native-box-or-six-edge-tetrahedron-vertices-only',
  scalar: 'positive-integer-squared-lengths-up-to-9999',
  maxApplications: 32,
  maxRows: 9,
  maxRowCharacters: 180,
  publication: 'independent-final-artifact-check-required',
  totality: 'not-claimed',
  ruleLimits: {
    'source.admit': 5,
    'definition.box': 1,
    'incidence.definition': 5,
    'incidence.line-in-plane': 2,
    'perpendicular.two-directions': 1,
    'metric.pythagoras': 1,
    'metric.pythagoras-converse': 2,
    'distance.perpendicular': 1,
  } satisfies Record<SchoolExplanationRule, number>,
});

function requireProfile(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(`Explanation profile: ${message}`);
}
const key = (ref: EvidenceRef) => stableKey(ref);

function claimObjects(claim: Claim): { segments: readonly LineRef[]; planes: readonly string[] } {
  switch (claim.kind) {
    case 'length-sq':
      return { segments: [claim.segment], planes: [] };
    case 'orthogonal-directions':
      return { segments: [claim.first, claim.second], planes: [] };
    case 'on-line':
      return { segments: [claim.line], planes: [] };
    case 'in-plane':
      return { segments: [], planes: [claim.plane] };
    case 'line-in-plane':
    case 'line-perp-plane':
      return { segments: [claim.line], planes: [claim.plane] };
    case 'distance-sq':
      return { segments: [], planes: [claim.plane] };
    default:
      throw Error(`Explanation profile: unsupported consumed predicate ${claim.kind}`);
  }
}

export function deriveExplanationProfileObligations(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  profile: SchoolExplanationProfileId,
): ReadonlyMap<string, SchoolExplanationObligation> {
  requireProfile(profile === EXPLANATION_PROFILE, 'unknown profile');
  requireProfile(proof.context.method === 'synthetic', 'school synthetic method required');
  requireProfile(
    snapshot.admission && (snapshot.figure?.kind === 'box' || snapshot.figure?.kind === 'six-edge-tetrahedron') && !snapshot.section,
    'original box or six-edge tetrahedron source required',
  );
  requireProfile(proof.applications.length <= EXPLANATION_PROFILE_SPEC.maxApplications, 'application envelope exceeded');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const resolve = (ref: EvidenceRef): Claim => {
    const claim = archive.get(ref.app)?.outputs[ref.output];
    requireProfile(claim && Number.isSafeInteger(ref.output) && ref.output >= 0 && factKey(claim) === ref.fact, 'foreign evidence');
    return claim;
  };
  const root = resolve(proof.root);
  requireProfile(root.kind === 'distance-sq' || root.kind === 'length-sq', 'unsupported episode root');
  const counts = new Map<string, number>();
  for (const app of proof.applications) {
    requireProfile(Object.hasOwn(EXPLANATION_PROFILE_SPEC.ruleLimits, app.rule), `unsupported rule ${app.rule}`);
    const count = (counts.get(app.rule) ?? 0) + 1;
    counts.set(app.rule, count);
    requireProfile(count <= EXPLANATION_PROFILE_SPEC.ruleLimits[app.rule as SchoolExplanationRule], `rule envelope exceeded: ${app.rule}`);
    requireProfile(!app.introduces.length, 'constructed points are outside this profile');
  }
  const rootApp = archive.get(proof.root.app)!;
  if (root.kind === 'distance-sq') {
    requireProfile(
      rootApp.rule === 'distance.perpendicular' && counts.get('perpendicular.two-directions') === 1,
      'distance requires its two-direction criterion',
    );
    const normal = archive.get(rootApp.premises[1]?.app);
    requireProfile(normal?.rule === 'perpendicular.two-directions', 'distance must consume the criterion conclusion');
    requireProfile(
      normal.premises.slice(2, 4).every((ref) => archive.get(ref.app)?.rule === 'incidence.line-in-plane'),
      'criterion requires both line-containment derivations',
    );
    requireProfile(
      snapshot.figure?.kind === 'six-edge-tetrahedron' &&
        counts.get('metric.pythagoras-converse') === 2 &&
        !counts.has('metric.pythagoras') &&
        !counts.has('definition.box'),
      'distance composition requires two converse-Pythagoras witnesses on a six-edge tetrahedron',
    );
    requireProfile(
      normal.premises.slice(0, 2).every((ref) => archive.get(ref.app)?.rule === 'metric.pythagoras-converse'),
      'criterion requires both checked converse-Pythagoras conclusions',
    );
    requireProfile(archive.get(rootApp.premises[2]?.app)?.rule === 'source.admit', 'distance uses an original stated perpendicular length');
  } else {
    requireProfile(
      snapshot.figure?.kind === 'box' &&
        rootApp.rule === 'metric.pythagoras' &&
        [...counts.keys()].every((rule) => ['source.admit', 'definition.box', 'metric.pythagoras'].includes(rule)),
      'scalar composition requires a box Pythagorean root',
    );
  }
  const required = new Map<string, EvidenceRef>([[key(proof.root), proof.root]]);
  for (const app of proof.applications) for (const premise of app.premises) required.set(key(premise), premise);
  const native = new Set(
    snapshot.figure!.kind === 'box'
      ? [...snapshot.figure.bottom, ...snapshot.figure.top]
      : snapshot.figure!.kind === 'six-edge-tetrahedron'
        ? snapshot.figure.vertices
        : [],
  );
  requireProfile(
    Object.keys(snapshot.points).length === native.size && Object.keys(snapshot.points).every((point) => native.has(point)),
    'non-native given or constructed points are outside this profile',
  );
  const names = new Map<string, string>();
  for (const point of native) {
    const record = snapshot.points[point];
    const label = record?.name && plainName(record.name);
    requireProfile(record?.origin === 'given' && record.definition.kind === 'fixed', 'only original native vertices are admitted');
    requireProfile(label && /^[A-Z][0-9]?$/.test(label), 'point name is outside the finite naming grammar');
    requireProfile(!names.has(label), 'ambiguous authored name');
    names.set(label, point);
  }
  // The independent text reader resolves each used plane against the entire registry.
  const planeLabelCounts = new Map<string, number>();
  for (const plane of Object.values(snapshot.planes))
    if ('triple' in plane) {
      const label = stableKey(plane.displayOrder ?? plane.triple);
      planeLabelCounts.set(label, (planeLabelCounts.get(label) ?? 0) + 1);
    }
  const result = new Map<string, SchoolExplanationObligation>();
  for (const app of proof.applications) {
    const conclusions = [...required.values()].filter((ref) => ref.app === app.id).sort((a, b) => a.output - b.output);
    requireProfile(conclusions.length > 0 && conclusions.length <= 6, 'consumed output envelope exceeded');
    requireProfile(
      app.rule !== 'source.admit' || conclusions.every((ref) => resolve(ref).kind === 'length-sq'),
      'only original stated lengths are source leaves',
    );
    const refs = [...app.premises, ...conclusions];
    const claims = refs.map(resolve);
    const objects = claims.map(claimObjects);
    const segments = new Map(objects.flatMap((object) => object.segments).map((line) => [stableKey([...line].sort()), line]));
    const planes = [...new Set(objects.flatMap((object) => object.planes))].sort();
    for (const plane of planes) {
      const record = snapshot.planes[plane];
      requireProfile(record && 'triple' in record, 'only planes through three native vertices are admitted');
      requireProfile(planeLabelCounts.get(stableKey(record.displayOrder ?? record.triple)) === 1, 'ambiguous printed plane label');
    }
    const points = [...new Set(claims.flatMap((claim) => claimPoints(snapshot, claim)))].sort();
    for (const point of points) {
      const record = snapshot.points[point];
      const label = record?.name && plainName(record.name);
      requireProfile(
        native.has(point) && record?.origin === 'given' && record.definition.kind === 'fixed',
        'only original native vertices are admitted',
      );
      requireProfile(label && /^[A-Z][0-9]?$/.test(label), 'point name is outside the finite naming grammar');
      requireProfile(!names.has(label) || names.get(label) === point, 'ambiguous authored name');
      names.set(label, point);
    }
    for (const claim of claims)
      if (claim.kind === 'length-sq' || claim.kind === 'distance-sq') {
        const scalar = radAsRat(claim.value);
        requireProfile(
          scalar && scalar.d === 1n && scalar.n > 0n && scalar.n <= 9999n,
          'scalar is outside the positive integer-square envelope',
        );
      }
    const b = app.binding;
    if (b.kind === 'distance.perpendicular') segments.set(stableKey([b.point, b.foot].sort()), [b.point, b.foot]);
    if (b.kind === 'metric.pythagoras' || b.kind === 'metric.pythagoras-converse')
      for (const line of [
        [b.at, b.a],
        [b.at, b.b],
        [b.a, b.b],
      ] as const)
        segments.set(stableKey([...line].sort()), line);
    result.set(
      app.id,
      immutable({
        profile,
        roles: app.binding as SchoolExplanationObligation['roles'],
        conclusions,
        premises: app.premises,
        definitions: points.map((point) => ({ point, definition: snapshot.points[point].definition })),
        scalars: refs
          .filter((ref) => ['length-sq', 'distance-sq'].includes(resolve(ref).kind))
          .map((ref) => ({ kind: 'claim-scalar' as const, ref, field: 'value' as const })),
        witnesses: { points, segments: [...segments.values()], planes },
      }),
    );
  }
  return result;
}
