import { vEq, vIsZero, vCross, vDot, vSub, type V3 } from '../math/vec3';
import { radEq, radIsZero } from '../math/rad';
import type { Cue, CueColor } from '../solve/types';

const priority: Record<CueColor, number> = { aux: 0, b: 1, a: 2, result: 3, focus: 4 };

/** Exact geometric identity, independent of endpoint order, colour and dash style. */
function same(a: V3, b: V3, p: V3, q: V3): boolean {
  return (vEq(a, p) && vEq(b, q)) || (vEq(a, q) && vEq(b, p));
}

function sides(cue: Cue): readonly (readonly [V3, V3])[] {
  if (cue.kind === 'segment' || cue.kind === 'vector') return [[cue.from, cue.to]];
  const points = cue.kind === 'polygon' ? cue.points : cue.kind === 'plane' ? cue.outline : undefined;
  return points?.map((p, i) => [p, points[(i + 1) % points.length]] as const) ?? [];
}

/** One owner per coincident stroke: arrow semantics, then focus/result, then solid over dashed.
 * Labels and fills remain attached to their own objects, even when their stroke is shared.
 */
export function ownsCueStroke(cues: readonly Cue[], index: number, from: V3, to: V3, includePlanes = true): boolean {
  const rank = (cue: Cue) => (cue.kind === 'vector' ? 100 : 0) + priority[cue.color] * 10 + (cue.kind === 'segment' && cue.dashed ? 0 : 1);
  const current = rank(cues[index]);
  return !cues.some(
    (cue, other) =>
      other !== index &&
      (includePlanes || cue.kind !== 'plane') &&
      (rank(cue) > current || (rank(cue) === current && other < index)) &&
      sides(cue).some(([p, q]) => same(from, to, p, q)),
  );
}

/** Exact identity of the drawing, including its label and colour. */
export function sameCue(a: Cue, b: Cue): boolean {
  if (a.kind !== b.kind || a.color !== b.color) return false;
  if (a.kind === 'body' && b.kind === 'body') return a.id === b.id;
  if (a.kind === 'point' && b.kind === 'point') return a.label === b.label && vEq(a.at, b.at);
  if (a.kind === 'vector' && b.kind === 'vector') return a.label === b.label && vEq(a.from, b.from) && vEq(a.to, b.to);
  if (a.kind === 'segment' && b.kind === 'segment')
    return a.label === b.label && !!a.dashed === !!b.dashed && same(a.from, a.to, b.from, b.to);
  const cycle = (a: readonly V3[] | undefined, b: readonly V3[] | undefined) =>
    a === undefined || b === undefined ? a === b : a.length === b.length && a.every((p, i) => vEq(p, b[i]));
  if (a.kind === 'plane' && b.kind === 'plane')
    return (
      a.label === b.label &&
      cycle(a.outline, b.outline) &&
      vIsZero(vCross(a.plane.normal, b.plane.normal)) &&
      radIsZero(vDot(a.plane.normal, vSub(a.plane.point, b.plane.point)))
    );
  if (a.kind === 'polygon' && b.kind === 'polygon') return a.label === b.label && !!a.filled === !!b.filled && cycle(a.points, b.points);
  if (a.kind === 'circle' && b.kind === 'circle')
    return a.label === b.label && vEq(a.center, b.center) && radEq(a.radiusSq, b.radiusSq) && vIsZero(vCross(a.normal, b.normal));
  if (a.kind === 'angle' && b.kind === 'angle')
    return a.label === b.label && vEq(a.at, b.at) && vEq(a.toward1, b.toward1) && vEq(a.toward2, b.toward2);
  if (a.kind === 'line' && b.kind === 'line')
    return a.label === b.label && vIsZero(vCross(a.direction, b.direction)) && vIsZero(vCross(a.direction, vSub(a.through, b.through)));
  return false;
}

/** Folded calculation fragments can repeat the same cue; one semantic object has one fill/label. */
export function uniqueCues(cues: readonly Cue[]): Cue[] {
  return cues.filter((cue, index) => !cues.slice(0, index).some((previous) => sameCue(cue, previous)));
}
