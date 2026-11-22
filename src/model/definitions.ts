/**
 * Point definitions as data: the ids of what a definition refers to, how it is rewritten when a
 * reference moves, and when two definitions are the same. It imports none of the other scene modules.
 */

import { tr } from '../i18n/messages';
import { canonicalExpression, cosDeg, tryParseExact } from '../math/parse';
import { radEq, radIsZero } from '../math/rad';
import { rat, ratEq, ratIsZero, ratSign, type Rat } from '../math/rational';
import { samePlaneRef, type PointPlaneForm, type PointPlaneRef } from './planeRef';
import {
  type BodyRadius,
  type NewBody,
  type OffsetLength,
  type PointDef,
  type TriangleSupportPlane,
  type FaceCircle,
  type FaceCircleKind,
  type CircleDefinition,
} from './types';

/**
 * A circle's id is derived from what it is: which of the two, and on which face. A face
 * carries at most one inscribed and one circumscribed circle, so a second one like it is
 * the same circle, and the order in which the vertices are traversed does not affect its name.
 */
export function circleId(kind: FaceCircleKind, refs: readonly string[]): string {
  const mark = kind === 'face-incircle' ? 'in' : 'out';
  return `c:${mark}:${[...refs].sort().join('|')}`;
}

export function circleDefinitionId(circle: CircleDefinition): string {
  switch (circle.kind) {
    case 'face-incircle':
    case 'face-circumcircle':
      return circleId(circle.kind, circle.refs);
    case 'three-point':
      return `circle:through:${JSON.stringify([...circle.refs].sort())}`;
    case 'center-radius': {
      const radius =
        circle.radius.kind === 'expr' ? canonicalExpression(circle.radius.value) : [circle.radius.from, circle.radius.to].sort();
      return `circle:radius:${JSON.stringify([circle.planeId, circle.center, radius])}`;
    }
  }
}

export function circlePointRefs(circle: CircleDefinition): readonly string[] {
  if (circle.kind !== 'center-radius') return circle.refs;
  return circle.radius.kind === 'to-point' ? [circle.center, circle.radius.from, circle.radius.to] : [circle.center];
}

/**
 * A round body's id is derived from its whole definition, not from the supporting points
 * alone: the inscribed and circumscribed cylinders of a prism stand on one axis and differ
 * only in radius. So the radius is part of the name, and building the same body again
 * is the same body, not a second identical one.
 */
export function bodyDefinitionKey(body: NewBody): string {
  const anchors =
    body.kind === 'sphere' ? body.center : body.kind === 'cone' ? `${body.base}|${body.apex}` : `${body.base}|${body.top}`;
  // A frustum is told from a cylinder on the same axis by its second radius.
  return `b:${body.kind}:${anchors}:${radiusKey(body.radius)}${body.kind === 'frustum' ? `:${radiusKey(body.topRadius)}` : ''}`;
}

/**
 * Legacy documents used the definition key itself as the body identity. Keep the
 * function as the compatibility boundary, but never recompute an existing body's id
 * after its definition changes.
 */
export function bodyId(body: NewBody): string {
  return bodyDefinitionKey(body);
}

function radiusKey(radius: BodyRadius): string {
  switch (radius.kind) {
    case 'expr':
      return `expr(${radius.value})`;
    case 'to-point':
      return `to(${radius.from}|${radius.to})`;
    case 'body-radius':
      return `as(${radius.bodyId}×${radius.factor ?? '1'})`;
    case 'to-plane':
      return `pl(${radius.from}:${[...radius.refs].sort().join('|')})`;
    case 'face-incircle':
      return `in(${[...radius.refs].sort().join('|')})`;
    case 'face-circumcircle':
      return `out(${[...radius.refs].sort().join('|')})`;
  }
}

/**
 * One part of a segment-division ratio: an exact number, not a radical, and not negative.
 * Shared by the point resolver and by the form check before a point is created — there must
 * be exactly one rule, not two places to be reconciled from memory.
 */
