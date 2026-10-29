/** Family consumers of the shared open metric language; all observations only enumerate checked obligations. */
import { canonicalLine, compare, freezeSnapshot, stableKey, planeId } from '../claim/identity';
import { holds } from '../claim/truth';
import { planeAnchors } from '../claim/planes';
import type {
  AngleTarget,
  BackwardView,
  BackwardObligation,
  ClaimPattern,
  ProofContext,
  ProofSnapshot,
  RuleRegistry,
  Triple,
} from '../claim/types';
import { compileMetricGoalGraph, createMetricGoalGraphJob, type MetricGoalProgram } from './metricGoalGraph';
import { declareMetricPrerequisitePlanes, inspectMetricGoalCapability } from './structure/metricGoalCapabilities';
import type { DistanceRecipe } from './distanceTypes';
import { metricGoalConstructionContexts } from './metricGoalConstructions';
import { admitConstructionWorld } from './constructionRequests';
import { activeCompetitionScope } from '../claim/competitionScope';
import { groundWorlds, type GroundingWorld } from './worldGeneration';
import { GENERATION_RESIDENCY_LIMITS, type GenerationEvent } from './generationSession';
import { disabledRecipe } from './techniques/legacy';

let legacyEnabled = true;
let graphEnabled = true;
/** Engineering scope for isolating the retained legacy preparation contracts. */
export function withMetricFamilyGoals<T>(value: boolean, run: () => T): T {
  const previous = graphEnabled;
  graphEnabled = value;
  try {
    return run();
  } finally {
    graphEnabled = previous;
  }
}

/** Engineering seam: exercise graph producers without whole-solution legacy planners. */
export function withMetricFamilyLegacy<T>(value: boolean, run: () => T): T {
  const previous = legacyEnabled;
  legacyEnabled = value;
  try {
    return run();
  } finally {
    legacyEnabled = previous;
  }
}
export function metricFamilyLegacyEnabled() {
  return legacyEnabled;
}
export const NO_METRIC_FAMILY_CONSTRUCTIONS = {
  plans: [],
  diagnostics: { attempted: 0, emitted: 0, unsupported: 0, unsearched: 0, boundary: 'school-construction' as const },
};
export type MetricFamilyGoal =
  | Extract<ClaimPattern, { kind: 'distance-to-line-sq' | 'distance-sq' | 'distance-between-lines-sq' }>
  | (Extract<ClaimPattern, { kind: 'angle' }> & { readonly target: Extract<AngleTarget, { kind: 'line-plane' }> });
