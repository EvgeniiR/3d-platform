/** Original-input frame for the four native midpoint introductions of a central box section. */
import { vEq } from '../../math/vec3';
import { canonicalLine, factKey, freezeSnapshot, immutable, semanticPlaneId, stableKey } from '../claim/identity';
import { validPlaneRecord } from '../claim/planes';
import { figureFaces } from '../claim/sectionTruth';
import { resolvePoint } from '../claim/truth';
import type { ProofContext, ProofSnapshot } from '../claim/types';
import { givenPlane, planeOfSlot, planeRecordOf } from '../givenPlane';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { createFigureSnapshot } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { canonicalFaces } from '../solveInputFaces';
import type { Pt, SolveInput } from '../types';
import { midpointSectionCorners } from './midpointSectionStrategies';
import { sectionCompetitionAdmission } from './competitionAdmission';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { SECTION_RULES } from './registry';
import type { SectionPlanRecipe } from './types';

export const NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE = 'native-box-midpoint-area-v1' as const;
export interface NativeMidpointSectionSourceFrame {
  readonly input: SolveInput;
  readonly recipe: SectionPlanRecipe;
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly limits: { readonly goalCorners: 3; readonly auxiliaries: 1 };
  readonly sourceProfile: typeof NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE;
}
const requireFrame: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(`Native midpoint section source: ${message}`);
};

