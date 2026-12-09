import { RAD_ONE, RAD_ZERO, radIsZero, radSign, radSub } from '../../math/rad';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Application, EvidenceRef, GoalProofPolicy, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { auditPointPlaneEvidence, evidenceSubgraph, measurementRoles } from '../pointPlane/pointPlaneMethodPolicy';
import type { SkewArgument, SkewQuestion } from './types';

export type SkewMethodAudit =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason:
        | 'invalid-proof'
        | 'wrong-goal'
        | 'missing-volume-root'
        | 'missing-volume-construction'
        | 'dependent-measurement'
        | 'dependent-supporting-height'
        | 'point-plane-audit'
        | 'unsupported-wrapper'
        | 'unsupported-method';
    };
const fail = (reason: Extract<SkewMethodAudit, { ok: false }>['reason']): SkewMethodAudit => ({ ok: false, reason });
const lineKey = (line: LineRef) => stableKey([...line].sort());
const verticesKey = (vertices: readonly string[]) => stableKey([...vertices].sort());
const pairKey = (pair: Pick<SkewQuestion, 'first' | 'second'>) =>
  factKey({ kind: 'distance-between-lines-sq', first: pair.first, second: pair.second, value: RAD_ZERO });

/** Called only after evidenceSubgraph has validated every output index and its ancestry. */
function consumedEvidenceRefs(proof: ReplayedProof, root: EvidenceRef = proof.root): readonly EvidenceRef[] {
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const seen = new Set<string>(),
    refs: EvidenceRef[] = [];
  const visit = (ref: EvidenceRef) => {
    const key = stableKey(ref);
    if (seen.has(key)) return;
    seen.add(key);
    refs.push(ref);
    byId.get(ref.app)!.premises.forEach(visit);
  };
  visit(root);
  return refs;
}

