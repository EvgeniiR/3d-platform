import { describe, expect, it } from 'vitest';
import { dragConstraintFor, dragToDef, isDraggable } from './drag';
import type { Vec } from './onFace';
import type { PointDef } from './types';

/** Квадрат 4×4 в плоскости z = 0, вершины по кругу. */
const SQUARE: Vec[] = [
  [0, 0, 0],
  [4, 0, 0],
  [4, 4, 0],
  [0, 4, 0],
];

const onFace: PointDef = { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '1/4', v: '1/4' };

describe('какие точки вообще двигаются', () => {
  it('координаты, точка на грани и точка на отрезке — двигаются', () => {
    expect(isDraggable({ kind: 'coords', x: '0', y: '0', z: '0' })).toBe(true);
    expect(isDraggable(onFace)).toBe(true);
    expect(isDraggable({ kind: 'ratio', a: 'a', b: 'b', m: '1', n: '1' })).toBe(true);
  });

  it('середина и центр не двигаются: их место задают другие точки', () => {
    expect(isDraggable({ kind: 'midpoint', a: 'a', b: 'b' })).toBe(false);
    expect(isDraggable({ kind: 'face-center', refs: ['a', 'b', 'c'], definition: 'triangle-medians' })).toBe(false);
    expect(dragToDef({ kind: 'midpoint', a: 'a', b: 'b' }, [1, 1, 1], { refs: [], snap: true })).toBeNull();
    expect(dragToDef({ kind: 'face-center', refs: ['a', 'b', 'c'], definition: 'triangle-medians' }, [1, 1, 1], { refs: [], snap: true })).toBeNull();
  });

  it('treats every round-surface definition as draggable', () => {
    const definitions: PointDef[] = [
      { kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '0', v: '0' },
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '30' },
      { kind: 'sphere-angle', bodyId: 'body-2', latitude: '45', longitude: '30' },
      { kind: 'side-angle', bodyId: 'body-1', angle: '30', t: '1/3' },
    ];
    for (const def of definitions) {
      expect(isDraggable(def)).toBe(true);
      expect(dragConstraintFor(def, [1, 2, 3], []))
        .toEqual({ kind: 'space', origin: [1, 2, 3] });
    }
  });
});

describe('поверхность, по которой едет точка', () => {
  it('drags a face-circle point in its supporting plane without replacing its definition', () => {
    const def: PointDef = { kind: 'on-circle', circleId: 'circle', chart: 'negative', u: '1/4' };
    expect(isDraggable(def)).toBe(true);
    expect(dragConstraintFor(def, [1, 1, 0], SQUARE))
      .toEqual({ kind: 'plane', origin: [0, 0, 0], normal: [0, 0, 16] });
    expect(dragConstraintFor(def, [1, 1, 0], [])).toBeNull();
    // The caller must use circleClickToPointDef with the exact circle frame.
    expect(dragToDef(def, [2, 3, 0], { refs: SQUARE, snap: false })).toBeNull();
  });

  it('свободная точка едет от своего текущего места', () => {
    const def: PointDef = { kind: 'coords', x: '1', y: '2', z: '3' };
    expect(dragConstraintFor(def, [1, 2, 3], [])).toEqual({ kind: 'space', origin: [1, 2, 3] });
  });

  it('точка на грани едет по плоскости этой грани', () => {
    const constraint = dragConstraintFor(onFace, [1, 1, 0], SQUARE);
    expect(constraint).toEqual({ kind: 'plane', origin: [0, 0, 0], normal: [0, 0, 16] });
  });

  it('точка на отрезке едет по прямой', () => {
    const def: PointDef = { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '1' };
    expect(dragConstraintFor(def, [2, 0, 0], [SQUARE[0], SQUARE[1]])).toEqual({
      kind: 'line',
      from: [0, 0, 0],
      to: [4, 0, 0],
    });
  });

  it('вырожденную грань двигать не по чему', () => {
    const collinear: Vec[] = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ];
    expect(dragConstraintFor(onFace, [1, 0, 0], collinear)).toBeNull();
  });
});

