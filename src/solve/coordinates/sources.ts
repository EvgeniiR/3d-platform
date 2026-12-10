/** Coordinate admission reads active original givens and independently verifies the native template. */
import { coordinateRegularTable, type CoordinateRegularSource } from './regularSources';
import { crossSection } from '../../geometry/section';
import { resolvePlaneDef, type PlaneRef } from '../../model/planeRef';
import { planeOfSlot, planeRecordOf } from '../givenPlane';
import { coordinateAffineClosure, OutsideCoordinateSlice } from './affineSources';
import { CoordinateLimitError, CoordinateBudget } from './budget';
import { coordinateDefinition, coordinateDisplay, coordinateModelPlane, coordinatePlaneRoles, coordinateTarget } from './semanticPlanes';
import { radSign } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { figureFollowsTemplate } from '../../model/sceneTemplate';
import { templateNativeSlots } from '../../model/templateNativeSlots';
import { getTemplate, statedParams, templateBuildContext } from '../../model/templates';
import type { Scene } from '../../model/types';
import { compare, immutable, stableKey } from '../claim/identity';
import type { GivenPlane, SolveInput } from '../types';
import type { CoordinateEdge, CoordinatePreparation, CoordinateRequest, CoordinateSource, CoordinateOptions } from './types';

export const coordinateEdge = (a: string, b: string): CoordinateEdge => (compare(a, b) < 0 ? [a, b] : [b, a]);
const FACE_SLOTS = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];

function rebuild(original: Scene, display: PlaneRef, budget?: CoordinateBudget): CoordinateSource | null {
  // Model helpers cache by scene identity: a fresh copy is essential at every untrusted admission.
  const scene = structuredClone(original);
  const id = scene.template?.id;
  if (
    (id !== 'cube' && id !== 'box' && id !== 'prism' && id !== 'pyramid') ||
    scene.points.length > 256 ||
    new Set(scene.points.map((p) => p.id)).size !== scene.points.length
  )
    return null;
  const template = getTemplate(id)!;
  const context = templateBuildContext(template, scene.template!.params);
  const regularKind = id === 'prism' || id === 'pyramid';
  const mode = regularKind ? 'regular-direct' : context.choice('definition');
  let regular: CoordinateRegularSource | undefined;
  let dimensions;
  if (regularKind) {
    const n = Number(context.choice('n'));
    if (
      (id === 'prism' && n !== 3) ||
      (id === 'pyramid' && n !== 4) ||
      context.choice('baseMeasure') !== 'side' ||
      (id === 'pyramid' && context.choice('heightMode') !== 'height')
    )
      return null;
    const origin = context.choice('origin');
    if (origin !== 'vertex' && origin !== 'center') return null;
    regular = { kind: id, n: n as 3 | 4, origin, side: context.value('a'), height: context.value('h') };
    dimensions = [regular.side, regular.side, regular.height];
  } else {
    if (mode !== (id === 'cube' ? 'edge' : 'edges')) return null;
    const parameters = statedParams(template, scene.template!.params).map((p) => p.key);
    if (stableKey(parameters) !== stableKey(id === 'cube' ? ['a'] : ['a', 'b', 'c'])) return null;
    dimensions =
      id === 'cube'
        ? [context.value('a'), context.value('a'), context.value('a')]
        : [context.value('a'), context.value('b'), context.value('c')];
  }
  if (dimensions.some((v) => radSign(v) <= 0)) return null;
  const slots = templateNativeSlots(template, scene);
  if (!slots?.complete || slots.points.length !== (regular ? (regular.kind === 'prism' ? 6 : 5) : 8) || !figureFollowsTemplate(scene))
    return null;
  const resolved = resolveScene(scene);
  const points: CoordinateSource['points'][string][] = [];
  const vertices: string[] = [];
  for (const [at, point] of slots.points.entries()) {
    if (!point || point.role !== 'vertex' || point.def.kind !== 'coords') return null;
    const actual = resolved.byId.get(point.id)?.position;
    if (!actual || !vEq(actual, slots.built.points[at].position)) return null;
    vertices.push(point.id);
    points.push({ name: point.name, position: actual });
  }
  if (regular && coordinateRegularTable(regular).vertices.some((position, i) => !vEq(position, points[i].position))) return null;
  const target = coordinateTarget(display);
  if (!target) return null;
  const closure = coordinateAffineClosure(
    scene,
    Object.fromEntries(vertices.map((p, i) => [p, points[i]])),
    coordinatePlaneRoles(coordinateDefinition(target)),
    resolved,
    budget,
  );
  const plane = resolvePlaneDef(
    coordinateModelPlane(coordinateDefinition(target)),
    (p) => closure.points[p] ?? { error: 'Missing point' },
    (p) => p,
  );
  if (!plane.ok) return null;
  const faceSlots = regular
    ? regular.kind === 'prism'
      ? [
          [0, 1, 2],
          [3, 4, 5],
          [0, 1, 4, 3],
          [1, 2, 5, 4],
          [2, 0, 3, 5],
        ]
      : [
          [0, 1, 2, 3],
          [0, 1, 4],
          [1, 2, 4],
          [2, 3, 4],
          [3, 0, 4],
        ]
    : FACE_SLOTS;
  const faces = faceSlots.map((face) => face.map((i) => vertices[i]));
  const edgeMap = new Map<string, CoordinateEdge>();
  for (const face of faces)
    for (let i = 0; i < face.length; i++) {
      const edge = coordinateEdge(face[i], face[(i + 1) % face.length]);
      edgeMap.set(stableKey(edge), edge);
    }
  const edges = [...edgeMap.values()].sort((a, b) => compare(stableKey(a), stableKey(b)));
  const lengths: CoordinateSource['lengths'][number][] = [];
  const nativeEdge = (a: number, b: number, axis: number) => {
    const parameter = id === 'cube' ? 'a' : (['a', 'b', 'c'] as const)[axis];
    const givenEnd = id === 'cube' ? 1 : [1, 3, 4][axis];
    lengths.push({
      edge: coordinateEdge(vertices[a], vertices[b]),
      givenEdge: coordinateEdge(vertices[0], vertices[givenEnd]),
      parameter,
      value: dimensions[axis],
    });
  };
  if (!regular) for (const shift of [0, 4]) for (let i = 0; i < 4; i++) nativeEdge(shift + i, shift + ((i + 1) % 4), i % 2);
  if (!regular) for (let i = 0; i < 4; i++) nativeEdge(i, i + 4, 2);
  lengths.sort((a, b) => compare(stableKey(a.edge), stableKey(b.edge)));
  scene.points.sort((a, b) => compare(a.id, b.id));
  const data: Omit<CoordinateSource, 'fingerprint'> = {
    originalScene: scene,
    template: id,
    mode: regular ? 'regular-direct' : id === 'cube' ? 'edge' : 'edges',
    ...(regular ? { regular } : {}),
    vertices,
    points: closure.points,
    ...(Object.keys(closure.divisions).length ? { divisions: closure.divisions } : {}),
    lengths,
    faces,
    edges,
    target,
    reservedNames: scene.points.map((p) => p.name).sort(compare),
  };
  // Lossless canonical identity, not a hash whose collision could authorize a different source.
  return immutable({ ...data, fingerprint: `coordinate-source:${stableKey(data)}` });
}

