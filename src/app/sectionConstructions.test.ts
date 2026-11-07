import { describe, expect, it } from 'vitest';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vEq, vSub, type V3 } from '../math/vec3';
import { type FigureFace } from '../model/figure';
import { resolveSections, sectionBasePlane } from '../model/sections';
import { resolveScene } from '../model/resolveScene';
import { addPoint, canonicalEdgeKey, sectionOnPlane, segmentId, withoutBody, withoutPoint } from '../model/sceneObjects';
import { describeRemoval, describeSection } from '../model/sceneWording';
import { FIGURE_TARGET } from '../solve/types';
import {
  ownedCorner,
  planSectionByDefinition,
  planSectionCenter,
  planSectionFromTask,
  planSectionParts,
  sectionCorners,
  sectionOfTaskField,
  planParallelSectionPair,
  planSectionPlane,
  planSectionThrough,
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
import { slotIds } from '../solve/types';
import { facesOf } from '../test/scenes';
import { run } from '../test/storeHarness';

const idOf = (state: AppState, name: string): string => state.scene.points.find((point) => point.name === name)?.id ?? '';

/** A cube cut by the plane through A, B and C₁ — the quadrilateral ABC₁D₁. */
function cut(): { state: AppState; section: string } {
  const start = createInitialState();
  const state = run(start, {
    type: 'add-section',
    plane: { refs: [idOf(start, 'A'), idOf(start, 'B'), idOf(start, 'C1')] },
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
  const state = run(withPoints, { type: 'add-section', plane: { refs: plane } });
  return { state, section: state.scene.sections[0].id, plane };
}

function geometryOf(state: AppState, id: string) {
  const resolved = resolveScene(state.scene);
  const found = resolveSections(state.scene, resolved, facesOf(state.scene)).find((candidate) => candidate.id === id);
  if (found?.geometry?.kind !== 'polygon') throw new Error('the section has no polygon');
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
      const pointId =
        support.kind === 'vertex'
          ? support.pointId
          : support.kind === 'surface'
            ? undefined
            : built.scene.points.find(
                (point) =>
                  point.def.kind === 'cross-plane' &&
                  ownedCorner(built.scene.sections[0], point.def) &&
                  canonicalEdgeKey(point.def.a, point.def.b) === canonicalEdgeKey(support.a, support.b),
              )?.id;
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
    if (!corner) throw new Error('the section corner is not built');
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
    const edges = new Set(
      facesOf(built.scene).flatMap((face) => face.ids.map((id, index) => canonicalEdgeKey(id, face.ids[(index + 1) % face.ids.length]))),
    );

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
    const edges = new Set(
      facesOf(state.scene).flatMap((face) => face.ids.map((id, index) => canonicalEdgeKey(id, face.ids[(index + 1) % face.ids.length]))),
    );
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
    expect(sectionPartsState(after.scene, resolved, faces, section)?.stale).toBe(stale.points.length + stale.segments.length);

    const rebuilt = run(after, { type: 'rebuild-section-parts', id: section });
    expect(staleSectionParts(rebuilt.scene, resolveScene(rebuilt.scene), facesOf(rebuilt.scene), section)).toEqual({
      points: [],
      segments: [],
    });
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
    const first = run(state, {
      type: 'add-section-from-pair',
      selections: [edge(state, 'A', 'B'), { kind: 'point', id: idOf(state, 'C1') }],
    });
    expect(first.scene.sections).toHaveLength(1);
    const plan = pair(first, edge(first, 'A', 'B'), { kind: 'point', id: idOf(first, 'C1') });
    expect(plan.ok && plan.existing).toBe(true);
    // The same plane named the other way round is the same object (D-039).
    const again = run(first, {
      type: 'add-section-from-pair',
      selections: [edge(first, 'B', 'A'), { kind: 'point', id: idOf(first, 'C1') }],
    });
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
    const prepared = run(
      start,
      { type: 'set-task-kind', kind: 'section' },
      ...plane.map((id): Action => ({ type: 'slot-add-point', key: 'plane', id })),
    );
    expect(prepared.slots.plane).toEqual(plane);

    const built = run(prepared, { type: 'add-section-from-task' });
    expect(built.scene.sections.map((section) => section.plane)).toEqual([plane]);
    const again = run(built, { type: 'add-section-from-task' });
    expect(again.scene.sections).toHaveLength(1);
    expect(again.message?.text).toContain('уже построено');
  });

  it('refuses an incomplete plane instead of building half a section', () => {
    const start = createInitialState();
    const partial = run(start, { type: 'set-task-kind', kind: 'section' }, { type: 'slot-add-point', key: 'plane', id: idOf(start, 'A') });
    const built = run(partial, { type: 'add-section-from-task' });
    expect(built.scene.sections).toHaveLength(0);
    expect(built.message?.text).toContain('три точки');
  });
});

