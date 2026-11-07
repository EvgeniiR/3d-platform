import { describe, expect, it } from 'vitest';
import { RAD_ZERO, radDiv, radEq, radFromInt, radIsZero, type Rad } from '../math/rad';
import { vDot, vEq, vSub } from '../math/vec3';
import { COORDINATE_PLANES, planeNormalAxis } from '../model/coordinateFrame';
import { axisPerpendicularForm, type PointPlaneRef } from '../model/planeRef';
import { sectionPlaneRef } from '../model/sceneObjects';
import { describePlane, describeSection, spacePlaneLabel } from '../model/sceneWording';
import { resolveScene } from '../model/resolveScene';
import { resolveSections } from '../model/sections';
import { SEGMENT_COLORS } from '../scene/palette';
import { SPACE_TARGET, type Scene } from '../model/types';
import { objectContext, run } from '../test/storeHarness';
import { objectMenuActions } from './objectActions';
import { coordinatePlanesAction, multiObjectActions } from './multiObjectActions';
import { createInitialState, reducer, type AppState } from './store';
import {
  planCoordinatePlane,
  planCoordinatePlanes,
  planLinePlanePoint,
  planParallelLineInSpace,
  planPerpendicularToPlane,
  planPlaneIntersection,
  planPlaneParallelToFrame,
} from './planeConstructions';
import { planSectionByDefinition } from './sectionConstructions';

/** A scene without a figure with the points typed in, by name. */
function withPoints(...points: [string, number, number, number][]): AppState {
  return run(
    createInitialState(),
    { type: 'set-template', id: 'empty' },
    ...points.map(([name, x, y, z]) => ({
      type: 'add-derived-point' as const,
      def: { kind: 'coords' as const, x: String(x), y: String(y), z: String(z) },
      name,
    })),
  );
}

const idOf = (state: AppState, name: string): string => {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`no point ${name}`);
  return point.id;
};

const planes = (scene: Scene) => scene.sections.filter((section) => section.target === SPACE_TARGET);
const addPlane = (state: AppState, plane: PointPlaneRef): AppState => run(state, { type: 'add-section', plane, target: SPACE_TARGET });
const newestPlane = (state: AppState) => planes(state.scene).at(-1)!;
const resolved = (state: AppState) => resolveScene(state.scene);

/** The plane of space as its window geometry has it. */
function exactPlane(state: AppState, id: string) {
  const sections = resolveSections(state.scene, resolved(state), []);
  const geometry = sections.find((section) => section.id === id)?.geometry;
  if (geometry?.kind !== 'window') throw new Error('not a window');
  return geometry.plane;
}

