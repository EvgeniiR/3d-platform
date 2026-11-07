import { tr } from '../../i18n/messages';
/**
 * What the add-point form knows without drawing anything: the kinds of point, the typed inputs,
 * which of them each kind needs, whether the form is complete, and the definition it stands for.
 */

import { tryParseExact } from '../../math/parse';
import type { V3 } from '../../math/vec3';
import { heightShareInRange, latitudeInRange } from '../../model/bodySurface';
import { parseAnglePart, parseRatioPart } from '../../model/definitions';
import { recognizeFaceCenter } from '../../model/faceCenter';
import { faceSupport, FACE_KINDS, type FaceKind } from '../../model/faceCircles';
import type { FigureFace } from '../../model/figure';
import { resolveBodies } from '../../model/bodies';
import { recognizePolyhedronCenter } from '../../model/polyhedronCenter';
import { resolveScene } from '../../model/resolveScene';
import { coneSphere, polyhedronSphere } from '../../model/sphereCenters';
import { faceRefsForDisplay } from '../../model/sceneNames';
import { triangleCentre } from '../../model/triangleCentres';
import type { InscriptionKind, PointDef, ResolvedScene, Scene, SceneBody, TriangleCentre } from '../../model/types';
import { ratioFieldsStatus } from './ratioFields';

export type DerivedKind =
  | 'coords'
  | 'midpoint'
  | 'ratio'
  | 'polyhedron-center'
  | 'insphere-center'
  | 'circumsphere-center'
  | 'cone-insphere-center'
  | 'cone-circumsphere-center'
  | FaceKind
  | 'foot-plane'
  | 'foot-line'
  | 'reflect-point'
  | 'reflect-plane'
  | 'rim-angle'
  | 'sphere-angle'
  | 'side-angle'
  | TriangleKind;

/** A centre of the triangle on three points of the scene, as the form names the way of defining it. */
export type TriangleKind = `triangle-${TriangleCentre}`;

export function isTriangleKind(kind: DerivedKind): kind is TriangleKind {
  return kind.startsWith('triangle-');
}

/** The centre a triangle kind stands for, or null for any other kind. */
export function triangleCentreOf(kind: DerivedKind): TriangleCentre | null {
  return isTriangleKind(kind) ? (kind.slice('triangle-'.length) as TriangleCentre) : null;
}

export function isFaceKind(kind: DerivedKind): kind is FaceKind {
  return (FACE_KINDS as readonly string[]).includes(kind);
}

/** Everything the teacher has typed or chosen in the form, whichever kind is shown. */
export interface DerivedPointInputs {
  kind: DerivedKind;
  /** The first end of a segment, or the centre of a symmetry; the second vertex of a triangle. */
  first: string;
  /** The second end of a segment; the third vertex of a triangle. */
  second: string;
  /** The point that is projected or reflected; the first vertex of a triangle. */
  source: string;
  faceKey: string;
  bodyId: string;
  cap: 'base' | 'top';
  angle: string;
  latitude: string;
  share: string;
  m: string;
  n: string;
  coords: { x: string; y: string; z: string };
}

export const INITIAL_POINT_INPUTS: DerivedPointInputs = {
  kind: 'midpoint',
  first: '',
  second: '',
  source: '',
  faceKey: '',
  bodyId: '',
  cap: 'base',
  angle: '0',
  latitude: '0',
  share: '1/2',
  m: '1',
  n: '1',
  coords: { x: '0', y: '0', z: '0' },
};

/** The inputs a way of defining a point asks for. */
export function pointKindNeeds(kind: DerivedKind) {
  const rim = kind === 'rim-angle';
  const side = kind === 'side-angle';
  const sphereAngle = kind === 'sphere-angle';
  return {
    coords: kind === 'coords',
    polyhedronCenter: kind === 'polyhedron-center',
    polyhedronSphere: kind === 'insphere-center' || kind === 'circumsphere-center',
    // The centre of a sphere about a cone: a body to choose and nothing else to type.
    coneSphere: kind === 'cone-insphere-center' || kind === 'cone-circumsphere-center',
    ends: kind === 'midpoint' || kind === 'ratio' || kind === 'foot-line',
    ratio: kind === 'ratio',
    source: kind === 'foot-plane' || kind === 'reflect-plane' || kind === 'foot-line' || kind === 'reflect-point',
    center: kind === 'reflect-point',
    plane: kind === 'foot-plane' || kind === 'reflect-plane',
    triangle: triangleCentreOf(kind) !== null,
    rim,
    side,
    sphereAngle,
    body: rim || side || sphereAngle,
  };
}