export function parseRatioPart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = parseRationalPart(text);
  if (!parsed.ok) return parsed;
  if (ratSign(parsed.value) < 0) return { ok: false, error: tr('Часть отношения не может быть отрицательной') };
  return parsed;
}

/** The nonzero, dimensionless factor of a homothety. */
export function parseHomothetyFactor(text: string): ReturnType<typeof tryParseExact> {
  const parsed = tryParseExact(text);
  if (parsed.ok && radIsZero(parsed.value)) {
    return { ok: false, error: tr('При коэффициенте 0 все вершины совпадут с центром.') };
  }
  return parsed;
}

/**
 * Both terms of a division ratio `m : n` read together: each must parse, and they must not both
 * be zero, because no point divides a segment in the ratio 0 : 0. `bothZero` is set only when the
 * two terms parse; the point resolver and the forms that build a ratio point ask this one function.
 */
export function parseRatioParts(
  m: string,
  n: string,
): { m: ReturnType<typeof parseRatioPart>; n: ReturnType<typeof parseRatioPart>; bothZero: boolean } {
  const first = parseRatioPart(m);
  const second = parseRatioPart(n);
  return { m: first, n: second, bothZero: first.ok && second.ok && ratIsZero(first.value) && ratIsZero(second.value) };
}

/** A signed rational coordinate, used by body charts and angles rather than segment ratios. */
export function parseRationalPart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = tryParseExact(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const terms = parsed.value.terms;
  const asRat = terms.length === 0 ? rat(0n) : terms.length === 1 && terms[0].r === 1n ? terms[0].c : null;
  if (!asRat) return { ok: false, error: tr('Значение должно быть рациональным числом') };
  return { ok: true, value: asRat };
}

/**
 * The share a plane is moved by (`SceneSection.shift`, `cross-plane.shift`), exactly.
 *
 * Absent is 0: the plane through its three points. `null` for text that is not a rational
 * number — the document parser refuses such a value, so it reaches here only from a caller
 * that skipped it, and the plane then refuses to resolve rather than guessing.
 */
export function planeShare(text: string | undefined): Rat | null {
  if (text === undefined) return rat(0n);
  const parsed = parseRationalPart(text);
  return parsed.ok ? parsed.value : null;
}

/**
 * The one spelling a share is stored in: `5/24`, `-1/8`, and no field at all for 0.
 *
 * Two spellings of one plane would be two records of one state; comparing them would then
 * take arithmetic every reader of the document had to remember to do.
 */
export function shareText(value: Rat): string | undefined {
  if (ratIsZero(value)) return undefined;
  return value.d === 1n ? String(value.n) : `${value.n}/${value.d}`;
}

/** Do two stored shares name the same plane? Compared as numbers, so `2/4` meets `1/2`. */
export function sameShare(a: string | undefined, b: string | undefined): boolean {
  if (a === b) return true;
  const one = planeShare(a);
  const two = planeShare(b);
  return one !== null && two !== null && ratEq(one, two);
}

/** A rational degree value whose sine and cosine are exact in the supported field. */
export function parseAnglePart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = parseRationalPart(text);
  if (!parsed.ok) return parsed;
  try {
    cosDeg(parsed.value);
    return parsed;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : tr('Угол должен быть кратен 15°'),
    };
  }
}

/** The plane a point definition writes, in the one shape every plane reader takes (D-097). */
export function definitionPlaneRef<F extends PointPlaneForm>(def: PointPlaneRef<F>): PointPlaneRef<F> {
  return {
    refs: def.refs,
    ...(def.form === undefined ? {} : { form: def.form }),
    ...(def.equation === undefined ? {} : { equation: def.equation }),
  };
}

function lengthRefs(length: OffsetLength): string[] {
  return length.kind === 'expr' ? [] : [length.from, length.to];
}

function mapLength(length: OffsetLength, map: (ref: string) => string): OffsetLength {
  return length.kind === 'expr' ? length : { kind: 'to-point', from: map(length.from), to: map(length.to) };
}

