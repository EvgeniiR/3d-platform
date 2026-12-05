/** Parts of the coordinate-vector solutions that more than one kind of task uses. */

import { type Rad, radDiv, radFromRat, radSign, radToNumber } from '../math/rad';
import { rat, ratMul } from '../math/rational';
import { type V3, vAdd, vDot, vLenSq, vScale, vScaleRat, vSub } from '../math/vec3';
import { factorTex, quotientSubstitutionTex } from './helpers';
import { type Pt, type SolveInput } from './types';

/** Literal coordinates in a scene without a native figure are already the premises of its argument. */
export function hasGivenCoordinates(input: SolveInput, points: readonly Pt[]): boolean {
  const scene = input.scene;
  return Boolean(
    scene &&
      (!scene.template || scene.template.id === 'coordinate-system') &&
      points.every((point) => scene.points.some(({ id, def }) => id === point.id && def.kind === 'coords')),
  );
}

/**
 * How far a direction arrow reaches.
 *
 * A normal and a cross product are defined up to a positive factor: the coordinates the
 * solver happens to hold are one representative of a direction, not a length the drawing
 * is about. Drawn at that length the arrow can dwarf the figure — `n⃗ = (0; −48; 18√3)` is
 * fifty-seven units over a prism eight across, and since the camera reaches far enough to
 * frame every cue, the prism arrives on screen as a blob with its six vertex labels
 * stacked on one another. Whether the reduction to integral coordinates happened to
 * succeed is not something the class should be able to see.
 *
 * The arrow is therefore halved or doubled until it is between a quarter and a half of the
 * figure — exact arithmetic throughout, the factor a power of two, and the direction
 * untouched. `FIGURE_SPAN` is the widest the figure gets along an axis; a scene with
 * nothing to measure against leaves the vector alone.
 */
function figureSpan(points: readonly Pt[] | undefined): number {
  if (!points || points.length < 2) return 0;
  return Math.max(
    ...(['x', 'y', 'z'] as const).map((axis) => {
      const along = points.map((point) => radToNumber(point.position[axis]));
      return Math.max(...along) - Math.min(...along);
    }),
  );
}

export function arrowTip(from: V3, direction: V3, points: readonly Pt[] | undefined): V3 {
  const span = figureSpan(points);
  const length = Math.sqrt(radToNumber(vLenSq(direction)));
  if (!(length > 0) || !(span > 0)) return vAdd(from, direction);
  let factor = rat(1n);
  let drawn = length;
  // Bounded either way: a direction is never zero here, so the halving and the doubling
  // each terminate, and the guard keeps a degenerate span from spinning the loop.
  for (let step = 0; step < 64 && drawn > span * 0.5; step += 1) {
    factor = ratMul(factor, rat(1n, 2n));
    drawn /= 2;
  }
  for (let step = 0; step < 64 && drawn < span * 0.25; step += 1) {
    factor = ratMul(factor, rat(2n));
    drawn *= 2;
  }
  return vAdd(from, vScaleRat(direction, factor));
}

// ───────────────── volume and total surface area of the chosen solid ─────────────────

/** Substitution of a point's coordinates into Ax + By + Cz + D: 2·0 − 1·4 + 2·6 − 4 */
export function substituteEquation(a: bigint, b: bigint, c: bigint, d: bigint, point: V3, explicit = false): string {
  const parts: string[] = [];
  const push = (coefficient: bigint, value: Rad) => {
    if (coefficient === 0n) return;
    const sign = coefficient < 0n ? '-' : parts.length === 0 ? '' : '+';
    const abs = coefficient < 0n ? -coefficient : coefficient;
    // In a distance formula every coefficient is written: `4·3 − 3·0 + 1·12 + 0`, not `… + 12`.
    const multiplier = abs === 1n && !explicit ? '' : `${abs}\\cdot`;
    parts.push(`${sign}${multiplier}${factorTex(value)}`);
  };
  push(a, point.x);
  push(b, point.y);
  push(c, point.z);
  // A zero free term is written too, so that no summand can be mistaken for it.
  if (d !== 0n || (explicit && parts.length > 0)) {
    parts.push(`${d < 0n ? '-' : parts.length === 0 ? '' : '+'}${d < 0n ? -d : d}`);
  }
  return parts.length > 0 ? parts.join('') : '0';
}

/** The projection of a point onto a line given by a point and a direction. */
export function footOnLine(point: V3, origin: V3, direction: V3): V3 | null {
  const t = radDiv(vDot(vSub(point, origin), direction), vDot(direction, direction));
  if (t === null) return null;
  return vAdd(origin, vScale(direction, t));
}

/**
 * A substituted quotient of one already-signed quantity over one already-formatted
 * denominator — a length, or several lengths already joined by `\cdot` — without
 * stacking one bar over another.
 *
 * Every coordinate angle, distance and volume below divides exactly this shape: an
 * absolute scalar, vector or triple product over the length or lengths that normalize
 * it, and either side can already be a fraction — a cube of edge 4 with a point a third
 * of the way along a diagonal produces `4√3/3` as a length. `quotientSubstitutionTex`
 * (`./helpers`) is where the `\dfrac`-or-colon choice is made; wrapping the numerator in
 * `[{tex}]` asks for the shape it wants without repeating that decision at each call site.
 */
export function dividedTex(numeratorTex: string, denominatorTex: string): string {
  return quotientSubstitutionTex([{ tex: numeratorTex }], [denominatorTex]);
}

// ─────────────────────────────── angles ───────────────────────────────

/** A line/plane angle uses non-obtuse directions; an oriented dihedral does not. */
export function nonObtuseDirection(first: V3, second: V3): { direction: V3; reversed: boolean } {
  const reversed = radSign(vDot(first, second)) < 0;
  return { direction: reversed ? vScale(second, radFromRat(rat(-1n))) : second, reversed };
}