export type PointKindNeeds = ReturnType<typeof pointKindNeeds>;

/** Whether the body belongs to the surface the kind speaks of: only a sphere has latitude, only the others a base or a side. */
export function bodyFitsKind(kind: DerivedKind, body: SceneBody): boolean {
  if (kind === 'cone-insphere-center' || kind === 'cone-circumsphere-center') return body.kind === 'cone';
  return kind === 'sphere-angle' ? body.kind === 'sphere' : body.kind !== 'sphere';
}

/** Which sphere of a polyhedron or a cone a kind of point is the centre of. */
export function sphereOfKind(kind: DerivedKind): InscriptionKind | null {
  if (kind === 'insphere-center' || kind === 'cone-insphere-center') return 'inscribed';
  if (kind === 'circumsphere-center' || kind === 'cone-circumsphere-center') return 'circumscribed';
  return null;
}

/** The centre of the sphere inscribed in or circumscribed about the figure: the definition, or why there is none. */
export function polyhedronSphereOf(
  scene: Scene,
  resolved: ResolvedScene,
  sphere: InscriptionKind,
): { support: { supported: true } | { supported: false; reason: string }; def: PointDef | null } {
  const refs = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const hull = refs.flatMap((id) => {
    const position = resolved.byId.get(id)?.position;
    return position ? [{ id, position }] : [];
  });
  if (hull.length !== refs.length) return { support: { supported: false, reason: tr('Сначала исправьте координаты вершин.') }, def: null };
  const outcome = polyhedronSphere(hull, sphere);
  return outcome.ok
    ? { support: { supported: true }, def: { kind: 'polyhedron-sphere-center', sphere, refs } }
    : { support: { supported: false, reason: outcome.reason }, def: null };
}

/** The centre of the sphere inscribed in or circumscribed about a cone, or why it cannot be built. */
export function coneSphereStatus(scene: Scene, bodyId: string, sphere: InscriptionKind): { ok: true } | { ok: false; reason: string } {
  const body = resolveBodies(scene, resolveScene(scene)).find((item) => item.id === bodyId);
  if (!body?.geometry || body.geometry.kind !== 'cone') return { ok: false, reason: body?.error ?? tr('Сначала добавьте конус.') };
  const outcome = coneSphere(body.geometry, sphere);
  return outcome.ok ? { ok: true } : { ok: false, reason: outcome.reason };
}

/** The centre of the whole figure, as far as its vertices say it: the definition, or why there is none. */
export function polyhedronCenterOf(
  scene: Scene,
  resolved: ResolvedScene,
): { support: { supported: true; label: string } | { supported: false; reason: string }; def: PointDef | null } {
  const refs = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const positions = refs.map((id) => resolved.byId.get(id)?.position ?? null);
  const support = positions.some((position) => position === null)
    ? { supported: false as const, reason: tr('Сначала исправьте координаты вершин.') }
    : recognizePolyhedronCenter(positions as V3[]);
  return {
    support,
    def: support.supported ? { kind: 'polyhedron-center', refs, definition: support.definition } : null,
  };
}

/** The angle, latitude and height-share fields of a point on a round body, and what they say together. */
export function bodyAnglesStatus(needs: PointKindNeeds, inputs: Pick<DerivedPointInputs, 'angle' | 'latitude' | 'share'>) {
  // Angles are signed exact multiples of 15°. Height shares remain non-negative ratios.
  const angle = needs.body ? parseAnglePart(inputs.angle) : null;
  const latitude = needs.sphereAngle ? parseAnglePart(inputs.latitude) : null;
  const share = needs.side ? parseRatioPart(inputs.share) : null;
  const latitudeOutside = latitude?.ok === true && !latitudeInRange(latitude.value);
  const shareOutside = share?.ok === true && !heightShareInRange(share.value);
  const error =
    angle && !angle.ok
      ? angle.error
      : latitude && !latitude.ok
        ? latitude.error
        : latitudeOutside
          ? tr('Широта должна быть от −90° до 90°')
          : share && !share.ok
            ? share.error
            : shareOutside
              ? tr('Доля высоты должна быть от 0 до 1')
              : null;
  const valid =
    (angle === null || angle.ok) && (latitude === null || latitude.ok) && (share === null || share.ok) && !latitudeOutside && !shareOutside;
  return { angle, latitude, share, latitudeOutside, shareOutside, error, valid };
}

