import { tr } from '../i18n/messages';
/**
 * Inscribed and circumscribed bodies in one press: a sphere in a cube, a cylinder about a prism,
 * a cone in a pyramid, a sphere about a cone.
 *
 * One planner behind every button that offers such a body (D-072): the figure card, a base face,
 * a round solid and a polyhedron on points ask the same function whether to offer it and what it
 * would build, so the label, the refusal and the result cannot disagree. The plan holds the whole
 * new scene — the missing centre points and the body — and the reducer puts it in one history step.
 *
 * What the body is called afterwards is not decided here. `bodyRelation` reads the relation from
 * the geometry, so the planner and the recognizer agree by construction, and an edit that breaks
 * the relation drops the words instead of leaving a false one (D-013). A centre is a definition
 * (`polyhedron-sphere-center`, `cone-sphere-center`, the incentre or circumcentre of a face), so
 * the construction follows the figure when it is resized (D-039).
 */

import { convexHullFaces } from '../geometry/hull';
import type { PolyhedronKindCode } from '../geometry/polyhedronKind';
import { displayName } from '../math/format';
import { type V3, vCross, vEq, vIsZero, vSub } from '../math/vec3';
import { type BodyGeometry, resolveBodies } from '../model/bodies';
import { type BodyHost, type FigureHull, bodyRelation, figureHull, figureKind, pyramidApex, rightPrismTop } from '../model/bodyRelations';
import { faceCircumcircle, faceIncircle } from '../model/faceCircles';
import { sameSet } from '../model/definitions';
import { findPointAt, resolveScene } from '../model/resolveScene';
import { faceName, faceRefsForDisplay, pointName } from '../model/sceneNames';
import { addPoint, findPointByDefinition, isFreePointName, suggestAuxName, updatePoint, withBody } from '../model/sceneObjects';
import { coneSphere, cylinderSphere, polyhedronSphere, type SphereOutcome } from '../model/sphereCenters';
import type { BodyRadius, InscriptionKind, NewBody, PointDef, Scene, SceneBody, ScenePoint } from '../model/types';
import { ensureFaceCircleCenter } from './circleConstructions';

export interface RelatedBodyRequest {
  relation: InscriptionKind;
  /** The guest bodies a figure or another body can be given: a frustum is only built, never inscribed. */
  guest: Exclude<SceneBody['kind'], 'frustum'>;
  host: BodyHost;
  /** Base face ids (display order) for a cylinder or cone in the figure; absent = the default base. */
  base?: readonly string[];
}

export type RelatedBodyPlan =
  | { ok: true; existing: true; bodyId: string }
  | { ok: true; existing: false; scene: Scene; bodyId: string }
  | { ok: false; reason: string };

const PRISM_FAMILY: ReadonlySet<PolyhedronKindCode> = new Set([
  'cube',
  'regular-prism',
  'rectangular-parallelepiped',
  'right-parallelepiped',
  'parallelepiped',
  'right-prism',
  'prism',
]);
const PYRAMID_FAMILY: ReadonlySet<PolyhedronKindCode> = new Set([
  'regular-tetrahedron',
  'regular-triangular-pyramid',
  'tetrahedron',
  'regular-pyramid',
  'pyramid',
]);

const refuse = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });
const UNSUPPORTED = (): string => tr('Такое построение не поддерживается');
const NOT_CLOSED = (): string => tr('Сначала постройте замкнутый многогранник.');

const sameHost = (a: BodyHost, b: BodyHost): boolean => a.kind === b.kind && (a.kind === 'figure' || a.id === (b as { id: string }).id);
const circleKind = (relation: InscriptionKind) => (relation === 'inscribed' ? 'face-incircle' : 'face-circumcircle');

type HullFace = FigureHull['faces'][number];

/** The faces of the figure that can stand as the base of the guest, and the one chosen when the teacher named none. */
function baseCandidates(hull: FigureHull, guest: 'cylinder' | 'cone'): HullFace[] {
  return hull.faces.filter((face) =>
    guest === 'cylinder' ? rightPrismTop(hull, face.ids) !== null : pyramidApex(hull, face.ids) !== null,
  );
}

