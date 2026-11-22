/**
 * The highlights drawn over the figure besides the solution's own: the object under the cursor
 * in the list, the touch of a plane that only grazes the figure, the projection rays, and the
 * slices of the solution a step reveals. Pure builders; every drawing receives the same cues.
 */

import { radDiv, radIsZero, radSub, RAD_ONE } from '../../math/rad';
import { vAdd, vDot, vEq, vLenSq, vScale, vSub, type V3 } from '../../math/vec3';
import { footOnPlane } from '../../geometry/section';
import type { DrawingBase } from '../../geometry/project';
import type { ResolvedCircle } from '../../model/circles';
import { faceBoundaryEdges, topologyEdgeKeys, type FigureGeometry } from '../../model/figure';
import { projectionPlaneOf } from '../../model/projection';
import type { ResolvedPolyhedron } from '../../model/polyhedra';
import type { ResolvedPolygon } from '../../model/polygons';
import type { ResolvedSection } from '../../model/sections';
import { readPlaneRef } from '../../model/planeRef';
import { sectionPlaneRef } from '../../model/sceneObjects';
import { tangentContact } from '../../model/sceneWording';
import { SPACE_TARGET, type Scene } from '../../model/types';
import type { RevealStage } from '../../solve/steps';
import type { Cue, Solution } from '../../solve/types';
import type { SceneObjectSelection } from '../selection';
import { sectionCue } from '../statementFocus';
import { hideableRef, type HiddenObjects } from '../visibility';

/**
 * The solution is visible only in the walkthrough (D-099). Outside it no step and no answer
 * is drawn anywhere, although the solution and the steps reached are kept.
 */
export function drawnSolutionOf(solution: Solution | null, walkthroughOpen: boolean): Solution | null {
  return walkthroughOpen ? solution : null;
}

/** The cues of every step: what the automatic frame has to keep in view. */
export function framingSteps(drawn: Solution | null): readonly (readonly Cue[])[] {
  return drawn ? drawn.steps.map((step) => step.cues) : [];
}

/** The cues of the steps revealed so far. */
export function revealedCuesOf(drawn: Solution | null, revealed: number, stage: RevealStage = 'full'): readonly Cue[] {
  return drawn ? drawn.steps.slice(0, revealed).flatMap((_, index) => stepCuesOf(drawn, index, revealed, stage)) : [];
}

/** The question retains its construction, but automatic numbers open with the computation. */
function disclosedCues(cues: readonly Cue[], stage: RevealStage): readonly Cue[] {
  if (stage === 'full') return cues;
  let changed = false;
  const disclosed = cues.map((cue): Cue => {
    if ((cue.kind !== 'segment' && cue.kind !== 'vector') || (!cue.measurementName && cue.labelKind !== 'measurement')) return cue;
    if (cue.label === cue.measurementName && cue.labelKind === undefined) return cue;
    changed = true;
    return { ...cue, label: cue.measurementName, labelKind: undefined };
  });
  return changed ? disclosed : cues;
}

/** Only the last revealed step may still await its computation; earlier steps stay complete. */
export function stepCuesOf(solution: Solution, index: number, revealed: number, stage: RevealStage = 'full'): readonly Cue[] {
  if (index < 0 || index >= revealed || !solution.steps[index]) return [];
  return disclosedCues(solution.steps[index].cues ?? [], index === revealed - 1 ? stage : 'full');
}

/** The cues on the drawing now: the active step's, or the whole solution's before a step is chosen. */
export function activeCuesOf(
  drawn: Solution | null,
  revealed: number,
  activeStepId: string | null,
  stage: RevealStage = 'full',
): readonly Cue[] {
  if (!drawn || revealed === 0) return [];
  const index = activeStepId === null ? -1 : drawn.steps.findIndex((step) => step.id === activeStepId);
  return index < 0 ? disclosedCues(drawn.cues, stage) : stepCuesOf(drawn, index, revealed, stage);
}

function hiddenNow(scene: Scene, object: SceneObjectSelection, hidden: HiddenObjects): boolean {
  const ref = hideableRef(scene, object);
  if (!ref) return false;
  switch (ref.kind) {
    case 'point':
      return hidden.points.has(ref.id);
    case 'segment':
      return hidden.segments.has(ref.id);
    case 'circle':
      return hidden.circles.has(ref.id);
    case 'polyhedron':
      return hidden.polyhedra.has(ref.id);
    case 'polygon':
      return hidden.polygons.has(ref.id);
    case 'section':
      return hidden.sections.has(ref.id);
    case 'body':
      return hidden.bodies.has(ref.id);
    case 'mark':
      return hidden.marks.has(ref.id);
  }
}

