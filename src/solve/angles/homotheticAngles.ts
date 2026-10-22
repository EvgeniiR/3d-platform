/**
 * A line's angle with the plane through equal-share points of the rays of one vertex is its angle with the plane
 * through the ray ends: the planes have the same directions. The reference plane is a plane of the figure's vertices,
 * which the ordinary line-plane planners already serve, so every recipe for it is carried over to the authored plane.
 */
import { compare, freezeSnapshot, immutable, stableKey } from '../claim/identity';
import type { LineRef, ProofSnapshot } from '../claim/types';
import { homotheticCarrier } from '../planning/planeCarrier';
import { proveHomotheticDirections } from '../sections/homotheticPlaneParallel';
import { TraceBoundaryBuilder } from '../sections/traceBoundaryBuilder';
import type { SectionPlanRecipe } from '../sections/types';
import type { AnglePlanRecipe, AnglePlanner, AngleStrategyInput } from './types';

export function planHomotheticAngles(input: AngleStrategyInput, inner: AnglePlanner): readonly AnglePlanRecipe[] {
  const { question, base } = input;
  if (question.kind !== 'angle-line-plane' || input.route || input.context.method !== 'synthetic' || !base.admission) return [];
  const { line, plane } = question.target;
  const carrier = homotheticCarrier(base, plane);
  if (!carrier) return [];
  const g = new TraceBoundaryBuilder(base, { plane } as SectionPlanRecipe['question']);
  const reference = proveHomotheticDirections(g, carrier);
  if (!reference) return [];
  const widened: ProofSnapshot = freezeSnapshot({
    points: base.points,
    planes: { ...base.planes, [reference]: { triple: carrier.reference } },
    sources: base.sources,
    figure: base.figure,
    reservedNames: base.reservedNames,
    admission: base.admission,
    ...(base.section ? { section: base.section } : {}),
  });
  const recipes: readonly AnglePlanRecipe[] = [
    ...inner({
      ...input,
      base: widened,
      question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line, plane: reference } },
    }),
    ...containedLine(g, line, reference),
  ].filter((recipe) => recipe.argument !== 'volume');
  const result: AnglePlanRecipe[] = [];
  for (const recipe of recipes) {
    const spine = g.s.fork();
    spine.add({ kind: 'angle.line-plane-parallel-plane', line, plane, reference }, [
      { kind: 'parallel-plane-directions', first: plane, second: reference },
      { kind: 'angle', target: { kind: 'line-plane', line, plane: reference } },
    ]);
    const demands = new Map<string, AnglePlanRecipe['demands'][number]>();
    for (const demand of [...recipe.demands, ...spine.demands]) demands.set(stableKey(demand.binding), demand);
    result.push(
      immutable({
        ...recipe,
        id: `${recipe.id}.parallel-plane`,
        auxiliaries: { ...spine.auxiliaries, ...recipe.auxiliaries },
        planes: { ...spine.planes, ...recipe.planes },
        ruleIds: [...new Set([...recipe.ruleIds, ...spine.demands.map((demand) => demand.binding.kind)])].sort(compare),
        demands: [...demands.values()].sort((a, b) => compare(stableKey(a.binding), stableKey(b.binding))),
      }),
    );
  }
  return result;
}

/** A line of the reference plane makes a zero angle with it, and so with the plane of the same directions. */
function containedLine(g: TraceBoundaryBuilder, line: LineRef, reference: string): readonly AnglePlanRecipe[] {
  const spine = g.s.fork();
  if (!spine.contained(line, reference)) return [];
  spine.add({ kind: 'angle.line-plane-parallel', line, plane: reference, parallel: line }, [
    { kind: 'line-in-plane', line, plane: reference },
  ]);
  const recipe = spine.finish('line-plane.homothetic-contained');
  return recipe ? [recipe] : [];
}