function sameLength(a: OffsetLength, b: OffsetLength): boolean {
  return a.kind === 'expr' ? b.kind === 'expr' && a.value === b.value : b.kind === 'to-point' && samePair(a.from, a.to, b.from, b.to);
}

/** Use point ids so renaming a vertex cannot change a face's reference direction. */
export function canonicalTriangleFace(refs: readonly string[]): { refs: string[]; reversed: boolean } {
  let first = 0;
  for (let i = 1; i < refs.length; i += 1) {
    if (refs[i] < refs[first]) first = i;
  }
  const forward = [...refs.slice(first), ...refs.slice(0, first)];
  if (refs.length < 3 || forward[1] <= forward[forward.length - 1]) return { refs: forward, reversed: false };
  return { refs: [forward[0], ...forward.slice(1).reverse()], reversed: true };
}

type SssPoint = Extract<PointDef, { kind: 'sss-point' }>;

/** A reversed face traversal flips its normal. Flip the side code along with it. */
export function canonicalTrianglePoint(def: SssPoint): SssPoint {
  if (def.plane.kind !== 'face') return def;
  const face = canonicalTriangleFace(def.plane.refs);
  const side = face.reversed ? (def.side === 1 ? -1 : 1) : def.side;
  return { ...def, plane: { kind: 'face', refs: face.refs }, side };
}

function sameTrianglePlane(a: TriangleSupportPlane, b: TriangleSupportPlane): boolean {
  switch (a.kind) {
    case 'face':
      // The point definitions already use the same canonical winding.
      return b.kind === 'face' && sameRefs(a.refs, b.refs);
    case 'coordinate':
      return b.kind === 'coordinate' && a.plane === b.plane;
    case 'section':
      return b.kind === 'section' && a.id === b.id;
  }
}

export function definitionSectionId(def: PointDef): string | null {
  return def.kind === 'sss-point' && def.plane.kind === 'section' ? def.plane.id : null;
}

export function definitionRefs(def: PointDef): string[] {
  switch (def.kind) {
    case 'coords':
    case 'origin':
      return [];
    case 'midpoint':
      return [def.a, def.b];
    case 'ratio':
      return [def.a, def.b];
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
      return def.refs;
    case 'cone-sphere-center':
      return [];
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
      return def.refs;
    case 'triangle-point':
      return def.refs;
    case 'bisector-foot':
      return [def.at, def.a, def.b];
    case 'common-perpendicular':
      return [...def.on, ...def.other];
    case 'dihedral-arm':
      return [...def.edge, def.at, def.witness];
    case 'surface-route-crossing':
      return [...new Set([...def.firstFace, ...def.secondFace, def.from, def.to])];
    case 'on-face':
    case 'on-plane':
      return def.refs;
    case 'translate':
      return [def.point, def.a, def.b];
    case 'ray-length':
      return [def.a, def.b, ...lengthRefs(def.length)];
    case 'sss-point':
      return [def.a, def.b, ...lengthRefs(def.fromA), ...lengthRefs(def.fromB), ...(def.plane.kind === 'face' ? def.plane.refs : [])];
    case 'tetrahedron-box':
      return [...def.plus, def.minus];
    case 'on-line':
      return def.axis === undefined ? [def.a, def.b] : [];
    case 'on-circle':
    case 'on-body':
      return [];
    case 'cross-circle':
    case 'cross-sphere':
      return [def.a, def.b];
    case 'cross-lines':
      return [def.a, ...(def.b === undefined ? def.along : [def.b]), def.c, def.d];
    case 'cross-axis-plane':
      return [...def.plane.refs];
    case 'cross-planes':
      return def.planes.flatMap((plane) => plane.refs);
    case 'cross-plane':
      return [def.a, ...(def.b === undefined ? def.along : [def.b, ...(def.bounds?.refs ?? [])]), ...def.refs];
    case 'foot-plane':
    case 'reflect-plane':
      return [def.point, ...def.refs];
    case 'foot-line':
      return def.axis === undefined ? [def.point, def.a, def.b] : [def.point];
    case 'normal-offset':
      return [def.point, ...def.refs, def.toward, ...lengthRefs(def.length)];
    case 'reflect-point':
    case 'homothety':
      return [def.point, def.center];
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      // A surface point depends on the solid itself; see `definitionBodyId`.
      return [];
  }
}

