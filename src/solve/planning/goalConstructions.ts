import type { GenerationStage } from './generationAccounting';
/** Goal-directed school constructions; no task-book patterns or specialized recipe registry. */
import { canonicalLine } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import { radDiv } from '../../math/rad';
import { vDot, vLenSq, vSub } from '../../math/vec3';
import { resolvePoint, holds } from '../claim/truth';
import type { AngleTarget, LineRef, ProofSnapshot, RuleRegistry } from '../claim/types';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from './metricDemands';
import type { DistanceRecipe } from './distanceTypes';
import { recipeAlternatives } from './recipeAlternatives';
import { appendNativeProjection } from './schoolConstructions';

export interface GoalConstructionLimits {
  readonly candidates: number;
  readonly auxiliaries: number;
}
const DEFAULT_GOAL_CONSTRUCTION_LIMITS: GoalConstructionLimits = Object.freeze({ candidates: 8, auxiliaries: 3 });
export interface GoalConstructionDiagnostics {
  readonly limits?: GoalConstructionLimits;
  readonly attempted: number;
  readonly emitted: number;
  readonly unsupported: number;
  readonly unsearched: number;
  readonly boundary: 'school-construction';
  readonly sourceBudget?: {
    readonly attempted: number;
    readonly emitted: number;
    readonly unsearched: number;
    readonly auxiliaries: number;
  };
}
export interface GoalConstructions {
  readonly plans: readonly DistanceRecipe[];
  readonly diagnostics: GoalConstructionDiagnostics;
}
function result(plans: readonly (DistanceRecipe | null)[]): GoalConstructions {
  const kept = recipeAlternatives(plans);
  return {
    plans: kept,
    diagnostics: {
      attempted: plans.length,
      emitted: kept.length,
      unsupported: plans.filter((plan) => !plan).length,
      unsearched: 0,
      boundary: 'school-construction',
    },
  };
}

/** A triangle's measured sides determine its altitude, with the foot constructed as a foot. */
export function constructPointLineGoals(base: ProofSnapshot, point: string, carrier: LineRef): GoalConstructions {
  const s = new MetricSpine(base),
    line = canonicalLine(carrier);
  if (holds(base, { kind: 'on-line', point, line })) {
    if (!s.membership(point, { kind: 'line', line })) return result([null]);
    s.add({ kind: 'distance.to-line', point, line, foot: point }, [{ kind: 'on-line', point, line }]);
    return result([s.finish('goal.point-line-incidence')]);
  }
  if (!s.noncollinear(point, ...line) || ![line, [point, line[0]], [point, line[1]]].every(([a, b]) => s.ensureLength(a, b)))
    return result([null]);
  const foot = s.addAux({ kind: 'foot-line', point, line });
  if (!s.construct(foot)) return result([null]);
  const footClaim = { kind: 'foot-line' as const, point, line, foot };
  s.add({ kind: 'metric.foot-line-lengths', point, a: line[0], b: line[1], foot }, [
    footClaim,
    length(point, line[0]),
    length(point, line[1]),
    length(...line),
  ]);
  s.add({ kind: 'distance.to-line', point, line, foot }, [footClaim, length(point, foot)]);
  return result([s.finish('goal.point-line-altitude')]);
}

