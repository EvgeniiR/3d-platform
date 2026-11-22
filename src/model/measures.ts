import { tr } from '../i18n/messages';
/**
 * Exact measurements of the selected object — what the panel shows beside it.
 *
 * Computed by the same core as the solution, and by the same formulas: the length of an
 * edge of a cube with side 2 is 2√2, not 2.8284. The approximation is appended beside it
 * and only when the exact form is irrational: first the mathematics, then its decimal shadow.
 *
 * The layer is purely computational and knows nothing about selection and panels. The
 * inspector chooses what to ask, and the formula for a cone's volume cannot be kept in markup.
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
  radIsLabelReadable,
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
import { eulerCounts } from './eulerCounts';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import type { BodyGeometry } from './bodies';
import type { ConicArea } from './conicSection';

export interface Measurement {
  /** What is measured: “Length” (length), “Area” (area), “Volume” (volume). */
  label: string;
  /** The ready text with the dimension: “2√2 cm ≈ 2.8284 cm”. */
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
 * The exact form with the dimension, followed by the approximation if the exact value is
 * irrational. A sum of radicals is put in parentheses: “2+2√2 cm” would read as if the
 * centimetres belonged only to the second term.
 */
function measureText(value: DisplayValue, power: DimensionPower, scale: MeasureScale, form: MeasureForm = 'full'): string {
  // An exact value that cannot be read is not worth showing at all: the length from a point
  // placed by a click on a round body comes out as a fraction of a dozen digits.
  const approximation = dimensionalPlain(formatNumber(value.approx), power, scale);
  if (value.exact && !radIsLabelReadable(value.exact)) return `≈ ${approximation}`;
  if (form === 'exact' && !value.exact) return `≈ ${approximation}`;
  const bracket = value.sum === true && hasLabel(scale);
  const exact = dimensionalPlain(bracket ? `(${value.plain})` : value.plain, power, scale);
  if (form === 'exact') return exact;
  if (value.exact && !needsApprox(value.exact)) return exact;
  return `${exact} ≈ ${approximation}`;
}

/** A quantity that may or may not carry π, written as the notation of its kind: a factor of π always gets its decimal. */
export function quantityText(value: PiValue, power: DimensionPower, scale: MeasureScale): string {
  return value.pi ? piText(value, power, scale) : measureText(value.factor, power, scale);
}

/** Preserve the exact expression when it is an operand in a measurement comparison. */
export function exactQuantityText(value: PiValue, power: DimensionPower, scale: MeasureScale): string {
  return dimensionalPlain(piValuePlain(value), power, scale);
}

/** A dimensionless exact number (a ratio): the exact form with its decimal behind «≈» when irrational or fractional. */
export function ratioText(value: Rad, scale: MeasureScale): string {
  return measureText(exactValue(value), 0, scale);
}

/** The same for a quantity with π: the approximation is always needed here — see `PiValue`. */
function piText(value: PiValue, power: DimensionPower, scale: MeasureScale): string {
  const exact = dimensionalPlain(piValuePlain(value), power, scale);
  return `${exact} ≈ ${dimensionalPlain(formatNumber(piValueApprox(value)), power, scale)}`;
}

/**
 * The coordinates of a point. The unit stands in the caption, not beside every number: as in
 * the headers of the vertex table, and «(0; 2 см; 2 см)» does not sprawl across the line.
 */