/**
 * The same definition with every point reference passed through `map`.
 *
 * Body and circle ids are not point references and stay as written. The `never` default
 * makes a new definition kind fail to compile until it says which of its fields are points.
 */
export function mapDefinitionRefs(def: PointDef, map: (ref: string) => string): PointDef {
  switch (def.kind) {
    case 'coords':
    case 'origin':
    case 'on-circle':
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
    case 'cone-sphere-center':
      return def;
    case 'midpoint':
    case 'ratio':
      return { ...def, a: map(def.a), b: map(def.b) };
    case 'on-line':
      return def.axis === undefined ? { ...def, a: map(def.a), b: map(def.b) } : def;
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-face':
    case 'on-plane':
      return { ...def, refs: def.refs.map(map) };
    case 'translate':
      return { ...def, point: map(def.point), a: map(def.a), b: map(def.b) };
    case 'ray-length':
      return { ...def, a: map(def.a), b: map(def.b), length: mapLength(def.length, map) };
    case 'sss-point':
      return {
        ...def,
        a: map(def.a),
        b: map(def.b),
        fromA: mapLength(def.fromA, map),
        fromB: mapLength(def.fromB, map),
        plane: def.plane.kind === 'face' ? { ...def.plane, refs: def.plane.refs.map(map) } : def.plane,
      };
    case 'triangle-point':
      return { ...def, refs: [map(def.refs[0]), map(def.refs[1]), map(def.refs[2])] };
    case 'bisector-foot':
      return { ...def, at: map(def.at), a: map(def.a), b: map(def.b) };
    case 'common-perpendicular':
      return { ...def, on: [map(def.on[0]), map(def.on[1])], other: [map(def.other[0]), map(def.other[1])] };
    case 'dihedral-arm':
      return { ...def, edge: [map(def.edge[0]), map(def.edge[1])], at: map(def.at), witness: map(def.witness) };
    case 'surface-route-crossing':
      return { ...def, firstFace: def.firstFace.map(map), secondFace: def.secondFace.map(map), from: map(def.from), to: map(def.to) };
    case 'tetrahedron-box':
      return { ...def, plus: [map(def.plus[0]), map(def.plus[1]), map(def.plus[2])], minus: map(def.minus) };
    case 'cross-circle':
    case 'cross-sphere':
      return { ...def, a: map(def.a), b: map(def.b) };
    case 'cross-lines':
      return def.b === undefined
        ? { ...def, a: map(def.a), along: [map(def.along[0]), map(def.along[1])], c: map(def.c), d: map(def.d) }
        : { ...def, a: map(def.a), b: map(def.b), c: map(def.c), d: map(def.d) };
    case 'cross-axis-plane':
      return { ...def, plane: { ...def.plane, refs: def.plane.refs.map(map) } };
    case 'cross-planes':
      return {
        ...def,
        planes: [
          { ...def.planes[0], refs: def.planes[0].refs.map(map) },
          { ...def.planes[1], refs: def.planes[1].refs.map(map) },
        ],
      };
    case 'cross-plane':
      return def.b === undefined
        ? { ...def, a: map(def.a), along: [map(def.along[0]), map(def.along[1])], refs: def.refs.map(map) }
        : {
            ...def,
            a: map(def.a),
            b: map(def.b),
            refs: def.refs.map(map),
            ...(def.bounds
              ? {
                  bounds: {
                    ...def.bounds,
                    refs: def.bounds.refs.map(map),
                    ...(def.bounds.tip === undefined ? {} : { tip: map(def.bounds.tip) }),
                  },
                }
              : {}),
          };
    case 'foot-plane':
    case 'reflect-plane':
      return { ...def, point: map(def.point), refs: def.refs.map(map) };
    case 'foot-line':
      return def.axis === undefined
        ? { ...def, point: map(def.point), a: map(def.a), b: map(def.b) }
        : { ...def, point: map(def.point) };
    case 'normal-offset':
      return {
        ...def,
        point: map(def.point),
        refs: def.refs.map(map),
        toward: map(def.toward),
        length: mapLength(def.length, map),
      };
    case 'reflect-point':
    case 'homothety':
      return { ...def, point: map(def.point), center: map(def.center) };
    default: {
      const unhandled: never = def;
      return unhandled;
    }
  }
}

