import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { computeFigure, topologyEdgeKeys } from './figure';
import { addPoint, allocateId, isSceneEmpty, describeBody, describeDefinition, edgeName, faceName, faceRefsForDisplay, idFromName, pointName, resolveScene, sceneFromTemplate, segmentId, storedPointName, withSegment, withoutBody, withoutPoint } from './scene';
import { addSketchPoint } from './sketch';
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
  it('uses one face name for every rotation and traversal direction', () => {
    const scene = cube();
    const face = facesOf(scene).find((candidate) =>
      candidate.ids.map((id) => scene.points.find((point) => point.id === id)?.name).sort().join('') === 'ABCD');
    if (!face) throw new Error('the cube must have face ABCD');
    const canonical = faceRefsForDisplay(scene, face.ids);
    const rotated = [...face.ids.slice(2), ...face.ids.slice(0, 2)];
    const reversed = [...face.ids].reverse();

    expect(canonical.map((id) => scene.points.find((point) => point.id === id)?.name).join('')).toBe('ABCD');
    expect(faceRefsForDisplay(scene, rotated)).toEqual(canonical);
    expect(faceRefsForDisplay(scene, reversed)).toEqual(canonical);
  });

  it('re-expresses face-point fractions in the canonical display traversal', () => {
    const scene = cube();
    const face = facesOf(scene).find((candidate) =>
      candidate.ids.map((id) => scene.points.find((point) => point.id === id)?.name).sort().join('') === 'ABCD');
    if (!face) throw new Error('the cube must have face ABCD');
    const [a, b, c, d] = faceRefsForDisplay(scene, face.ids);
    const text = describeDefinition(scene, edgesOf(scene), {
      kind: 'on-face', refs: [a, d, c, b], u: '1/4', v: '1/2',
    });

    expect(text).toBe('на грани ABCD: 1/2 по AB, 1/4 по AD');
  });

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
    expect(text).toBe('на грани ABCD: 1/4 по AB, 1/2 по AD');
  });

  it('точка тела называет себя тем, чем она является', () => {
    const scene = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!scene.ok) throw new Error(scene.error);
    const body = scene.scene.bodies[0];
    const describe = (def: Parameters<typeof describeDefinition>[2]) =>
      describeDefinition(scene.scene, new Set(), def);

    // u² + v² = 1 — это окружность основания, а не «где-то в основании».
    expect(describe({ kind: 'on-body', bodyId: body.id, surface: 'base', u: '1', v: '0' }))
      .toContain('на окружности нижнего основания');
    expect(describe({ kind: 'on-body', bodyId: body.id, surface: 'base', u: '1/2', v: '0' }))
      .toContain('на нижнем основании');
    expect(describe({ kind: 'on-body', bodyId: body.id, surface: 'base', u: '-1', v: '0' }))
      .toContain('на окружности нижнего основания');
  });

  it('полюс шара называется полюсом, а не точкой на сфере', () => {
    const scene = sceneFromTemplate('sphere', { r: '3' });
    if (!scene.ok) throw new Error(scene.error);
    const body = scene.scene.bodies[0];
    const describe = (chart: 'positive' | 'negative') => describeDefinition(scene.scene, new Set(), {
      kind: 'on-body', bodyId: body.id, surface: 'sphere', chart, u: '0', v: '0',
    });
    expect(describe('positive')).toContain('верхняя точка');
    expect(describe('negative')).toContain('нижняя точка');
    // Не полюс — обычная точка сферы.
    expect(describeDefinition(scene.scene, new Set(), {
      kind: 'on-body', bodyId: body.id, surface: 'sphere', chart: 'positive', u: '1/2', v: '0',
    })).toContain('на сфере');
  });

  it('names sphere latitude and states longitude against the coordinate frame', () => {
    const scene = sceneFromTemplate('sphere', { r: '3' });
    if (!scene.ok) throw new Error(scene.error);
    const bodyId = scene.scene.bodies[0].id;
    const describe = (latitude: string, longitude: string) =>
      describeDefinition(scene.scene, new Set(), { kind: 'sphere-angle', bodyId, latitude, longitude });

    // Latitude is verifiable against the drawn equator and poles, so it is always named.
    expect(describe('90', '0')).toContain('верхняя точка');
    expect(describe('-90', '0')).toContain('нижняя точка');
    expect(describe('0', '30')).toContain('на экваторе');
    expect(describe('45', '30')).toContain('на широте 45°');
    // No meridian is distinguished (D-083). Longitude is measured from Ox, with the four
    // cardinal longitudes named by the coordinate plane containing the point.
    expect(describe('45', '30')).toContain('долгота 30° от оси Ox');
    expect(describe('45', '0')).toContain('в плоскости Oxz');
    expect(describe('45', '270')).toContain('в плоскости Oyz');
  });

  it('names a lateral point by its angle and generatrix ratio', () => {
    const scene = sceneFromTemplate('cone', { r: '2', h: '6' });
    if (!scene.ok) throw new Error(scene.error);
    const bodyId = scene.scene.bodies[0].id;
    const text = describeDefinition(scene.scene, new Set(), {
      kind: 'side-angle', bodyId, angle: '30', t: '1/3',
    });
    expect(text).toContain('на боковой поверхности');
    expect(text).toContain('угол 30°');
    expect(text).toContain('1 : 2 по образующей');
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

describe('проекции, симметрия и точка окружности основания', () => {
  /** Куб с ребром 2 и свободная точка над ним. */
  function cubeWithPoint(x: string, y: string, z: string) {
    const base = cube();
    const added = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'coords', x, y, z } });
    return { scene: added.scene, id: added.id };
  }

  const positionOf = (scene: Scene, id: string) => {
    const at = resolveScene(scene).byId.get(id);
    if (!at?.position) throw new Error(at?.error ?? 'точка не вычислилась');
    return [at.position.x, at.position.y, at.position.z].map(radToNumber);
  };

  /** Грань куба в плоскости z = 0 — по ней проверяются проекция и симметрия. */
  function bottomFace(scene: Scene): string[] {
    const face = facesOf(scene).find((candidate) => candidate.positions.every((at) => radToNumber(at.z) === 0));
    if (!face) throw new Error('у куба есть грань z = 0');
    return face.ids;
  }

  it('проекция точки на плоскость грани — основание перпендикуляра', () => {
    const { scene, id } = cubeWithPoint('1/2', '3/2', '5');
    const refs = bottomFace(scene);
    const added = addPoint(scene, { name: 'H', role: 'aux', def: { kind: 'foot-plane', point: id, refs } });
    expect(positionOf(added.scene, added.id)).toEqual([0.5, 1.5, 0]);
    expect(describeDefinition(added.scene, new Set(), added.scene.points.at(-1)!.def))
      .toMatch(/^проекция P на плоскость [A-Z0-9]+$/);
  });

  it('симметрия относительно плоскости уводит точку на столько же за неё', () => {
    const { scene, id } = cubeWithPoint('1/2', '3/2', '5');
    const refs = bottomFace(scene);
    const added = addPoint(scene, { name: 'P1', role: 'aux', def: { kind: 'reflect-plane', point: id, refs } });
    expect(positionOf(added.scene, added.id)).toEqual([0.5, 1.5, -5]);
  });

  it('проекция точки на прямую — основание перпендикуляра к ней', () => {
    const { scene, id } = cubeWithPoint('1', '1', '3');
    const [a, b] = scene.points.filter((point) => point.role === 'vertex').slice(0, 2);
    const added = addPoint(scene, { name: 'H', role: 'aux', def: { kind: 'foot-line', point: id, a: a.id, b: b.id } });
    const foot = positionOf(added.scene, added.id);
    const from = positionOf(added.scene, a.id);
    const to = positionOf(added.scene, b.id);
    // Основание лежит на прямой AB, и перпендикуляр к ней действительно перпендикулярен.
    const along = to.map((value, axis) => value - from[axis]);
    const leg = foot.map((value, axis) => value - positionOf(added.scene, id)[axis]);
    expect(along.reduce((sum, value, axis) => sum + value * leg[axis], 0)).toBeCloseTo(0, 12);
  });

  it('симметрия относительно точки даёт диаметрально противоположную', () => {
    const { scene, id } = cubeWithPoint('0', '0', '3');
    const center = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '1' } });
    const added = addPoint(center.scene, {
      name: 'P1',
      role: 'aux',
      def: { kind: 'reflect-point', point: id, center: center.id },
    });
    expect(positionOf(added.scene, added.id)).toEqual([0, 0, -1]);
    expect(describeDefinition(added.scene, new Set(), added.scene.points.at(-1)!.def))
      .toBe('симметрична P относительно O');
  });

  it('точка окружности основания: угол кратен 15°, иначе площадка отказывает', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) throw new Error(built.error);
    const scene = built.scene;
    const bodyId = scene.bodies[0].id;

    const zero = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '0' } });
    const half = addPoint(zero.scene, { name: 'L', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '180' } });
    const at = positionOf(half.scene, zero.id);
    const opposite = positionOf(half.scene, half.id);
    // Обе точки на окружности радиуса 2 в плоскости основания и диаметрально противоположны.
    expect(Math.hypot(at[0], at[1])).toBeCloseTo(2, 12);
    expect(at[2]).toBe(0);
    expect(opposite.map((value, axis) => value + at[axis])).toEqual([0, 0, 0]);

    const top = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'top', angle: '90' } });
    expect(positionOf(top.scene, top.id)[2]).toBe(5);

    // 20° точным косинусом не выражается — площадка говорит это, а не приближает.
    const rough = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '20' } });
    expect(resolveScene(rough.scene).byId.get(rough.id)?.error).toMatch(/поддерживаются углы, кратные 15/);
  });

  it('removes every surface definition with its supporting solid', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) throw new Error(built.error);
    const bodyId = built.scene.bodies[0].id;
    const base = built.scene.bodies[0].kind === 'cylinder' ? built.scene.bodies[0].base : '';
    const withPoints = [
      { name: 'K', def: { kind: 'rim-angle' as const, bodyId, cap: 'base' as const, angle: '0' } },
      { name: 'L', def: { kind: 'side-angle' as const, bodyId, angle: '30', t: '1/3' } },
      { name: 'M', def: { kind: 'on-body' as const, bodyId, surface: 'base' as const, u: '0', v: '0' } },
    ].reduce((scene, point) => addPoint(scene, { ...point, role: 'aux' as const }).scene, built.scene);

    const direct = withoutBody(withPoints, bodyId);
    expect(direct.bodies).toHaveLength(0);
    expect(direct.points.some((point) => ['K', 'L', 'M'].includes(point.name))).toBe(false);

    // Removing a body anchor reaches the same central cascade through `withoutPoint`.
    const after = withoutPoint(withPoints, base);
    expect(after.bodies).toHaveLength(0);
    expect(after.points.some((point) => ['K', 'L', 'M'].includes(point.name))).toBe(false);

    const sphere = sceneFromTemplate('sphere', { r: '3' });
    if (!sphere.ok) throw new Error(sphere.error);
    const sphereBody = sphere.scene.bodies[0];
    const withSpherePoint = addPoint(sphere.scene, {
      name: 'P',
      role: 'aux',
      def: { kind: 'sphere-angle', bodyId: sphereBody.id, latitude: '45', longitude: '30' },
    }).scene;
    expect(withoutBody(withSpherePoint, sphereBody.id).points.some((point) => point.name === 'P'))
      .toBe(false);
    const center = sphereBody.kind === 'sphere' ? sphereBody.center : '';
    expect(withoutPoint(withSpherePoint, center).points.some((point) => point.name === 'P'))
      .toBe(false);
  });

  it('у шара окружности основания нет, и площадка говорит это', () => {
    const built = sceneFromTemplate('sphere', { r: '3' });
    if (!built.ok) throw new Error(built.error);
    const bodyId = built.scene.bodies[0].id;
    const added = addPoint(built.scene, {
      name: 'K',
      role: 'aux',
      def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '0' },
    });
    expect(resolveScene(added.scene).byId.get(added.id)?.error).toBe('У шара нет основания');
  });
});

