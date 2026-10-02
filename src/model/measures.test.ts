import { describe, expect, it } from 'vitest';
import { v3int } from '../math/vec3';
import { radAdd, radFromInt, radSqrtRat } from '../math/rad';
import { rat } from '../math/rational';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { bodyMeasures, circleMeasures, faceMeasures, pointMeasures, segmentLength, segmentMeasures } from './measures';

const cm = unitScale('cm');
/** A non-breaking space stands between the number and the unit: “4 cm” does not wrap across lines. */
const NBSP = '\u00a0';

describe('measurements of the selected object', () => {
  it('the length of a face diagonal stays exact', () => {
    const measures = segmentMeasures(v3int(0, 0, 0), v3int(2, 2, 0), PLAIN_SCALE);
    expect(measures).toEqual([{ label: 'Длина', value: '2√2 ≈ 2,8284' }]);
  });

  it('an integer length gets no approximation', () => {
    expect(segmentMeasures(v3int(0, 0, 0), v3int(0, 0, 3), PLAIN_SCALE)).toEqual([
      { label: 'Длина', value: '3' },
    ]);
  });

  it('the length unit is attached to both the exact value and the approximation', () => {
    expect(segmentMeasures(v3int(0, 0, 0), v3int(1, 1, 0), cm)).toEqual([
      { label: 'Длина', value: `√2${NBSP}см ≈ 1,4142${NBSP}см` },
    ]);
  });

  it('the scale a is written without a space', () => {
    expect(segmentMeasures(v3int(0, 0, 0), v3int(0, 4, 0), SYMBOL_SCALE)).toEqual([
      { label: 'Длина', value: '4a' },
    ]);
  });

  it('a zero-length segment has no measurements', () => {
    expect(segmentMeasures(v3int(1, 1, 1), v3int(1, 1, 1), PLAIN_SCALE)).toEqual([]);
  });


  it('area and perimeter of a square face', () => {
    const square = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(0, 2, 0)];
    expect(faceMeasures(square, cm)).toEqual([
      { label: 'Площадь', value: `4${NBSP}см²` },
      { label: 'Периметр', value: `8${NBSP}см` },
    ]);
  });

  it('a perimeter that is a sum of radicals is parenthesized before the unit', () => {
    const triangle = [v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 1, 0)];
    const [area, perimeter] = faceMeasures(triangle, cm);
    expect(area).toEqual({ label: 'Площадь', value: `1/2${NBSP}см² ≈ 0,5${NBSP}см²` });
    expect(perimeter).toEqual({ label: 'Периметр', value: `(2+√2)${NBSP}см ≈ 3,4142${NBSP}см` });
  });

  it('circle: radius, circumference and disc area with π in the notation', () => {
    expect(circleMeasures(radFromInt(4), PLAIN_SCALE)).toEqual([
      { label: 'Радиус', value: '2' },
      { label: 'Длина окружности', value: '4π ≈ 12,5664' },
      { label: 'Площадь круга', value: '4π ≈ 12,5664' },
    ]);
  });

  it('cylinder: volume and total surface in units of different powers', () => {
    const measures = bodyMeasures(
      { kind: 'cylinder', base: v3int(0, 0, 0), top: v3int(0, 0, 3), radiusSq: radFromInt(4) },
      cm,
    );
    expect(measures).toEqual([
      { label: 'Радиус', value: `2${NBSP}см` },
      { label: 'Высота', value: `3${NBSP}см` },
      { label: 'Объём', value: `12π${NBSP}см³ ≈ 37,6991${NBSP}см³` },
      { label: 'Полная поверхность', value: `20π${NBSP}см² ≈ 62,8319${NBSP}см²` },
    ]);
  });

  it('a cone names the slant height and divides the volume by three', () => {
    const measures = bodyMeasures(
      { kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, 4), radiusSq: radFromInt(9) },
      PLAIN_SCALE,
    );
    expect(measures.map((measure) => measure.label)).toEqual([
      'Радиус',
      'Высота',
      'Образующая',
      'Объём',
      'Полная поверхность',
    ]);
    expect(measures[2].value).toBe('5');
    expect(measures[3].value).toBe('12π ≈ 37,6991');
    // S = πr(r + l) = π·3·8.
    expect(measures[4].value).toBe('24π ≈ 75,3982');
  });

  it('sphere: volume 4/3πr³', () => {
    const measures = bodyMeasures({ kind: 'sphere', center: v3int(0, 0, 0), radiusSq: radFromInt(9) }, PLAIN_SCALE);
    expect(measures[0]).toEqual({ label: 'Радиус', value: '3' });
    expect(measures[1].value).toBe('36π ≈ 113,0973');
    expect(measures[2].value).toBe('36π ≈ 113,0973');
  });

  it('point coordinates: the quantity is in the label', () => {
    expect(pointMeasures(v3int(0, 2, 2), cm)).toEqual([
      { label: 'Координаты, см', value: '(0; 2; 2)' },
    ]);
    expect(pointMeasures(v3int(0, 2, 2), SYMBOL_SCALE)).toEqual([
      { label: 'Координаты в единицах a', value: '(0; 2; 2)' },
    ]);
  });
});

/**
 * The same length of the same edge cannot be labeled differently on two drawings.
 * The value and its notation are computed by `segmentLength`; a drawing only chooses
 * how much of that notation to print.
 */
describe('one length notation for all drawings', () => {
  const from = v3int(0, 0, 0);
  const diagonal = v3int(4, 4, 0);

  it('the full form appends the approximation, the short one stops at the exact value', () => {
    expect(segmentLength(from, diagonal, cm, 'full')).toBe(`4√2${NBSP}см ≈ 5,6569${NBSP}см`);
    expect(segmentLength(from, diagonal, cm, 'exact')).toBe(`4√2${NBSP}см`);
  });

  it('the scale a is attached in both forms and without a space', () => {
    expect(segmentLength(from, diagonal, SYMBOL_SCALE, 'full')).toBe('4√2a ≈ 5,6569a');
    expect(segmentLength(from, diagonal, SYMBOL_SCALE, 'exact')).toBe('4√2a');
  });

  it('an integer length gets no approximation in either form', () => {
    expect(segmentLength(from, v3int(0, 0, 3), PLAIN_SCALE, 'full')).toBe('3');
    expect(segmentLength(from, v3int(0, 0, 3), PLAIN_SCALE, 'exact')).toBe('3');
  });

  it('the inspector and the scene label take the same string as the full form', () => {
    expect(segmentMeasures(from, diagonal, cm)[0].value).toBe(segmentLength(from, diagonal, cm, 'full'));
  });

  /**
   * A root that cannot be simplified is not a notation of a length but its condition: above a net edge
   * «√(4+2√2)» cannot be read from the back desk. The short form gives that place to the approximation,
   * and both forms converge to one number.
   */
  it('the short form gives an inexpressible root to the approximation', () => {
    const corner = { x: radAdd(radFromInt(1n), radSqrtRat(rat(2n))), y: radFromInt(1n), z: radFromInt(0n) };
    expect(segmentLength(from, corner, PLAIN_SCALE, 'full')).toBe('√(4+2√2) ≈ 2,6131');
    expect(segmentLength(from, corner, PLAIN_SCALE, 'exact')).toBe('≈ 2,6131');
  });

  it('a zero-length segment has no notation', () => {
    expect(segmentLength(v3int(1, 1, 1), v3int(1, 1, 1), cm, 'exact')).toBeNull();
    expect(segmentLength(v3int(1, 1, 1), v3int(1, 1, 1), cm, 'full')).toBeNull();
  });
});