/** The circle or circular section without which this point does not exist. */
export function definitionCircleId(def: PointDef): string | null {
  return def.kind === 'on-circle' || def.kind === 'cross-circle' ? def.circleId : null;
}

/**
 * The round solid without which this point does not exist.
 *
 * The stable `bodyId` is tracked alongside any point references from `definitionRefs`.
 * Keeping that rule here lets template rebuilding, deletion, persistence, and dependency
 * previews cover every surface definition.
 */
export function definitionBodyId(def: PointDef): string | null {
  switch (def.kind) {
    case 'cross-sphere':
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
    case 'cone-sphere-center':
      return def.bodyId;
    case 'cross-circle':
    case 'on-circle':
    case 'coords':
    case 'origin':
    case 'midpoint':
    case 'ratio':
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-face':
    case 'on-plane':
    case 'translate':
    case 'ray-length':
    case 'sss-point':
    case 'tetrahedron-box':
    case 'on-line':
    case 'cross-lines':
    case 'cross-plane':
    case 'cross-axis-plane':
    case 'cross-planes':
    case 'foot-plane':
    case 'foot-line':
    case 'normal-offset':
    case 'reflect-point':
    case 'homothety':
    case 'reflect-plane':
    case 'triangle-point':
    case 'bisector-foot':
    case 'common-perpendicular':
    case 'dihedral-arm':
    case 'surface-route-crossing':
      return null;
  }
}

/**
 * Whether this is the same construction — so that one object does not get two records.
 *
 * The question is identity, not position: `findPointAt` answers «is that place taken», and
 * these two are deliberately different — a point on a face may happen to stand in the centre
 * without being the centre of the face. So this compares what the definitions say, and it
 * has to see through the one thing a definition writes down that its object does not have:
 * an order.
 *
 * A line has no direction here — the projection onto CA is the projection onto AC — and a
 * face has no starting corner. Wherever a reference order carries no meaning it is compared
 * as the object it stands for: an unordered pair (`samePair`), an unordered pair of pairs
 * for two crossing lines, a traversal of the same cycle for a face or a plane (`sameCycle`).
 * Where the order does mean something it is kept: a ratio is counted from an end and turns
 * over only as a whole, a point on a line is a vector equation along one, a face point
 * measures u and v along the two edges leaving the first corner, and a reflection is of one
 * point about another and not the other way round.
 *
 * Numbers stay text, compared as text: `1/2` and `0.5` are two records here, as they are
 * everywhere else in the document. So a ratio counted the other way round is recognized —
 * «AC, 1 : 2» is «CA, 2 : 1», the same two words swapped — while a point on a line written
 * with `1 − t` is not, because that would take arithmetic this predicate deliberately avoids.
 */
