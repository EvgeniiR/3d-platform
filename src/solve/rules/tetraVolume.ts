import { affineScaleRoles, baseHeightRoles, trirectangularRoles } from './tetraVolumeRoles';
import { incrementalMeasures } from './incrementalMeasures';
import { incrementalDistanceRoots } from './incrementalDistances';
import { holds } from '../claim/truth';
import { planeTriple } from '../claim/planes';
import { compare, factKey, stableKey } from '../claim/identity';
import type { Claim, ProofSnapshot, RuleBinding, RuleRegistry, RuleView, Triple } from '../claim/types';
import { RAD_ONE, radDiv, radFromInt, radIsZero, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { direction, findClaim, line, makeRule, planeNormal, result, sameLine } from './pilotIncidence';

const sameVertices = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && stableKey([...a].sort(compare)) === stableKey([...b].sort(compare));
const distinct = (points: readonly string[], size: number) => points.length === size && new Set(points).size === size;
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const area = (facts: readonly Claim[], triangle: Triple) =>
  findClaim(facts, 'triangle-area-sq', (claim) => sameVertices(claim.triangle, triangle) && radSign(claim.value) > 0);
const length = (facts: readonly Claim[], a: string, b: string) =>
  findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);

/** Legacy bindings retain their exact named triple; new bindings carry an explicitly checked plane. */
function carrier(snapshot: ProofSnapshot, triple: Triple): string | undefined {
  return Object.keys(snapshot.planes)
    .sort(compare)
    .find((id) => sameVertices(planeTriple(snapshot, id) ?? [], triple));
}

export const volumeBaseHeight = makeRule({
  id: 'volume.base-height',
  theorem: {
    outputKinds: ['tetra-volume-sq'],
    reads: ['triangle-area-sq', 'in-plane', 'line-perp-plane', 'length-sq', 'division'],
    inverse: incrementalMeasures,
    outputs: (binding) => {
      return [{ kind: 'tetra-volume-sq', tetra: binding.tetra }];
    },
    dependencies: (binding) => ({ points: [...binding.tetra, binding.apex, ...binding.base, binding.foot], planes: [binding.basePlane] }),
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    const areas: Extract<Claim, { kind: 'triangle-area-sq' }>[] = [];
    const normals: Extract<Claim, { kind: 'line-perp-plane' }>[] = [];
    const members = new Map<string, Set<string>>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'triangle-area-sq') areas.push(claim);
      if (claim.kind === 'line-perp-plane') normals.push(claim);
      if (claim.kind === 'in-plane') {
        const points = members.get(claim.plane) ?? new Set<string>();
        points.add(claim.point);
        members.set(claim.plane, points);
      }
    }
    for (const normal of normals)
      for (const base of areas) {
        if (!view.spend()) return;
        if (!base.triangle.every((point) => members.get(normal.plane)?.has(point))) continue;
        for (const foot of normal.line) {
          if (!members.get(normal.plane)?.has(foot)) continue;
          const apex = normal.line[0] === foot ? normal.line[1] : normal.line[0];
          if (!base.triangle.includes(apex))
            yield {
              kind: 'volume.base-height',
              tetra: [apex, ...base.triangle],
              apex,
              base: base.triangle,
              basePlane: normal.plane,
              foot,
            };
        }
      }
  },
  hypotheses(snapshot, binding, facts) {
    const base = area(facts, binding.base),
      height = length(facts, binding.apex, binding.foot);
    if (
      !base ||
      !height ||
      !distinct(binding.tetra, 4) ||
      !distinct(binding.base, 3) ||
      !sameVertices(binding.tetra, [binding.apex, ...binding.base]) ||
      !planeNormal(snapshot, binding.basePlane)
    )
      return null;
    return baseHeightRoles(binding, base, height) as readonly Claim[];
  },
  conclude(_snapshot, binding, premises) {
    const base = premises[0],
      height = premises[6];
    if (base.kind !== 'triangle-area-sq' || height.kind !== 'length-sq') return null;
    const value = radDiv(radMul(base.value, height.value), radFromInt(9));
    return value ? result({ kind: 'tetra-volume-sq', tetra: binding.tetra, value }) : null;
  },
});