function defaultBase(scene: Scene, candidates: readonly HullFace[]): HullFace | null {
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  // Templates list the base ring first: the face whose corners are the first k vertices in scene order.
  return candidates.find((face) => sameSet(face.ids, vertices.slice(0, face.ids.length))) ?? candidates[0] ?? null;
}

/** The base the figure's cylinder or cone stands on: the requested face, or the default one. */
function chosenBase(
  scene: Scene,
  hull: FigureHull,
  guest: 'cylinder' | 'cone',
  requested: readonly string[] | undefined,
): HullFace | string {
  const candidates = baseCandidates(hull, guest);
  if (requested !== undefined) {
    return candidates.find((face) => sameSet(face.ids, requested)) ?? tr('Эта грань не служит основанием призмы или пирамиды');
  }
  const found = defaultBase(scene, candidates);
  if (found) return found;
  return guest === 'cylinder'
    ? tr('Вписать цилиндр в призму или описать около неё можно, только если призма прямая, а эта призма наклонная.')
    : UNSUPPORTED();
}

/** The base faces the card names for the figure's cylinder or cone, or null when none is a base. */
export function figureBaseFaces(scene: Scene, guest: 'cylinder' | 'cone'): { base: string[]; top: string[] | null } | null {
  const hull = figureHull(scene);
  if (!hull) return null;
  const base = chosenBase(scene, hull, guest, undefined);
  if (typeof base === 'string') return null;
  return {
    base: faceRefsForDisplay(scene, base.ids),
    top: guest === 'cylinder' ? faceRefsForDisplay(scene, rightPrismTop(hull, base.ids) ?? []) : null,
  };
}

function supported(scene: Scene, request: RelatedBodyRequest): boolean {
  const { host, guest, relation } = request;
  if (host.kind === 'figure') {
    const kind = figureKind(scene);
    if (!kind) return false;
    if (guest === 'sphere') return true;
    return guest === 'cylinder' ? PRISM_FAMILY.has(kind.code) : PYRAMID_FAMILY.has(kind.code);
  }
  if (host.kind === 'polyhedron') return guest === 'sphere' && scene.polyhedra.some((polyhedron) => polyhedron.id === host.id);
  const body = scene.bodies.find((item) => item.id === host.id);
  if (!body) return false;
  if (body.kind === 'cylinder') return guest === 'sphere' || (guest === 'cone' && relation === 'inscribed');
  return body.kind === 'cone' && guest === 'sphere';
}

function unhidden(scene: Scene, point: ScenePoint): Scene {
  return point.hidden ? updatePoint(scene, point.id, { hidden: undefined }) : scene;
}

interface EnsureOptions {
  /** A letter wanted for a new point if it is free. */
  preferred?: string;
  /** Whether a point already standing there may serve as this one, by what it is defined as. */
  reuse?: (occupant: ScenePoint) => boolean;
}

/** The point with this definition: the one that exists, the one standing there by right, or a new one. */
function ensurePoint(scene: Scene, def: PointDef, options: EnsureOptions = {}): { scene: Scene; id: string } | string {
  const same = findPointByDefinition(scene, def);
  if (same) return { scene: unhidden(scene, same), id: same.id };
  const occupant = findPointAt(scene, def);
  if (occupant) {
    if (options.reuse?.(occupant)) return { scene: unhidden(scene, occupant), id: occupant.id };
    return tr(
      'Здесь уже есть точка {{0}}, заданная другим способом. Построение не выполнено: точки совпадают только при нынешних размерах, и при изменении фигуры нужное свойство пропадёт.',
      [displayName(occupant.name)],
    );
  }
  const name = options.preferred !== undefined && isFreePointName(scene, options.preferred) ? options.preferred : suggestAuxName(scene);
  const added = addPoint(scene, { name, role: 'aux', def });
  const point = resolveScene(added.scene).byId.get(added.id);
  return point?.position ? { scene: added.scene, id: added.id } : (point?.error ?? tr('Центр шара нельзя построить точно'));
}

