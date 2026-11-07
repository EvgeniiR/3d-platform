import { describe, expect, it } from 'vitest';
import { radCmp, radDiv, radFromInt, radMul, radSub, type Rad } from '../math/rad';
import { resolveSections } from '../model/sections';
import { resolvedPolyhedraOf } from '../model/polyhedra';
import { planSectionShift } from './sectionShift';
import { parseExact } from '../math/parse';
import { radEq } from '../math/rad';
import { fillings } from '../model/liquidFill';
import { relationRows } from '../model/similarityMeasures';
import { PLAIN_SCALE } from '../math/dimension';
import { addPoint, withBody } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import { resolveBodies } from '../model/bodies';
import { computeFigure } from '../model/figure';
import { solve } from '../solve/solvers';
import { createInitialState, type AppState } from './store';
import { isLevelSection, levelSectionOf } from './liquidLevel';
import { polyhedronTitle } from './polyhedronConstructions';
import { describeBody } from '../model/sceneWording';
import { shiftedSectionReason } from './store';
import { run } from '../test/storeHarness';

const share = (state: AppState) => fillings(state.scene)[0]?.share;
const exact = (text: string) => parseExact(text) as NonNullable<ReturnType<typeof parseExact>>;

function template(id: string, ...params: [string, string][]): AppState {
  let state = run(createInitialState(), { type: 'set-template', id });
  for (const [key, value] of params) state = run(state, { type: 'set-template-param', key, value });
  return state;
}

const pourBody = (state: AppState): AppState => run(state, { type: 'pour-liquid', target: { kind: 'body', id: state.scene.bodies[0].id } });
const pourFigure = (state: AppState): AppState => run(state, { type: 'pour-liquid', target: { kind: 'figure' } });

describe('the liquid level in a cylinder', () => {
  it('pours a water cylinder to the middle, in one history step, and presses again to nothing', () => {
    const poured = pourBody(template('cylinder'));
    expect(poured.scene.bodies).toHaveLength(2);
    expect(poured.scene.bodies[1]).toMatchObject({ kind: 'cylinder', color: 'water' });
    expect(poured.scene.sections).toHaveLength(1);
    expect(radEq(share(poured)!, exact('1/2'))).toBe(true);
    expect(pourBody(poured).scene).toBe(poured.scene);
    expect(run(poured, { type: 'undo' }).scene.bodies).toHaveLength(1);
  });

  it('follows the slider: over every stop the water stands at that share of the height, exactly', () => {
    const poured = pourBody(template('cylinder'));
    const id = poured.scene.sections[0].id;
    let checked = 0;
    for (let k = -23; k <= 23; k += 1) {
      const moved = run(poured, { type: 'set-section-shift', id, shift: `${k}/48` });
      const found = fillings(moved.scene);
      expect(found, `${k}/48`).toHaveLength(1);
      expect(radEq(found[0].share, exact(`1/2 + (${k}/48)`)), `${k}/48`).toBe(true);
      checked += 1;
    }
    expect(checked).toBe(47);
  });

  it('writes the share behind the reveal rows of the water and of the vessel', () => {
    const poured = pourBody(template('cylinder'));
    for (const body of poured.scene.bodies) {
      const rows = relationRows(poured.scene, { kind: 'body', id: body.id }, PLAIN_SCALE);
      expect(rows.map((row) => row.value.split(' ')[0])).toEqual(['1/2']);
    }
  });

  it('refuses a cylinder whose axis is not vertical', () => {
    let state = template('cylinder');
    const [base, top] = [state.scene.points.find((point) => point.name === 'O')!, state.scene.points.find((point) => point.name === 'O1')!];
    expect(base && top).toBeTruthy();
    const tilted = {
      ...state.scene,
      points: state.scene.points.map((point) =>
        point.id === top.id ? { ...point, def: { kind: 'coords' as const, x: '3', y: '0', z: '4' } } : point,
      ),
    };
    state = { ...state, scene: tilted };
    const pressed = pourBody(state);
    expect(pressed.scene.bodies).toHaveLength(1);
    expect(pressed.message?.text).toMatch(/вертикальной осью/);
  });
});

