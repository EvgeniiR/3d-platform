import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { computeFigure, topologyEdgeKeys } from './figure';
import { addPoint, allocateId, describeDefinition, idFromName, resolveScene, sceneFromTemplate, segmentId, withSegment, withoutPoint } from './scene';
import type { Scene } from './types';

/** Куб с ребром 2: вершины A…H, грани выводятся из координат. */
function cube(): Scene {
  const built = sceneFromTemplate('cube', { a: '2' });
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function facesOf(scene: Scene) {
  return computeFigure(scene, resolveScene(scene)).faces;
}

function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(facesOf(scene));
}

/** Вершины первой грани фигуры по обходу. */
function faceIds(scene: Scene): string[] {
  const faces = facesOf(scene);
  if (faces.length === 0) throw new Error('у куба должны быть грани');
  return faces[0].ids;
}

describe('точка на грани', () => {
  it('раскладывается по двум рёбрам первого угла', () => {
    const base = cube();
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/4', v: '1/2' },
    });

    const resolved = resolveScene(scene);
    expect(resolved.errors).toEqual([]);

    const corner = resolved.byId.get(face[0])?.position;
    const along = resolved.byId.get(face[1])?.position;
    const across = resolved.byId.get(face[face.length - 1])?.position;
    const point = resolved.byId.get(id)?.position;
    if (!corner || !along || !across || !point) throw new Error('точки не вычислились');

    for (const axis of ['x', 'y', 'z'] as const) {
      const expected =
        radToNumber(corner[axis]) +
        0.25 * (radToNumber(along[axis]) - radToNumber(corner[axis])) +
        0.5 * (radToNumber(across[axis]) - radToNumber(corner[axis]));
      expect(radToNumber(point[axis])).toBeCloseTo(expected, 12);
    }
  });

  it('остаётся точной: центр грани получается ровно из четвертей', () => {
    const base = cube();
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/2', v: '1/2' },
    });
    const { scene: withCentre, id: centreId } = addPoint(scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'face-center', refs: face, definition: 'parallelogram-diagonals' },
    });

    const resolved = resolveScene(withCentre);
    const a = resolved.byId.get(id)?.position;
    const b = resolved.byId.get(centreId)?.position;
    if (!a || !b) throw new Error('точки не вычислились');
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(radToNumber(a[axis])).toBeCloseTo(radToNumber(b[axis]), 12);
    }
  });

  it('resolves the centres of both circles of a square face', () => {
    // On a square all three centres coincide, so the check is that they are computed
    // at all and land where the centre of the face is.
    const base = cube();
    const face = faceIds(base);
    const { scene, id: inId } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'face-incenter', refs: face },
    });
    const { scene: both, id: outId } = addPoint(scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'face-circumcenter', refs: face },
    });

    const resolved = resolveScene(both);
    expect(resolved.errors).toHaveLength(0);
    const inside = resolved.byId.get(inId)?.position;
    const around = resolved.byId.get(outId)?.position;
    if (!inside || !around) throw new Error('точки не вычислились');
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(radToNumber(inside[axis])).toBeCloseTo(radToNumber(around[axis]), 12);
    }
    expect(describeDefinition(both, new Set(), both.points[both.points.length - 1].def))
      .toContain('центр описанной окружности грани');
  });

  it('says which circle a face does not have', () => {
    // A face of a 2×2×4 box is a rectangle: it has a circumcircle and no incircle.
    const built = sceneFromTemplate('box', { a: '2', b: '2', c: '4' });
    if (!built.ok) throw new Error(built.error);
    const side = facesOf(built.scene).find((face) => {
      const heights = face.ids.map((id) => radToNumber(
        resolveScene(built.scene).byId.get(id)?.position?.z ?? { terms: [] },
      ));
      return Math.max(...heights) !== Math.min(...heights);
    });
    if (!side) throw new Error('у коробки должна быть боковая грань');

    const { scene } = addPoint(built.scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'face-incenter', refs: side.ids },
    });
    const resolved = resolveScene(scene);
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0].message).toContain('Вписанная окружность не построена');
  });

  it('жалуется, когда вершин грани меньше трёх', () => {
    const base = cube();
    const { scene } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: faceIds(base).slice(0, 2), u: '0', v: '0' },
    });
    const resolved = resolveScene(scene);
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0].message).toContain('три вершины');
  });

  it('исчезает вместе с вершиной грани', () => {
    const base = cube();
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/4', v: '1/4' },
    });
    const trimmed = withoutPoint(scene, face[2]);
    expect(trimmed.points.find((p) => p.id === id)).toBeUndefined();
  });

  it('описывается по-русски', () => {
    const base = cube();
    const face = faceIds(base);
    const text = describeDefinition(base, edgesOf(base), { kind: 'on-face', refs: face, u: '1/4', v: '1/2' });
    // Доли названы рёбрами базиса, а не буквами: от первой вершины ко второй и к последней.
    const [first, second] = face;
    const last = face[face.length - 1];
    const name = (id: string) => base.points.find((p) => p.id === id)?.name ?? '?';
    expect(text).toContain('на грани');
    expect(text).toContain(`1/4 по ${name(first)}${name(second)}`);
    expect(text).toContain(`1/2 по ${name(first)}${name(last)}`);
  });

  it('точка на ребре описывается отношением и говорит, от какого конца', () => {
    const base = cube();
    const [a, b] = base.points;
    const text = describeDefinition(base, edgesOf(base), { kind: 'ratio', a: a.id, b: b.id, m: '1', n: '3' });
    expect(text).toBe(`на ребре ${a.name}${b.name}, 1 : 3 от ${a.name}`);
  });
});

