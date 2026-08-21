import { describe, expect, it } from 'vitest';
import {
  decimalString,
  faceClickToPlacement,
  faceClickToSpot,
  faceParameters,
  faceSpotParameters,
  insideFace,
  quarterString,
  type FaceHit,
  type Vec,
} from './onFace';

/** Единичный квадрат в плоскости z = 0, вершины по кругу. */
function square(): FaceHit {
  return {
    ids: ['a', 'b', 'c', 'd'],
    corners: [
      [0, 0, 0],
      [4, 0, 0],
      [4, 4, 0],
      [0, 4, 0],
    ],
    at: [0, 0, 0],
  };
}

function triangle(): FaceHit {
  return {
    ids: ['a', 'b', 'c'],
    corners: [
      [0, 0, 0],
      [4, 0, 0],
      [0, 4, 0],
    ],
    at: [0, 0, 0],
  };
}

function clickAt(face: FaceHit, at: Vec, snap = true) {
  return faceClickToSpot({ ...face, at }, { snap });
}

describe('дроби и приближения', () => {
  it('пишет кратные четверти обыкновенной дробью', () => {
    expect(quarterString(0)).toBe('0');
    expect(quarterString(0.25)).toBe('1/4');
    expect(quarterString(0.5)).toBe('1/2');
    expect(quarterString(0.75)).toBe('3/4');
    expect(quarterString(1)).toBe('1');
    expect(quarterString(-0.75)).toBe('-3/4');
    expect(quarterString(1.25)).toBe('5/4');
  });

  it('без привязки округляет до четырёх знаков и не оставляет минус нуля', () => {
    expect(decimalString(0.371289)).toBe('0.3713');
    expect(decimalString(-0.00001)).toBe('0');
    expect(decimalString(2)).toBe('2');
  });
});

describe('разложение по базису грани', () => {
  it('базис — два ребра из первого угла, поэтому квадрат даёт единичный квадрат в (u, v)', () => {
    const { corners } = square();
    expect(faceParameters(corners, corners[0])).toEqual({ u: 0, v: 0 });
    expect(faceParameters(corners, corners[1])).toEqual({ u: 1, v: 0 });
    expect(faceParameters(corners, corners[2])).toEqual({ u: 1, v: 1 });
    expect(faceParameters(corners, corners[3])).toEqual({ u: 0, v: 1 });
  });

  it('отказывается работать с вырожденной гранью', () => {
    const collinear: Vec[] = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ];
    expect(faceParameters(collinear, [1, 0, 0])).toBeNull();
    expect(faceClickToSpot({ ids: ['a', 'b', 'c'], corners: collinear, at: [1, 0, 0] }, { snap: true })).toBeNull();
  });
});

describe('попадание внутрь грани', () => {
  const triangleUV = [
    { u: 0, v: 0 },
    { u: 1, v: 0 },
    { u: 0, v: 1 },
  ];

  it('различает внутренние и внешние точки', () => {
    expect(insideFace(triangleUV, 0.25, 0.25)).toBe(true);
    expect(insideFace(triangleUV, 0.75, 0.75)).toBe(false);
    expect(insideFace(triangleUV, -0.25, 0.5)).toBe(false);
  });

  it('границу считает своей', () => {
    expect(insideFace(triangleUV, 0.5, 0.5)).toBe(true);
    expect(insideFace(triangleUV, 0, 0.5)).toBe(true);
    expect(insideFace(triangleUV, 0, 0)).toBe(true);
  });

  it('не зависит от направления обхода', () => {
    const reversed = [...triangleUV].reverse();
    expect(insideFace(reversed, 0.25, 0.25)).toBe(true);
    expect(insideFace(reversed, 0.75, 0.75)).toBe(false);
  });
});

describe('щелчок по грани', () => {
  it('рядом с вершиной отдаёт саму вершину, а не новую точку', () => {
    expect(clickAt(square(), [0.2, 0.2, 0])).toEqual({ kind: 'existing', id: 'a' });
    expect(clickAt(square(), [3.8, 0.1, 0])).toEqual({ kind: 'existing', id: 'b' });
  });

  it('рядом с серединой ребра отдаёт середину', () => {
    expect(clickAt(square(), [2.1, 0.2, 0])).toEqual({
      kind: 'new',
      def: { kind: 'midpoint', a: 'a', b: 'b' },
    });
  });

  it('замыкающее ребро тоже даёт середину', () => {
    expect(clickAt(square(), [0.1, 2, 0])).toEqual({
      kind: 'new',
      def: { kind: 'midpoint', a: 'd', b: 'a' },
    });
  });

  it('в середине грани отдаёт её центр', () => {
    expect(clickAt(square(), [2, 2, 0])).toEqual({
      kind: 'new',
      def: { kind: 'face-center', refs: ['a', 'b', 'c', 'd'], definition: 'parallelogram-diagonals' },
    });
  });

  it('в произвольном месте округляет до четвертей', () => {
    expect(clickAt(square(), [1.1, 2.9, 0])).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '1/4', v: '3/4' },
    });
  });

  it('без привязки оставляет точное место щелчка', () => {
    const spot = clickAt(square(), [1.1, 2.9, 0], false);
    expect(spot).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '0.275', v: '0.725' },
    });
  });

  it('внутри треугольника привязка работает', () => {
    expect(clickAt(triangle(), [1.1, 0.7, 0])).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c'], u: '1/4', v: '1/4' },
    });
  });

  it('грань меньше трёх вершин не годится', () => {
    const spot = faceClickToSpot(
      { ids: ['a', 'b'], corners: [[0, 0, 0], [1, 0, 0]], at: [0.5, 0, 0] },
      { snap: true },
    );
    expect(spot).toBeNull();
  });
});

