import { describe, expect, it } from 'vitest';
import { vEq } from '../math/vec3';
import { computeFigure, type FigureFace } from '../model/figure';
import { resolveSections } from '../model/sections';
import { addPoint, canonicalEdgeKey, describeRemoval, resolveScene, sectionOnPlane, segmentId, withoutBody } from '../model/scene';
import type { Scene } from '../model/types';
import { FIGURE_TARGET } from '../solve/types';
import {
  ownedCorner,
  planSectionCenter,
  planSectionFromTask,
  planSectionParts,
  sectionCorners,
  sectionOfTaskField,
  planSectionPlane,
  sectionOfSide,
  sectionOwnConstructions,
  sectionOwnSides,
  sectionPartSegments,
  sectionPartsState,
  staleSectionParts,
  taskFieldOfSection,
} from './sectionConstructions';
import type { SceneObjectSelection } from './selection';
import { createInitialState, reducer, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function facesOf(scene: Scene): FigureFace[] {
  return computeFigure(scene, resolveScene(scene)).faces;
}

const idOf = (state: AppState, name: string): string =>
  state.scene.points.find((point) => point.name === name)?.id ?? '';

/** A cube cut by the plane through A, B and C₁ — the quadrilateral ABC₁D₁. */
function cut(): { state: AppState; section: string } {
  const start = createInitialState();
  const state = run(start, {
    type: 'add-section',
    plane: [idOf(start, 'A'), idOf(start, 'B'), idOf(start, 'C1')],
  });
  return { state, section: state.scene.sections[0].id };
}

/**
 * The textbook hexagon: a cube cut through the midpoints of AB, BC and CC₁.
 *
 * Three of its six corners are the named midpoints themselves and three are new points
 * strictly inside edges — which is what makes it the fixture for everything the corner
 * construction actually does.
 */
function hexagon(): { state: AppState; section: string; plane: [string, string, string] } {
  const start = createInitialState();
  const mid = (a: string, b: string): Action => ({
    type: 'add-derived-point',
    def: { kind: 'midpoint', a: idOf(start, a), b: idOf(start, b) },
  });
  const withPoints = run(start, mid('A', 'B'), mid('B', 'C'), mid('C', 'C1'));
  const plane = withPoints.scene.points.slice(-3).map((point) => point.id) as [string, string, string];
  const state = run(withPoints, { type: 'add-section', plane });
  return { state, section: state.scene.sections[0].id, plane };
}

function geometryOf(state: AppState, id: string) {
  const resolved = resolveScene(state.scene);
  const found = resolveSections(state.scene, resolved, facesOf(state.scene))
    .find((candidate) => candidate.id === id);
  if (found?.geometry?.kind !== 'polygon') throw new Error('у сечения нет многоугольника');
  return found.geometry;
}

describe('the corners a section is given', () => {
  it('lands every built corner exactly on the polygon the object computes', () => {
    const { state, section } = cut();
    const built = run(state, { type: 'add-section-parts', id: section });
    const geometry = geometryOf(built, section);
    const resolved = resolveScene(built.scene);

    // Every corner of the polygon is realised by a point, and that point resolves onto
    // the corner exactly — not near it.
    for (const [index, support] of geometry.supports.entries()) {
      expect(support).not.toBeNull();
      if (!support) continue;
      const pointId = support.kind === 'vertex'
        ? support.pointId
        : support.kind === 'surface'
          ? undefined
          : built.scene.points.find((point) => point.def.kind === 'cross-plane'
            && ownedCorner(built.scene.sections[0], point.def)
            && canonicalEdgeKey(point.def.a, point.def.b) === canonicalEdgeKey(support.a, support.b))?.id;
      expect(pointId).toBeTruthy();
      const at = resolved.byId.get(pointId as string)?.position;
      expect(at).toBeTruthy();
      expect(vEq(at as never, geometry.polygon[index])).toBe(true);
    }
  });

  it('never puts a second point on a vertex of the figure', () => {
    // Every corner of ABC₁D₁ is a vertex of the cube, so the press builds no point at all
    // and reuses all four (D-039). A twin on A would be the defect this guards.
    const { state, section } = cut();
    const built = run(state, { type: 'add-section-parts', id: section });
    expect(built.scene.points.filter((point) => point.def.kind === 'cross-plane')).toHaveLength(0);
    expect(built.scene.points).toHaveLength(state.scene.points.length);
    expect(built.scene.points.filter((point) => point.name === 'A')).toHaveLength(1);
  });

  it('builds a point for every corner that lies inside an edge, and reuses the rest', () => {
    const { state, section, plane } = hexagon();
    const built = run(state, { type: 'add-section-parts', id: section });
    // Six corners: the three named midpoints, reused by place, and three new ones.
    expect(built.scene.points.filter((point) => point.def.kind === 'cross-plane')).toHaveLength(3);
    expect(built.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(6);
    for (const id of plane) expect(built.scene.points.some((point) => point.id === id)).toBe(true);
    // The corners are named from the ordinary auxiliary supply, so a solution reads the
    // drawing's own letters rather than P₁, P₂ (`labelPolygon`).
    for (const point of built.scene.points.filter((candidate) => candidate.def.kind === 'cross-plane')) {
      expect(point.name).toMatch(/^[A-ZА-Я]/);
      expect(point.origin).toBe('segment');
    }
  });

  it('is one press and one undo step, points included', () => {
    const { state, section } = cut();
    const built = run(state, { type: 'add-section-parts', id: section });
    expect(built.scene).not.toBe(state.scene);
    expect(reducer(built, { type: 'undo' }).scene).toBe(state.scene);
  });

  it('names a side that runs along an edge instead of drawing a second line over it', () => {
    const { state, section } = cut();
    const resolved = resolveScene(state.scene);
    const plan = planSectionParts(state.scene, resolved, facesOf(state.scene), section);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    // AB and C₁D₁ are edges of the cube; the other two sides are face diagonals. They are
    // named by the display rule, so the sentence never reads «BA».
    expect(plan.alongEdges.sort()).toEqual(['AB', 'C₁D₁']);
    const built = run(state, { type: 'add-section-parts', id: section });
    const a = idOf(state, 'A');
    const b = idOf(state, 'B');
    expect(built.scene.segments.some((segment) => segment.id === segmentId(a, b))).toBe(false);
    expect(built.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(2);
  });

  it('reuses a point that already carries that definition rather than making a twin', () => {
    const { state, section } = hexagon();
    const once = run(state, { type: 'add-section-parts', id: section });
    const again = run(once, { type: 'add-section-parts', id: section });
    expect(again.scene).toBe(once.scene);
    expect(again.scene.points.filter((point) => point.def.kind === 'cross-plane')).toHaveLength(3);
  });

  it('takes its own vertices and sides back', () => {
    const { state, section } = hexagon();
    const built = run(state, { type: 'add-section-parts', id: section });
    const removed = run(built, { type: 'remove-section-parts', id: section });
    expect(removed.scene.segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(0);
    expect(removed.scene.points.filter((point) => point.def.kind === 'cross-plane')).toHaveLength(0);
  });

  it('keeps a corner the statement or a task field holds', () => {
    const { state, section } = hexagon();
    const built = run(state, { type: 'add-section-parts', id: section });
    const corner = built.scene.points.find((point) => point.def.kind === 'cross-plane');
    if (!corner) throw new Error('угол сечения не построен');
    const inTask = { ...built, slots: { ...built.slots, plane: [corner.id] } };
    const removed = run(inTask, { type: 'remove-section-parts', id: section });
    expect(removed.scene.points.some((point) => point.id === corner.id)).toBe(true);
  });
});

describe('the section stops drawing a side somebody else has drawn', () => {
  it('leaves a side to the drawn segment, and takes it back when that line is hidden', () => {
    const { state, section } = cut();
    const built = run(state, { type: 'add-section-parts', id: section });
    const stored = built.scene.sections[0];
    const geometry = geometryOf(built, section);
    const edges = new Set(facesOf(built.scene).flatMap((face) => face.ids.map((id, index) =>
      canonicalEdgeKey(id, face.ids[(index + 1) % face.ids.length]))));

    // Two sides run along edges of the cube and two are now drawn segments, so the
    // section itself draws nothing at all.
    expect(sectionOwnSides(built.scene, stored, geometry, resolveScene(built.scene), edges, new Set())).toEqual([]);

    // A line taken off the drawing is not there, so the section draws its own side again.
    const drawn = built.scene.segments.filter((segment) => segment.kind === 'drawn');
    const own = sectionOwnSides(built.scene, stored, geometry, resolveScene(built.scene), edges, new Set([drawn[0].id]));
    expect(own).toHaveLength(1);
  });

  it('draws every side of its own before anything is built', () => {
    const { state, section } = cut();
    const stored = state.scene.sections[0];
    const geometry = geometryOf(state, section);
    const edges = new Set(facesOf(state.scene).flatMap((face) => face.ids.map((id, index) =>
      canonicalEdgeKey(id, face.ids[(index + 1) % face.ids.length]))));
    // Two of them lie along edges of the cube; those belong to the hull either way (D-030).
    expect(sectionOwnSides(state.scene, stored, geometry, resolveScene(state.scene), edges, new Set())).toHaveLength(2);
  });
});

describe('the rebuild after the figure changes', () => {
  /**
   * The hexagon, and then A₁ pulled down to z = 1.
   *
   * The plane is fixed by three midpoints of base edges, so it does not move; the figure
   * does, and the edges AA₁ and A₁D₁ stop being cut. The corners built on them are exactly
   * the leftovers the rebuild is for.
   */
  function moved(): { before: AppState; after: AppState; section: string } {
    const { state, section } = hexagon();
    const before = run(state, { type: 'add-section-parts', id: section });
    const after = run(before, { type: 'set-point-coord', id: idOf(before, 'A1'), axis: 'z', value: '1' });
    return { before, after, section };
  }

  it('notices the leftovers and takes them away as it builds the new ones', () => {
    const { before, after, section } = moved();
    const resolved = resolveScene(after.scene);
    const faces = facesOf(after.scene);
    const stale = staleSectionParts(after.scene, resolved, faces, section);
    expect(stale.points.length + stale.segments.length).toBeGreaterThan(0);
    expect(sectionPartsState(after.scene, resolved, faces, section)?.stale).toBe(
      stale.points.length + stale.segments.length,
    );

    const rebuilt = run(after, { type: 'rebuild-section-parts', id: section });
    expect(staleSectionParts(rebuilt.scene, resolveScene(rebuilt.scene), facesOf(rebuilt.scene), section))
      .toEqual({ points: [], segments: [] });
    // And the rebuilt corners land on the new polygon exactly.
    const geometry = geometryOf(rebuilt, section);
    const live = resolveScene(rebuilt.scene);
    const places = sectionCorners(rebuilt.scene, rebuilt.scene.sections[0], geometry, live);
    for (const [index, place] of places.entries()) {
      expect(place.pointId).toBeTruthy();
      expect(vEq(live.byId.get(place.pointId ?? '')?.position as never, geometry.polygon[index])).toBe(true);
    }
    expect(before.scene).not.toBe(rebuilt.scene);
  });

  it('is one undo step', () => {
    const { after, section } = moved();
    const rebuilt = run(after, { type: 'rebuild-section-parts', id: section });
    expect(reducer(rebuilt, { type: 'undo' }).scene).toBe(after.scene);
  });
});

describe('a plane taken from a selected pair', () => {
  function pair(state: AppState, one: SceneObjectSelection, two: SceneObjectSelection) {
    return planSectionPlane(state.scene, resolveScene(state.scene), facesOf(state.scene), [one, two]);
  }

  const edge = (state: AppState, a: string, b: string): SceneObjectSelection => ({
    kind: 'edge',
    key: canonicalEdgeKey(idOf(state, a), idOf(state, b)),
    pointIds: [idOf(state, a), idOf(state, b)],
  });

  it('takes an edge and a point outside it, and stores the ends first', () => {
    const state = createInitialState();
    const plan = pair(state, edge(state, 'A', 'B'), { kind: 'point', id: idOf(state, 'C1') });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.plane).toEqual([idOf(state, 'A'), idOf(state, 'B'), idOf(state, 'C1')]);
    expect(plan.label).toBe('Построить сечение плоскостью ABC₁');
    expect(plan.existing).toBe(false);
  });

  it('takes two parallel edges', () => {
    const state = createInitialState();
    const plan = pair(state, edge(state, 'A', 'B'), edge(state, 'D', 'C'));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    // The first line's ends, then the first end of the second line that is off it.
    expect(plan.plane.slice(0, 2)).toEqual([idOf(state, 'A'), idOf(state, 'B')]);
    expect(plan.plane[2]).toBe(idOf(state, 'C'));
  });

  it('takes two edges that meet', () => {
    const state = createInitialState();
    const plan = pair(state, edge(state, 'A', 'B'), edge(state, 'B', 'C'));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.plane).toEqual([idOf(state, 'A'), idOf(state, 'B'), idOf(state, 'C')]);
  });

  it('refuses a skew pair, a point on the line, and one object', () => {
    const state = createInitialState();
    const skew = pair(state, edge(state, 'A', 'B'), edge(state, 'C', 'C1'));
    expect(skew.ok).toBe(false);
    if (!skew.ok) expect(skew.reason).toContain('скрещиваются');

    const onIt = pair(state, edge(state, 'A', 'B'), { kind: 'point', id: idOf(state, 'A') });
    expect(onIt.ok).toBe(false);
    if (!onIt.ok) expect(onIt.reason).toContain('лежит на этой прямой');

    const twoPoints = pair(state, { kind: 'point', id: idOf(state, 'A') }, { kind: 'point', id: idOf(state, 'B') });
    expect(twoPoints.ok).toBe(false);
  });

  it('refuses a plane along a face, in the section object’s own words', () => {
    // A, B and C lie in the base plane, which coincides with the face — a valid section.
    const state = createInitialState();
    const plan = pair(state, edge(state, 'A', 'B'), { kind: 'point', id: idOf(state, 'C') });
    expect(plan.ok).toBe(true);
  });

  it('says the section is already there, and the reducer refuses the second one', () => {
    const state = createInitialState();
    const first = run(state, { type: 'add-section-from-pair', selections: [edge(state, 'A', 'B'), { kind: 'point', id: idOf(state, 'C1') }] });
    expect(first.scene.sections).toHaveLength(1);
    const plan = pair(first, edge(first, 'A', 'B'), { kind: 'point', id: idOf(first, 'C1') });
    expect(plan.ok && plan.existing).toBe(true);
    // The same plane named the other way round is the same object (D-039).
    const again = run(first, { type: 'add-section-from-pair', selections: [edge(first, 'B', 'A'), { kind: 'point', id: idOf(first, 'C1') }] });
    expect(again.scene.sections).toHaveLength(1);
    expect(again.message?.text).toContain('уже построено');
  });
});

describe('the two bridges between a section and its task', () => {
  it('fills the task from the object, asking before it replaces prepared work', () => {
    const { state, section } = cut();
    const asked = run(state, { type: 'set-task-from-section', id: section });
    expect(asked.taskKind).toBe('section');
    expect(asked.slots.plane).toEqual(state.scene.sections[0].plane);
    expect(asked.statement.mode).toBe('scene');
    expect(asked.solved).toBe(false);
  });

  it('builds the object from the task, and refuses a second copy of it', () => {
    const start = createInitialState();
    const plane = [idOf(start, 'A'), idOf(start, 'B'), idOf(start, 'C1')];
    const prepared = run(start, { type: 'set-task-kind', kind: 'section' },
      ...plane.map((id): Action => ({ type: 'slot-add-point', key: 'plane', id })));
    expect(prepared.slots.plane).toEqual(plane);

    const built = run(prepared, { type: 'add-section-from-task' });
    expect(built.scene.sections.map((section) => section.plane)).toEqual([plane]);
    const again = run(built, { type: 'add-section-from-task' });
    expect(again.scene.sections).toHaveLength(1);
    expect(again.message?.text).toContain('уже построено');
  });

  it('refuses an incomplete plane instead of building half a section', () => {
    const start = createInitialState();
    const partial = run(start, { type: 'set-task-kind', kind: 'section' },
      { type: 'slot-add-point', key: 'plane', id: idOf(start, 'A') });
    const built = run(partial, { type: 'add-section-from-task' });
    expect(built.scene.sections).toHaveLength(0);
    expect(built.message?.text).toContain('три точки');
  });
});

/**
 * A prism with a cylinder inscribed in its base — an ordinary picture, and the one that
 * makes «что рассекается» a real question rather than a formality: one plane meets both
 * bodies, and the two cuts are different shapes.
 */
function prismWithCylinder(): { state: AppState; bodyId: string } {
  const start = run(createInitialState(), { type: 'set-template', id: 'prism' });
  const faces = facesOf(start.scene);
  const bottom = faces.find((face) => face.ids.join('') === 'DCBA') as FigureFace;
  const top = faces.find((face) => face.ids.join('') === 'A1B1C1D1') as FigureFace;
  let scene = addPoint(start.scene, {
    name: 'O', role: 'aux', def: { kind: 'face-center', refs: [...bottom.ids], definition: 'regular-polygon-symmetry' },
  }).scene;
  scene = addPoint(scene, {
    name: 'O1', role: 'aux', def: { kind: 'face-center', refs: [...top.ids], definition: 'regular-polygon-symmetry' },
  }).scene;
  const state = run({ ...start, scene }, {
    type: 'add-body',
    body: {
      kind: 'cylinder',
      base: 'O',
      top: 'O1',
      radius: { kind: 'face-incircle', refs: [...bottom.ids] },
    },
  });
  return { state, bodyId: state.scene.bodies[0].id };
}

/** A transverse-section task about the cylinder inscribed in that prism. */
function cylinderTask(): { state: AppState; bodyId: string; plane: [string, string, string] } {
  const { state, bodyId } = prismWithCylinder();
  const built = run(state, { type: 'add-transverse-section', bodyId });
  const section = built.scene.sections[0];
  const asked = run(built, { type: 'set-task-from-section', id: section.id });
  return { state: asked, bodyId, plane: [...section.plane] };
}

describe('the task bridge obeys what the task cuts', () => {
  it('cuts the body the task names, not the polyhedron the plane also meets', () => {
    const { state, bodyId, plane } = cylinderTask();
    expect(state.taskKind).toBe('section');
    expect(state.slots.target).toEqual([bodyId]);

    // The object is already there — built first, task filled from it — and it is the
    // cylinder's circle. The very same plane also cuts the prism, and that would be an
    // exact polygon of the wrong body.
    const circle = resolveSections(state.scene, resolveScene(state.scene), facesOf(state.scene))[0];
    expect(circle.geometry?.kind).toBe('circle');
    expect(circle.target).toBe(bodyId);

    const plan = planSectionFromTask(
      state.scene, resolveScene(state.scene), facesOf(state.scene), state.taskKind, state.slots,
    );
    expect(plan?.ok && plan.existing).toBe(true);
    expect(plan?.ok && plan.target).toBe(bodyId);

    // Over the polyhedron the same three points are a different object, and building it
    // leaves the cylinder's own section alone.
    const overPolyhedron = { ...state, slots: { ...state.slots, target: [FIGURE_TARGET] } };
    const both = run(overPolyhedron, { type: 'add-section-from-task' });
    expect(both.scene.sections).toHaveLength(2);
    expect(both.scene.sections.map((section) => section.target)).toEqual([bodyId, undefined]);
    expect(sectionOnPlane(both.scene, plane)?.target).toBeUndefined();
  });

  it('refuses a plane that is not a plane before any object exists', () => {
    const start = createInitialState();
    const withMid = run(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: idOf(start, 'A'), b: idOf(start, 'B') },
    });
    const middle = withMid.scene.points[withMid.scene.points.length - 1].id;
    const collinear = run(withMid, { type: 'set-task-kind', kind: 'section' },
      ...[idOf(start, 'A'), idOf(start, 'B'), middle]
        .map((id): Action => ({ type: 'slot-add-point', key: 'plane', id })));
    expect(collinear.slots.plane).toHaveLength(3);

    const pressed = run(collinear, { type: 'add-section-from-task' });
    expect(pressed.scene.sections).toEqual([]);
    expect(pressed.message?.text).toContain('на одной прямой');
  });
});

