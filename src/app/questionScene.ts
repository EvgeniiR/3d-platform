import { bodyDefSurface } from '../model/bodySurface';
import { definitionCircleId, definitionSectionId } from '../model/definitions';
import { jsonIdentity } from './jsonIdentity';
import type { PointDef, Scene, SceneBody, SceneCircle } from '../model/types';

// Scene records are immutable; a weak cache does not retain old lesson history.
const sceneKeys = new WeakMap<Scene, string>();
const shapeKeys = new WeakMap<Scene, string>();

/** Only the definition of a solid reaches geometry and the solvers. */
function questionBody(body: SceneBody): object {
  switch (body.kind) {
    case 'cylinder':
      return { id: body.id, kind: body.kind, base: body.base, top: body.top, radius: body.radius };
    case 'frustum':
      return { id: body.id, kind: body.kind, base: body.base, top: body.top, radius: body.radius, topRadius: body.topRadius };
    case 'cone':
      return { id: body.id, kind: body.kind, base: body.base, apex: body.apex, radius: body.radius };
    case 'sphere':
      return { id: body.id, kind: body.kind, center: body.center, radius: body.radius };
  }
}

function questionCircle(circle: SceneCircle): object {
  return circle.kind === 'center-radius'
    ? { id: circle.id, kind: circle.kind, center: circle.center, planeId: circle.planeId, radius: circle.radius }
    : { id: circle.id, kind: circle.kind, refs: circle.refs };
}

/** A boundary supplies the points built on it; an ordinary section on the drawing leaves the question alone. */
function supportSections(scene: Scene, includeShift: boolean): object {
  if (scene.sections.length === 0) return {};
  const used = new Set(scene.points.flatMap((point) => [definitionCircleId(point.def), definitionSectionId(point.def)]));
  for (const circle of scene.circles) {
    if (circle.kind === 'center-radius') used.add(circle.planeId);
  }
  const sections = scene.sections
    .filter((section) => used.has(section.id))
    .map(({ id, plane, form, target, equation, shift }) => ({ id, plane, form, target, ...(includeShift ? { equation, shift } : {}) }));
  return sections.length > 0 ? { sections } : {};
}

/**
 * Explicit projection of the exact scene data that can change solver input.
 *
 * This is intentionally a whitelist rather than a JSON replacer blacklist. New visual
 * fields must not start invalidating a prepared solution merely because their names were
 * not added to a growing exception list. Conversely, every structural definition is
 * copied here visibly: points drive resolution and the hull, while exact constructions
 * and bodies remain part of the mathematical document. School proofs also require template
 * provenance. Title, hidden flags, sketch ink, edge styling, colours, weight, dashes, arrowheads and line extension
 * never reach `solve`, so they are absent by construction.
 */
export function questionScene(scene: Scene): string {
  const cached = sceneKeys.get(scene);
  if (cached !== undefined) return cached;
  const key = jsonIdentity({
    template: scene.template,
    points: scene.points.map(({ id, name, role, def }) => ({ id, name, role, def })),
    segments: scene.segments.map(({ id, a, b, kind }) => ({ id, a, b, kind })),
    circles: scene.circles.map(questionCircle),
    // Only when there are any, so the key of a scene without one stays what it always was.
    ...(scene.polyhedra.length > 0 ? { polyhedra: scene.polyhedra.map(({ id, refs }) => ({ id, refs })) } : {}),
    ...supportSections(scene, true),
    bodies: scene.bodies.map(questionBody),
  });
  sceneKeys.set(scene, key);
  return key;
}

/**
 * The same definition with its values taken out: what the point is attached to, never
 * where along it the point stands.
 *
 * Values are the numbers a teacher moves while following an answer — the coordinates of
 * a free point, the ratio along a segment, the position on a face or a circle, the
 * coefficient on a line, the place on a round surface. Everything else — the kind of the
 * definition and the objects it refers to — is structure.
 *
 * A point on a round solid is classed by its surface, not by its record. The same drag
 * writes an angle definition on a snapped rung and a chart definition off it, and a rim
 * point dragged inwards becomes a point of the disk (`bodyTargetToPointDef`): the record
 * changes under the pointer while the point never leaves the surface it belongs to. The
 * drag keeps that surface, so the shape keys it and nothing more.
 *
 * The switch is exhaustive on purpose: a new kind of definition has to decide here which
 * of its fields a teacher can move without changing the question.
 */