export function sameDefinition(a: PointDef, b: PointDef): boolean {
  switch (a.kind) {
    case 'coords':
      return b.kind === 'coords' && a.x === b.x && a.y === b.y && a.z === b.z;
    case 'origin':
      // There is one origin: a second one is the first, whatever name it was given.
      return b.kind === 'origin';
    case 'midpoint':
      return b.kind === 'midpoint' && samePair(a.a, a.b, b.a, b.b);
    case 'ratio':
      // Directed, and the direction survives the swap: the ends and the two parts of the
      // ratio turn over together, so «AC, 1 : 2» meets «CA, 2 : 1» and never «CA, 1 : 2».
      return (
        b.kind === 'ratio' &&
        ((a.a === b.a && a.b === b.b && a.m === b.m && a.n === b.n) || (a.a === b.b && a.b === b.a && a.m === b.n && a.n === b.m))
      );
    case 'polyhedron-center':
      // Its refs are the vertices of the whole body, not a traversal of anything: the centre
      // is read off their positions, so the same vertices in any order name the same centre.
      return b.kind === 'polyhedron-center' && a.definition === b.definition && sameSet(a.refs, b.refs);
    case 'polyhedron-sphere-center':
      // Same reading as the centre of symmetry: the vertices are a set, not a traversal.
      return b.kind === 'polyhedron-sphere-center' && a.sphere === b.sphere && sameSet(a.refs, b.refs);
    case 'cone-sphere-center':
      return b.kind === 'cone-sphere-center' && a.sphere === b.sphere && a.bodyId === b.bodyId;
    case 'face-center':
      return b.kind === 'face-center' && a.definition === b.definition && sameCycle(a.refs, b.refs);
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
      return b.kind === a.kind && sameCycle(a.refs, b.refs);
    case 'on-face':
      // The one definition whose face keeps its traversal: u runs along the edge from the
      // first corner to the second and v to the last, so a rotated face is a different pair
      // of edges and the same u and v then mean another place.
      return b.kind === 'on-face' && a.u === b.u && a.v === b.v && sameRefs(a.refs, b.refs);
    case 'on-plane':
      return (
        b.kind === 'on-plane' &&
        a.solve === b.solve &&
        a.first === b.first &&
        a.second === b.second &&
        samePlaneRef(definitionPlaneRef(a), definitionPlaneRef(b))
      );
    case 'translate':
      return b.kind === 'translate' && a.point === b.point && a.a === b.a && a.b === b.b;
    case 'ray-length':
      return b.kind === 'ray-length' && a.a === b.a && a.b === b.b && sameLength(a.length, b.length);
    case 'sss-point': {
      if (b.kind !== 'sss-point') return false;
      const one = canonicalTrianglePoint(a);
      const other = canonicalTrianglePoint(b);
      if (!sameTrianglePlane(one.plane, other.plane)) return false;
      return (
        (one.a === other.a &&
          one.b === other.b &&
          one.side === other.side &&
          sameLength(one.fromA, other.fromA) &&
          sameLength(one.fromB, other.fromB)) ||
        (one.a === other.b &&
          one.b === other.a &&
          one.side !== other.side &&
          sameLength(one.fromA, other.fromB) &&
          sameLength(one.fromB, other.fromA))
      );
    }
    case 'tetrahedron-box':
      // The three added terms are a set; the subtracted vertex is the role.
      return b.kind === 'tetrahedron-box' && a.minus === b.minus && sameSet(a.plus, b.plus);
    case 'on-line':
      // An axis is named by its code and never equals a line through two points, even through O and E.
      if (b.kind !== 'on-line' || a.t !== b.t) return false;
      return a.axis === undefined ? b.axis === undefined && a.a === b.a && a.b === b.b : a.axis === b.axis;
    case 'cross-circle':
      return b.kind === 'cross-circle' && a.circleId === b.circleId && a.a === b.a && a.b === b.b && a.branch === b.branch;
    case 'cross-sphere':
      return b.kind === 'cross-sphere' && a.bodyId === b.bodyId && a.a === b.a && a.b === b.b && a.branch === b.branch;
    case 'on-circle':
      return b.kind === 'on-circle' && a.circleId === b.circleId && a.chart === b.chart && a.u === b.u;
    case 'on-body':
      return (
        b.kind === 'on-body' &&
        a.bodyId === b.bodyId &&
        a.surface === b.surface &&
        a.chart === b.chart &&
        a.u === b.u &&
        a.v === b.v &&
        a.t === b.t
      );
    case 'cross-lines':
      // Neither line is directed and neither of them is the first: AB×CD, BA×CD and CD×AB
      // are one and the same crossing, and two lines meet in at most one point anyway.
      if (a.b === undefined) {
        // Through A parallel to `along`: the first line is not the line A alone, so the
        // crossing is the same only with the same A, the same direction and the same second line.
        return (
          b.kind === 'cross-lines' &&
          b.b === undefined &&
          a.a === b.a &&
          samePair(a.along[0], a.along[1], b.along[0], b.along[1]) &&
          samePair(a.c, a.d, b.c, b.d)
        );
      }
      return (
        b.kind === 'cross-lines' &&
        b.b !== undefined &&
        ((samePair(a.a, a.b, b.a, b.b) && samePair(a.c, a.d, b.c, b.d)) || (samePair(a.a, a.b, b.c, b.d) && samePair(a.c, a.d, b.a, b.b)))
      );
    case 'cross-axis-plane':
      return b.kind === 'cross-axis-plane' && a.axis === b.axis && samePlaneRef(a.plane, b.plane);
    case 'cross-planes':
      return (
        b.kind === 'cross-planes' &&
        a.offset === b.offset &&
        ((samePlaneRef(a.planes[0], b.planes[0]) && samePlaneRef(a.planes[1], b.planes[1])) ||
          (samePlaneRef(a.planes[0], b.planes[1]) && samePlaneRef(a.planes[1], b.planes[0])))
      );
    case 'cross-plane':
      // A moved plane is another plane: the same edge against it is another point.
      if (b.kind !== 'cross-plane' || !samePlaneOf(a, b) || !sameShare(a.shift, b.shift)) return false;
      return a.b === undefined
        ? b.b === undefined && a.a === b.a && samePair(a.along[0], a.along[1], b.along[0], b.along[1])
        : b.b !== undefined &&
            samePair(a.a, a.b, b.a, b.b) &&
            (a.bounds && b.bounds
              ? sameCycle(a.bounds.refs, b.bounds.refs) && a.bounds.tip === b.bounds.tip && a.bounds.owner === b.bounds.owner
              : a.bounds === b.bounds);
    case 'foot-plane':
    case 'reflect-plane':
      return b.kind === a.kind && a.point === b.point && samePlaneOf(a, b);
    case 'foot-line':
      if (b.kind !== 'foot-line' || a.point !== b.point) return false;
      return a.axis === undefined ? b.axis === undefined && samePair(a.a, a.b, b.a, b.b) : a.axis === b.axis;
    case 'normal-offset':
      // The same point raised by the same length to the same side of the same plane; the length is
      // compared as it is written (a typed value as text, two points as the pair of ends).
      return (
        b.kind === 'normal-offset' &&
        a.point === b.point &&
        samePlaneOf(a, b) &&
        a.toward === b.toward &&
        (a.opposite === true) === (b.opposite === true) &&
        sameLength(a.length, b.length)
      );
    case 'reflect-point':
      // Directed and not symmetric at all: the mirror image of P about C is not the mirror
      // image of C about P, and swapping the two names another point entirely.
      return b.kind === 'reflect-point' && a.point === b.point && a.center === b.center;
    case 'homothety': {
      if (b.kind !== 'homothety' || a.point !== b.point || a.center !== b.center) return false;
      if (a.factor === b.factor) return true;
      const first = parseHomothetyFactor(a.factor);
      const second = parseHomothetyFactor(b.factor);
      return first.ok && second.ok && radEq(first.value, second.value);
    }
    case 'triangle-point':
      // The triangle has no first vertex: any order of the three names the same centre.
      return b.kind === 'triangle-point' && a.centre === b.centre && sameSet(a.refs, b.refs);
    case 'bisector-foot':
      // The bisector of the angle at `at`; the two sides are an unordered pair.
      return b.kind === 'bisector-foot' && a.at === b.at && samePair(a.a, a.b, b.a, b.b);
    case 'common-perpendicular':
      // The foot on the first line: the lines are undirected, but swapping them is the other foot.
      return (
        b.kind === 'common-perpendicular' &&
        samePair(a.on[0], a.on[1], b.on[0], b.on[1]) &&
        samePair(a.other[0], a.other[1], b.other[0], b.other[1])
      );
    case 'dihedral-arm':
      return (
        b.kind === 'dihedral-arm' &&
        a.at === b.at &&
        a.witness === b.witness &&
        a.divisor === b.divisor &&
        samePair(a.edge[0], a.edge[1], b.edge[0], b.edge[1])
      );
    case 'surface-route-crossing':
      // A route is undirected, but each endpoint stays paired with its own face.
      return (
        b.kind === 'surface-route-crossing' &&
        ((a.from === b.from && a.to === b.to && sameSet(a.firstFace, b.firstFace) && sameSet(a.secondFace, b.secondFace)) ||
          (a.from === b.to && a.to === b.from && sameSet(a.firstFace, b.secondFace) && sameSet(a.secondFace, b.firstFace)))
      );
    case 'rim-angle':
      return b.kind === 'rim-angle' && a.bodyId === b.bodyId && a.cap === b.cap && a.angle === b.angle;
    case 'sphere-angle':
      return b.kind === 'sphere-angle' && a.bodyId === b.bodyId && a.latitude === b.latitude && a.longitude === b.longitude;
    case 'side-angle':
      return b.kind === 'side-angle' && a.bodyId === b.bodyId && a.angle === b.angle && a.t === b.t;
  }
}