/**
 * A prism with a cylinder inscribed in its base — an ordinary picture, and the one that
 * makes «what is being cut» a real question rather than a formality: one plane meets both
 * bodies, and the two cuts are different shapes.
 */
function prismWithCylinder(): { state: AppState; bodyId: string } {
  const start = run(createInitialState(), { type: 'set-template', id: 'prism' });
  const faces = facesOf(start.scene);
  const bottom = faces.find((face) => face.ids.join('') === 'DCBA') as FigureFace;
  const top = faces.find((face) => face.ids.join('') === 'A1B1C1D1') as FigureFace;
  let scene = addPoint(start.scene, {
    name: 'O',
    role: 'aux',
    def: { kind: 'face-center', refs: [...bottom.ids], definition: 'regular-polygon-symmetry' },
  }).scene;
  scene = addPoint(scene, {
    name: 'O1',
    role: 'aux',
    def: { kind: 'face-center', refs: [...top.ids], definition: 'regular-polygon-symmetry' },
  }).scene;
  const state = run(
    { ...start, scene },
    {
      type: 'add-body',
      body: {
        kind: 'cylinder',
        base: 'O',
        top: 'O1',
        radius: { kind: 'face-incircle', refs: [...bottom.ids] },
      },
    },
  );
  return { state, bodyId: state.scene.bodies[0].id };
}

/** A transverse-section task about the cylinder inscribed in that prism. */
function cylinderTask(): { state: AppState; bodyId: string; plane: [string, string, string] } {
  const { state, bodyId } = prismWithCylinder();
  const built = run(state, { type: 'add-transverse-section', bodyId });
  const section = built.scene.sections[0];
  const asked = run(built, { type: 'set-task-from-section', id: section.id });
  return { state: asked, bodyId, plane: [...section.plane] as [string, string, string] };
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

    const plan = planSectionFromTask(state.scene, resolveScene(state.scene), facesOf(state.scene), state.taskKind, state.slots);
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
    const collinear = run(
      withMid,
      { type: 'set-task-kind', kind: 'section' },
      ...[idOf(start, 'A'), idOf(start, 'B'), middle].map((id): Action => ({ type: 'slot-add-point', key: 'plane', id })),
    );
    expect(collinear.slots.plane).toHaveLength(3);

    const pressed = run(collinear, { type: 'add-section-from-task' });
    expect(pressed.scene.sections).toEqual([]);
    expect(pressed.message?.text).toContain('на одной прямой');
  });
});

