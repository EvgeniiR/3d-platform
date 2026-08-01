import { describe, expect, it } from 'vitest';
import type { ProjectionBase } from '../geometry/project';
import { computeFigure } from './figure';
import { projectionLabels, projectionPlaneOf } from './projection';
import { resolveScene, sceneFromTemplate } from './scene';
import { defaultParams, getTemplate } from './templates';
import type { FigureGeometry } from './figure';

function figureOf(id: string, params: Record<string, string> = {}): FigureGeometry {
  const template = getTemplate(id);
  if (!template) throw new Error(`Нет заготовки ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);
  return computeFigure(built.scene, resolveScene(built.scene));
}

function idOf(geometry: FigureGeometry, name: string): string {
  const point = geometry.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`Нет вершины ${name}`);
  return point.id;
}

function faceBase(geometry: FigureGeometry, names: string[]): ProjectionBase {
  const wanted = names.map((name) => idOf(geometry, name)).sort().join('|');
  const face = geometry.faces.find((candidate) => [...candidate.ids].sort().join('|') === wanted);
  if (!face) throw new Error(`Нет грани ${names.join('')}`);
  return { kind: 'face', ids: [...face.ids] };
}

describe('подписи выносного чертежа', () => {
  const cube = figureOf('cube');
  const bottom = faceBase(cube, ['A', 'B', 'C', 'D']);
  const labels = projectionLabels(cube, bottom);
  const at = (name: string) => idOf(cube, name);

  it('расстояние до плоскости чертежа точное', () => {
    expect(labels).not.toBeNull();
    // Верхнее основание куба со стороной 4 поднято ровно на 4 — без «≈».
    expect(labels?.heightOf(at('A1'))).toBe('4');
    expect(labels?.heightOf(at('C1'))).toBe('4');
  });

  it('точка самой плоскости не подписывается высотой', () => {
    for (const name of ['A', 'B', 'C', 'D']) expect(labels?.heightOf(at(name))).toBeNull();
  });

  it('параллельность плоскости — это равенство нулю, а не epsilon', () => {
    // Ребро верхнего основания параллельно нижнему, значит его длина не сокращена.
    expect(labels?.undistorted(at('A1'), at('B1'))).toBe(true);
    expect(labels?.undistorted(at('A'), at('B'))).toBe(true);
    // Боковое ребро идёт вдоль взгляда: на чертеже от него остаётся точка.
    expect(labels?.undistorted(at('A'), at('A1'))).toBe(false);
    // Диагональ куба наклонена — её длину чертёж тоже не сохраняет.
    expect(labels?.undistorted(at('A'), at('C1'))).toBe(false);
  });

  it('прямой угол виден прямым только у неискажённых сторон', () => {
    expect(labels?.rightAngle(at('A'), at('B'), at('D'))).toBe(true);
    expect(labels?.rightAngle(at('A1'), at('B1'), at('D1'))).toBe(true);
    // Угол между ребром основания и боковым ребром прямой, но на чертеже сокращён.
    expect(labels?.rightAngle(at('A'), at('B'), at('A1'))).toBe(false);
  });

  it('табличный угол пишется числом, прямой — нет: его рисуют уголком', () => {
    expect(labels?.angleText(at('A'), at('B'), at('D'))).toBeNull();

    const prism = figureOf('prism', { n: '6', a: '2', h: '5' });
    const base = prism.faces.find((face) => face.ids.length === 6);
    if (!base) throw new Error('У шестиугольной призмы нет основания');
    const hexLabels = projectionLabels(prism, { kind: 'face', ids: [...base.ids] });
    const hex = (name: string) => idOf(prism, name);
    // Внутренний угол правильного шестиугольника — 120°, и он точно опознаётся.
    expect(hexLabels?.angleText(hex('B'), hex('A'), hex('C'))).toBe('120°');
  });
});

describe('плоскость чертежа', () => {
  const pyramid = figureOf('pyramid', { n: '4', a: '2', h: '4' });

  it('относительно вершины нормаль смотрит в центр фигуры', () => {
    const plane = projectionPlaneOf(pyramid, { kind: 'vertex', id: idOf(pyramid, 'S') });
    expect(plane).not.toBeNull();

    // Взгляд из вершины пирамиды идёт вниз: центр фигуры ниже её вершины.
    const labels = projectionLabels(pyramid, { kind: 'vertex', id: idOf(pyramid, 'S') });
    expect(labels?.heightOf(idOf(pyramid, 'S'))).toBeNull();
    for (const name of ['A', 'B', 'C', 'D']) {
      expect(labels?.heightOf(idOf(pyramid, name))).not.toBeNull();
    }
  });

  it('исчезнувшая база не даёт ни плоскости, ни подписей', () => {
    expect(projectionPlaneOf(pyramid, { kind: 'vertex', id: 'нет-такой' })).toBeNull();
    expect(projectionPlaneOf(pyramid, { kind: 'face', ids: ['нет'] })).toBeNull();
    expect(projectionLabels(pyramid, { kind: 'face', ids: ['нет'] })).toBeNull();
  });
});