/** Whether the existing body is this request's, and for a figure's cylinder or cone, stands on the same base. */
function findExisting(scene: Scene, request: RelatedBodyRequest, geometries: ReadonlyMap<string, BodyGeometry | null>): string | null {
  const hull = request.host.kind === 'figure' ? figureHull(scene) : null;
  let baseCentre: V3 | null = null;
  if (hull && request.guest !== 'sphere') {
    const base = chosenBase(scene, hull, request.guest, request.base);
    if (typeof base === 'string') return null;
    const circle = (request.relation === 'inscribed' ? faceIncircle : faceCircumcircle)(base.positions);
    if (!circle.ok) return null;
    baseCentre = circle.circle.center;
  }
  for (const body of scene.bodies) {
    if (body.kind !== request.guest) continue;
    const found = bodyRelation(scene, body.id);
    if (!found || found.relation !== request.relation || !sameHost(found.host, request.host)) continue;
    const geometry = geometries.get(body.id);
    if (baseCentre !== null && geometry) {
      const stands =
        geometry.kind === 'cylinder'
          ? vEq(geometry.base, baseCentre) || vEq(geometry.top, baseCentre)
          : geometry.kind === 'cone' && vEq(geometry.base, baseCentre);
      if (!stands) continue;
    }
    return body.id;
  }
  return null;
}

export function planRelatedBody(scene: Scene, request: RelatedBodyRequest): RelatedBodyPlan {
  if (!supported(scene, request)) return refuse(UNSUPPORTED());
  const resolved = resolveScene(scene);
  const geometries = new Map(resolveBodies(scene, resolved).map((body) => [body.id, body.geometry]));
  const existing = findExisting(scene, request, geometries);
  if (existing !== null) return { ok: true, existing: true, bodyId: existing };

  const built =
    request.guest === 'sphere'
      ? planSphere(scene, request, geometries)
      : request.host.kind === 'figure'
        ? planFigureBody(scene, request)
        : planConeInCylinder(scene, request);
  if (typeof built === 'string') return refuse(built);

  const next = withBody(built.scene, built.body);
  const added = next.bodies.find((body) => !scene.bodies.some((previous) => previous.id === body.id));
  if (!added) return refuse(tr('Такое тело уже построено'));
  const outcome = resolveBodies(next, resolveScene(next)).find((body) => body.id === added.id);
  if (!outcome || outcome.error !== null) return refuse(outcome?.error ?? UNSUPPORTED());
  return { ok: true, existing: false, scene: next, bodyId: added.id };
}

interface Built {
  scene: Scene;
  body: NewBody;
}

function reasonOf(outcome: SphereOutcome): string {
  return outcome.ok ? '' : outcome.reason;
}