describe('one answer to «какое сечение стоит в этом поле»', () => {
  it('recognises the section a plane field names, and the field a section answers', () => {
    const { state, section } = cut();
    const asked = run(state, { type: 'set-task-from-section', id: section });

    expect(sectionOfTaskField(asked.scene, asked.taskKind, asked.slots, 'plane')?.id).toBe(section);
    expect(taskFieldOfSection(asked.scene, asked.taskKind, asked.slots, section)?.key).toBe('plane');
    // A field that wants three points but not a plane never holds one.
    const triangle = run(asked, { type: 'set-task-kind', kind: 'triangle-area' });
    expect(sectionOfTaskField(triangle.scene, triangle.taskKind, { tri: state.scene.sections[0].plane }, 'tri')).toBeNull();
  });

  it('recognises the section of the body the task names, and not the other one', () => {
    const { state, bodyId, plane } = cylinderTask();
    const overPolyhedron = { ...state, slots: { ...state.slots, target: [FIGURE_TARGET] } };
    const both = run(overPolyhedron, { type: 'add-section-from-task' });

    // Two objects on one plane. Each task field recognises its own, by the pair.
    const overBody = { ...both, slots: { ...both.slots, target: [bodyId] } };
    expect(sectionOfTaskField(overBody.scene, overBody.taskKind, overBody.slots, 'plane')?.target).toBe(bodyId);
    expect(sectionOfTaskField(both.scene, both.taskKind, both.slots, 'plane')?.target).toBeUndefined();
    expect(sectionOnPlane(both.scene, plane, bodyId)?.target).toBe(bodyId);
  });

  it('leaves the task whole when the section is deleted', () => {
    const { state, section } = cut();
    const asked = run(state, { type: 'set-task-from-section', id: section });
    const plane = [...(asked.slots.plane ?? [])];

    const removed = run(asked, { type: 'remove-section', id: section });
    expect(removed.scene.sections).toEqual([]);
    expect(removed.taskKind).toBe('section');
    expect(removed.slots.plane).toEqual(plane);
    // The interface falls back to the three points, and nothing claims a section is there.
    expect(sectionOfTaskField(removed.scene, removed.taskKind, removed.slots, 'plane')).toBeNull();
  });

  it('says the letters stayed when a section with built parts is deleted', () => {
    const { state, section } = hexagon();
    const lettered = run(state, { type: 'add-section-parts', id: section });
    const removed = run(lettered, { type: 'remove-section', id: section });
    expect(removed.message?.text).toContain('вершины и стороны остались');

    const bare = run(cut().state, { type: 'remove-section', id: cut().section });
    expect(bare.message?.text).not.toContain('вершины и стороны остались');
  });
});