/** Line roles supplement the shared plane-role audit; no resolved coordinates or metric equality. */
function pairRoles(snapshot: ProofSnapshot, applications: readonly Application[], question: SkewQuestion) {
  const claims = applications.flatMap((app) => app.outputs);
  const lines = new Map<string, { ends: LineRef; points: Set<string>; directions: Set<string> }>();
  const register = (ends: LineRef) => {
    const key = lineKey(ends);
    if (!lines.has(key)) lines.set(key, { ends, points: new Set(ends), directions: new Set([key]) });
    return lines.get(key)!;
  };
  register(question.first);
  register(question.second);
  for (const claim of claims) {
    if ('line' in claim) register(claim.line);
    if (claim.kind === 'length-sq') register(claim.segment);
    if (claim.kind === 'division') register([claim.a, claim.b]);
    if (claim.kind === 'on-line') register(claim.line).points.add(claim.point);
    if (claim.kind === 'foot-line') {
      register(claim.line).points.add(claim.foot);
      register([claim.point, claim.foot]);
    }
    if (claim.kind === 'foot-plane') register([claim.point, claim.foot]);
    if (
      claim.kind === 'orthogonal-directions' ||
      claim.kind === 'parallel-directions' ||
      claim.kind === 'equal-directed-segments' ||
      claim.kind === 'directed-scale' ||
      claim.kind === 'equal-length' ||
      claim.kind === 'distance-between-lines-sq'
    ) {
      register(claim.first);
      register(claim.second);
    }
  }
  // Only noncollapsed carrier aliases propagate directions. A zero/one division may
  // establish endpoint membership but never makes two coincident names a carrier.
  const divisions = claims.filter((claim) => claim.kind === 'division');
  const collapsed = new Set(
    divisions.flatMap((d) =>
      radIsZero(d.t) ? [lineKey([d.point, d.a])] : radIsZero(radSub(RAD_ONE, d.t)) ? [lineKey([d.point, d.b])] : [],
    ),
  );
  const usable = (ends: LineRef) => ends[0] !== ends[1] && !collapsed.has(lineKey(ends));
  let changed = true;
  while (changed) {
    changed = false;
    const add = (set: Set<string>, value: string) => {
      if (!set.has(value)) {
        set.add(value);
        changed = true;
      }
    };
    const merge = (a: Set<string>, b: Set<string>) => {
      for (const x of a) add(b, x);
      for (const x of b) add(a, x);
    };
    for (const entry of lines.values())
      for (const d of divisions) {
        const t0 = radIsZero(d.t),
          t1 = radIsZero(radSub(RAD_ONE, d.t)),
          p = entry.points;
        if (p.has(d.a) && (t0 || p.has(d.b))) add(p, d.point);
        if (p.has(d.b) && t1) add(p, d.point);
        if (p.has(d.point) && (t0 || (!t1 && p.has(d.b)))) add(p, d.a);
        if (p.has(d.point) && (t1 || (!t0 && p.has(d.a)))) add(p, d.b);
      }
    for (const a of lines.values())
      for (const b of lines.values())
        if (usable(a.ends) && a.ends.every((p) => b.points.has(p))) {
          merge(a.points, b.points);
          merge(a.directions, b.directions);
        }
    for (const claim of claims)
      if (
        claim.kind === 'parallel-directions' ||
        claim.kind === 'equal-directed-segments' ||
        (claim.kind === 'directed-scale' && !radIsZero(claim.scale))
      )
        merge(register(claim.first).directions, register(claim.second).directions);
  }
  const points = (line: LineRef) => lines.get(lineKey(line))?.points ?? new Set(line);
  const same = (a: LineRef, b: LineRef) => usable(a) && a.every((p) => points(b).has(p));
  const parallel = (a: LineRef, b: LineRef) => lineKey(a) === lineKey(b) || !!lines.get(lineKey(a))?.directions.has(lineKey(b));
  const planeGeometry = new Map(
    Object.keys(snapshot.planes).map(
      (plane) => [plane, measurementRoles(snapshot, applications, { point: question.first[0], plane })] as const,
    ),
  );
  const containedDirection = (line: LineRef, plane: string) => {
    const geometry = planeGeometry.get(plane);
    return (
      !!geometry &&
      (line.every(geometry.inTarget) ||
        claims.some(
          (c) =>
            (c.kind === 'line-in-plane' || c.kind === 'direction-in-plane') && geometry.samePlane(c.plane, plane) && parallel(c.line, line),
        ))
    );
  };
  const orthogonal = (a: LineRef, b: LineRef) =>
    claims.some(
      (c) =>
        (c.kind === 'orthogonal-directions' &&
          ((parallel(a, c.first) && parallel(b, c.second)) || (parallel(a, c.second) && parallel(b, c.first)))) ||
        (c.kind === 'foot-line' &&
          ((parallel(a, [c.point, c.foot]) && parallel(b, c.line)) ||
            (parallel(b, [c.point, c.foot]) && parallel(a, c.line)))) ||
        (c.kind === 'line-perp-plane' &&
          ((parallel(a, c.line) && containedDirection(b, c.plane)) ||
            (parallel(b, c.line) && containedDirection(a, c.plane)))),
    );
  const commonNormals = [...lines.values()].filter(
    (entry) =>
      orthogonal(entry.ends, question.first) &&
      orthogonal(entry.ends, question.second) &&
      [...entry.points].some((p) => points(question.first).has(p)) &&
      [...entry.points].some((p) => points(question.second).has(p)),
  );

  // Reuse the existing affine/equal-distance plane-role engine unchanged. Only a
  // plane through one original carrier and parallel to the other is a pair role.
  const planeRoles: { plane: string; roles: ReturnType<typeof measurementRoles> }[] = [];
  for (const [first, second] of [
    [question.first, question.second],
    [question.second, question.first],
  ])
    for (const plane of Object.keys(snapshot.planes)) {
      const initial = planeGeometry.get(plane)!;
      if (!first.every(initial.inTarget)) continue;
      const directionInPlane =
        claims.some(
          (c) =>
            (c.kind === 'line-in-plane' || c.kind === 'direction-in-plane') &&
            initial.samePlane(c.plane, plane) &&
            parallel(c.line, second),
        ) || [...lines.values()].some((l) => l.ends.every(initial.inTarget) && parallel(l.ends, second));
      if (!directionInPlane) continue;
      for (const point of points(second)) planeRoles.push({ plane, roles: measurementRoles(snapshot, applications, { point, plane }) });
    }
  const targetPair = (first: LineRef, second: LineRef) =>
    (same(first, question.first) && same(second, question.second)) || (same(first, question.second) && same(second, question.first));
  const targetSegments = new Set(
    [...lines.values()]
      .filter(
        (entry) =>
          commonNormals.some((n) => entry.ends.every((p) => n.points.has(p))) ||
          planeRoles.some(({ roles }) => roles.targetLength(entry.ends)),
      )
      .map((entry) => lineKey(entry.ends)),
  );
  // A separate segment of equal length is not the target height. If a metric
  // transfer actually uses the forbidden measurement, its EvidenceRef ancestry
  // carries that dependency; an independently measured equal segment stays valid.
  const targetLength = (segment: LineRef) => targetSegments.has(lineKey(segment));
  const targetDistance = (point: string, plane: string) =>
    planeRoles.some((r) => r.roles.samePlane(plane, r.plane) && r.roles.equivalent.has(point));
  const targetPointLine = (point: string, line: LineRef) =>
    commonNormals.some(
      (n) =>
        n.points.has(point) &&
        ((same(line, question.first) && points(question.second).has(point)) ||
          (same(line, question.second) && points(question.first).has(point))),
    );
  return { targetPair, targetLength, targetDistance, targetPointLine };
}

