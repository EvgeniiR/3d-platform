import { afterEach, describe, expect, it, vi } from 'vitest';
import { radFromRat, radSqrtRat, radSub } from '../math/rad';
import { rat, ratEq, type Rat } from '../math/rational';
import { unitScale } from '../math/dimension';
import { radToPlain } from '../math/format';
import { vDot, vEq } from '../math/vec3';
import { addPoint } from '../model/sceneObjects';
import { topologyEdgeKeys } from '../model/figure';
import { resolveSections, type SectionPolygonGeometry } from '../model/sections';
import { resolveScene } from '../model/resolveScene';
import { describeDefinition, describeSection } from '../model/sceneWording';
import { objectActions } from './objectActions';
import { sectionCorners, sectionOfTaskField, sectionPartsState, taskFieldOfSection } from './sectionConstructions';
import { nearestStop, planSectionShift, shiftStops, stepShift } from './sectionShift';
import { canUndo, createInitialState, SHIFTED_SECTION_TASK, type AppState } from './store';
import { facesOf } from '../test/scenes';
import { run } from '../test/storeHarness';

const text = (stops: readonly Rat[]): string[] => stops.map((stop) => (stop.d === 1n ? `${stop.n}` : `${stop.n}/${stop.d}`));

/** The cube with edge 4 and its cut BDA₁ — the classic lesson on the shapes of a section. */
function cubeCut(): { state: AppState; id: string } {
  const state = run(createInitialState(), { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } });
  return { state, id: state.scene.sections[0].id };
}

function polygonOf(state: AppState, id: string): SectionPolygonGeometry {
  const resolved = resolveScene(state.scene);
  const found = resolveSections(state.scene, resolved, facesOf(state.scene)).find((item) => item.id === id);
  if (found?.geometry?.kind !== 'polygon') throw new Error(found?.error ?? 'no polygon');
  return found.geometry;
}

const shiftOf = (state: AppState, id: string): string | undefined => state.scene.sections.find((section) => section.id === id)?.shift;

afterEach(() => {
  vi.useRealTimers();
});

describe('the stops the slider offers', () => {
  it('steps by 1/48 of the body, with 0 and both rational ends among the stops', () => {
    const stops = shiftStops({ min: radFromRat(rat(-1, 3)), max: radFromRat(rat(2, 3)) });
    expect(stops).toHaveLength(49);
    expect(text([stops[0], stops[16], stops[48]])).toEqual(['-1/3', '0', '2/3']);
  });

  it('adds an exact end that falls between two steps, so the plane can reach the contact', () => {
    const stops = shiftStops({ min: radFromRat(rat(-4, 7)), max: radFromRat(rat(3, 7)) });
    expect(text(stops.slice(0, 2))).toEqual(['-4/7', '-9/16']);
    expect(text(stops.slice(-2))).toEqual(['5/12', '3/7']);
    expect(stops.some((stop) => stop.n === 0n)).toBe(true);
  });

  it('keeps to the grid where an end is irrational: no stored share could name it', () => {
    const quarter = radSqrtRat(rat(1, 8)); // √2/4
    const stops = shiftStops({ min: radSub(radFromRat(rat(0)), quarter), max: radSub(radFromRat(rat(1)), quarter) });
    expect(stops.every((stop) => stop.d === 48n || 48n % stop.d === 0n)).toBe(true);
    expect(text([stops[0], stops[stops.length - 1]])).toEqual(['-1/3', '31/48']);
  });

  it('steps to the next stop past a share, and shows the nearest one for a share off the grid', () => {
    const stops = shiftStops({ min: radFromRat(rat(-1, 3)), max: radFromRat(rat(2, 3)) });
    expect(text([stepShift(stops, rat(0), 1) as Rat, stepShift(stops, rat(0), -1) as Rat])).toEqual(['1/48', '-1/48']);
    expect(stepShift(stops, rat(2, 3), 1)).toBeNull();
    expect(stepShift(stops, rat(-1, 3), -1)).toBeNull();
    // A hand-written 1/7 stands between 6/48 and 7/48: it is shown at the nearer stop, and a
    // step from it goes to a stop rather than by a step's width off the grid.
    expect(text([stops[nearestStop(stops, rat(1, 7))]])).toEqual(['7/48']);
    expect(text([stepShift(stops, rat(1, 7), 1) as Rat, stepShift(stops, rat(1, 7), -1) as Rat])).toEqual(['7/48', '1/8']);
  });
});