/** This source check issues no theorem, replay receipt, finite-language or publication capability. */
export function checkNativeMidpointSectionTaskSource(task: PreparedSectionTask): NativeMidpointSectionSourceFrame {
  const input = task.input;
  requireFrame(input && (input.method ?? 'synthetic') === 'synthetic' && !input.route, 'current synthetic input without a route required');
  requireFrame(task.status === 'ready' && task.question.kind === 'section' && task.plans.length === 1, 'one selected area plan required');
  requireFrame(
    (input.targets?.section === undefined || input.targets.section === 'figure') &&
      (input.targetSlots?.target === undefined || input.targetSlots.target === 'figure'),
    'the cutting plane must refer to the original figure',
  );
  const admitted = prepareSectionSource(input, 'section');
  requireFrame(admitted.status === 'ready', 'fresh original source admission failed');
  const { base, capability, context } = admitted;
  requireFrame(
    capability.family === 'midpoint-section' &&
      (capability.orbit === 'cube-midpoint-hexagon' || capability.orbit === 'box-midpoint-hexagon') &&
      base.figure?.kind === 'box' &&
      base.figure.mode === 'edges',
    'outside the native box midpoint-hexagon family',
  );
  requireFrame(
    stableKey(task.context) === stableKey(context) &&
      stableKey(task.question) === stableKey(admitted.question) &&
      stableKey(task.capability) === stableKey(capability),
    'question, curriculum or source capability changed',
  );
  const { recipe, snapshot } = task.plans[0],
    [expected] = midpointSectionCorners(admitted);
  requireFrame(expected, 'fresh midpoint construction frame is unavailable');
  requireFrame(
    !recipe.route &&
      stableKey(recipe.auxiliaries) === stableKey(expected.auxiliaries) &&
      stableKey(recipe.goalCorners) === stableKey(expected.goalCorners) &&
      factKey({ kind: 'convex-polygon', cycle: recipe.cycle }) === factKey({ kind: 'convex-polygon', cycle: expected.cycle }),
    'the four owned midpoint definitions or section roles changed',
  );
  const native = new Set([...base.figure.bottom, ...base.figure.top]),
    original = Object.keys(base.points),
    anchors = new Set(capability.anchors);
  requireFrame(
    native.size === 8 &&
      anchors.size === 3 &&
      original.length === native.size + anchors.size &&
      original.every((point) => native.has(point) || anchors.has(point)),
    'only native vertices and the three authored midpoint anchors are admitted',
  );
  for (const record of Object.values(recipe.auxiliaries))
    requireFrame(
      record.origin === 'auxiliary' &&
        record.definition.kind === 'midpoint' &&
        native.has(record.definition.a) &&
        native.has(record.definition.b),
      'each introduction must retain its original native-endpoint midpoint definition',
    );
  requireFrame(Object.keys(recipe.auxiliaries).length === 4 && recipe.goalCorners.length === 3, 'three corners and one centre required');
  requireFrame(
    recipe.demands.length <= 512 &&
      new Set(recipe.ruleIds).size === recipe.ruleIds.length &&
      recipe.ruleIds.every((id) => SECTION_RULES.some((rule) => rule.id === id)),
    'outside the bounded registered request inventory',
  );
  validateSectionRecipeInventory(admitted, recipe);
  requireFrame(sectionCompetitionAdmission(task) === null, 'selected task admission failed');
  const constructors = freezeConstructorCatalogue(base, recipe.auxiliaries, recipe.goalCorners);
  requireFrame(constructors.ok && constructors.catalogue.entries.length === 4 && constructors.depth === 1, 'changed constructor catalogue');
  const assembled = createFigureSnapshot(admitted.scene, admitted.selected, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
  requireFrame(assembled, 'original snapshot reconstruction failed');
  const { id: _id, ...data } = assembled;
  const rebuilt = freezeSnapshot({
    ...data,
    admission: base.admission,
    section: { ...admitted.question, goalCorners: recipe.goalCorners },
    constructors: constructors.catalogue,
  });
  requireFrame(SECTION_AUTHORITY.validate(rebuilt), 'original section authority refused the reconstructed source');
  requireFrame(stableKey(snapshot) === stableKey(rebuilt), 'selected snapshot differs from the complete reconstructed source');

  // Native face names are declarations of existing parents, including metric support aliases.
  const faces = figureFaces(base.figure),
    planeFaces = new Map<string, readonly string[]>();
  requireFrame(Object.keys(snapshot.planes).length <= 25, 'native face declaration limit');
  for (const [id, plane] of Object.entries(snapshot.planes)) {
    requireFrame(validPlaneRecord(plane) && semanticPlaneId(plane) === id, 'foreign plane declaration identity');
    if (id === admitted.question.plane) continue;
    requireFrame('triple' in plane, 'support planes require three original native parents');
    const face = faces.find((face) => plane.triple.every((point) => native.has(point) && face.includes(point)));
    requireFrame(face, 'a support plane must name an actual native face');
    planeFaces.set(id, face);
  }
  requireFrame(recipe.traceEvents.length === recipe.cycle.length, 'complete boundary drawing declarations required');
  const supportingEdge = (point: string) => {
    const record = snapshot.points[point];
    requireFrame(
      record && (record.definition.kind === 'division' || record.definition.kind === 'midpoint'),
      'missing boundary point definition',
    );
    return [record.definition.a, record.definition.b] as const;
  };
  for (const [at, event] of recipe.traceEvents.entries()) {
    requireFrame(
      event.kind === 'join' && stableKey(Object.keys(event).sort()) === stableKey(['carrier', 'edge', 'kind', 'target', 'through']),
      'unsupported boundary drawing declaration',
    );
    const pair = [recipe.cycle[at], recipe.cycle[(at + 1) % recipe.cycle.length]],
      face = planeFaces.get(event.carrier);
    requireFrame(
      stableKey(event.through) === stableKey(pair) &&
        event.target === pair[1] &&
        stableKey(canonicalLine(event.edge)) === stableKey(canonicalLine(supportingEdge(event.target))) &&
        face &&
        pair.every((point) => supportingEdge(point).every((parent) => face.includes(parent))),
      'drawing declaration differs from the original ordered boundary and native face',
    );
  }

  // The actual input contains the eleven source points; the four introductions belong to the proof.
  const points = new Map(original.map((id) => [id, resolvePoint(base, id)]));
  const validPoint = (point: Pt) => {
    const position = points.get(point.id);
    return !!position && point.name === base.points[point.id].name && vEq(point.position, position);
  };
  requireFrame(
    input.allPoints?.length === original.length &&
      new Set(input.allPoints.map((point) => point.id)).size === original.length &&
      input.allPoints.every(validPoint) &&
      Object.values(input.slots).flat().every(validPoint) &&
      (input.planeNames ?? []).flat().every(validPoint),
    'input point names or positions differ from the original source',
  );
  const plane = planeOfSlot(input, 'plane');
  requireFrame(typeof plane !== 'string', 'missing current cutting plane');
  requireFrame([...plane.through, ...plane.lines.flat(), ...(plane.parallelTo ?? [])].every(validPoint), 'foreign cutting-plane points');
  const derived = givenPlane(planeRecordOf(plane), new Map(input.allPoints.map((point) => [point.id, point])));
  requireFrame(typeof derived !== 'string' && stableKey(derived.name) === stableKey(plane.name), 'cutting-plane display name changed');
  const pointId = (position: Pt['position']) => [...native].find((id) => vEq(points.get(id)!, position));
  const faceKeys = input.faces?.map((face) => {
    const cycle = face.map(pointId);
    requireFrame(
      cycle.every((point) => point !== undefined),
      'foreign input face vertex',
    );
    return factKey({ kind: 'convex-polygon', cycle: cycle as string[] });
  });
  const expectedFaces = faces.map((cycle) => factKey({ kind: 'convex-polygon', cycle }));
  requireFrame(
    faceKeys &&
      faceKeys.length === expectedFaces.length &&
      new Set(faceKeys).size === expectedFaces.length &&
      expectedFaces.every((key) => faceKeys.includes(key)) &&
      stableKey(canonicalFaces(input).faces) === stableKey(input.faces),
    'input faces or canonical traversal differ from the original box',
  );
  return immutable({
    input,
    recipe,
    snapshot,
    context,
    limits: { goalCorners: 3 as const, auxiliaries: 1 as const },
    sourceProfile: NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE,
  });
}
