/**
 * The distance from a vertex to a plane through three authored points at one share of an apex's rays, by volumes:
 * the volume of the native tetrahedron of the apex and the ray ends is scaled to the tetrahedron on the carrier
 * (one `volume.affine-scale` per replaced vertex), the carrier triangle's area follows from the midlines, and the
 * distance is three volumes over the area. Every share and scale is a theorem request on the authored divisions.
 */
import { figureCapabilities } from '../rules/figureCapabilities';
import type { ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';
import { compare } from '../claim/identity';
import { DistanceComposition } from '../planning/distanceComposition';
import type { ClaimDemand, DistanceRecipe } from '../planning/distanceTypes';
import { homotheticCarrier, type HomotheticCarrier } from '../planning/planeCarrier';
import { divisionAreaRecipes, regularTetrahedronVolume } from './divisionRecipes';
import { nativeMeasurePoints, nativeTetrahedronRecipes } from './recipes';
import type { MeasureRecipe } from './types';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });

function merge(plan: DistanceComposition, recipe: MeasureRecipe | DistanceRecipe): void {
  Object.assign(plan.metric.auxiliaries, recipe.auxiliaries);
  Object.assign(plan.metric.planes, recipe.planes);
  for (const demand of recipe.demands) plan.metric.add(demand.binding, demand.facts);
}

/** Replacements turn the host tetrahedron (apex and ray ends) into the tetrahedron of `point` and the carrier points. */
function replacements(carrier: HomotheticCarrier, point: string): { out: string; into: string; anchor: string }[] | null {
  const { apex, rays } = carrier;
  if (point === apex) return rays.map((ray) => ({ out: ray.image, into: ray.through, anchor: apex }));
  const target = rays.find((ray) => ray.image === point);
  if (!target) return null;
  // The two other ends move toward the apex; the apex then moves along its ray toward the target end.
  return [
    ...rays.filter((ray) => ray !== target).map((ray) => ({ out: ray.image, into: ray.through, anchor: apex })),
    { out: apex, into: target.through, anchor: point },
  ];
}

export function homotheticPlaneDistance(
  base: ProofSnapshot,
  point: string,
  plane: string,
  context: ProofContext,
): readonly DistanceRecipe[] {
  const figure = figureCapabilities(base.figure);
  const carrier = figure ? homotheticCarrier(base, plane) : null;
  if (!figure || !carrier) return [];
  const host = [carrier.apex, ...carrier.reference] as unknown as Tetra;
  const native = nativeMeasurePoints(figure);
  const steps = replacements(carrier, point);
  if (!steps || !host.every((vertex) => native.includes(vertex))) return [];
  const through = carrier.rays.map((ray) => ray.through) as unknown as Triple;
  // One volume argument of each kind and the midline area: equal-meaning variants only split the search budget.
  const volumes =
    figure.kind === 'regular-tetrahedron' ? regularTetrahedronVolume(base, host) : nativeTetrahedronRecipes(base, host, context);
  const parents = [...new Map(volumes.map((recipe) => [recipe.argument, recipe])).values()];
  const areas = divisionAreaRecipes(base, [...through].sort(compare) as unknown as Triple, context).slice(0, 1);
  const recipes: DistanceRecipe[] = [];
  for (const parent of parents)
    for (const area of areas) {
      const plan = new DistanceComposition(base),
        m = plan.metric;
      merge(plan, parent);
      merge(plan, area);
      const binding = parent.demands
        .map((d) => d.binding)
        .find((b) => b.kind === 'volume.base-height' || b.kind === 'volume.trirectangular' || b.kind === 'volume.box-corners');
      let current: Tetra =
        binding?.kind === 'volume.trirectangular'
          ? [binding.vertex, ...binding.ends]
          : binding?.kind === 'volume.base-height' || binding?.kind === 'volume.box-corners'
            ? binding.tetra
            : host;
      let valid = true;
      for (const step of steps) {
        const ray = carrier.rays.find((item) => item.through === step.into)!;
        const fixed = current.filter((vertex) => vertex !== step.out) as unknown as Triple,
          fixedPlane = m.carrier(fixed);
        if (
          !m.construct(step.into) ||
          ![step.anchor, ...fixed].every((vertex) => m.membership(vertex, { kind: 'plane', plane: fixedPlane }))
        ) {
          valid = false;
          break;
        }
        m.add({ kind: 'volume.affine-scale', fixed, a: step.anchor, b: step.out, point: step.into }, [
          ray.division,
          member(step.anchor, fixedPlane),
          ...fixed.map((vertex) => member(vertex, fixedPlane)),
          { kind: 'tetra-volume-sq', tetra: current },
        ]);
        current = [...fixed, step.into];
      }
      if (!valid) continue;
      // The rule binds the base in the order of the volume claim its last scaling produced.
      const tetra = current;
      const faceOrder = current.filter((vertex) => vertex !== point) as unknown as Triple;
      const triangle = [...through].sort(compare) as unknown as Triple;
      if (!through.every((vertex) => m.membership(vertex, { kind: 'plane', plane }))) continue;
      m.add({ kind: 'distance.from-volume', point, plane, base: faceOrder }, [
        { kind: 'tetra-volume-sq', tetra },
        { kind: 'triangle-area-sq', triangle },
        ...through.map((vertex) => member(vertex, plane)),
      ]);
      const recipe = plan.finish(`point-plane.homothetic-volume.${parent.id}.${area.id}`, 'volume');
      if (recipe) recipes.push(recipe);
    }
  return recipes;
}
