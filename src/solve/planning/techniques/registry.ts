/** The technique registry: one import line and one entry per technique file keeps parallel slices apart. */
import { compare } from '../../claim/identity';
import { footPerpendicular } from './footPerpendicular';
import { footProjection } from './footProjection';
import { lateralFaces } from './lateralFaces';
import { oppositeFaces } from './oppositeFaces';
import { parallelCarrier } from './parallelCarrier';
import { parallelDistance } from './parallelDistance';
import { perpendicularPlane } from './perpendicularPlane';
import { pointLine } from './pointLine';
import { pointPlane } from './pointPlane';
import { skew } from './skew';
import { tetrahedronVolumeBaseHeight } from './tetrahedronVolume';
import { TRIANGLE_AREA_TECHNIQUES } from './triangleArea';
import type { Technique } from './types';

/** Registered techniques, in no required order (planning sorts by id). */
export const TECHNIQUES: readonly Technique[] = Object.freeze([
  footPerpendicular,
  footProjection,
  lateralFaces,
  oppositeFaces,
  parallelCarrier,
  parallelDistance,
  perpendicularPlane,
  pointLine,
  pointPlane,
  skew,
  ...TRIANGLE_AREA_TECHNIQUES,
  tetrahedronVolumeBaseHeight,
]);

let scoped: readonly Technique[] | undefined;
/** Engineering seam for tests and probes: a scoped replacement of the registry, never a production input. */
export function withTechniques<T>(techniques: readonly Technique[], run: () => T): T {
  const outer = scoped;
  scoped = techniques;
  try {
    return run();
  } finally {
    scoped = outer;
  }
}

/** The registry in canonical (id) order; ids are unique. */
export function registeredTechniques(): readonly Technique[] {
  const list = [...(scoped ?? TECHNIQUES)].sort((a, b) => compare(a.id, b.id));
  for (let at = 1; at < list.length; at += 1) if (list[at].id === list[at - 1].id) throw new Error(`Duplicate technique ${list[at].id}`);
  return list;
}
