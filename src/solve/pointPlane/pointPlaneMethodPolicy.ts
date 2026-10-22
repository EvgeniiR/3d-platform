import { figureCapabilities } from '../rules/figureCapabilities';
import { planeTriple, planeAnchors, planeDependencies } from '../claim/planes';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Application, Claim, EvidenceRef, GoalProofPolicy, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { RAD_ONE, radIsZero, radSign, radSub } from '../../math/rad';
import type { PointPlaneArgumentPlan } from './strategies';

export interface PointPlaneGoal {
  readonly point: string;
  readonly plane: string;
}
export type PointPlaneMethodAudit =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason:
        | 'invalid-proof'
        | 'wrong-goal'
        | 'missing-volume-root'
        | 'native-tetrahedron-height'
        | 'dependent-supporting-height'
        | 'dependent-measurement'
        | 'missing-volume-construction';
    };
const fail = (reason: Extract<PointPlaneMethodAudit, { ok: false }>['reason']): PointPlaneMethodAudit => ({ ok: false, reason });
const lineKey = (line: LineRef) => stableKey([...line].sort());
const vertexKey = (vertices: readonly string[]) => stableKey([...vertices].sort());

/** Only semantic incidences from the replayed DAG identify carriers; numeric equality is irrelevant. */
export function measurementRoles(snapshot: ProofSnapshot, applications: readonly Application[], goal: PointPlaneGoal) {
  const claims = applications.flatMap((app) => app.outputs);
  const established = new Set([
    ...Object.keys(snapshot.points).filter((point) => snapshot.points[point].origin === 'given'),
    ...applications.flatMap((app) => app.introduces),
  ]);
  const planes = Object.keys(snapshot.planes).filter((plane) =>
    planeDependencies(snapshot, plane).every((point) => established.has(point)),
  );
  const parent = new Map(planes.map((plane) => [plane, plane]));
  const root = (plane: string): string => {
    let at = plane;
    while (parent.has(at) && parent.get(at) !== at) at = parent.get(at)!;
    return at;
  };
  const members = new Map(planes.map((plane) => [plane, new Set(planeAnchors(snapshot, plane))]));
  for (const claim of claims) {
    if (claim.kind === 'in-plane') members.get(claim.plane)?.add(claim.point);
    if (claim.kind === 'line-in-plane') claim.line.forEach((point) => members.get(claim.plane)?.add(point));
    if (claim.kind === 'foot-plane') members.get(claim.plane)?.add(claim.foot);
  }
  const divisions = claims.filter((claim) => claim.kind === 'division');
  let changed = true;
  while (changed) {
    changed = false;
    const add = (set: Set<string>, point: string) => {
      if (!set.has(point)) {
        set.add(point);
        changed = true;
      }
    };
    for (const points of members.values())
      for (const claim of claims)
        if ((claim.kind === 'on-line' || claim.kind === 'foot-line') && claim.line.every((point) => points.has(point)))
          add(points, claim.kind === 'on-line' ? claim.point : claim.foot);
    for (const points of members.values())
      for (const division of divisions) {
        const t0 = radIsZero(division.t),
          t1 = radIsZero(radSub(RAD_ONE, division.t));
        if (points.has(division.a) && (t0 || points.has(division.b))) add(points, division.point);
        if (points.has(division.b) && t1) add(points, division.point);
        if (points.has(division.point) && (t0 || (!t1 && points.has(division.b)))) add(points, division.a);
        if (points.has(division.point) && (t1 || (!t0 && points.has(division.a)))) add(points, division.b);
      }
    for (const first of planes)
      for (const second of planes) {
        if (root(first) === root(second) || planeTriple(snapshot, first)?.every((p) => members.get(second)!.has(p))) {
          if (root(first) !== root(second)) {
            parent.set(root(first), root(second));
            changed = true;
          }
          for (const point of members.get(first)!) add(members.get(second)!, point);
          for (const point of members.get(second)!) add(members.get(first)!, point);
        }
      }
  }
  const samePlane = (first: string, second: string) => parent.has(first) && parent.has(second) && root(first) === root(second);
  const inTarget = (point: string) => members.get(goal.plane)?.has(point) ?? false;
  const equivalent = new Set([goal.point]);
  changed = true;
  while (changed) {
    changed = false;
    const join = (a: string, b: string) => {
      if (equivalent.has(a) !== equivalent.has(b)) {
        equivalent.add(a);
        equivalent.add(b);
        changed = true;
      }
    };
    for (const division of divisions) {
      if (inTarget(division.a) && !radIsZero(division.t)) join(division.point, division.b);
      if (inTarget(division.b) && !radIsZero(radSub(RAD_ONE, division.t))) join(division.point, division.a);
      if (radIsZero(division.t)) join(division.point, division.a);
      if (radIsZero(radSub(RAD_ONE, division.t))) join(division.point, division.b);
    }
    for (const claim of claims)
      if (claim.kind === 'equal-plane-distances' && samePlane(claim.plane, goal.plane)) join(claim.first, claim.second);
  }
  const lines = new Map<string, { ends: LineRef; points: Set<string>; normal: boolean }>();
  const register = (ends: LineRef) => {
    const key = lineKey(ends),
      entry = lines.get(key) ?? { ends, points: new Set(ends), normal: false };
    lines.set(key, entry);
    return entry;
  };
  for (const claim of claims) {
    if ('line' in claim) register(claim.line);
    if (claim.kind === 'length-sq') register(claim.segment);
    if (claim.kind === 'division') register([claim.a, claim.b]);
    if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') {
      register(claim.first);
      register(claim.second);
    }
    if (claim.kind === 'on-line') register(claim.line).points.add(claim.point);
    if (claim.kind === 'foot-line') register(claim.line).points.add(claim.foot);
    if (claim.kind === 'line-perp-plane' && samePlane(claim.plane, goal.plane)) register(claim.line).normal = true;
    if (
      claim.kind === 'foot-plane' &&
      samePlane(claim.plane, goal.plane) &&
      (equivalent.has(claim.point) ||
        claims.some(
          (metric) =>
            metric.kind === 'length-sq' && radSign(metric.value) > 0 && lineKey(metric.segment) === lineKey([claim.point, claim.foot]),
        ))
    )
      register([claim.point, claim.foot]).normal = true;
  }
  // Affine points on a witnessed normal retain the same measurement role, even when
  // the consumed segment uses two off-plane points or another name for that line.
  changed = true;
  while (changed) {
    changed = false;
    const add = (points: Set<string>, point: string) => {
      if (!points.has(point)) {
        points.add(point);
        changed = true;
      }
    };
    for (const entry of lines.values())
      for (const division of divisions) {
        const t0 = radIsZero(division.t),
          t1 = radIsZero(radSub(RAD_ONE, division.t)),
          points = entry.points;
        if (points.has(division.a) && (t0 || points.has(division.b))) add(points, division.point);
        if (points.has(division.b) && t1) add(points, division.point);
        if (points.has(division.point) && (t0 || (!t1 && points.has(division.b)))) add(points, division.a);
        if (points.has(division.point) && (t1 || (!t0 && points.has(division.a)))) add(points, division.b);
      }
    for (const first of lines.values())
      for (const second of lines.values())
        if (first.ends.every((point) => second.points.has(point))) {
          for (const point of first.points) add(second.points, point);
          for (const point of second.points) add(first.points, point);
          if (first.normal !== second.normal) {
            first.normal = true;
            second.normal = true;
            changed = true;
          }
        }
    for (const claim of claims)
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') {
        const first = lines.get(lineKey(claim.first))!,
          second = lines.get(lineKey(claim.second))!;
        if (first.normal !== second.normal) {
          first.normal = true;
          second.normal = true;
          changed = true;
        }
      }
  }
  const targetLength = (segment: LineRef) =>
    [...lines.values()].some(
      (entry) =>
        entry.normal &&
        segment.every((point) => entry.points.has(point)) &&
        [...entry.points].some(inTarget) &&
        segment.some((point) => equivalent.has(point)),
    );
  return { samePlane, inTarget, equivalent, targetLength };
}

