import { figureCapabilities } from '../rules/figureCapabilities';
/** Bounded authored subdivisions use common heights, independently of their resolved positions. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { compare } from '../claim/identity';
import type { LineRef, ProofSnapshot, Triple } from '../claim/types';
import { MetricSpine } from '../planning/metricDemands';
import { finishMeasure } from './divisionRecipes';
import { appendNativeTriangleArea, nativeMeasurePoints } from './recipes';
import type { MeasureRecipe } from './types';

/** New subdivision metrics admit two interior authored levels on one native triangle only. */
function subdivisionTriangle(base: ProofSnapshot, selected: readonly string[], allowSegment = false): readonly string[] | null {
  const figure = figureCapabilities(base.figure);
  if (!base.admission || !figure || !['box', 'regular-tetrahedron', 'regular-prism', 'regular-pyramid'].includes(figure.kind)) return null;
  const native = new Set(nativeMeasurePoints(figure)),
    leaves = new Set<string>(),
    inspect = new MetricSpine(base);
  let authored = false;
  const visit = (point: string, depth: number, active: ReadonlySet<string>): boolean => {
    if (native.has(point)) {
      leaves.add(point);
      return true;
    }
    if (depth >= 2 || active.has(point) || base.points[point]?.origin !== 'given') return false;
    const d = inspect.division(point);
    if (!d || radSign(d.t) <= 0 || radSign(radSub(RAD_ONE, d.t)) <= 0) return false;
    authored = true;
    const next = new Set([...active, point]);
    return visit(d.a, depth + 1, next) && visit(d.b, depth + 1, next);
  };
  return selected.every((point) => visit(point, 0, new Set())) && authored && (leaves.size === 3 || (allowSegment && leaves.size === 2))
    ? [...leaves].sort(compare)
    : null;
}

interface Reduction {
  readonly point: string;
  readonly a: string;
  readonly b: string;
  readonly fixed: string;
  readonly parent: Triple;
}

/** Every reduction replaces a divided vertex by its other endpoint, leaving the height fixed. */
function reductionPaths(base: ProofSnapshot, triangle: Triple): readonly (readonly Reduction[])[] {
  const native = new Set(nativeMeasurePoints(figureCapabilities(base.figure)!)),
    inspect = new MetricSpine(base),
    paths: Reduction[][] = [];
  let visited = 0;
  const visit = (current: Triple, path: Reduction[]) => {
    if (++visited > 64 || paths.length >= 8 || path.length > 6) return;
    if (current.every((point) => native.has(point))) {
      paths.push(path);
      return;
    }
    for (const point of [...current].sort(compare)) {
      const d = inspect.division(point);
      if (!d) continue;
      for (const endpoint of [d.a, d.b]) {
        const other = endpoint === d.a ? d.b : d.a;
        if (!current.includes(endpoint) || current.includes(other)) continue;
        const fixed = current.find((id) => id !== point && id !== endpoint)!;
        const parent = current.map((id) => (id === point ? other : id)) as unknown as Triple;
        visit(parent, [...path, { point, a: d.a, b: d.b, fixed, parent }]);
      }
    }
  };
  visit(triangle, []);
  return paths;
}

export function subdivisionAreaRecipes(base: ProofSnapshot, triangle: Triple): readonly MeasureRecipe[] {
  if (!subdivisionTriangle(base, triangle)) return [];
  const recipes: MeasureRecipe[] = [];
  for (const path of reductionPaths(base, triangle)) {
    for (const argument of ['elementary', 'sides'] as const) {
      const plan = new MetricSpine(base),
        host = path[path.length - 1]?.parent;
      if (!host || !appendNativeTriangleArea(plan, host, argument)) continue;
      let valid = true;
      for (const reduction of [...path].reverse()) {
        const d = plan.division(reduction.point);
        if (!d || !plan.construct(reduction.point)) {
          valid = false;
          break;
        }
        plan.carrier(reduction.parent);
        plan.add({ kind: 'area.edge-scale', fixed: reduction.fixed, a: reduction.a, b: reduction.b, point: reduction.point }, [
          d,
          { kind: 'triangle-area-sq', triangle: reduction.parent },
        ]);
      }
      const recipe = valid ? finishMeasure(plan, 'measure.triangle.common-heights', 'common-height-area') : null;
      if (recipe) {
        recipes.push(recipe);
        break;
      }
    }
    if (recipes.length) break;
  }
  if (!recipes.length) return [];
  // A complete independent three-side argument competes at its actual Heron cost.
  const sides = new MetricSpine(base);
  if (appendNativeTriangleArea(sides, triangle, 'sides')) {
    const recipe = finishMeasure(sides, 'measure.triangle.subdivision-sides', 'side-area');
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}

export function subdivisionRatioRecipe(base: ProofSnapshot, numerator: LineRef, denominator: LineRef): MeasureRecipe | null {
  if (!subdivisionTriangle(base, [...numerator, ...denominator], true)) return null;
  const plan = new MetricSpine(base);
  if (!plan.ensureLength(...numerator) || !plan.ensureLength(...denominator)) return null;
  plan.add({ kind: 'measure.ratio-lengths', numerator, denominator }, [
    { kind: 'length-sq', segment: numerator },
    { kind: 'length-sq', segment: denominator },
  ]);
  return finishMeasure(plan, 'measure.ratio.triangle-subdivisions', 'measured-lengths-ratio');
}