/** A finite eight-role translation orbit realizes two directions as rays of one school triangle. */
export function constructLineAngleGoals(base: ProofSnapshot, target: Extract<AngleTarget, { kind: 'lines' }>): GoalConstructions {
  const first = canonicalLine(target.first),
    second = canonicalLine(target.second);
  const plans: (DistanceRecipe | null)[] = [];
  const shared = first.find((point) => second.includes(point));
  if (shared) {
    const s = new MetricSpine(base),
      a = first.find((p) => p !== shared)!,
      b = second.find((p) => p !== shared)!;
    if (a !== b && [line(shared, a), line(shared, b), line(a, b)].every(([a, b]) => s.ensureLength(a, b))) {
      s.add({ kind: 'angle.cosine', at: shared, a: line(a, b)[0], b: line(a, b)[1] }, [length(shared, a), length(shared, b), length(a, b)]);
      s.add({ kind: 'angle.lines', first, second, at: shared, a, b }, [
        { kind: 'angle', target: { kind: 'rays', at: shared, first: a, second: b } },
      ]);
      plans.push(s.finish('goal.lines-common-vertex'));
    } else plans.push(null);
  }
  for (const [one, two] of [
    [first, second],
    [second, first],
  ])
    for (const [origin, vertex] of [one, [...one].reverse()])
      for (const [from, to] of [two, [...two].reverse()]) {
        if (new Set([origin, vertex, from, to]).size !== 4) continue;
        const s = new MetricSpine(base);
        const point = s.addAux({ kind: 'translation', origin, from, to }, 'X'),
          midpoint = s.addAux({ kind: 'midpoint', a: origin, b: to }, 'M');
        if (
          !s.construct(point) ||
          !s.construct(midpoint) ||
          !s.noncollinear(origin, vertex, point) ||
          ![
            [vertex, midpoint],
            [vertex, from],
            [from, midpoint],
            [origin, vertex],
            [from, to],
          ].every(([a, b]) => s.ensureLength(a, b))
        ) {
          plans.push(null);
          continue;
        }
        const equality = { kind: 'equal-directed-segments' as const, first: [origin, point] as LineRef, second: [from, to] as LineRef };
        s.add({ kind: 'metric.translation-length', point, origin, from, to, vertex, midpoint }, [
          equality,
          s.division(midpoint)!,
          length(vertex, midpoint),
          length(vertex, from),
          length(from, midpoint),
        ]);
        s.add({ kind: 'metric.equal-segment', first: line(from, to), second: line(origin, point) }, [equality, length(from, to)]);
        s.add({ kind: 'angle.cosine', at: origin, a: line(vertex, point)[0], b: line(vertex, point)[1] }, [
          length(origin, vertex),
          length(origin, point),
          length(vertex, point),
        ]);
        s.add({ kind: 'angle.lines', first: line(origin, vertex), second: line(from, to), at: origin, a: vertex, b: point }, [
          equality,
          { kind: 'angle', target: { kind: 'rays', at: origin, first: vertex, second: point } },
        ]);
        plans.push(s.finish('goal.lines-translated-rays'));
      }
  return result(plans);
}

/** Native normal projections are admitted through stated directions and their proved subcarriers. */
export function constructPointPlaneGoals(base: ProofSnapshot, point: string, plane: string): GoalConstructions {
  const s = new MetricSpine(base),
    f = base.figure,
    triple = planeTriple(base, plane);
  if (!triple || !f) return result([null]);
  if (s.membership(point, { kind: 'plane', plane })) {
    s.add({ kind: 'distance.zero', point, plane }, [{ kind: 'in-plane', point, plane }]);
    return result([s.finish('goal.point-plane-incidence')]);
  }
  const cycles = f.kind === 'box' || f.kind === 'regular-prism' ? [f.bottom, f.top] : [];
  for (const cycle of cycles)
    if (triple.every((p) => cycle.includes(p))) {
      const foot = appendNativeProjection(s, point, plane, cycle);
      if (!foot || point === foot || !s.ensureLength(point, foot)) continue;
      s.add({ kind: 'distance.perpendicular', point, foot, plane }, [
        { kind: 'in-plane', point: foot, plane },
        { kind: 'line-perp-plane', line: line(point, foot), plane },
        length(point, foot),
      ]);
      return result([s.finish('goal.point-plane-native-normal')]);
    }
  return result([null]);
}

export type PerpendicularGoal =
  | { readonly kind: 'orthogonal-directions'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'line-perp-plane'; readonly line: LineRef; readonly plane: string }
  | { readonly kind: 'planes-perpendicular'; readonly first: string; readonly second: string };
