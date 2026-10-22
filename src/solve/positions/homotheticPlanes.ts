/**
 * A plane through equal-share points of the rays of one vertex is parallel to the plane through the ray ends: the chords of
 * the points are parallel to the chords of the ends (the converse of Thales), so the planes have the same directions, and
 * a point of the first plane outside the second excludes coincidence.
 */
import { planeTriple } from '../claim/planes';
import type { Cycle, Triple } from '../claim/types';
import { homotheticCarrier } from '../planning/planeCarrier';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { proveHomotheticDirections } from '../sections/homotheticPlaneParallel';
import { TraceBoundaryBuilder } from '../sections/traceBoundaryBuilder';
import type { SectionPlanRecipe } from '../sections/types';
import type { PositionPlannerInput, PositionRecipe } from './types';

/** The apex lies outside the reference plane: by the face that holds the triple, or by a face spanned with two of its points. */
function apexOutside(g: TraceBoundaryBuilder, apex: string, plane: string, triple: Triple): boolean {
  const faces = sectionNativeFaces(g.base.figure!);
  const whole = faces.find((face) => triple.every((point) => face.includes(point)));
  if (whole) {
    if (whole.includes(apex)) return false;
    g.s.add({ kind: 'position.native-outside', point: apex, plane, face: whole });
    return true;
  }
  for (const apart of triple) {
    const through = triple.filter((point) => point !== apart) as unknown as readonly [string, string];
    const face = faces.find(
      (cycle: Cycle) => cycle.includes(apex) && through.every((point) => cycle.includes(point)) && !cycle.includes(apart),
    );
    if (!face) continue;
    const support = g.facePlane(face);
    for (const point of triple) if (!g.s.membership(point, { kind: 'plane', plane })) return false;
    const triangle: Triple = [apex, through[0], through[1]];
    g.noncollinearTriangle(triangle);
    g.s.add({ kind: 'position.native-outside', point: apart, plane: support, face });
    g.s.add({ kind: 'position.outside-spanned', point: apex, plane, support, through, apart }, [
      ...[apex, ...through].map((point) => ({ kind: 'in-plane' as const, point, plane: support })),
      { kind: 'noncollinear', triangle },
      { kind: 'not-in-plane', point: apart, plane: support },
      ...triple.map((point) => ({ kind: 'in-plane' as const, point, plane })),
    ]);
    return true;
  }
  return false;
}

export function planHomotheticPlanes({ base, context, question, route }: PositionPlannerInput): readonly PositionRecipe[] {
  if (question.kind !== 'prove-planes-parallel' || context.method !== 'synthetic' || route || !base.admission || !base.figure) return [];
  const carrier = homotheticCarrier(base, question.first);
  const reference = planeTriple(base, question.second);
  if (!carrier || !reference || [...reference].sort().join() !== [...carrier.reference].sort().join()) return [];
  try {
    const g = new TraceBoundaryBuilder(base, { plane: question.first } as SectionPlanRecipe['question']);
    if (proveHomotheticDirections(g, carrier) !== question.second) return [];
    const [witness] = carrier.rays;
    if (!apexOutside(g, carrier.apex, question.second, reference)) return [];
    g.s.add({ kind: 'position.division-outside', point: witness.through, a: witness.image, b: carrier.apex, plane: question.second }, [
      g.share(witness.through, carrier.apex, witness.image),
      { kind: 'in-plane', point: witness.image, plane: question.second },
      { kind: 'not-in-plane', point: carrier.apex, plane: question.second },
    ]);
    g.s.add({ kind: 'position.parallel-planes', first: question.first, second: question.second, witness: witness.through }, [
      { kind: 'parallel-plane-directions', first: question.first, second: question.second },
      { kind: 'in-plane', point: witness.through, plane: question.first },
      { kind: 'not-in-plane', point: witness.through, plane: question.second },
    ]);
    const recipe = g.s.finish('position.homothetic-planes');
    return recipe ? [recipe] : [];
  } catch {
    return [];
  }
}
