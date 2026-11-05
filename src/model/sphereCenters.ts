import { tr } from '../i18n/messages';
/**
 * The inscribed and the circumscribed sphere of a polyhedron, a cone and a cylinder.
 *
 * Like the circles of a face (`faceCircles`), a sphere here is either exact or refused in
 * words. Two failures are told apart, because a teacher needs different advice for them:
 * the sphere does not exist at all (`absent`: the vertices are not concyclic in space, the
 * cylinder is not as tall as it is wide), or it exists but its centre leaves the numbers
 * the platform computes with (`inexact`: a face area that is not a sum of radicals).
 *
 * The circumsphere centre is the solution of a linear system, exact wherever the divisions
 * are. The insphere centre and radius solve a linear system whose coefficients include the
 * face areas |n|; they are exact exactly when every face area is. Both systems are
 * over-determined, so after the elimination every original equation is checked again: an
 * existence claim is judged on the data and not on the rows the elimination left.
 *
 * The radius is returned squared, as everywhere else.
 */

import { convexHullFaces, type HullInput } from '../geometry/hull';
import { RAD_ONE, type Rad, radAdd, radDiv, radEq, radIsZero, radMul, radMulRat, radSign, radSqrt, radSquare, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDot, vLen, vLenSq, vMid, vNeg, vScale, vSub } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import type { InscriptionKind } from './types';

export type SphereOutcome =
  { ok: true; center: V3; radiusSq: Rad } | { ok: false; cause: 'degenerate' | 'absent' | 'inexact'; reason: string };

const NOT_CLOSED = tr('Сначала постройте замкнутый многогранник.');
const INEXACT_CENTER = tr('Центр шара не выражается точно в поддерживаемых числах с корнями.');
const NO_CIRCUMSPHERE = tr('Около этого многогранника нельзя описать шар: его вершины не лежат на одной сфере.');
const NO_INSPHERE = tr('В этот многогранник нельзя вписать шар: нет точки, равноудалённой от плоскостей всех граней.');
const INEXACT_AREAS = tr(
  'Площади граней не выражаются точно в поддерживаемых числах с корнями, поэтому центр вписанного шара нельзя построить точно.',
);

function refused(cause: 'degenerate' | 'absent' | 'inexact', reason: string): SphereOutcome {
  return { ok: false, cause, reason };
}

/**
 * Gauss–Jordan elimination over exact numbers. Each row holds the `unknowns` coefficients
 * and the right-hand side. The pivot is the shortest nonzero entry, which keeps the radical
 * sums small; `rank` means fewer independent equations than unknowns.
 */
function solve(rows: readonly (readonly Rad[])[], unknowns: number): { ok: true; x: Rad[] } | { ok: false; cause: 'rank' | 'inexact' } {
  const work = rows.map((row) => [...row]);
  for (let col = 0; col < unknowns; col += 1) {
    let at = -1;
    for (let i = col; i < work.length; i += 1) {
      if (radIsZero(work[i][col])) continue;
      if (at < 0 || work[i][col].terms.length < work[at][col].terms.length) at = i;
    }
    if (at < 0) return { ok: false, cause: 'rank' };
    [work[col], work[at]] = [work[at], work[col]];

    const pivot = work[col][col];
    for (let j = col; j <= unknowns; j += 1) {
      const scaled = radDiv(work[col][j], pivot);
      if (scaled === null) return { ok: false, cause: 'inexact' };
      work[col][j] = scaled;
    }
    for (let i = 0; i < work.length; i += 1) {
      const factor = work[i][col];
      if (i === col || radIsZero(factor)) continue;
      for (let j = col; j <= unknowns; j += 1) work[i][j] = radSub(work[i][j], radMul(factor, work[col][j]));
    }
  }
  return { ok: true, x: work.slice(0, unknowns).map((row) => row[unknowns]) };
}

const vec = (a: readonly Rad[]): V3 => ({ x: a[0], y: a[1], z: a[2] });

/** The centre and the squared radius of a polyhedron's sphere, from the vertices in any order. */
export function polyhedronSphere(points: readonly HullInput[], sphere: InscriptionKind): SphereOutcome {
  const hull = convexHullFaces(points);
  if (hull.warning !== null || hull.faces.length < 4) return refused('degenerate', NOT_CLOSED);

  const position = new Map(points.map((point) => [point.id, point.position]));
  const faces = hull.faces.map((ids) => ids.map((id) => position.get(id) as V3));
  const vertices = [...new Set(hull.faces.flat())].map((id) => position.get(id) as V3);
  return sphere === 'circumscribed' ? circumsphere(vertices) : insphere(faces, vertices);
}