export function pointMeasures(position: V3, scale: MeasureScale): Measurement[] {
  const label =
    scale.kind === 'unit'
      ? tr('Координаты, {{0}}', [unitLabel(scale.unit)])
      : scale.kind === 'symbol'
        ? tr('Координаты в единицах {{0}}', [scale.symbol])
        : tr('Координаты');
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
export function segmentLength(from: V3, to: V3, scale: MeasureScale, form: MeasureForm = 'full'): string | null {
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

/** The coordinates of the vector from one point to another, in the units of the points' own. */
export function vectorMeasures(from: V3, to: V3): Measurement[] {
  return [{ label: tr('Координаты вектора'), value: vecToLabel(vSub(to, from)) }];
}

/** The length of a segment. For a segment degenerated into a point there is nothing to measure. */
export function segmentMeasures(from: V3, to: V3, scale: MeasureScale): Measurement[] {
  // The inspector and the scene label one chosen object: the full form, approximation included.
  const value = segmentLength(from, to, scale, 'full');
  return value === null ? [] : [{ label: tr('Длина'), value }];
}

/** The area and perimeter of a face. The area is asked for more often, so it comes first. */
export function faceMeasures(positions: readonly V3[], scale: MeasureScale): Measurement[] {
  if (positions.length < 3) return [];
  const sides = positions.map((position, index) => ({
    coefficient: rat(1n),
    radicand: vLenSq(vSub(positions[(index + 1) % positions.length], position)),
  }));
  return [
    { label: tr('Площадь'), value: quantityText(polygonAreaQuantity(positions), 2, scale) },
    { label: tr('Периметр'), value: measureText(rootSumValue(sides), 1, scale) },
  ];
}

type MeasuredSection =
  | { kind: 'polygon'; polygon: readonly V3[] }
  | { kind: 'circle'; radiusSq: Rad }
  | { kind: 'conic'; area: ConicArea | null }
  | { kind: 'window' };

export const polygonAreaQuantity = (positions: readonly V3[]): PiValue => piValue(polygonArea(positions), false);
export const diskAreaQuantity = (radiusSq: Rad): PiValue => piValue(exactValue(radiusSq));

/** An oblique cut contributes an exact area only when its geometry carries one. */
export function sectionAreaQuantity(geometry: MeasuredSection): PiValue | null {
  switch (geometry.kind) {
    case 'polygon':
      return polygonAreaQuantity(geometry.polygon);
    case 'circle':
      return diskAreaQuantity(geometry.radiusSq);
    case 'conic':
      return geometry.area?.kind === 'exact' ? diskAreaQuantity(geometry.area.overPi) : null;
    case 'window':
      return null;
  }
}

/**
 * The area of a section and what it is measured by further.
 *
 * A section has two forms, and they cannot be measured by one formula: a polygon has area
 * and perimeter, a disk has πr² and a circumference; an oblique conic has an area only where the
 * field carries it. The area comes first in both, because
 * that is what the problem asks for; the radius of a disk comes last — it is an input, not an answer.
 *
 * The type is taken by form, not imported from the sections model: only two fields are
 * needed here, and an extra link between "how it is measured" and "how it is computed"
 * would gain nothing.
 */
export function sectionMeasures(
  geometry: MeasuredSection,
  scale: MeasureScale,
): Measurement[] {
  if (geometry.kind === 'window') return [];
  // An oblique section has no exact measure but the one ellipse whole inside a cylinder; the rest is said in words (D-069).
  if (geometry.kind === 'conic') {
    if (!geometry.area) return [];
    const value =
      geometry.area.kind === 'approximate'
        ? `≈ ${dimensionalPlain(formatNumber(geometry.area.overPi * Math.PI), 2, scale)}`
        : quantityText(diskAreaQuantity(geometry.area.overPi), 2, scale);
    return [{ label: tr('Площадь'), value }];
  }
  if (geometry.kind === 'polygon') return faceMeasures(geometry.polygon, scale);
  return [
    { label: tr('Площадь'), value: piText(diskAreaQuantity(geometry.radiusSq), 2, scale) },
    {
      label: tr('Длина окружности'),
      value: piText(piValue(rootSumValue([{ coefficient: rat(2n), radicand: geometry.radiusSq }])), 1, scale),
    },
    { label: tr('Радиус'), value: measureText(rootValue(geometry.radiusSq), 1, scale) },
  ];
}

/**
 * The radius, circumference and area of a disk.
 *
 * The area takes R² itself as the multiplier of π, not its root: squaring an extracted
 * root back is an extra chance to lose the exact value.
 */
export function circleMeasures(radiusSq: Rad, scale: MeasureScale): Measurement[] {
  return [
    { label: tr('Радиус'), value: measureText(rootValue(radiusSq), 1, scale) },
    {
      label: tr('Длина окружности'),
      value: piText(piValue(rootSumValue([{ coefficient: rat(2n), radicand: radiusSq }])), 1, scale),
    },
    { label: tr('Площадь круга'), value: piText(diskAreaQuantity(radiusSq), 2, scale) },
  ];
}

/**
 * The volume and total surface area of a polyhedron — by the same core as the solver's.
 *
 * The faces arrive ready-made: the convex hull builds them, and it also decides whether the
 * figure has a surface at all. An empty list means "nothing to measure" — the card then
 * writes neither a zero nor a dash, but shows the reason it already has.
 */
interface SolidQuantities {
  volume: PiValue;
  surface: PiValue;
}

export function polyhedronQuantities(faces: readonly (readonly V3[])[]): SolidQuantities | null {
  const measures = measuresOfPolyhedron(faces);
  return measures ? { volume: piValue(exactValue(measures.volume), false), surface: piValue(measures.surface, false) } : null;
}

function roundQuantities(measures: ReturnType<typeof measuresOfSolid>): SolidQuantities {
  return { volume: piValue(rootSumValue(measures.volumeFactor)), surface: piValue(rootSumValue(measures.surfaceFactor)) };
}

export function roundSolidQuantities(geometry: BodyGeometry): SolidQuantities {
  return roundQuantities(measuresOfSolid(geometry));
}

function solidMeasureRows(quantities: SolidQuantities, scale: MeasureScale): Measurement[] {
  return [
    { label: tr('Объём'), value: quantityText(quantities.volume, 3, scale) },
    { label: tr('Площадь полной поверхности'), value: quantityText(quantities.surface, 2, scale) },
  ];
}

export function figureMeasures(faces: readonly (readonly V3[])[], scale: MeasureScale): Measurement[] {
  const quantities = polyhedronQuantities(faces);
  return quantities ? solidMeasureRows(quantities, scale) : [];
}

/** The numbers of vertices, edges and faces of the hull and Euler's relation, one row: В − Р + Г in Russian books, V − E + F in English ones. */
export function eulerMeasures(faces: readonly (readonly V3[])[]): Measurement[] {
  const counts = eulerCounts(faces);
  if (!counts) return [];
  return [
    {
      label: tr('Вершины, рёбра, грани'),
      value: tr('В = {{0}}, Р = {{1}}, Г = {{2}}; В − Р + Г = {{0}} − {{1}} + {{2}} = {{3}}', [
        counts.vertices,
        counts.edges,
        counts.faces,
        counts.characteristic,
      ]),
    },
  ];
}

/** The dimensions of a round body, its volume and total surface area — by the same formulas as the solver's. */
export function bodyMeasures(geometry: BodyGeometry, scale: MeasureScale): Measurement[] {
  const measures = measuresOfSolid(geometry);
  const list: Measurement[] = [{ label: tr('Радиус'), value: measureText(rootValue(measures.radiusSq), 1, scale) }];
  if (measures.heightSq) {
    list.push({ label: tr('Высота'), value: measureText(rootValue(measures.heightSq), 1, scale) });
  }
  if (measures.slantSq) {
    list.push({ label: tr('Образующая'), value: measureText(rootValue(measures.slantSq), 1, scale) });
  }
  list.push(...solidMeasureRows(roundQuantities(measures), scale));
  return list;
}