export function validateCoordinateSource(source: CoordinateSource, budget?: CoordinateBudget): boolean {
  try {
    const rebuilt = rebuild(source.originalScene, coordinateDisplay(source.target), budget);
    return !!rebuilt && stableKey(rebuilt) === stableKey(source);
  } catch (error) {
    if (error instanceof CoordinateLimitError) throw error;
    return false;
  }
}

function validRoles(given: GivenPlane): boolean {
  if (given.lines.some((line) => line.length !== 2)) return false;
  switch (given.form) {
    case 'points':
      return given.through.length === 3 && !given.lines.length && given.parallelTo === null;
    case 'parallel-line':
      return given.through.length === 2 && given.lines.length === 1 && given.parallelTo === null;
    case 'parallel-lines':
      return given.through.length === 1 && given.lines.length === 2 && given.parallelTo === null;
    case 'parallel-plane':
      return (
        given.through.length === 1 &&
        !given.lines.length &&
        !!given.parallelTo &&
        given.parallelTo.length >= 3 &&
        given.parallelTo.length <= 40
      );
    case 'perpendicular-line':
      return false;
  }
}
const supplied = (given: GivenPlane) => [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])];
const samePlane = (actual: GivenPlane['plane'], given: GivenPlane['plane']): boolean =>
  !vIsZero(given.normal) &&
  vIsZero(vCross(actual.normal, given.normal)) &&
  radSign(vDot(actual.normal, vSub(given.point, actual.point))) === 0;