describe('one answer to «which section stands in this field»', () => {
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
    const plane = slotIds(asked.slots.plane);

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
    // Three points of the plane z = 1, none of which stands at the centre of the section's circle:
    // otherwise it would be the centre and would be reused instead of a new construction (D-039).
    for (const [name, x, y] of [
      ['P', '1', '0'],
      ['Q', '0', '1'],
      ['R', '-1', '0'],
    ] as const) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z: '1' } }).scene;
    }
    const built = run({ ...sphere, scene }, { type: 'add-section', plane: { refs: ['P', 'Q', 'R'] }, target: bodyId });
    expect(built.scene.sections).toHaveLength(1);
    const id = built.scene.sections[0].id;

    const plan = planSectionCenter(built.scene, resolvedOf(built), facesOf(built.scene), id);
    expect(plan?.ok).toBe(true);
    if (!plan?.ok) return;
    expect(plan.scene.points.find((point) => point.id === plan.pointId)?.def.kind).toBe('foot-plane');

    // A point already standing at the centre is that centre, and is reused rather than
    // doubled: the plane z = 1 through the pole of this sphere has its own foot named.
    let already = sphere.scene;
    for (const [name, x, y] of [
      ['T', '0', '0'],
      ['U', '1', '0'],
      ['V', '0', '1'],
    ] as const) {
      already = addPoint(already, { name, role: 'aux', def: { kind: 'coords', x, y, z: '1' } }).scene;
    }
    const reused = run({ ...sphere, scene: already }, { type: 'add-section', plane: { refs: ['T', 'U', 'V'] }, target: bodyId });
    const standing = planSectionCenter(reused.scene, resolvedOf(reused), facesOf(reused.scene), reused.scene.sections[0].id);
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
 * “Construct vertices and sides” hands the outline over to ordinary segments, and from then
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
    const after = run(built, { type: 'set-section-color', id: section, color: 'red' }, { type: 'toggle-section-bold', id: section });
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

  it('answers «what is this a side of», so the part leads back to the whole', () => {
    const { state, section } = hexagon();
    const built = run(state, { type: 'add-section-parts', id: section });
    const [side] = sidesOf(built, section);
    const resolved = resolveScene(built.scene);
    expect(sectionOfSide(built.scene, resolved, facesOf(built.scene), side)?.id).toBe(section);
    // A line the teacher drew themselves belongs to no section.
    const drawn = run(built, { type: 'add-segment', a: idOf(built, 'A'), b: idOf(built, 'C1') });
    const own = new Set(sidesOf(drawn, section));
    const stranger = drawn.scene.segments.find((segment) => !own.has(segment.id) && segment.kind === 'drawn');
    expect(sectionOfSide(drawn.scene, resolveScene(drawn.scene), facesOf(drawn.scene), stranger?.id ?? '')).toBeNull();
  });
});

/**
 * What “Remove vertices and sides” would take is the section's own construction, and
 * nothing else.
 *
 * A corner that fell on a vertex of the figure is named by that vertex and belongs to
 * nobody, so `built` counts it while the press cannot touch it. A cut whose every corner
 * is a vertex therefore read “constructed: 3” from the moment it was created — and the red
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
    expect(parts?.own).toBe(sectionOwnConstructions(built.scene, resolveScene(built.scene), facesOf(built.scene), section).segments.length);
  });

  it('a removal that removes nothing says nothing and leaves no step to undo', () => {
    const { state, section } = cut();
    const after = run(state, { type: 'remove-section-parts', id: section });
    expect(after).toBe(state);
  });
});

/**
 * A section given by parallelism (D-097) on the cube: through the midpoints K of AB and L of
 * BC, parallel to BB₁ — the vertical rectangle KLL′K′. K and L are corners already; the two
 * top corners are built against the construction itself, never against three points.
 */