describe('the liquid level in a cone', () => {
  it('pours a frustum when the apex is up: one minus the cube of what is left', () => {
    const poured = pourBody(template('cone', ['r', '3'], ['h', '6']));
    expect(poured.scene.bodies[1]).toMatchObject({ kind: 'frustum', color: 'water' });
    expect(radEq(share(poured)!, exact('7/8'))).toBe(true);
    const id = poured.scene.sections[0].id;
    for (const k of [-20, -12, -1, 5, 17]) {
      const moved = run(poured, { type: 'set-section-shift', id, shift: `${k}/48` });
      const left = `(1/2 - (${k}/48))`;
      expect(radEq(fillings(moved.scene)[0].share, exact(`1 - ${left}*${left}*${left}`)), `${k}/48`).toBe(true);
    }
  });

  it('pours the similar cone when the apex is down: the cube of the share of the height', () => {
    let state = createInitialState();
    let scene = state.scene;
    const top = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '6' } });
    const apex = addPoint(top.scene, { name: 'V', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    scene = withBody(apex.scene, { kind: 'cone', base: top.id, apex: apex.id, radius: { kind: 'expr', value: '3' } });
    state = { ...state, scene };
    const poured = run(state, { type: 'pour-liquid', target: { kind: 'body', id: scene.bodies[scene.bodies.length - 1].id } });
    const water = poured.scene.bodies[poured.scene.bodies.length - 1];
    expect(water).toMatchObject({ kind: 'cone', color: 'water' });
    expect(resolveBodies(poured.scene, resolveScene(poured.scene)).find((body) => body.id === water.id)?.geometry).not.toBeNull();
    expect(radEq(fillings(poured.scene)[0].share, exact('1/8'))).toBe(true);
  });
});

describe('the liquid level in a prism and a pyramid', () => {
  it('pours the part of a cube below the middle, and again at a new level without keeping the old water', () => {
    const poured = pourFigure(createInitialState());
    expect(poured.scene.polyhedra).toHaveLength(1);
    expect(poured.scene.polyhedra[0].color).toBe('water');
    expect(radEq(share(poured)!, exact('1/2'))).toBe(true);
    const id = poured.scene.sections[0].id;
    const moved = run(poured, { type: 'set-section-shift', id, shift: '-1/4' });
    const again = pourFigure(moved);
    const water = again.scene.polyhedra.filter((item) => item.color === 'water');
    expect(water).toHaveLength(1);
    expect(radEq(share(again)!, exact('1/4'))).toBe(true);
    expect(run(again, { type: 'undo' }).scene.polyhedra[0].id).toBe(poured.scene.polyhedra[0].id);
  });

  it('pours the frustum of a pyramid below the middle: seven eighths of the volume', () => {
    const poured = pourFigure(template('pyramid'));
    expect(poured.scene.polyhedra).toHaveLength(1);
    expect(radEq(share(poured)!, exact('7/8'))).toBe(true);
  });
});

describe('the solver', () => {
  it('reads the figure of a scene with a liquid level exactly as it reads the figure without one', () => {
    const answer = (state: AppState): string => {
      const faces = computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => face.positions);
      const result = solve('solid-volume', { slots: { body: [] }, faces });
      return result.ok ? result.solution.answerTex : result.error;
    };
    const bare = createInitialState();
    const poured = pourFigure(bare);
    expect(poured.scene.polyhedra).toHaveLength(1);
    expect(answer(poured)).toBe(answer(bare));
    expect(answer(bare)).toMatch(/^V = /);
  });
});

/** The height of the level plane, read from the section's own polygon or circle; null while the plane only touches the figure. */
function levelHeight(state: AppState): Rad | null {
  const resolved = resolveScene(state.scene);
  const faces = computeFigure(state.scene, resolved).faces;
  const section = resolveSections(state.scene, resolved, faces)[0];
  const geometry = section?.geometry;
  if (geometry?.kind === 'polygon') return geometry.polygon[0].z;
  if (geometry?.kind === 'circle') return geometry.center.z;
  return null;
}

const shiftOf = (state: AppState, share: string): AppState =>
  run(state, { type: 'set-section-shift', id: state.scene.sections[0].id, shift: share });

/** Every stop the section's slider offers, as the panel draws them: left to right. */
function sliderStops(state: AppState): string[] {
  const resolved = resolveScene(state.scene);
  const faces = computeFigure(state.scene, resolved).faces;
  const plan = planSectionShift(state.scene, resolved, faces, state.scene.sections[0], PLAIN_SCALE);
  if (!plan.offered) throw new Error(plan.reason);
  return plan.stops.map((stop) => `${stop.n}/${stop.d}`);
}