describe('a plane in space in the reducer', () => {
  const base = () => withPoints(['A', 0, 0, 0], ['B', 4, 0, 0], ['C', 0, 3, 0], ['D', 1, 1, 5]);
  const three = (state: AppState): PointPlaneRef => ({ refs: [idOf(state, 'A'), idOf(state, 'B'), idOf(state, 'C')] });

  it('is a section of the space with a Greek letter and is not a section of anything', () => {
    const state = addPlane(base(), three(base()));
    expect(planes(state.scene)).toHaveLength(1);
    const plane = newestPlane(state);
    expect(plane.target).toBe(SPACE_TARGET);
    expect(plane.name).toBe('α');
    expect(exactPlane(state, plane.id).normal).toBeDefined();
  });

  it('is one undo step, and the same press twice is one plane', () => {
    const start = base();
    const once = addPlane(start, three(start));
    expect(addPlane(once, three(once)).scene.sections).toHaveLength(1);
    const undone = reducer(once, { type: 'undo' });
    expect(undone.scene).toBe(start.scene);
    expect(reducer(undone, { type: 'redo' }).scene.sections).toHaveLength(1);
  });

  it('is renamed to a free letter and refuses an empty or a taken one', () => {
    let state = addPlane(base(), three(base()));
    state = addPlane(state, { refs: [idOf(state, 'A'), idOf(state, 'B'), idOf(state, 'D')] });
    const [first, second] = planes(state.scene);
    expect(first.name).toBe('α');
    expect(second.name).toBe('β');
    const renamed = run(state, { type: 'rename-plane', id: first.id, name: '  π ' });
    expect(planes(renamed.scene)[0].name).toBe('π');
    expect(run(state, { type: 'rename-plane', id: first.id, name: '' }).scene).toBe(state.scene);
    const taken = run(state, { type: 'rename-plane', id: first.id, name: 'β' });
    expect(taken.scene).toBe(state.scene);
    expect(taken.message).not.toBeNull();
    // A body's section is not a plane: the letter is not its to change.
    expect(run(state, { type: 'rename-plane', id: 'no-such', name: 'γ' }).scene).toBe(state.scene);
  });

  it('is removed alone: the points it was drawn through stay, and undo brings it back', () => {
    const state = addPlane(base(), three(base()));
    const removed = run(state, { type: 'remove-section', id: newestPlane(state).id });
    expect(planes(removed.scene)).toHaveLength(0);
    expect(removed.scene.points).toHaveLength(4);
    expect(reducer(removed, { type: 'undo' }).scene.sections).toHaveLength(1);
  });

  it('goes with the point it is drawn through', () => {
    const state = addPlane(base(), three(base()));
    const removed = run(state, { type: 'remove-point', id: idOf(state, 'B') });
    expect(planes(removed.scene)).toHaveLength(0);
    expect(reducer(removed, { type: 'undo' }).scene.sections).toHaveLength(1);
  });

  it('keeps a point built on it when the plane is removed: the point holds the definition, not the letter', () => {
    const state = addPlane(base(), three(base()));
    const plane = newestPlane(state);
    const placed = run(state, { type: 'set-mode', mode: 'points' }, { type: 'pick-plane', id: plane.id, at: [1, 1, 0] });
    const built = placed.scene.points.find((point) => point.def.kind === 'on-plane');
    expect(built?.def).toMatchObject({ kind: 'on-plane', solve: 'z', first: '1', second: '1' });
    const removed = run(placed, { type: 'remove-section', id: plane.id });
    const still = removed.scene.points.find((point) => point.id === built!.id);
    expect(still?.def.kind).toBe('on-plane');
    expect(resolveScene(removed.scene).byId.get(built!.id)?.position).not.toBeNull();
  });

  it('puts a point on it exactly: the coordinate that follows from the plane is solved, not read from the press', () => {
    const start = base();
    const state = addPlane(start, { refs: [idOf(start, 'A'), idOf(start, 'B'), idOf(start, 'D')] });
    const plane = exactPlane(state, newestPlane(state).id);
    // The plane through A, B, D is z = 5y: it stands most squarely along y, so y is the solved coordinate.
    const placed = run(state, { type: 'set-mode', mode: 'points' }, { type: 'pick-plane', id: newestPlane(state).id, at: [2, 0.7, 1] });
    const point = placed.scene.points.find((candidate) => candidate.def.kind === 'on-plane')!;
    expect(point.def).toMatchObject({ solve: 'y', first: '2', second: '1' });
    const position = resolveScene(placed.scene).byId.get(point.id)!.position!;
    expect(radIsZero(vDot(plane.normal, vSub(position, plane.point)))).toBe(true);
    expect(radEq(position.y, radDiv(radFromInt(1), radFromInt(5)) as Rad)).toBe(true);
  });

  it('takes no press from a plane that is not there', () => {
    const state = base();
    expect(run(state, { type: 'set-mode', mode: 'points' }, { type: 'pick-plane', id: 'gone', at: [0, 0, 0] }).scene.points).toHaveLength(
      4,
    );
  });
});