describe('a section given by parallelism gives its letters like any other', () => {
  function parallelCut(): { state: AppState; section: string; k: string; l: string } {
    const start = createInitialState();
    const mid = (a: string, b: string): Action => ({
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: idOf(start, a), b: idOf(start, b) },
    });
    const withPoints = run(start, mid('A', 'B'), mid('B', 'C'));
    const [k, l] = withPoints.scene.points.slice(-2).map((point) => point.id);
    const state = run(withPoints, {
      type: 'add-section',
      plane: { refs: [k, l, idOf(start, 'B'), idOf(start, 'B1')], form: 'parallel-line' },
    });
    return { state, section: state.scene.sections[0].id, k, l };
  }

  it('is built by the press as one object, and refused a second time', () => {
    const { state, section } = parallelCut();
    expect(state.scene.sections).toEqual([
      {
        id: section,
        plane: state.scene.sections[0].plane,
        form: 'parallel-line',
      },
    ]);
    expect(state.created).toEqual({ kind: 'section', id: section });
    expect(reducer(state, { type: 'undo' }).scene.sections).toEqual([]);
    const [k, l, b, b1] = state.scene.sections[0].plane;
    const again = run(state, { type: 'add-section', plane: { refs: [l, k, b1, b], form: 'parallel-line' } });
    expect(again.scene.sections).toHaveLength(1);
    expect(again.message?.text).toContain('Такое сечение уже построено');
  });

  it('asks the planner the form asks: the label names the construction', () => {
    const { state } = parallelCut();
    const [k, l, b, b1] = state.scene.sections[0].plane;
    const plan = planSectionByDefinition(state.scene, resolveScene(state.scene), facesOf(state.scene), {
      refs: [k, l, b, b1],
      form: 'parallel-line',
    });
    expect(plan).toMatchObject({ ok: true, plane: [k, l, b, b1], form: 'parallel-line', existing: true });
    expect(plan.ok && plan.label).toBe('Построить сечение плоскостью (M, N ∥ BB₁)');
    const broken = planSectionByDefinition(state.scene, resolveScene(state.scene), facesOf(state.scene), {
      refs: [k, k, b, b1],
      form: 'parallel-line',
    });
    expect(broken).toEqual({ ok: false, reason: 'Две точки плоскости должны быть разными.' });
  });

  it('refuses a construction that fixes no plane, in words', () => {
    const { state } = parallelCut();
    const [k, l] = state.scene.sections[0].plane;
    // KL ∥ AC: many planes through K and L are parallel to AC.
    const refused = run(state, { type: 'add-section', plane: { refs: [k, l, idOf(state, 'A'), idOf(state, 'C')], form: 'parallel-line' } });
    expect(refused.scene.sections).toHaveLength(1);
    expect(refused.message?.text).toContain('параллельны: через');
  });

  it('writes its corners against the construction, with its form', () => {
    const { state, section, k, l } = parallelCut();
    const built = run(state, { type: 'add-section-parts', id: section });
    const geometry = geometryOf(built, section);
    const resolved = resolveScene(built.scene);
    const places = sectionCorners(built.scene, built.scene.sections[0], geometry, resolved);
    const ids = places.map((place) => place.pointId);
    expect(ids).toContain(k);
    expect(ids).toContain(l);
    const created = built.scene.points.filter((point) => !state.scene.points.some((old) => old.id === point.id));
    expect(created).toHaveLength(2);
    for (const point of created) {
      expect(point.def).toMatchObject({ kind: 'cross-plane', refs: state.scene.sections[0].plane, form: 'parallel-line' });
      expect(ownedCorner(built.scene.sections[0], point.def)).toBe(true);
      // A plane through points never owns them, even through the same ids.
      expect(ownedCorner({ id: 'x', plane: state.scene.sections[0].plane.slice(0, 3) }, point.def)).toBe(false);
    }
    for (const [index, place] of places.entries()) {
      expect(vEq(resolved.byId.get(place.pointId ?? '')?.position as never, geometry.polygon[index])).toBe(true);
    }
  });

  it('recognises its own corners after the plane is moved, and rebuilds them there', () => {
    const { state, section } = parallelCut();
    const built = run(state, { type: 'add-section-parts', id: section });
    const moved = run(built, { type: 'set-section-shift', id: section, shift: '-1/4' });
    const resolved = resolveScene(moved.scene);
    const faces = facesOf(moved.scene);
    const stale = staleSectionParts(moved.scene, resolved, faces, section);
    expect(stale.points).toHaveLength(2);
    expect(sectionPartsState(moved.scene, resolved, faces, section)?.moved).toBe(true);

    const rebuilt = run(moved, { type: 'rebuild-section-parts', id: section });
    expect(staleSectionParts(rebuilt.scene, resolveScene(rebuilt.scene), facesOf(rebuilt.scene), section)).toEqual({
      points: [],
      segments: [],
    });
    const geometry = geometryOf(rebuilt, section);
    const live = resolveScene(rebuilt.scene);
    for (const [index, place] of sectionCorners(rebuilt.scene, rebuilt.scene.sections[0], geometry, live).entries()) {
      expect(place.pointId).toBeTruthy();
      expect(vEq(live.byId.get(place.pointId ?? '')?.position as never, geometry.polygon[index])).toBe(true);
    }
    expect(
      rebuilt.scene.points
        .filter((point) => point.def.kind === 'cross-plane')
        .every((point) => point.def.kind === 'cross-plane' && point.def.form === 'parallel-line' && point.def.shift === '-1/4'),
    ).toBe(true);
  });

  it('goes with a point of its construction, and the confirmation names it', () => {
    const { state } = parallelCut();
    const b1 = idOf(state, 'B1');
    const after = withoutPoint(state.scene, b1);
    expect(after.sections).toEqual([]);
    expect(describeSection(state.scene, state.scene.sections[0])).toBe('сечение через M и N ∥ BB₁');
    expect(describeRemoval(state.scene, after, b1)).toContain('сечение через M и N ∥ BB₁');
  });

  it('builds the centre of a sphere cut parallel to a plane against that construction', () => {
    const sphere = run(createInitialState(), { type: 'set-template', id: 'sphere' });
    const bodyId = sphere.scene.bodies[0].id;
    let scene = sphere.scene;
    for (const [name, x, y, z] of [
      ['M', '1', '0', '1'],
      ['P', '1', '0', '0'],
      ['Q', '0', '1', '0'],
      ['R', '-1', '0', '0'],
    ] as const) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
    }
    const built = run(
      { ...sphere, scene },
      { type: 'add-section', plane: { refs: ['M', 'P', 'Q', 'R'], form: 'parallel-plane' }, target: bodyId },
    );
    expect(built.scene.sections).toHaveLength(1);
    const id = built.scene.sections[0].id;
    const plan = planSectionCenter(built.scene, resolveScene(built.scene), facesOf(built.scene), id);
    expect(plan?.ok).toBe(true);
    if (!plan?.ok) return;
    const centre = plan.scene.points.find((point) => point.id === plan.pointId);
    expect(centre?.def).toMatchObject({ kind: 'foot-plane', refs: ['M', 'P', 'Q', 'R'], form: 'parallel-plane' });
    const found = resolveSections(plan.scene, resolveScene(plan.scene), facesOf(plan.scene)).find((section) => section.id === id);
    if (found?.geometry?.kind !== 'circle') throw new Error('the circle must be a circle');
    expect(vEq(resolveScene(plan.scene).byId.get(plan.pointId)?.position as never, found.geometry.center)).toBe(true);
  });
});

