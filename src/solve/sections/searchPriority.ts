/** Optimistic area work orders bounded enumeration; only replayed proof quality selects a winner. */
import { RAD_ONE, radDiv, radSign, radSub, type Rad } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { definitionParents, resolvePoint } from '../claim/truth';
import { compare, factKey, stableKey } from '../claim/identity';
import type { Cycle, ProofSnapshot, RuleRegistry } from '../claim/types';
import type { SectionPlanRecipe } from './types';

export function sectionSearchPriority(recipe: SectionPlanRecipe, registry: RuleRegistry): number {
  const costs = new Map(registry.map((rule) => [rule.id, rule.cost]));
  const key = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
  const choices = new Map<string, { work: number; children: readonly Cycle[] }[]>();
  function add(cycle: Cycle, rule: string, children: readonly Cycle[] = []) {
    const id = key(cycle),
      found = choices.get(id) ?? [];
    found.push({ work: costs.get(rule as RuleRegistry[number]['id']) ?? 1, children });
    choices.set(id, found);
  }
  for (const { binding } of recipe.demands) {
    switch (binding.kind) {
      case 'area.right-triangle':
      case 'area.base-altitude':
      case 'area.equilateral':
      case 'area.heron':
        add(binding.triangle, binding.kind);
        break;
      case 'section.area-rectangle':
      case 'section.area-parallel-bases':
      case 'section.area-trapezoid-strip':
      case 'section.area-parallelogram':
      case 'section.area-perpendicular-diagonals':
        add(binding.cycle, binding.kind);
        break;
      case 'section.area-projection':
        add(binding.cycle, binding.kind, [binding.projected]);
        break;
      case 'section.area-corner-cuts':
        add(binding.outline, binding.kind, [
          binding.rectangle,
          ...binding.cuts.map(({ corner, incoming, outgoing }): Cycle => [binding.rectangle[corner], incoming, outgoing]),
        ]);
        break;
      case 'area.regular-fan':
        add(binding.cycle, binding.kind, [[binding.centre, binding.cycle[0], binding.cycle[1]]]);
        break;
      case 'section.area-fan':
        add(binding.cycle, binding.kind, binding.triangles);
        break;
      case 'section.area-partition':
        add(binding.cycle, binding.kind, binding.parts);
        break;
      case 'section.area-homothety':
        add(binding.first, binding.kind, [binding.second]);
        break;
    }
  }
  function estimate(cycle: Cycle, active = new Set<string>()): number {
    const id = key(cycle);
    if (active.has(id)) return Infinity;
    const next = new Set(active).add(id);
    const alternatives = choices.get(id) ?? [];
    return alternatives.length
      ? Math.min(...alternatives.map(({ work, children }) => work + children.reduce((sum, child) => sum + estimate(child, next), 0)))
      : 1;
  }
  const ordinary = Object.keys(recipe.auxiliaries).filter((point) => !recipe.goalCorners.some((corner) => corner.point === point)).length;
  const work = estimate(recipe.cycle);
  // Count a demanded binding once even when several terminal formulas consume it.
  // These are enumeration estimates, never admissible pruning bounds or proof prices.
  const dependencyKey = (binding: SectionPlanRecipe['demands'][number]['binding']): string => {
    const metric = (a: string, b: string) => stableKey([binding.kind, [a, b].sort(compare)]);
    switch (binding.kind) {
      case 'metric.pythagoras':
        return metric(binding.a, binding.b);
      case 'metric.affine-length':
        return metric(binding.point, binding.vertex);
      case 'metric.equal-segment':
        return metric(...binding.second);
      case 'section.scale-length':
        return metric(...binding.first);
      case 'length.cosine':
        return metric(binding.first, binding.second);
      default:
        return stableKey(binding);
    }
  };
  const dependencies = new Map(
    recipe.demands
      .filter(({ binding }) =>
        /^(metric\.|length\.|perpendicular\.|projection\.|construction\.|section\.(scale-length|congruent-cevians))/.test(binding.kind),
      )
      .map(({ binding }) => [dependencyKey(binding), costs.get(binding.kind) ?? 1]),
  );
  return (Number.isFinite(work) ? work : 1_000_000) + ordinary + [...dependencies.values()].reduce((sum, cost) => sum + cost, 0);
}

/** Boundary-point construction ancestry groups metric/formula siblings independently of demand order. */
export function sectionSearchApproach(recipe: SectionPlanRecipe, snapshot: ProofSnapshot): string {
  const sourceLengths = Object.values(snapshot.sources).flatMap(({ claim }) =>
    claim.kind === 'length-sq' && radSign(claim.value) > 0 ? [claim.value] : [],
  );
  const scale = sourceLengths.reduce((best, value) => (radSign(radSub(value, best)) < 0 ? value : best), sourceLengths[0] ?? RAD_ONE);
  const ancestry = new Set<string>();
  const include = (point: string): void => {
    if (ancestry.has(point)) return;
    ancestry.add(point);
    const definition = snapshot.points[point]?.definition;
    if (definition) definitionParents(definition).forEach(include);
  };
  recipe.goalCorners.forEach(({ point }) => include(point));
  const capabilities = [...ancestry]
    .filter((point) => snapshot.points[point] && snapshot.points[point].definition.kind !== 'fixed')
    .map((point) => {
      const binding = snapshot.points[point].definition;
      const points = new Set<string>();
      const visit = (value: unknown): void => {
        if (typeof value === 'string' && snapshot.points[value]) points.add(value);
        else if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === 'object') Object.values(value).forEach(visit);
      };
      visit(binding);
      const ids = [...points],
        distances: Rad[] = [];
      for (let i = 0; ids.length <= 4 && i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const a = resolvePoint(snapshot, ids[i]),
            b = resolvePoint(snapshot, ids[j]);
          if (a && b) distances.push(radDiv(vLenSq(vSub(a, b)), scale) ?? vLenSq(vSub(a, b)));
        }
      const roles = ids.map((id) => [snapshot.points[id].origin, snapshot.points[id].definition.kind]);
      return [
        binding.kind,
        binding.kind === 'division' ? binding.t : null,
        roles.sort((a, b) => compare(stableKey(a), stableKey(b))),
        distances.sort((a, b) => compare(stableKey(a), stableKey(b))),
      ];
    });
  return stableKey(capabilities.sort((a, b) => compare(stableKey(a), stableKey(b))));
}
