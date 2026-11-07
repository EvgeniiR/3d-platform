/**
 * What the net shows: the polyhedron's unfolding, the patterns of round bodies laid beside it
 * and the plan of the moving fold. Pure builders over the resolved scene and the render model.
 *
 * The isometry of the faces is mathematically exact, but the on-screen layout is numerical:
 * normals and dihedral angles are not always expressible in Σcᵢ√rᵢ. The definition of a placed
 * point stays exact.
 */

import { dimensionalPlain, type MeasureScale } from '../../math/dimension';
import { rootSumValue, rootValue, displayName } from '../../math/format';
import { radDiv, radToNumber } from '../../math/rad';
import { rat } from '../../math/rational';
import { vApprox, vLenSq, vSub } from '../../math/vec3';
import { mergeConeFoldMarks, type FoldPlan } from '../../geometry/foldPlan';
import {
  solidNetSegment,
  unfoldSolid,
  type NetMeasure,
  type NetSolid,
  type NetSurfacePosition,
  type SolidNet,
} from '../../geometry/solidNet';
import { surfaceCircles, surfaceMarks, surfaceSegments, unfoldFigure } from '../../geometry/unfold';
import type { BodyGeometry, ResolvedBody } from '../../model/bodies';
import { bodyDefChart, isBodySurfaceDef } from '../../model/bodySurface';
import { capabilityError, type FigureGeometry } from '../../model/figure';
import { measuresOfSolid } from '../../model/solidMeasures';
import type { Vec } from '../../model/onFace';
import { describeBody } from '../../model/sceneWording';
import type { Scene } from '../../model/types';
import { bodyColor } from '../../scene/palette';
// The one import line of the render types; it moves with them (`scene/renderFigure.ts`).
import type { RenderFigure } from '../../scene/renderFigure';
import type { HiddenObjects } from '../visibility';

export type Unfolding = ReturnType<typeof unfoldFigure>;

/** The net of one round body with the way it is drawn. */
interface SolidNetSheetEntry {
  id: string;
  net: SolidNet;
  solid: NetSolid;
  color: number;
  bold: boolean;
  labels: Partial<Record<NetMeasure['key'], string>>;
}

export interface SolidNetSheet {
  nets: SolidNetSheetEntry[];
  warnings: string[];
}

/** A point standing on a round body's surface, as the net places it. */
export interface NetBodyPoint {
  id: string;
  name: string;
  role: RenderFigure['points'][number]['role'];
  bodyId: string;
  /** Hiding a marker does not hide a segment that depends on it (D-055). */
  visible: boolean;
  position: NetSurfacePosition;
}

/** The same exact body converted to the numeric geometry used for net layout. */
function netSolidOf(body: BodyGeometry): NetSolid {
  const radius = Math.sqrt(Math.max(0, radToNumber(body.radiusSq)));
  if (body.kind === 'sphere') return { kind: 'sphere', radius };
  const far = body.kind === 'cone' ? body.apex : body.top;
  const height = Math.sqrt(radToNumber(vLenSq(vSub(far, body.base))));
  if (body.kind === 'frustum') return { kind: 'frustum', radius, topRadius: Math.sqrt(Math.max(0, radToNumber(body.topRadiusSq))), height };
  return { kind: body.kind, radius, height };
}

function piPlain(factor: string): string {
  return factor === '1' ? 'π' : `${factor}π`;
}

/** Exact values beside the conventional symbols on a round-solid net. */
function solidNetMeasureLabels(body: BodyGeometry, scale: MeasureScale): Partial<Record<NetMeasure['key'], string>> {
  const measures = measuresOfSolid(body);
  const circumferenceFactor = rootSumValue([{ coefficient: rat(2n), radicand: measures.radiusSq }]);
  const circumference = dimensionalPlain(piPlain(circumferenceFactor.plain), 1, scale);
  const labels: Partial<Record<NetMeasure['key'], string>> = {
    circumference: `2πr = ${circumference}`,
  };
  if (measures.heightSq) {
    labels.height = `h = ${dimensionalPlain(rootValue(measures.heightSq).plain, 1, scale)}`;
  }
  if (measures.topRadiusSq) {
    const topFactor = rootSumValue([{ coefficient: rat(2n), radicand: measures.topRadiusSq }]);
    labels.topCircumference = `2πr₂ = ${dimensionalPlain(piPlain(topFactor.plain), 1, scale)}`;
  }
  if (measures.slantSq) {
    labels.slant = `l = ${dimensionalPlain(rootValue(measures.slantSq).plain, 1, scale)}`;
    // The sector of a frustum has the angle 2π(r − r₂)/l, that of a cone 2πr/l.
    const ratio = radDiv(measures.radiusGapSq ?? measures.radiusSq, measures.slantSq);
    if (ratio) {
      const angleFactor = rootSumValue([{ coefficient: rat(2n), radicand: ratio }]);
      labels.angle = `α = ${piPlain(angleFactor.plain)}`;
    }
  }
  return labels;
}

