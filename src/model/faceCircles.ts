import { tr } from '../i18n/messages';
/**
 * The inscribed and the circumscribed circle of a face.
 *
 * These are not the "centre of a face" of D-013. That one is the intersection of the
 * medians, of the diagonals, or the symmetry centre of a regular polygon — three
 * justifications for the same point. The incentre and the circumcentre are different
 * points, and for a scalene triangle all three stand apart. Placing the foot of a cone's
 * height on a face is a question about one of these two, and answering it with the
 * centroid would be a plausible wrong number.
 *
 * Two things are kept honest here.
 *
 * **Existence.** A triangle has both circles. A quadrilateral has a circumcircle only if
 * its vertices are concyclic and an incircle only if a circle can touch all four sides.
 * Both are decided by exact predicates, and where the circle does not exist the caller
 * gets the reason in words rather than something similar.
 *
 * **Expressibility.** The circumcentre is a rational function of the coordinates, so it
 * is exact whenever the division is (see `radDiv`). The incentre is not: it divides the
 * vertices in the ratio of the side *lengths*, and a length is a square root that our
 * numbers do not always contain — √(1+√2) is not a sum of radicals. Then the point does
 * not exist in the exact model at all, and that is said plainly.
 *
 * The radius is returned squared. r² stays inside the exact numbers even where r itself
 * does not, so a circle never fails to exist merely because its radius is unwriteable;
 * the label takes the square root at the presentation border (`rootValue`) and marks the
 * approximation there.
 */

import { crossLines } from '../geometry/cross';
import { formatNumber, radToPlain, rootValue } from '../math/format';
import { recognizeFaceCenter } from './faceCenter';
import { RAD_ONE, type Rad, radDiv, radEq, radMul, radMulRat, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vIsZero, vLen, vLenSq, vScale, vSub } from '../math/vec3';

export interface FaceCircle {
  center: V3;
  /** The squared radius: r itself is a square root and is taken only for the label. */
  radiusSq: Rad;
}

export type FaceCircleOutcome =
  | { ok: true; circle: FaceCircle }
  | { ok: false; reason: string };

const DEGENERATE = tr("грань вырождена: её вершины лежат на одной прямой");
const INEXPRESSIBLE = tr("центр не выражается точно в поддерживаемых числах с корнями");

/**
 * The circle through the vertices of a face.
 *
 * Three points always have one; the rest of the vertices must land on it, and that is
 * checked by exact equality of squared distances — a quadrilateral is cyclic or it is
 * not, and “almost” is not a case.
 */
export function faceCircumcircle(corners: readonly V3[]): FaceCircleOutcome {
  if (corners.length < 3) return { ok: false, reason: tr("для окружности нужны три вершины") };

  const [p0, p1, p2] = corners;
  const a = vSub(p1, p0);
  const b = vSub(p2, p0);
  const normal = vCross(a, b);
  if (vIsZero(normal)) return { ok: false, reason: DEGENERATE };

  // C = P₀ + ((|a|²·b − |b|²·a) × n) / (2|n|²), the circumcentre of the triangle P₀P₁P₂.
  const numerator = vCross(vSub(vScale(b, vLenSq(a)), vScale(a, vLenSq(b))), normal);
  const inverse = radDiv(RAD_ONE, radMulRat(vLenSq(normal), rat(2n)));
  if (inverse === null) return { ok: false, reason: INEXPRESSIBLE };

  const center = vAdd(p0, vScale(numerator, inverse));
  const radiusSq = vLenSq(vSub(p0, center));
  for (const corner of corners.slice(3)) {
    if (!radEq(vLenSq(vSub(corner, center)), radiusSq)) {
      return { ok: false, reason: tr("вершины этой грани не лежат на одной окружности") };
    }
  }
  return { ok: true, circle: { center, radiusSq } };
}

/**
 * The circle touching every side of a face from inside.
 *
 * The centre is where two internal bisectors meet. A bisector is built as
 * |v|·u + |u|·v instead of the sum of two unit vectors — same direction, one division
 * fewer — but the lengths are still needed, and this is the step that can fail outside
 * the supported numbers.
 *
 * Whether the circle exists is then decided without any division at all: the squared
 * distances to the sides are compared cross-multiplied, and the centre must lie on the
 * inner side of every one of them. A point equidistant from all side *lines* but outside
 * the polygon is not an incentre.
 */