function planSphere(scene: Scene, request: RelatedBodyRequest, geometries: ReadonlyMap<string, BodyGeometry | null>): Built | string {
  const { relation, host } = request;
  const resolved = resolveScene(scene);
  let outcome: SphereOutcome;
  let centreDef: PointDef;
  /** The radius, given the centre and the scene the centre was added to. */
  let radius: (centre: string, from: Scene) => { scene: Scene; radius: BodyRadius } | string;
  let reuse: EnsureOptions['reuse'];

  if (host.kind === 'figure' || host.kind === 'polyhedron') {
    const refs =
      host.kind === 'figure'
        ? scene.points.filter((point) => point.role === 'vertex').map((point) => point.id)
        : (scene.polyhedra.find((item) => item.id === host.id)?.refs ?? []);
    const points = refs.flatMap((id) => {
      const position = resolved.byId.get(id)?.position;
      return position ? [{ id, position }] : [];
    });
    if (points.length !== refs.length || points.length < 4) return NOT_CLOSED();
    outcome = polyhedronSphere(points, relation);
    centreDef = { kind: 'polyhedron-sphere-center', sphere: relation, refs };
    const faces = convexHullFaces(points).faces;
    if (faces.length === 0) return NOT_CLOSED();
    radius = (centre, from) => ({
      scene: from,
      radius:
        relation === 'inscribed'
          ? { kind: 'to-plane', from: centre, refs: [...faces[0]] }
          : { kind: 'to-point', from: centre, to: faces[0][0] },
    });
    // The centre of symmetry (or of a regular tetrahedron) of the polyhedron fixes the unique sphere, so it is that sphere's centre.
    reuse = (occupant) => occupant.def.kind === 'polyhedron-center' && sameSet(occupant.def.refs, refs);
  } else {
    const geometry = geometries.get(host.id);
    const body = scene.bodies.find((item) => item.id === host.id);
    if (!geometry || !body) return tr('Тело не вычислено');
    if (geometry.kind === 'cone' && body.kind === 'cone') {
      outcome = coneSphere(geometry, relation);
      centreDef = { kind: 'cone-sphere-center', sphere: relation, bodyId: body.id };
      radius = (centre, from) => ({
        scene: from,
        radius: { kind: 'to-point', from: centre, to: relation === 'inscribed' ? body.base : body.apex },
      });
    } else if (geometry.kind === 'cylinder' && body.kind === 'cylinder') {
      outcome = cylinderSphere(geometry, relation);
      centreDef = { kind: 'midpoint', a: body.base, b: body.top };
      radius = (centre, from) => {
        if (relation === 'inscribed') return { scene: from, radius: { kind: 'to-point', from: centre, to: body.base } };
        const rim = ensurePoint(from, { kind: 'rim-angle', bodyId: body.id, cap: 'base', angle: '0' });
        return typeof rim === 'string' ? rim : { scene: rim.scene, radius: { kind: 'to-point', from: centre, to: rim.id } };
      };
    } else {
      return UNSUPPORTED();
    }
  }

  if (!outcome.ok) return reasonOf(outcome);
  const centre = ensurePoint(scene, centreDef, { preferred: 'O', ...(reuse ? { reuse } : {}) });
  if (typeof centre === 'string') return centre;
  const made = radius(centre.id, centre.scene);
  if (typeof made === 'string') return made;
  return { scene: made.scene, body: { kind: 'sphere', center: centre.id, radius: made.radius } };
}

function planFigureBody(scene: Scene, request: RelatedBodyRequest): Built | string {
  const { relation } = request;
  const guest = request.guest as 'cylinder' | 'cone';
  const hull = figureHull(scene);
  if (!hull) return NOT_CLOSED();
  const base = chosenBase(scene, hull, guest, request.base);
  if (typeof base === 'string') return base;

  const circle = (relation === 'inscribed' ? faceIncircle : faceCircumcircle)(base.positions);
  if (!circle.ok) {
    return relation === 'inscribed'
      ? tr('В основание {{0}} нельзя вписать окружность: {{1}}', [faceName(scene, base.ids), circle.reason])
      : tr('Около основания {{0}} нельзя описать окружность: {{1}}', [faceName(scene, base.ids), circle.reason]);
  }
  const kind = circleKind(relation);
  const baseRefs = faceRefsForDisplay(scene, base.ids);

  const lower = ensureFaceCircleCenter(scene, { kind, refs: baseRefs });
  if (!lower.ok) return lower.reason;
  const radius: BodyRadius = { kind, refs: baseRefs };

  if (guest === 'cylinder') {
    const topIds = rightPrismTop(hull, base.ids);
    if (!topIds) return tr('Вписать цилиндр в призму или описать около неё можно, только если призма прямая, а эта призма наклонная.');
    const upper = ensureFaceCircleCenter(lower.scene, { kind, refs: faceRefsForDisplay(scene, topIds) });
    if (!upper.ok) return upper.reason;
    return { scene: upper.scene, body: { kind: 'cylinder', base: lower.center, top: upper.center, radius } };
  }

  const apex = pyramidApex(hull, base.ids);
  const apexAt =
    apex === null
      ? null
      : hull.faces.flatMap((face) => face.ids.map((id, at) => ({ id, position: face.positions[at] }))).find((item) => item.id === apex)
          ?.position;
  if (apex === null || !apexAt) return tr('Эта грань не служит основанием призмы или пирамиды');
  const normal = vCross(vSub(base.positions[1], base.positions[0]), vSub(base.positions[2], base.positions[0]));
  if (!vIsZero(vCross(vSub(apexAt, circle.circle.center), normal))) {
    return relation === 'inscribed'
      ? tr('Вершина {{0}} не проектируется в центр вписанной окружности основания {{1}}, поэтому в пирамиду нельзя вписать конус.', [
          pointName(scene, apex),
          faceName(scene, base.ids),
        ])
      : tr('Вершина {{0}} не проектируется в центр описанной окружности основания {{1}}, поэтому около пирамиды нельзя описать конус.', [
          pointName(scene, apex),
          faceName(scene, base.ids),
        ]);
  }
  return { scene: lower.scene, body: { kind: 'cone', base: lower.center, apex, radius } };
}

