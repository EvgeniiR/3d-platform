/** Small checks and scene helpers shared by the handler modules: live references and finite numbers, the sketch swap, and what nothing else needs once a segment is gone. */
import { bodyDefSurface, isBodySurfaceDef } from '../../model/bodySurface';
import { bodyBodyRefs, bodyRefs } from '../../model/bodies';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { roundSectionOf } from '../../model/circles';
import { circlePointRefs, definitionBodyId, definitionCircleId, definitionRefs, definitionSectionId } from '../../model/definitions';
import { resolveScene } from '../../model/resolveScene';
import { withoutPoint } from '../../model/sceneObjects';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import type { NewBody, PointDef, Scene, Segment, Sketch } from '../../model/types';
import { slotIds } from '../../solve/types';
import { isWellFormedPointDef } from '../persist';
import { statementReferences } from '../../tasks/statement';
import type { AppState } from './types';

export function withoutPoints(scene: Scene, ids: readonly string[]): Scene {
  let next = scene;
  for (const id of ids) {
    if (next.points.some((point) => point.id === id)) next = withoutPoint(next, id);
  }
  return next;
}

export function hasLivePointRefs(scene: Scene, ids: readonly string[]): boolean {
  const live = new Set(scene.points.map((point) => point.id));
  return ids.every((id) => live.has(id));
}

export function finiteVec2(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) && value.length === 2 && value.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
  );
}

export function finiteVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) && value.length === 3 && value.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
  );
}

/** The points a new body rests on, and the bodies whose radius it takes, must all still be in the scene. */
export function liveNewBody(scene: Scene, body: NewBody): boolean {
  return hasLivePointRefs(scene, bodyRefs(body)) && bodyBodyRefs(body).every((id) => scene.bodies.some((candidate) => candidate.id === id));
}

/** A new point's definition must be well-formed and every persisted dependency of it must already belong to this scene. */
export function hasLiveDefinitionRefs(scene: Scene, def: PointDef): boolean {
  if (!isWellFormedPointDef(def)) return false;
  if (!hasLivePointRefs(scene, definitionRefs(def))) return false;
  const circleId = definitionCircleId(def);
  if (circleId !== null && !scene.circles.some((circle) => circle.id === circleId) && !roundSectionOf(scene, circleId)) return false;
  const sectionId = definitionSectionId(def);
  if (sectionId !== null && !scene.sections.some((section) => section.id === sectionId)) return false;
  const bodyId = definitionBodyId(def);
  if (bodyId === null) return true;
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body) return false;
  if (def.kind === 'cone-sphere-center') return body.kind === 'cone';
  if (!isBodySurfaceDef(def)) return true;
  const surface = bodyDefSurface(def);
  if (body.kind === 'sphere') return surface === 'sphere';
  if (surface === 'sphere') return false;
  return body.kind !== 'cone' || surface !== 'top';
}

/** Preserve the scene reference when a sketch operation is an exact no-op. */
export function sceneWithSketch(scene: Scene, sketch: Sketch): Scene {
  return sketch === scene.sketch ? scene : { ...scene, sketch };
}

/**
 * The polyhedron's edges for the scene: they are known not to the scene but to its geometry,
 * so they have to be asked for at the moment of the action. A click is not an animation
 * frame, and a school figure's hull is computed in a fraction of a millisecond.
 */
export function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
}

/**
 * Editing a vertex makes the figure diverge from the template — the panel should say so.
 *
 * A template that builds no vertices (“Empty scene”, round bodies) cannot diverge from the
 * figure: vertices can only be added to it, and there is nothing to restore.
 */
export function markEdited(state: AppState, role: 'vertex' | 'aux'): boolean {
  if (state.figureEdited) return true;
  const template = state.scene.template;
  if (role !== 'vertex' || template === null) return false;
  const built = sceneFromTemplate(template.id, template.params);
  return !built.ok || built.scene.points.some((point) => point.role === 'vertex');
}

/**
 * Which of the candidate points nothing else needs once these segments are gone.
 *
 * The one answer to “does anyone else still hold this point?”: another line, another point's
 * definition, a circle, a body, a polyhedron, a task field, the statement, an unfinished construction.
 * Written once, because the bulk cleanup of drawn lines and the removal of a section's own
 * vertices must not disagree about what “is no longer needed by anyone” means. A construction
 * named by the statement or held by a task field therefore survives both of them.
 */
export function orphanedPoints(state: AppState, remaining: readonly Segment[], candidates: ReadonlySet<string>): string[] {
  const used = new Set<string>();
  for (const segment of remaining) {
    used.add(segment.a);
    used.add(segment.b);
    for (const id of segment.faceTrace?.refs ?? []) used.add(id);
  }
  for (const point of state.scene.points) {
    if (!candidates.has(point.id)) {
      for (const ref of definitionRefs(point.def)) used.add(ref);
    }
  }
  for (const circle of state.scene.circles) for (const ref of circlePointRefs(circle)) used.add(ref);
  for (const section of state.scene.sections) for (const ref of section.plane) used.add(ref);
  for (const body of state.scene.bodies) for (const ref of bodyRefs(body)) used.add(ref);
  for (const polyhedron of state.scene.polyhedra) for (const ref of polyhedron.refs) used.add(ref);
  for (const polygon of state.scene.polygons ?? []) for (const ref of polygon.refs) used.add(ref);
  for (const slot of Object.values(state.slots)) for (const id of slotIds(slot)) used.add(id);
  for (const reference of statementReferences(state.statement)) {
    if (reference.kind === 'point') used.add(reference.pointId);
    if (reference.kind === 'line') {
      used.add(reference.a);
      used.add(reference.b);
    }
    if (reference.kind === 'face') for (const id of reference.refs) used.add(id);
  }
  if (state.pendingSegmentStart) used.add(state.pendingSegmentStart);

  return [...candidates].filter((id) => {
    const point = state.scene.points.find((candidate) => candidate.id === id);
    return point?.role === 'aux' && !used.has(id);
  });
}