describe('место, куда встанет точка', () => {
  const place = (at: Vec, snap = true) => faceClickToPlacement({ ...square(), at }, { snap });

  it('у вершины — сама вершина', () => {
    expect(place([0.2, 0.2, 0])?.at).toEqual([0, 0, 0]);
    expect(place([3.8, 0.1, 0])?.at).toEqual([4, 0, 0]);
  });

  it('у середины ребра — середина ребра', () => {
    expect(place([2.1, 0.2, 0])?.at).toEqual([2, 0, 0]);
  });

  it('в центре грани — центр грани', () => {
    expect(place([2, 2, 0])?.at).toEqual([2, 2, 0]);
  });

  it('в произвольном месте — узел сетки четвертей, а не место щелчка', () => {
    expect(place([1.1, 2.9, 0])?.at).toEqual([1, 3, 0]);
  });

  it('без привязки — ровно место щелчка', () => {
    const at = place([1.1, 2.9, 0], false)?.at;
    expect(at?.[0]).toBeCloseTo(1.1, 9);
    expect(at?.[1]).toBeCloseTo(2.9, 9);
  });

  it('подсветка и щелчок говорят об одном и том же', () => {
    const hit: FaceHit = { ...square(), at: [1.1, 2.9, 0] };
    expect(faceClickToPlacement(hit, { snap: true })?.spot).toEqual(faceClickToSpot(hit, { snap: true }));
  });
});

describe('щелчок у ребра даёт точку на ребре', () => {
  const place = (at: Vec, snap = true) => faceClickToPlacement({ ...square(), at }, { snap });

  it('в четверти ребра — отношение 1 : 3 от первого конца', () => {
    // Квадрат 4×4: четверть нижнего ребра — это x = 1, чуть в стороне от самого ребра.
    expect(place([1, 0.15, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '3' },
    });
  });

  it('треть ребра тоже узнаётся', () => {
    expect(place([4, 1.3, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'ratio', a: 'b', b: 'c', m: '1', n: '2' },
    });
  });

  it('замыкающее ребро работает так же', () => {
    expect(place([0.1, 3, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'ratio', a: 'd', b: 'a', m: '1', n: '3' },
    });
  });

  it('место точки лежит ровно на ребре', () => {
    expect(place([1, 0.15, 0])?.at).toEqual([1, 0, 0]);
  });

  it('вершина и середина остаются собой, а не отношением', () => {
    expect(place([0.2, 0.2, 0])?.spot).toEqual({ kind: 'existing', id: 'a' });
    expect(place([2.1, 0.2, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'midpoint', a: 'a', b: 'b' },
    });
  });

  it('внутри грани по-прежнему точка на грани', () => {
    expect(place([1.1, 2.9, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '1/4', v: '3/4' },
    });
  });

  it('без привязки ребро не перехватывает щелчок', () => {
    const spot = place([1, 0.15, 0], false)?.spot;
    expect(spot).toMatchObject({ kind: 'new', def: { kind: 'on-face' } });
  });

  it('у треугольной грани рёбра тоже ловятся', () => {
    const spot = faceClickToPlacement({ ...triangle(), at: [1, 0.1, 0] }, { snap: true })?.spot;
    expect(spot).toEqual({ kind: 'new', def: { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '3' } });
  });
});

describe('точка на грани кнопкой', () => {
  /** Правильный шестиугольник в плоскости z = 0. */
  function hexagon(): Vec[] {
    return Array.from({ length: 6 }, (_, index): Vec => {
      const angle = (Math.PI / 3) * index;
      return [4 * Math.cos(angle), 4 * Math.sin(angle), 0];
    });
  }

  it('доли попадают внутрь грани и не выдают себя за её центр', () => {
    for (const corners of [square().corners, triangle().corners, hexagon()]) {
      const spot = faceSpotParameters(corners);
      expect(spot).toEqual({ u: '1/4', v: '1/4' });

      // Внутри грани — тем же правилом, каким это проверяет перетаскивание.
      const polygon = corners.map((corner) => faceParameters(corners, corner) as { u: number; v: number });
      expect(insideFace(polygon, 0.25, 0.25)).toBe(true);
    }
  });

  it('у выродившейся грани доли не считаются', () => {
    expect(faceSpotParameters([[0, 0, 0], [1, 0, 0]])).toBeNull();
  });
});