describe('moving a section with the reducer', () => {
  it('keeps the section itself and writes one exact spelling of the share', () => {
    const { state, id } = cubeCut();
    const moved = run(state, { type: 'set-section-shift', id, shift: '8/48' });
    expect(moved.scene.sections).toHaveLength(1);
    expect(moved.scene.sections[0].id).toBe(id);
    expect(shiftOf(moved, id)).toBe('1/6');
    expect(polygonOf(moved, id).polygon).toHaveLength(6);
    // 0 is no field at all: the plane through the three points, as before any move.
    const back = run(moved, { type: 'set-section-shift', id, shift: '0' });
    expect('shift' in back.scene.sections[0]).toBe(false);
    // Text that is not a rational number changes nothing.
    expect(run(moved, { type: 'set-section-shift', id, shift: '√2' }).scene).toBe(moved.scene);
  });

  it('makes one slider gesture one undo step, however long it lasts', () => {
    vi.useFakeTimers();
    const { state, id } = cubeCut();
    const past = state.history.past.length;
    let moved = state;
    for (const share of ['1/48', '1/24', '1/16', '1/12', '5/48']) {
      moved = run(moved, { type: 'set-section-shift', id, shift: share, gesture: 'g1' });
      // A teacher who pauses mid-drag to talk is still in the same gesture.
      vi.advanceTimersByTime(2000);
    }
    expect(shiftOf(moved, id)).toBe('5/48');
    expect(moved.history.past.length).toBe(past + 1);
    const undone = run(moved, { type: 'undo' });
    expect(shiftOf(undone, id)).toBeUndefined();
    expect(undone.history.past.length).toBe(past);
  });

  it('keeps two gestures, and each press of a button, apart', () => {
    const { state, id } = cubeCut();
    const past = state.history.past.length;
    const moved = run(
      state,
      { type: 'set-section-shift', id, shift: '1/48', gesture: 'g1' },
      { type: 'set-section-shift', id, shift: '1/24', gesture: 'g1' },
      { type: 'set-section-shift', id, shift: '1/16', gesture: 'g2' },
      { type: 'set-section-shift', id, shift: '1/12' },
      { type: 'set-section-shift', id, shift: '5/48' },
    );
    expect(moved.history.past.length).toBe(past + 4);
    expect(shiftOf(run(moved, { type: 'undo' }), id)).toBe('1/12');
    expect(shiftOf(run(moved, { type: 'undo' }, { type: 'undo' }, { type: 'undo' }), id)).toBe('1/24');
  });

  it('leaves no undo step for a gesture that came back to where it started', () => {
    const { state, id } = cubeCut();
    const past = state.history.past.length;
    const wandered = run(
      state,
      { type: 'set-section-shift', id, shift: '1/48', gesture: 'g1' },
      { type: 'set-section-shift', id, shift: '1/24', gesture: 'g1' },
      { type: 'set-section-shift', id, shift: '0', gesture: 'g1' },
    );
    expect(shiftOf(wandered, id)).toBeUndefined();
    expect(wandered.history.past.length).toBe(past);
    // And the same gesture going on from there opens its step again.
    const onwards = run(wandered, { type: 'set-section-shift', id, shift: '1/48', gesture: 'g1' });
    expect(onwards.history.past.length).toBe(past + 1);
  });

  it('puts the plane back with “Reset” in one step', () => {
    const { state, id } = cubeCut();
    const moved = run(state, { type: 'set-section-shift', id, shift: '1/6', gesture: 'g1' });
    const back = run(moved, { type: 'set-section-shift', id, shift: '0' });
    expect(shiftOf(back, id)).toBeUndefined();
    expect(polygonOf(back, id).polygon).toHaveLength(3);
    expect(back.history.past.length).toBe(moved.history.past.length + 1);
    expect(shiftOf(run(back, { type: 'undo' }), id)).toBe('1/6');
  });

  it('does not throw away a prepared solution: the cut is the drawing, not the question', () => {
    const { state, id } = cubeCut();
    const task = run(state, { type: 'set-task-from-section', id }, { type: 'solve' });
    expect(task.solved).toBe(true);
    const moved = run(task, { type: 'set-section-shift', id, shift: '1/6' });
    expect(moved.solved).toBe(true);
    expect(moved.solutionStale).toBe(false);
  });

  it('refuses to move a cut that has no parallel cuts to move through, but always puts one back', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    state = run(state, { type: 'add-axial-section', bodyId: state.scene.bodies[0].id });
    const id = state.scene.sections[0].id;
    expect(run(state, { type: 'set-section-shift', id, shift: '1/4' }).scene).toBe(state.scene);
    // A plane that stands moved all the same — from a file, say — can always come back.
    const moved = { ...state, scene: { ...state.scene, sections: [{ ...state.scene.sections[0], shift: '1/4' }] } };
    expect(shiftOf(run(moved, { type: 'set-section-shift', id, shift: '0' }), id)).toBeUndefined();
  });
});

