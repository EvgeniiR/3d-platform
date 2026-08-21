import { describe, expect, it } from 'vitest';
import { v3int } from '../math/vec3';
import { radAdd, radFromInt, radSqrtRat } from '../math/rad';
import { rat } from '../math/rational';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { bodyMeasures, circleMeasures, faceMeasures, pointMeasures, segmentLength, segmentMeasures } from './measures';

const cm = unitScale('cm');
/** Между числом и единицей стоит неразрывный пробел: «4 см» не переносится по строкам. */
const NBSP = '\u00a0';

describe('измерения выбранного объекта', () => {
  it('длина диагонали грани остаётся точной', () => {
    const measures = segmentMeasures(v3int(0, 0, 0), v3int(2, 2, 0), PLAIN_SCALE);
    expect(measures).toEqual([{ label: 'Длина', value: '2√2 ≈ 2,8284' }]);
  });

  it('целая длина не получает приближения', () => {
    expect(segmentMeasures(v3int(0, 0, 0), v3int(0, 0, 3), PLAIN_SCALE)).toEqual([
      { label: 'Длина', value: '3' },
    ]);
  });

  it('единица длины приписывается и точному значению, и приближению', () => {
    expect(segmentMeasures(v3int(0, 0, 0), v3int(1, 1, 0), cm)).toEqual([
      { label: 'Длина', value: `√2${NBSP}см ≈ 1,4142${NBSP}см` },
    ]);
  });

  it('масштаб a пишется без пробела', () => {
    expect(segmentMeasures(v3int(0, 0, 0), v3int(0, 4, 0), SYMBOL_SCALE)).toEqual([
      { label: 'Длина', value: '4a' },
    ]);
  });

  it('у отрезка нулевой длины измерений нет', () => {
    expect(segmentMeasures(v3int(1, 1, 1), v3int(1, 1, 1), PLAIN_SCALE)).toEqual([]);
  });


  it('площадь и периметр квадратной грани', () => {
    const square = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(0, 2, 0)];
    expect(faceMeasures(square, cm)).toEqual([
      { label: 'Площадь', value: `4${NBSP}см²` },
      { label: 'Периметр', value: `8${NBSP}см` },
    ]);
  });

  it('периметр-сумма радикалов берётся в скобки перед единицей', () => {
    const triangle = [v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 1, 0)];
    const [area, perimeter] = faceMeasures(triangle, cm);
    expect(area).toEqual({ label: 'Площадь', value: `1/2${NBSP}см² ≈ 0,5${NBSP}см²` });
    expect(perimeter).toEqual({ label: 'Периметр', value: `(2+√2)${NBSP}см ≈ 3,4142${NBSP}см` });
  });

  it('окружность: радиус, длина и площадь круга с π в записи', () => {
    expect(circleMeasures(radFromInt(4), PLAIN_SCALE)).toEqual([
      { label: 'Радиус', value: '2' },
      { label: 'Длина окружности', value: '4π ≈ 12,5664' },
      { label: 'Площадь круга', value: '4π ≈ 12,5664' },
    ]);
  });

  it('цилиндр: объём и полная поверхность в единицах разной степени', () => {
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

  it('конус называет образующую и делит объём на три', () => {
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

  it('шар: объём 4/3πr³', () => {
    const measures = bodyMeasures({ kind: 'sphere', center: v3int(0, 0, 0), radiusSq: radFromInt(9) }, PLAIN_SCALE);
    expect(measures[0]).toEqual({ label: 'Радиус', value: '3' });
    expect(measures[1].value).toBe('36π ≈ 113,0973');
    expect(measures[2].value).toBe('36π ≈ 113,0973');
  });

  it('координаты точки: величина стоит в подписи', () => {
    expect(pointMeasures(v3int(0, 2, 2), cm)).toEqual([
      { label: 'Координаты, см', value: '(0; 2; 2)' },
    ]);
    expect(pointMeasures(v3int(0, 2, 2), SYMBOL_SCALE)).toEqual([
      { label: 'Координаты в единицах a', value: '(0; 2; 2)' },
    ]);
  });
});

/**
 * Одна и та же длина одного и того же ребра не может быть подписана на двух чертежах
 * по-разному. Значение и его запись считает `segmentLength`, а чертёж выбирает только
 * то, сколько этой записи печатать.
 */
describe('одна запись длины на все чертежи', () => {
  const from = v3int(0, 0, 0);
  const diagonal = v3int(4, 4, 0);

  it('полная форма дописывает приближение, краткая обрывается на точном значении', () => {
    expect(segmentLength(from, diagonal, cm, 'full')).toBe(`4√2${NBSP}см ≈ 5,6569${NBSP}см`);
    expect(segmentLength(from, diagonal, cm, 'exact')).toBe(`4√2${NBSP}см`);
  });

  it('масштаб a приписывается в обеих формах и без пробела', () => {
    expect(segmentLength(from, diagonal, SYMBOL_SCALE, 'full')).toBe('4√2a ≈ 5,6569a');
    expect(segmentLength(from, diagonal, SYMBOL_SCALE, 'exact')).toBe('4√2a');
  });

  it('целая длина не получает приближения ни в одной форме', () => {
    expect(segmentLength(from, v3int(0, 0, 3), PLAIN_SCALE, 'full')).toBe('3');
    expect(segmentLength(from, v3int(0, 0, 3), PLAIN_SCALE, 'exact')).toBe('3');
  });

  it('инспектор и подпись на сцене берут ту же строку, что и полная форма', () => {
    expect(segmentMeasures(from, diagonal, cm)[0].value).toBe(segmentLength(from, diagonal, cm, 'full'));
  });

  /**
   * Корень, который не извлекается, — не запись длины, а её условие: над ребром развёртки
   * «√(4+2√2)» не прочитать с задней парты. Краткая форма отдаёт это место приближению,
   * и обе формы сходятся к одному числу.
   */
  it('невыразимый корень краткая форма отдаёт приближению', () => {
    const corner = { x: radAdd(radFromInt(1n), radSqrtRat(rat(2n))), y: radFromInt(1n), z: radFromInt(0n) };
    expect(segmentLength(from, corner, PLAIN_SCALE, 'full')).toBe('√(4+2√2) ≈ 2,6131');
    expect(segmentLength(from, corner, PLAIN_SCALE, 'exact')).toBe('≈ 2,6131');
  });

  it('у отрезка нулевой длины записи нет', () => {
    expect(segmentLength(v3int(1, 1, 1), v3int(1, 1, 1), cm, 'exact')).toBeNull();
    expect(segmentLength(v3int(1, 1, 1), v3int(1, 1, 1), cm, 'full')).toBeNull();
  });
});