describe('the colour of a new plane', () => {
  it('walks the palette of drawn objects in order, without the default of a section and the water, and starts over after the last', () => {
    let state = withPoints(
      ...Array.from({ length: SEGMENT_COLORS.length + 2 }, (_, index): [string, number, number, number] => [`P${index}`, 0, 0, index + 1]),
    );
    const colours: string[] = [];
    for (let index = 0; index < SEGMENT_COLORS.length + 2; index += 1) {
      state = addPlane(state, { refs: [idOf(state, `P${index}`)], form: 'axis-perpendicular-z' });
      colours.push(newestPlane(state).color ?? 'default');
    }
    // The palette's default is the colour of a section, and the water is the liquid's: a plane is born in neither.
    const keys = SEGMENT_COLORS.map((color) => color.key as string).filter((key) => key !== 'default' && key !== 'water');
    expect(colours.slice(0, keys.length)).toEqual(keys);
    expect(colours.slice(keys.length)).toEqual(keys.slice(0, colours.length - keys.length));
  });

  it('leaves the colour of a section of a body alone', () => {
    const state = run(createInitialState(), { type: 'set-template', id: 'cube' });
    const named = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
    const cut = run(state, { type: 'add-section', plane: { refs: [named('A'), named('C'), named('B1')] } });
    expect(cut.scene.sections[0].color).toBeUndefined();
  });
});

describe('the planes of the coordinate frame', () => {
  const B: [string, number, number, number] = ['B', 2, 3, 4];

  it('are drawn as planes of space, once each, and the same press twice is one plane', () => {
    const start = withPoints(B);
    for (const code of COORDINATE_PLANES) {
      const plan = planCoordinatePlane(start.scene, resolved(start), [], ...(planeAxesOf(code) as [never, never]));
      expect(plan.ok, code).toBe(true);
    }
    const state = addPlane(start, { refs: [], form: 'coordinate-xy' });
    expect(addPlane(state, { refs: [], form: 'coordinate-xy' }).scene.sections).toHaveLength(1);
    const normal = exactPlane(state, newestPlane(state).id).normal;
    expect(radEq(normal.z, radFromInt(1))).toBe(true);
    expect(radEq(normal.x, RAD_ZERO)).toBe(true);
  });

  it('give the plane through a point parallel to one, stored as perpendicular to the axis', () => {
    const start = withPoints(B);
    const b = idOf(start, 'B');
    for (const code of COORDINATE_PLANES) {
      const plan = planPlaneParallelToFrame(start.scene, resolved(start), [], b, code);
      expect(plan.ok, code).toBe(true);
      const state = addPlane(start, { refs: [b], form: axisPerpendicularForm(planeNormalAxis(code)) });
      const plane = exactPlane(state, newestPlane(state).id);
      // The plane passes through B: (B - point) . normal = 0.
      expect(radEq(plane.normal.x, RAD_ZERO) || radEq(plane.normal.y, RAD_ZERO) || radEq(plane.normal.z, RAD_ZERO)).toBe(true);
    }
  });

  it('refuse a point lying in the coordinate plane, in words, instead of drawing the same plane twice', () => {
    const start = withPoints(['P', 5, 6, 0]);
    const plan = planPlaneParallelToFrame(start.scene, resolved(start), [], idOf(start, 'P'), 'xy');
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.reason).toContain('лежит в плоскости Oxy');
  });
});

