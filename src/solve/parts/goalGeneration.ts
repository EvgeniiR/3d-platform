/** Common-apex partitions are generated from authored edge divisions and requested body sets. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { immutable, stableKey } from '../claim/identity';
import type { PartRole, ProofContext, ProofSnapshot, Tetra, Triple, Square } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { volumePartVertices } from '../rules/volumeParts';
import { pyramidPartVertices } from '../rules/pyramidParts';
import { generateSolidGoals } from '../solids/goalGeneration';
import { boundConstructedPlans } from '../planning/sourceGoalGeneration';
import { partParentVertices } from './authority';
import { requestedBodies, samePartBody, type PartQuestion, type PartRecipe } from './types';
const setKey = (points: readonly string[]) => stableKey([...points].sort());
const ratio = (numerator: readonly string[], denominator: readonly string[]): ClaimDemand => ({
  kind: 'volume-ratio',
  numerator,
  denominator,
});
function parentMetric(s: MetricSpine, parent: readonly string[], context: ProofContext): boolean {
  if (parent.length === 4) {
    for (const vertex of parent) {
      const ends = parent.filter((p) => p !== vertex).sort() as unknown as Triple;
      if (!ends.every((p) => s.ensureLength(vertex, p))) continue;
      if (
        !s.orthogonal([vertex, ends[0]], [vertex, ends[1]]) ||
        !s.orthogonal([vertex, ends[0]], [vertex, ends[2]]) ||
        !s.orthogonal([vertex, ends[1]], [vertex, ends[2]])
      )
        continue;
      s.add({ kind: 'volume.trirectangular', vertex, ends }, [
        ...ends.map((p) => length(vertex, p)),
        orthogonal([vertex, ends[0]], [vertex, ends[1]]),
        orthogonal([vertex, ends[0]], [vertex, ends[2]]),
        orthogonal([vertex, ends[1]], [vertex, ends[2]]),
      ]);
      return true;
    }
  }
  const generic = generateSolidGoals(
    { base: s.base, context, question: { kind: 'solid-volume', target: 'figure', vertices: parent } },
    { candidates: 1, auxiliaries: 3 },
  ).plans[0];
  if (!generic) return false;
  Object.assign(s.planes, generic.planes);
  Object.assign(s.auxiliaries, generic.auxiliaries);
  for (const demand of generic.demands) s.add(demand.binding, demand.facts);
  if (parent.length === 4) {
    const root = generic.demands.map((d) => d.binding).find((binding) => binding.kind === 'solid.pyramid-volume');
    if (!root || root.kind !== 'solid.pyramid-volume' || root.base.length !== 3) return false;
    const triangle = root.base as Triple;
    s.add(
      {
        kind: 'volume.base-height',
        tetra: [root.apex, ...triangle],
        apex: root.apex,
        base: triangle,
        basePlane: root.basePlane,
        foot: root.foot,
      },
      [
        { kind: 'triangle-area-sq', triangle },
        ...[...new Set([...triangle, root.foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane: root.basePlane })),
        { kind: 'line-perp-plane', line: [root.apex, root.foot], plane: root.basePlane },
        length(root.apex, root.foot),
      ],
    );
    return true;
  }
  s.add({ kind: 'volume.pyramid-whole', apex: parent[0], base: parent.slice(1) as unknown as Square }, [
    { kind: 'solid-volume-sq', vertices: parent },
  ]);
  return true;
}
export function generatePartGoals(
  base: ProofSnapshot,
  question: PartQuestion,
  context: ProofContext,
  limits = { candidates: 8, auxiliaries: 3 },
) {
  const candidates: (PartRecipe | null)[] = [],
    parent = partParentVertices(base.figure);
  // Selected-body surface areas are measured by their own shape recipes, never by a parent partition.
  if (!parent || question.kind === 'solid-surface-area') return boundConstructedPlans<PartRecipe>(candidates, limits);
  const finish = (s: MetricSpine, argument: PartRecipe['argument']) => {
    const recipe = s.finish(`goal.parts.partition.${candidates.length}`);
    candidates.push(recipe ? { ...recipe, argument } : null);
  };
  if (question.kind === 'solid-volume-ratio' && samePartBody(question.numerator, question.denominator)) {
    const s = new MetricSpine(base);
    s.add({ kind: 'volume.ratio-identity', vertices: question.numerator.vertices });
    finish(s, 'identity');
    return boundConstructedPlans<PartRecipe>(candidates, limits);
  }
  const requested = requestedBodies(question),
    allRequested = new Set(requested.flatMap((body) => body.vertices));
  if (question.kind === 'solid-volume' && setKey(question.body.vertices) === setKey(parent)) {
    const s = new MetricSpine(base);
    if (parentMetric(s, parent, context)) {
      if (parent.length === 4)
        s.add({ kind: 'volume.selected-tetrahedron', tetra: parent as unknown as Tetra }, [
          { kind: 'tetra-volume-sq', tetra: parent as unknown as Tetra },
        ]);
      finish(s, parent.length === 4 ? 'selected-tetrahedron' : 'pyramid-homothety');
    } else candidates.push(null);
  }
  for (const apex of parent) {
    if (parent.length === 5 && apex !== parent[0]) continue;
    const ends = parent.filter((p) => p !== apex),
      rays = ends.map((end) =>
        Object.entries(base.sources).flatMap(([source, record]) => {
          const d = record.claim;
          if (d.kind !== 'division' || !allRequested.has(d.point) || setKey([d.a, d.b]) !== setKey([apex, end])) return [];
          const t = d.a === apex ? d.t : radSub(RAD_ONE, d.t);
          return radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 ? [{ source, division: d }] : [];
        }),
      );
    if (rays.some((ray) => !ray.length)) continue;
    const cuts: typeof rays = [];
    const combine = (at: number, chosen: (typeof rays)[number]) => {
      if (at === rays.length) {
        cuts.push(chosen);
        return;
      }
      for (const d of rays[at]) combine(at + 1, [...chosen, d]);
    };
    combine(0, []);
    for (const chosen of cuts) {
      const cut = chosen.map((c) => c.division.point),
        tetra = [apex, ...ends] as unknown as Tetra;
      const vertices =
        parent.length === 4
          ? volumePartVertices(tetra, cut as unknown as Triple)
          : pyramidPartVertices(apex, ends as unknown as Square, cut as unknown as Square);
      const roles = requested.map((body) =>
        (Object.keys(vertices) as PartRole[]).find((role) => setKey(body.vertices) === setKey(vertices[role])),
      );
      if (roles.some((role) => !role)) continue;
      const s = new MetricSpine(base);
      for (const { source } of chosen) s.add({ kind: 'source.admit', source });
      if (question.kind === 'solid-volume' && !parentMetric(s, parent, context)) {
        candidates.push(null);
        continue;
      }
      const partitionKind = parent.length === 4 ? 'volume.tetrahedron-cut' : 'volume.pyramid-cut';
      if (partitionKind === 'volume.tetrahedron-cut')
        s.add(
          { kind: partitionKind, tetra, cut: cut as unknown as Triple },
          chosen.map((c) => c.division),
        );
      else
        s.add(
          { kind: partitionKind, apex, base: ends as unknown as Square, cut: cut as unknown as Square },
          chosen.map((c) => c.division),
        );
      const numerator = roles[0]!,
        denominator = question.kind === 'solid-volume' ? 'whole' : roles[1]!;
      if (!(numerator === 'small' && denominator === 'whole')) {
        if (parent.length === 4)
          s.add({ kind: 'volume.partition-ratio', tetra, cut: cut as unknown as Triple, numerator, denominator }, [
            { kind: 'tetrahedron-partition', tetra, cut: cut as unknown as Triple },
            ratio(vertices.small, vertices.whole),
          ]);
        else
          s.add(
            {
              kind: 'volume.pyramid-partition-ratio',
              apex,
              base: ends as unknown as Square,
              cut: cut as unknown as Square,
              numerator,
              denominator,
            },
            [
              { kind: 'pyramid-partition', apex, base: ends as unknown as Square, cut: cut as unknown as Square },
              ratio(vertices.small, vertices.whole),
            ],
          );
      }
      if (question.kind === 'solid-volume')
        s.add({ kind: 'volume.part-scale', target: question.body.vertices, whole: parent }, [
          ratio(question.body.vertices, parent),
          parent.length === 4
            ? { kind: 'tetra-volume-sq', tetra: parent as unknown as Tetra }
            : { kind: 'polyhedron-volume-sq', vertices: parent },
        ]);
      finish(s, parent.length === 4 ? 'three-edge-partition' : 'pyramid-homothety');
    }
  }
  return immutable(boundConstructedPlans<PartRecipe>(candidates, limits));
}