function planConeInCylinder(scene: Scene, request: RelatedBodyRequest): Built | string {
  const host = scene.bodies.find((item) => item.id === (request.host as { id: string }).id);
  if (!host || host.kind !== 'cylinder') return UNSUPPORTED();
  return { scene, body: { kind: 'cone', base: host.base, apex: host.top, radius: { kind: 'body-radius', bodyId: host.id } } };
}

/** What the figure card offers: the sphere always, the cylinder for the prism family, the cone for the pyramid family. */
export function figureBodyRequests(scene: Scene): RelatedBodyRequest[] {
  const kind = figureKind(scene);
  if (!kind) return [];
  const host: BodyHost = { kind: 'figure' };
  const guests: RelatedBodyRequest['guest'][] = [
    'sphere',
    ...(PRISM_FAMILY.has(kind.code) ? (['cylinder'] as const) : []),
    ...(PYRAMID_FAMILY.has(kind.code) ? (['cone'] as const) : []),
  ];
  return guests.flatMap((guest) => (['inscribed', 'circumscribed'] as const).map((relation) => ({ relation, guest, host })));
}

/** What a face of the figure offers: a cylinder when it is the base of a right prism, a cone when it is the base of a pyramid. */
export function faceBodyRequests(scene: Scene, faceIds: readonly string[]): RelatedBodyRequest[] {
  const hull = figureHull(scene);
  if (!hull) return [];
  const host: BodyHost = { kind: 'figure' };
  const guests: ('cylinder' | 'cone')[] = [];
  if (rightPrismTop(hull, faceIds) !== null) guests.push('cylinder');
  if (pyramidApex(hull, faceIds) !== null) guests.push('cone');
  return guests.flatMap((guest) => (['inscribed', 'circumscribed'] as const).map((relation) => ({ relation, guest, host, base: faceIds })));
}

/** What a round solid offers: spheres about and in a cylinder or a cone, and a cone in a cylinder. */
export function bodyBodyRequests(body: SceneBody): RelatedBodyRequest[] {
  const host: BodyHost = { kind: 'body', id: body.id };
  if (body.kind === 'sphere') return [];
  const requests: RelatedBodyRequest[] = [
    { relation: 'inscribed', guest: 'sphere', host },
    { relation: 'circumscribed', guest: 'sphere', host },
  ];
  if (body.kind === 'cylinder') requests.push({ relation: 'inscribed', guest: 'cone', host });
  return requests;
}

/** What a polyhedron on points offers: the spheres only — it is drawn and measured, not a figure (D-001). */
export function polyhedronBodyRequests(id: string): RelatedBodyRequest[] {
  const host: BodyHost = { kind: 'polyhedron', id };
  return [
    { relation: 'inscribed', guest: 'sphere', host },
    { relation: 'circumscribed', guest: 'sphere', host },
  ];
}