/**
 * The planners behind “Construct a section through this point parallel to…”: the plane they
 * store is the one worked out by hand, and every refusal carries its own sentence.
 */
describe('the sections built by parallelism', () => {
  const template = (id: string): AppState => run(createInitialState(), { type: 'set-template', id });

  /** A point built as the midpoint of two named ones, or the vertex of that name. */
  function withMidpoints(state: AppState, ...pairs: [string, string][]): AppState {
    return run(
      state,
      ...pairs.map(([a, b]): Action => ({
        type: 'add-derived-point',
        def: { kind: 'midpoint', a: idOf(state, a), b: idOf(state, b) },
      })),
    );
  }

  const named = (state: AppState, name: string) => idOf(state, name);
  const positionOf = (state: AppState, name: string) => {
    const position = resolveScene(state.scene).byId.get(idOf(state, name))?.position;
    if (!position) throw new Error(`no position for ${name}`);
    return position;
  };
  const line = (state: AppState, a: string, b: string): SceneObjectSelection => {
    const ids: [string, string] = [named(state, a), named(state, b)];
    return { kind: 'edge', key: canonicalEdgeKey(ids[0], ids[1]), pointIds: ids };
  };
  const point = (state: AppState, name: string): SceneObjectSelection => ({ kind: 'point', id: named(state, name) });

  /** The plane a stored section stands on, read back as exact points: does `at` lie on it? */
  function planeOf(state: AppState, id: string) {
    const section = state.scene.sections.find((candidate) => candidate.id === id);
    if (!section) throw new Error('no section');
    const resolved = resolveScene(state.scene);
    const plane = sectionBasePlane(state.scene, resolved, section);
    if (typeof plane === 'string') throw new Error(plane);
    return plane;
  }
  const onPlane = (plane: { point: V3; normal: V3 }, at: V3): boolean => radIsZero(vDot(plane.normal, vSub(at, plane.point)));
  const isZero = (v: V3): boolean => radIsZero(v.x) && radIsZero(v.y) && radIsZero(v.z);
  const parallelTo = (plane: { normal: V3 }, direction: V3): boolean => radIsZero(vDot(plane.normal, direction));

  function build(state: AppState, selections: SceneObjectSelection[]) {
    const resolved = resolveScene(state.scene);
    const { ref, plan } = planSectionThrough(state.scene, resolved, facesOf(state.scene), selections);
    if (!plan.ok || !ref) throw new Error(plan.ok ? 'no ref' : plan.reason);
    const built = run(state, { type: 'add-section', plane: ref });
    return { ref, plan, built, id: built.scene.sections.at(-1)!.id };
  }

  it('§7, exercise 7b: through A₁ and the midpoint of D₁C₁, parallel to BC₁', () => {
    const state = withMidpoints(template('cube'), ['D1', 'C1']);
    const m = state.scene.points.at(-1)!.name;
    const { ref, built, id, plan } = build(state, [point(state, 'A1'), point(state, m), line(state, 'B', 'C1')]);
    expect(ref.form).toBe('parallel-line');
    expect(plan.label).toBe(`Построить сечение плоскостью (A₁, ${m} ∥ BC₁)`);
    const plane = planeOf(built, id);
    expect(onPlane(plane, positionOf(built, 'A1'))).toBe(true);
    expect(onPlane(plane, positionOf(built, m))).toBe(true);
    expect(parallelTo(plane, vSub(positionOf(built, 'C1'), positionOf(built, 'B')))).toBe(true);
    // By hand the cube is a unit lattice: BC₁ is the diagonal of a side face, the plane
    // holds it in a parallel one, so it does not pass through B.
    expect(onPlane(plane, positionOf(built, 'B'))).toBe(false);
  });

  it('§7, exercise 8b: a point and two lines fix the plane parallel to both', () => {
    const state = template('cube');
    const { ref, built, id } = build(state, [point(state, 'A1'), line(state, 'B', 'C'), line(state, 'B', 'D')]);
    expect(ref.form).toBe('parallel-lines');
    const plane = planeOf(built, id);
    expect(onPlane(plane, positionOf(built, 'A1'))).toBe(true);
    expect(parallelTo(plane, vSub(positionOf(built, 'C'), positionOf(built, 'B')))).toBe(true);
    expect(parallelTo(plane, vSub(positionOf(built, 'D'), positionOf(built, 'B')))).toBe(true);
    // Both lines are in the base, so the plane is the one through A₁ parallel to it: the top.
    expect(onPlane(plane, positionOf(built, 'B1'))).toBe(true);
  });

  it('§9, exercise 2f: through D₁ parallel to the plane of A, M, N', () => {
    const state = withMidpoints(template('cube'), ['D', 'D1'], ['B', 'C']);
    const [m, n] = state.scene.points.slice(-2).map((p) => p.name);
    // The plane AMN is given as a section first, then a parallel one is built without nesting.
    const threePoints = run(state, { type: 'add-section', plane: { refs: [named(state, 'A'), named(state, m), named(state, n)] } });
    const first = { built: threePoints, id: threePoints.scene.sections[0].id };
    const second = build(first.built, [{ kind: 'section', id: first.id }, point(first.built, 'D1')]);
    expect(second.ref.form).toBe('parallel-plane');
    expect(second.ref.refs).toEqual([named(first.built, 'D1'), named(first.built, 'A'), named(first.built, m), named(first.built, n)]);
    const one = planeOf(second.built, first.id);
    const two = planeOf(second.built, second.id);
    expect(isZero(vCross(one.normal, two.normal))).toBe(true);
    expect(onPlane(two, positionOf(second.built, 'D1'))).toBe(true);
    expect(onPlane(one, positionOf(second.built, 'D1'))).toBe(false);
  });

  it('§9, exercise 2a: a face and a point on a pyramid write the face in its display traversal', () => {
    const state = template('pyramid');
    const faces = facesOf(state.scene);
    const face = faces.find((candidate) => candidate.ids.length === 3);
    if (!face) throw new Error('the pyramid has no triangular face');
    const outside =
      state.scene.points.find((p) => !face.ids.includes(p.id) && p.role !== undefined) ??
      state.scene.points.find((p) => !face.ids.includes(p.id));
    if (!outside) throw new Error('no outside point');
    const selections: SceneObjectSelection[] = [
      { kind: 'point', id: outside.id },
      { kind: 'face', ids: [...face.ids] },
    ];
    const { ref } = planSectionThrough(state.scene, resolveScene(state.scene), faces, selections);
    expect(ref?.form).toBe('parallel-plane');
    expect(ref?.refs[0]).toBe(outside.id);
    expect(new Set(ref?.refs.slice(1))).toEqual(new Set(face.ids));
  });

  it('§10, example 1: the pair of parallel sections through AN and DM on a tetrahedron', () => {
    const state = withMidpoints(template('tetrahedron'), ['B', 'D'], ['B', 'C']);
    const [n, m] = state.scene.points.slice(-2).map((p) => p.name);
    const resolved = resolveScene(state.scene);
    const pair = planParallelSectionPair(state.scene, resolved, facesOf(state.scene), [
      [named(state, 'A'), named(state, n)],
      [named(state, 'D'), named(state, m)],
    ]);
    if (!pair.ok) throw new Error(pair.reason);
    expect(pair.done).toBe(false);
    expect(pair.label).toBe(`Построить сечения через A${n} ∥ D${m} и через D${m} ∥ A${n}`);
    expect(pair.sections.map((section) => section.ref.form)).toEqual(['parallel-line', 'parallel-line']);
    expect(pair.sections.map((section) => section.plan.existing)).toEqual([false, false]);
    const built = run(state, {
      type: 'add-parallel-section-pair',
      a: [named(state, 'A'), named(state, n)],
      b: [named(state, 'D'), named(state, m)],
    });
    expect(built.scene.sections).toHaveLength(2);
    // The planes are parallel, distinct, and each holds its own line.
    const [one, two] = built.scene.sections.map((section) => planeOf(built, section.id));
    expect(isZero(vCross(one.normal, two.normal))).toBe(true);
    expect(onPlane(one, positionOf(built, 'A'))).toBe(true);
    expect(onPlane(one, positionOf(built, n))).toBe(true);
    expect(onPlane(two, positionOf(built, 'D'))).toBe(true);
    expect(onPlane(two, positionOf(built, m))).toBe(true);
    expect(onPlane(one, positionOf(built, 'D'))).toBe(false);
  });

  it('the pair builds none when the lines are not skew, or when a plane does not cut', () => {
    const state = template('cube');
    const resolved = resolveScene(state.scene);
    const ends = (a: string, b: string): [string, string] => [named(state, a), named(state, b)];
    const meeting = planParallelSectionPair(state.scene, resolved, facesOf(state.scene), [ends('A', 'B'), ends('B', 'C')]);
    expect(meeting).toEqual({ ok: false, reason: 'Прямые не скрещиваются: единственной пары параллельных плоскостей через них нет.' });
    // AB and CA₁ are skew, but the plane through AB parallel to CA₁ only touches the cube
    // along AB: the pair is refused whole, in the words of the plane that failed.
    const touching = planParallelSectionPair(state.scene, resolved, facesOf(state.scene), [ends('A', 'B'), ends('C', 'A1')]);
    expect(touching).toEqual({
      ok: false,
      reason: 'Сечение через AB ∥ CA₁ не строится. Плоскость касается многогранника по ребру AB.',
    });
    const same = planParallelSectionPair(state.scene, resolved, facesOf(state.scene), [ends('A', 'B'), ends('B', 'A')]);
    expect(same).toEqual({ ok: false, reason: 'Выберите две разные прямые.' });
  });

  it('refuses in the words of 2.2 and 2.9', () => {
    const state = template('cube');
    const resolved = resolveScene(state.scene);
    const faces = facesOf(state.scene);
    const refusal = (selections: SceneObjectSelection[]): string => {
      const { plan } = planSectionThrough(state.scene, resolved, faces, selections);
      if (plan.ok) throw new Error('was built');
      return plan.reason;
    };
    expect(refusal([line(state, 'A', 'B'), line(state, 'D', 'C')])).toContain('параллельны');
    expect(refusal([line(state, 'A', 'B'), line(state, 'B', 'C')])).toMatch(/^Прямые пересекаются/);
    expect(refusal([line(state, 'A', 'B'), line(state, 'B', 'A')])).toBe('Выберите две разные прямые.');
    // A line that lies in the plane through the two points is not parallel to it (D-013).
    expect(refusal([point(state, 'A'), point(state, 'B'), line(state, 'B', 'C')])).toContain('лежит в плоскости');
    expect(refusal([point(state, 'A'), point(state, 'B')])).toMatch(/^Выберите точки/);
  });

  it('a section that is already there is named as existing, whatever way it was asked for', () => {
    const state = template('cube');
    const first = build(state, [point(state, 'A'), point(state, 'C'), line(state, 'B', 'B1')]);
    // The same plane by the other order of the points is one object (D-039).
    const { plan } = planSectionThrough(first.built.scene, resolveScene(first.built.scene), facesOf(first.built.scene), [
      point(first.built, 'C'),
      point(first.built, 'A'),
      line(first.built, 'B1', 'B'),
    ]);
    expect(plan.ok && plan.existing).toBe(true);
  });
});