describe('a moved section and its task', () => {
  it('is not the plane the task field names, until it comes back', () => {
    const { state, id } = cubeCut();
    const task = run(state, { type: 'set-task-from-section', id });
    expect(sectionOfTaskField(task.scene, task.taskKind, task.slots, 'plane')?.id).toBe(id);
    expect(taskFieldOfSection(task.scene, task.taskKind, task.slots, id)?.key).toBe('plane');

    const moved = run(task, { type: 'set-section-shift', id, shift: '1/6' });
    expect(sectionOfTaskField(moved.scene, moved.taskKind, moved.slots, 'plane')).toBeNull();
    expect(taskFieldOfSection(moved.scene, moved.taskKind, moved.slots, id)).toBeNull();

    const back = run(moved, { type: 'set-section-shift', id, shift: '0' });
    expect(sectionOfTaskField(back.scene, back.taskKind, back.slots, 'plane')?.id).toBe(id);
  });

  it('offers “Find the area of this section” only at 0, and says why not elsewhere', () => {
    const { state, id } = cubeCut();
    const moved = run(state, { type: 'set-section-shift', id, shift: '1/6' });
    const entry = objectActions({ state: moved, faces: facesOf(moved.scene), projectionBase: null }, { kind: 'section', id }).find(
      (action) => action.id === 'section-area-task',
    );
    expect(entry?.disabled).toBe(true);
    expect(entry?.hint).toBe(`${SHIFTED_SECTION_TASK}.`);
    // The reducer asks the same question, so a stale press cannot slip through.
    const pressed = run(moved, { type: 'set-task-from-section', id });
    expect(pressed.taskKind).toBe(moved.taskKind);
    expect(pressed.message?.text).toBe(SHIFTED_SECTION_TASK);

    const entryAtZero = objectActions({ state, faces: facesOf(state.scene), projectionBase: null }, { kind: 'section', id }).find(
      (action) => action.id === 'section-area-task',
    );
    expect(entryAtZero?.disabled).toBeFalsy();
  });

  it('meets the figure at both ends of the range as a contact: stated once, drawn, nothing to build', () => {
    const { state, id } = cubeCut();
    for (const [shift, vertex] of [
      ['-1/3', 'A'],
      ['2/3', 'C₁'],
    ] as const) {
      const moved = run(state, { type: 'set-section-shift', id, shift });
      const resolved = resolveScene(moved.scene);
      const found = resolveSections(moved.scene, resolved, facesOf(moved.scene)).find((item) => item.id === id)!;
      // An answer about the plane, not a fault of the object: no error, no polygon, the vertex itself.
      expect(found.error).toBeNull();
      expect(found.geometry).toBeNull();
      expect(found.contact?.text).toBe(`Плоскость касается многогранника в вершине ${vertex}`);
      const at = resolved.valid.find((point) => point.name === vertex.replace('₁', '1'))!.position;
      expect(found.contact?.points).toHaveLength(1);
      expect(vEq(found.contact!.points[0], at)).toBe(true);
      // No press repeats the sentence as the reason it cannot build corners that are not there.
      const actions = objectActions({ state: moved, faces: facesOf(moved.scene), projectionBase: null }, { kind: 'section', id });
      expect(actions.map((action) => action.id)).not.toContain('section-parts');
      expect(actions.map((action) => action.id)).not.toContain('section-polyhedra');
      expect(actions.some((action) => action.hint?.includes('касается'))).toBe(false);
    }
  });

  it('is named as parallel to its plane, not as the plane itself', () => {
    const { state, id } = cubeCut();
    expect(describeSection(state.scene, state.scene.sections[0])).toBe('сечение BDA₁');
    const moved = run(state, { type: 'set-section-shift', id, shift: '1/6' });
    expect(describeSection(moved.scene, moved.scene.sections[0])).toBe('сечение ∥ BDA₁');
  });
});