describe('имя, показанное человеку', () => {
  it('пишет индекс подстрочным знаком, а документ оставляет как есть', () => {
    const scene = cube();
    expect(pointName(scene, 'A1')).toBe('A₁');
    expect(storedPointName(scene, 'A1')).toBe('A1');
    expect(scene.points.map((point) => point.id)).toContain('A1');
    expect(scene.points.every((point) => /^[A-Za-z0-9]*$/.test(point.name))).toBe(true);
  });

  it('одинаково пишет ребро, грань и определение точки', () => {
    const scene = cube();
    expect(edgeName(scene, 'A', 'A1')).toBe('AA₁');
    expect(faceName(scene, ['A', 'A1', 'B1', 'B'])).toBe('AA₁B₁B');
    const withMid = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
    expect(describeDefinition(withMid.scene, edgesOf(withMid.scene), withMid.scene.points.at(-1)!.def))
      .toBe('середина AC₁');
  });

  it('обход грани выбирается по имени в документе, а не по его начертанию', () => {
    // Подстрочные знаки сортируются коллятором по своим правилам; если бы обход зависел
    // от них, «Грань AA₁B₁B» пришлось бы искать в каталоге под другим именем.
    const scene = cube();
    expect(faceRefsForDisplay(scene, ['B', 'B1', 'A1', 'A'])).toEqual(['A', 'A1', 'B1', 'B']);
  });

  it('доводит индекс до описания круглого тела', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) return;
    const body = built.scene.bodies[0];
    expect(describeBody(built.scene, body)).toContain('O₁');
  });
});

/** Документ без фигуры — та самая «Пустая сцена» из списка заготовок. */
function emptyScene(): Scene {
  const built = sceneFromTemplate('empty', {});
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

describe('isSceneEmpty', () => {
  it('is true only when there is nothing the 3D stage could show', () => {
    const empty = emptyScene();
    expect(isSceneEmpty(empty)).toBe(true);
    expect(isSceneEmpty(cube())).toBe(false);

    // Одна построенная вручную вершина — уже фигура, рядом с которой есть что поставить.
    const withOne = addPoint(empty, { name: 'A', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    expect(isSceneEmpty(withOne.scene)).toBe(false);
  });

  it('does not confuse a drawn sketch with a figure — they are counted apart', () => {
    const empty = emptyScene();
    const drawn = addSketchPoint(empty.sketch, 1, 2);
    expect(isSceneEmpty({ ...empty, sketch: drawn.sketch })).toBe(true);
  });
});