/**
 * The object under the cursor in the list — on the drawing.
 *
 * By the same road as a reference from the statement: with the `focus` colour hint, and not
 * a second kind of highlight. A list row names the object with a word, and the question
 * «which one is this» is settled only by showing it.
 */
export function buildHoverCues(input: {
  scene: Scene;
  hovered: SceneObjectSelection | null;
  hidden: HiddenObjects;
  geometry: FigureGeometry;
  circles: readonly ResolvedCircle[];
  polyhedra: readonly ResolvedPolyhedron[];
  polygons?: readonly ResolvedPolygon[];
  sections: readonly ResolvedSection[];
}): Cue[] {
  const { scene, hovered, hidden, geometry, circles, polyhedra, sections } = input;
  if (!hovered) return [];
  if (hovered.kind === 'polyhedron-face') {
    if (hidden.polyhedra.has(hovered.polyhedronId)) return [];
    const face = polyhedra
      .find((body) => body.id === hovered.polyhedronId)
      ?.faces.find((face) => [...face.ids].sort().join('|') === [...hovered.ids].sort().join('|'));
    return face ? [{ kind: 'polygon', points: face.positions, color: 'focus', filled: true }] : [];
  }
  // The axes are not in the net or the projection, so there is nothing for them to light there. A mark is lit by its own
  // halo in each drawing (`highlights.ts`), not by a cue of the solution layer.
  if (hovered.kind === 'axis' || hovered.kind === 'mark') return [];
  if (hiddenNow(scene, hovered, hidden)) return [];
  const positionOf = (id: string) => geometry.points.find((point) => point.id === id)?.position;
  if (hovered.kind === 'point') {
    const at = positionOf(hovered.id);
    return at ? [{ kind: 'point', at, color: 'focus' }] : [];
  }
  if (hovered.kind === 'segment' || hovered.kind === 'edge') {
    const from = positionOf(hovered.pointIds[0]);
    const to = positionOf(hovered.pointIds[1]);
    return from && to ? [{ kind: 'segment', from, to, color: 'focus' }] : [];
  }
  if (hovered.kind === 'face') {
    const key = [...hovered.ids].sort().join('|');
    const face = geometry.faces.find((candidate) => [...candidate.ids].sort().join('|') === key);
    return face ? [{ kind: 'polygon', points: face.positions, color: 'focus', filled: true }] : [];
  }
  if (hovered.kind === 'circle') {
    const circle = circles.find((candidate) => candidate.id === hovered.id)?.geometry;
    return circle ? [{ kind: 'circle', center: circle.center, normal: circle.normal, radiusSq: circle.radiusSq, color: 'focus' }] : [];
  }
  if (hovered.kind === 'polyhedron') {
    const found = polyhedra.find((candidate) => candidate.id === hovered.id);
    if (!found || found.error !== null) return [];
    return faceBoundaryEdges(found.faces).flatMap(([a, b]): Cue[] => {
      const from = positionOf(a);
      const to = positionOf(b);
      return from && to ? [{ kind: 'segment', from, to, color: 'focus' }] : [];
    });
  }
  if (hovered.kind === 'polygon') {
    const positions = input.polygons?.find((candidate) => candidate.id === hovered.id)?.positions;
    return positions ? [{ kind: 'polygon', points: positions, color: 'focus', filled: true }] : [];
  }
  if (hovered.kind === 'section') {
    return sectionCue(sections.find((candidate) => candidate.id === hovered.id)?.geometry);
  }
  return hovered.kind === 'body' ? [{ kind: 'body', id: hovered.id, color: 'focus' }] : [];
}

/**
 * A section whose plane only touches the figure draws the touch — the vertex, the edge,
 * the tangent point — the way a solution draws a contact, in the answer's colour: a contact
 * is an answer, and zero area is no polygon (D-069). It is the object's own drawing, so it
 * leaves the drawing with the object, as a polygon does.
 */