const length = (segment: readonly [string, string]): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(segment) });
const row = (binding: BackwardObligation['binding'], premises: readonly ClaimPattern[]): BackwardObligation => ({
  binding,
  premises,
  conditions: [],
});
export const METRIC_FAMILY_ROLE_LIMITS = Object.freeze({ work: 1024, productions: 256 });
export function compileMetricFamilyGoal(
  snapshot: ProofSnapshot,
  context: ProofContext,
  goal: MetricFamilyGoal,
  registry: RuleRegistry,
  roleLimits: { readonly work: number; readonly productions: number } = METRIC_FAMILY_ROLE_LIMITS,
) {
  const prepared = metricFamilyProgram(snapshot, context, goal, roleLimits);
  const compiled = compileMetricGoalGraph(snapshot, context, prepared.program, registry);
  return { ...compiled, roleGeneration: prepared.generation() };
}
function metricFamilyProgram(
  snapshot: ProofSnapshot,
  context: ProofContext,
  goal: MetricFamilyGoal,
  roleLimits: { readonly work: number; readonly productions: number } = METRIC_FAMILY_ROLE_LIMITS,
  unboundedWork = false,
) {
  for (const limit of Object.values(roleLimits))
    if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid metric family role limit');
  let roleWork = 0,
    roleProductions = 0,
    roleCapHit = false;
  const tetra = goal.kind === 'distance-sq' && context.method === 'volume' ? [goal.point, ...planeAnchors(snapshot, goal.plane)] : [];
  const nativeVolume = tetra.length === 4 && tetra.every((point) => snapshot.points[point]?.definition.kind === 'fixed');
  const program: MetricGoalProgram = {
    roots: [goal],
    publisher: {
      id: `ordinary-${goal.kind}`,
      goalPolicy: 'family-method',
      presentation: 'family',
      requiredChapters: context.method === 'volume' ? ['volumes'] : [],
    },
    domain: {
      id: `admitted-metric-family-v1${nativeVolume ? '/native-tetra-lengths-v1' : ''}`,
      expansionDepth: goal.kind === 'angle' || context.method === 'volume' ? 6 : 5,
    },
    // The admitted trirectangular tetrahedron supplies its complete corner frame; unrelated
    // solid vertices otherwise multiply reverse length routes before the consumer can run.
    ...(nativeVolume ? { lengthIntermediates: tetra } : {}),
    ruleIds: [
      'distance.to-line',
      'projection.foot-line',
      'incidence.point-on-contained-line',
      'incidence.normal-projection',
      'parallel.on-line',
      'perpendicular.parallel-normal',
      'distance.perpendicular',
      'distance.zero',
      'distance.from-volume',
      'distance.lines-common-perpendicular',
      'distance.lines-volume',
      'angle.lines-directions',
      'volume.trirectangular',
      'angle.line-plane-distance',
    ],
    *expand(original) {
      const view: BackwardView = {
        ...original,
        spend() {
          if (!unboundedWork && roleWork >= roleLimits.work) {
            roleCapHit = true;
            return false;
          }
          roleWork++;
          return original.spend();
        },
      };
      for (const obligation of expandRoles(view)) {
        if (!unboundedWork && roleProductions >= roleLimits.productions) {
          roleCapHit = true;
          return;
        }
        roleProductions++;
        yield obligation;
      }
    },
  };
  return {
    program,
    generation: () => ({
      id: 'metric-family-roles',
      examined: roleWork,
      generated: roleProductions,
      capHit: roleCapHit,
      limits: unboundedWork ? {} : roleLimits,
    }),
  };
  function* expandRoles(view: BackwardView): Iterable<BackwardObligation> {
    const g = view.goal;
    if (g.kind === 'distance-between-lines-sq') {
      // Both directed roles are retained. Coordinates reject impossible roles, while
      // incidence, both perpendicularities and the measured segment remain open.
      if (context.method !== 'volume')
        for (const [first, second] of [
          [g.first, g.second],
          [g.second, g.first],
        ] as const)
          for (const p of view.points) {
            if (!view.spend()) return;
            if (!holds(snapshot, { kind: 'on-line', point: p, line: first })) continue;
            for (const q of view.points) {
              if (!view.spend()) return;
              const dropped = canonicalLine([p, q]);
              const normals = [first, second].map((line) => ({ kind: 'orthogonal-directions' as const, first: dropped, second: line }));
              if (
                p === q ||
                !holds(snapshot, { kind: 'on-line', point: q, line: second }) ||
                !normals.every((normal) => holds(snapshot, normal))
              )
                continue;
              yield row({ kind: 'distance.lines-common-perpendicular', first, second, p, q }, [
                { kind: 'on-line', point: p, line: first },
                { kind: 'on-line', point: q, line: second },
                length(dropped),
                ...normals,
              ]);
            }
          }
      if (new Set([...g.first, ...g.second]).size === 4)
        yield row({ kind: 'distance.lines-volume', first: g.first, second: g.second }, [
          { kind: 'tetra-volume-sq', tetra: [...g.first, ...g.second] },
          length(g.first),
          length(g.second),
          { kind: 'angle', target: { kind: 'lines', first: g.first, second: g.second } },
        ]);
    }
    if (g.kind === 'angle' && g.target.kind === 'lines') {
      const { first, second } = g.target;
      yield row({ kind: 'angle.lines-directions', first, second }, [{ kind: 'orthogonal-directions', first, second }]);
    }
    if (g.kind === 'distance-to-line-sq') {
      if (holds(snapshot, { kind: 'on-line', point: g.point, line: g.line }))
        yield row({ kind: 'distance.to-line', point: g.point, line: g.line, foot: g.point }, [
          { kind: 'on-line', point: g.point, line: g.line },
        ]);
      for (const foot of view.points) {
        if (!view.spend()) return;
        if (
          foot === g.point ||
          !holds(snapshot, { kind: 'on-line', point: foot, line: g.line }) ||
          !holds(snapshot, { kind: 'orthogonal-directions', first: [g.point, foot], second: g.line })
        )
          continue;
        yield row({ kind: 'distance.to-line', point: g.point, line: g.line, foot }, [
          { kind: 'foot-line', point: g.point, line: g.line, foot },
          length([g.point, foot]),
        ]);
      }
    }
    if (g.kind === 'in-plane') {
      const definition = snapshot.points[g.point]?.definition;
      if (definition?.kind === 'foot-line')
        yield row({ kind: 'incidence.point-on-contained-line', point: g.point, line: definition.line, plane: g.plane }, [
          { kind: 'on-line', point: g.point, line: definition.line },
          { kind: 'line-in-plane', line: definition.line, plane: g.plane },
        ]);
    }
    if (g.kind === 'line-perp-plane')
      for (const foot of g.line) {
        const definition = snapshot.points[foot]?.definition;
        if (
          definition?.kind !== 'foot-line' ||
          !g.line.every((point) => holds(snapshot, { kind: 'on-line', point, line: definition.line }))
        )
          continue;
        yield row({ kind: 'perpendicular.parallel-normal', line: g.line, normal: definition.line, plane: g.plane }, [
          { kind: 'parallel-directions', first: g.line, second: definition.line },
          { kind: 'line-perp-plane', line: definition.line, plane: g.plane },
        ]);
      }
    if (g.kind === 'parallel-directions')
      yield row(
        { kind: 'parallel.on-line', first: g.first, second: g.second },
        g.first.map((point) => ({ kind: 'on-line', point, line: g.second })),
      );
    if (g.kind === 'foot-line')
      yield row({ kind: 'projection.foot-line', point: g.point, line: g.line, foot: g.foot }, [
        { kind: 'on-line', point: g.foot, line: g.line },
        { kind: 'orthogonal-directions', first: canonicalLine([g.point, g.foot]), second: canonicalLine(g.line) },
      ]);
    if (g.kind === 'distance-sq') {
      if (holds(snapshot, { kind: 'in-plane', point: g.point, plane: g.plane }))
        yield row({ kind: 'distance.zero', point: g.point, plane: g.plane }, [{ kind: 'in-plane', point: g.point, plane: g.plane }]);
      if (context.method !== 'volume')
        for (const foot of view.points) {
          if (!view.spend()) return;
          if (
            foot === g.point ||
            !holds(snapshot, { kind: 'in-plane', point: foot, plane: g.plane }) ||
            !holds(snapshot, { kind: 'line-perp-plane', line: [g.point, foot], plane: g.plane })
          )
            continue;
          yield row({ kind: 'distance.perpendicular', point: g.point, foot, plane: g.plane }, [
            { kind: 'in-plane', point: foot, plane: g.plane },
            { kind: 'line-perp-plane', line: canonicalLine([g.point, foot]), plane: g.plane },
            length([g.point, foot]),
          ]);
        }
      if (context.method === 'volume') {
        const base = [...planeAnchors(snapshot, g.plane)].sort(compare);
        if (base.length === 3 && !base.includes(g.point))
          yield row({ kind: 'distance.from-volume', point: g.point, base: base as unknown as Triple, plane: g.plane }, [
            { kind: 'tetra-volume-sq', tetra: [g.point, ...base] as [string, string, string, string] },
            { kind: 'triangle-area-sq', triangle: base as unknown as Triple },
            ...base.map((point) => ({ kind: 'in-plane' as const, point, plane: g.plane })),
          ]);
      }
    }
    if (g.kind === 'tetra-volume-sq')
      for (const vertex of g.tetra) {
        if (!view.spend()) return;
        const ends = g.tetra.filter((point) => point !== vertex).sort(compare) as unknown as Triple;
        const [a, b, c] = ends.map((end) => canonicalLine([vertex, end]));
        const orthogonal = [
          { kind: 'orthogonal-directions' as const, first: a, second: b },
          { kind: 'orthogonal-directions' as const, first: a, second: c },
          { kind: 'orthogonal-directions' as const, first: b, second: c },
        ];
        if (orthogonal.every((premise) => holds(snapshot, premise)))
          yield row({ kind: 'volume.trirectangular', vertex, ends }, [length(a), length(b), length(c), ...orthogonal]);
      }
    if (g.kind === 'angle' && g.target.kind === 'line-plane') {
      const { line, plane } = g.target;
      for (const [at, far] of [line, [...line].reverse()] as [string, string][]) {
        if (!view.spend()) return;
        if (!holds(snapshot, { kind: 'in-plane', point: at, plane })) continue;
        yield row({ kind: 'angle.line-plane-distance', line, plane, at, far }, [
          { kind: 'in-plane', point: at, plane },
          { kind: 'on-line', point: at, line },
          { kind: 'on-line', point: far, line },
          { kind: 'distance-sq', point: far, plane },
          length([at, far]),
        ]);
      }
    }
  }
}
function metricFamilyWorlds(base: ProofSnapshot, context: ProofContext, goal: MetricFamilyGoal, unboundedWork = false) {
  if (!graphEnabled) return { worlds: [] as ProofSnapshot[], generation: [] };
  const sourceDomain = inspectMetricGoalCapability(base, undefined, unboundedWork);
  const generation = [{ ...sourceDomain.generation, id: 'metric-family-source-domain' }];
  if (!sourceDomain.capability) return { worlds: [] as ProofSnapshot[], generation };
  const supportedDistance = (point: string, plane: string) =>
    holds(base, { kind: 'in-plane', point, plane }) ||
    Object.keys(base.points).some(
      (foot) =>
        foot !== point &&
        holds(base, { kind: 'in-plane', point: foot, plane }) &&
        holds(base, { kind: 'line-perp-plane', line: [point, foot], plane }),
    );

  if (goal.kind === 'angle' && goal.target.kind === 'line-plane') {
    const { line, plane } = goal.target;
    if (!line.some((at, index) => holds(base, { kind: 'in-plane', point: at, plane }) && supportedDistance(line[1 - index], plane)))
      return { worlds: [] as ProofSnapshot[], generation };
  }
  if (context.method === 'volume') {
    if (goal.kind !== 'distance-sq' && goal.kind !== 'distance-between-lines-sq') return { worlds: [] as ProofSnapshot[], generation };
    const basePoints = goal.kind === 'distance-sq' ? planeAnchors(base, goal.plane) : [...goal.first, goal.second[0]];
    const tetra = goal.kind === 'distance-sq' ? [goal.point, ...basePoints] : [...goal.first, ...goal.second];
    if (
      basePoints.length !== 3 ||
      new Set(tetra).size !== 4 ||
      !tetra.some((vertex) => {
        const edges = tetra.filter((point) => point !== vertex).map((point) => canonicalLine([vertex, point]));
        return [
          [0, 1],
          [0, 2],
          [1, 2],
        ].every(([a, b]) => holds(base, { kind: 'orthogonal-directions', first: edges[a], second: edges[b] }));
      })
    )
      return { worlds: [] as ProofSnapshot[], generation };
  }

  const request =
    goal.kind === 'distance-to-line-sq'
      ? { kind: 'distance-point-line' as const, point: goal.point, line: goal.line }
      : goal.kind === 'distance-sq' && context.method !== 'volume' && !supportedDistance(goal.point, goal.plane)
        ? { kind: 'distance-point-plane' as const, point: goal.point, plane: goal.plane }
        : goal.kind === 'distance-between-lines-sq' && context.method !== 'volume'
          ? { kind: 'distance-lines' as const, first: goal.first, second: goal.second }
          : null;
  const generated = request ? metricGoalConstructionContexts(base, request, undefined, unboundedWork) : null;
  const existing = goal.kind !== 'distance-sq' || context.method === 'volume' || supportedDistance(goal.point, goal.plane);
  const worlds = [...(existing ? [base] : []), ...(generated?.contexts ?? [])];
  const normalAllowance = { bytes: activeCompetitionScope()?.generation?.residencyLimits?.bytes ?? GENERATION_RESIDENCY_LIMITS.bytes };
  const normalByteLimit = normalAllowance.bytes;
  const carriers = worlds.map((world) => {
    const declared = declareMetricPrerequisitePlanes(world);
    return goal.kind === 'distance-sq' && context.method !== 'volume'
      ? declareDistanceNormalPlanes(declared, normalAllowance, normalByteLimit)
      : { snapshot: declared, generation: null };
  });
  return {
    worlds: carriers.map(({ snapshot }) => snapshot),
    generation: [
      ...generation,
      ...(generated ? [generated.generation] : []),
      ...carriers.flatMap(({ generation }) => (generation ? [generation] : [])),
    ],
  };
}

