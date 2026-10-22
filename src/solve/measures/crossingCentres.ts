/**
 * The crossing of two diagonals of a native face, or of two medians of a native triangle, is placed by a theorem: the
 * point is the centre of the parallelogram (the diagonals bisect each other), or the centroid (the medians divide each
 * other 2:1). The theorem turns the point's two memberships into the divisions every metric spine reads.
 */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, ProofSnapshot } from '../claim/types';
import type { MetricSpine } from '../planning/metricDemands';
import { snapshotCrossing } from '../rules/authoredCrossings';
import { nativeNoncollinear } from './divisionRecipes';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;

/** The retained shape of a native face, requested from the theorem or source that states it. */
export function nativeFaceShape(s: MetricSpine, face: Cycle): Claim | null {
  const figure = s.base.figure;
  if (figure?.kind === 'box' || figure?.kind === 'regular-prism') {
    s.add({ kind: 'definition.native-rectangle', cycle: face as readonly [string, string, string, string] });
    return { kind: 'shape', cycle: face, property: 'rectangle' };
  }
  const key = factKey({ kind: 'square', cycle: face as readonly [string, string, string, string] });
  const source = Object.entries(s.base.sources).find(([, record]) => factKey(record.claim) === key);
  if (!source) return null;
  s.add({ kind: 'source.admit', source: source[0] });
  return { kind: 'square', cycle: face as readonly [string, string, string, string] };
}

const sourcesOf = (base: ProofSnapshot, point: string): string[] =>
  Object.entries(base.sources)
    .filter(([, record]) => record.origin.kind === 'point-definition' && record.origin.point === point)
    .map(([source]) => source);

/** Adds, for each crossing among `points`, the theorem that places it and registers the divisions it proves. */
export function appendCrossingCentres(s: MetricSpine, points: readonly string[]): void {
  for (const point of points) {
    const shape = snapshotCrossing(s.base, point);
    if (!shape) continue;
    const sources = sourcesOf(s.base, point);
    const on = (line: readonly [string, string]): Claim => ({ kind: 'on-line', point, line });
    if (shape.kind === 'diagonals') {
      const face = nativeFaceShape(s, shape.cycle);
      if (!face || sources.length !== 2) continue;
      if (!s.construct(point)) continue;
      for (const source of sources) s.add({ kind: 'source.admit', source });
      s.add({ kind: 'section.diagonal-midpoints', cycle: shape.cycle, point }, [face, on(shape.first), on(shape.second)]);
      s.registerDivision(point, shape.first[0], shape.first[1], HALF);
      continue;
    }
    const [first, second] = shape.midpoints,
      [a, b] = shape.triangle;
    if (sources.length !== 2 || !nativeNoncollinear(s, shape.triangle) || !s.construct(first) || !s.construct(second)) continue;
    if (!s.construct(point)) continue;
    for (const source of sources) s.add({ kind: 'source.admit', source });
    s.add({ kind: 'centre.medians-cross', point, triangle: shape.triangle, first, second }, [
      { kind: 'noncollinear', triangle: shape.triangle },
      s.division(first)!,
      s.division(second)!,
      on([a, first]),
      on([b, second]),
    ]);
    s.registerDivision(point, a, first, TWO_THIRDS);
  }
}