export function definitionShape(def: PointDef): object {
  switch (def.kind) {
    case 'coords':
    case 'origin':
      return { kind: def.kind };
    case 'ratio':
      return { kind: def.kind, a: def.a, b: def.b };
    case 'on-line':
      // A point on an axis moves along that axis, which the question keeps (D-102).
      return def.axis === undefined ? { kind: def.kind, a: def.a, b: def.b } : { kind: def.kind, axis: def.axis };
    case 'on-face':
      return { kind: def.kind, refs: def.refs };
    case 'on-plane':
      return {
        kind: def.kind,
        refs: def.refs,
        form: def.form,
        ...(def.equation === undefined ? {} : { equation: def.equation }),
        solve: def.solve,
      };
    case 'translate':
      return { kind: def.kind, point: def.point, a: def.a, b: def.b };
    case 'tetrahedron-box':
      return { kind: def.kind, plus: def.plus, minus: def.minus };
    case 'on-circle':
      // The chart only says which half of the circle the parameter is read on; a drag
      // around the circle crosses from one to the other.
      return { kind: def.kind, circleId: def.circleId };
    case 'midpoint':
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'cone-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-circumcenter':
    case 'face-common-circle-center':
    case 'cross-circle':
    case 'cross-sphere':
    case 'cross-lines':
    case 'cross-plane':
    case 'cross-axis-plane':
    case 'cross-planes':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'homothety':
    case 'reflect-plane':
    case 'triangle-point':
    case 'bisector-foot':
    case 'common-perpendicular':
    case 'dihedral-arm':
    case 'surface-route-crossing':
      return def;
    case 'ray-length':
      return { ...def, length: def.length.kind === 'expr' ? { kind: 'expr' } : def.length };
    case 'sss-point':
      return {
        ...def,
        fromA: def.fromA.kind === 'expr' ? { kind: 'expr' } : def.fromA,
        fromB: def.fromB.kind === 'expr' ? { kind: 'expr' } : def.fromB,
      };
    case 'normal-offset':
      // The height typed is a value, and a value is not part of the question (D-024); a height taken
      // from two points keeps them, as they are part of the construction.
      return { ...def, length: def.length.kind === 'expr' ? { kind: 'expr' } : def.length };
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return { kind: 'body-surface', bodyId: def.bodyId, surface: bodyDefSurface(def) };
  }
}

function bodyShape(body: SceneBody): object {
  const question = questionBody(body) as { radius: SceneBody['radius'] };
  // The radius typed is a value; the factor of another body's radius is one too, the body it follows is not.
  const radius =
    body.radius.kind === 'expr'
      ? { kind: 'expr' }
      : body.radius.kind === 'body-radius'
        ? { kind: 'body-radius', bodyId: body.radius.bodyId }
        : body.radius;
  // The upper radius of a frustum is a typed value like the lower one.
  const topRadius = body.kind === 'frustum' ? (body.topRadius.kind === 'expr' ? { kind: 'expr' } : body.topRadius) : undefined;
  return { ...question, radius, ...(topRadius ? { topRadius } : {}) };
}

/**
 * The structure of the mathematical question: `questionScene` with every value left out.
 *
 * Two scenes with the same shape ask the same question about possibly different numbers —
 * M moved along CC₁, the edge of the cube typed as 6 instead of 4, a vertex dragged to
 * another node of the grid. A change of shape asks a different question: a point added
 * or removed, renamed or re-attached, a construction built, a template replaced.
 *
 * The distinction exists for one reader. While the teacher follows the answer (D-024) an
 * edit that keeps the shape recomputes the solution in place, and any other edit hides
 * the answer as it always does. So this key must never be looser than the structure a
 * solution depends on: everything `questionScene` keys that is not a value belongs here.
 */
export function questionShape(scene: Scene): string {
  const cached = shapeKeys.get(scene);
  if (cached !== undefined) return cached;
  const key = jsonIdentity({
    // The template's own parameters are its dimensions and its choices — the side, the
    // height, where the origin stands. Which vertices a choice produces is keyed by the
    // points below, so the template adds only its kind.
    template: scene.template ? scene.template.id : null,
    points: scene.points.map(({ id, name, role, def }) => ({ id, name, role, def: definitionShape(def) })),
    segments: scene.segments.map(({ id, a, b, kind }) => ({ id, a, b, kind })),
    circles: scene.circles.map(questionCircle),
    // Only when there are any, so the key of a scene without one stays what it always was.
    ...(scene.polyhedra.length > 0 ? { polyhedra: scene.polyhedra.map(({ id, refs }) => ({ id, refs })) } : {}),
    ...supportSections(scene, false),
    bodies: scene.bodies.map(bodyShape),
  });
  shapeKeys.set(scene, key);
  return key;
}