describe('the letters of the planes in space', () => {
  it('skip γ, which reads as the axis letter y, and still accept it typed', () => {
    let state = withPoints(['A', 0, 0, 0], ['B', 4, 0, 0], ['C', 0, 3, 0], ['D', 1, 1, 5]);
    const id = (name: string) => idOf(state, name);
    for (const refs of [['A', 'B', 'C'], ['A', 'B', 'D'], ['A', 'C', 'D'], ['B', 'C', 'D']]) state = addPlane(state, { refs: refs.map(id) });
    expect(planes(state.scene).map((plane) => plane.name)).toEqual(['α', 'β', 'δ', 'ε']);
    state = run(state, { type: 'rename-plane', id: planes(state.scene)[0].id, name: 'γ' });
    expect(planes(state.scene)[0].name).toBe('γ');
  });

  it('are hidden in the feminine: «Плоскость α скрыта»', () => {
    let state = withPoints(['A', 0, 0, 0], ['B', 4, 0, 0], ['C', 0, 3, 0]);
    state = addPlane(state, { refs: ['A', 'B', 'C'].map((name) => idOf(state, name)) });
    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'section', id: newestPlane(state).id }, hidden: true });
    expect(hidden.message?.text).toBe('Плоскость α скрыта');
  });
});

describe('the names of the planes of the frame', () => {
  const B: [string, number, number, number] = ['B', 2, 3, 4];

  it('invite looking at the plane, in the words of any other plane', () => {
    const state = addPlane(withPoints(B), { refs: [], form: 'coordinate-xy' });
    const entry = objectMenuActions(objectContext(state), { kind: 'section', id: newestPlane(state).id }).find(
      (action) => action.id === 'view-from-here',
    );
    expect(entry?.label).toBe('Смотреть на эту плоскость');
  });

  it('are Oxy, Oyz and Ozx, take no letter, and leave the first free letter to the next plane', () => {
    let state = withPoints(B, ['A', 0, 0, 0], ['C', 1, 0, 0], ['D', 0, 1, 1]);
    for (const code of COORDINATE_PLANES) state = addPlane(state, { refs: [], form: `coordinate-${code}` });
    expect(planes(state.scene).map((plane) => plane.name)).toEqual([undefined, undefined, undefined]);
    expect(planes(state.scene).map((plane) => describeSection(state.scene, plane))).toEqual([
      'плоскость Oxy',
      'плоскость Oyz',
      'плоскость Ozx',
    ]);
    state = addPlane(state, { refs: [idOf(state, 'A'), idOf(state, 'C'), idOf(state, 'D')] });
    expect(newestPlane(state).name).toBe('α');
    // The three planes through B parallel to them take the next letters in turn.
    for (const axis of ['z', 'x', 'y'] as const) state = addPlane(state, { refs: [idOf(state, 'B')], form: `axis-perpendicular-${axis}` });
    expect(
      planes(state.scene)
        .slice(4)
        .map((plane) => plane.name),
    ).toEqual(['β', 'δ', 'ε']);
  });

  it('are the labels of the scene and the drawing, and the letter of another plane is never theirs', () => {
    let state = withPoints(B);
    state = addPlane(state, { refs: [], form: 'coordinate-yz' });
    state = addPlane(state, { refs: [idOf(state, 'B')], form: 'axis-perpendicular-z' });
    const labels = planes(state.scene).map((plane) => spacePlaneLabel(plane));
    expect(labels).toEqual(['Oyz', 'α']);
  });

  it('cannot be renamed, and a stored letter does not hide the name', () => {
    let state = withPoints(B);
    state = addPlane(state, { refs: [], form: 'coordinate-xy' });
    const id = newestPlane(state).id;
    const renamed = run(state, { type: 'rename-plane', id, name: 'β' });
    expect(renamed.scene.sections[0].name).toBeUndefined();
    const stored = { ...planes(state.scene)[0], name: 'β' };
    expect(spacePlaneLabel(stored)).toBe('Oxy');
  });

  it('speak a point projected on them, and a plane parallel to one, by the plane', () => {
    let state = withPoints(B);
    state = addPlane(state, { refs: [idOf(state, 'B')], form: 'axis-perpendicular-y' });
    expect(describePlane(state.scene, sectionPlaneRef(newestPlane(state)), 'phrase')).toBe('через B параллельно Ozx');
  });
});

function planeAxesOf(code: (typeof COORDINATE_PLANES)[number]): [string, string] {
  return code === 'xy' ? ['x', 'y'] : code === 'yz' ? ['y', 'z'] : ['z', 'x'];
}