/** The remaining angle adapter owns its legacy container; distance families use explicit descriptors. */
export function metricFamilyRecipes(base: ProofSnapshot, context: ProofContext, goal: MetricFamilyGoal) {
  const generated = metricFamilyWorlds(base, context, goal);
  const recipes: DistanceRecipe[] = generated.worlds.map((world) => ({
    id: `graph.${goal.kind}`,
    argument: context.method === 'volume' ? 'volume' : 'geometry',
    metricGoal: goal,
    planes: world.planes,
    auxiliaries: Object.fromEntries(
      Object.entries(world.points).filter(([, record]) => record.origin === 'auxiliary'),
    ) as DistanceRecipe['auxiliaries'],
    witnesses: [],
    demands: [],
    ruleIds: ['source.admit'],
    finiteOnly: true,
  }));
  return { recipes, generation: generated.generation };
}

/** Distance graph ownership never passes through an empty recipe or a focused theorem script. */
export function prepareMetricFamilyPlans(
  base: ProofSnapshot,
  context: ProofContext,
  goal: Extract<MetricFamilyGoal, { kind: 'distance-sq' | 'distance-to-line-sq' | 'distance-between-lines-sq' }>,
  registry: RuleRegistry,
  materialize: (world: ProofSnapshot) => ProofSnapshot | null,
) {
  const session = activeCompetitionScope()?.generation;
  const reconstructionTarget = activeCompetitionScope()?.reconstructionTarget;
  if (session && reconstructionTarget && !reconstructionTarget.startsWith(`graph.${goal.kind}`))
    return { plans: [] as import('./goalPlan').PreparedGoalDistancePlan[], generation: [] };
  if (session) {
    const progress = session.advance('metric-family-goals', stableKey([base, context, goal]), function* (): Generator<
      GenerationEvent<import('./goalPlan').PreparedGoalDistancePlan>,
      void
    > {
      const generated = metricFamilyWorlds(base, context, goal, true);
      yield {
        kind: 'work',
        used: Math.max(
          1,
          generated.generation.reduce((sum, stage) => sum + stage.examined, 0),
        ),
      };
      if (generated.generation.some((stage) => stage.id === 'metric-normal-carriers' && stage.capHit)) {
        yield { kind: 'resource-pause', reason: 'normal-carrier-preparation' };
        return;
      }
      const id = `graph.${goal.kind}`;
      if (disabledRecipe(id)) return;
      const worlds = [
        ...new Map(
          generated.worlds.map((world) => [
            stableKey({
              auxiliaries: Object.fromEntries(Object.entries(world.points).filter(([, record]) => record.origin === 'auxiliary')),
              planes: world.planes,
            }),
            world,
          ]),
        ).entries(),
      ]
        .sort(([a], [b]) => compare(a, b))
        .map(([, world]) => world);
      const descriptors: GroundingWorld<import('./goalPlan').PreparedGoalDistancePlan>[] = worlds.map((world, at) => ({
        id: at ? `${id}:alternative:${at + 1}` : id,
        open() {
          let snapshot = materialize(world);
          if (!snapshot) return undefined;
          snapshot = admitMetricFamilyWorld(snapshot, base);
          const prepared = metricFamilyProgram(snapshot, context, goal, undefined, true);
          const compiled = createMetricGoalGraphJob(snapshot, context, prepared.program, registry);
          const metadata = [
            compiled.definitionGeneration,
            compiled.prerequisiteGeneration,
            compiled.sourceDomainGeneration,
            compiled.sourceCatalogueGeneration,
          ].filter((stage) => !!stage);
          const pause = metadata.some((stage) => stage!.capHit && stage!.id !== 'metric-definition-domain')
            ? 'source-catalogue-residency'
            : undefined;
          return {
            job: compiled.job,
            work: metadata.reduce((sum, stage) => sum + stage!.examined, 0),
            ...(pause ? { pause } : {}),
            finish(completed) {
              return {
                snapshot,
                goalGraph: completed.graph,
                plan: {
                  id: at ? `${id}:alternative:${at + 1}` : id,
                  argument: context.method === 'volume' ? 'volume' : 'geometry',
                  renderPolicy: 'distance',
                },
              };
            },
          };
        },
      }));
      yield* groundWorlds(descriptors, () => activeCompetitionScope()?.reconstructionTarget);
    });
    return {
      plans: progress.plans,
      generation: [
        {
          id: 'metric-family-generation-session',
          examined: progress.work,
          generated: progress.plans.length,
          capHit: !!progress.resourcePause,
          limits: {},
          reasons: { ...(progress.pending ? { pending: 1 } : {}), ...(progress.resourcePause ? { [progress.resourcePause]: 1 } : {}) },
        },
      ],
    };
  }
  const generated = metricFamilyWorlds(base, context, goal);
  const generation: import('./generationAccounting').GenerationStage[] = [...generated.generation];
  const plans: import('./goalPlan').PreparedGoalDistancePlan[] = [];
  const id = `graph.${goal.kind}`;
  if (disabledRecipe(id)) return { plans, generation };
  const meaning = (world: ProofSnapshot) =>
    stableKey({
      auxiliaries: Object.fromEntries(Object.entries(world.points).filter(([, record]) => record.origin === 'auxiliary')),
      planes: world.planes,
    });
  const worlds = [...new Map(generated.worlds.map((world) => [meaning(world), world])).entries()]
    .sort(([a], [b]) => compare(a, b))
    .map(([, world]) => world);
  for (const [at, world] of worlds.entries()) {
    const snapshot = materialize(world);
    if (!snapshot) continue;
    const compiled = realizeMetricFamilyGraph(snapshot, context, goal, registry, base);
    generation.push(...compiled.generation);
    plans.push({
      snapshot: compiled.snapshot,
      goalGraph: compiled.goalGraph,
      plan: {
        id: at ? `${id}:alternative:${at + 1}` : id,
        argument: context.method === 'volume' ? 'volume' : 'geometry',
        renderPolicy: 'distance',
      },
    });
  }
  return { plans, generation };
}
export function realizeMetricFamilyGraph(
  snapshot: ProofSnapshot,
  context: ProofContext,
  goal: MetricFamilyGoal,
  registry: RuleRegistry,
  source: ProofSnapshot,
) {
  snapshot = admitMetricFamilyWorld(snapshot, source);
  const compiled = compileMetricFamilyGoal(snapshot, context, goal, registry);
  return {
    snapshot,
    goalGraph: compiled.graph,
    generation: [
      compiled.roleGeneration,
      compiled.definitionGeneration,
      compiled.sourceDomainGeneration,
      ...(compiled.sourceCatalogueGeneration ? [compiled.sourceCatalogueGeneration] : []),
      ...(compiled.prerequisiteGeneration ? [compiled.prerequisiteGeneration] : []),
      {
        id: 'metric-family-graph',
        examined: compiled.graph.stats.examined,
        generated: compiled.graph.alternatives.length,
        capHit: compiled.graph.enumeration === 'bounded',
        limits: { ...compiled.graph.limits },
      },
    ],
  };
}

