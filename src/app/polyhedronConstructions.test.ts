import { describe, expect, it } from 'vitest';
import { classifyPolyhedron, polyhedronKindLabel } from '../geometry/polyhedronKind';
import { convexHullFaces } from '../geometry/hull';
import type { V3 } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { resolvedPolyhedraOf, withPolyhedron } from '../model/polyhedra';
import { cubeWithCentres } from '../model/polyhedra.testSupport';
import { describePolyhedron } from '../model/sceneWording';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { radToNumber } from '../math/rad';
import { facesOf, templateScene } from '../test/scenes';
import { run } from '../test/storeHarness';
import type { Scene } from '../model/types';
import { createInitialState } from './store';
import {
  baseShape,
  outwardSide,
  planBox,
  polyhedronKindShown,
  polyhedronTitle,
  type BoxRequest,
  type PolyhedronTask,
} from './polyhedronConstructions';

const SIX = ['K', 'L', 'M', 'N', 'P', 'Q'];

describe('the name of a polyhedron on points', () => {
  const scene = withPolyhedron(cubeWithCentres(), SIX);
  const polyhedron = scene.polyhedra[0];

  it('says the kind where a task other than the kind asks something, and is neutral without task data', () => {
    expect(polyhedronTitle(scene, polyhedron, { taskKind: 'solid-volume', slots: {} }).label).toBe('правильный октаэдр KLMNPQ');
    expect(polyhedronTitle(scene, polyhedron).label).toBe('многогранник KLMNPQ');
    expect(polyhedronKindShown(undefined, polyhedron.id)).toBe(false);
  });

  it('withholds the kind of the polyhedron a kind task asks about, and only of that one', () => {
    const asking: PolyhedronTask = { taskKind: 'polyhedron-kind', slots: { body: [polyhedron.id] } };
    expect(polyhedronTitle(scene, polyhedron, asking).label).toBe('многогранник KLMNPQ');
    const other = withPolyhedron(scene, ['A', 'C', 'B1', 'D1']);
    const second = other.polyhedra[1];
    expect(polyhedronTitle(other, second, asking).label).toBe('правильный тетраэдр ACB₁D₁');
    // An empty body field means the figure, not a polyhedron on points.
    expect(polyhedronKindShown({ taskKind: 'polyhedron-kind', slots: {} }, polyhedron.id)).toBe(true);
  });
});

describe('the task book: the name always comes from the classifier on the current coordinates', () => {
  const entries = LIBRARY.filter((task) => (task.polyhedra?.length ?? 0) > 0);

  it('has polyhedra to sweep', () => {
    expect(entries.length).toBeGreaterThan(5);
  });

  it.each(entries.map((task) => [task.id, task] as const))('%s', (_id, task) => {
    const outcome = loadLibraryTask(task);
    if (!outcome.ok) throw new Error(outcome.error);
    const { scene, slots } = outcome.loaded;
    const resolved = resolvedPolyhedraOf(scene);
    for (const polyhedron of scene.polyhedra) {
      const found = resolved.find((candidate) => candidate.id === polyhedron.id);
      const letters = describePolyhedron(scene, polyhedron).replace(/^многогранник /, '');
      // The oracle: the classifier on the hull of the refs in the order they are stored.
      const points = resolveScene(scene);
      const vertices = polyhedron.refs.map((ref) => points.byId.get(ref)?.position as V3);
      const hull = convexHullFaces(polyhedron.refs.map((id, i) => ({ id, position: vertices[i] })));
      const kind =
        found?.error === null && !hull.warning
          ? classifyPolyhedron(
              vertices,
              hull.faces.map((ids) => ids.map((id) => polyhedron.refs.indexOf(id))),
            )
          : null;
      expect(found?.kind?.code ?? null).toBe(kind?.code ?? null);
      const expected = kind && kind.code !== 'polyhedron' ? `${polyhedronKindLabel(kind)} ${letters}` : `многогранник ${letters}`;
      expect(polyhedronTitle(scene, polyhedron, { taskKind: 'solid-volume', slots }).label).toBe(expected);
    }
    if (task.kind === 'polyhedron-kind') {
      for (const polyhedron of scene.polyhedra) {
        const title = polyhedronTitle(scene, polyhedron, { taskKind: task.kind, slots }).label;
        if (slots.body && Array.isArray(slots.body) && slots.body.includes(polyhedron.id)) {
          expect(title).toMatch(/^многогранник /);
        }
      }
      const asked = scene.polyhedra.find((polyhedron) => Array.isArray(slots.body) && slots.body.includes(polyhedron.id));
      if (asked && task.expectedText) {
        const label = polyhedronTitle(scene, asked, { taskKind: 'solid-volume', slots }).label;
        const kindLabel = label.replace(/ \S+$/, '');
        expect(task.expectedText.toLowerCase()).toContain(kindLabel.toLowerCase());
      }
    }
  });
});

