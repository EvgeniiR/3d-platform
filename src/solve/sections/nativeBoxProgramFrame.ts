/** Shared native-box declaration and task-frame checks. These checks issue no proof capability. */
import { vEq } from '../../math/vec3';
import { factKey, semanticPlaneId, stableKey } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import { holds, resolvePoint } from '../claim/truth';
import type { ObjectivePlan, ProofContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { givenPlane, planeOfSlot, planeRecordOf } from '../givenPlane';
import { canonicalFaces } from '../solveInputFaces';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { sectionCompetitionAdmission } from './competitionAdmission';
import { SECTION_RULES } from './registry';
import { readNativeProgramQuantity } from './nativeProgramQuantity';
import { recognizeNativeBoxProgramFamily } from './nativeBoxProgramFamily';
import { authenticateSectionArgumentSnapshot } from './argumentSource';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';

const requireDeclarations: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(message);
};

/** All objects are already fixed in the authorized context; these names assert no new geometric fact. */
function checkDeclarations(
  frame: {
    readonly snapshot: ProofSnapshot;
    readonly context: ProofContext;
    readonly plane: string;
    readonly quantityKind: string;
    readonly quantity?: unknown;
  },
  currentFaceNames = false,
) {
  const { snapshot, context } = frame,
    figure = snapshot.figure;
  const quantity = currentFaceNames ? readNativeProgramQuantity(frame.quantity) : undefined;
  requireDeclarations(
    figure?.kind === 'box' &&
      figure.mode === 'edges' &&
      context.method === 'synthetic' &&
      (currentFaceNames ? quantity?.status === 'ready' && frame.quantityKind === quantity.quantity.kind : frame.quantityKind === 'plain'),
    currentFaceNames ? 'Supported native box quantity required' : 'Plain-scale native box source required',
  );
  const native = new Set([...figure.bottom, ...figure.top]);
  requireDeclarations(native.size === 8 && Object.keys(snapshot.points).length === 8, 'No added point is admitted');
  for (const [id, point] of Object.entries(snapshot.points))
    requireDeclarations(
      native.has(id) && point.origin === 'given' && point.definition.kind === 'fixed',
      'Only original native vertices are admitted',
    );
  requireDeclarations(
    snapshot.constructors?.entries.length === 0 && snapshot.section?.goalCorners.length === 0,
    'No constructor or introduced corner is admitted',
  );
  requireDeclarations(
    currentFaceNames ? Object.keys(snapshot.planes).length <= 25 : Object.keys(snapshot.planes).length === 7,
    currentFaceNames ? 'Native face declaration name limit' : 'Expected question carrier and six native face names',
  );
  const question = snapshot.planes[frame.plane],
    anchors = [figure.bottom[0], figure.bottom[2], figure.top[0]];
  requireDeclarations(
    question &&
      'triple' in question &&
      question.triple.length === 3 &&
      new Set(question.triple).size === 3 &&
      (currentFaceNames
        ? recognizeNativeBoxProgramFamily(figure, question.triple) !== null
        : anchors.every((id) => question.triple.includes(id))),
    'Outside the native diagonal section frame',
  );
  const faces = figureFaces(figure),
    seen = new Set<number>(),
    result = [];
  for (const [id, plane] of Object.entries(snapshot.planes)) {
    requireDeclarations(semanticPlaneId(plane) === id, 'Foreign plane declaration identity');
    if (id === frame.plane) continue;
    requireDeclarations(
      'triple' in plane && plane.triple.length === 3 && new Set(plane.triple).size === 3,
      'A native face name requires three distinct original parents',
    );
    const face = faces.findIndex((face) => plane.triple.every((point) => native.has(point) && face.includes(point)));
    requireDeclarations(face >= 0 && (currentFaceNames || !seen.has(face)), 'A generated plane must name one distinct original face');
    requireDeclarations(holds(snapshot, { kind: 'noncollinear', triangle: plane.triple }), 'Degenerate native face declaration');
    seen.add(face);
    result.push({ id, parents: plane.triple, face: faces[face] });
  }
  requireDeclarations(currentFaceNames || seen.size === 6, 'Missing native face declaration');
  requireDeclarations(
    Object.keys(snapshot.sources).length === 12 &&
      Object.values(snapshot.sources).every((source) => source.origin.kind === 'template' && source.origin.clause === 'stated-box-edge'),
    'Only the original box template edge givens are admitted',
  );
  return { native, planes: result };
}

/** Legacy captured archive scope: exactly six distinct face names and the question plane. */
export function checkNativeBoxProgramDeclarations(frame: Parameters<typeof checkDeclarations>[0]) {
  return checkDeclarations(frame);
}
/** Production scope retains every current face name, including literal aliases and unused names. */
export function checkNativeBoxProgramSourceDeclarations(frame: Parameters<typeof checkDeclarations>[0]) {
  return checkDeclarations(frame, true);
}

const requireFrame: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(`Strict section frame: ${message}`);
};