function proveNormal(s: MetricSpine, normal: LineRef, plane: string): boolean {
  const triple = planeTriple(s.snapshot, plane);
  if (!triple) return false;
  const [at, a, b] = triple,
    first = line(at, a),
    second = line(at, b);
  if (!s.contained(first, plane) || !s.contained(second, plane) || !s.orthogonal(normal, first) || !s.orthogonal(normal, second))
    return false;
  for (const carrier of [first, second]) if (!s.membership(at, { kind: 'line', line: carrier })) return false;
  s.add({ kind: 'perpendicular.two-directions', line: normal, first, second, plane, intersection: at }, [
    orthogonal(normal, first),
    orthogonal(normal, second),
    { kind: 'line-in-plane', line: first, plane },
    { kind: 'line-in-plane', line: second, plane },
    { kind: 'on-line', point: at, line: first },
    { kind: 'on-line', point: at, line: second },
  ]);
  return true;
}
/** Direction criteria use only retained plane anchors and the shared school orthogonality closure. */
export function constructPerpendicularGoals(base: ProofSnapshot, goal: PerpendicularGoal): GoalConstructions {
  if (goal.kind === 'orthogonal-directions') {
    const s = new MetricSpine(base);
    return result([s.orthogonal(goal.first, goal.second) ? s.finish('goal.perpendicular-directions') : null]);
  }
  if (goal.kind === 'line-perp-plane') {
    const s = new MetricSpine(base);
    return result([proveNormal(s, goal.line, goal.plane) ? s.finish('goal.normal-two-directions') : null]);
  }
  const plans: (DistanceRecipe | null)[] = [];
  for (const [first, second] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ]) {
    const triple = planeTriple(base, first);
    if (!triple) continue;
    for (const normal of [line(triple[0], triple[1]), line(triple[0], triple[2]), line(triple[1], triple[2])]) {
      const s = new MetricSpine(base);
      if (!s.contained(normal, first) || !proveNormal(s, normal, second)) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'perpendicular.planes', first, second, line: normal }, [
        { kind: 'line-in-plane', line: normal, plane: first },
        { kind: 'line-perp-plane', line: normal, plane: second },
      ]);
      plans.push(s.finish('goal.perpendicular-planes-normal'));
    }
  }
  return result(plans);
}

/** Unavailable theorem implementations are an explicit construction boundary. */
export function supportedGoalConstructions(
  generated: GoalConstructions,
  registry: RuleRegistry,
  limits: GoalConstructionLimits = DEFAULT_GOAL_CONSTRUCTION_LIMITS,
): GoalConstructions {
  if (
    !Number.isSafeInteger(limits.candidates) ||
    limits.candidates < 0 ||
    limits.candidates > 8 ||
    !Number.isSafeInteger(limits.auxiliaries) ||
    limits.auxiliaries < 0 ||
    limits.auxiliaries > 40
  )
    throw new Error('Invalid finite construction generation limits');
  const available = new Set(registry.map((rule) => rule.id));
  const supported = generated.plans.filter((plan) => plan.ruleIds.every((id) => available.has(id)));
  const plans = supported.filter((plan) => Object.keys(plan.auxiliaries).length <= limits.auxiliaries).slice(0, limits.candidates);
  return {
    plans,
    diagnostics: {
      ...generated.diagnostics,
      emitted: plans.length,
      unsupported: generated.diagnostics.unsupported + generated.plans.length - supported.length,
      unsearched: generated.diagnostics.unsearched + supported.length - plans.length,
      limits: { ...limits },
    },
  };
}