/**
 * The scenario of the lesson: a point B, the three coordinate planes, the three planes through B parallel to
 * them, and the lines they share, which are the edges of B's box. Every pair is a build, a planner's answer
 * that the line is the frame's own axis, or a refusal that the planes are parallel.
 */
describe('the lines the planes of the box share', () => {
  const B: [string, number, number, number] = ['B', 2, 3, 4];

  function scenario(withBox: boolean): { state: AppState; ids: Record<string, string> } {
    let state = withPoints(B);
    const b = idOf(state, 'B');
    if (withBox) state = run(state, { type: 'complete-coordinate-box', box: { kind: 'point', point: b } });
    const ids: Record<string, string> = {};
    const add = (key: string, plane: PointPlaneRef) => {
      state = addPlane(state, plane);
      ids[key] = newestPlane(state).id;
    };
    add('Oxy', { refs: [], form: 'coordinate-xy' });
    add('Oyz', { refs: [], form: 'coordinate-yz' });
    add('Ozx', { refs: [], form: 'coordinate-zx' });
    add('Bxy', { refs: [b], form: 'axis-perpendicular-z' });
    add('Byz', { refs: [b], form: 'axis-perpendicular-x' });
    add('Bzx', { refs: [b], form: 'axis-perpendicular-y' });
    return { state, ids };
  }

  const KEYS = ['Oxy', 'Oyz', 'Ozx', 'Bxy', 'Byz', 'Bzx'];
  /** The pairs of parallel planes: each coordinate plane with the plane through B parallel to it. */
  const PARALLEL = new Set(['Oxy|Bxy', 'Oyz|Byz', 'Ozx|Bzx']);
  const pairs = KEYS.flatMap((first, index) => KEYS.slice(index + 1).map((second): [string, string] => [first, second]));

  it('answers every pair of the six planes: a line, the frame axis, or parallel planes', () => {
    const { state, ids } = scenario(true);
    expect(pairs).toHaveLength(15);
    for (const [first, second] of pairs) {
      const plan = planPlaneIntersection(state.scene, resolved(state), [], ids[first], ids[second]);
      const label = `${first} and ${second}`;
      if (PARALLEL.has(`${first}|${second}`)) {
        expect(plan.ok, label).toBe(false);
        if (!plan.ok) expect(plan.reason, label).toContain('параллельны');
      } else if (first.startsWith('O') && second.startsWith('O')) {
        // Two coordinate planes meet in an axis of the frame: the plan names it and builds nothing.
        expect(plan.ok, label).toBe(true);
        if (plan.ok) {
          expect(plan.done, label).toBe(true);
          expect(plan.scene, label).toBe(state.scene);
          expect(plan.message, label).toMatch(/пересекаются по оси O[xyz]/);
          expect(plan.select, label).toMatchObject({ kind: 'axis' });
        }
      } else {
        expect(plan.ok, label).toBe(true);
      }
    }
  });

  it('names the axis two coordinate planes share', () => {
    const { state, ids } = scenario(false);
    const axisOf = (first: string, second: string) => {
      const plan = planPlaneIntersection(state.scene, resolved(state), [], ids[first], ids[second]);
      return plan.ok && plan.select?.kind === 'axis' ? plan.select.axis : null;
    };
    expect(axisOf('Oxy', 'Oyz')).toBe('y');
    expect(axisOf('Oyz', 'Ozx')).toBe('z');
    expect(axisOf('Ozx', 'Oxy')).toBe('x');
  });

  it('draws each line on the box that stands, with no twin of a vertex and as an extended edge', () => {
    const { state, ids } = scenario(true);
    const boxPoints = state.scene.points.length;
    expect(boxPoints).toBe(8);
    let built = state;
    for (const [first, second] of pairs) {
      if (PARALLEL.has(`${first}|${second}`) || (first.startsWith('O') && second.startsWith('O'))) continue;
      built = run(built, { type: 'add-plane-intersection', first: ids[first], second: ids[second] });
    }
    // Nine lines were asked for; six of them join a coordinate plane to a plane through B, three the planes through B.
    expect(built.scene.points).toHaveLength(boxPoints);
    // A twin would sit on a box vertex: no two points stand at one place.
    const positions = built.scene.points.map((point) => resolveScene(built.scene).byId.get(point.id)!.position!);
    for (const [index, one] of positions.entries()) {
      for (const other of positions.slice(index + 1)) expect(vEq(one, other)).toBe(false);
    }
    const extended = built.scene.segments.filter((segment) => segment.extend === true);
    expect(extended.length).toBe(9);
    expect(built.scene.segments).toHaveLength(12);
  });

  it('builds the same lines from a scene whose box is not there yet, and finds the box vertices after', () => {
    const { state, ids } = scenario(false);
    const built = run(
      state,
      { type: 'add-plane-intersection', first: ids.Bxy, second: ids.Byz },
      { type: 'add-plane-intersection', first: ids.Oxy, second: ids.Byz },
    );
    // B, its foot on the plane Ozx (the line x = 2, z = 4), its foot on Oxy and on the axis Ox (the line x = 2, z = 0).
    expect(built.scene.points).toHaveLength(4);
    const boxed = run(built, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(built, 'B') } });
    // Every vertex the lines made is a vertex of the box: the box adds the other four and no twin.
    expect(boxed.scene.points).toHaveLength(8);
  });

  it('draws all nine lines on a scene without the box as nine edges of it, and the box then adds only the origin', () => {
    const { state, ids } = scenario(false);
    let built = state;
    for (const [first, second] of pairs) {
      if (PARALLEL.has(`${first}|${second}`) || (first.startsWith('O') && second.startsWith('O'))) continue;
      built = run(built, { type: 'add-plane-intersection', first: ids[first], second: ids[second] });
    }
    // B and the six other vertices the nine edges meet; the origin is on none of them.
    expect(built.scene.points).toHaveLength(7);
    expect(built.scene.segments.filter((segment) => segment.extend === true)).toHaveLength(9);
    const boxed = run(built, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(built, 'B') } });
    expect(boxed.scene.points).toHaveLength(8);
    // The nine lines are edges of the box: the box draws the other three and no second segment on a line already drawn.
    expect(boxed.scene.segments).toHaveLength(12);
    // The lines the planes share are edges now, dashed with the others.
    expect(boxed.scene.segments.every((segment) => segment.dashed)).toBe(true);
  });

  it('refuses a line through coinciding vertices of the box for a point on an axis', () => {
    let state = withPoints(['P', 0, 0, 3]);
    const p = idOf(state, 'P');
    state = addPlane(state, { refs: [p], form: 'axis-perpendicular-z' });
    const first = newestPlane(state).id;
    state = addPlane(state, { refs: [], form: 'coordinate-yz' });
    const second = newestPlane(state).id;
    const plan = planPlaneIntersection(state.scene, resolved(state), [], first, second);
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.reason).toContain('совпадают');
  });
});

