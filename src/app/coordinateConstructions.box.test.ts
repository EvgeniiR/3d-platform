import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { run } from '../test/storeHarness';
import { objectContext } from '../test/storeHarness';
import { boxViolations, expectedCorners, idOf, lesson, type Triple } from './coordinateBox.testSupport';
import { boxAction, frameActions } from './coordinateActions';
import { objectActions } from './objectActions';
import { createInitialState, type AppState } from './store';

/** The press on the point M, and the violations the invariants find. */
function pressPoint(
  coordinates: Triple,
  extra: readonly (readonly [string, Triple])[] = [],
): { before: AppState; after: AppState; violations: string[] } {
  const before = lesson([['M', coordinates], ...extra]);
  const box = { kind: 'point', point: idOf(before, 'M') } as const;
  const after = run(before, { type: 'complete-coordinate-box', box });
  return { before, after, violations: boxViolations(before, after, expectedCorners({ kind: 'point', at: coordinates }), box) };
}

function pressPair(a: Triple, b: Triple, extra: readonly (readonly [string, Triple])[] = []) {
  const before = lesson([['A', a], ['B', b], ...extra]);
  const box = { kind: 'pair', a: idOf(before, 'A'), b: idOf(before, 'B') } as const;
  const after = run(before, { type: 'complete-coordinate-box', box });
  return { before, after, violations: boxViolations(before, after, expectedCorners({ kind: 'pair', a, b }), box) };
}

const names = (state: AppState) => state.scene.points.map((point) => point.name);