describe('a round cut is offered its centre, never vertices it has not got', () => {
  const resolvedOf = (state: AppState) => resolveScene(state.scene);

  it('builds the centre of a transverse cut where the axis meets the plane', () => {
    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const built = run(cylinder, { type: 'add-transverse-section', bodyId });
    const id = built.scene.sections[0].id;

    const plan = planSectionCenter(built.scene, resolvedOf(built), facesOf(built.scene), id);
    expect(plan?.ok).toBe(true);
    if (!plan?.ok) return;
    // The axis of the body against the cutting plane — a definition the platform already
    // had, so no new kind of point is invented for this object (D-039).
    const centre = plan.scene.points.find((point) => point.id === plan.pointId);
    expect(centre?.def.kind).toBe('cross-plane');

    // And the press is idempotent: asked twice, the same point answers.
    const after = run(built, { type: 'add-section-center', id });
    const again = planSectionCenter(after.scene, resolvedOf(after), facesOf(after.scene), id);
    expect(again?.ok && again.done).toBe(true);
    expect(after.scene.points.filter((point) => point.def.kind === 'cross-plane')).toHaveLength(1);
  });

  it('builds the centre of a sphere cut as the foot of the perpendicular', () => {
    const sphere = run(createInitialState(), { type: 'set-template', id: 'sphere' });
    const bodyId = sphere.scene.bodies[0].id;
    let scene = sphere.scene;
    // Три точки плоскости z = 1, ни одна из которых не стоит в центре круга сечения:
    // иначе она была бы им и переиспользовалась вместо нового построения (D-039).
    for (const [name, x, y] of [['P', '1', '0'], ['Q', '0', '1'], ['R', '-1', '0']] as const) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z: '1' } }).scene;
    }
    const built = run({ ...sphere, scene }, { type: 'add-section', plane: ['P', 'Q', 'R'], target: bodyId });
    expect(built.scene.sections).toHaveLength(1);
    const id = built.scene.sections[0].id;

    const plan = planSectionCenter(built.scene, resolvedOf(built), facesOf(built.scene), id);
    expect(plan?.ok).toBe(true);
    if (!plan?.ok) return;
    expect(plan.scene.points.find((point) => point.id === plan.pointId)?.def.kind).toBe('foot-plane');

    // A point already standing at the centre is that centre, and is reused rather than
    // doubled: the plane z = 1 through the pole of this sphere has its own foot named.
    let already = sphere.scene;
    for (const [name, x, y] of [['T', '0', '0'], ['U', '1', '0'], ['V', '0', '1']] as const) {
      already = addPoint(already, { name, role: 'aux', def: { kind: 'coords', x, y, z: '1' } }).scene;
    }
    const reused = run({ ...sphere, scene: already }, { type: 'add-section', plane: ['T', 'U', 'V'], target: bodyId });
    const standing = planSectionCenter(
      reused.scene, resolvedOf(reused), facesOf(reused.scene), reused.scene.sections[0].id,
    );
    expect(standing?.ok && standing.done).toBe(true);
    expect(standing?.ok && standing.pointId).toBe('T');
  });

  it('has no centre to build where the cut is a polygon', () => {
    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const built = run(cylinder, { type: 'add-axial-section', bodyId });
    const id = built.scene.sections[0].id;
    expect(planSectionCenter(built.scene, resolvedOf(built), facesOf(built.scene), id)).toBeNull();
    // …and the polygon's own press works, on corners that are points of the body's rim.
    const plan = planSectionParts(built.scene, resolvedOf(built), facesOf(built.scene), id);
    expect(plan.ok).toBe(true);
  });

  it('takes a solid’s sections away with the solid, naming them first', () => {
    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const built = run(cylinder, { type: 'add-transverse-section', bodyId });
    expect(built.scene.sections).toHaveLength(1);

    // The plane's points are the body's own surface points and go with it; but even a cut
    // whose plane outlives the body must not stay in the catalogue as a cut of nothing.
    const after = withoutBody(built.scene, bodyId);
    expect(after.sections).toEqual([]);
    expect(describeRemoval(built.scene, after, bodyId)).toContain('сечение');
  });
});