/** What the form is looking at besides its inputs: the scene's facts the inputs are checked against. */
export interface DerivedPointEnvironment {
  scene: Scene;
  /** The solid the form's surface kind refers to, once chosen. */
  chosenBody: SceneBody | undefined;
  selectedFace: FigureFace | undefined;
  /** The definition of the figure's centre, or null when there is none. */
  centerDef: PointDef | null;
  /** The definition of the centre of the figure's sphere that the chosen kind speaks of, or null when there is none. */
  sphereDef?: PointDef | null;
  /** Where the scene's points stand, for the kinds whose existence depends on it. */
  resolved?: ResolvedScene;
}

/**
 * Whether the three chosen vertices have the centre the kind names: three different points, not on one line, and a
 * centre the exact numbers hold. `reason` is the words of the refusal, empty while the vertices are not all chosen.
 */
export function triangleStatus(
  inputs: Pick<DerivedPointInputs, 'kind' | 'source' | 'first' | 'second'>,
  resolved: ResolvedScene | undefined,
): { ok: true } | { ok: false; reason: string } {
  const centre = triangleCentreOf(inputs.kind);
  const refs = [inputs.source, inputs.first, inputs.second];
  if (centre === null || refs.some((ref) => ref === '')) return { ok: false, reason: '' };
  if (new Set(refs).size !== 3) return { ok: false, reason: tr('Нужны три разные точки') };
  const corners = refs.map((ref) => resolved?.byId.get(ref)?.position ?? null);
  if (corners.some((corner) => corner === null)) return { ok: false, reason: tr('У одной из вершин нет координат') };
  const outcome = triangleCentre(centre, [corners[0]!, corners[1]!, corners[2]!]);
  return outcome.ok ? { ok: true } : { ok: false, reason: outcome.reason };
}

/** The ratio terms of a ratio point: their parses and the first thing wrong with them. */
export function ratioInputStatus(inputs: Pick<DerivedPointInputs, 'm' | 'n'>) {
  const status = ratioFieldsStatus(inputs.m, inputs.n);
  const error = !status.m.ok ? status.m.error : !status.n.ok ? status.n.error : status.sharedError;
  return { ...status, error };
}

/** Whether the form has been filled in far enough to state a definition at all. */
export function pointFormReady(inputs: DerivedPointInputs, needs: PointKindNeeds, env: DerivedPointEnvironment): boolean {
  const { kind, first, second, source, coords } = inputs;
  const endpointsValid = first !== '' && second !== '' && first !== second;
  if (needs.polyhedronCenter) return env.centerDef !== null;
  if (needs.polyhedronSphere) return (env.sphereDef ?? null) !== null;
  if (needs.coneSphere) {
    const sphere = sphereOfKind(kind);
    return env.chosenBody !== undefined && sphere !== null && coneSphereStatus(env.scene, env.chosenBody.id, sphere).ok;
  }
  if (needs.coords) return (['x', 'y', 'z'] as const).every((axis) => tryParseExact(coords[axis]).ok);
  if (isFaceKind(kind)) return env.selectedFace !== undefined;
  if (needs.body) return env.chosenBody !== undefined && bodyAnglesStatus(needs, inputs).valid;
  if (needs.triangle) return triangleStatus(inputs, env.resolved).ok;
  if (needs.center) return source !== '' && first !== '' && source !== first;
  if (needs.plane) return source !== '' && env.selectedFace !== undefined;
  if (kind === 'foot-line') return source !== '' && endpointsValid;
  if (kind === 'ratio') return endpointsValid && ratioInputStatus(inputs).error === null;
  return endpointsValid;
}

/**
 * The definition the filled-in form stands for, or null while it stands for none.
 *
 * The form asks it before the click as well as at it: a construction the scene already
 * holds is our own point, and offering to build it a second time only to answer with a
 * refusal is worse than saying so where the button is. The centre of the figure has said
 * it that way from the start; `sameDefinition` (`src/model/definitions.ts`) recognizes the rest.
 */
