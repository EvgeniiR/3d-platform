import { convexHullFaces } from '../geometry/hull';
import type { V3 } from '../math/vec3';
import type { FigureFace, FigureGeometry } from '../model/figure';
import { readPlaneRef } from '../model/planeRef';
import type { ResolvedPolyhedron } from '../model/polyhedra';
import type { ResolvedSection, SectionGeometry } from '../model/sections';
import { FIGURE_TARGET, slotIds, slotPlaneRef, targetTakes, type Cue } from '../solve/types';
import { resolveStatementReference } from '../tasks/statement';
import type { StatementReference } from './document';
import { planeFieldCues } from './planeFieldCues';
import { sectionOfTaskField } from './sectionConstructions';
import { referencedSlot } from './statementTokens';
import type { AppState } from './store';
import type { HiddenObjects } from './visibility';

interface StatementFlatFocus {
  pointIds: string[];
  lineIds?: readonly string[];
  faceIds?: readonly string[];
  bodyId: string | null;
  figure: boolean;
}

/** The catalogue and statement point at the same computed section, never its defining triangle. */
export function sectionCue(geometry: SectionGeometry | null | undefined): Cue[] {
  if (!geometry) return [];
  if (geometry.kind === 'circle') {
    return [{ kind: 'circle', center: geometry.center, normal: geometry.normal, radiusSq: geometry.radiusSq, color: 'focus' }];
  }
  if (geometry.kind === 'window' || geometry.kind === 'conic') return [];
  return geometry.polygon.length >= 3 ? [{ kind: 'polygon', points: geometry.polygon, color: 'focus', filled: true }] : [];
}

/**
 * Classify the reference before drawing it. Body vertices and plane operands are not a
 * polygon contour (D-001, D-030, D-061). Spatial/projection cues and net focus use this
 * same classification, including the implicit figure target of an empty body field.
 */
export function statementFocus(
  state: AppState,
  reference: StatementReference | null,
  geometry: FigureGeometry,
  polyhedra: readonly ResolvedPolyhedron[],
  sections: readonly ResolvedSection[],
  hidden: HiddenObjects,
) {
  const resolved = reference
    ? resolveStatementReference(
        state,
        reference,
        geometry.faces.map((face) => face.ids),
      )
    : null;
  const flat: StatementFlatFocus = { pointIds: [], bodyId: null, figure: false };
  const result = (cues: Cue[] = []) => ({ resolved, cues, flat });
  if (!reference || !resolved?.valid) return result();
  flat.pointIds = resolved.pointIds;
  const positionOf = (id: string) => geometry.points.find((point) => point.id === id)?.position;
  const facesCue = (faces: readonly FigureFace[], filled = true): Cue[] =>
    faces.map((face) => ({
      kind: 'polygon',
      points: face.positions,
      color: 'focus',
      filled,
    }));
  if (resolved.faceIds) {
    const ids = resolved.faceIds;
    const face = geometry.faces.find((candidate) => candidate.ids.length === ids.length && candidate.ids.every((id) => ids.includes(id)));
    if (face) {
      flat.faceIds = face.ids;
      return result(facesCue([face]));
    }
  }
  const slot = referencedSlot(state, reference);
  const target =
    reference.kind === 'taskField' && slot?.target
      ? (slotIds(state.slots[reference.key])[0] ?? (targetTakes(slot.target, 'figure') ? FIGURE_TARGET : null))
      : null;
  if (reference.kind === 'figure' || reference.kind === 'parameter' || target === FIGURE_TARGET) {
    flat.figure = true;
    return result(facesCue(geometry.faces, reference.kind !== 'parameter'));
  }
  const polyhedronId = reference.kind === 'polyhedron' ? reference.polyhedronId : target;
  const polyhedron = polyhedra.find((candidate) => candidate.id === polyhedronId);
  if (reference.kind === 'polyhedron' || polyhedron) {
    return result(polyhedron && polyhedron.error === null && !hidden.polyhedra.has(polyhedron.id) ? facesCue(polyhedron.faces) : []);
  }
  const bodyId = reference.kind === 'body' ? reference.bodyId : target;
  if (bodyId) {
    if (!hidden.bodies.has(bodyId)) {
      flat.bodyId = bodyId;
      return result([{ kind: 'body', id: bodyId, color: 'focus' }]);
    }
    return result();
  }
  if (reference.kind === 'taskField' && slot?.target) return result();

  if (reference.kind === 'taskField' && slot?.plane) {
    const face = geometry.faces.find(
      (candidate) => candidate.ids.length === resolved.pointIds.length && candidate.ids.every((id) => resolved.pointIds.includes(id)),
    );
    flat.faceIds = face?.ids;
    const named = sectionOfTaskField(state.scene, state.taskKind, state.slots, reference.key);
    // A hidden section is lesson preparation: hovering must not reveal its shape (D-055).
    const shown = named && !hidden.sections.has(named.id) ? sections.find((candidate) => candidate.id === named.id)?.geometry : undefined;
    const cues = sectionCue(shown);
    if (cues.length > 0) return result(cues);
    const held = slotPlaneRef(state.slots[reference.key]);
    if (held?.form !== undefined) {
      flat.faceIds = undefined;
      const def = readPlaneRef(held);
      if (typeof def !== 'string' && def.form === 'parallel-line') flat.lineIds = def.line;
      return result(planeFieldCues(held, positionOf));
    }
  }
  const positions = resolved.pointIds.map(positionOf).filter((at): at is V3 => at !== undefined);
  if (positions.length !== resolved.pointIds.length) return result();
  if (reference.kind === 'taskField' && state.taskKind === 'tetrahedron-volume' && slot?.key === 'tetra') {
    const hull = convexHullFaces(resolved.pointIds.map((id, index) => ({ id, position: positions[index] })));
    // Degenerate data still identifies its points, but cannot promise a body or a face.
    return result(
      hull.warning || hull.coincident.length > 0
        ? positions.map((at) => ({ kind: 'point', at, color: 'focus' }))
        : facesCue(hull.faces.map((ids) => ({ ids, positions: ids.map((id) => positionOf(id)!) }))),
    );
  }
  if (positions.length === 1 && (reference.kind === 'point' || reference.kind === 'taskField')) {
    return result([{ kind: 'point', at: positions[0], color: 'focus' }]);
  }
  if (positions.length === 2 && (reference.kind === 'line' || reference.kind === 'taskField')) {
    flat.lineIds = resolved.pointIds;
    return result([{ kind: 'segment', from: positions[0], to: positions[1], color: 'focus' }]);
  }
  if (reference.kind === 'face' || (reference.kind === 'taskField' && positions.length === 3)) {
    const face = geometry.faces.find(
      (candidate) => candidate.ids.length === resolved.pointIds.length && candidate.ids.every((id) => resolved.pointIds.includes(id)),
    );
    flat.faceIds = face?.ids;
    return result([{ kind: 'polygon', points: face?.positions ?? positions, color: 'focus', filled: true }]);
  }
  return result();
}