function circumsphere(vertices: readonly V3[]): SphereOutcome {
  // Relative to the first vertex O: 2(Pₖ−O)·Y = |Pₖ−O|², with the centre O + Y.
  const origin = vertices[0];
  const legs = vertices.slice(1).map((vertex) => vSub(vertex, origin));
  const rows = legs.map((leg) => [radMulRat(leg.x, rat(2n)), radMulRat(leg.y, rat(2n)), radMulRat(leg.z, rat(2n)), vLenSq(leg)]);
  const solved = solve(rows, 3);
  if (!solved.ok) return solved.cause === 'inexact' ? refused('inexact', INEXACT_CENTER) : refused('absent', NO_CIRCUMSPHERE);

  const offset = vec(solved.x);
  const radiusSq = vLenSq(offset);
  const equidistant = legs.every((leg) => radEq(vLenSq(vSub(offset, leg)), radiusSq));
  return equidistant ? { ok: true, center: vAdd(origin, offset), radiusSq } : refused('absent', NO_CIRCUMSPHERE);
}

function insphere(faces: readonly (readonly V3[])[], vertices: readonly V3[]): SphereOutcome {
  const origin = vertices[0];
  const inside = vCentroid(vertices);
  // Outward normal n of each face; the centre Y and the radius r satisfy n·Y + |n|·r = n·(P−O).
  const rows: Rad[][] = [];
  for (const corners of faces) {
    let normal = vCross(vSub(corners[1], corners[0]), vSub(corners[2], corners[0]));
    if (radSign(vDot(normal, vSub(inside, corners[0]))) > 0) normal = vNeg(normal);
    const length = vLen(normal);
    if (length === null) return refused('inexact', INEXACT_AREAS);
    rows.push([normal.x, normal.y, normal.z, length, vDot(normal, vSub(corners[0], origin))]);
  }
  const solved = solve(rows, 4);
  if (!solved.ok) return solved.cause === 'inexact' ? refused('inexact', INEXACT_CENTER) : refused('absent', NO_INSPHERE);

  const [x, y, z, radius] = solved.x;
  const centre = vec([x, y, z]);
  const touches = rows.every((row) => radEq(radAdd(vDot(vec(row), centre), radMul(row[3], radius)), row[4]));
  if (!touches || radSign(radius) <= 0) return refused('absent', NO_INSPHERE);
  return { ok: true, center: vAdd(origin, centre), radiusSq: radMul(radius, radius) };
}

/** The sphere touching the base and every generatrix, or passing through the apex and the rim. */
export function coneSphere(cone: Extract<BodyGeometry, { kind: 'cone' }>, sphere: InscriptionKind): SphereOutcome {
  const axis = vSub(cone.apex, cone.base);
  const heightSq = vLenSq(axis);
  const rim = cone.radiusSq;
  // The centre stands at base + t·axis. Inscribed: t·h = r with r = R·h / (R + √(R²+h²)), which
  // gives t = (√(R²(R²+h²)) − R²) / h². Circumscribed: t = (h² − R²) / (2h²).
  const root = sphere === 'inscribed' ? radSqrt(radMul(rim, radAdd(rim, heightSq))) : RAD_ONE;
  if (root === null)
    return refused('inexact', tr('Центр шара, вписанного в этот конус, не выражается точно в поддерживаемых числах с корнями.'));
  const t = sphere === 'inscribed' ? radDiv(radSub(root, rim), heightSq) : radDiv(radSub(heightSq, rim), radMulRat(heightSq, rat(2n)));
  if (t === null) return refused('inexact', INEXACT_CENTER);

  const center = vAdd(cone.base, vScale(axis, t));
  const radiusSq = sphere === 'inscribed' ? radMul(radMul(t, t), heightSq) : radMul(radSquare(radSub(RAD_ONE, t)), heightSq);
  return { ok: true, center, radiusSq };
}

/** Both spheres share the midpoint of the axis; only a cylinder as tall as it is wide has an insphere. */
export function cylinderSphere(cylinder: Extract<BodyGeometry, { kind: 'cylinder' }>, sphere: InscriptionKind): SphereOutcome {
  const center = vMid(cylinder.base, cylinder.top);
  const heightSq = vLenSq(vSub(cylinder.top, cylinder.base));
  if (sphere === 'circumscribed') return { ok: true, center, radiusSq: radAdd(cylinder.radiusSq, radMulRat(heightSq, rat(1n, 4n))) };
  if (!radEq(radMulRat(cylinder.radiusSq, rat(4n)), heightSq)) {
    return refused('absent', tr('В этот цилиндр нельзя вписать шар: высота цилиндра не равна диаметру основания.'));
  }
  return { ok: true, center, radiusSq: cylinder.radiusSq };
}
