/**
 * Точные измерения выбранного объекта — то, что панель показывает рядом с ним.
 *
 * Считается тем же ядром, что и решение, и теми же формулами: длина ребра куба со
 * стороной 2 — это 2√2, а не 2,8284. Приближение дописывается рядом и только тогда,
 * когда точная запись иррациональна: сначала математика, потом её десятичная тень.
 *
 * Слой чисто вычислительный и ничего не знает про выделение и панели. Инспектор
 * выбирает, что спросить, а формулу объёма конуса нельзя держать в разметке.
 */

import { radSign, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { vLenSq, vSub, type V3 } from '../math/vec3';
import {
  exactValue,
  formatNumber,
  needsApprox,
  piValue,
  piValueApprox,
  piValuePlain,
  radIsReadable,
  rootSumValue,
  rootValue,
  vecToLabel,
  type DisplayValue,
  type PiValue,
} from '../math/format';
import { dimensionalPlain, hasLabel, type DimensionPower, type MeasureScale } from '../math/dimension';
import { unitLabel } from '../i18n/locale';
import { polygonArea } from '../geometry/section';
import { measuresOfSolid } from './solidMeasures';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import type { BodyGeometry } from './bodies';

export interface Measurement {
  /** Что измерено: «Длина», «Площадь», «Объём». */
  label: string;
  /** Готовая запись с размерностью: «2√2 см ≈ 2,8284 см». */
  value: string;
}

/**
 * How much of a measurement a drawing writes down.
 *
 * `full` — the exact value and, when it is irrational, the decimal approximation behind
 * «≈». Exactly one object is labelled that way at a time: the inspector row and the label
 * the scene puts beside the selected object, where the approximation is the question the
 * teacher asks next.
 *
 * `exact` — the exact value alone. A net and an orthographic drawing label every edge at
 * once, and «≈ 5,6569» repeated a dozen times across one sheet is noise rather than an
 * answer. Only where there is no exact notation at all — a root that does not come out —
 * does the approximation stand on its own, because an unevaluated «√(1+√2)» over an edge
 * is not a length a class can read.
 *
 * The choice is the drawing's and is made at the call site; the value and its notation
 * are computed here once for every drawing.
 */
export type MeasureForm = 'full' | 'exact';

/**
 * Точная запись с размерностью, а за ней приближение, если точное значение
 * иррационально. Сумма радикалов берётся в скобки: «2+2√2 см» читалось бы так,
 * будто сантиметры относятся только ко второму слагаемому.
 */
function measureText(
  value: DisplayValue,
  power: DimensionPower,
  scale: MeasureScale,
  form: MeasureForm = 'full',
): string {
  // Точное значение, которое не читается, не стоит показывать вовсе: длина от точки,
  // поставленной щелчком по круглому телу, выходит дробью в десяток цифр.
  const approximation = dimensionalPlain(formatNumber(value.approx), power, scale);
  if (value.exact && !radIsReadable(value.exact)) return `≈ ${approximation}`;
  if (form === 'exact' && !value.exact) return `≈ ${approximation}`;
  const bracket = value.sum === true && hasLabel(scale);
  const exact = dimensionalPlain(bracket ? `(${value.plain})` : value.plain, power, scale);
  if (form === 'exact') return exact;
  if (value.exact && !needsApprox(value.exact)) return exact;
  return `${exact} ≈ ${approximation}`;
}

/** То же для величины с π: приближение здесь нужно всегда — см. `PiValue`. */
function piText(value: PiValue, power: DimensionPower, scale: MeasureScale): string {
  const exact = dimensionalPlain(piValuePlain(value), power, scale);
  return `${exact} ≈ ${dimensionalPlain(formatNumber(piValueApprox(value)), power, scale)}`;
}

/**
 * Координаты точки. Величина стоит в подписи, а не у каждого числа: так же, как в
 * заголовках таблицы вершин, и «(0; 2 см; 2 см)» не расползается по строке.
 */
export function pointMeasures(position: V3, scale: MeasureScale): Measurement[] {
  const label = scale.kind === 'unit'
    ? `Координаты, ${unitLabel(scale.unit)}`
    : scale.kind === 'symbol'
      ? `Координаты в единицах ${scale.symbol}`
      : 'Координаты';
  return [{ label, value: vecToLabel(position) }];
}

/**
 * The length of a segment as a drawing writes it down — the one place a length becomes
 * text. Every drawing asks here: the inspector, the label beside the selected object on
 * the scene, the net and the orthographic drawing. They differ only in `form`, so the
 * same edge cannot end up written two ways on two sheets.
 *
 * `null` when there is nothing to measure: a segment that has shrunk to a point.
 */
export function segmentLength(
  from: V3,
  to: V3,
  scale: MeasureScale,
  form: MeasureForm = 'full',
): string | null {
  return lengthText(vLenSq(vSub(to, from)), scale, form);
}

/**
 * A length given by its square, written the way every length is: the exact root when it
 * comes out, `√(…)` when it does not, and the decimal behind «≈» when the exact value is
 * irrational. `null` for zero — there is nothing to measure.
 *
 * The square is what exact geometry produces (a distance is √ of a dot product), so this is
 * the entry for any length that is not the distance between two stored points — how far a
 * section's plane has been moved, for one.
 */
export function lengthText(lengthSq: Rad, scale: MeasureScale, form: MeasureForm = 'full'): string | null {
  if (radSign(lengthSq) <= 0) return null;
  return measureText(rootValue(lengthSq), 1, scale, form);
}

/**
 * A length the exact field could not carry, written as the approximation it is (D-003):
 * «≈ 1,2345 см», never a bare decimal that would read as exact.
 */
export function approximateLengthText(value: number, scale: MeasureScale): string {
  return `≈ ${dimensionalPlain(formatNumber(value), 1, scale)}`;
}

/** Длина отрезка. У выродившегося в точку отрезка измерять нечего. */
export function segmentMeasures(from: V3, to: V3, scale: MeasureScale): Measurement[] {
  // The inspector and the scene label one chosen object: the full form, approximation included.
  const value = segmentLength(from, to, scale, 'full');
  return value === null ? [] : [{ label: 'Длина', value }];
}

/** Площадь и периметр грани. Площадь спрашивают чаще, поэтому она первая. */
export function faceMeasures(positions: readonly V3[], scale: MeasureScale): Measurement[] {
  if (positions.length < 3) return [];
  const sides = positions.map((position, index) => ({
    coefficient: rat(1n),
    radicand: vLenSq(vSub(positions[(index + 1) % positions.length], position)),
  }));
  return [
    { label: 'Площадь', value: measureText(polygonArea(positions), 2, scale) },
    { label: 'Периметр', value: measureText(rootSumValue(sides), 1, scale) },
  ];
}

/**
 * Площадь сечения и то, чем его меряют дальше.
 *
 * Сечение бывает двух форм, и мерить их одной формулой нельзя: у многоугольника площадь и
 * периметр, у круга — πr² и длина окружности. Площадь стоит первой у обеих, потому что её
 * и спрашивает задача; радиус у круга идёт последним — он вход, а не ответ.
 *
 * Тип берётся по форме, а не импортом из модели сечений: здесь нужны два поля, и лишняя
 * связь между «как измеряют» и «как считают» ничего бы не дала.
 */
export function sectionMeasures(
  geometry:
    | { kind: 'polygon'; polygon: readonly V3[] }
    | { kind: 'circle'; radiusSq: Rad },
  scale: MeasureScale,
): Measurement[] {
  if (geometry.kind === 'polygon') return faceMeasures(geometry.polygon, scale);
  return [
    { label: 'Площадь', value: piText(piValue(exactValue(geometry.radiusSq)), 2, scale) },
    {
      label: 'Длина окружности',
      value: piText(piValue(rootSumValue([{ coefficient: rat(2n), radicand: geometry.radiusSq }])), 1, scale),
    },
    { label: 'Радиус', value: measureText(rootValue(geometry.radiusSq), 1, scale) },
  ];
}

/**
 * Радиус, длина окружности и площадь круга.
 *
 * Площадь берёт множителем при π сам R², а не корень из него: возводить извлечённый
 * корень обратно в квадрат — лишний шанс потерять точное значение.
 */
export function circleMeasures(radiusSq: Rad, scale: MeasureScale): Measurement[] {
  return [
    { label: 'Радиус', value: measureText(rootValue(radiusSq), 1, scale) },
    {
      label: 'Длина окружности',
      value: piText(piValue(rootSumValue([{ coefficient: rat(2n), radicand: radiusSq }])), 1, scale),
    },
    { label: 'Площадь круга', value: piText(piValue(exactValue(radiusSq)), 2, scale) },
  ];
}

/**
 * Объём и полная поверхность многогранника — тем же ядром, что и у решателя.
 *
 * Грани приходят готовыми: их строит выпуклая оболочка, и она же решает, есть ли у
 * фигуры поверхность вообще. Пустой список означает «измерять нечего» — карточка тогда
 * не пишет ни нуля, ни прочерка, а показывает причину, которая у неё уже есть.
 */
export function figureMeasures(faces: readonly (readonly V3[])[], scale: MeasureScale): Measurement[] {
  const measures = measuresOfPolyhedron(faces);
  if (!measures) return [];
  return [
    { label: 'Объём', value: measureText(exactValue(measures.volume), 3, scale) },
    { label: 'Полная поверхность', value: measureText(measures.surface, 2, scale) },
  ];
}

/** Размеры круглого тела, его объём и полная поверхность — теми же формулами, что у решателя. */
export function bodyMeasures(geometry: BodyGeometry, scale: MeasureScale): Measurement[] {
  const measures = measuresOfSolid(geometry);
  const list: Measurement[] = [
    { label: 'Радиус', value: measureText(rootValue(measures.radiusSq), 1, scale) },
  ];
  if (measures.heightSq) {
    list.push({ label: 'Высота', value: measureText(rootValue(measures.heightSq), 1, scale) });
  }
  if (measures.slantSq) {
    list.push({ label: 'Образующая', value: measureText(rootValue(measures.slantSq), 1, scale) });
  }
  list.push({ label: 'Объём', value: piText(piValue(rootSumValue(measures.volumeFactor)), 3, scale) });
  list.push({
    label: 'Полная поверхность',
    value: piText(piValue(rootSumValue(measures.surfaceFactor)), 2, scale),
  });
  return list;
}