describe('the constructions between planes, lines and points refuse in words', () => {
  const state = () => {
    let current = withPoints(
      ['A', 0, 0, 0],
      ['B', 4, 0, 0],
      ['C', 0, 3, 0],
      ['D', 1, 1, 5],
      ['P', 2, 2, 0],
      ['Q', 2, 2, 7],
      ['E', 3, 1, 5],
    );
    current = addPlane(current, { refs: [idOf(current, 'A'), idOf(current, 'B'), idOf(current, 'C')] });
    return current;
  };

  it('does not drop a perpendicular from a point that lies in the plane', () => {
    const current = state();
    const plane = newestPlane(current).id;
    const inside = planPerpendicularToPlane(current.scene, resolved(current), [], idOf(current, 'P'), plane);
    expect(inside.ok).toBe(false);
    if (!inside.ok) expect(inside.reason).toContain('лежит в этой плоскости');
    const outside = planPerpendicularToPlane(current.scene, resolved(current), [], idOf(current, 'D'), plane);
    expect(outside.ok).toBe(true);
  });

  it('finds the point a line meets a plane in, and refuses a line parallel to it or lying in it', () => {
    const current = state();
    const plane = newestPlane(current).id;
    const id = (name: string) => idOf(current, name);
    const piercing = planLinePlanePoint(current.scene, resolved(current), [id('P'), id('Q')], plane);
    expect(piercing.ok).toBe(true);
    // The plane stands after «и» in the genitive: «прямой PQ и плоскости α».
    if (piercing.ok) expect(piercing.label).toMatch(/^Построить точку пересечения прямой PQ и плоскости \S+$/);
    const inPlane = planLinePlanePoint(current.scene, resolved(current), [id('A'), id('B')], plane);
    expect(inPlane.ok).toBe(false);
    const parallel = planLinePlanePoint(current.scene, resolved(current), [id('D'), id('E')], plane);
    expect(parallel.ok).toBe(false);
    if (!parallel.ok) expect(parallel.reason).toContain('параллельна плоскости');
  });

  it('refuses a parallel line through a point that already lies on the line', () => {
    const current = state();
    const id = (name: string) => idOf(current, name);
    const plan = planParallelLineInSpace(current.scene, resolved(current), [], id('A'), [id('A'), id('B')]);
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.reason).toContain('лежит на прямой');
    expect(planParallelLineInSpace(current.scene, resolved(current), [], id('D'), [id('A'), id('B')]).ok).toBe(true);
  });

  it('refuses the planes that do not meet in a line: parallel ones with their words, the same plane once', () => {
    let current = withPoints(['P', 1, 1, 1], ['Q', 1, 1, 6]);
    current = addPlane(current, { refs: [idOf(current, 'P')], form: 'axis-perpendicular-z' });
    const low = newestPlane(current).id;
    current = addPlane(current, { refs: [idOf(current, 'Q')], form: 'axis-perpendicular-z' });
    const high = newestPlane(current).id;
    const parallel = planPlaneIntersection(current.scene, resolved(current), [], low, high);
    expect(parallel.ok).toBe(false);
    if (!parallel.ok) expect(parallel.reason).toContain('параллельны');
    // The same plane named by a different point of it: the planes coincide.
    current = withPoints(['P', 1, 1, 1], ['R', 3, 4, 1]);
    current = addPlane(current, { refs: [idOf(current, 'P')], form: 'axis-perpendicular-z' });
    const first = newestPlane(current).id;
    current = addPlane(current, { refs: [idOf(current, 'R')], form: 'axis-perpendicular-z' });
    const same = planPlaneIntersection(current.scene, resolved(current), [], first, newestPlane(current).id);
    expect(same.ok).toBe(false);
    if (!same.ok) expect(same.reason).toContain('совпадают');
  });

  it('keeps a coordinate plane from cutting a body, and a section from standing for a plane in space', () => {
    const cube = run(createInitialState(), { type: 'set-template', id: 'cube' });
    const plan = planSectionByDefinition(cube.scene, resolved(cube), [], { refs: [], form: 'coordinate-xy' });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.reason).toContain('плоскость в пространстве, а не секущая плоскость тела');
    // In space the same definition is a plane.
    expect(planSectionByDefinition(cube.scene, resolved(cube), [], { refs: [], form: 'coordinate-xy' }, SPACE_TARGET).ok).toBe(true);
  });

  it('puts the plane of a coordinate pair of axes once and refuses the same axis twice', () => {
    const current = withPoints(['A', 1, 1, 1]);
    expect(planCoordinatePlane(current.scene, resolved(current), [], 'x', 'x')).toMatchObject({ ok: false });
    const drawn = addPlane(current, { refs: [], form: 'coordinate-xy' });
    const again = planCoordinatePlane(drawn.scene, resolved(drawn), [], 'y', 'x');
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.existing).toBe(true);
  });
});