/** Validate exact output references and isolate their ancestry without changing context or provenance. */
export function evidenceSubgraph(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  root: EvidenceRef = proof.root,
  requireComplete = true,
): Pick<ReplayedProof, 'root' | 'applications'> | null {
  if (proof.snapshot !== snapshot.id) return null;
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  if (byId.size !== proof.applications.length) return null;
  const reachable = new Set<string>(),
    active = new Set<string>();
  const visit = (ref: EvidenceRef): boolean => {
    const app = byId.get(ref.app),
      claim = app?.outputs[ref.output];
    if (!app || app.snapshot !== snapshot.id || !claim || factKey(claim) !== ref.fact || active.has(app.id)) return false;
    if (reachable.has(app.id)) return true;
    active.add(app.id);
    for (const premise of app.premises) if (!visit(premise)) return false;
    active.delete(app.id);
    reachable.add(app.id);
    return true;
  };
  if (!visit(root) || (requireComplete && reachable.size !== byId.size)) return null;
  return { root, applications: proof.applications.filter((app) => reachable.has(app.id)) };
}

/** Audit a consumed distance output by the same policy as a standalone point-plane goal. */
export function auditPointPlaneEvidence(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  root: EvidenceRef,
  goal: PointPlaneGoal,
  argumentPlan?: PointPlaneArgumentPlan,
): PointPlaneMethodAudit {
  const subtree = evidenceSubgraph(snapshot, proof, root, false);
  return subtree ? auditPointPlaneMethod(snapshot, { ...proof, ...subtree }, goal, argumentPlan) : fail('invalid-proof');
}