/**
 * The same plane in two definitions: a face cycle walked any way (`sameCycle`) when neither
 * carries a form, the plane's own identity (`samePlaneRef`) when both carry the same one, and
 * never a plane given by points against one given by parallelism — those are two assertions
 * even where they happen to fix one plane (D-097).
 */
function samePlaneOf(a: PointPlaneRef, b: PointPlaneRef): boolean {
  if (a.form !== b.form) return false;
  return a.form === undefined ? sameCycle(a.refs, b.refs) : samePlaneRef(definitionPlaneRef(a), definitionPlaneRef(b));
}

/** A stored centre assertion that guarantees this circle's centre whenever it resolves. */
export function faceCircleCenterDefSupports(def: PointDef, circle: Pick<FaceCircle, 'kind' | 'refs'>): boolean {
  if (def.kind !== 'face-incenter' && def.kind !== 'face-circumcenter' && def.kind !== 'face-common-circle-center') return false;
  return (
    sameCycle(def.refs, circle.refs) &&
    (def.kind === 'face-common-circle-center' ||
      (circle.kind === 'face-incircle' ? def.kind === 'face-incenter' : def.kind === 'face-circumcenter'))
  );
}

export function sameRefs(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((ref, index) => ref === b[index]);
}

/** The same two ends, whichever way round a definition happened to store them. */
function samePair(a: string, b: string, c: string, d: string): boolean {
  return (a === c && b === d) || (a === d && b === c);
}

/** The same vertices, in whatever order they were collected. */
export function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const seen = new Set(b);
  return a.every((ref) => seen.has(ref));
}

/**
 * The same face walked from any corner, in either direction.
 *
 * A face reaches a definition in the winding of whoever found it, and that winding is not
 * part of the object: ABCD, BCDA and DCBA are one face, one plane and one centre. This is
 * the structural half of what `faceRefsForDisplay` does for names — the same cycle, without
 * asking the scene which of its traversals is the one to read aloud.
 */
function sameCycle(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  for (const direction of [b, [...b].reverse()]) {
    for (let start = 0; start < direction.length; start += 1) {
      if (a.every((ref, index) => ref === direction[(start + index) % direction.length])) return true;
    }
  }
  return false;
}
