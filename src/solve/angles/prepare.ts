import { observePhase } from '../observation';
import { retainedPointPlane, ordinaryPointPlaneInput } from '../planning/pointPlaneInput';
import { constructionGenerationStages } from '../planning/goalConstructions';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { NO_TECHNIQUES, planTechniques } from '../planning/techniques/plan';
import {
  budgetConstructionSources,
  constructLineAngleGoals,
  constructLinePlaneAngleGoals,
  constructPlaneAngleGoals,
  supportedGoalConstructions,
} from '../planning/goalConstructions';
import { figureVertices } from '../claim/sectionTruth';
/** Original-source admission and structural capability selection precede bounded angle search. */
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { compare, immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { FigureSource, PlaneRecord, PointDefinition, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { routeKey } from '../routes';
import type { Pt, SolveInput } from '../types';
import { ANGLE_PLANNERS, ANGLE_RULES } from './registry';
import type { AngleKind, AnglePreparation, AngleQuestion } from './types';

function nativePoints(source: FigureSource): readonly string[] {
  return figureVertices(source);
}
interface ParsedQuestion {
  readonly question: AngleQuestion;
  readonly points: readonly Pt[];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
}
type ParseResult = ParsedQuestion | Extract<AnglePreparation, { status: 'invalid-input' | 'outside-framework' }>;
function readQuestion(kind: AngleKind, input: SolveInput): ParseResult {
  const fields =
    kind === 'angle-lines'
      ? ['l1', 'l2']
      : kind === 'angle-line-plane'
        ? ['line', 'plane']
        : kind === 'angle-planes'
          ? ['plane1', 'plane2']
          : ['edge', 'p1', 'p2'];
  const sizes = kind === 'angle-lines' ? [2, 2] : kind === 'angle-line-plane' ? [2, 3] : kind === 'angle-planes' ? [3, 3] : [2, 1, 1];
  const retained = kind === 'angle-line-plane' && input.planes?.plane ? retainedPointPlane(input, 'plane') : null;
  if (fields.some((field) => input.planes?.[field]) && !retained) return { status: 'outside-framework', reason: 'plane-form' };
  if (
    Object.keys(input.unresolved ?? {}).length ||
    fields.some((field, at) => !(retained && field === 'plane') && input.slots[field]?.length !== sizes[at])
  )
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  const points = fields.flatMap((field) => (retained && field === 'plane' ? retained.points : input.slots[field]));
  const planes: Record<string, PlaneRecord> = {};
  function line(field: string): readonly [string, string] | null {
    const [a, b] = input.slots[field];
    return a.id !== b.id && !vEq(a.position, b.position) ? [a.id, b.id] : null;
  }
  function plane(points: readonly Pt[]): string | null {
    if (new Set(points.map((point) => point.id)).size !== 3 || !planeFromPoints(points[0].position, points[1].position, points[2].position))
      return null;
    const triple = points.map((point) => point.id) as unknown as Triple;
    const id = planeId(triple);
    const written = input.planeNames?.find(
      (named) =>
        named.length === 3 && new Set(named.map((point) => point.id)).size === 3 && named.every((point) => triple.includes(point.id)),
    );
    planes[id] ??= { triple, displayOrder: (written ?? points).map((point) => point.id) as unknown as Triple };
    return id;
  }
  let question: AngleQuestion;
  if (kind === 'angle-lines') {
    const first = line('l1'),
      second = line('l2');
    if (!first || !second) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'lines', first, second } };
  } else if (kind === 'angle-line-plane') {
    const carrier = line('line'),
      face = retained ? retained.id : plane(input.slots.plane);
    if (retained) planes[retained.id] = retained.record;
    if (!carrier || !face) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'line-plane', line: carrier, plane: face } };
  } else if (kind === 'angle-planes') {
    const first = plane(input.slots.plane1),
      second = plane(input.slots.plane2);
    if (!first || !second) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'planes', first, second } };
  } else {
    const edge = line('edge');
    if (!edge || !plane([...input.slots.edge, ...input.slots.p1]) || !plane([...input.slots.edge, ...input.slots.p2]))
      return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'dihedral', edge, first: input.slots.p1[0].id, second: input.slots.p2[0].id } };
  }
  return { question, points, planes };
}

