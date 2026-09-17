import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure, faceBoundaryEdges } from '../model/figure';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { defaultParams, getTemplate } from '../model/templates';
import {
  baseExists,
  bodyHitAt,
  defaultBase,
  flatToSpace,
  hitAt,
  project,
  spaceToFlat,
  type ProjectionInput,
} from './project';
import type { Pt2, Vec } from './vec';

/** Фигура заготовки в том виде, в каком её видит чертёж: числа, а не точные значения. */
function templateFigure(id: string, params: Record<string, string> = {}): ProjectionInput {
  const template = getTemplate(id);
  if (!template) throw new Error(`Нет заготовки ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);

  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  const at = new Map(geometry.points.map((point) => [point.id, vApprox(point.position) as Vec]));

  return {
    points: geometry.points.map((point) => ({
      id: point.id,
      name: point.name,
      role: point.role,
      xyz: at.get(point.id) as Vec,
    })),
    segments: faceBoundaryEdges(geometry.faces)
      .map(([a, b]) => ({
        id: `topology-${a}|${b}`,
        aId: a,
        bId: b,
        kind: 'edge' as const,
        a: at.get(a) as Vec,
        b: at.get(b) as Vec,
      })),
    faces: geometry.faces.map((face) => ({
      ids: [...face.ids],
      corners: face.positions.map((position) => vApprox(position) as Vec),
    })),
    circles: [],
    sections: [],
    bodies: [],
  };
}

function idOf(input: ProjectionInput, name: string): string {
  const point = input.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`Нет вершины ${name}`);
  return point.id;
}

/** Грань по именам её вершин — порядок не важен. */
function faceOf(input: ProjectionInput, names: string[]): string[] {
  const wanted = names.map((name) => idOf(input, name)).sort().join('|');
  const face = input.faces.find((candidate) => [...candidate.ids].sort().join('|') === wanted);
  if (!face) throw new Error(`Нет грани ${names.join('')}`);
  return [...face.ids];
}

function distance2(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Площадь со знаком: по нему видно, в какую сторону обходится контур. */
function signedArea(polygon: readonly Pt2[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** Нормаль по записанному порядку вершин — до всякого разворота наружу. */
function storedNormal(corners: readonly Vec[]): Vec {
  const [o, a, b] = corners;
  const u: Vec = [a[0] - o[0], a[1] - o[1], a[2] - o[2]];
  const v: Vec = [b[0] - o[0], b[1] - o[1], b[2] - o[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

function flatOf(projection: ReturnType<typeof project>, input: ProjectionInput, name: string): Pt2 {
  const id = idOf(input, name);
  const point = projection.points.find((candidate) => candidate.id === id);
  if (!point) throw new Error(`Точка ${name} не попала на чертёж`);
  return point.at;
}

describe('выносной чертёж относительно грани', () => {
  const cube = templateFigure('cube');
  const bottom = faceOf(cube, ['A', 'B', 'C', 'D']);

  it('грань видна в истинную величину', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    expect(projection.warning).toBeNull();

    const face = projection.faces[projection.baseFace as number];
    expect(face.trueShape).toBe(true);
    expect(face.front).toBe(true);

    // Куб со стороной 4: квадрат остаётся квадратом со стороной 4.
    for (let i = 0; i < face.at.length; i += 1) {
      expect(distance2(face.at[i], face.at[(i + 1) % face.at.length])).toBeCloseTo(4, 9);
    }
    expect(Math.abs(signedArea(face.at))).toBeCloseTo(16, 9);
  });

  it('чертёж не зеркальный', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });

    // Обход контура выглядит против часовой стрелки ровно тогда, когда записанная
    // нормаль грани смотрит на зрителя. Зеркальный чертёж перевернул бы этот знак
    // у всех граней сразу — и остался бы правдоподобным на вид.
    for (const face of projection.faces) {
      const normal = storedNormal(face.corners);
      const facing =
        normal[0] * projection.view[0] + normal[1] * projection.view[1] + normal[2] * projection.view[2];
      if (Math.abs(facing) < 1e-9) continue;
      expect(Math.sign(signedArea(face.at))).toBe(-Math.sign(facing));
    }
  });

  it('рёбра вдоль взгляда пропадают, а задняя грань не остаётся пунктиром под передней', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });

    // Из двенадцати рёбер четыре боковых сошлись в точки, а четыре верхних легли
    // ровно на нижние — на чертеже остаётся квадрат из четырёх сплошных линий.
    expect(projection.edges).toHaveLength(4);
    expect(projection.edges.every((edge) => !edge.hidden)).toBe(true);
  });

  it('проведённый отрезок режется по силуэту тем же правилом, что в 3D-сцене', () => {
    const drawn: ProjectionInput = {
      ...cube,
      segments: [
        ...cube.segments,
        {
          id: 'crossing',
          aId: 'outside-a',
          bId: 'outside-b',
          kind: 'drawn',
          a: [-1, 2, 5],
          b: [5, 2, 5],
        },
      ],
    };
    const projection = project(drawn, { kind: 'face', ids: bottom });
    const pieces = projection.edges.filter((edge) => edge.sourceId === 'crossing');

    expect(pieces).toHaveLength(3);
    expect(pieces.map((edge) => edge.hidden)).toEqual([false, true, false]);
    expect(pieces.filter((edge) => edge.labelAt !== null)).toHaveLength(1);
    expect(pieces.filter((edge) => edge.terminal)).toHaveLength(1);
  });

  it('вид сбоку ставит вертикальное ребро вертикально', () => {
    const prism = templateFigure('prism', { n: '6', a: '2', h: '5' });
    const side = faceOf(prism, ['A', 'B', 'B1', 'A1']);
    const projection = project(prism, { kind: 'face', ids: side });
    expect(projection.warning).toBeNull();

    // Верх чертежа — мировая вертикаль, поэтому боковое ребро идёт ровно вверх
    // на всю свою длину, как его и рисуют в учебнике.
    const a = flatOf(projection, prism, 'A');
    const a1 = flatOf(projection, prism, 'A1');
    expect(a1[0] - a[0]).toBeCloseTo(0, 9);
    expect(a1[1] - a[1]).toBeCloseTo(5, 9);
  });

  it('у пирамиды вершина падает в центр основания, а боковые рёбра — в пунктир', () => {
    const pyramid = templateFigure('pyramid', { n: '4', a: '2', h: '4' });
    const base = faceOf(pyramid, ['A', 'B', 'C', 'D']);
    const projection = project(pyramid, { kind: 'face', ids: base });
    expect(projection.warning).toBeNull();

    // Основание видно в истинную величину, а вершина — ровно в его центре:
    // тот самый чертёж, с которого начинают задачу про высоту пирамиды.
    const corners = ['A', 'B', 'C', 'D'].map((name) => flatOf(projection, pyramid, name));
    const middle: Pt2 = [
      corners.reduce((sum, at) => sum + at[0], 0) / 4,
      corners.reduce((sum, at) => sum + at[1], 0) / 4,
    ];
    expect(distance2(flatOf(projection, pyramid, 'S'), middle)).toBeCloseTo(0, 9);

    // Боковые рёбра закрыты телом: обе их грани отвёрнуты от зрителя.
    const apex = idOf(pyramid, 'S');
    const lateral = projection.edges.filter((edge) => edge.aId === apex || edge.bId === apex);
    expect(lateral).toHaveLength(4);
    expect(lateral.every((edge) => edge.hidden)).toBe(true);
    expect(projection.edges.filter((edge) => !edge.hidden)).toHaveLength(4);
  });
});

describe('выносной чертёж относительно вершины', () => {
  const cube = templateFigure('cube');

  it('взгляд из A вдоль диагонали куба даёт правильный шестиугольник', () => {
    const projection = project(cube, { kind: 'vertex', id: idOf(cube, 'A') });
    expect(projection.warning).toBeNull();

    // Ближняя и дальняя вершины диагонали закрывают друг друга — обе в центре.
    expect(distance2(flatOf(projection, cube, 'A'), [0, 0])).toBeCloseTo(0, 9);
    expect(distance2(flatOf(projection, cube, 'C1'), [0, 0])).toBeCloseTo(0, 9);

    const outer = ['B', 'C', 'D', 'A1', 'B1', 'D1'].map((name) => flatOf(projection, cube, name));
    const radius = outer.map((at) => distance2(at, [0, 0]));
    for (const value of radius) expect(value).toBeCloseTo(radius[0], 9);

    // Шесть вершин через 60° — это и есть правильный шестиугольник.
    const angles = outer
      .map((at) => (Math.atan2(at[1], at[0]) * 180) / Math.PI)
      .map((degrees) => (degrees + 360) % 360)
      .sort((x, y) => x - y);
    for (let i = 0; i < angles.length; i += 1) {
      expect(angles[i] - angles[0]).toBeCloseTo(60 * i, 6);
    }
  });

  it('три ребра дальней вершины закрыты телом', () => {
    const projection = project(cube, { kind: 'vertex', id: idOf(cube, 'A') });
    expect(projection.edges).toHaveLength(12);

    const hidden = projection.edges.filter((edge) => edge.hidden);
    expect(hidden).toHaveLength(3);

    // Закрыты ровно рёбра дальней вершины: все они выходят из центра чертежа.
    const c1 = idOf(cube, 'C1');
    expect(hidden.every((edge) => edge.aId === c1 || edge.bId === c1)).toBe(true);
  });
});

describe('чертёж и пространство', () => {
  const cube = templateFigure('cube');
  const bottom = faceOf(cube, ['A', 'B', 'C', 'D']);

  it('перевод туда и обратно ничего не теряет', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    for (const at of [[0, 0], [1.5, -2.25], [-3, 4]] as Pt2[]) {
      const back = spaceToFlat(projection, flatToSpace(projection, at));
      expect(distance2(back, at)).toBeCloseTo(0, 9);
    }
  });

  it('щелчок попадает в ближнюю грань, а не в дальнюю', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    const middle: Pt2 = [
      (projection.bounds.min[0] + projection.bounds.max[0]) / 2,
      (projection.bounds.min[1] + projection.bounds.max[1]) / 2,
    ];

    const hit = hitAt(projection, middle);
    expect(hit).not.toBeNull();
    expect([...(hit as { ids: string[] }).ids].sort()).toEqual([...bottom].sort());
    // Основание лежит в плоскости чертежа: попадание не ушло на верхнюю грань.
    expect((hit as { at: Vec }).at[2]).toBeCloseTo(0, 9);
  });

  it('мимо фигуры щелчок ничего не задевает', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    expect(hitAt(projection, [100, 100])).toBeNull();
  });
});

describe('выбор базы', () => {
  const cube = templateFigure('cube');

  it('по умолчанию берётся основание фигуры', () => {
    const base = defaultBase(cube);
    expect(base).not.toBeNull();
    expect(baseExists(cube, base as NonNullable<typeof base>)).toBe(true);
    // Нижняя грань куба, а не случайная боковая: с основания начинают разбор.
    expect(base?.kind).toBe('face');
    expect([...(base as { kind: 'face'; ids: readonly string[] }).ids].sort()).toEqual(
      [...faceOf(cube, ['A', 'B', 'C', 'D'])].sort(),
    );
  });

  it('исчезнувшая база опознаётся, а не рушит чертёж', () => {
    expect(baseExists(cube, { kind: 'vertex', id: 'нет-такой' })).toBe(false);
    expect(baseExists(cube, { kind: 'face', ids: ['нет', 'такой'] })).toBe(false);

    const projection = project(cube, { kind: 'vertex', id: 'нет-такой' });
    expect(projection.warning).not.toBeNull();
    expect(projection.edges).toHaveLength(0);
  });

  it('без граней чертёж честно говорит, что рисовать нечего', () => {
    const projection = project({ points: [], segments: [], faces: [], circles: [], sections: [], bodies: [] }, { kind: 'vertex', id: 'x' });
    expect(projection.warning).toBe('Чертёж появится, когда у фигуры будут грани');
  });
});

describe('round-solid projection', () => {
  const cylinder: ProjectionInput = {
    points: [
      { id: 'O', name: 'O', role: 'aux', xyz: [0, 0, 0] },
      { id: 'O1', name: 'O1', role: 'aux', xyz: [4, 0, 0] },
    ],
    segments: [],
    faces: [],
    circles: [],
    sections: [],
    bodies: [{ id: 'body-1', solid: { kind: 'cylinder', base: [0, 0, 0], top: [4, 0, 0], radius: 2 } }],
  };

  it('chooses a radius that remains visible in a side view', () => {
    const projection = project(cylinder, { kind: 'body-side', id: 'body-1' });
    const radius = projection.bodies[0].measures.find((measure) => measure.kind === 'radius');
    expect(radius).toBeDefined();
    expect(radius && distance2(radius.a, radius.b)).toBeCloseTo(2, 9);
  });

  it('returns the front analytic surface hit', () => {
    const projection = project(cylinder, { kind: 'body-side', id: 'body-1' });
    const hit = bodyHitAt(projection, [2, 0]);
    expect(hit?.id).toBe('body-1');
    expect(hit?.at[2]).toBeCloseTo(-2, 9);
  });
});
