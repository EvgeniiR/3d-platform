import { sectionSideVolumes, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { dimensionalPlain, hasLabel, type DimensionPower, type MeasureScale } from '../math/dimension';
import { exactValue, piValue, piValuePlain, rootValue, type DisplayValue } from '../math/format';
import { RAD_ZERO } from '../math/rad';
import { vLenSq, vSub, type V3 } from '../math/vec3';
import type { FigureFace } from './figure';
import type { ResolvedSection } from './sections';

export type ExplorationReading = { value: string | null; detail?: string };

function exactText(value: DisplayValue, power: DimensionPower, scale: MeasureScale): string {
  return dimensionalPlain(value.sum && hasLabel(scale) ? `(${value.plain})` : value.plain, power, scale);
}

export function distanceReading(a: V3 | null, b: V3 | null, scale: MeasureScale): ExplorationReading {
  if (!a || !b) return { value: null, detail: tr('Одна из точек в этом положении не построена') };
  return { value: exactText(rootValue(vLenSq(vSub(a, b))), 1, scale) };
}

function sectionShape(cut: ResolvedSection | undefined): string {
  if (cut?.contact) return cut.contact.points.length === 1 ? tr('Точка касания') : tr('Отрезок касания');
  const geometry = cut?.geometry;
  if (geometry?.kind === 'polygon') {
    return geometry.coincidesWithFace ? tr('Сечение по грани') : tr('Вершин сечения: {{0}}', [geometry.polygon.length]);
  }
  if (geometry?.kind === 'circle') return tr('Круг');
  if (geometry?.kind === 'conic') return geometry.note ?? tr('Коническое сечение');
  return cut?.error ?? tr('Сечение не построено');
}

export function sectionAreaReading(cut: ResolvedSection | undefined, scale: MeasureScale): ExplorationReading {
  const detail = sectionShape(cut);
  if (cut?.contact) return { value: exactText(exactValue(RAD_ZERO), 2, scale), detail };
  const geometry = cut?.geometry;
  if (geometry?.kind === 'polygon') return { value: exactText(geometry.area, 2, scale), detail };
  const factor =
    geometry?.kind === 'circle'
      ? geometry.radiusSq
      : geometry?.kind === 'conic' && geometry.area?.kind === 'exact'
        ? geometry.area.overPi
        : null;
  if (factor !== null) {
    return { value: dimensionalPlain(piValuePlain(piValue(exactValue(factor))), 2, scale), detail };
  }
  return {
    value: null,
    detail: geometry?.kind === 'conic' ? tr('Точная площадь этого сечения недоступна') : detail,
  };
}

/** Read the actual resolved cut so the sample uses the same plane as the drawing at this stop. */
export function sectionVolumeReading(
  cut: ResolvedSection | undefined,
  base: Plane | string,
  faces: readonly FigureFace[],
  side: 0 | 1,
  scale: MeasureScale,
): ExplorationReading {
  const detail = sectionShape(cut);
  const point = cut?.geometry?.kind === 'polygon' ? cut.geometry.polygon[0] : cut?.contact?.points[0];
  if (!point || typeof base === 'string' || cut?.target !== undefined) return { value: null, detail };
  try {
    const volume = sectionSideVolumes(
      faces.map((face) => face.positions),
      { point, normal: base.normal },
    );
    if (volume !== null) return { value: exactText(exactValue(volume[side]), 3, scale), detail };
  } catch {
    // Exact separation by signs may fail in the same field as an exact quotient.
  }
  return { value: null, detail: tr('Не удалось точно вычислить объём этой части') };
}
