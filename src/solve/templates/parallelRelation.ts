import type { LineRef, PointId } from '../claim/types';

/** The names a relation is written with: `line` writes (and records) a segment, `tex` a point. */
export interface RelationNames {
  readonly line: (edge: LineRef) => string;
  readonly tex: (point: PointId) => string;
}

/**
 * Whether two segments lie on one line, which parallel directions that share a point do; `extra` is the
 * point of `first` that is not on `second` (`null` when they are the same segment).
 */
function oneLine(first: LineRef, second: LineRef): { readonly extra: PointId | null } | null {
  const proper = (edge: LineRef) => edge[0] !== edge[1];
  if (!proper(first) || !proper(second) || !first.some((point) => second.includes(point))) return null;
  return { extra: first.find((point) => !second.includes(point)) ?? null };
}

/**
 * The parallel relation of two segments in school form. Segments with a common point are on one line, not
 * parallel lines: the row says that the point of the first that is not shared lies on the line of the second, and the same
 * segment twice says nothing (`null`).
 */
export function parallelRelationTex(first: LineRef, second: LineRef, names: RelationNames): string | null {
  const a = names.line(first),
    b = names.line(second);
  const shared = oneLine(first, second);
  if (!shared) return `${a}\\parallel ${b}`;
  return shared.extra === null ? null : `${names.tex(shared.extra)}\\in (${b})`;
}

/**
 * A directed equality in school form: the segments are parallel (or, for a negative scale, parallel and oppositely
 * directed, `\\uparrow\\downarrow`) and the lengths are in a ratio; no vectors, and a factor of one is not written.
 * Segments on one line state the incidence instead of the parallelism (`parallelRelationTex`).
 */
export function directedEqualityTex(
  first: LineRef,
  second: LineRef,
  names: RelationNames,
  factor: string | null,
  opposite = false,
): string | null {
  const a = names.line(first),
    b = names.line(second);
  const equality = `${a}=${factor ? `${factor}\\,` : ''}${b}`;
  const shared = opposite ? null : oneLine(first, second);
  if (!shared) return `${a}${opposite ? '\\uparrow\\downarrow ' : '\\parallel '}${b},\\quad ${equality}`;
  return shared.extra === null ? null : `${names.tex(shared.extra)}\\in (${b}),\\quad ${equality}`;
}
