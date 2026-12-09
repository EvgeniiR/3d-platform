/** Traces of a triangular cut parallel to a triangle with one vertex on a lateral ray. */
import { radFromRat, radMul } from '../../math/rad';
import { rat } from '../../math/rational';
import { immutable } from '../claim/identity';
import type { LineRef, Triple } from '../claim/types';
import { lengthDemand, orthogonalDemand } from '../planning/metricDemands';
import { sectionCapability } from '../rules/sectionSources';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder, contained, nc, on, parallel } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

const convex = (cycle: readonly string[]) => ({ kind: 'convex-polygon' as const, cycle });

/** Obtain all three lateral lengths from the same stated axis and the regular base. */
function measureLateralEdges(g: TraceBoundaryBuilder, a: string, b: string, c: string): void {
  const figure = g.base.figure;
  if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height') return;
  const { apex, base: cycle, basePlane: plane } = figure;
  const midpoint = g.s.addAux({ kind: 'midpoint', a, b }, 'T');
  const medianShare = radFromRat(rat(2, 3));
  const centre = g.s.addAux({ kind: 'division', a: c, b: midpoint, t: medianShare }, 'O');
  if (!g.s.construct(midpoint) || !g.s.construct(centre)) throw Error('The pyramid axis needs the original median constructions');
  const middle = g.register({ kind: 'division', point: midpoint, a, b, t: radFromRat(rat(1, 2)) });
  const division = g.register({ kind: 'division', point: centre, a: c, b: midpoint, t: medianShare });
  const regular = { kind: 'regular-polygon' as const, cycle };
  const baseCentre = { kind: 'polygon-centre' as const, point: centre, cycle };
  const axis: LineRef = [apex, centre];
  const normal = { kind: 'line-perp-plane' as const, line: axis, plane };
  g.s.add({ kind: 'definition.regular-base', source: 'figure', cycle });
  g.s.add({ kind: 'regular.centre', cycle, centre, medianMidpoint: midpoint }, [regular, middle, division]);
  g.s.add({ kind: 'pyramid.height-direction', apex, centre, base: plane }, [baseCentre]);
  g.s.add({ kind: 'pyramid.stated-height', apex, centre, base: plane }, [baseCentre]);
  for (const vertex of [a, b, c]) {
    g.s.add({ kind: 'regular.radius', cycle, centre, vertex }, [regular, baseCentre, lengthDemand(cycle[0], cycle[1])]);
    const radial = g.contain([centre, vertex], plane);
    g.s.add({ kind: 'perpendicular.plane-direction', normal: axis, line: radial, plane }, [normal, contained(radial, plane)]);
    g.s.add({ kind: 'metric.pythagoras', at: centre, a: apex, b: vertex }, [
      orthogonalDemand([centre, apex], radial),
      lengthDemand(centre, apex),
      lengthDemand(centre, vertex),
    ]);
  }
}

export function homotheticReferenceBoundary(
  input: SectionBoundaryInput,
  inventory: SectionBoundaryInventory,
): SectionBoundaryProposal | null {
  const { base, question } = input;
  const roles = sectionCapability(base);
  if (
    roles?.family !== 'homothetic-section' ||
    roles.orbit !== 'pyramid-reference-directions' ||
    inventory.slots.length !== 3 ||
    inventory.goalCorners !== 2
  )
    return null;
  const [firstRay, secondRay, thirdRay] = roles.rays;
  const [a, b, k] = roles.reference;
  const m = firstRay.given;
  if (!m) return null;
  const apex = roles.apex;
  const c = thirdRay.edge[1];
  const reference: Triple = [a, b, k];
  const g = new TraceBoundaryBuilder(base, question);
  const anchor = g.share(m, apex, a);
  const referenceShare = g.share(k, apex, c);
  const shortRay: LineRef = [apex, k];
  const firstDirection: LineRef = [a, k];
  const firstFace = g.facePlane([apex, a, c]);
  g.inDirection(firstDirection, firstFace);
  g.nonparallel(shortRay, firstDirection, [apex, a, k]);
  const p = g.parallelMeet(m, firstDirection, shortRay, firstFace, 'P', false);
  g.goals.push({ point: p, edge: thirdRay.edge });
  g.online(m, firstRay.edge);
  g.s.add({ kind: 'section.thales', apex, first: firstDirection, second: [m, p] }, [
    nc([apex, a, k]),
    on(m, firstRay.edge),
    on(p, shortRay),
    parallel([m, p], firstDirection),
    anchor,
  ]);
  const firstImage = g.register({ kind: 'division', point: p, a: apex, b: k, t: anchor.t });

  const secondDirection: LineRef = [k, b];
  const secondFace = g.facePlane([apex, b, c]);
  g.inDirection(secondDirection, secondFace);
  g.nonparallel(secondRay.edge, secondDirection, [apex, k, b]);
  const q = g.parallelMeet(p, secondDirection, secondRay.edge, secondFace, 'Q');
  g.s.add({ kind: 'section.thales', apex, first: secondDirection, second: [p, q] }, [
    nc([apex, k, b]),
    on(p, shortRay),
    on(q, secondRay.edge),
    parallel([p, q], secondDirection),
    firstImage,
  ]);
  const secondImage = g.register({ kind: 'division', point: q, a: apex, b, t: anchor.t });
  g.solveDivision({ point: p, a: apex, b: c }, radMul(anchor.t, referenceShare.t), [firstImage, referenceShare]);
  g.online(p, thirdRay.edge);

  measureLateralEdges(g, a, b, c);
  g.noncollinearTriangle(reference);
  g.s.add({ kind: 'incidence.convex-triangle', triangle: reference }, [nc(reference)]);
  for (const vertex of [a, b]) {
    g.s.add({ kind: 'metric.affine-length', point: k, a: apex, b: c, vertex }, [
      referenceShare,
      lengthDemand(apex, c),
      lengthDemand(apex, vertex),
      lengthDemand(c, vertex),
    ]);
  }
  g.s.add({ kind: 'area.heron', triangle: reference }, [lengthDemand(a, b), lengthDemand(a, k), lengthDemand(b, k)]);
  g.s.add({ kind: 'area.triangle-polygon', cycle: reference }, [{ kind: 'triangle-area-sq', triangle: reference }]);
  const images: Triple = [m, q, p];
  g.s.add({ kind: 'section.area-homothety', apex, first: images, second: reference }, [
    convex(images),
    convex(reference),
    { kind: 'polygon-area-sq', cycle: reference },
    anchor,
    secondImage,
    firstImage,
  ]);
  const boundary = g.finish(images);
  g.s.add({ kind: 'section.area-goal', plane: question.plane, cycle: boundary.cycle }, [
    { kind: 'section-boundary', plane: question.plane, cycle: boundary.cycle },
    { kind: 'polygon-area-sq', cycle: boundary.cycle },
  ]);
  return immutable({ ...boundary, demands: g.s.demands });
}