/** Validate a newly declared current frame; a copied task shape does not authenticate its source. */
function checkTaskFrame(
  task: PreparedSectionTask,
  plan: Pick<ObjectivePlan, 'id' | 'snapshot'>,
  proof?: ReplayedProof,
  nativeTraceMetadata = false,
): void {
  const input = task.input;
  requireFrame(input && input.method === 'synthetic', 'current synthetic input required');
  if (nativeTraceMetadata) requireFrame(readNativeProgramQuantity(input.scale).status === 'ready', 'unsupported native program quantity');
  else requireFrame(stableKey(input.scale ?? { kind: 'plain' }) === stableKey({ kind: 'plain' }), 'outside the plain-scale envelope');
  requireFrame(
    (input.targets?.section === undefined || input.targets.section === 'figure') &&
      (input.targetSlots?.target === undefined || input.targetSlots.target === 'figure'),
    'section target differs from the native box',
  );
  const admitted = prepareSectionSource(input, 'section');
  requireFrame(admitted.status === 'ready', 'current source admission failed');
  let snapshot: ProofSnapshot;
  if (task.ordinary && task.plans.length === 0) {
    snapshot = task.ordinary.source;
    requireFrame(stableKey(snapshot) === stableKey(plan.snapshot), 'foreign native source snapshot');
    const authenticated = authenticateSectionArgumentSnapshot(admitted, { auxiliaries: {}, goalCorners: [], planes: snapshot.planes });
    requireFrame(
      authenticated && stableKey(authenticated) === stableKey(snapshot) && SECTION_AUTHORITY.validate(snapshot),
      'native source is not the current authenticated original declaration',
    );
    requireFrame(
      stableKey(task.context) === stableKey(admitted.context) &&
        stableKey(task.question) === stableKey(admitted.question) &&
        stableKey(task.ordinary.context) === stableKey(task.context),
      'native source question or curriculum changed',
    );
    requireFrame(
      !proof || (stableKey(proof.context) === stableKey(task.context) && sectionGoalPolicy(snapshot, task.context).accept(snapshot, proof)),
      'native proof does not answer the original section question',
    );
    checkNativeBoxProgramSourceDeclarations({
      snapshot,
      context: task.context,
      plane: task.question.plane,
      quantityKind: input.scale?.kind ?? 'plain',
      quantity: input.scale,
    });
  } else {
    const selected = task.plans.filter((item) => item.recipe.id === plan.id);
    requireFrame(selected.length === 1 && stableKey(selected[0].snapshot) === stableKey(plan.snapshot), 'foreign selected plan');
    const { recipe } = selected[0];
    snapshot = selected[0].snapshot;
    requireFrame(
      stableKey(task.context) === stableKey(admitted.context) &&
        (!proof || stableKey(task.context) === stableKey(proof.context)) &&
        stableKey(task.question) === stableKey(admitted.question) &&
        stableKey(task.capability) === stableKey(admitted.capability),
      'question, curriculum or source capability changed',
    );
    for (const key of ['admission', 'figure', 'sources', 'reservedNames'] as const)
      requireFrame(stableKey(snapshot[key]) === stableKey(admitted.base[key]), `original ${key} changed`);
    for (const key of ['points', 'planes'] as const)
      for (const [id, record] of Object.entries(admitted.base[key]))
        requireFrame(stableKey(snapshot[key][id]) === stableKey(record), 'original point, authored name or named plane order changed');
    validateSectionRecipeInventory(admitted, recipe);
    requireFrame(
      stableKey(recipe.auxiliaries) ===
        stableKey(Object.fromEntries(Object.entries(snapshot.points).filter(([, p]) => p.origin === 'auxiliary'))) &&
        stableKey({ ...recipe.planes, ...admitted.base.planes }) === stableKey(snapshot.planes) &&
        new Set(recipe.ruleIds).size === recipe.ruleIds.length &&
        recipe.ruleIds.every((id) => SECTION_RULES.some((rule) => rule.id === id)) &&
        (!proof || proof.applications.every((app) => recipe.ruleIds.includes(app.rule))) &&
        (nativeTraceMetadata || recipe.traceEvents.length === 0) &&
        stableKey(recipe.route) === stableKey(input.route),
      'recipe auxiliary, plane or rule inventory differs from the selected source',
    );
    requireFrame(sectionCompetitionAdmission(task) === null, 'current recipe competition admission failed');
  }
  const native = Object.keys(snapshot.points);
  const points = proof?.points ?? Object.fromEntries(native.map((id) => [id, resolvePoint(snapshot, id)]));
  const validPoint = (point: NonNullable<typeof input.allPoints>[number]) =>
    !!snapshot.points[point.id] &&
    point.name === snapshot.points[point.id].name &&
    !!points[point.id] &&
    vEq(point.position, points[point.id]!);
  requireFrame(
    input.allPoints?.length === native.length &&
      new Set(input.allPoints.map((p) => p.id)).size === native.length &&
      input.allPoints.every(validPoint) &&
      Object.values(input.slots).flat().every(validPoint) &&
      (input.planeNames ?? []).flat().every(validPoint),
    'input point positions or authored names differ from the checked source',
  );
  const plane = planeOfSlot(input, 'plane');
  requireFrame(typeof plane !== 'string', 'missing current cutting plane');
  requireFrame([...plane.through, ...plane.lines.flat(), ...(plane.parallelTo ?? [])].every(validPoint), 'foreign named plane points');
  const derived = givenPlane(planeRecordOf(plane), new Map(input.allPoints!.map((point) => [point.id, point])));
  requireFrame(
    typeof derived !== 'string' && stableKey(derived.name) === stableKey(plane.name),
    'cutting-plane display or TeX name changed',
  );
  const pointId = (position: ReplayedProof['points'][string]) => native.find((id) => points[id] && vEq(points[id]!, position));
  const faceKeys = input.faces?.map((face) => {
    const cycle = face.map(pointId);
    requireFrame(
      cycle.every((id) => id !== undefined),
      'foreign input face vertex',
    );
    return factKey({ kind: 'convex-polygon', cycle: cycle as string[] });
  });
  const expectedFaces = figureFaces(snapshot.figure!).map((cycle) => factKey({ kind: 'convex-polygon', cycle }));
  requireFrame(
    faceKeys &&
      faceKeys.length === expectedFaces.length &&
      new Set(faceKeys).size === expectedFaces.length &&
      expectedFaces.every((key) => faceKeys.includes(key)) &&
      stableKey(canonicalFaces(input).faces) === stableKey(input.faces),
    'input faces or canonical traversal differ from the original box',
  );
}

