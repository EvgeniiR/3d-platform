/** The selected hull is measured through a proved equator and two complete pyramids. */
import { MetricSpine, lengthDemand, metricLine } from '../planning/metricDemands';
import { centreFrameSources } from '../rules/faceCentreBodies';
import type { Claim } from '../claim/types';
import type { PartConfiguration, PartRecipe } from './types';
import type { ProofSnapshot } from '../claim/types';
export function planFaceCentreVolume(
  snapshot: ProofSnapshot,
  config: Extract<PartConfiguration, { family: 'face-centres' }>,
): readonly PartRecipe[] {
  const f = snapshot.figure;
  if (f?.kind !== 'box') return [];
  const s = new MetricSpine(snapshot),
    { equator, poles } = config;
  for (const point of [...equator, ...poles]) if (!s.construct(point)) return [];
  const centre = s.addAux({ kind: 'midpoint', a: poles[0], b: poles[1] }, 'O');
  if (!s.construct(centre)) return [];
  const plane = s.carrier([equator[0], equator[1], equator[2]]),
    frame = { equator, poles, centre, plane };
  const sources = centreFrameSources(s.snapshot, frame);
  if (!sources) return [];
  s.add({ kind: 'structure.box-centre-frame', ...frame }, sources);
  const transfers = [
    { first: [f.bottom[0], f.bottom[3]], second: [equator[0], equator[2]] },
    { first: [f.bottom[1], f.bottom[0]], second: [equator[1], equator[3]] },
    { first: [f.bottom[0], f.top[0]], second: poles },
  ] as const;
  for (const { first, second } of transfers) {
    if (!s.ensureLength(...first)) return [];
    s.add({ kind: 'metric.equal-segment', first: metricLine(...first), second: metricLine(...second) }, [
      { kind: 'equal-directed-segments', first, second },
      lengthDemand(...first),
    ]);
  }
  s.add({ kind: 'metric.division-length', point: centre, a: poles[0], b: poles[1] }, [s.division(centre)!, lengthDemand(...poles)]);
  s.add({ kind: 'section.area-perpendicular-diagonals', cycle: equator }, [
    { kind: 'convex-polygon', cycle: equator },
    { kind: 'orthogonal-directions', first: [equator[0], equator[2]], second: [equator[1], equator[3]] },
    lengthDemand(equator[0], equator[2]),
    lengthDemand(equator[1], equator[3]),
  ]);
  const partition: Claim = { kind: 'bipyramid-partition', ...frame };
  s.add({ kind: 'volume.bipyramid-partition', ...frame }, [
    { kind: 'convex-polygon', cycle: equator },
    s.division(centre)!,
    ...[...equator, centre].map((point) => ({ kind: 'in-plane' as const, point, plane })),
    ...poles.map((pole) => ({ kind: 'line-perp-plane' as const, line: [pole, centre] as const, plane })),
    ...[0, 1].map((i) => ({ kind: 'division' as const, point: centre, a: equator[i], b: equator[i + 2], t: s.division(centre)!.t })),
  ]);
  for (const apex of poles)
    s.add({ kind: 'solid.pyramid-volume', vertices: [apex, ...equator], base: equator, basePlane: plane, apex, foot: centre }, [
      { kind: 'polygon-area-sq', cycle: equator },
      partition,
      ...[...equator, centre].map((point) => ({ kind: 'in-plane' as const, point, plane })),
      { kind: 'line-perp-plane', line: [apex, centre], plane },
      lengthDemand(apex, centre),
    ]);
  s.add({ kind: 'volume.bipyramid-sum', ...frame }, [
    partition,
    ...poles.map((pole) => ({ kind: 'polyhedron-volume-sq' as const, vertices: [pole, ...equator] })),
  ]);
  const recipe = s.finish('parts:face-centre-bipyramid');
  return recipe ? [{ ...recipe, argument: 'face-centre-bipyramid' }] : [];
}
