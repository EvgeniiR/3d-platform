/**
 * Skew-line distances by the parallel-plane reduction: the plane through one line and a parallel to the other is
 * the target of an orthogonal projection (`planning/planeProjection.ts`), and the length of that perpendicular is the
 * distance. Positions only select witnesses; every incidence, parallelism, perpendicularity and length is demanded.
 */
import { compare, immutable, planeId, stableKey } from '../claim/identity';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePoint } from '../claim/truth';
import type { LineRef, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { vCross, vIsZero, vSub } from '../../math/vec3';
import { figureCapabilities } from '../rules/figureCapabilities';
import type { ClaimDemand, DistanceRecipe } from '../planning/distanceTypes';
import { lengthDemand as length, metricLine as line } from '../planning/metricDemands';
import { axialProjections, sectionProjection, type PlaneProjection } from '../planning/planeProjection';
import { appendParallelToSubcarrier } from '../planning/schoolConstructions';
import type { RouteCode } from '../routes';
import type { SkewQuestion } from './types';

interface SkewProjectionInput {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly question: SkewQuestion;
  readonly route?: RouteCode;
}
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });

/** Projections of `point` onto `plane`: a vertical section first, then the general section construction. */
function projections(base: ProofSnapshot, point: string, plane: string, triple: Triple): readonly PlaneProjection[] {
  const found: PlaneProjection[] = [...axialProjections(base, point, plane)];
  if (!found.length)
    for (const c of triple) {
      const [a, b] = triple.filter((id) => id !== c) as [string, string];
      const section = sectionProjection(base, point, plane, [a, b, c], true);
      if (section) found.push(section);
    }
  return found;
}

/**
 * The plane of `first` and a parallel to `second` through an end of `first`, then the perpendicular from a point of `second`.
 * The third plane point is a vertex of the figure; any other choice stays outside this construction.
 */
export function planProjectionSkew({ base, context, question, route }: SkewProjectionInput): readonly DistanceRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (context.method !== 'synthetic' || route || !figure || !base.admission || question.kind !== 'distance-skew-lines') return [];
  const vertices = figureVertices(figure);
  const position = (id: string) => resolvePoint(base, id);
  const pair = [line(...question.first), line(...question.second)].sort((a, b) => compare(stableKey(a), stableKey(b)));
  const recipes: DistanceRecipe[] = [];
  for (const [first, second] of [pair, [...pair].reverse()]) {
    const direction = (() => {
      const p = position(second[0]),
        q = position(second[1]);
      return p && q ? vSub(q, p) : null;
    })();
    if (!direction) continue;
    for (const p of first) {
      const origin = position(p);
      if (!origin) continue;
      for (const d of vertices) {
        const target = position(d);
        if (!target || first.includes(d) || !vIsZero(vCross(vSub(target, origin), direction))) continue;
        const triple: Triple = [first[0], first[1], d];
        const plane = planeId(triple);
        const carrier = line(p, d);
        const staged: ProofSnapshot = { ...base, planes: { ...base.planes, [plane]: { triple } } };
        for (const point of second) {
          const found = projections(staged, point, plane, triple);
          for (const projection of found) {
            const { plan, foot } = projection,
              m = plan.metric;
            if (
              !m.contained(first, plane) ||
              !m.contained(carrier, plane) ||
              !m.membership(point, { kind: 'line', line: second }) ||
              !appendParallelToSubcarrier(m, carrier, second) ||
              !triple.every((_id, at) => m.ensureLength(triple[at], triple[(at + 1) % 3])) ||
              !m.ensureLength(point, foot)
            )
              continue;
            // The positive area of the plane's triangle proves that the carrier is not the line `first`.
            m.add({ kind: 'area.heron', triangle: triple }, [
              length(...line(triple[0], triple[1])),
              length(...line(triple[1], triple[2])),
              length(...line(triple[2], triple[0])),
            ]);
            m.add({ kind: 'section.noncollinear-area', triangle: triple }, [{ kind: 'triangle-area-sq', triangle: triple }]);
            m.add({ kind: 'section.nonparallel', first, second: carrier, triangle: triple }, [{ kind: 'noncollinear', triangle: triple }]);
            m.add({ kind: 'distance.from-foot', point, foot, plane }, [{ kind: 'foot-plane', point, foot, plane }, length(point, foot)]);
            m.add({ kind: 'distance.lines-plane', first, second, plane, carrier, point }, [
              contained(first, plane),
              contained(carrier, plane),
              { kind: 'parallel-directions', first: second, second: carrier },
              on(point, second),
              { kind: 'not-parallel-directions', first, second: carrier },
              { kind: 'distance-sq', point, plane },
            ]);
            const recipe = plan.finish(`skew.parallel-plane-projection.${projection.via}`);
            if (recipe) recipes.push(immutable({ ...recipe, id: `${recipe.id}.${recipes.length}` }));
          }
        }
      }
    }
  }
  return recipes;
}