/** Endpoints and midpoints supply a finite family of common-perpendicular witnesses. */
export function constructSkewGoals(base: ProofSnapshot, first: LineRef, second: LineRef): GoalConstructions {
  const plans: (DistanceRecipe | null)[] = [];
  for (const [carrier, other] of [
    [canonicalLine(first), canonicalLine(second)],
    [canonicalLine(second), canonicalLine(first)],
  ]) {
    for (const role of [0, 1, 2]) {
      const s = new MetricSpine(base);
      const p = role < 2 ? carrier[role] : s.addAux({ kind: 'midpoint', a: carrier[0], b: carrier[1] }, 'M');
      if (
        !s.construct(p) ||
        !s.membership(p, { kind: 'line', line: carrier }) ||
        ![other, [p, other[0]], [p, other[1]]].every(([a, b]) => s.ensureLength(a, b))
      ) {
        plans.push(null);
        continue;
      }
      const endpoint = other.find((foot) => holds(s.snapshot, { kind: 'foot-line', point: p, line: other, foot }));
      const q = endpoint ?? s.addAux({ kind: 'foot-line', point: p, line: other }, 'H');
      if (endpoint) {
        if (!triangleFoot(s, p, other)) {
          plans.push(null);
          continue;
        }
      }
      if (!s.construct(q) || !holds(s.snapshot, { kind: 'orthogonal-directions', first: [p, q], second: carrier })) {
        plans.push(null);
        continue;
      }
      const foot = { kind: 'foot-line' as const, point: p, line: other, foot: q };
      if (!endpoint)
        s.add({ kind: 'metric.foot-line-lengths', point: p, a: other[0], b: other[1], foot: q }, [
          foot,
          length(p, other[0]),
          length(p, other[1]),
          length(...other),
        ]);
      for (const end of [p, ...other]) if (end !== q) s.registerLength(q, end);
      const [a, b, point] = [other[0], other[1], p].map((id) => resolvePoint(s.snapshot, id)!);
      const along = vSub(b, a),
        t = radDiv(vDot(vSub(point, a), along), vLenSq(along));
      if (!t) {
        plans.push(null);
        continue;
      }
      // This ratio only requests the division emitted by the measured-foot theorem above.
      // It is never admitted as a source or as an unproved coordinate placement.
      if (!endpoint) s.registerDivision(q, other[0], other[1], t);
      const r = carrier.find((id) => id !== p)!,
        leg = line(p, r);
      if (!s.ensureLength(p, r) || !s.ensureLength(q, r) || !s.parallelOnLine(leg, carrier)) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'metric.pythagoras-converse', at: p, a: line(q, r)[0], b: line(q, r)[1] }, [length(p, q), length(p, r), length(q, r)]);
      if (leg[0] !== carrier[0] || leg[1] !== carrier[1])
        s.add({ kind: 'parallel.perpendicular-transfer', first: leg, second: carrier, normal: line(p, q) }, [
          { kind: 'parallel-directions', first: leg, second: carrier },
          orthogonal([p, q], leg),
        ]);
      if (!s.membership(q, { kind: 'line', line: other })) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'distance.lines-common-perpendicular', first: carrier, second: other, p, q }, [
        { kind: 'on-line', point: p, line: carrier },
        { kind: 'on-line', point: q, line: other },
        length(p, q),
        orthogonal([p, q], carrier),
        orthogonal([p, q], other),
      ]);
      plans.push(s.finish('goal.skew-common-perpendicular'));
    }
  }
  return result(plans);
}