describe('the slider of a level runs upward to the right on every body', () => {
  const poured: [string, () => AppState][] = [
    ['a cube', () => pourFigure(createInitialState())],
    ['a pyramid', () => pourFigure(template('pyramid'))],
    ['a truncated pyramid', () => pourFigure(template('frustum-pyramid'))],
    ['a cylinder', () => pourBody(template('cylinder'))],
    ['a cone', () => pourBody(template('cone', ['r', '3'], ['h', '6']))],
  ];
  for (const [name, make] of poured) {
    it(`${name}: each stop to the right stands higher than the one before`, () => {
      const state = make();
      const stops = sliderStops(state);
      expect(stops.length).toBeGreaterThan(10);
      let previous: Rad | null = null;
      let seen = 0;
      for (const stop of stops) {
        const height = levelHeight(shiftOf(state, stop));
        if (height === null) continue;
        if (previous !== null) expect(radCmp(height, previous), stop).toBeGreaterThan(0);
        previous = height;
        seen += 1;
      }
      expect(seen).toBeGreaterThan(10);
    });
  }
});

describe('the water of a prism and a pyramid follows the slider', () => {
  it('a cube: at every stop one water polyhedron stands at that share of the height, on the same corners, lines and points', () => {
    const state = pourFigure(createInitialState());
    const id = state.scene.polyhedra[0].id;
    const counts = [state.scene.points.length, state.scene.segments.length, state.scene.polyhedra.length];
    let moved = 0;
    const stops = sliderStops(state);
    for (const [index, stop] of stops.entries()) {
      const next = shiftOf(state, stop);
      expect([next.scene.points.length, next.scene.segments.length, next.scene.polyhedra.length], stop).toEqual(counts);
      expect(next.scene.polyhedra[0].id).toBe(id);
      const height = levelHeight(next);
      if (height === null) continue;
      const water = resolvedPolyhedraOf(next.scene)[0];
      // At the two ends of the range the water is no body: the corners lie on the vertices and the polyhedron says so.
      if (index === 0 || index === stops.length - 1) continue;
      expect(water.error, stop).toBeNull();
      const top = water.faces
        .flatMap((face) => face.positions)
        .reduce((best, point) => (radCmp(point.z, best) > 0 ? point.z : best), height);
      expect(radEq(top, height), stop).toBe(true);
      const at = (name: string) =>
        resolveScene(next.scene).byId.get(next.scene.points.find((point) => point.name === name)!.id)!.position!.z;
      const edge = radSub(at('A1'), at('A'));
      expect(radEq(share(next)!, radDiv(height, edge)!), stop).toBe(true);
      moved += 1;
    }
    expect(moved).toBeGreaterThan(40);
  });

  it('a pyramid: the water at every stop is one minus the cube of what is left above it', () => {
    const state = pourFigure(template('pyramid'));
    const apex = state.scene.points.find((point) => point.name === 'S')!;
    const height = resolveScene(state.scene).byId.get(apex.id)!.position!.z;
    const stops = sliderStops(state);
    for (const [index, stop] of stops.entries()) {
      const next = shiftOf(state, stop);
      const level = levelHeight(next);
      if (level === null || index === 0 || index === stops.length - 1) continue;
      const left = radDiv(radSub(height, level), height)!;
      expect(radEq(share(next)!, radSub(radFromInt(1), radMul(radMul(left, left), left))), stop).toBe(true);
    }
  });

  it('one gesture is one history step: undo returns the corners and the water of the first pour', () => {
    const state = pourFigure(createInitialState());
    const moved = run(
      state,
      { type: 'set-section-shift', id: state.scene.sections[0].id, shift: '-1/4', gesture: 'g' },
      { type: 'set-section-shift', id: state.scene.sections[0].id, shift: '-1/3', gesture: 'g' },
    );
    expect(run(moved, { type: 'undo' }).scene).toEqual(state.scene);
  });

  it('pressing the pour again at the level it stands at changes nothing, and at a new level leaves no old corners or sides', () => {
    const state = pourFigure(createInitialState());
    expect(pourFigure(state).scene).toBe(state.scene);
    const moved = shiftOf(state, '-1/4');
    const again = pourFigure(moved);
    expect(again.scene.points.length).toBe(state.scene.points.length);
    expect(again.scene.segments.length).toBe(state.scene.segments.length);
    expect(again.scene.polyhedra).toHaveLength(1);
  });

  it('a pour at another level leaves the corners of the first one on no edge: a re-pour removes them', () => {
    // A hand-made level: corners of an earlier pour stand where the plane was, with no water on them.
    const state = pourFigure(createInitialState());
    const corners = state.scene.points.length;
    const lonely = run(state, { type: 'remove-polyhedron', id: state.scene.polyhedra[0].id });
    const moved = shiftOf(lonely, '-1/4');
    const again = pourFigure(moved);
    expect(again.scene.polyhedra).toHaveLength(1);
    expect(again.scene.points.length).toBe(corners);
    expect(again.scene.segments.length).toBe(state.scene.segments.length);
  });

  it('the section and the water know each other: the level section is the one the water stands on', () => {
    const state = pourFigure(createInitialState());
    const section = state.scene.sections[0];
    expect(levelSectionOf(state.scene, { kind: 'polyhedron', id: state.scene.polyhedra[0].id })?.id).toBe(section.id);
    expect(isLevelSection(state.scene, section)).toBe(true);
    const bare = createInitialState();
    expect(isLevelSection(bare.scene, section)).toBe(false);
  });

  it('a figure with a vertex at a middle height pours again where the plane passes it', () => {
    let scene = createInitialState().scene;
    scene = { ...scene, template: null, points: [], segments: [], sections: [], polyhedra: [] };
    for (const [name, x, y, z] of [
      ['A', '0', '0', '0'],
      ['B', '4', '0', '0'],
      ['C', '4', '4', '0'],
      ['D', '0', '4', '0'],
      ['E', '2', '2', '4'],
      ['F', '6', '2', '1'],
    ]) {
      scene = addPoint(scene, { name, role: 'vertex', def: { kind: 'coords', x, y, z } }).scene;
    }
    const base = { ...createInitialState(), scene };
    const poured = pourFigure(base);
    const section = poured.scene.sections[0];
    expect(poured.scene.polyhedra.filter((item) => item.color === 'water')).toHaveLength(1);
    let rebuilt = 0;
    for (const stop of sliderStops(poured)) {
      const next = shiftOf(poured, stop);
      const water = next.scene.polyhedra.filter((item) => item.color === 'water');
      expect(water, stop).toHaveLength(1);
      // Nothing of earlier levels stays behind: the corners are the ones of the section at the level it stands at.
      expect(next.scene.points.filter((point) => point.role === 'aux').length, stop).toBeLessThanOrEqual(8);
      if (water[0].id !== poured.scene.polyhedra[0].id) rebuilt += 1;
    }
    expect(section.id).toBeTruthy();
    expect(rebuilt).toBeGreaterThan(0);
  });
});