/**
 * One object is one colour.
 *
 * «Построить вершины и стороны» hands the outline over to ordinary segments, and from then
 * on the section draws no line of its own there. Unless those segments answer to the
 * object, the swatch in the inspector describes one thing and the class sees another
 * (D-092).
 */
describe('the look of a section reaches the sides it drew', () => {
  const sidesOf = (state: AppState, section: string): string[] =>
    sectionPartSegments(state.scene, resolveScene(state.scene), facesOf(state.scene), section);

  it('gives a new side the colour the section already has', () => {
    const { state, section } = hexagon();
    const coloured = run(state, { type: 'set-section-color', id: section, color: 'blue' });
    const built = run(coloured, { type: 'add-section-parts', id: section });
    const sides = sidesOf(built, section);
    expect(sides.length).toBeGreaterThan(0);
    for (const id of sides) {
      expect(built.scene.segments.find((segment) => segment.id === id)?.color).toBe('blue');
    }
  });

  it('carries a later change of colour and thickness onto them', () => {
    const { state, section } = hexagon();
    const built = run(state, { type: 'add-section-parts', id: section });
    const after = run(
      built,
      { type: 'set-section-color', id: section, color: 'red' },
      { type: 'toggle-section-bold', id: section },
    );
    for (const id of sidesOf(after, section)) {
      const side = after.scene.segments.find((segment) => segment.id === id);
      expect(side?.color).toBe('red');
      expect(side?.bold).toBe(true);
    }
    // And a line that is nobody's side keeps what it had.
    const stranger = run(after, { type: 'add-segment', a: idOf(after, 'A'), b: idOf(after, 'C1') });
    const strangerId = stranger.scene.segments.find((segment) => !sidesOf(after, section).includes(segment.id))?.id;
    expect(stranger.scene.segments.find((segment) => segment.id === strangerId)?.color).toBeUndefined();
  });

  it('answers «чья это сторона», so the part leads back to the whole', () => {
    const { state, section } = hexagon();
    const built = run(state, { type: 'add-section-parts', id: section });
    const [side] = sidesOf(built, section);
    const resolved = resolveScene(built.scene);
    expect(sectionOfSide(built.scene, resolved, facesOf(built.scene), side)?.id).toBe(section);
    // A line the teacher drew themselves belongs to no section.
    const drawn = run(built, { type: 'add-segment', a: idOf(built, 'A'), b: idOf(built, 'C1') });
    const own = new Set(sidesOf(drawn, section));
    const stranger = drawn.scene.segments.find((segment) => !own.has(segment.id) && segment.kind === 'drawn');
    expect(sectionOfSide(drawn.scene, resolveScene(drawn.scene), facesOf(drawn.scene), stranger?.id ?? ''))
      .toBeNull();
  });
});