function mergeConstruction(base: ProofSnapshot, recipe: DistanceRecipe): MetricSpine {
  const s = new MetricSpine(base);
  Object.assign(s.auxiliaries, recipe.auxiliaries);
  Object.assign(s.planes, recipe.planes);
  for (const demand of recipe.demands) s.add(demand.binding, demand.facts);
  return s;
}
/** Native perpendicular distances compose with the line's own measured length. */
export function constructLinePlaneAngleGoals(base: ProofSnapshot, target: Extract<AngleTarget, { kind: 'line-plane' }>): GoalConstructions {
  const plans: (DistanceRecipe | null)[] = [];
  for (const [at, far] of [target.line, [...target.line].reverse()]) {
    const seed = new MetricSpine(base);
    if (!seed.membership(at, { kind: 'plane', plane: target.plane })) continue;
    for (const distance of constructPointPlaneGoals(base, far, target.plane).plans) {
      const s = mergeConstruction(base, distance);
      if (
        !s.membership(at, { kind: 'plane', plane: target.plane }) ||
        !s.ensureLength(at, far) ||
        ![at, far].every((point) => s.membership(point, { kind: 'line', line: target.line }))
      ) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'angle.line-plane-distance', line: target.line, plane: target.plane, at, far }, [
        { kind: 'on-line', point: at, line: target.line },
        { kind: 'on-line', point: far, line: target.line },
        { kind: 'in-plane', point: at, plane: target.plane },
        { kind: 'distance-sq', point: far, plane: target.plane },
        length(at, far),
      ]);
      plans.push(s.finish('goal.line-plane-native-projection'));
    }
  }
  return result(plans);
}

/** Reuse a proved endpoint altitude or construct a shared isosceles median when available. */
function triangleFoot(s: MetricSpine, point: string, edge: LineRef): string | null {
  if (![edge, [point, edge[0]], [point, edge[1]]].every(([a, b]) => s.ensureLength(a, b))) return null;
  for (const foot of edge)
    if (holds(s.snapshot, { kind: 'foot-line', point, line: edge, foot })) {
      const other = edge.find((p) => p !== foot)!;
      if (!s.orthogonal(line(point, foot), edge))
        s.add({ kind: 'metric.pythagoras-converse', at: foot, a: line(point, other)[0], b: line(point, other)[1] }, [
          length(foot, point),
          length(foot, other),
          length(point, other),
        ]);
      if (!s.membership(foot, { kind: 'line', line: edge })) return null;
      s.add({ kind: 'projection.foot-line', point, line: edge, foot }, [
        { kind: 'on-line', point: foot, line: edge },
        orthogonal([point, foot], edge),
      ]);
      return foot;
    }
  const midpoint = s.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'M');
  if (!holds(s.snapshot, { kind: 'foot-line', point, line: edge, foot: midpoint })) return null;
  if (!s.construct(midpoint) || !s.membership(midpoint, { kind: 'line', line: edge })) return null;
  s.add({ kind: 'metric.isosceles-altitude', vertex: point, a: edge[0], b: edge[1], midpoint }, [
    s.division(midpoint)!,
    length(point, edge[0]),
    length(point, edge[1]),
    length(...edge),
  ]);
  s.registerLength(point, midpoint);
  s.add({ kind: 'projection.foot-line', point, line: edge, foot: midpoint }, [
    { kind: 'on-line', point: midpoint, line: edge },
    orthogonal([point, midpoint], edge),
  ]);
  return midpoint;
}
/** Linear dihedral angles use shared actual altitudes of the two face triangles. */
export function constructPlaneAngleGoals(
  base: ProofSnapshot,
  target: Extract<AngleTarget, { kind: 'planes' | 'dihedral' }>,
): GoalConstructions {
  const roles: { edge: LineRef; first: string; second: string; planes?: readonly [string, string] }[] = [];
  if (target.kind === 'dihedral') roles.push({ edge: target.edge, first: target.first, second: target.second });
  else {
    const a = planeTriple(base, target.first),
      b = planeTriple(base, target.second);
    if (!a || !b) return result([null]);
    const shared = a.filter((point) => b.includes(point));
    if (shared.length !== 2) return result([null]);
    const edge = canonicalLine(shared as unknown as LineRef);
    for (const first of a.filter((p) => !edge.includes(p)))
      for (const second of b.filter((p) => !edge.includes(p))) roles.push({ edge, first, second, planes: [target.first, target.second] });
  }
  const plans: (DistanceRecipe | null)[] = [];
  for (const role of roles) {
    const s = new MetricSpine(base),
      firstFoot = triangleFoot(s, role.first, role.edge),
      secondFoot = triangleFoot(s, role.second, role.edge);
    if (!firstFoot || firstFoot !== secondFoot || !s.ensureLength(role.first, role.second)) {
      plans.push(null);
      continue;
    }
    s.add({ kind: 'angle.cosine', at: firstFoot, a: line(role.first, role.second)[0], b: line(role.first, role.second)[1] }, [
      length(firstFoot, role.first),
      length(firstFoot, role.second),
      length(role.first, role.second),
    ]);
    s.add(
      {
        kind: 'angle.linear-dihedral',
        edge: role.edge,
        first: role.first,
        second: role.second,
        firstFoot,
        secondFoot,
        translated: role.second,
      },
      [
        { kind: 'on-line', point: firstFoot, line: role.edge },
        orthogonal([firstFoot, role.first], role.edge),
        { kind: 'on-line', point: secondFoot, line: role.edge },
        orthogonal([secondFoot, role.second], role.edge),
        { kind: 'angle', target: { kind: 'rays', at: firstFoot, first: role.first, second: role.second } },
      ],
    );
    if (role.planes) {
      const [first, second] = role.planes;
      if (
        !role.edge.every((p) => s.membership(p, { kind: 'plane', plane: first }) && s.membership(p, { kind: 'plane', plane: second })) ||
        !s.membership(role.first, { kind: 'plane', plane: first }) ||
        !s.membership(role.second, { kind: 'plane', plane: second })
      ) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'angle.planes', first, second, edge: role.edge, firstSide: role.first, secondSide: role.second }, [
        ...role.edge.flatMap((point) => [
          { kind: 'in-plane' as const, point, plane: first },
          { kind: 'in-plane' as const, point, plane: second },
        ]),
        { kind: 'in-plane', point: role.first, plane: first },
        { kind: 'in-plane', point: role.second, plane: second },
        { kind: 'angle', target: { kind: 'dihedral', edge: role.edge, first: role.first, second: role.second } },
      ]);
    }
    plans.push(s.finish('goal.planes-shared-altitudes'));
  }
  return result(plans);
}

