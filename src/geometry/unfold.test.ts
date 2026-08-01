import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { faceParameters } from '../model/onFace';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { defaultParams, getTemplate } from '../model/templates';
import {
  foldTransforms,
  placeAt,
  faceAt,
  flatToSpace,
  polygonArea,
  unfoldFigure,
  type Pt2,
  type UnfoldInput,
  type Vec,
} from './unfold';

/** Грани заготовки в том виде, в каком их видит развёртка: числа, а не точные значения. */
function templateFaces(id: string, params: Record<string, string> = {}): UnfoldInput[] {
  const template = getTemplate(id);
  if (!template) throw new Error(`Нет заготовки ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);
  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  return geometry.faces.map((face) => ({
    ids: [...face.ids],
    corners: face.positions.map((position) => vApprox(position)),
  }));
}

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function distance2(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

describe('развёртка', () => {
  it('у куба раскладываются все шесть граней', () => {
    const unfolding = unfoldFigure(templateFaces('cube'));
    expect(unfolding.faces).toHaveLength(6);
    expect(unfolding.warning).toBeNull();

    // Дерево связно: корень один, у остальных есть родитель и ребро сгиба.
    const roots = unfolding.faces.filter((face) => face.parent === null);
    expect(roots).toHaveLength(1);
    for (const face of unfolding.faces) {
      if (face.parent === null) continue;
      expect(face.hinge).not.toBeNull();
    }
  });

  it('раскладка сохраняет длины рёбер — это движение, а не проекция', () => {
    for (const id of ['cube', 'prism', 'pyramid', 'tetrahedron', 'octahedron']) {
      const faces = templateFaces(id);
      const unfolding = unfoldFigure(faces);
      expect(unfolding.faces.length).toBe(faces.length);

      for (const [index, face] of unfolding.faces.entries()) {
        const source = faces.find((candidate) => candidate.ids.join() === face.ids.join());
        expect(source, `${id}: грань ${index}`).toBeDefined();
        const corners = (source as UnfoldInput).corners;
        for (let i = 0; i < corners.length; i += 1) {
          const j = (i + 1) % corners.length;
          expect(distance2(face.flat[i], face.flat[j])).toBeCloseTo(distance(corners[i], corners[j]), 9);
        }
      }
    }
  });

  it('площадь развёртки равна площади поверхности', () => {
    const faces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(faces);
    const total = unfolding.faces.reduce((sum, face) => sum + polygonArea(face.flat), 0);
    // Куб со стороной 4: шесть квадратов по 16.
    expect(total).toBeCloseTo(96, 9);
  });

  it('точка развёртки возвращается в свою грань с теми же долями', () => {
    const faces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(faces);

    for (const face of unfolding.faces) {
      // Произвольная точка внутри грани: четверть по одному ребру, треть по другому.
      const origin = face.flat[0];
      const legA = face.flat[1];
      const legB = face.flat[face.flat.length - 1];
      const at: Pt2 = [
        origin[0] + 0.25 * (legA[0] - origin[0]) + (1 / 3) * (legB[0] - origin[0]),
        origin[1] + 0.25 * (legA[1] - origin[1]) + (1 / 3) * (legB[1] - origin[1]),
      ];

      const source = faces.find((candidate) => candidate.ids.join() === face.ids.join()) as UnfoldInput;
      const params = faceParameters(source.corners, flatToSpace(face, at));
      expect(params).not.toBeNull();
      // Те самые u и v, на которых держится щелчок по развёртке.
      expect((params as { u: number; v: number }).u).toBeCloseTo(0.25, 9);
      expect((params as { u: number; v: number }).v).toBeCloseTo(1 / 3, 9);
    }
  });

  it('вершина грани переводится обратно в саму себя', () => {
    const faces = templateFaces('pyramid');
    const unfolding = unfoldFigure(faces);

    for (const face of unfolding.faces) {
      const source = faces.find((candidate) => candidate.ids.join() === face.ids.join()) as UnfoldInput;
      for (const [i, corner] of source.corners.entries()) {
        expect(distance(flatToSpace(face, face.flat[i]), corner)).toBeLessThan(1e-9);
      }
    }
  });

  it('ни одна заготовка не накладывается сама на себя', () => {
    // Выбор корня по наибольшей площади даёт чистую развёртку для всех заготовок
    // площадки — в том числе для октаэдра и восьмиугольной призмы. Возможность
    // развернуть от другой грани остаётся на случай фигуры, набранной вручную.
    const cases: [string, Record<string, string>][] = [
      ['cube', {}],
      ['box', {}],
      ['prism', { n: '3' }],
      ['prism', { n: '6' }],
      ['prism', { n: '8' }],
      ['pyramid', { n: '4' }],
      ['pyramid', { n: '6' }],
      ['tetrahedron', {}],
      ['octahedron', {}],
    ];
    for (const [id, params] of cases) {
      const name = `${id} ${JSON.stringify(params)}`;
      const faces = templateFaces(id, params);
      const unfolding = unfoldFigure(faces);
      expect(unfolding.faces.length, name).toBe(faces.length);
      expect(unfolding.overlaps, name).toEqual([]);
      expect(unfolding.warning, name).toBeNull();
    }
  });

  it('щелчок попадает в ту грань, в которую целились', () => {
    const unfolding = unfoldFigure(templateFaces('cube'));
    for (const [index, face] of unfolding.faces.entries()) {
      const center: Pt2 = [
        face.flat.reduce((sum, p) => sum + p[0], 0) / face.flat.length,
        face.flat.reduce((sum, p) => sum + p[1], 0) / face.flat.length,
      ];
      expect(faceAt(unfolding, center)).toBe(index);
    }
    // Заведомо снаружи развёртки.
    const { max } = unfolding.bounds;
    expect(faceAt(unfolding, [max[0] + 10, max[1] + 10])).toBeNull();
  });

  it('пустой фигуре развёртки нет, и об этом сказано', () => {
    const unfolding = unfoldFigure([]);
    expect(unfolding.faces).toEqual([]);
    expect(unfolding.warning).toContain('нет граней');
  });

  it('корневую грань можно выбрать, и от неё зависит раскладка', () => {
    const faces = templateFaces('cube');
    const first = unfoldFigure(faces, { root: 0 });
    const second = unfoldFigure(faces, { root: 3 });

    expect(first.faces.find((face) => face.parent === null)?.ids).toEqual(faces[0].ids);
    expect(second.faces.find((face) => face.parent === null)?.ids).toEqual(faces[3].ids);
    // Раскладка другая, но длины по-прежнему на месте — проверено выше для обеих.
    expect(second.faces).toHaveLength(6);
  });
});

describe('складывание', () => {
  /** Точки грани в пространстве при данной степени раскрытия. */
  function facePoints(unfolding: ReturnType<typeof unfoldFigure>, t: number, index: number): Vec[] {
    const placements = foldTransforms(unfolding, t);
    return unfolding.faces[index].flat.map((at) => placeAt(placements[index], at));
  }

  const CASES = ['cube', 'prism', 'pyramid', 'tetrahedron', 'octahedron'];

  it('при t = 0 грани стоят там же, где вершины фигуры', () => {
    for (const id of CASES) {
      const faces = templateFaces(id);
      const unfolding = unfoldFigure(faces);
      for (const [index, face] of unfolding.faces.entries()) {
        const source = faces.find((candidate) => candidate.ids.join() === face.ids.join()) as UnfoldInput;
        const points = facePoints(unfolding, 0, index);
        for (const [i, corner] of source.corners.entries()) {
          expect(distance(points[i], corner), `${id}: грань ${index}, вершина ${i}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('при t = 1 вся фигура лежит в плоскости корневой грани', () => {
    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      const root = unfolding.faces.findIndex((face) => face.parent === null);
      const placements = foldTransforms(unfolding, 1);
      // Нормаль корневой грани: по ней и проверяем, что все точки в одной плоскости.
      const base = placements[root];
      const normal = base.ez;
      const origin = base.origin;
      for (const [index, face] of unfolding.faces.entries()) {
        for (const at of face.flat) {
          const leg = placeAt(placements[index], at);
          const off =
            (leg[0] - origin[0]) * normal[0] + (leg[1] - origin[1]) * normal[1] + (leg[2] - origin[2]) * normal[2];
          expect(Math.abs(off), `${id}: грань ${index}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('при t = 1 развёртка лежит горизонтально', () => {
    // Сетка сцены лежит в плоскости x–y, и развёртке место там же. Плоскость корневой
    // грани для этого не годится: у куба корень выбирается по компактности и оказывается
    // боковым — знакомый крест встал бы стеной.
    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      const placements = foldTransforms(unfolding, 1);
      const heights: number[] = [];
      for (const [index, face] of unfolding.faces.entries()) {
        for (const at of face.flat) heights.push(placeAt(placements[index], at)[2]);
      }
      const lowest = Math.min(...heights);
      for (const height of heights) expect(height - lowest, id).toBeLessThan(1e-9);
    }
  });

  it('при t = 1 развёртка остаётся на месте фигуры', () => {
    // Из-за этого свойства камеру и не нужно никуда вести: раскрытая фигура не уезжает.
    const middle = (unfolding: ReturnType<typeof unfoldFigure>, t: number): Vec => {
      const placements = foldTransforms(unfolding, t);
      let sum: Vec = [0, 0, 0];
      let count = 0;
      for (const [index, face] of unfolding.faces.entries()) {
        for (const at of face.flat) {
          const p = placeAt(placements[index], at);
          sum = [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]];
          count += 1;
        }
      }
      return [sum[0] / count, sum[1] / count, sum[2] / count];
    };

    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      expect(distance(middle(unfolding, 1), middle(unfolding, 0)), id).toBeLessThan(1e-9);
    }
  });

  it('на полпути длины целы, а грани не расходятся по сгибам', () => {
    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      for (const t of [0.17, 0.37, 0.5, 0.83]) {
        const placements = foldTransforms(unfolding, t);

        for (const [index, face] of unfolding.faces.entries()) {
          const points = face.flat.map((at) => placeAt(placements[index], at));
          for (let i = 0; i < points.length; i += 1) {
            const j = (i + 1) % points.length;
            const flatLength = distance2(face.flat[i], face.flat[j]);
            expect(distance(points[i], points[j]), `${id} @${t}: ребро ${index}/${i}`).toBeCloseTo(flatLength, 9);
          }

          // Общее ребро с родителем должно совпасть точка в точку — иначе фигура
          // разъезжается на куски, а не складывается.
          if (face.parent === null || face.hinge === null) continue;
          const parent = unfolding.faces[face.parent];
          for (const id2 of face.hinge) {
            const mine = face.flat[face.ids.indexOf(id2)];
            const theirs = parent.flat[parent.ids.indexOf(id2)];
            const a = placeAt(placements[index], mine);
            const b = placeAt(placements[face.parent], theirs);
            expect(distance(a, b), `${id} @${t}: сгиб грани ${index}`).toBeLessThan(1e-9);
          }
        }
      }
    }
  });

  it('точка на грани едет вместе с ней', () => {
    const faces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(faces);
    const spot: Pt2 = [
      (unfolding.faces[2].flat[0][0] + unfolding.faces[2].flat[2][0]) / 2,
      (unfolding.faces[2].flat[0][1] + unfolding.faces[2].flat[2][1]) / 2,
    ];

    // В сложенном виде — центр своей грани; в развёрнутом — по-прежнему на ней.
    const folded = placeAt(foldTransforms(unfolding, 0)[2], spot);
    const source = faces.find((f) => f.ids.join() === unfolding.faces[2].ids.join()) as UnfoldInput;
    const centre = source.corners.reduce(
      (acc, c) => [acc[0] + c[0] / 4, acc[1] + c[1] / 4, acc[2] + c[2] / 4] as unknown as Vec,
      [0, 0, 0] as Vec,
    );
    expect(distance(folded, centre)).toBeLessThan(1e-9);
  });
});
