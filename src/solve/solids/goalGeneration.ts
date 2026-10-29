import { figureCapabilities } from '../rules/figureCapabilities';
import { boundConstructedPlans } from '../planning/sourceGoalGeneration';
import { definitionOctahedron } from '../rules/definitionOctahedron';
/** Native topology selects school formula carriers; metrics come only from admitted theorem premises. */
import { factKey, immutable } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { Cycle, RuleBinding, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line } from '../planning/metricDemands';
import { appendGeneralGivens, appendGeneralHeight } from '../planning/generalMetric';
import { sourceDeclarationPlanes, definitionBox, definitionPrism } from '../rules/definitionBoxPrism';
import { definitionNativeRectangle } from '../rules/nativeSolidProperties';
import { definitionRegularBase } from '../rules/definitionRegular';
import { appendRegularArea, appendPyramidHeight } from './nativeAreas';
import type { SolidRecipe, SolidStrategyInput } from './types';

const polygon = (cycle: Cycle): ClaimDemand => ({ kind: 'polygon-area-sq', cycle });
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
/** A triangle has a side proof; a larger face needs its independently admitted rectangle or regularity. */
function appendGoalFaceArea(s: MetricSpine, cycle: Cycle): boolean {
  const plane = s.carrier(cycle.slice(0, 3) as unknown as Triple);
  s.add({ kind: 'section.native-face', cycle, plane });
  if (cycle.length === 3) {
    const triangle = cycle as unknown as Triple;
    if (!triangle.every((p, i) => s.ensureLength(p, triangle[(i + 1) % 3]))) return false;
    s.add(
      { kind: 'area.heron', triangle },
      triangle.map((p, i) => length(p, triangle[(i + 1) % 3])),
    );
    s.add({ kind: 'area.triangle-polygon', cycle: triangle }, [{ kind: 'triangle-area-sq', triangle }]);
    return true;
  }
  if (cycle.length === 4) {
    const binding = { kind: 'definition.native-rectangle' as const, cycle: cycle as Square };
    if (definitionNativeRectangle.check(s.snapshot, binding, [])) {
      s.add(binding);
      if (!s.ensureLength(cycle[0], cycle[1]) || !s.ensureLength(cycle[1], cycle[2])) return false;
      s.add({ kind: 'section.area-rectangle', cycle: cycle as Square }, [
        { kind: 'shape', cycle, property: 'rectangle' },
        length(cycle[0], cycle[1]),
        length(cycle[1], cycle[2]),
      ]);
      return true;
    }
  }
  const binding = {
    kind: 'definition.regular-base' as const,
    source: 'figure' as const,
    cycle,
    planes: sourceDeclarationPlanes(s.snapshot),
  };
  if (definitionRegularBase.check(s.snapshot, binding, [])) {
    s.add(binding);
    return appendRegularArea(s, cycle);
  }
  const triangles: Triple[] = cycle.slice(1, -1).map((p, i) => [cycle[0], p, cycle[i + 2]]);
  for (const triangle of triangles) {
    if (!triangle.every((p, i) => s.ensureLength(p, triangle[(i + 1) % 3]))) return false;
    s.add(
      { kind: 'area.heron', triangle },
      triangle.map((p, i) => length(p, triangle[(i + 1) % 3])),
    );
  }
  s.add({ kind: 'section.area-fan', cycle, triangles }, [
    { kind: 'convex-polygon', cycle },
    ...triangles.map((triangle): ClaimDemand => ({ kind: 'triangle-area-sq', triangle })),
  ]);
  return true;
}
function heightCandidates(s: MetricSpine, cycle: Cycle): readonly { apex: string; foot: string; plane: string }[] {
  const f = figureCapabilities(s.base.figure)!,
    plane = s.carrier(cycle.slice(0, 3) as unknown as Triple),
    candidates: { apex: string; foot: string; plane: string }[] = [];
  if (f.kind === 'general-prism' || f.kind === 'general-pyramid') {
    if (!sameCycle(cycle, f.base.cycle)) return [];
    appendGeneralGivens(s);
    const height = appendGeneralHeight(s);
    return height ? [height] : [];
  }
  if (f.kind === 'regular-pyramid' || f.kind === 'regular-tetrahedron') {
    const allowed =
      f.kind === 'regular-pyramid' ? sameCycle(cycle, f.base) : cycle.length === 3 && cycle.every((p) => f.vertices.includes(p));
    if (!allowed) return [];
    const apex = f.kind === 'regular-pyramid' ? f.apex : f.vertices.find((p) => !cycle.includes(p))!,
      foot = s.centre(cycle);
    s.add({ kind: 'pyramid.height-direction', apex, centre: foot, base: plane }, [{ kind: 'polygon-centre', point: foot, cycle }]);
    if (f.kind === 'regular-pyramid' && !appendPyramidHeight(s, foot)) return [];
    if (!s.ensureLength(apex, foot)) return [];
    return [{ apex, foot, plane }];
  }
  for (const rule of [definitionBox, definitionPrism]) {
    const binding = { kind: rule.id, source: 'figure', planes: sourceDeclarationPlanes(s.snapshot) } as RuleBinding,
      checked = rule.check(s.snapshot, binding, []);
    if (!checked) continue;
    s.add(binding);
    for (const claim of checked.outputs) {
      if (claim.kind !== 'line-perp-plane' || claim.plane !== plane) continue;
      for (const foot of claim.line)
        if (cycle.includes(foot)) {
          const apex = claim.line.find((p) => p !== foot)!;
          if (!cycle.includes(apex)) candidates.push({ apex, foot, plane });
        }
    }
  }
  return candidates;
}
export function generateSolidGoals(input: SolidStrategyInput, limits = { candidates: 8, auxiliaries: 3 }) {
  const { base, question } = input,
    f = figureCapabilities(base.figure),
    candidates: (SolidRecipe | null)[] = [];
  if (!f) return boundConstructedPlans<SolidRecipe>(candidates, limits);
  const faces = figureFaces(f);
  if (question.kind === 'solid-surface-area') {
    const s = new MetricSpine(base);
    const okay = faces.every((face) => appendGoalFaceArea(s, face));
    if (okay) {
      s.add({ kind: 'solid.surface-sum', vertices: [...question.vertices].sort(), faces }, faces.map(polygon));
      const r = s.finish('goal.solid.face-areas');
      candidates.push(r ? { ...r, argument: 'native-face-sum' } : null);
    } else candidates.push(null);
  } else {
    const declared = definitionOctahedron.check(
      base,
      { kind: 'definition.octahedron', source: 'figure', planes: sourceDeclarationPlanes(base) },
      [],
    );
    for (const shape of declared?.outputs ?? []) {
      if (shape.kind !== 'square') continue;
      const equator = shape.cycle,
        other = question.vertices.filter((p) => !equator.includes(p)).sort();
      if (other.length !== 2) continue;
      const poles: readonly [string, string] = [other[0], other[1]],
        s = new MetricSpine(base),
        plane = s.carrier(equator.slice(0, 3) as unknown as Triple),
        centre = s.addAux({ kind: 'midpoint', a: equator[0], b: equator[2] }, 'O');
      if (!s.construct(centre) || !equator.every((point) => s.membership(point, { kind: 'plane', plane }))) {
        candidates.push(null);
        continue;
      }
      const first: Square = [poles[0], equator[0], poles[1], equator[2]],
        second: Square = [poles[0], equator[1], poles[1], equator[3]];
      s.add({ kind: 'octahedron.central-axes', equator, poles, centre, plane }, [
        { kind: 'square', cycle: equator },
        { kind: 'square', cycle: first },
        { kind: 'square', cycle: second },
        s.division(centre)!,
        ...equator.map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
      ]);
      if (!s.ensureLength(first[0], first[1]) || !s.ensureLength(equator[0], equator[1]) || !s.ensureLength(equator[1], equator[2])) {
        candidates.push(null);
        continue;
      }
      for (const vertex of poles) {
        s.add({ kind: 'regular.radius', cycle: first, centre, vertex }, [
          { kind: 'regular-polygon', cycle: first },
          { kind: 'polygon-centre', point: centre, cycle: first },
          length(first[0], first[1]),
        ]);
        s.registerLength(vertex, centre);
      }
      s.add({ kind: 'section.area-rectangle', cycle: equator }, [
        { kind: 'square', cycle: equator },
        length(equator[0], equator[1]),
        length(equator[1], equator[2]),
      ]);
      s.add({ kind: 'solid.octahedron-volume', vertices: [...question.vertices].sort(), equator, poles, centre, plane }, [
        polygon(equator),
        ...[...equator, centre].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
        ...poles.flatMap((pole): ClaimDemand[] => [{ kind: 'line-perp-plane', line: line(pole, centre), plane }, length(pole, centre)]),
      ]);
      const recipe = s.finish(`goal.solid.bipyramid.${candidates.length}`);
      candidates.push(recipe ? { ...recipe, argument: 'native-octahedron' } : null);
    }
    for (const cycle of faces) {
      const probe = new MetricSpine(base),
        heights = heightCandidates(probe, cycle);
      if (!heights.length) {
        candidates.push(null);
        continue;
      }
      for (const height of heights) {
        const s = new MetricSpine(base);
        heightCandidates(s, cycle);
        if (
          !appendGoalFaceArea(s, cycle) ||
          !s.ensureLength(height.apex, height.foot) ||
          ![...new Set([...cycle, height.foot])].every((point) => s.membership(point, { kind: 'plane', plane: height.plane }))
        ) {
          candidates.push(null);
          continue;
        }
        const kind =
          f.kind === 'box' || f.kind === 'regular-prism' || f.kind === 'general-prism' ? 'solid.prism-volume' : 'solid.pyramid-volume';
        s.add(
          { kind, vertices: [...question.vertices].sort(), base: cycle, basePlane: height.plane, apex: height.apex, foot: height.foot },
          [
            polygon(cycle),
            ...[...new Set([...cycle, height.foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane: height.plane })),
            { kind: 'line-perp-plane', line: line(height.apex, height.foot), plane: height.plane },
            length(height.apex, height.foot),
          ],
        );
        const r = s.finish(`goal.solid.base-height.${candidates.length}`);
        candidates.push(r ? { ...r, argument: 'native-base-height' } : null);
      }
    }
  }
  return immutable(boundConstructedPlans<SolidRecipe>(candidates, limits));
}