describe('свободная точка', () => {
  const def: PointDef = { kind: 'coords', x: '0', y: '0', z: '0' };

  it('с привязкой ложится на половинки и пишется дробью', () => {
    expect(dragToDef(def, [1.26, 2.6, -0.9], { refs: [], snap: true })).toEqual({
      kind: 'coords',
      x: '3/2',
      y: '5/2',
      z: '-1',
    });
  });

  it('привязка не оставляет минус нуля', () => {
    expect(dragToDef(def, [-0.1, 0, 0], { refs: [], snap: true })).toEqual({
      kind: 'coords',
      x: '0',
      y: '0',
      z: '0',
    });
  });

  it('без привязки пишет десятичные', () => {
    expect(dragToDef(def, [1.26, 2.6, -0.9], { refs: [], snap: false })).toEqual({
      kind: 'coords',
      x: '1.26',
      y: '2.6',
      z: '-0.9',
    });
  });
});

describe('точка на грани', () => {
  it('остаётся точкой на грани, даже когда её притащили ровно в вершину', () => {
    expect(dragToDef(onFace, [4, 0, 0], { refs: SQUARE, snap: true })).toEqual({
      kind: 'on-face',
      refs: ['a', 'b', 'c', 'd'],
      u: '1',
      v: '0',
    });
  });

  it('в середину грани — тоже точка на грани, а не центр', () => {
    expect(dragToDef(onFace, [2, 2, 0], { refs: SQUARE, snap: true })).toEqual({
      kind: 'on-face',
      refs: ['a', 'b', 'c', 'd'],
      u: '1/2',
      v: '1/2',
    });
  });

  it('с привязкой округляет до четвертей', () => {
    expect(dragToDef(onFace, [1.1, 2.9, 0], { refs: SQUARE, snap: true })).toMatchObject({
      u: '1/4',
      v: '3/4',
    });
  });

  it('без привязки оставляет точное место', () => {
    expect(dragToDef(onFace, [1.1, 2.9, 0], { refs: SQUARE, snap: false })).toMatchObject({
      u: '0.275',
      v: '0.725',
    });
  });

  it('за край грани не выпускает', () => {
    expect(dragToDef(onFace, [5, 2, 0], { refs: SQUARE, snap: true })).toBeNull();
    expect(dragToDef(onFace, [-0.5, 2, 0], { refs: SQUARE, snap: false })).toBeNull();
  });

  it('число вершин грани должно совпадать с определением', () => {
    expect(dragToDef(onFace, [1, 1, 0], { refs: SQUARE.slice(0, 3), snap: true })).toBeNull();
  });
});

describe('точка на отрезке', () => {
  const def: PointDef = { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '1' };
  const leg = [SQUARE[0], SQUARE[1]];

  it('четверть отрезка — это отношение 1 : 3', () => {
    expect(dragToDef(def, [1.04, 0.3, 0], { refs: leg, snap: true })).toMatchObject({ m: '1', n: '3' });
  });

  it('треть и две пятых тоже попадают в красивые доли', () => {
    expect(dragToDef(def, [1.3, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '1', n: '2' });
    expect(dragToDef(def, [1.62, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '2', n: '3' });
  });

  it('концы отрезка дают вырожденные, но допустимые отношения', () => {
    expect(dragToDef(def, [-3, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '0', n: '1' });
    expect(dragToDef(def, [9, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '1', n: '0' });
  });

  it('без привязки пишет доли десятичными', () => {
    expect(dragToDef(def, [1, 0, 0], { refs: leg, snap: false })).toMatchObject({ m: '0.25', n: '0.75' });
  });

  it('нулевой отрезок двигать некуда', () => {
    expect(dragToDef(def, [1, 0, 0], { refs: [SQUARE[0], SQUARE[0]], snap: true })).toBeNull();
  });
});