function admitMetricFamilyWorld(snapshot: ProofSnapshot, source: ProofSnapshot): ProofSnapshot {
  if (
    stableKey(source.admission) !== stableKey(snapshot.admission) ||
    Object.entries(source.points).some(([point, record]) => stableKey(snapshot.points[point]) !== stableKey(record))
  )
    throw Error('Metric family construction source mismatch');
  const auxiliaries = Object.fromEntries(Object.entries(snapshot.points).filter(([, record]) => record.origin === 'auxiliary'));
  if (Object.keys(auxiliaries).length) {
    const admitted = admitConstructionWorld(source, auxiliaries, { auxiliaries: 1, depth: 1, enumeration: 32 });
    if (!admitted.ok) throw Error('Invalid metric family constructor context');
    const { id: _id, ...data } = snapshot;
    snapshot = freezeSnapshot({ ...data, constructors: snapshot.constructors ?? admitted.snapshot.constructors });
  }
  return snapshot;
}

/** Normal obligations retain source carriers; auxiliary subcarriers transfer through incidence. */

/** A normal proof may need a section carrier through its direction and another source point. */
function declareDistanceNormalPlanes(snapshot: ProofSnapshot, allowance: { bytes: number }, byteLimit: number) {
  let examined = 0,
    capHit = false;
  const planes = { ...snapshot.planes };
  const points = Object.keys(snapshot.points).filter((point) => snapshot.points[point].definition.kind === 'fixed');
  carriers: for (const record of Object.values(snapshot.points)) {
    const definition = record.definition;
    if (record.origin !== 'auxiliary' || definition.kind !== 'foot-line') continue;
    const normal = definition.line;
    for (const plane of Object.keys(snapshot.planes)) {
      if (!holds(snapshot, { kind: 'line-perp-plane', line: normal, plane })) continue;
      const anchors = planeAnchors(snapshot, plane);
      for (let a = 0; a < anchors.length; a++)
        for (let b = a + 1; b < anchors.length; b++) {
          const direction = canonicalLine([anchors[a], anchors[b]]);
          for (const third of points) {
            examined++;
            if (normal.includes(third)) continue;
            const triple = [...normal, third] as Triple;
            const candidate = planeId(triple);
            if (planes[candidate]) continue;
            // Reserve retained carrier content before allocating its snapshot; all
            // worlds in this acquisition share the unchanged preparation envelope.
            const bytes = 2 * stableKey({ [candidate]: { triple } }).length;
            if (bytes > allowance.bytes) {
              capHit = true;
              break carriers;
            }
            const { id: _sourceId, ...data } = snapshot;
            const proposed = freezeSnapshot({ ...data, planes: { ...planes, [candidate]: { triple } } });
            if (holds(proposed, { kind: 'line-perp-plane', line: direction, plane: candidate })) {
              allowance.bytes -= bytes;
              planes[candidate] = { triple };
            }
          }
        }
    }
  }
  const { id: _id, ...data } = snapshot;
  return {
    snapshot: freezeSnapshot({ ...data, planes }),
    generation: {
      id: 'metric-normal-carriers',
      examined,
      generated: Object.keys(planes).length - Object.keys(snapshot.planes).length,
      capHit,
      limits: { carrierTriples: (points.length * (points.length - 1) * (points.length - 2)) / 6, bytes: byteLimit },
    },
  };
}
