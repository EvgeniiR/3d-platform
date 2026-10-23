/** Exact native-topology membership; the current source owns box and theorem authentication. */
import type { FigureSource, Square } from '../claim/types';

export interface NativeBoxProgramFamily {
  readonly family: 'vertical-diagonal';
  /** Original native vertices in rectangle order, without replacing the declared plane triple. */
  readonly vertices: Square;
}

function ring(value: readonly string[]): value is Square {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    [0, 1, 2, 3].every((index) => Object.hasOwn(value, index) && typeof value[index] === 'string' && value[index].length > 0)
  );
}

/**
 * The caller authenticates the nondegenerate box, positive dimensions and original paired rings.
 * Each vertical diagonal rectangle contains exactly four native vertices; any three determine it.
 * This membership result leaves the current source, literal plane and its aliases with the caller.
 */
export function recognizeNativeBoxProgramFamily(
  figure: FigureSource | undefined,
  orderedTriple: readonly string[],
): NativeBoxProgramFamily | null {
  if (figure?.kind !== 'box' || !ring(figure.bottom) || !ring(figure.top)) return null;
  if (
    !Array.isArray(orderedTriple) ||
    orderedTriple.length !== 3 ||
    ![0, 1, 2].every((index) => Object.hasOwn(orderedTriple, index) && typeof orderedTriple[index] === 'string')
  )
    return null;
  const b = figure.bottom,
    t = figure.top,
    native = [b[0], b[1], b[2], b[3], t[0], t[1], t[2], t[3]],
    triple = [orderedTriple[0], orderedTriple[1], orderedTriple[2]];
  if (new Set(native).size !== 8 || new Set(triple).size !== 3) return null;
  for (const index of [0, 1]) {
    const vertices: Square = [b[index], b[index + 2], t[index + 2], t[index]];
    if (triple.every((point) => vertices.includes(point)))
      return Object.freeze({ family: 'vertical-diagonal', vertices: Object.freeze(vertices) });
  }
  return null;
}