/** A caller may supply an exact plane using points outside Scene. Its provenance cannot enter this source language. */
function externalPlaneBoundary(
  input: SolveInput,
  given: GivenPlane,
  declared: GivenPlane,
  native: readonly string[],
  budget?: CoordinateBudget,
): CoordinatePreparation | null {
  const scene = input.scene!,
    records = new Map(scene.points.map((point) => [point.id, point]));
  if (supplied(given).every((point) => records.has(point.id))) return null;
  // Missing source roles are outside only after checking the native givens and every supplied scene identity.
  // In particular, an external role must not turn a stale native point or supplied normal into a legacy retry.
  if (!rebuild(scene, { refs: native.slice(0, 3) }, budget)) return { status: 'refused', reason: 'source' };
  const resolved = resolveScene(structuredClone(scene)),
    roles = new Map<string, (typeof given.through)[number]>();
  for (const point of [...supplied(given), ...supplied(declared), ...(input.allPoints ?? [])]) {
    const record = records.get(point.id),
      actual = resolved.byId.get(point.id)?.position;
    if (record && (!actual || record.name !== point.name || !vEq(actual, point.position))) return { status: 'refused', reason: 'input' };
    const earlier = roles.get(point.id);
    if (earlier && (earlier.name !== point.name || !vEq(earlier.position, point.position))) return { status: 'refused', reason: 'input' };
    roles.set(point.id, point);
  }
  const target = coordinateTarget(planeRecordOf(given));
  if (!target) return { status: 'refused', reason: 'plane' };
  const actual = resolvePlaneDef(
    coordinateModelPlane(coordinateDefinition(target)),
    (id) => roles.get(id) ?? { error: 'Missing supplied plane role' },
    (id) => id,
  );
  if (!actual.ok || ![given, declared].every((plane) => samePlane(actual.plane, plane.plane)))
    return { status: 'refused', reason: 'plane' };
  return { status: 'outside-slice' };
}
export function prepareCoordinate(input: SolveInput, request: CoordinateRequest, options: CoordinateOptions = {}): CoordinatePreparation {
  const scene = input.scene,
    c2 = options.slice === 'c2a';
  if (
    !scene ||
    !(c2 ? ['cube', 'box', 'prism', 'pyramid'] : ['cube', 'box']).includes(scene.template?.id ?? '') ||
    request.kind !== 'section' ||
    (input.method !== undefined && input.method !== 'coordinate') ||
    (!c2 && request.given.form !== 'points') ||
    (input.targets?.section && input.targets.section !== 'figure')
  )
    return { status: 'outside-slice' };
  const budget = options.budget ?? (c2 ? new CoordinateBudget() : undefined);
  try {
    const context = templateBuildContext(getTemplate(scene.template!.id)!, scene.template!.params);
    const regular = ['prism', 'pyramid'].includes(scene.template!.id);
    if (
      regular &&
      ((scene.template!.id === 'prism' ? scene.template!.params.n !== '3' : scene.template!.params.n !== '4') ||
        context.choice('baseMeasure') !== 'side' ||
        (scene.template!.id === 'pyramid' && context.choice('heightMode') !== 'height'))
    )
      return { status: 'outside-slice' };
    if (!regular && context.choice('definition') !== (scene.template!.id === 'cube' ? 'edge' : 'edges')) return { status: 'outside-slice' };
    if (scene.points.length > 256) {
      budget?.recordCap('points');
      return { status: 'refused', reason: 'limit' };
    }
    budget?.bound('points', scene.points.length);
    const given = request.given;
    if (!validRoles(given)) return { status: 'refused', reason: 'plane' };
    const declared = planeOfSlot(input, 'plane');
    if (typeof declared === 'string' || !validRoles(declared)) return { status: 'refused', reason: 'input' };
    const display = planeRecordOf(given);
    if (stableKey(planeRecordOf(declared)) !== stableKey(display)) return { status: 'refused', reason: 'input' };
    const slots = templateNativeSlots(getTemplate(scene.template!.id)!, structuredClone(scene));
    if (!slots?.complete) return { status: 'refused', reason: 'source' };
    if (!c2 && !given.through.every((p) => slots.points.some((native) => native?.id === p.id))) return { status: 'outside-slice' };
    if (input.surfaceError || (input.unresolved && Object.keys(input.unresolved).length)) return { status: 'refused', reason: 'input' };
    if (c2) {
      const external = externalPlaneBoundary(
        input,
        given,
        declared,
        slots.points.map((point) => point!.id),
        budget,
      );
      if (external) return external;
    }
    const source = rebuild(scene, display, budget);
    if (!source) return { status: 'refused', reason: 'source' };
    const records = new Map(scene.points.map((point) => [point.id, point])),
      resolved = resolveScene(structuredClone(scene));
    for (const p of [...supplied(declared), ...supplied(given), ...(input.allPoints ?? [])]) {
      const record = records.get(p.id),
        checked = source.points[p.id] ?? (record ? { name: record.name, position: resolved.byId.get(p.id)?.position } : undefined);
      if (checked && (!checked.position || !vEq(p.position, checked.position) || p.name !== checked.name))
        return { status: 'refused', reason: 'input' };
    }
    const actual = resolvePlaneDef(
      coordinateModelPlane(coordinateDefinition(source.target)),
      (p) => source.points[p],
      (p) => p,
    );
    if (!actual.ok || [given, declared].some((p) => !samePlane(actual.plane, p.plane))) return { status: 'refused', reason: 'plane' };
    if (c2) {
      budget?.spend(source.edges.length * 32 + 114 * 32);
      const contact = crossSection(
        source.faces.map((face) => face.map((p) => source.points[p].position)),
        actual.plane,
      );
      if (!contact.ok || contact.section.kind !== 'polygon') return { status: 'outside-slice' };
    }
    return { status: 'ready', source };
  } catch (error) {
    if (error instanceof CoordinateLimitError) budget?.recordCap(error.cap);
    if (error instanceof OutsideCoordinateSlice) return { status: 'outside-slice' };
    return { status: 'refused', reason: error instanceof CoordinateLimitError ? 'limit' : 'source' };
  }
}
