/** Bounded section admission from the original task; planners supply requests, not facts. */
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { canonicalLine, factKey, freezeSnapshot, immutable, semanticPlaneId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePlane } from '../claim/truth';
import type { ProofContext, ProofSnapshot } from '../claim/types';
import { planeOfSlot, planeRecordOf } from '../givenPlane';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import {
  SECTION_AUTHORITY,
  homotheticSectionCycle,
  parallelFaceSectionCycle,
  midpointSectionCycle,
  sectionCapability,
  sectionPlaneRecord,
  type SectionCapability,
} from '../rules/sectionSources';
import { routeKey } from '../routes';
import type { SolveInput } from '../types';
import type { SectionPlanner, SectionPlanRecipe } from './types';

export interface PreparedSectionPlan {
  readonly recipe: SectionPlanRecipe;
  readonly snapshot: ProofSnapshot;
  readonly limits: { readonly goalCorners: number; readonly auxiliaries: 3 };
}
export interface PreparedSectionTask {
  readonly status: 'ready';
  readonly question: SectionPlanRecipe['question'];
  readonly context: ProofContext;
  readonly capability: SectionCapability;
  readonly plans: readonly PreparedSectionPlan[];
}
export type SectionPreparation =
  | PreparedSectionTask
  | { readonly status: 'outside-framework'; readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'target' }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