/** Validate current input and one selected world before any proof exists. No theorem is admitted here. */
export function checkNativeBoxProgramTaskSource(task: PreparedSectionTask): void {
  if (task.ordinary && task.plans.length === 0) {
    checkTaskFrame(task, { id: task.ordinary.owner, snapshot: task.ordinary.source }, undefined, true);
    return;
  }
  requireFrame(task.plans.length === 1, 'one selected source world required');
  const selected = task.plans[0];
  checkTaskFrame(task, { id: selected.recipe.id, snapshot: selected.snapshot }, undefined, true);
  checkNativeJoinMetadata(task, selected.recipe.id);
}

/** The legacy checked-proof frame preserves its proof-specific guards. */
export function checkNativeBoxSectionTaskFrame(task: PreparedSectionTask, plan: ObjectivePlan, proof: ReplayedProof): void {
  checkTaskFrame(task, plan, proof);
}

/** Native planned joins describe existing objects; they are never hypotheses or proof steps. */
function checkNativeJoinMetadata(task: PreparedSectionTask, planId: string): void {
  const selected = task.plans.find((item) => item.recipe.id === planId);
  requireFrame(selected, 'missing native program plan');
  const { recipe, snapshot } = selected;
  const scope = checkNativeBoxProgramSourceDeclarations({
    snapshot,
    context: task.context,
    plane: task.question.plane,
    quantityKind: task.input?.scale?.kind ?? 'plain',
    quantity: task.input?.scale,
  });
  if (!recipe.traceEvents.length) return;
  requireFrame(recipe.traceEvents.length === recipe.cycle.length, 'native join inventory differs from the requested boundary');
  const edgeKey = (edge: readonly string[]) => stableKey([...edge].sort());
  const edges = new Set(
    figureFaces(snapshot.figure!).flatMap((face) => face.map((point, index) => edgeKey([point, face[(index + 1) % face.length]]))),
  );
  for (const [index, event] of recipe.traceEvents.entries()) {
    requireFrame(
      event.kind === 'join' && stableKey(Object.keys(event).sort()) === stableKey(['carrier', 'edge', 'kind', 'target', 'through']),
      'unsupported native drawing declaration',
    );
    if (event.kind !== 'join') throw Error('Unsupported native drawing declaration');
    const face = scope.planes.find((plane) => plane.id === event.carrier)?.face;
    const expected = [recipe.cycle[index], recipe.cycle[(index + 1) % recipe.cycle.length]];
    requireFrame(
      event.through.length === 2 &&
        new Set(event.through).size === 2 &&
        stableKey(event.through) === stableKey(expected) &&
        event.target === expected[1],
      'native join differs from the requested ordered boundary',
    );
    requireFrame(
      face && event.through.every((point) => scope.native.has(point) && face.includes(point)),
      'native join names a foreign face or point',
    );
    requireFrame(
      event.edge.length === 2 &&
        new Set(event.edge).size === 2 &&
        event.edge.every((point) => scope.native.has(point)) &&
        event.edge.includes(event.target) &&
        edges.has(edgeKey(event.edge)),
      'native join target is not an original box edge',
    );
  }
}

/** Additive P0 frame: retain checked native drawing declarations without admitting them as facts. */
export function checkNativeBoxProgramTaskFrame(task: PreparedSectionTask, plan: ObjectivePlan, proof: ReplayedProof): void {
  checkTaskFrame(task, plan, proof, true);
  if (!task.ordinary || task.plans.length) checkNativeJoinMetadata(task, plan.id);
}
