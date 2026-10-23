import { sectionCapability } from '../rules/sectionSources';
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
/** A certified regular contour is measured through its constructed centre and one congruent central triangle. */
import { immutable } from '../claim/identity';
import { lengthDemand } from '../planning/metricDemands';
import { appendPolygonShapeDemands } from '../planning/polygonShapeDemands';
import { sectionConstructionSpine } from './goalGeneration';
import { midpointSectionCorners } from './midpointSectionStrategies';
import type { SectionPlanner } from './types';
export const regularMidpointSectionAreaPlanner: SectionPlanner = (input) => {
  const capability = sectionCapability(input.base);
  if (input.question.kind !== 'section' || capability?.family !== 'midpoint-section' || capability.orbit !== 'cube-midpoint-hexagon')
    return [];
  return midpointSectionCorners(input).flatMap((boundary) => {
    const s = sectionConstructionSpine(input.base, boundary),
      cycle = boundary.cycle;
    const facts = appendPolygonShapeDemands(s, cycle, 'regular-polygon');
    s.add({ kind: 'section.kind-goal', plane: input.question.plane, cycle, value: 'regular-polygon' }, [
      { kind: 'section-boundary', plane: input.question.plane, cycle },
      { kind: 'convex-polygon', cycle },
      ...facts,
    ]);
    const cap = sectionCapability(input.base);
    if (cap?.family === 'midpoint-section' && cap.orbit === 'cube-midpoint-hexagon') {
      const { A, A1, C, C1, K } = cap.roles;
      const midpoint = (a: string, b: string) =>
        Object.entries(s.snapshot.points).find(([, record]) => {
          const d = record.definition;
          return d.kind === 'midpoint' && ((d.a === a && d.b === b) || (d.a === b && d.b === a));
        })?.[0];
      const O = midpoint(A, C1),
        R = midpoint(A, A1);
      if (!O || !R) return [];
      const quad = [A, A1, C1, C] as const,
        half = radFromRat(rat(1, 2));
      s.add({ kind: 'section.parallelogram', cycle: quad }, [{ kind: 'equal-directed-segments', first: [A, A1], second: [C, C1] }]);
      s.add({ kind: 'section.parallelogram-bimedian', cycle: quad, centre: O, first: R, second: K }, [
        { kind: 'shape', cycle: quad, property: 'parallelogram' },
        { kind: 'division', point: O, a: A, b: C1, t: half },
        s.division(R)!,
        s.division(K)!,
      ]);
      s.registerDivision(O, R, K, half);
    }
    const centre = s.radius(cycle, cycle[0]);
    s.radius(cycle, cycle[1]);
    const triangle = [centre, cycle[0], cycle[1]] as const;
    s.add(
      { kind: 'area.equilateral', triangle },
      triangle.map((p, i) => lengthDemand(p, triangle[(i + 1) % 3])),
    );
    s.add({ kind: 'area.regular-fan', cycle, centre }, [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
      { kind: 'triangle-area-sq', triangle },
    ]);
    s.add({ kind: 'section.area-goal', plane: input.question.plane, cycle }, [
      { kind: 'section-boundary', plane: input.question.plane, cycle },
      { kind: 'polygon-area-sq', cycle },
    ]);
    return [
      immutable({
        ...boundary,
        id: `${boundary.id}.regular-fan`,
        planes: s.planes,
        auxiliaries: s.auxiliaries,
        demands: s.demands,
        ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      }),
    ];
  });
};