export function faceIncircle(corners: readonly V3[]): FaceCircleOutcome {
  if (corners.length < 3) return { ok: false, reason: tr("для окружности нужны три вершины") };

  const normal = vCross(vSub(corners[1], corners[0]), vSub(corners[2], corners[0]));
  if (vIsZero(normal)) return { ok: false, reason: DEGENERATE };

  const first = bisector(corners, 0);
  const second = bisector(corners, 1);
  if (!first || !second) {
    return {
      ok: false,
      reason: tr("длины сторон этой грани не выражаются точно, поэтому центр вписанной окружности нельзя построить точно"),
    };
  }

  const meeting = crossLines(corners[0], first, corners[1], second);
  if (!meeting.ok) {
    return {
      ok: false,
      reason: meeting.why === 'inexpressible'
        ? INEXPRESSIBLE
        : tr("в этот многоугольник нельзя вписать окружность"),
    };
  }
  const center = meeting.at;

  // |w × d|² / |d|² is the squared distance from the centre to a side line. Comparing
  // them pairwise cross-multiplied keeps the check exact and division-free.
  const sides = corners.map((corner, index) => {
    const direction = vSub(corners[(index + 1) % corners.length], corner);
    const leg = vSub(center, corner);
    return { direction, numerator: vLenSq(vCross(leg, direction)), denominator: vLenSq(direction), leg };
  });

  let side = 0;
  for (const { direction, leg } of sides) {
    const turn = radSign(vDot(vCross(direction, leg), normal));
    if (turn === 0 || (side !== 0 && turn !== side)) {
      return { ok: false, reason: tr("в этот многоугольник нельзя вписать окружность") };
    }
    side = turn;
  }
  for (const other of sides.slice(1)) {
    const equal = radSub(
      radMul(sides[0].numerator, other.denominator),
      radMul(other.numerator, sides[0].denominator),
    );
    if (radSign(equal) !== 0) {
      return {
        ok: false,
        reason: tr("в этот многоугольник нельзя вписать окружность: она не коснулась бы всех сторон"),
      };
    }
  }

  const radiusSq = radDiv(sides[0].numerator, sides[0].denominator);
  if (radiusSq === null) return { ok: false, reason: INEXPRESSIBLE };
  return { ok: true, circle: { center, radiusSq } };
}

/**
 * Direction of the internal bisector at vertex `index`, or null when the sides adjacent
 * to it have no exact length.
 */
function bisector(corners: readonly V3[], index: number): V3 | null {
  const at = corners[index];
  const before = vSub(corners[(index - 1 + corners.length) % corners.length], at);
  const after = vSub(corners[(index + 1) % corners.length], at);
  const lengthBefore = vLen(before);
  const lengthAfter = vLen(after);
  if (!lengthBefore || !lengthAfter) return null;
  return vAdd(vScale(before, lengthAfter), vScale(after, lengthBefore));
}

/**
 * Three points a face can give, and they are three different points: the centre of
 * D-013 coincides with the other two only on a regular face. Each answers for itself
 * whether the face it is asked about has it.
 */
export type FaceKind = 'face-center' | 'face-incenter' | 'face-circumcenter';

export type FaceSupport = { supported: true; label: string } | { supported: false; reason: string };

export const FACE_KINDS: readonly FaceKind[] = ['face-center', 'face-incenter', 'face-circumcenter'];

/** The radius as plain text: exact when the root can be extracted, otherwise «≈». */
function radiusText(radiusSq: Rad): string {
  const value = rootValue(radiusSq);
  return value.exact ? radToPlain(value.exact) : `≈ ${formatNumber(value.approx)}`;
}

/**
 * Whether this face has such a point — and what it is called in words. One answer to three
 * questions: the centre of the face, the centre of the inscribed circle, the centre of the circumscribed one.
 */
export function faceSupport(kind: FaceKind, positions: readonly V3[]): FaceSupport {
  if (kind === 'face-center') {
    const support = recognizeFaceCenter(positions);
    return support.supported ? { supported: true, label: support.label } : { supported: false, reason: support.reason };
  }
  const outcome = kind === 'face-incenter' ? faceIncircle(positions) : faceCircumcircle(positions);
  if (!outcome.ok) return { supported: false, reason: outcome.reason };
  const letter = kind === 'face-incenter' ? 'r' : 'R';
  return { supported: true, label: `${letter} = ${radiusText(outcome.circle.radiusSq)}` };
}