describe('a cube or a cuboid built on a rectangle of the scene', () => {
  const idOf = (scene: Scene, name: string): string => scene.points.find((point) => point.name === name)!.id;
  const quad = (scene: Scene, names: string[]): [string, string, string, string] =>
    names.map((name) => idOf(scene, name)) as [string, string, string, string];
  const positionOf = (scene: Scene, id: string): number[] => {
    const at = resolveScene(scene).byId.get(id)?.position as V3;
    return [at.x, at.y, at.z].map(radToNumber);
  };
  const kindOf = (scene: Scene, id: string) => resolvedPolyhedraOf(scene).find((found) => found.id === id)?.kind?.code;

  function onTopOf(template: string, params: Record<string, string>, request: Partial<BoxRequest> & Pick<BoxRequest, 'shape'>) {
    const scene = templateScene(template, params);
    const resolved = resolveScene(scene);
    const base = quad(scene, ['A1', 'B1', 'C1', 'D1']);
    const side = outwardSide(scene, resolved, base)!;
    return { scene, plan: planBox(scene, resolved, { base, side, ...request }) };
  }

  it('builds a cube outward from the top face, names it by what it is, and names the new points by the next free letters', () => {
    const { scene, plan } = onTopOf('cube', { a: '4' }, { shape: 'cube' });
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan.title).toBe('куб A₁B₁C₁D₁MNKP');
    expect(plan.existing).toBe(false);
    expect(kindOf(plan.scene, plan.id)).toBe('cube');
    const tops = plan.scene.points.slice(scene.points.length);
    expect(tops.map((point) => point.name)).toEqual(['M', 'N', 'K', 'P']);
    expect(tops.map((point) => positionOf(plan.scene, point.id))).toEqual([
      [0, 0, 8],
      [4, 0, 8],
      [4, 4, 8],
      [0, 4, 8],
    ]);
    expect(tops.every((point) => point.role === 'aux')).toBe(true);
  });

  it('takes the next letters with a one-letter base: A, B, C, D become A1… when those are free', () => {
    const scene = templateScene('cube', { a: '4' });
    const base = quad(scene, ['A', 'B', 'C', 'D']);
    const plan = planBox(scene, resolveScene(scene), { shape: 'cube', base, side: { point: idOf(scene, 'A1'), opposite: true } });
    if (!plan.ok) throw new Error(plan.reason);
    // The figure already has A1…D1, so the letters are not free and the tops take M, N, K, P.
    expect(plan.scene.points.slice(scene.points.length).map((point) => point.name)).toEqual(['M', 'N', 'K', 'P']);
  });

  it('refuses a cube on a base that is not a square, and says so', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const base = quad(scene, ['A', 'B', 'C', 'D']);
    const plan = planBox(scene, resolveScene(scene), { shape: 'cube', base, side: { point: idOf(scene, 'A1'), opposite: true } });
    expect(plan).toEqual({ ok: false, reason: 'ABCD — не квадрат: у куба основание квадратное' });
    // A cuboid may stand on it.
    const cuboid = planBox(scene, resolveScene(scene), {
      shape: 'box',
      base,
      height: { kind: 'expr', value: '2' },
      side: { point: idOf(scene, 'A1'), opposite: true },
    });
    expect(cuboid.ok).toBe(true);
    // And four points that are no rectangle at all are refused as such.
    const bent = quad(scene, ['A', 'B', 'C', 'A1']);
    expect(
      planBox(scene, resolveScene(scene), {
        shape: 'box',
        base: bent,
        height: { kind: 'expr', value: '2' },
        side: { point: idOf(scene, 'D1'), opposite: false },
      }),
    ).toEqual({
      ok: false,
      reason: 'ABCA₁ — не прямоугольник',
    });
  });

  it('builds a cuboid of a given height on a face and recognises it as a rectangular cuboid (all three edges differ)', () => {
    const { plan } = onTopOf('box', { a: '2', b: '3', c: '5' }, { shape: 'box', height: { kind: 'expr', value: '4' } });
    if (!plan.ok) throw new Error(plan.reason);
    expect(kindOf(plan.scene, plan.id)).toBe('rectangular-parallelepiped');
    expect(plan.title).toMatch(/^прямоугольный параллелепипед /);
    // The same height as the base side makes it a cube, whatever was asked.
    const square = onTopOf('box', { a: '2', b: '2', c: '5' }, { shape: 'box', height: { kind: 'expr', value: '2' } });
    if (!square.plan.ok) throw new Error(square.plan.reason);
    expect(kindOf(square.plan.scene, square.plan.id)).toBe('cube');
    expect(square.plan.title).toMatch(/^куб /);
  });

  it('refuses a height that is not positive, a side point in the plane of the base, and a missing height', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const resolved = resolveScene(scene);
    const base = quad(scene, ['A1', 'B1', 'C1', 'D1']);
    const side = { point: idOf(scene, 'A'), opposite: true };
    expect(planBox(scene, resolved, { shape: 'box', base, side, height: { kind: 'expr', value: '0' } })).toEqual({
      ok: false,
      reason: 'Длина перпендикуляра должна быть положительной',
    });
    expect(planBox(scene, resolved, { shape: 'box', base, side })).toEqual({ ok: false, reason: 'Задайте высоту' });
    expect(
      planBox(scene, resolved, {
        shape: 'box',
        base,
        side: { point: idOf(scene, 'C1'), opposite: true },
        height: { kind: 'expr', value: '1' },
      }),
    ).toEqual({
      ok: false,
      reason: 'Точка C₁ лежит в плоскости основания A₁B₁C₁D₁: непонятно, по какую сторону от основания строить',
    });
  });

  it('is one step of history, carried along by the template edge, and selects the existing body when asked twice', () => {
    const initial = createInitialState();
    const scene = initial.scene;
    const request: BoxRequest = {
      shape: 'cube',
      base: quad(scene, ['A1', 'B1', 'C1', 'D1']),
      side: outwardSide(scene, resolveScene(scene), quad(scene, ['A1', 'B1', 'C1', 'D1']))!,
    };
    const built = run(initial, { type: 'add-box', request });
    expect(built.scene.points).toHaveLength(scene.points.length + 4);
    expect(built.scene.polyhedra).toHaveLength(1);
    expect(built.created).toEqual({ kind: 'polyhedron', id: built.scene.polyhedra[0].id });
    expect(built.message?.text).toBe('Куб A₁B₁C₁D₁MNKP построен');
    // The edge of the template carries the body along: it is still a cube, twice as large.
    const resized = run(built, { type: 'set-template-param', key: 'a', value: '6' });
    expect(kindOf(resized.scene, built.scene.polyhedra[0].id)).toBe('cube');
    expect(positionOf(resized.scene, built.scene.points.at(-1)!.id)).toEqual([0, 6, 12]);
    // Undo takes the four points and the polyhedron away together.
    const undone = run(built, { type: 'undo' });
    expect(undone.scene.points).toHaveLength(scene.points.length);
    expect(undone.scene.polyhedra).toHaveLength(0);
    // Asked again, nothing is built twice.
    const again = run(built, { type: 'add-box', request });
    expect(again.scene).toBe(built.scene);
    expect(again.created).toEqual(built.created);
    expect(again.message?.text).toBe('Куб A₁B₁C₁D₁MNKP уже построен');
  });

  it('offers only a rectangle, and a square for a cube, by the exact positions of a face', () => {
    const box = templateScene('box', { a: '2', b: '3', c: '5' });
    const faces = facesOf(box);
    expect(faces.map((face) => baseShape(face.positions))).toEqual(faces.map(() => 'rectangle'));
    expect(baseShape(facesOf(templateScene('cube', { a: '4' }))[0].positions)).toBe('square');
    expect(baseShape(facesOf(templateScene('tetrahedron', { a: '4' }))[0].positions)).toBeNull();
  });

  it('builds a cube on four points of the rim of a cylinder at 45°, 135°, 225° and 315°, or refuses in words', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = state.scene.bodies[0].id;
    const rim: string[] = [];
    for (const angle of ['45', '135', '225', '315']) {
      state = run(state, { type: 'add-derived-point', def: { kind: 'rim-angle', bodyId, cap: 'base', angle } });
      rim.push(state.scene.points.at(-1)!.id);
    }
    const apex = state.scene.points.find((point) => point.role === 'vertex');
    const side = { point: apex?.id ?? rim[0], opposite: false };
    const plan = planBox(state.scene, resolveScene(state.scene), { shape: 'cube', base: rim as [string, string, string, string], side });
    // Either the body is built and is a cube, or the refusal is a sentence the teacher can read.
    if (plan.ok) expect(kindOf(plan.scene, plan.id)).toBe('cube');
    else expect(plan.reason).toMatch(/[а-яё]/i);
  });
});