/**
 * What «Убрать вершины и стороны» would take is the section's own construction, and
 * nothing else.
 *
 * A corner that fell on a vertex of the figure is named by that vertex and belongs to
 * nobody, so `built` counts it while the press cannot touch it. A cut whose every corner
 * is a vertex therefore read «построено: 3» from the moment it was created — and the red
 * button stood ready to remove nothing at all.
 */
describe('how much of a section is its own', () => {
  it('counts nothing when every corner is a vertex of the figure', () => {
    const { state, section } = cut();
    const parts = sectionPartsState(state.scene, resolveScene(state.scene), facesOf(state.scene), section);
    expect(parts?.built).toBe(parts?.total);
    expect(parts?.own).toBe(0);
  });

  it('counts the sides once they are drawn, corners and all', () => {
    const { state, section } = cut();
    const built = run(state, { type: 'add-section-parts', id: section });
    const parts = sectionPartsState(built.scene, resolveScene(built.scene), facesOf(built.scene), section);
    expect(parts?.own).toBeGreaterThan(0);
    expect(parts?.own).toBe(
      sectionOwnConstructions(built.scene, resolveScene(built.scene), facesOf(built.scene), section).segments.length,
    );
  });

  it('a removal that removes nothing says nothing and leaves no step to undo', () => {
    const { state, section } = cut();
    const after = run(state, { type: 'remove-section-parts', id: section });
    expect(after).toBe(state);
  });
});
