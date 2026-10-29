import { interiorFanTriangles } from '../rules/interiorFanArea';
import { ruleAllowed } from '../claim/policy';
import { holds } from '../claim/truth';
/** Ordinary finite section consumers of the shared open triangle/length program. */
import { freezeSnapshot } from '../claim/identity';
import { polygonFans, validFanCycle } from '../claim/polygonFans';
import { factShape } from '../claim/factShape';
import type { ClaimPattern, ProofContext, ProofSnapshot, RuleRegistry, Triple } from '../claim/types';
import type { GoalGraphLimits } from '../planning/goalGraph';
import { createMetricGoalGraphCompiler } from '../planning/metricGoalGraph';
import { declareMetricPrerequisitePlanes, inspectMetricGoalCapability } from '../planning/structure/metricGoalCapabilities';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sectionGoalPolicy } from './goalPolicy';
import { createSectionRenderPolicy } from './renderPolicy';
import type { SectionPlanRecipe } from './types';

let legacyEnabled = true;
/** Engineering seam for checking the graph producer without complete legacy area continuations. */
export function withLegacySectionArea<T>(value: boolean, run: () => T): T {
  const previous = legacyEnabled;
  legacyEnabled = value;
  try {
    return run();
  } finally {
    legacyEnabled = previous;
  }
}
export function legacySectionAreaEnabled() {
  return legacyEnabled;
}
/** Source enrollment is shared by the boundary batch, including rejected/capped domains. */
export function metricSectionAreaRecipes(
  base: ProofSnapshot,
  boundaries: readonly SectionPlanRecipe[],
  context?: ProofContext,
  registry?: RuleRegistry,
) {
  const allowed = context && registry ? new Set(registry.filter((rule) => ruleAllowed(rule, context)).map((rule) => rule.id)) : null;
  const domain = inspectMetricGoalCapability(base);
  return {
    recipes: domain.capability
      ? boundaries.flatMap((boundary) => {
          const recipe = metricSectionAreaRecipe(base, boundary);
          return recipe && (!allowed || recipe.demands.every(({ binding }) => allowed.has(binding.kind))) ? [recipe] : [];
        })
      : [],
    generation: [{ ...domain.generation, id: 'section-metric-source-domain' }],
  };
}
function metricSectionAreaRecipe(base: ProofSnapshot, boundary: SectionPlanRecipe): SectionPlanRecipe | null {
  if (
    boundary.question.kind !== 'section' ||
    boundary.cycle.length < 3 ||
    boundary.cycle.length > 4 ||
    Object.keys(boundary.auxiliaries).length
  )
    return null;
  if (boundary.demands.some(({ binding }) => /^(metric\.|area\.|volume\.|distance\.|section\.area-)/.test(binding.kind))) return null;
  const { id: _id, ...data } = base;
  const declared = declareMetricPrerequisitePlanes(freezeSnapshot({ ...data, planes: { ...boundary.planes, ...base.planes } }));
  return {
    ...boundary,
    id: `graph.${boundary.id}`,
    metricAreaGraph: true,
    planes: declared.planes,
    ruleIds: [...new Set([...boundary.ruleIds, 'section.area-goal' as const, 'section.area-fan' as const])],
    demands: [
      ...boundary.demands,
      {
        binding: { kind: 'section.area-goal', plane: boundary.question.plane, cycle: boundary.cycle },
        facts: [
          { kind: 'section-boundary', plane: boundary.question.plane, cycle: boundary.cycle },
          { kind: 'polygon-area-sq', cycle: boundary.cycle },
        ],
      },
    ],
  };
}
export function compileMetricSectionAreaGraph(
  snapshot: ProofSnapshot,
  context: ProofContext,
  recipe: SectionPlanRecipe,
  registry: RuleRegistry,
  limits: Partial<GoalGraphLimits> = {},
) {
  const { cycle } = recipe,
    plane = recipe.question.plane;
  const inventory = sectionBoundaryInventory(snapshot);
  const compiler = createMetricGoalGraphCompiler(snapshot, context);
  const domain = compiler.domain;
  if (
    !SECTION_AUTHORITY.validate(snapshot) ||
    !inventory ||
    !validFanCycle(cycle) ||
    cycle.length > 4 ||
    !boundaryInventoryCycle(inventory, snapshot.section!.goalCorners, cycle) ||
    !domain.capability
  )
    throw Error('Outside the admitted metric section profile');
  const construction = recipe.demands.filter(({ binding }) => binding.kind !== 'section.area-goal');
  if (construction.some(({ binding }) => /^(metric\.|area\.|volume\.|distance\.|section\.area-)/.test(binding.kind)))
    throw Error('Section construction contains a measurement commitment');
  const compiled = compiler.compile(
    {
      roots: [{ kind: 'section-area-sq', plane, cycle }],
      publisher: {
        id: 'ordinary-metric-section-area',
        goalPolicy: sectionGoalPolicy(snapshot, context).id,
        presentation: createSectionRenderPolicy([snapshot]).id,
        requiredChapters: [],
      },
      domain: { id: 'admitted-section-triangle-quadrilateral-fans-v1', expansionDepth: 6 },
      ruleIds: ['section.area-goal', 'section.area-fan', 'section.area-interior-fan'],
      *expand(view) {
        const goal = view.goal;
        if (
          goal.kind === 'section-area-sq' &&
          goal.plane === plane &&
          factShape({ kind: 'convex-polygon', cycle: goal.cycle }) === factShape({ kind: 'convex-polygon', cycle })
        ) {
          if (!view.spend()) return;
          yield {
            binding: { kind: 'section.area-goal', plane, cycle },
            premises: [
              { kind: 'section-boundary', plane, cycle },
              { kind: 'polygon-area-sq', cycle },
            ],
            conditions: [],
          };
        }
        if (goal.kind === 'polygon-area-sq' && factShape(goal) === factShape({ kind: 'polygon-area-sq', cycle }))
          for (const triangles of polygonFans(cycle, view.spend)) {
            if (!view.spend()) return;
            yield {
              binding: { kind: 'section.area-fan', cycle, triangles },
              premises: [
                { kind: 'convex-polygon', cycle },
                ...triangles.map((triangle): ClaimPattern => ({ kind: 'triangle-area-sq', triangle: triangle as Triple })),
              ],
              conditions: [],
            };
          }
        if (goal.kind === 'polygon-area-sq' && cycle.length === 4 && factShape(goal) === factShape({ kind: 'polygon-area-sq', cycle }))
          for (const division of domain.capability!.divisions) {
            if (!view.spend()) return;
            if (
              !cycle.includes(division.a) ||
              !cycle.includes(division.b) ||
              cycle.includes(division.point) ||
              !holds(snapshot, { kind: 'in-plane', point: division.point, plane })
            )
              continue;
            yield {
              binding: { kind: 'section.area-interior-fan', cycle, centre: division.point, diagonal: [division.a, division.b] },
              premises: [
                { kind: 'convex-polygon', cycle },
                division,
                ...interiorFanTriangles(cycle, division.point).map((triangle): ClaimPattern => ({ kind: 'triangle-area-sq', triangle })),
              ],
              conditions: [],
            };
          }
      },
    },
    registry,
    construction,
    limits,
  );
  const nodes = new Map(compiled.graph.nodes.map((node) => [node.id, node.goal]));
  return {
    goalGraph: compiled.graph,
    recipe: {
      ...recipe,
      ruleIds: compiled.graph.domain.ruleIds,
      demands: [
        ...compiled.graph.seeds,
        ...compiled.graph.alternatives.map((alternative) => ({
          binding: alternative.binding,
          facts: alternative.premises.map((id) => nodes.get(id)!),
        })),
      ],
    },
    generation: [
      compiled.definitionGeneration,
      compiled.sourceDomainGeneration,
      ...(compiled.sourceCatalogueGeneration ? [compiled.sourceCatalogueGeneration] : []),
      ...(compiled.prerequisiteGeneration ? [compiled.prerequisiteGeneration] : []),
      {
        id: 'section-metric-graph',
        examined: compiled.graph.stats.examined,
        generated: compiled.graph.alternatives.length,
        capHit: compiled.graph.enumeration === 'bounded',
        limits: { ...compiled.graph.limits },
      },
    ],
  };
}
