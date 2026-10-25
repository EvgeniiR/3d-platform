import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { createInitialState } from '../app/store';
import { run } from '../test/storeHarness';
import { addPoint } from './sceneObjects';
import { definitionRefs, mapDefinitionRefs } from './definitions';
import { resolveScene } from './resolveScene';
import { describeDefinition } from './sceneWording';
import type { PointDef, Scene } from './types';

/**
 * A point raised perpendicular to a plane (`normal-offset`): the top vertex of a right prism. The initial
 * scene is the cube ABCDA₁B₁C₁D₁ of edge 4 with ABCD at z = 0 and A₁B₁C₁D₁ at z = 4.
 */

function positionOf(scene: Scene, id: string): [number, number, number] | string {
  const found = resolveScene(scene).byId.get(id);
  if (!found?.position) return found?.error ?? 'missing';
  return [radToNumber(found.position.x), radToNumber(found.position.y), radToNumber(found.position.z)];
}

function withOffset(def: PointDef, name = 'X') {
  const initial = createInitialState();
  // Added to the scene directly: the reducer refuses a point that lands on an existing one, and A₁ is where the cube's top is.
  const added = addPoint(initial.scene, { name, role: 'aux', def });
  return { state: { ...initial, scene: added.scene }, id: added.id };
}

const base = { refs: ['A', 'B', 'C'] };

describe('a point raised perpendicular to a plane', () => {
  it('stands on the side of the chosen point, and on the other side with `opposite`', () => {
    const toward = withOffset({ kind: 'normal-offset', point: 'A', ...base, length: { kind: 'expr', value: '4' }, toward: 'A1' });
    expect(positionOf(toward.state.scene, toward.id)).toEqual([0, 0, 4]);
    const away = withOffset({
      kind: 'normal-offset',
      point: 'B',
      ...base,
      length: { kind: 'expr', value: '4' },
      toward: 'A1',
      opposite: true,
    });
    expect(positionOf(away.state.scene, away.id)).toEqual([4, 0, -4]);
    // The side is a property of the point toward, not of its distance: a point below the plane flips it.
    const below = withOffset({ kind: 'normal-offset', point: 'C', ...base, length: { kind: 'expr', value: '1' }, toward: 'D1' });
    expect(positionOf(below.state.scene, below.id)).toEqual([4, 4, 1]);
  });

  it('takes the length from two points and carries it with the template', () => {
    const { state, id } = withOffset({
      kind: 'normal-offset',
      point: 'A',
      ...base,
      length: { kind: 'to-point', from: 'A', to: 'B' },
      toward: 'A1',
      opposite: true,
    });
    expect(positionOf(state.scene, id)).toEqual([0, 0, -4]);
    const resized = run(state, { type: 'set-template-param', key: 'a', value: '6' });
    expect(positionOf(resized.scene, id)).toEqual([0, 0, -6]);
    // A typed length does not follow the edge: it is a value.
    const typed = withOffset({ kind: 'normal-offset', point: 'A', ...base, length: { kind: 'expr', value: '4' }, toward: 'A1' });
    const typedResized = run(typed.state, { type: 'set-template-param', key: 'a', value: '6' });
    expect(positionOf(typedResized.scene, typed.id)).toEqual([0, 0, 4]);
  });

  it('raises along an inclined plane by an exact length', () => {
    // The plane through A, C and B₁ has the normal (1; −1; ... ) direction; the root of the length ratio is exact.
    const { state, id } = withOffset({
      kind: 'normal-offset',
      point: 'D',
      refs: ['A', 'C', 'B1'],
      length: { kind: 'expr', value: '2' },
      toward: 'B',
    });
    const at = positionOf(state.scene, id);
    expect(typeof at).not.toBe('string');
    const [x, y, z] = at as [number, number, number];
    // D is (0; 4; 0); the displacement has length 2 and is perpendicular to AC and AB₁.
    const move = [x, y - 4, z];
    expect(Math.hypot(...move)).toBeCloseTo(2, 9);
    expect(move[0] * 4 + move[1] * 4).toBeCloseTo(0, 9);
    expect(move[0] * 4 + move[2] * 4).toBeCloseTo(0, 9);
  });

  it.each([
    ['a side point in the plane', { length: { kind: 'expr', value: '1' }, toward: 'C' }, 'лежит в плоскости'],
    ['a zero length', { length: { kind: 'expr', value: '0' }, toward: 'A1' }, 'положительной'],
    ['a negative length', { length: { kind: 'expr', value: '-2' }, toward: 'A1' }, 'положительной'],
    ['a length of coinciding points', { length: { kind: 'to-point', from: 'A', to: 'A' }, toward: 'A1' }, 'положительной'],
  ] as const)('refuses %s in words', (_name, patch, words) => {
    const { state, id } = withOffset({ kind: 'normal-offset', point: 'A', ...base, ...patch } as PointDef);
    const error = resolveScene(state.scene).byId.get(id)?.error;
    expect(error).toContain(words);
  });

  it('refuses a root the field of radicals does not hold', () => {
    // |PQ|² = (1 + √2)² + 1 = 4 + 2√2 over |n|² = 16: the root is nested, and a nested root is not a sum of radicals.
    const initial = createInitialState();
    const p = addPoint(initial.scene, { name: 'P', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    const q = addPoint(p.scene, { name: 'Q', role: 'aux', def: { kind: 'coords', x: '1+sqrt(2)', y: '1', z: '0' } });
    const x = addPoint(q.scene, {
      name: 'X',
      role: 'aux',
      def: { kind: 'normal-offset', point: 'A', ...base, length: { kind: 'to-point', from: p.id, to: q.id }, toward: 'A1' },
    });
    expect(resolveScene(x.scene).byId.get(x.id)?.error).toBe('Этот перпендикуляр не выражается точно');
  });

  it('names every point it depends on, and maps them', () => {
    const def: PointDef = {
      kind: 'normal-offset',
      point: 'A',
      refs: ['A', 'B', 'C'],
      length: { kind: 'to-point', from: 'A', to: 'B' },
      toward: 'D1',
      opposite: true,
    };
    expect(definitionRefs(def)).toEqual(['A', 'A', 'B', 'C', 'D1', 'A', 'B']);
    const mapped = mapDefinitionRefs(def, (id) => `${id}*`);
    expect(mapped).toEqual({
      kind: 'normal-offset',
      point: 'A*',
      refs: ['A*', 'B*', 'C*'],
      length: { kind: 'to-point', from: 'A*', to: 'B*' },
      toward: 'D1*',
      opposite: true,
    });
    const typed = mapDefinitionRefs({ ...def, length: { kind: 'expr', value: '2' } }, (id) => `${id}*`);
    expect(typed).toMatchObject({ length: { kind: 'expr', value: '2' } });
  });

  it('is described by its plane, its foot, its length and its side', () => {
    const { state, id } = withOffset({ kind: 'normal-offset', point: 'A', ...base, length: { kind: 'expr', value: '4' }, toward: 'A1' });
    const point = state.scene.points.find((candidate) => candidate.id === id)!;
    const same = describeDefinition(state.scene, new Set(), point.def, id);
    expect(same).toBe('конец перпендикуляра к плоскости ABC, восставленного из A, длиной 4, по ту же сторону от плоскости, что и A₁');
    const other = describeDefinition(
      state.scene,
      new Set(),
      { ...(point.def as PointDef & { kind: 'normal-offset' }), opposite: true },
      id,
    );
    expect(other).toContain('по другую сторону от плоскости, чем A₁');
  });
});