/** Method eligibility follows the original pair and the consumed evidence, after exact replay. */
export function auditSkewMethod(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  question: SkewQuestion,
  argument?: SkewArgument,
): SkewMethodAudit {
  if (proof.context.method !== 'synthetic' && proof.context.method !== 'volume') return fail('unsupported-method');
  if (!evidenceSubgraph(snapshot, proof)) return fail('invalid-proof');
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const evidence = (ref: EvidenceRef) => byId.get(ref.app)!.outputs[ref.output];
  const root = byId.get(proof.root.app)!,
    goal = evidence(proof.root);
  if (question.kind !== 'distance-skew-lines' || goal.kind !== 'distance-between-lines-sq' || pairKey(goal) !== pairKey(question))
    return fail('wrong-goal');
  const refs = consumedEvidenceRefs(proof);
  const volumeRefs = refs.filter((r) => evidence(r).kind === 'tetra-volume-sq');
  const volumeApps = proof.applications.filter(
    (a) => a.rule.startsWith('volume.') || a.rule === 'distance.from-volume' || a.rule === 'distance.lines-volume',
  );
  const requiresVolume = proof.context.method === 'volume' || argument === 'volume';
  if (!requiresVolume && volumeRefs.length === 0 && volumeApps.length === 0) return { ok: true };
  if (root.rule !== root.binding.kind) return fail('unsupported-wrapper');
  const roles = pairRoles(snapshot, proof.applications, question);
  const literal = (app: Application) =>
    app.rule === 'source.admit' || app.rule === 'definition.box' || app.rule === 'definition.prism' || app.rule === 'pyramid.stated-height';
  const tainted = (ref: EvidenceRef) => {
    const claim = evidence(ref),
      app = byId.get(ref.app)!;
    return (
      (claim.kind === 'distance-between-lines-sq' && roles.targetPair(claim.first, claim.second)) ||
      (claim.kind === 'distance-sq' && roles.targetDistance(claim.point, claim.plane)) ||
      (claim.kind === 'distance-to-line-sq' && roles.targetPointLine(claim.point, claim.line)) ||
      (claim.kind === 'length-sq' && !literal(app) && roles.targetLength(claim.segment))
    );
  };
  const auditVolume = (ref: EvidenceRef): SkewMethodAudit => {
    const ancestors = consumedEvidenceRefs(proof, ref);
    if (ancestors.some(tainted)) return fail('dependent-measurement');
    for (const r of ancestors) {
      if (evidence(r).kind !== 'tetra-volume-sq') continue;
      const app = byId.get(r.app)!,
        b = app.binding;
      if (app.rule !== b.kind) return fail('missing-volume-construction');
      switch (b.kind) {
        case 'volume.base-height':
          if (roles.targetLength([b.apex, b.foot]) || roles.targetDistance(b.apex, b.basePlane)) return fail('dependent-supporting-height');
          break;
        case 'volume.trirectangular':
          if (b.ends.some((end) => roles.targetLength([b.vertex, end]))) return fail('dependent-supporting-height');
          break;
        case 'volume.box-corners': {
          // A source label alone cannot certify a volume construction: retain the
          // actual six native-edge evidence slots used by this decomposition.
          const source = snapshot.figure;
          if (source?.kind !== 'box' || app.premises.length !== 6) return fail('missing-volume-construction');
          const edges: readonly LineRef[] = [
            [source.bottom[0], source.bottom[1]],
            [source.bottom[0], source.bottom[3]],
            [source.bottom[0], source.top[0]],
          ];
          const pairs = [
            [0, 1],
            [0, 2],
            [1, 2],
          ] as const;
          for (let i = 0; i < 3; i++) {
            const metric = evidence(app.premises[i + 3]),
              [first, second] = pairs[i];
            if (
              factKey(evidence(app.premises[i])) !==
                factKey({ kind: 'orthogonal-directions', first: edges[first], second: edges[second] }) ||
              metric.kind !== 'length-sq' ||
              lineKey(metric.segment) !== lineKey(edges[i]) ||
              radSign(metric.value) <= 0
            )
              return fail('missing-volume-construction');
          }
          break;
        }
        case 'volume.affine-scale':
          if (app.premises.filter((p) => evidence(p).kind === 'tetra-volume-sq').length !== 1) return fail('missing-volume-construction');
          break;
        default:
          return fail('missing-volume-construction');
      }
    }
    return { ok: true };
  };
  if (root.binding.kind === 'distance.lines-volume') {
    if (pairKey(root.binding) !== pairKey(question) || radSign(goal.value) <= 0) return fail('missing-volume-root');
    const endpoints = verticesKey([...question.first, ...question.second]);
    const consumed = root.premises.filter((r) => {
      const c = evidence(r);
      return c.kind === 'tetra-volume-sq' && verticesKey(c.tetra) === endpoints && radSign(c.value) > 0;
    });
    if (consumed.length !== 1) return fail('missing-volume-root');
    if (refs.slice(1).some(tainted)) return fail('dependent-measurement');
    for (const ref of volumeRefs) {
      const result = auditVolume(ref);
      if (!result.ok) return result;
    }
    return { ok: true };
  }
  if (root.binding.kind !== 'distance.lines-plane') return fail('unsupported-wrapper');
  const b = root.binding;
  if (pairKey(b) !== pairKey(question)) return fail('wrong-goal');
  const heights = root.premises.filter((ref) => {
    const c = evidence(ref);
    return c.kind === 'distance-sq' && c.point === b.point && c.plane === b.plane;
  });
  if (heights.length !== 1) return fail('missing-volume-root');
  const height = heights[0],
    subtree = evidenceSubgraph(snapshot, proof, height, false);
  if (!subtree || !auditPointPlaneEvidence(snapshot, proof, height, { point: b.point, plane: b.plane }, 'volume').ok)
    return fail('point-plane-audit');
  const audited = new Set(subtree.applications.map((a) => a.id));
  if (!volumeRefs.length || volumeApps.some((a) => !audited.has(a.id)) || volumeRefs.some((r) => !audited.has(r.app)))
    return fail('missing-volume-root');
  for (const ref of volumeRefs) {
    const result = auditVolume(ref);
    if (!result.ok) return result;
  }
  return { ok: true };
}

/** Search and independent replay share a copied, immutable original-pair policy. */
export function skewMethodPolicy(snapshot: ProofSnapshot, question: SkewQuestion, argument?: SkewArgument): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze({
    id: `skew-method:${stableKey({ snapshot: snapshotId, question: target, argument })}`,
    accept: (candidateSnapshot: ProofSnapshot, proof: ReplayedProof) =>
      candidateSnapshot.id === snapshotId && auditSkewMethod(candidateSnapshot, proof, target, argument).ok,
  });
}