describe('the water and its level are named as what they are', () => {
  it('the water polyhedron and the water body are titled as a liquid, not by the prism or the points under them', () => {
    const cube = pourFigure(createInitialState());
    expect(polyhedronTitle(cube.scene, cube.scene.polyhedra[0], cube).label).toBe('жидкость');
    const cone = pourBody(template('cone', ['r', '3'], ['h', '6']));
    expect(describeBody(cone.scene, cone.scene.bodies[1])).toBe('жидкость');
    expect(describeBody(cone.scene, cone.scene.bodies[0])).not.toBe('жидкость');
  });

  it('a poured level is no section "moved" away from three points: the refusal of an area task gives the level as the reason', () => {
    for (const state of [pourFigure(createInitialState()), shiftOf(pourBody(template('cone', ['r', '3'], ['h', '6'])), '1/4')]) {
      const section = state.scene.sections[0];
      const reason = shiftedSectionReason(state.scene, section);
      expect(reason).toMatch(/уровня жидкости/);
      expect(reason).not.toMatch(/перенесена/);
      const pressed = run(state, { type: 'set-task-from-section', id: section.id });
      expect(pressed.message?.text).toMatch(/уровня жидкости/);
    }
    // A moved section of the teacher's own keeps the old reason.
    expect(shiftedSectionReason(createInitialState().scene, { id: 'x', plane: ['a', 'b', 'c'] })).toMatch(/перенесена/);
  });
});