export const volumeTrirectangular = makeRule({
  id: 'volume.trirectangular',
  theorem: {
    outputKinds: ['tetra-volume-sq'],
    reads: ['length-sq', 'orthogonal-directions'],
    backwardEarly: true,
    outputs: (binding) => {
      return [{ kind: 'tetra-volume-sq', tetra: [binding.vertex, ...binding.ends] }];
    },
    dependencies: (binding) => ({ points: [binding.vertex, ...binding.ends], planes: [] }),
  },
  backwardKinds: ['tetra-volume-sq'],
  *backward(view) {
    if (view.goal.kind !== 'tetra-volume-sq') return;
    const tetra = view.goal.tetra;
    // Try the short corner volume before exploring bases when all three edge lengths are stated.
    // A volume needed inside another argument keeps its ordinary discovery order.
    if (view.early && !view.requestedGoals?.().some((goal) => goal.kind === 'tetra-volume-sq' && sameVertices(goal.tetra, tetra))) return;
    for (const vertex of tetra) {
      if (!view.spend()) return;
      const ends = tetra.filter((point) => point !== vertex) as unknown as Triple;
      const binding = { kind: 'volume.trirectangular' as const, vertex, ends },
        premises = trirectangularRoles(binding);
      if (!premises.filter((claim) => claim.kind === 'orthogonal-directions').every((claim) => holds(view.snapshot, claim))) continue;
      if (view.early) {
        const lengths = new Set(ends.map((end) => stableKey(line(vertex, end))));
        for (const { claim } of Object.values(view.snapshot.sources)) {
          if (!view.spend()) return;
          if (claim.kind === 'length-sq') lengths.delete(stableKey(line(...claim.segment)));
          if (!lengths.size) break;
        }
        if (lengths.size) continue;
      }
      yield { binding, premises, conditions: ['positive-lengths'] };
    }
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    // Join the graph of already proved right angles at a vertex, rather than all point triples.
    const at = new Map<string, Map<string, Set<string>>>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'orthogonal-directions') continue;
      for (const vertex of claim.first.filter((p) => claim.second.includes(p))) {
        const a = claim.first.find((p) => p !== vertex),
          b = claim.second.find((p) => p !== vertex);
        if (!a || !b) continue;
        const edges = at.get(vertex) ?? new Map<string, Set<string>>();
        for (const [x, y] of [
          [a, b],
          [b, a],
        ]) {
          const neighbours = edges.get(x) ?? new Set<string>();
          neighbours.add(y);
          edges.set(x, neighbours);
        }
        at.set(vertex, edges);
      }
    }
    for (const [vertex, edges] of at)
      for (const a of [...edges.keys()].sort(compare))
        for (const b of [...edges.get(a)!].filter((p) => compare(p, a) > 0).sort(compare))
          for (const c of [...edges.get(b)!].filter((p) => compare(p, b) > 0).sort(compare)) {
            if (!view.spend()) return;
            if (edges.get(a)!.has(c)) yield { kind: 'volume.trirectangular', vertex, ends: [a, b, c] };
          }
  },
  hypotheses(snapshot, binding, facts) {
    if (!distinct([binding.vertex, ...binding.ends], 4)) return null;
    const [a, b, c] = binding.ends.map((end) => line(binding.vertex, end));
    const metrics = binding.ends.map((end) => length(facts, binding.vertex, end));
    if (!metrics.every((value) => value !== undefined) || ![a, b, c].every((edge) => direction(snapshot, edge))) return null;
    return trirectangularRoles(binding, metrics as readonly Claim[]) as readonly Claim[];
  },
  conclude(_snapshot, binding, premises) {
    const [x, y, z] = premises;
    if (x.kind !== 'length-sq' || y.kind !== 'length-sq' || z.kind !== 'length-sq') return null;
    const value = radDiv(radMul(radMul(x.value, y.value), z.value), radFromInt(36));
    return value ? result({ kind: 'tetra-volume-sq', tetra: [binding.vertex, ...binding.ends], value }) : null;
  },
});