export function buildContactCues(sections: readonly ResolvedSection[], hiddenSections: ReadonlySet<string>): Cue[] {
  return sections.flatMap((section): Cue[] => {
    if (!section.contact || hiddenSections.has(section.id)) return [];
    const [from, to] = section.contact.points;
    return [
      ...(to ? [{ kind: 'segment' as const, from, to, color: 'result' as const }] : []),
      ...section.contact.points.map((at): Cue => ({ kind: 'point', at, color: 'result' })),
    ];
  });
}

/**
 * Where a tangent plane touches its solid: the point of contact, and the line it touches along — the generator through
 * it on a cone or a cylinder, the radius to it on a sphere. A plane window is a flat card beside the solid, and this is
 * what says which solid it rests on and where. The plane's own drawing, so it leaves the drawing with the plane.
 */
export function buildTangentCues(scene: Scene, geometry: FigureGeometry, hiddenSections: ReadonlySet<string>): Cue[] {
  const positionOf = (id: string): V3 | undefined => geometry.points.find((point) => point.id === id)?.position;
  return scene.sections.flatMap((section): Cue[] => {
    if (section.target !== SPACE_TARGET || hiddenSections.has(section.id)) return [];
    const def = readPlaneRef(sectionPlaneRef(section));
    const contact = typeof def === 'string' ? null : tangentContact(scene, def);
    const at = contact ? positionOf(contact.point) : undefined;
    if (!contact || !at) return [];
    const point: Cue = { kind: 'point', at, color: 'aux' };
    const body = contact.body;
    if (body.kind === 'sphere') {
      const centre = positionOf(body.center);
      return centre ? [{ kind: 'segment', from: centre, to: at, color: 'aux', dashed: true }, point] : [point];
    }
    if (body.kind === 'frustum') return [point];
    const [from, to] = [positionOf(body.base), positionOf(body.kind === 'cylinder' ? body.top : body.apex)];
    if (!from || !to) return [point];
    const axis = vSub(to, from);
    const share = radDiv(vDot(vSub(at, from), axis), vLenSq(axis));
    if (share === null) return [point];
    // The generator of a cylinder is parallel to the axis through the contact; a cone's runs from the apex through it to the base circle.
    const foot = vSub(at, vScale(axis, share));
    if (body.kind === 'cylinder') return [{ kind: 'segment', from: foot, to: vAdd(foot, axis), color: 'aux', dashed: true }, point];
    const left = radSub(RAD_ONE, share);
    const rim = radDiv(RAD_ONE, left);
    return rim === null
      ? [point]
      : [{ kind: 'segment', from: to, to: vAdd(to, vScale(vSub(at, to), rim)), color: 'aux', dashed: true }, point];
  });
}

/**
 * The projection rays are shown in the scene, not on the drawing: under an orthogonal
 * projection the ray goes along the line of sight and on a flat drawing converges to a
 * point. Whereas in the scene the main thing is visible — where the drawing plane stands and
 * where the figure falls.
 */
export function buildProjectionRayCues(input: {
  geometry: FigureGeometry;
  drawingBase: DrawingBase | null;
  /** The face of the figure the drawing stands on, if it stands on one. */
  baseFace: number | null;
  /** Whether a scene stands beside the drawing: without one the hints have nowhere to go. */
  shown: boolean;
}): Cue[] {
  const { geometry, drawingBase, baseFace, shown } = input;
  const plane = shown && drawingBase ? projectionPlaneOf(geometry, drawingBase) : null;
  if (!plane) return [];

  const outline = baseFace === null ? undefined : geometry.faces[baseFace]?.positions;
  const marks: Cue[] = [{ kind: 'plane', plane, outline, color: 'aux' }];
  const edges = topologyEdgeKeys(geometry.faces);
  // A ray along an edge (the lateral edge of a right prism standing on its base) is that edge:
  // drawn again as a dashed hint it would make a visible edge read as a hidden one.
  const alongEdge = (id: string, foot: (typeof geometry.points)[number]['position']): boolean =>
    geometry.points.some((other) => vEq(other.position, foot) && edges.has(id < other.id ? `${id}|${other.id}` : `${other.id}|${id}`));

  for (const point of geometry.points) {
    if (radIsZero(vDot(plane.normal, vSub(point.position, plane.point)))) continue;
    const foot = footOnPlane(point.position, plane);
    if (!foot || alongEdge(point.id, foot)) continue;
    marks.push({ kind: 'segment', from: point.position, to: foot, color: 'aux', dashed: true });
    marks.push({ kind: 'point', at: foot, color: 'aux' });
  }
  return marks;
}