describe('the letters of a moved section', () => {
  it('builds the corners on the moved cut, and knows them for leftovers after the next move', () => {
    const { state, id } = cubeCut();
    const hexagon = run(state, { type: 'set-section-shift', id, shift: '1/6' });
    const built = run(hexagon, { type: 'add-section-parts', id });
    const corners = built.scene.points.filter((point) => point.def.kind === 'cross-plane');
    expect(corners).toHaveLength(6);
    expect(corners.every((point) => point.def.kind === 'cross-plane' && point.def.shift === '1/6')).toBe(true);
    // Every built corner lands on the polygon exactly, and the point says what it is.
    const resolved = resolveScene(built.scene);
    const polygon = polygonOf(built, id).polygon;
    for (const point of corners) {
      const at = resolved.byId.get(point.id)?.position;
      expect(polygon.some((corner) => at && vEq(corner, at))).toBe(true);
    }
    expect(describeDefinition(built.scene, topologyEdgeKeys(facesOf(built.scene)), corners[0].def)).toMatch(
      /^пересечение [A-D₁]+ с плоскостью, параллельной A₁BD$/,
    );
    expect(sectionPartsState(built.scene, resolved, facesOf(built.scene), id)).toMatchObject({ built: 6, total: 6, stale: 0 });

    // Moved again: the old corners stand where the cut was, and the section says so.
    const again = run(built, { type: 'set-section-shift', id, shift: '1/12' });
    const againResolved = resolveScene(again.scene);
    const state2 = sectionPartsState(again.scene, againResolved, facesOf(again.scene), id);
    expect(state2?.stale).toBeGreaterThan(0);
    expect(state2?.moved).toBe(true);
    // None of the old points is taken for a corner of the new cut, so the section draws
    // its own outline again instead of leaving it to lines that are no longer on it.
    const places = sectionCorners(again.scene, again.scene.sections[0], polygonOf(again, id), againResolved);
    expect(places.every((place) => place.pointId === null)).toBe(true);
    const rebuild = objectActions({ state: again, faces: facesOf(again.scene), projectionBase: null }, { kind: 'section', id }).find(
      (action) => action.id === 'rebuild-section-parts',
    );
    expect(rebuild?.hint).toMatch(/^Плоскость перенесена/);

    const rebuilt = run(again, { type: 'rebuild-section-parts', id });
    const now = rebuilt.scene.points.filter((point) => point.def.kind === 'cross-plane');
    expect(now).toHaveLength(6);
    expect(now.every((point) => point.def.kind === 'cross-plane' && point.def.shift === '1/12')).toBe(true);
    expect(sectionPartsState(rebuilt.scene, resolveScene(rebuilt.scene), facesOf(rebuilt.scene), id)?.stale).toBe(0);
  });

  it('gives the letters back to the vertices once the plane is put back', () => {
    const { state, id } = cubeCut();
    const built = run(state, { type: 'set-section-shift', id, shift: '1/6' }, { type: 'add-section-parts', id });
    const back = run(built, { type: 'set-section-shift', id, shift: '0' });
    expect(sectionPartsState(back.scene, resolveScene(back.scene), facesOf(back.scene), id)?.stale).toBeGreaterThan(0);
    const rebuilt = run(back, { type: 'rebuild-section-parts', id });
    // BDA₁ has its corners on vertices of the cube: nothing of the moved cut is left.
    expect(rebuilt.scene.points.filter((point) => point.def.kind === 'cross-plane')).toHaveLength(0);
  });

  it('builds the centre of a moved cut across a cylinder on the axis, at the height where the plane stands', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    state = run(state, { type: 'add-transverse-section', bodyId: state.scene.bodies[0].id });
    const id = state.scene.sections[0].id;
    const height = (built: AppState, pointId: string): string => {
      const position = resolveScene(built.scene).byId.get(pointId)?.position;
      return position ? radToPlain(position.z) : 'none';
    };
    const centreOf = (built: AppState) => built.scene.points.find((point) => point.def.kind === 'cross-plane');
    // The middle of the height 5 and a quarter of the body above it, then three quarters of it above the base.
    const moved = run(state, { type: 'set-section-shift', id, shift: '1/4' }, { type: 'add-section-center', id });
    const centre = centreOf(moved);
    expect(centre?.def.kind === 'cross-plane' ? centre.def.shift : undefined).toBe('1/4');
    expect(height(moved, centre?.id ?? '')).toBe('15/4');
    // The point is the section's own: moving the slider on moves it too.
    const further = run(moved, { type: 'set-section-shift', id, shift: '-1/2' });
    expect(height(further, centre?.id ?? '')).toBe('0');
  });

  it('asks a cut across a sphere to come back before its centre is built', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'sphere' });
    const sphere = state.scene.bodies[0];
    expect(sphere.kind).toBe('sphere');
    // Three points on the sphere of the template: its centre O and radius 3 are the defaults.
    let scene = state.scene;
    const ids: string[] = [];
    for (const [index, [x, y, z]] of [
      ['0', '3', '0'],
      ['0', '0', '3'],
      ['0', '-3', '0'],
    ].entries()) {
      const added = addPoint(scene, { name: 'PQR'[index], role: 'aux', def: { kind: 'coords', x, y, z } });
      scene = added.scene;
      ids.push(added.id);
    }
    state = run({ ...state, scene }, { type: 'add-section', plane: { refs: ids }, target: sphere.id });
    const id = state.scene.sections[0].id;
    const moved = run(state, { type: 'set-section-shift', id, shift: '1/4' });
    expect(shiftOf(moved, id)).toBe('1/4');
    const pressed = run(moved, { type: 'add-section-center', id });
    expect(pressed.scene.points).toHaveLength(moved.scene.points.length);
    expect(pressed.message?.text).toMatch(/верните её на место кнопкой «Вернуть»/);
  });
});