describe('the rectangular box of a point and the origin', () => {
  it('in the first octant has eight vertices and twelve dashed edges, O and M1…M6 named for the class', () => {
    const { after, violations } = pressPoint(['3', '4', '5']);
    expect(violations).toEqual([]);
    // Created in the order of the box's corners, named by what each is: feet on Ox, Oy, Oz are M₁, M₂, M₃.
    expect(names(after)).toEqual(['M', 'O', 'M1', 'M2', 'M4', 'M3', 'M6', 'M5']);
    const footOn = (axis: 'x' | 'y' | 'z') =>
      after.scene.points.find((point) => point.def.kind === 'foot-line' && point.def.axis === axis)?.name;
    expect([footOn('x'), footOn('y'), footOn('z')]).toEqual(['M1', 'M2', 'M3']);
    expect(after.scene.segments).toHaveLength(12);
    expect(after.scene.points.find((point) => point.name === 'O')?.def).toEqual({ kind: 'origin' });
    expect(after.message?.text).toBe(
      'Построен прямоугольный параллелепипед с диагональю OM; новые вершины: O, M₁, M₂, M₃, M₄, M₅, M₆; рёбра проведены штриховыми линиями',
    );
  });

  it('names the diagonal by the origin point it actually has, and lists only the new vertices', () => {
    const start = lesson([['M', ['3', '4', '5']]], { type: 'add-derived-point', def: { kind: 'origin' }, name: 'O' });
    const after = run(start, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(start, 'M') } });
    expect(after.message?.text).toBe(
      'Построен прямоугольный параллелепипед с диагональю OM; новые вершины: M₁, M₂, M₃, M₄, M₅, M₆; рёбра проведены штриховыми линиями',
    );
  });

  it('says only that the edges are drawn when every vertex was there', () => {
    const start = lesson([['M', ['3', '4', '5']]]);
    const m = idOf(start, 'M');
    const built = run(start, { type: 'complete-coordinate-box', box: { kind: 'point', point: m } });
    // The edges are gone but the points stay: the box is built again over the same vertices.
    const withoutEdges = { ...built, scene: { ...built.scene, segments: [] } };
    const again = run(withoutEdges, { type: 'complete-coordinate-box', box: { kind: 'point', point: m } });
    expect(again.message?.text).toBe('Построен прямоугольный параллелепипед с диагональю OM; рёбра проведены штриховыми линиями');
  });

  it('for M = (0; 4; 5) is the rectangle of its four vertices with the diagonal OM, named so in the entry and the message', () => {
    const { before, after, violations } = pressPoint(['0', '4', '5']);
    expect(violations).toEqual([]);
    expect(after.scene.points).toHaveLength(4);
    expect(after.scene.segments).toHaveLength(4);
    expect(after.scene.segments.every((segment) => segment.dashed === true)).toBe(true);
    expect(after.message?.text).toBe(
      'Построен прямоугольник с диагональю OM; новые вершины: O, M₂, M₃; стороны проведены штриховыми линиями',
    );
    const entry = frameActions(objectContext(before), idOf(before, 'M')).find((action) => action.id === 'coordinate-box')!;
    expect(entry.label).toBe('Достроить прямоугольник с диагональю OM');
    expect(entry.disabled).toBeFalsy();
    const done = frameActions(objectContext(after), idOf(after, 'M')).find((action) => action.id === 'coordinate-box')!;
    expect(done.disabled).toBe(true);
    expect(done.hint).toBe('Прямоугольник уже достроен');
  });

  it('for M on an axis builds nothing: the entry is not offered and a press is refused with the reason', () => {
    const before = lesson([['M', ['0', '0', '5']]]);
    const m = idOf(before, 'M');
    expect(frameActions(objectContext(before), m).map((action) => action.id)).not.toContain('coordinate-box');
    const after = run(before, { type: 'complete-coordinate-box', box: { kind: 'point', point: m } });
    expect(after.scene).toBe(before.scene);
    expect(after.message?.text).toBe('Точка M лежит на оси Oz: параллелепипеда нет, её координата — длина отрезка OM');
  });

  it('changes its label, or goes, as a point is moved across a coordinate plane or onto an axis', () => {
    const labelAt = (x: string, y: string, z: string): string | undefined => {
      const state = lesson([['M', [x, y, z]]]);
      return frameActions(objectContext(state), idOf(state, 'M')).find((action) => action.id === 'coordinate-box')?.label;
    };
    expect(labelAt('3', '4', '5')).toBe('Достроить прямоугольный параллелепипед');
    expect(labelAt('3', '4', '0')).toBe('Достроить прямоугольник с диагональю OM');
    expect(labelAt('0', '4', '5')).toBe('Достроить прямоугольник с диагональю OM');
    expect(labelAt('3', '0', '0')).toBeUndefined();
    expect(labelAt('0', '0', '0')).toBeUndefined();
  });

  it('for M in a coordinate plane takes M itself for the vertex that coincides with it', () => {
    const { after, violations } = pressPoint(['3', '-2', '0']);
    expect(violations).toEqual([]);
    expect(after.scene.points).toHaveLength(4);
  });

  it('is refused for the origin, and no entry is offered', () => {
    const before = lesson([['M', ['0', '0', '0']]]);
    const box = { kind: 'point', point: idOf(before, 'M') } as const;
    const after = run(before, { type: 'complete-coordinate-box', box });
    expect(after.scene).toBe(before.scene);
    expect(after.message?.text).toBe('Точка совпадает с началом координат');
    expect(boxAction(objectContext(before), box)).toBeNull();
  });

  it('stays done on the second press and the entry says the box is built', () => {
    const { after } = pressPoint(['3', '4', '5']);
    const action = frameActions(objectContext(after), idOf(after, 'M')).find((entry) => entry.id === 'coordinate-box')!;
    expect(action.disabled).toBe(true);
    expect(action.hint).toBe('Параллелепипед уже достроен');
    expect(after.message?.text).toContain('Построен прямоугольный параллелепипед с диагональю OM');
  });

  it('reuses the origin and the projections the teacher has already made, and keeps a segment as it was styled', () => {
    const start = lesson([['M', ['3', '4', '5']]]);
    const m = idOf(start, 'M');
    const projected = run(start, { type: 'project-onto-frame', point: m, onto: { kind: 'plane', plane: 'xy' } });
    const foot = projected.scene.points.find((point) => point.name === 'M4')!;
    const bold = run(projected, { type: 'toggle-segment-bold', id: projected.scene.segments[0].id });
    const after = run(bold, { type: 'complete-coordinate-box', box: { kind: 'point', point: m } });
    expect(after.scene.points).toHaveLength(8);
    expect(after.scene.points.find((point) => point.id === foot.id)).toBe(foot);
    const kept = after.scene.segments.find((segment) => segment.id === bold.scene.segments[0].id);
    expect(kept).toMatchObject({ bold: true, dashed: true });
  });

  it('takes a point already standing at the origin for the origin vertex and makes no twin', () => {
    const start = lesson([
      ['K', ['0', '0', '0']],
      ['M', ['3', '4', '0']],
    ]);
    const after = run(start, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(start, 'M') } });
    expect(after.scene.points.filter((point) => point.def.kind === 'origin')).toHaveLength(0);
    expect(after.scene.points).toHaveLength(4);
    expect(after.message?.text).toContain('Совпали с вершинами: K');
    // The diagonal is named by the point that stands at the origin, whatever it is called.
    expect(after.message?.text).toContain('диагональю KM');
  });

  it('takes the cube vertices standing at the corners for those corners instead of making twins', () => {
    // The cube has A at the origin and edge 4: for M(4; 4; 9) the corners O, Mx, My and Mxy are A, B, D and C.
    const cube = run(createInitialState(), { type: 'add-derived-point', def: { kind: 'coords', x: '4', y: '4', z: '9' }, name: 'M' });
    const vertices = cube.scene.points.filter((point) => point.role === 'vertex');
    const after = run(cube, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(cube, 'M') } });
    expect(after.scene.points.filter((point) => point.role === 'vertex')).toEqual(vertices);
    expect(after.scene.points.find((point) => point.def.kind === 'origin')).toBeUndefined();
    expect(after.scene.points).toHaveLength(cube.scene.points.length + 3);
    // The four base edges are the figure's own; the other eight are drawn, dashed.
    expect(after.scene.segments).toHaveLength(8);
    expect(after.scene.segments.every((segment) => segment.dashed === true)).toBe(true);
    const positions = after.scene.points.map((point) => vApprox(resolveScene(after.scene).byId.get(point.id)!.position!).join(';'));
    expect(new Set(positions).size).toBe(positions.length);
    expect(after.message?.text).toContain('Совпали с вершинами');
  });
});