/** The radius (both of a frustum) and the height written beside a round body on the orthographic drawing. */
function solidProjectionLabels(body: BodyGeometry, scale: MeasureScale): { radius: string; topRadius?: string; height?: string } {
  const measures = measuresOfSolid(body);
  const radius = dimensionalPlain(rootValue(measures.radiusSq).plain, 1, scale);
  return {
    radius: `r = ${radius}`,
    ...(body.kind === 'frustum' ? { topRadius: `r₂ = ${dimensionalPlain(rootValue(body.topRadiusSq).plain, 1, scale)}` } : {}),
    ...(measures.heightSq ? { height: `h = ${dimensionalPlain(rootValue(measures.heightSq).plain, 1, scale)}` } : {}),
  };
}

export function projectionBodyLabelsOf(
  bodies: readonly ResolvedBody[],
  scale: MeasureScale,
): Map<string, { radius: string; topRadius?: string; height?: string }> {
  return new Map(bodies.flatMap((body) => (body.geometry ? [[body.id, solidProjectionLabels(body.geometry, scale)] as const] : [])));
}

/** The same net, shifted to the right along the sheet. */
export function shiftNet(net: SolidNet, dx: number): SolidNet {
  const move = (at: readonly [number, number]): [number, number] => [at[0] + dx, at[1]];
  return {
    rects: net.rects.map((rect) => ({ ...rect, at: move(rect.at) })),
    sectors: net.sectors.map((sector) => ({ ...sector, center: move(sector.center) })),
    circles: net.circles.map((circle) => ({ ...circle, center: move(circle.center) })),
    measures: net.measures.map((measure) => ({ ...measure, at: move(measure.at) })),
    bounds: { min: move(net.bounds.min), max: move(net.bounds.max) },
  };
}

/** The unfolding of the figure's faces, with the reason when the figure cannot be unfolded. */
export function buildUnfolding(geometry: FigureGeometry, bodyCount: number): Unfolding {
  const built = unfoldFigure(
    geometry.faces.map((face) => ({
      ids: [...face.ids],
      corners: face.positions.map((position) => vApprox(position) as Vec),
    })),
  );
  // A scene without a polyhedron but with a round body is not an «unavailable operation»:
  // there is nothing to unfold only when there are no bodies either.
  // A «no faces» warning is out of place here: it is the body that is unfolded, not faces.
  if (geometry.faces.length === 0 && bodyCount > 0) {
    return { ...built, warning: null };
  }
  const blocked = capabilityError(geometry.analysis, 'unfolding');
  return blocked ? { ...built, warning: blocked } : built;
}

/**
 * Nets of round bodies. They are laid to the right of the polyhedron's net: the sheet is one,
 * and «unfold a cylinder inscribed in a prism» is two patterns side by side, not a choice
 * between them.
 */
export function buildSolidNetSheet(input: {
  scene: Scene;
  scale: MeasureScale;
  bodies: readonly ResolvedBody[];
  hidden: HiddenObjects;
  faceCount: number;
  unfolding: Unfolding;
}): SolidNetSheet {
  const { scene, scale, bodies, hidden, faceCount, unfolding } = input;
  const nets: SolidNetSheetEntry[] = [];
  const warnings: string[] = [];
  let right = faceCount > 0 ? unfolding.bounds.max[0] : null;
  for (const body of bodies) {
    // A hidden body gives neither a pattern nor a complaint about it: it is not on the drawing.
    if (!body.geometry || hidden.bodies.has(body.id)) continue;
    const solid = netSolidOf(body.geometry);
    const outcome = unfoldSolid(solid);
    if (!outcome.ok) {
      const source = scene.bodies.find((candidate) => candidate.id === body.id);
      const label = source ? describeBody(scene, source) : body.kind;
      warnings.push(`${label}: ${outcome.reason}`);
      continue;
    }
    const gap = Math.max(solid.radius, 1) * 0.6;
    const offset = right === null ? 0 : right + gap - outcome.net.bounds.min[0];
    const net = offset === 0 ? outcome.net : shiftNet(outcome.net, offset);
    nets.push({
      id: body.id,
      net,
      solid,
      color: bodyColor(body.color),
      bold: body.bold,
      labels: solidNetMeasureLabels(body.geometry, scale),
    });
    right = net.bounds.max[0];
  }
  return { nets, warnings };
}