describe('грани после правки фигуры', () => {
  it('удаление вершины оставляет фигуру целой, а не огрызок куба', () => {
    const base = cube();
    expect(facesOf(base)).toHaveLength(6);

    const trimmed = withoutPoint(base, base.points[0].id);
    const geometry = computeFigure(trimmed, resolveScene(trimmed));
    // Семь вершин куба без угла — это призма со срезанным углом: пять граней от куба
    // и треугольник на месте среза.
    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.faces).toHaveLength(7);
  });

  it('удаление вспомогательной точки грани не трогает', () => {
    const base = cube();
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'midpoint', a: base.points[0].id, b: base.points[1].id },
    });
    const trimmed = withoutPoint(scene, id);
    expect(facesOf(trimmed).map((face) => face.ids)).toEqual(facesOf(base).map((face) => face.ids));
  });
});

describe('идентификаторы точек', () => {
  it('выводятся из имени и читаются в документе', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.scene.points.map((point) => point.id)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  });

  /**
   * Прежний сквозной счётчик сеанса выдавал `p1`, `p2`, … и не знал об открытом
   * документе: после загрузки сцены, где точек больше, чем он успел раздать,
   * следующая точка получала уже занятый id — и всё, что на неё ссылалось, съезжало.
   */
  it('не сталкиваются с идентификаторами открытого документа', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) return;
    let scene = built.scene;
    for (let index = 0; index < 12; index += 1) {
      scene = addPoint(scene, { name: `M${index}`, role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
    }
    const ids = scene.points.map((point) => point.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('занятое имя получает суффикс, а недопустимые символы отбрасываются', () => {
    expect(allocateId('A', new Set(['A']))).toBe('A_2');
    expect(allocateId('A', new Set(['A', 'A_2']))).toBe('A_3');
    // Вертикальная черта разделяет концы в ключе ребра — в id ей места нет.
    expect(idFromName('A|B')).toBe('AB');
    expect(idFromName('   ')).toBe('p');
  });

  it('id отрезка не зависит от порядка концов', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) return;
    const scene = withSegment(built.scene, edgesOf(built.scene), 'C1', 'A');
    expect(scene.segments[0].id).toBe(segmentId('A', 'C1'));
    expect(segmentId('A', 'C1')).toBe(segmentId('C1', 'A'));
  });
});