type AffineBinding = Extract<RuleBinding, { kind: 'volume.affine-scale' }>;
function* affineBindings(view: RuleView): Iterable<AffineBinding> {
  const divisions: Extract<Claim, { kind: 'division' }>[] = [];
  const volumes = new Map<string, Extract<Claim, { kind: 'tetra-volume-sq' }>[]>();
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind === 'division') divisions.push(claim);
    if (claim.kind === 'tetra-volume-sq')
      for (const point of claim.tetra) {
        const group = volumes.get(point) ?? [];
        group.push(claim);
        volumes.set(point, group);
      }
  }
  for (const division of divisions)
    for (const [a, b] of [
      [division.a, division.b],
      [division.b, division.a],
    ])
      for (const opposite of [b, division.point])
        for (const volume of volumes.get(opposite) ?? []) {
          if (!view.spend()) return;
          const fixed = volume.tetra.filter((p) => p !== opposite) as unknown as Triple;
          if (carrier(view.snapshot, fixed)) yield { kind: 'volume.affine-scale', fixed, a, b, point: division.point };
        }
}
function affineHypotheses(snapshot: ProofSnapshot, binding: AffineBinding, facts: readonly Claim[]): readonly Claim[] | null {
  const plane = binding.plane ?? carrier(snapshot, binding.fixed);
  const division = findClaim(
    facts,
    'division',
    (claim) =>
      claim.point === binding.point &&
      ((claim.a === binding.a && claim.b === binding.b) || (claim.a === binding.b && claim.b === binding.a)),
  );
  const volume = findClaim(
    facts,
    'tetra-volume-sq',
    (claim) =>
      radSign(claim.value) >= 0 &&
      (sameVertices(claim.tetra, [...binding.fixed, binding.b]) || sameVertices(claim.tetra, [...binding.fixed, binding.point])),
  );
  if (
    !plane ||
    !division ||
    !volume ||
    !distinct([...binding.fixed, binding.point], 4) ||
    !distinct([...binding.fixed, binding.b], 4) ||
    binding.point === binding.b ||
    !direction(snapshot, line(binding.a, binding.b)) ||
    !planeNormal(snapshot, plane)
  )
    return null;
  return affineScaleRoles(binding, plane, division, volume) as readonly Claim[];
}
const affineScaleRule = makeRule({
  id: 'volume.affine-scale',
  theorem: {
    outputKinds: ['tetra-volume-sq'],
    reads: ['division', 'in-plane', 'tetra-volume-sq'],
    inverse: incrementalMeasures,
    outputs: (binding) => {
      return [binding.point, binding.b].map((vertex) => ({ kind: 'tetra-volume-sq', tetra: [vertex, ...binding.fixed] }));
    },
    dependencies: (binding) => ({
      points: [...binding.fixed, binding.a, binding.b, binding.point],
      planes: binding.plane ? [binding.plane] : [],
    }),
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 1,
  print: 'step',
  bindings: affineBindings,
  hypotheses: affineHypotheses,
  conclude(_snapshot, binding, premises) {
    const division = premises[0],
      volume = premises[5];
    if (division.kind !== 'division' || volume.kind !== 'tetra-volume-sq') return null;
    const t = division.a === binding.a ? division.t : radSub(RAD_ONE, division.t);
    const forward = sameVertices(volume.tetra, [...binding.fixed, binding.b]);
    if (!forward && radIsZero(t)) return null;
    const value = forward ? radMul(radSquare(t), volume.value) : radDiv(volume.value, radSquare(t));
    return value ? result({ kind: 'tetra-volume-sq', tetra: [...binding.fixed, forward ? binding.point : binding.b], value }) : null;
  },
});
/** Both directions retain their own exact volume producer, even when both facts are already known. */
export const volumeAffineScale = {
  ...affineScaleRule,
  *propose(view: RuleView) {
    const facts = view.facts.map((entry) => entry.claim),
      keys = new Set(view.facts.map((entry) => entry.key));
    const otherFacts = facts.filter((claim) => claim.kind !== 'tetra-volume-sq');
    const volumes = new Map<string, Extract<Claim, { kind: 'tetra-volume-sq' }>[]>();
    for (const claim of facts) {
      if (!view.spend()) return;
      if (claim.kind === 'tetra-volume-sq') {
        const key = stableKey([...claim.tetra].sort(compare));
        const group = volumes.get(key) ?? [];
        group.push(claim);
        volumes.set(key, group);
      }
    }
    const emitted = new Set<string>();
    for (const binding of affineBindings(view))
      for (const endpoint of [binding.b, binding.point])
        for (const volume of volumes.get(stableKey([...binding.fixed, endpoint].sort(compare))) ?? []) {
          if (!view.spend()) return;
          const premises = affineHypotheses(view.snapshot, binding, [...otherFacts, volume]);
          if (!premises || !premises.every((claim) => keys.has(factKey(claim)))) continue;
          const proposal = { binding, premises: premises.map(factKey) },
            key = stableKey(proposal);
          if (!emitted.has(key)) {
            emitted.add(key);
            yield proposal;
          }
        }
  },
};

export const distanceFromVolume = makeRule({
  id: 'distance.from-volume',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['tetra-volume-sq', 'triangle-area-sq', 'in-plane'],
    outputs: (binding) => [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }],
    dependencies: (binding) => ({ points: [binding.point, ...binding.base], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'volumes',
  cost: 0,
  print: 'step',
  *bindings(view) {
    const byBase = new Map<string, { point: string; base: Triple }[]>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'tetra-volume-sq') continue;
      for (const point of claim.tetra) {
        const base = claim.tetra.filter((p) => p !== point) as unknown as Triple;
        const key = stableKey([...base].sort(compare)),
          group = byBase.get(key) ?? [];
        group.push({ point, base });
        byBase.set(key, group);
      }
    }
    const members = new Map<string, Set<string>>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'in-plane') {
        const group = members.get(claim.plane) ?? new Set<string>();
        group.add(claim.point);
        members.set(claim.plane, group);
      }
    }
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'triangle-area-sq') continue;
      for (const pair of byBase.get(stableKey([...claim.triangle].sort(compare))) ?? [])
        for (const [plane, points] of members) {
          if (!view.spend()) return;
          if (pair.base.every((point) => points.has(point))) yield { kind: 'distance.from-volume', ...pair, plane };
        }
    }
  },
  hypotheses(snapshot, binding, facts) {
    const base = area(facts, binding.base);
    const volume = findClaim(
      facts,
      'tetra-volume-sq',
      (claim) => sameVertices(claim.tetra, [binding.point, ...binding.base]) && radSign(claim.value) > 0,
    );
    if (!base || !volume || !distinct([binding.point, ...binding.base], 4) || !planeNormal(snapshot, binding.plane)) return null;
    return [volume, base, ...binding.base.map((point) => member(point, binding.plane))];
  },
  conclude(_snapshot, binding, premises) {
    const volume = premises[0],
      base = premises[1];
    if (volume.kind !== 'tetra-volume-sq' || base.kind !== 'triangle-area-sq') return null;
    const value = radDiv(radMul(radFromInt(9), volume.value), base.value);
    return value ? result({ kind: 'distance-sq', point: binding.point, plane: binding.plane, value }) : null;
  },
});

export const TETRA_VOLUME_RULES: RuleRegistry = [volumeBaseHeight, volumeTrirectangular, volumeAffineScale, distanceFromVolume];