export function pendingPointDefinition(inputs: DerivedPointInputs, env: DerivedPointEnvironment): PointDef | null {
  const { kind, first, second, source, bodyId, cap, angle, latitude, share, m, n, coords } = inputs;
  const { scene, chosenBody, selectedFace, centerDef } = env;
  if (kind === 'polyhedron-center') return centerDef;
  if (kind === 'insphere-center' || kind === 'circumsphere-center') return env.sphereDef ?? null;
  if (kind === 'cone-insphere-center' || kind === 'cone-circumsphere-center') {
    const sphere = sphereOfKind(kind);
    return chosenBody && sphere ? { kind: 'cone-sphere-center', sphere, bodyId } : null;
  }
  if (kind === 'coords') return { kind: 'coords', x: coords.x, y: coords.y, z: coords.z };
  if (kind === 'midpoint') return { kind: 'midpoint', a: first, b: second };
  if (kind === 'ratio') return { kind: 'ratio', a: first, b: second, m, n };
  if (isTriangleKind(kind))
    return { kind: 'triangle-point', centre: kind.slice('triangle-'.length) as TriangleCentre, refs: [source, first, second] };
  if (kind === 'reflect-point') return { kind: 'reflect-point', point: source, center: first };
  if (kind === 'foot-line') return { kind: 'foot-line', point: source, a: first, b: second };
  if (kind === 'rim-angle') {
    if (!chosenBody) return null;
    // A cone has no upper base — the choice is simply not offered.
    return { kind: 'rim-angle', bodyId, cap: chosenBody.kind === 'cylinder' || chosenBody.kind === 'frustum' ? cap : 'base', angle };
  }
  if (kind === 'side-angle') return chosenBody ? { kind: 'side-angle', bodyId, angle, t: share } : null;
  if (kind === 'sphere-angle') return chosenBody ? { kind: 'sphere-angle', bodyId, latitude, longitude: angle } : null;
  if (!selectedFace) return null;
  if (kind === 'foot-plane' || kind === 'reflect-plane') {
    return { kind, point: source, refs: faceRefsForDisplay(scene, selectedFace.ids) };
  }
  if (kind === 'face-center') {
    const support = recognizeFaceCenter(selectedFace.positions);
    if (!support.supported) return null;
    return { kind: 'face-center', refs: faceRefsForDisplay(scene, selectedFace.ids), definition: support.definition };
  }
  return { kind, refs: faceRefsForDisplay(scene, selectedFace.ids) };
}

/** Prerequisites for choosing an operation, independent of the form's partly entered operands. */
export function pointKindPrerequisite(
  kind: DerivedKind,
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
): string | null {
  const needs = pointKindNeeds(kind);
  const points = scene.points.filter((point) => Boolean(resolved.byId.get(point.id)?.position) && !resolved.byId.get(point.id)?.error);
  if (needs.polyhedronCenter) {
    const center = polyhedronCenterOf(scene, resolved);
    return center.support.supported ? null : center.support.reason;
  }
  if (needs.polyhedronSphere) {
    const found = polyhedronSphereOf(scene, resolved, sphereOfKind(kind) as InscriptionKind);
    return found.support.supported ? null : found.support.reason;
  }
  if (needs.coneSphere && !scene.bodies.some((body) => bodyFitsKind(kind, body))) return tr('Сначала добавьте конус.');
  if (needs.body && !scene.bodies.some((body) => bodyFitsKind(kind, body)))
    return needs.sphereAngle ? tr('Сначала добавьте шар.') : tr('Сначала добавьте цилиндр или конус.');
  if ((needs.ends || needs.center) && points.length < 2) return tr('Нужны хотя бы две точки.');
  if (needs.triangle && points.length < 3) return tr('Нужны хотя бы три точки.');
  if (needs.source && points.length === 0) return tr('Сначала добавьте точку.');
  if ((needs.plane || isFaceKind(kind)) && faces.length === 0) return tr('Сначала постройте многогранник с гранями.');
  if (isFaceKind(kind) && !faces.some((face) => faceSupport(kind, face.positions).supported))
    return tr('Ни одна грань не поддерживает это построение.');
  return null;
}