/** The points that stand on a round body's surface, with where the net places them. */
export function buildNetBodyPoints(scene: Scene, hidden: HiddenObjects): NetBodyPoint[] {
  return scene.points.flatMap((point) => {
    if (!isBodySurfaceDef(point.def) || hidden.bodies.has(point.def.bodyId)) return [];
    const position = bodyDefChart(point.def);
    if (!position) return [];
    return [
      {
        id: point.id,
        name: displayName(point.name),
        role: point.role,
        bodyId: point.def.bodyId,
        // Hiding a marker does not hide a segment that depends on it (D-055). The net still
        // needs this exact surface relation to place that segment, but renders no point mark.
        visible: !hidden.points.has(point.id),
        position,
      },
    ];
  });
}

/**
 * One moving sheet for rigid polyhedron faces and every visible developable cone.
 * The key deliberately contains geometry and topology only: selection, names and
 * styling can change without throwing away a classroom demonstration in progress.
 */
export function buildFoldPlan(input: {
  scene: Scene;
  figure: RenderFigure;
  unfolding: Unfolding;
  sheet: SolidNetSheet;
  netBodyPoints: readonly NetBodyPoint[];
}): FoldPlan {
  const { scene, figure, unfolding, sheet, netBodyPoints } = input;
  const pointsById = new Map(netBodyPoints.map((point) => [point.id, point]));
  const cones = sheet.nets.flatMap((entry) => {
    if (entry.solid.kind !== 'cone' && entry.solid.kind !== 'frustum') return [];
    const body = figure.bodies.find((candidate) => candidate.id === entry.id);
    if (!body || (body.solid.kind !== 'cone' && body.solid.kind !== 'frustum')) return [];
    const source = scene.bodies.find((candidate) => candidate.id === entry.id);
    const anchorPositions: { id: string; position: NetSurfacePosition }[] =
      source?.kind === 'cone'
        ? [
            { id: source.apex, position: { surface: 'side', chart: 'positive', u: 0, v: 0, t: 1 } },
            { id: source.base, position: { surface: 'base', u: 0, v: 0 } },
          ]
        : source?.kind === 'frustum'
          ? [
              { id: source.base, position: { surface: 'base', u: 0, v: 0 } },
              { id: source.top, position: { surface: 'top', u: 0, v: 0 } },
            ]
          : [];
    const anchorMarks = anchorPositions.flatMap(({ id, position }) => {
      const point = figure.points.find((candidate) => candidate.id === id);
      return point ? [{ id, name: point.name, role: point.role, position }] : [];
    });
    const surfaceMarkList = netBodyPoints.flatMap((point) =>
      point.bodyId === entry.id && point.visible ? [{ id: point.id, name: point.name, role: point.role, position: point.position }] : [],
    );
    const marks = mergeConeFoldMarks(anchorMarks, surfaceMarkList);
    const segments = figure.segments.flatMap((segment) => {
      if (segment.kind !== 'drawn') return [];
      const first = pointsById.get(segment.aId);
      const second = pointsById.get(segment.bId);
      if (!first || !second || first.bodyId !== entry.id || second.bodyId !== entry.id) return [];
      return solidNetSegment(entry.net, entry.solid, first.position, second.position)
        ? [{ id: segment.id, first: first.position, second: second.position }]
        : [];
    });
    // A frustum folds as part of its whole cone, whose apex lies above the upper base on the same axis.
    const solid = body.solid;
    const apex: Vec =
      solid.kind === 'cone'
        ? solid.apex
        : (solid.base.map(
            (value, index) => value + ((solid.top[index] - value) * solid.radius) / (solid.radius - solid.topRadius),
          ) as unknown as Vec);
    return [
      {
        id: entry.id,
        apex,
        base: solid.base,
        radius: solid.radius,
        ...(solid.kind === 'frustum' ? { topRadius: solid.topRadius } : {}),
        net: entry.net,
        color: body.color,
        marks,
        segments,
      },
    ];
  });

  const polyhedron = {
    marks: surfaceMarks(
      unfolding,
      figure.points.map((point) => ({
        id: point.id,
        name: point.name,
        role: point.role,
        at: point.xyz as Vec,
        faceIds: point.faceIds,
      })),
    ),
    segments: surfaceSegments(
      unfolding,
      figure.segments
        .filter((segment) => segment.kind === 'drawn')
        .map((segment) => ({ id: segment.id, a: segment.a as Vec, b: segment.b as Vec, faceIds: segment.faceIds })),
    ),
    circles: surfaceCircles(
      unfolding,
      figure.circles.map((circle) => ({
        id: circle.id,
        faceIds: circle.faceIds,
        center: circle.center as Vec,
        radius: circle.radius,
      })),
    ),
  };
  const key = JSON.stringify({
    faces: unfolding.faces.map((face) => ({ ids: face.ids, flat: face.flat, frame: face.frame })),
    cones: cones.map((cone) => ({
      id: cone.id,
      apex: cone.apex,
      base: cone.base,
      radius: cone.radius,
      topRadius: cone.topRadius,
      sector: cone.net.sectors[0],
      circles: cone.net.circles,
    })),
  });
  return { key, unfolding, polyhedron, cones };
}