/** Method eligibility is a separate audit after exact rule replay, never a source of mathematical facts. */
export function auditPointPlaneMethod(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  goal: PointPlaneGoal,
  argumentPlan?: PointPlaneArgumentPlan,
): PointPlaneMethodAudit {
  if (!snapshot.planes[goal.plane] || !evidenceSubgraph(snapshot, proof)) return fail('invalid-proof');
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const evidence = (ref: EvidenceRef): Claim | undefined => {
    const claim = byId.get(ref.app)?.outputs[ref.output];
    return claim && factKey(claim) === ref.fact ? claim : undefined;
  };
  const goalClaim = evidence(proof.root),
    rootApp = byId.get(proof.root.app);
  if (!rootApp || goalClaim?.kind !== 'distance-sq' || goalClaim.point !== goal.point || goalClaim.plane !== goal.plane)
    return fail('wrong-goal');
  const requiresVolume = proof.context.method === 'volume' || argumentPlan === 'volume';
  const usesVolumeDistance = proof.applications.some((app) => app.rule === 'distance.from-volume');
  // Incidence zero is common to both arguments and needs no auxiliary volume construction.
  if (radIsZero(goalClaim.value) && rootApp.rule === 'distance.zero' && !usesVolumeDistance) return { ok: true };
  if (rootApp.binding.kind !== 'distance.from-volume' || rootApp.rule !== 'distance.from-volume') {
    // A transfer must not hide an unaudited intermediate volume-derived distance.
    // Current finite recipes use a direct volume goal; wrapped uses fail closed.
    return requiresVolume || usesVolumeDistance ? fail('missing-volume-root') : { ok: true };
  }
  if (radSign(goalClaim.value) <= 0) return fail('missing-volume-root');
  // Independence belongs to the argument, including a volume argument under public synthetic.
  const roles = measurementRoles(snapshot, proof.applications, goal);
  const source = figureCapabilities(snapshot.figure);
  if (
    proof.context.method === 'volume' &&
    source?.kind === 'regular-tetrahedron' &&
    source.vertices.includes(goal.point) &&
    source.vertices.filter((point) => point !== goal.point).every(roles.inTarget)
  )
    return fail('native-tetrahedron-height');
  const rootBinding = rootApp.binding;
  const volumeRef = rootApp.premises.find((ref) => {
    const claim = evidence(ref);
    return claim?.kind === 'tetra-volume-sq' && vertexKey(claim.tetra) === vertexKey([goal.point, ...rootBinding.base]);
  });
  const hasArea = rootApp.premises.some((ref) => {
    const claim = evidence(ref);
    return claim?.kind === 'triangle-area-sq' && vertexKey(claim.triangle) === vertexKey(rootBinding.base) && radSign(claim.value) > 0;
  });
  if (!volumeRef || !hasArea) return fail('missing-volume-root');

  // Inspect the particular evidence outputs consumed by the proof, not unrelated co-outputs.
  // Literal admitted dimensions may support independent length/area arguments. A supporting
  // height itself is checked below even when its value is a literal dimension.
  const checked = new Set<string>();
  const tainted = (ref: EvidenceRef): boolean => {
    const key = stableKey(ref);
    if (checked.has(key)) return false;
    checked.add(key);
    const app = byId.get(ref.app)!,
      claim = evidence(ref)!;
    const literal =
      app.rule === 'source.admit' ||
      app.rule === 'definition.box' ||
      app.rule === 'definition.prism' ||
      app.rule === 'pyramid.stated-height';
    if (claim.kind === 'distance-sq' && roles.samePlane(claim.plane, goal.plane) && roles.equivalent.has(claim.point)) return true;
    if (!literal && claim.kind === 'length-sq' && roles.targetLength(claim.segment)) return true;
    return app.premises.some(tainted);
  };
  if (rootApp.premises.some(tainted)) return fail('dependent-measurement');

  const spineSeen = new Set<string>();
  const spine = (ref: EvidenceRef): PointPlaneMethodAudit => {
    if (spineSeen.has(ref.app)) return { ok: true };
    spineSeen.add(ref.app);
    const app = byId.get(ref.app)!;
    const binding = app.binding;
    if (binding.kind === 'volume.box-corners') {
      // Exact replay establishes the native corner decomposition. Its three factors
      // are edge measurements, not an apex-to-target-plane supporting height.
      // Their actual ancestry has already passed the shared taint check above.
      if (app.rule !== binding.kind || source?.kind !== 'box' || app.premises.length !== 6) return fail('missing-volume-construction');
      const edges: readonly LineRef[] = [
        [source.bottom[0], source.bottom[1]],
        [source.bottom[0], source.bottom[3]],
        [source.bottom[0], source.top[0]],
      ];
      const orthogonalPairs = [
        [0, 1],
        [0, 2],
        [1, 2],
      ] as const;
      for (let i = 0; i < 3; i++) {
        const orthogonal = evidence(app.premises[i]),
          metric = evidence(app.premises[i + 3]),
          [first, second] = orthogonalPairs[i];
        if (
          !orthogonal ||
          factKey(orthogonal) !== factKey({ kind: 'orthogonal-directions', first: edges[first], second: edges[second] }) ||
          metric?.kind !== 'length-sq' ||
          lineKey(metric.segment) !== lineKey(edges[i]) ||
          radSign(metric.value) <= 0
        )
          return fail('missing-volume-construction');
      }
      return { ok: true };
    }
    if (binding.kind === 'volume.base-height') {
      if (roles.samePlane(binding.basePlane, goal.plane) && roles.equivalent.has(binding.apex)) {
        // A stated native height precedes the target share. Deriving that height from the
        // target normal would be circular; consuming the original datum is independent.
        const stated = app.premises.some((premise) => {
          const parent = byId.get(premise.app),
            claim = evidence(premise);
          return (
            source?.kind === 'regular-pyramid' &&
            source.mode === 'side-height' &&
            binding.apex === source.apex &&
            binding.apex !== goal.point &&
            parent?.rule === 'pyramid.stated-height' &&
            parent.binding.kind === 'pyramid.stated-height' &&
            parent.binding.apex === binding.apex &&
            parent.binding.centre === binding.foot &&
            parent.binding.base === source.basePlane &&
            claim?.kind === 'length-sq' &&
            lineKey(claim.segment) === lineKey([binding.apex, binding.foot])
          );
        });
        if (!stated) return fail('dependent-supporting-height');
      }
      return { ok: true };
    }
    if (binding.kind === 'volume.trirectangular') {
      // Each factor can be read as the supporting height over the other two incident edges.
      for (const end of binding.ends)
        if (roles.equivalent.has(end) && [binding.vertex, ...binding.ends.filter((point) => point !== end)].every(roles.inTarget))
          return fail('dependent-supporting-height');
      return { ok: true };
    }
    if (binding.kind !== 'volume.affine-scale') return fail('missing-volume-construction');
    const ancestors = app.premises.filter((premise) => evidence(premise)?.kind === 'tetra-volume-sq');
    if (ancestors.length !== 1) return fail('missing-volume-construction');
    return spine(ancestors[0]);
  };
  return spine(volumeRef);
}

/** The same immutable target policy is passed to search and public independent replay. */
export function pointPlaneMethodPolicy(
  snapshot: ProofSnapshot,
  goal: PointPlaneGoal,
  argumentPlan?: PointPlaneArgumentPlan,
): GoalProofPolicy {
  const target = immutable(goal),
    snapshotId = snapshot.id;
  return Object.freeze({
    id: `point-plane-method:${stableKey({ snapshot: snapshotId, ...target, argumentPlan })}`,
    accept: (candidateSnapshot: ProofSnapshot, proof: ReplayedProof) =>
      candidateSnapshot.id === snapshotId && auditPointPlaneMethod(candidateSnapshot, proof, target, argumentPlan).ok,
  });
}