/** Source enumeration uses the executor's ordinary auxiliary envelope and accounts for omitted candidates. */
export function budgetConstructionSources<T extends { readonly auxiliaries: Readonly<Record<string, unknown>> }>(
  candidates: readonly T[],
  diagnostics?: GoalConstructionDiagnostics,
  allowance: (candidate: T) => number = () => DEFAULT_GOAL_CONSTRUCTION_LIMITS.auxiliaries,
): { readonly plans: readonly T[]; readonly diagnostics: GoalConstructionDiagnostics } {
  const plans = candidates.filter((candidate) => Object.keys(candidate.auxiliaries).length <= allowance(candidate));
  const unsearched = candidates.length - plans.length;
  return {
    plans,
    diagnostics: {
      ...(diagnostics ?? { attempted: 0, emitted: 0, unsupported: 0, unsearched: 0, boundary: 'school-construction' }),
      unsearched: (diagnostics?.unsearched ?? 0) + unsearched,
      sourceBudget: { attempted: candidates.length, emitted: plans.length, unsearched, auxiliaries: 3 },
    },
  };
}

/** Common execution diagnostics expose generation work without turning a boundary into a theorem. */
export function constructionGenerationStages(diagnostics: GoalConstructionDiagnostics): readonly GenerationStage[] {
  return [
    {
      id: 'goal-constructions',
      examined: diagnostics.attempted,
      generated: diagnostics.emitted,
      capHit: diagnostics.unsearched > 0,
      limits: diagnostics.limits ? { ...diagnostics.limits } : {},
    },
    ...(diagnostics.sourceBudget
      ? [
          {
            id: 'construction-sources',
            examined: diagnostics.sourceBudget.attempted,
            generated: diagnostics.sourceBudget.emitted,
            capHit: diagnostics.sourceBudget.unsearched > 0,
            limits: { auxiliaries: diagnostics.sourceBudget.auxiliaries },
          },
        ]
      : []),
  ];
}