/** The first slice admits native points and authored midpoint/ratio closure, never coordinate auxiliaries. */
export function prepareAngle(kind: AngleKind, input: SolveInput): AnglePreparation {
  return observePhase('preparation', () => {
    const ordinary = ordinaryPointPlaneInput(input, kind === 'angle-planes' ? ['plane1', 'plane2'] : []);
    if (typeof ordinary === 'string')
      return ordinary === 'plane-form' ? { status: 'outside-framework', reason: ordinary } : { status: 'invalid-input', reason: ordinary };
    input = ordinary;
    if (input.method && input.method !== 'synthetic' && !(kind === 'angle-line-plane' && input.method === 'volume'))
      return { status: 'outside-framework', reason: 'method' };
    const parsed = readQuestion(kind, input);
    if ('status' in parsed) return parsed;
    if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
    const scene = structuredClone(input.scene);
    const source = checkedFigureSource(scene, parsed.planes);
    if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
      return { status: 'outside-framework', reason: 'source-mode' };
    const native = nativePoints(source),
      nativeSet = new Set(native);
    const selected = [...new Set(parsed.points.map((point) => point.id))].sort(compare);
    function allowedClosure(ids: readonly string[]): 'invalid' | 'outside' | 'allowed' {
      const closure = selectedDefinitionClosure(scene, ids);
      if (!closure) return 'invalid';
      for (const id of closure) {
        const point = scene.points.find((point) => point.id === id)!;
        if (!nativeSet.has(id) && !['midpoint', 'on-line', 'ratio'].includes(point.def.kind)) return 'outside';
      }
      return 'allowed';
    }
    const closure = allowedClosure(selected);
    if (closure === 'invalid') return { status: 'invalid-input', reason: 'definitions' };
    if (closure === 'outside') return { status: 'outside-framework', reason: 'closure' };
    const base = createFigureSnapshot(scene, selected, parsed.planes, {});
    if (!base) return { status: 'invalid-input', reason: 'definitions' };
    for (const point of parsed.points) {
      const position = resolvePoint(base, point.id);
      if (!position || !vEq(position, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
    }
    const context = proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'perpendicularity',
      method: input.method === 'volume' ? 'volume' : 'synthetic',
      allowBeyondSyllabus: false,
    });
    const planner = ANGLE_PLANNERS[kind];
    const specialized = planner?.(immutable({ question: parsed.question, base, context, route: input.route })) ?? [];
    if (new Set(specialized.map((recipe) => recipe.id)).size !== specialized.length)
      throw new Error('Angle planner must declare uniquely named recipes');
    const generated =
      context.method === 'synthetic' && !input.route
        ? parsed.question.kind === 'angle-lines'
          ? constructLineAngleGoals(base, parsed.question.target)
          : parsed.question.kind === 'angle-line-plane'
            ? constructLinePlaneAngleGoals(base, parsed.question.target)
            : constructPlaneAngleGoals(base, parsed.question.target)
        : undefined;
    const generation = generated ? supportedGoalConstructions(generated, ANGLE_RULES) : undefined;
    const techniques = input.route
      ? NO_TECHNIQUES
      : planTechniques({ kind: 'angle', target: parsed.question.target }, base, context, ANGLE_RULES);
    let recipes = recipeAlternatives([...specialized, ...techniques.plans, ...(generation?.plans ?? [])]);
    if (input.route) recipes = recipes.filter((recipe) => recipe.route && routeKey(recipe.route) === routeKey(input.route!));
    const sourceBudget = budgetConstructionSources(recipes, generation?.diagnostics, (recipe) => recipe.auxiliaryAllowance ?? 3);
    recipes = sourceBudget.plans;
    if (!recipes.length)
      return {
        status: 'outside-framework',
        reason: input.route ? 'route' : sourceBudget.diagnostics.unsearched ? 'generation-budget' : 'configuration',
        ...(input.route ? {} : { generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages] }),
      };
    if (new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
      throw new Error('Angle planner must declare uniquely named recipes');
    const plans = [];
    for (const recipe of recipes) {
      if (recipe.demands.some((demand) => !recipe.ruleIds.includes(demand.binding.kind)))
        throw new Error('Invalid standalone angle recipe');
      const witnesses = [...new Set([...selected, ...recipe.witnesses])].sort(compare);
      const closure = allowedClosure(witnesses);
      if (closure === 'invalid') return { status: 'invalid-input', reason: 'definitions' };
      if (closure === 'outside') return { status: 'outside-framework', reason: 'closure' };
      for (const [id, record] of Object.entries(base.planes)) {
        if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(record))
          throw new Error('Angle recipe rewrites an existing plane definition');
      }
      const snapshot = createFigureSnapshot(scene, witnesses, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
      if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
      plans.push({ recipe, snapshot });
    }
    const closureIds = selectedDefinitionClosure(scene, selected)!;
    const closureKinds = [...new Set([...closureIds].map((id) => base.points[id].definition.kind))].sort(
      compare,
    ) as PointDefinition['kind'][];
    const pointRecords = base.points;
    function role(id: string): unknown {
      const at = native.indexOf(id);
      if (at >= 0) return ['native', at];
      const definition = pointRecords[id].definition;
      if (definition.kind !== 'division') throw new Error('Unsupported selected angle role');
      return ['division', role(definition.a), role(definition.b)];
    }
    return immutable({
      status: 'ready',
      generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
      question: parsed.question,
      context,
      plans,
      capability: {
        generation: sourceBudget.diagnostics,
        partition: stableKey([
          kind,
          source.kind,
          source.mode,
          parsed.points.map((point) => role(point.id)),
          closureKinds,
          recipes.map((recipe) => recipe.id).sort(compare),
        ]),
        sourceKind: source.kind,
        sourceMode: source.mode,
        closureKinds,
        recipeIds: recipes.map((recipe) => recipe.id).sort(compare),
        route: input.route,
      },
    });
  });
}