describe('what the inspector row says', () => {
  it('states how far the plane moved, exactly and with the unit', () => {
    const { state, id } = cubeCut();
    const moved = run(state, { type: 'set-scale', scale: unitScale('cm') }, { type: 'set-section-shift', id, shift: '1/6' });
    const resolved = resolveScene(moved.scene);
    const plan = planSectionShift(moved.scene, resolved, facesOf(moved.scene), moved.scene.sections[0], moved.scale);
    if (!plan.offered) throw new Error(plan.reason);
    // The cube's diagonal 4√3 is its width across BDA₁; a sixth of it is 2√3/3, written
    // the way every length on the platform is written.
    expect(plan.distance?.replace(/\u00a0/g, ' ')).toBe('(2√3/3) см ≈ 1,1547 см');
    expect(plan.stops).toHaveLength(49);
    expect(ratEq(plan.stops[plan.index], rat(1, 6))).toBe(true);
    expect(plan.shifted).toBe(true);

    const still = planSectionShift(state.scene, resolveScene(state.scene), facesOf(state.scene), state.scene.sections[0], state.scale);
    if (!still.offered) throw new Error(still.reason);
    expect(still.distance).toBeNull();
    expect(still.shifted).toBe(false);
    expect(ratEq(still.stops[still.index], rat(0))).toBe(true);
  });

  it('keeps the moved plane in the plane equation the row reports', () => {
    const { state, id } = cubeCut();
    const moved = run(state, { type: 'set-section-shift', id, shift: '1/6' });
    // x + y + z = 4 through BDA₁, moved by a sixth of the diagonal: x + y + z = 6.
    for (const corner of polygonOf(moved, id).polygon) {
      expect(vDot({ x: radFromRat(rat(1)), y: radFromRat(rat(1)), z: radFromRat(rat(1)) }, corner)).toEqual(radFromRat(rat(6)));
    }
    expect(canUndo(moved)).toBe(true);
  });
});
