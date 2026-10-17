import type { LineRef } from '../claim/types';

/** Original selected carriers, retained across every reduction and independent replay. */
export interface SkewQuestion {
  readonly kind: 'distance-skew-lines';
  readonly first: LineRef;
  readonly second: LineRef;
}
export type SkewArgument = 'geometry' | 'volume';