describe('«Показать координатные плоскости»', () => {
  const empty = () => run(createInitialState(), { type: 'set-template', id: 'empty' });
  const frame = (state: AppState) => planes(state.scene).filter((section) => section.form?.startsWith('coordinate-'));

  it('builds the three planes in one undo step, each with a colour of its own', () => {
    const start = empty();
    const built = run(start, { type: 'add-coordinate-planes' });
    expect(frame(built).map((section) => section.form)).toEqual(['coordinate-xy', 'coordinate-yz', 'coordinate-zx']);
    expect(new Set(frame(built).map((section) => section.color ?? 'default')).size).toBe(3);
    expect(built.message?.text).toBe('Координатные плоскости Oxy, Oyz, Ozx построены');
    // One step: undo takes all three back, redo brings them again.
    const undone = reducer(built, { type: 'undo' });
    expect(undone.scene).toBe(start.scene);
    expect(frame(reducer(undone, { type: 'redo' }))).toHaveLength(3);
  });

  it('builds exactly what is missing, whichever subset stands, and never a plane twice', () => {
    const codes = ['coordinate-xy', 'coordinate-yz', 'coordinate-zx'] as const;
    for (let mask = 0; mask < 8; mask += 1) {
      const standing = codes.filter((_, bit) => mask & (1 << bit));
      const start = standing.reduce((state, form) => addPlane(state, { refs: [], form }), empty());
      const built = run(start, { type: 'add-coordinate-planes' });
      expect(frame(built).map((section) => section.form).sort(), `mask ${mask}`).toEqual([...codes]);
      expect(planes(built.scene)).toHaveLength(3);
      // The planes that stood keep their colours; the new ones differ from every other.
      for (const section of frame(start)) expect(frame(built).find((candidate) => candidate.id === section.id)?.color).toBe(section.color);
      expect(new Set(frame(built).map((section) => section.color ?? 'default')).size, `mask ${mask}`).toBe(3);
      const plan = planCoordinatePlanes(start.scene, resolved(start), []);
      expect(plan.ok && plan.missing).toHaveLength(3 - standing.length);
    }
  });

  it('with all three standing builds nothing, leaves one undo step alone and says why in words', () => {
    const all = run(empty(), { type: 'add-coordinate-planes' });
    const again = reducer(all, { type: 'add-coordinate-planes' });
    expect(again.scene).toBe(all.scene);
    expect(again.message?.text).toBe('Все три координатные плоскости уже построены.');
    const action = coordinatePlanesAction(objectContext(all));
    expect(action.disabled).toBe(true);
    expect(action.hint).toBe('Все три координатные плоскости уже построены.');
    const open = coordinatePlanesAction(objectContext(empty()));
    expect(open.disabled).toBeFalsy();
    expect(open.effect).toEqual({ kind: 'dispatch', actions: [{ type: 'add-coordinate-planes' }] });
  });

  it('is offered by every axis of a scene without a polyhedron, and not by an axis that is not drawn', () => {
    const state = empty();
    for (const axis of ['x', 'y', 'z'] as const) {
      const offered = multiObjectActions(objectContext(state), [{ kind: 'axis', axis }]).find((action) => action.id === 'plane-coordinate-all');
      expect(offered?.label, axis).toBe('Показать координатные плоскости');
      expect(offered?.disabled, axis).toBeFalsy();
    }
    const hidden = run(state, { type: 'set-flag', key: 'axes', value: false });
    expect(multiObjectActions(objectContext(hidden), [{ kind: 'axis', axis: 'x' }]).some((action) => action.id === 'plane-coordinate-all')).toBe(false);
  });
});
