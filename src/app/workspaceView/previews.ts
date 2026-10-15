/**
 * The ghost that follows the cursor over a face, a line, a circle or a round body: where a
 * click would put a point and what the point would be called. Answered at once, not through
 * state (the highlight follows the cursor, and redrawing the page on every mouse move is
 * pointless), by the same placement functions the click itself uses — they cannot diverge.
 */

import { tr } from '../../i18n/messages';
import { vApprox } from '../../math/vec3';
import type { MeasureScale } from '../../math/dimension';
import type { ResolvedBody } from '../../model/bodies';
import { bodyClickToPointDef } from '../../model/bodySurface';
import { faceClickToPlacement, type FaceSpot, type Vec } from '../../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../../model/onSegment';
import { describeDefinition } from '../../model/sceneWording';
import { faceEdges, faceRefsForDisplay, lineNameForDisplay, pointName } from '../../model/sceneNames';
import type { ResolvedScene, Scene } from '../../model/types';
import type { BodyPreview, FacePickHit, FacePreview } from '../../scene/renderFigure';
import { bodySurfacePlacement } from '../bodySurfacePlacement';
import { circlePlacement } from '../circlePlacement';
import { pointCoordinateLabel } from './renderFigure';

/**
 * A short caption of the ghost: what will appear on click. The name of the face is not written —
 * it is already under the cursor, and a long caption would cover the drawing.
 */
function previewLabel(scene: Scene, edges: ReadonlySet<string>, spot: FaceSpot): string {
  if (spot.kind === 'existing') return pointName(scene, spot.id);
  const def = spot.def;
  if (def.kind === 'on-face') {
    const { along, across } = faceEdges(scene, def.refs);
    return tr('{{0}} по {{1}}, {{2}} по {{3}}', [def.u, along, def.v, across]);
  }
  // The ghost says the same sentence the catalogue row will say a click later, minus the
  // word «на ребре»: the line under the cursor named as the figure names it, and the end the
  // ratio is counted from spelled out, because the name no longer carries that end.
  if (def.kind === 'ratio') {
    return tr('{{0}}, {{1}} : {{2}} от {{3}}', [lineNameForDisplay(scene, def.a, def.b), def.m, def.n, pointName(scene, def.a)]);
  }
  return describeDefinition(scene, edges, def);
}

/** What every preview needs to know about the scene and the way a click is snapped. */
export interface PreviewContext {
  scene: Scene;
  faceSnap: boolean;
  /** The edges of the figure's shell, as the keys the wording asks about. */
  topologyEdges: ReadonlySet<string>;
}

export function previewFace(context: PreviewContext, ids: string[], hit: FacePickHit): FacePreview | null {
  const displayIds = faceRefsForDisplay(context.scene, ids);
  const cornerById = new Map(ids.map((id, index) => [id, hit.corners[index]] as const));
  const corners = displayIds.map((id) => cornerById.get(id)).filter((corner): corner is [number, number, number] => corner !== undefined);
  if (corners.length !== displayIds.length) return null;
  const placement = faceClickToPlacement({ ids: displayIds, corners, at: hit.at }, { snap: context.faceSnap });
  if (!placement) return null;
  return { at: [...placement.at], label: previewLabel(context.scene, context.topologyEdges, placement.spot) };
}

export function previewSegment(
  context: PreviewContext & {
    resolved: ResolvedScene;
    crossingsOn: (ids: readonly string[]) => readonly SegmentCrossing[] | undefined;
  },
  ids: string[],
  at: [number, number, number],
): FacePreview | null {
  const from = context.resolved.byId.get(ids[0])?.position;
  const to = context.resolved.byId.get(ids[1])?.position;
  if (!from || !to) return null;
  const placement = segmentClickToPlacement(
    {
      a: ids[0],
      b: ids[1],
      from: vApprox(from),
      to: vApprox(to),
      at,
      crossings: context.crossingsOn(ids),
    },
    { snap: context.faceSnap },
  );
  if (!placement) return null;
  return { at: [...placement.at], label: previewLabel(context.scene, context.topologyEdges, placement.spot) };
}

export function previewCircle(
  context: { scene: Scene; faceSnap: boolean; hiddenPoints: ReadonlySet<string> },
  id: string,
  at: Vec,
): FacePreview | null {
  const placement = circlePlacement(context.scene, id, at, { snap: context.faceSnap }, context.hiddenPoints);
  return placement ? { at: vApprox(placement.position), label: tr('точка на окружности') } : null;
}

export function previewBody(
  context: { scene: Scene; faceSnap: boolean; hiddenPoints: ReadonlySet<string>; bodies: readonly ResolvedBody[]; scale: MeasureScale },
  id: string,
  hit: { at: [number, number, number] },
): BodyPreview | null {
  const geometry = context.bodies.find((body) => body.id === id)?.geometry;
  if (!geometry) return null;
  const def = bodyClickToPointDef(id, geometry, hit.at, undefined, { snap: context.faceSnap });
  if (!def) return null;
  const placement = bodySurfacePlacement(context.scene, def, hit.at, context.hiddenPoints);
  if (!placement) return null;
  return {
    at: vApprox(placement.position),
    label: pointCoordinateLabel(placement.position, context.scale),
    surface: placement.surface,
  };
}