/** Inject only implemented finite planners. Empty requests do not advertise a complete solver. */
export function prepareSection(
  input: SolveInput,
  kind: SectionPlanRecipe['question']['kind'],
  planners: SectionPlanner | readonly SectionPlanner[],
): SectionPreparation {
  const method = input.method ?? 'synthetic';
  if (method !== 'synthetic' && method !== 'traces') return { status: 'outside-framework', reason: 'method' };
  if (input.targets?.target && input.targets.target !== 'figure') return { status: 'outside-framework', reason: 'target' };
  if (Object.keys(input.unresolved ?? {}).length) return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene);
  const source = checkedFigureSource(scene);
  if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
    return { status: 'outside-framework', reason: 'source-mode' };
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { status: 'invalid-input', reason: 'fields' };
  const linePairs = given.lines.every((line) => line.length === 2);
  const validRoles =
    given.form === 'points'
      ? given.through.length >= 3 && given.lines.length === 0 && given.parallelTo === null
      : given.form === 'parallel-plane'
        ? given.through.length === 1 && given.lines.length === 0 && !!given.parallelTo && given.parallelTo.length >= 3
        : given.form === 'parallel-line'
          ? given.through.length === 2 && given.lines.length === 1 && linePairs && given.parallelTo === null
          : given.form === 'parallel-lines' &&
            given.through.length === 1 &&
            given.lines.length === 2 &&
            linePairs &&
            given.parallelTo === null;
  if (!validRoles) return { status: 'invalid-input', reason: 'fields' };
  const ref = planeRecordOf(given),
    record = sectionPlaneRecord(ref);
  if (!record) return { status: 'outside-framework', reason: 'configuration' };
  const selected = [...new Set(ref.refs)].sort();
  const closure = selectedDefinitionClosure(scene, selected),
    resolved = resolveScene(scene);
  if (!closure || [...closure].some((id) => !resolved.byId.get(id)?.position)) return { status: 'invalid-input', reason: 'definitions' };
  const points = [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? []), ...(input.slots.plane ?? [])];
  if (stableKey((input.slots.plane ?? []).map((p) => p.id)) !== stableKey(given.through.map((p) => p.id)))
    return { status: 'invalid-input', reason: 'fields' };
  if (points.some((p) => !resolved.byId.get(p.id)?.position || !vEq(resolved.byId.get(p.id)!.position!, p.position)))
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const native = new Set(
    source.kind === 'box' || source.kind === 'regular-prism'
      ? [...source.bottom, ...source.top]
      : source.kind === 'regular-pyramid'
        ? [...source.base, source.apex]
        : source.kind === 'regular-octahedron'
          ? [...source.equator, ...source.poles]
          : source.vertices,
  );
  if (
    [...closure].some(
      (id) => !native.has(id) && !['midpoint', 'on-line', 'ratio'].includes(scene.points.find((p) => p.id === id)!.def.kind),
    )
  )
    return { status: 'outside-framework', reason: 'closure' };
  const plane = semanticPlaneId(record),
    question = { kind, plane };
  const figure = createFigureSnapshot(scene, selected, { [plane]: record }, {});
  if (!figure) return { status: 'invalid-input', reason: 'geometry' };
  const { id: _baseId, ...baseData } = figure;
  const base = freezeSnapshot({
    ...baseData,
    admission: { ...figure.admission!, question: { kind, plane: ref } },
    section: { ...question, goalCorners: [] },
  });
  const actual = resolvePlane(base, plane);
  if (
    !actual ||
    vIsZero(given.plane.normal) ||
    !vIsZero(vCross(actual.normal, given.plane.normal)) ||
    !radIsZero(vDot(actual.normal, vSub(given.plane.point, actual.point)))
  )
    return { status: 'invalid-input', reason: 'geometry' };
  const capability = sectionCapability(base);
  if (!capability || !SECTION_AUTHORITY.validate(base)) return { status: 'outside-framework', reason: 'configuration' };
  // Preserve the caller's actual curriculum; taskChapter's broader mapping belongs to task assembly.
  const context = proofContext({ chapter: input.chapter ?? 'perpendicularity', method, allowBeyondSyllabus: false });
  let recipes = (typeof planners === 'function' ? [planners] : planners).flatMap((planner) =>
    planner(immutable({ base, context, question, route: input.route })),
  );
  if (input.route) recipes = recipes.filter((recipe) => recipe.route && routeKey(recipe.route) === routeKey(input.route!));
  if (!recipes.length) return { status: 'outside-framework', reason: input.route ? 'route' : 'configuration' };
  if (recipes.length > 2 || new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
    throw new Error('Section planners must supply one or two uniquely named recipes');
  const plans: PreparedSectionPlan[] = recipes.map((recipe) => {
    const corners = new Set(recipe.goalCorners.map((p) => p.point));
    const edges =
      capability.family === 'parallel-face-section' || capability.family === 'midpoint-section'
        ? capability.boundary.flatMap((slot) => ('edge' in slot ? [slot.edge] : []))
        : capability.family === 'homothetic-section'
          ? capability.rays.filter((ray) => ray.given === null).map((ray) => ray.edge)
          : capability.family === 'native-section'
            ? []
            : capability.family === 'cube-parallel-triangle'
              ? ([
                  [capability.roles.A, capability.roles.B],
                  [capability.roles.B, capability.roles.C],
                  [capability.roles.C, capability.roles.C1],
                  [capability.roles.C1, capability.roles.D1],
                  [capability.roles.A1, capability.roles.D1],
                ] as const)
              : ([
                  [capability.roles.S, capability.roles.D],
                  [capability.roles.S, capability.roles.A],
                ] as const);
    const edgeKeys = (values: readonly (readonly [string, string])[]) => values.map((edge) => stableKey(canonicalLine(edge))).sort();
    const givenCorners =
      capability.family === 'parallel-face-section' || capability.family === 'midpoint-section'
        ? capability.boundary.flatMap((slot) => ('point' in slot ? [slot.point] : []))
        : capability.family === 'homothetic-section'
          ? capability.rays.flatMap((ray) => (ray.given ? [ray.given] : []))
          : capability.family === 'native-section'
            ? capability.cycle
            : capability.family === 'cube-parallel-triangle'
              ? [capability.roles.K]
              : [capability.roles.M, capability.roles.C];
    const expectedCycle =
      capability.family === 'midpoint-section'
        ? midpointSectionCycle(capability, recipe.goalCorners)
        : capability.family === 'parallel-face-section'
          ? parallelFaceSectionCycle(capability, recipe.goalCorners)
          : capability.family === 'homothetic-section'
            ? homotheticSectionCycle(capability, recipe.goalCorners)
            : capability.family === 'native-section'
              ? capability.cycle
              : recipe.cycle;
    if (!expectedCycle) throw new Error('Invalid bounded section recipe');
    if (
      stableKey(recipe.question) !== stableKey(question) ||
      factKey({ kind: 'convex-polygon', cycle: recipe.cycle }) !== factKey({ kind: 'convex-polygon', cycle: expectedCycle }) ||
      recipe.goalCorners.length !== capability.goalCorners ||
      corners.size !== capability.goalCorners ||
      stableKey(edgeKeys(recipe.goalCorners.map((p) => p.edge))) !== stableKey(edgeKeys(edges)) ||
      Object.keys(recipe.auxiliaries).filter((id) => !corners.has(id)).length > 3 ||
      recipe.demands.some((demand) => !recipe.ruleIds.includes(demand.binding.kind)) ||
      new Set(recipe.cycle).size !== recipe.cycle.length ||
      stableKey([...recipe.cycle].sort()) !== stableKey([...givenCorners, ...corners].sort())
    )
      throw new Error('Invalid bounded section recipe');
    for (const [id, p] of Object.entries(base.planes))
      if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(p)) throw new Error('Section recipe rewrites a retained plane');
    const assembled = createFigureSnapshot(scene, selected, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
    if (!assembled) throw new Error('Invalid section recipe definitions');
    const { id: _planId, ...planData } = assembled;
    const snapshot = freezeSnapshot({ ...planData, admission: base.admission, section: { ...question, goalCorners: recipe.goalCorners } });
    if (!SECTION_AUTHORITY.validate(snapshot)) throw new Error('Invalid section recipe authority');
    return { recipe, snapshot, limits: { goalCorners: capability.goalCorners, auxiliaries: 3 } };
  });
  return immutable({ status: 'ready', question, context, capability, plans });
}
