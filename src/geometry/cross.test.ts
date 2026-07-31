import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { type V3, v3int, vSub } from '../math/vec3';
import { crossLines, crossPlane } from './cross';
import { planeFromPoints } from './section';

/** Точка с координатами-выражениями: «√3» и подобное пишется как в поле ввода. */
function p(x: string, y: string, z: string): V3 {
  return { x: parseExact(x), y: parseExact(y), z: parseExact(z) };
}

function approx(v: V3): [number, number, number] {
  return [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];
}

/** Куб с ребром 4: A(0,0,0), B(4,0,0), C(4,4,0), D(0,4,0) и верх на z = 4. */
const A = v3int(0, 0, 0);
const B = v3int(4, 0, 0);
const C = v3int(4, 4, 0);
const D = v3int(0, 4, 0);
const A1 = v3int(0, 0, 4);
const B1 = v3int(4, 0, 4);
const C1 = v3int(4, 4, 4);

describe('пересечение прямых', () => {
  it('диагонали грани пересекаются точно в её центре', () => {
    const result = crossLines(A, vSub(C, A), B, vSub(D, B));
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([2, 2, 0]);
  });

  it('скрещивающиеся рёбра куба не пересекаются', () => {
    // AB лежит в основании, C1B1 — на верхней грани и не над AB.
    const result = crossLines(A, vSub(B, A), C1, vSub(B1, C1));
    expect(result).toEqual({ ok: false, why: 'skew' });
  });

  it('параллельные рёбра распознаются отдельно от скрещивающихся', () => {
    expect(crossLines(A, vSub(B, A), D, vSub(C, D))).toEqual({ ok: false, why: 'parallel' });
  });

  it('совпадающие прямые тоже не дают единственной точки', () => {
    expect(crossLines(A, vSub(B, A), B, vSub(A, B))).toEqual({ ok: false, why: 'parallel' });
  });

  it('вырожденное направление не роняет вычисление', () => {
    expect(crossLines(A, v3int(0, 0, 0), B, vSub(C, B))).toEqual({ ok: false, why: 'parallel' });
  });

  it('пересечение продолжений: прямые встречаются за пределами отрезков', () => {
    // AB вдоль оси x и прямая через (6, 2, 0) вниз по y — встречаются в (6, 0, 0),
    // то есть за концом B.
    const result = crossLines(A, vSub(B, A), v3int(6, 2, 0), v3int(0, -1, 0));
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([6, 0, 0]);
  });

  it('точность держится на координатах с корнями', () => {
    // Диагонали ромба с вершинами (±√3, 0) и (0, ±1) пересекаются ровно в начале.
    const result = crossLines(p('-√3', '0', '0'), p('2√3', '0', '0'), p('0', '-1', '0'), p('0', '2', '0'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      // Ровно ноль, а не «почти»: точная арифметика сравнивает с нулём без epsilon.
      expect(approx(result.at)).toEqual([0, 0, 0]);
    }
  });
});

describe('пересечение прямой с плоскостью', () => {
  const base = planeFromPoints(A, B, C);

  it('боковое ребро встречает плоскость основания в своей нижней вершине', () => {
    const result = crossPlane(A1, vSub(A, A1), base!);
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([0, 0, 0]);
  });

  it('наклонная прямая встречает плоскость основания за пределами куба', () => {
    // Из точки над кубом вниз и вбок: пересечение оказывается вне грани, и это законно —
    // именно так продолжают прямую при построении сечения.
    const result = crossPlane(v3int(2, 2, 4), v3int(1, 0, -1), base!);
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([6, 2, 0]);
  });

  it('прямая, параллельная плоскости, пересечения не даёт', () => {
    expect(crossPlane(A1, vSub(B1, A1), base!)).toEqual({ ok: false, why: 'parallel' });
  });

  it('прямая внутри плоскости тоже считается параллельной: точка не одна', () => {
    expect(crossPlane(A, vSub(B, A), base!)).toEqual({ ok: false, why: 'parallel' });
  });
});
