import { tr } from '../i18n/messages';
/**
 * The readout of two bodies that are similar with one centre (`similarities`): the ratio of the
 * heights k, then k² for areas and k³ for volumes, and the actual measures of the part and of the whole.
 * It sits behind the same closed reveal as every other measure (D-059): the ratios are the answer to
 * the questions this construction is made for.
 */

import { radMul } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { type BodyHost, figureHull, similaritiesOf, type Similarity } from './bodyRelations';
import { resolveBodies } from './bodies';
import { fillingRows } from './liquidFill';
import { type Measurement, polyhedronQuantities, quantityText, ratioText, roundSolidQuantities } from './measures';
import { resolvedPolyhedraOf } from './polyhedra';
import { resolveScene } from './resolveScene';
import type { Scene } from './types';

function quantitiesOf(scene: Scene, host: BodyHost) {
  if (host.kind === 'body') {
    const geometry = resolveBodies(scene, resolveScene(scene)).find((body) => body.id === host.id)?.geometry;
    return geometry ? roundSolidQuantities(geometry) : null;
  }
  const faces =
    host.kind === 'figure'
      ? figureHull(scene)?.faces.map((face) => face.positions)
      : resolvedPolyhedraOf(scene)
          .find((found) => found.id === host.id)
          ?.faces.map((face) => face.positions);
  return faces ? polyhedronQuantities(faces) : null;
}

/** k, k², k³ and the volumes and total surfaces of the part and of the whole; nothing when a body cannot be measured. */
export function similarityMeasures(scene: Scene, similarity: Similarity, scale: MeasureScale): Measurement[] {
  const part = quantitiesOf(scene, similarity.part);
  const whole = quantitiesOf(scene, similarity.whole);
  if (!part || !whole) return [];
  const k = similarity.k;
  const k2 = radMul(k, k);
  return [
    { label: tr('Коэффициент подобия k (отношение высот)'), value: ratioText(k, scale) },
    { label: tr('k² — отношение площадей'), value: ratioText(k2, scale) },
    { label: tr('k³ — отношение объёмов'), value: ratioText(radMul(k2, k), scale) },
    { label: tr('Объём части'), value: quantityText(part.volume, 3, scale) },
    { label: tr('Объём целого'), value: quantityText(whole.volume, 3, scale) },
    { label: tr('Площадь полной поверхности части'), value: quantityText(part.surface, 2, scale) },
    { label: tr('Площадь полной поверхности целого'), value: quantityText(whole.surface, 2, scale) },
  ];
}

/** What the host's own card adds when it is a part of a similar pair or of a liquid level, or the whole of one: nothing otherwise. */
export function relationRows(scene: Scene, host: BodyHost, scale: MeasureScale): Measurement[] {
  return [...similarityRows(scene, host, scale), ...fillingRows(scene, host, scale)];
}

export function similarityRows(scene: Scene, host: BodyHost, scale: MeasureScale): Measurement[] {
  const [first] = similaritiesOf(scene, host);
  return first ? similarityMeasures(scene, first, scale) : [];
}
