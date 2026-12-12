/** A short symbol can lose the names of its vertices. Keep its exact drawing with the
 * calculation that assigned it, separate from the cues shown by default. */
import { pyramidFaces } from '../../geometry/pyramidFaces';
import type { V3 } from '../../math/vec3';
import type { Cue } from '../types';

export function boundarySymbol(symbol: string, faces: V3[][], filled = true) {
  return { symbol, cues: faces.map((points): Cue => ({ kind: 'polygon', points, filled, color: 'focus' })) };
}

export function pyramidSymbol(index: number, base: readonly V3[], apex: V3) {
  return boundarySymbol(`V${index}`, pyramidFaces(base, apex));
}

export function heightSymbols(foot: V3, poles: readonly { position: V3 }[]) {
  return poles.map(({ position }, i) => ({
    symbol: `h${i + 1}`,
    cues: [{ kind: 'segment', from: foot, to: position, color: 'focus' } satisfies Cue],
  }));
}
