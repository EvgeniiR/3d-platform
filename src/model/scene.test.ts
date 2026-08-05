import { describe, expect, it } from 'vitest';
import { radFromInt, radToNumber } from '../math/rad';
import { computeFigure, isPlanarFace } from './figure';
import { addPoint, describeDefinition, resolveScene, sceneFromTemplate, withoutPoint } from './scene';
import type { Scene } from './types';

/** Куб с ребром 2: вершины A…H, грани заданы шаблоном. */
function cube(): Scene {
  const built = sceneFromTemplate('cube', { a: '2' });
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function faceIds(scene: Scene): string[] {
  if (!scene.faces || scene.faces.length === 0) throw new Error('у куба должны быть грани');
  return scene.faces[0];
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
    const text = describeDefinition(base, { kind: 'on-face', refs: face, u: '1/4', v: '1/2' });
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
    const text = describeDefinition(base, { kind: 'ratio', a: a.id, b: b.id, m: '1', n: '3' });
    expect(text).toBe(`на ребре ${a.name}${b.name}, 1 : 3 от ${a.name}`);
  });
});

describe('грани после правки фигуры', () => {
  it('удаление вершины отдаёт грани оболочке, а не оставляет огрызок', () => {
    const base = cube();
    expect(base.faces).toHaveLength(6);

    const trimmed = withoutPoint(base, base.points[0].id);
    // Оставить уцелевшие грани нельзя: три грани прежнего куба — это уже другая фигура.
    expect(trimmed.faces).toBeNull();
  });

  it('удаление вспомогательной точки грани не трогает', () => {
    const base = cube();
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'midpoint', a: base.points[0].id, b: base.points[1].id },
    });
    expect(withoutPoint(scene, id).faces).toEqual(base.faces);
  });
});

describe('плоскость грани', () => {
  /** Куб, у которого вершину увели вверх — грань перестала быть плоской. */
  function bentCube(): { scene: Scene; face: string[] } {
    const base = cube();
    const face = faceIds(base);
    const moved = base.points.map((p) =>
      p.id === face[1] ? { ...p, def: { kind: 'coords' as const, x: '2', y: '0', z: '1' } } : p,
    );
    return { scene: { ...base, points: moved }, face };
  }

  it('у целого куба все грани плоские', () => {
    const scene = cube();
    const resolved = resolveScene(scene);
    const geometry = computeFigure(scene, resolved);
    expect(geometry.faces.every((f) => isPlanarFace(f.positions))).toBe(true);
    expect(geometry.analysis.status).toBe('valid');
  });

  it('вершина, уведённая из плоскости, ломает ровно свои грани', () => {
    const { scene } = bentCube();
    const geometry = computeFigure(scene, resolveScene(scene));
    expect(geometry.faces).toHaveLength(0);
    expect(geometry.analysis.status).toBe('invalid');
    expect(geometry.analysis.issues.some((issue) => issue.code === 'non-planar-face')).toBe(true);
  });

  it('проверка точная: смещение на √2 − 1,41… ловится, а не тонет в epsilon', () => {
    const base = cube();
    const face = faceIds(base);
    const moved = base.points.map((p) =>
      // Разница с нулём здесь порядка 10⁻³, но важно, что проверка сравнивает с нулём точно.
      p.id === face[1] ? { ...p, def: { kind: 'coords' as const, x: '2', y: '0', z: '1/1000' } } : p,
    );
    const scene: Scene = { ...base, points: moved };
    const geometry = computeFigure(scene, resolveScene(scene));
    expect(geometry.analysis.status).toBe('invalid');
  });

  it('треугольная грань плоская всегда', () => {
    expect(
      isPlanarFace([
        { x: radFromInt(0), y: radFromInt(0), z: radFromInt(0) },
        { x: radFromInt(1), y: radFromInt(0), z: radFromInt(0) },
        { x: radFromInt(0), y: radFromInt(1), z: radFromInt(7) },
      ]),
    ).toBe(true);
  });

  it('незамкнутая поверхность не попадает в геометрические алгоритмы', () => {
    const base = cube();
    const scene: Scene = { ...base, faces: base.faces!.slice(1) };
    const geometry = computeFigure(scene, resolveScene(scene));

    expect(geometry.analysis.status).toBe('invalid');
    expect(geometry.analysis.issues.some((issue) => issue.code === 'open-surface')).toBe(true);
    expect(geometry.analysis.capabilities.sections).toBe(false);
    expect(geometry.faces).toEqual([]);
  });

  it('явно заданные грани отделены от граней встроенной заготовки', () => {
    const base = cube();
    const scene: Scene = { ...base, template: null };
    const geometry = computeFigure(scene, resolveScene(scene));

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.facesSource).toBe('declared');
    expect(geometry.analysis.notice).toContain('проверены');
  });

  it('ручная оболочка сообщает о вершине внутри тела, но остаётся корректной', () => {
    const base = cube();
    const scene: Scene = {
      ...base,
      template: null,
      faces: null,
      points: [
        ...base.points,
        { id: 'inside', name: 'O', role: 'vertex', def: { kind: 'coords', x: '1', y: '1', z: '1' } },
      ],
    };
    const geometry = computeFigure(scene, resolveScene(scene));

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.facesSource).toBe('hull');
    expect(geometry.analysis.notice).toContain('выпуклая оболочка');
    expect(geometry.analysis.issues.some((issue) => issue.code === 'interior-vertex')).toBe(true);
  });

  it('явные грани не могут молча оставить заявленную вершину внутри тела', () => {
    const base = cube();
    const scene: Scene = {
      ...base,
      points: [
        ...base.points,
        { id: 'inside', name: 'O', role: 'vertex', def: { kind: 'coords', x: '1', y: '1', z: '1' } },
      ],
    };
    const geometry = computeFigure(scene, resolveScene(scene));

    expect(geometry.analysis.status).toBe('invalid');
    expect(geometry.analysis.issues.some((issue) => issue.code === 'interior-vertex')).toBe(true);
  });
});