describe('the rectangular box on a diagonal AB', () => {
  it('has eight vertices and twelve dashed edges, and AB is not drawn', () => {
    const { after, violations } = pressPair(['1', '2', '3'], ['4', '6', '9']);
    expect(violations).toEqual([]);
    expect(after.scene.points).toHaveLength(8);
    expect(after.scene.segments).toHaveLength(12);
    expect(
      after.scene.segments.some((segment) => [segment.a, segment.b].sort().join() === [idOf(after, 'A'), idOf(after, 'B')].sort().join()),
    ).toBe(false);
  });

  it('is a rectangle when A and B share a coordinate', () => {
    const { after, violations } = pressPair(['1', '2', '3'], ['1', '5', '7']);
    expect(violations).toEqual([]);
    expect(after.scene.points).toHaveLength(4);
    expect(after.scene.segments).toHaveLength(4);
  });

  it('builds nothing when A and B share two coordinates: AB is parallel to an axis', () => {
    const before = lesson([
      ['A', ['1', '2', '3']],
      ['B', ['1', '2', '7']],
    ]);
    const box = { kind: 'pair', a: idOf(before, 'A'), b: idOf(before, 'B') } as const;
    const after = run(before, { type: 'complete-coordinate-box', box });
    expect(after.scene).toBe(before.scene);
    expect(after.message?.text).toBe('Отрезок AB параллелен оси Oz: параллелепипеда нет');
    expect(boxAction(objectContext(before), box)).toBeNull();
  });

  it('says the rectangle of A and B with the diagonal AB', () => {
    const { after } = pressPair(['1', '2', '3'], ['4', '6', '3']);
    expect(after.message?.text).toBe('Построен прямоугольник с диагональю AB; новые вершины: A₁, A₂; стороны проведены штриховыми линиями');
  });

  it('works when a point lies in a coordinate plane, where "parallel to the plane" would fail', () => {
    const { violations } = pressPair(['1', '2', '0'], ['4', '6', '9']);
    expect(violations).toEqual([]);
  });

  it('is refused for one position', () => {
    const before = lesson([['A', ['1', '2', '3']]]);
    const a = idOf(before, 'A');
    const after = run(before, { type: 'complete-coordinate-box', box: { kind: 'pair', a, b: a } });
    expect(after.scene).toBe(before.scene);
    expect(after.message?.text).toContain('совпадают');
  });

  it('is offered by the segment AB and from one point', () => {
    const before = lesson([
      ['A', ['1', '2', '3']],
      ['B', ['4', '6', '9']],
    ]);
    const a = idOf(before, 'A');
    const b = idOf(before, 'B');
    const drawn = run(before, { type: 'add-segment', a, b });
    const ids = (state: AppState, selection: Parameters<typeof objectActions>[1]) =>
      objectActions(objectContext(state), selection).map((action) => action.id);
    expect(ids(before, { kind: 'point', id: a })).toEqual(expect.arrayContaining(['coordinate-box', 'coordinate-box-diagonal']));
    const segment = drawn.scene.segments[0];
    expect(ids(drawn, { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] })).toContain('coordinate-box-diagonal');
    const press = objectActions(objectContext(drawn), { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] }).find(
      (action) => action.id === 'coordinate-box-diagonal',
    )!;
    expect(press.disabled).toBeFalsy();
    expect(press.label).toBe('Достроить прямоугольный параллелепипед с диагональю AB');
    expect(press.effect).toEqual({ kind: 'dispatch', actions: [{ type: 'complete-coordinate-box', box: { kind: 'pair', a, b } }] });
  });
});
