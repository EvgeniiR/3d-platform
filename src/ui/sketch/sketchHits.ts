/**
 * What stands under a pointer, or inside a drag rectangle, on the “Sketch” page.
 *
 * Pure functions of the sketch and a `SketchView` (the screen ↔ sketch mapping), so the
 * priorities and tolerances are checked in node tests instead of through a browser. A hit is
 * measured in screen pixels where the drawing has a fixed on-screen size (the `pickRadiusPx`
 * of the pointer kind) and in sketch units where the target is text or an outline, with the
 * same pixel radius converted through the view.
 */

import type { SketchSelection } from '../../app/sketchSelection';
import { sketchBlobFrame } from '../../model/sketch';
import type {
  Sketch,
  SketchAngle,
  SketchArea,
  SketchBlob,
  SketchCircle,
  SketchLabel,
  SketchLine,
  SketchPoint,
  SketchStroke,
} from '../../model/types';
import { pickRadiusPx } from '../../input/gesture';
import { tr } from '../../i18n/messages';
import { screenSegmentDistance } from '../flat';
import { angleMark, angleMarkHit, angleMarkIntersectsRect } from './sketchAngle';
import { smoothClosedPoints } from './sketchCloud';
import {
  ellipseOutlineDistance,
  ellipseOutlineIntersectsRect,
  expandedSketchRect,
  lineCaptionAnchor,
  lineDisplayEnds,
  pointInRect,
  polygonIntersectsRect,
  polylineIntersectsRect,
  rectFromPoints,
  segmentIntersectsRect,
  sketchBlobLabelAnchor,
  sketchLineRelationPaths,
  sketchLineRelationPolylines,
  sketchPlacedTextAnchor,
  sketchPlacedTextBounds,
  sketchPlacedTextInkBounds,
  sketchRectDistance,
  sketchRectsIntersect,
  sketchTextBounds,
  sketchTextTargetContains,
  sketchVisibleLineSegments,
  smoothClosedIntersectsRect,
  smoothOpenIntersectsRect,
  type SketchRect,
} from './sketchGeometry';
import { pointInPolygon } from '../polygonHit';
import { pickBlobWithLabelTargets } from './sketchPick';
import { smoothOpenPoints } from './sketchStroke';
import { SKETCH_UNIT as UNIT } from './SketchArtwork';
import { blobHandleGeometry, circleHandleGeometry, type TransformPayload } from './sketchTransform';
import type { SketchPointer, Pt2, SketchView } from './sketchView';

/** Where every plane letter is written, and whether it was carried off its own cloud. */
interface BlobLabelTarget {
  blob: SketchBlob;
  bounds: SketchRect;
  exterior: boolean;
}

/**
 * The lookups every hit test shares, computed once per sketch.
 *
 * Both ways of selecting a cloud, a pointer click (`pickBlobWithLabelTargets`) and a marquee
 * (`objectsInRect`), read `blobLabelTargets`: a letter still sitting inside its own cloud must
 * not win a click while losing the equivalent rectangle.
 */
export interface PreparedSketch {
  sketch: Sketch;
  pointsById: ReadonlyMap<string, SketchPoint>;
  blobIds: ReadonlySet<string>;
  blobLabelTargets: readonly BlobLabelTarget[];
}

export function prepareSketch(sketch: Sketch): PreparedSketch {
  const pointsById = new Map(sketch.points.map((point) => [point.id, point]));
  const visibleLineSegments = sketchVisibleLineSegments(sketch);
  const blobLabelTargets = sketch.blobs.flatMap((blob): BlobLabelTarget[] => {
    const automatic = sketchBlobLabelAnchor(blob.path, visibleLineSegments, UNIT * 0.9);
    const bounds = sketchPlacedTextBounds(automatic, blob.label, UNIT * 1.5, 'middle', blob.labelPlacement);
    if (!bounds) return [];
    const anchor = sketchPlacedTextAnchor(automatic, blob.labelPlacement);
    return [{ blob, bounds, exterior: !pointInPolygon(anchor, smoothClosedPoints(blob.path)) }];
  });
  return { sketch, pointsById, blobIds: new Set(sketch.blobs.map((blob) => blob.id)), blobLabelTargets };
}

/** The box of a point's name, with its default place next to the point. */
function pointNameBounds(point: SketchPoint): SketchRect | null {
  return sketchPlacedTextBounds([point.x + UNIT * 0.3, point.y + UNIT * 0.3], point.name, UNIT, 'start', point.labelPlacement);
}

/** Where the letters of a point's name are inked, within `pointNameBounds`. */
function pointNameInk(point: SketchPoint): SketchRect | null {
  return sketchPlacedTextInkBounds([point.x + UNIT * 0.3, point.y + UNIT * 0.3], point.name, UNIT, 'start', point.labelPlacement);
}

function lineCaptionBounds(line: SketchLine, a: SketchPoint, b: SketchPoint): SketchRect | null {
  return line.caption
    ? sketchPlacedTextBounds(lineCaptionAnchor([a.x, a.y], [b.x, b.y]), line.caption, UNIT * 0.9, 'middle', line.labelPlacement)
    : null;
}

function lineRelationPolylines(prepared: PreparedSketch, line: SketchLine, a: SketchPoint, b: SketchPoint): readonly (readonly Pt2[])[] {
  const paths = sketchLineRelationPaths(
    [a.x, a.y],
    [b.x, b.y],
    line,
    !!line.perpendicularTo && prepared.blobIds.has(line.perpendicularTo.blobId),
  );
  return sketchLineRelationPolylines(paths);
}

function labelBounds(label: SketchLabel): SketchRect {
  return label.text.trim() === ''
    ? sketchTextBounds([label.x + UNIT * 0.65, label.y], tr('надпись…'), UNIT * 0.85)
    : sketchTextBounds([label.x, label.y], label.text, UNIT * 0.95);
}

function areaPolygon(prepared: PreparedSketch, area: SketchArea): Pt2[] | null {
  const polygon = area.points.flatMap((id) => {
    const point = prepared.pointsById.get(id);
    return point ? [[point.x, point.y] as Pt2] : [];
  });
  return polygon.length === area.points.length ? polygon : null;
}

/** A point under the pointer and the screen pixels from the pointer to its dot, or to the ink of its name (zero on it). */
interface PointHit {
  point: SketchPoint;
  pixels: number;
}

/**
 * The nearest dot within the pick radius, and the name under the pointer: its box padded by the
 * same radius. Two names can overlap where their points sit close together; that is resolved by
 * the letter the teacher actually aimed at, the one whose box the pointer is deepest inside, not
 * by an order nothing on the paper shows.
 */
function pointHits(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): { dot: PointHit | null; name: PointHit | null } {
  const screenPointer: Pt2 = [pointer.clientX, pointer.clientY];
  const radius = pickRadiusPx(pointer.pointerType);
  const modelPointer = view.toModel(pointer);
  const modelRadius = radius * view.unitsPerPixel;
  let dot: PointHit | null = null;
  let name: (PointHit & { offset: number }) | null = null;
  for (const point of prepared.sketch.points) {
    const screen = view.toScreen([point.x, point.y]);
    if (!screen) continue;
    const distance = Math.hypot(screenPointer[0] - screen[0], screenPointer[1] - screen[1]);
    if (distance <= radius && (!dot || distance < dot.pixels)) dot = { point, pixels: distance };
    const bounds = pointNameBounds(point);
    if (modelPointer && bounds && sketchTextTargetContains(modelPointer, bounds, modelRadius)) {
      const centre: Pt2 = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
      const offset = Math.hypot(modelPointer[0] - centre[0], modelPointer[1] - centre[1]);
      const ink = pointNameInk(point);
      const pixels = ink ? sketchRectDistance(modelPointer, ink) / view.unitsPerPixel : 0;
      if (!name || offset < name.offset) name = { point, offset, pixels };
    }
  }
  return { dot, name };
}

/** The point whose name or dot is under the pointer; a name wins over a dot. */
export function pointAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchPoint | null {
  const { dot, name } = pointHits(prepared, view, pointer);
  return name?.point ?? dot?.point ?? null;
}

/** The line under the pointer: its stroke, its relation marks (ticks, arrows) or its caption. */
export function lineAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchLine | null {
  return lineHit(prepared, view, pointer)?.line ?? null;
}

/** The same line with the screen distance from the pointer to what was hit (to the caption's box, for a caption). */
function lineHit(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): { line: SketchLine; pixels: number } | null {
  const screenPointer: Pt2 = [pointer.clientX, pointer.clientY];
  const radius = pickRadiusPx(pointer.pointerType);
  const modelPointer = view.toModel(pointer);
  const modelRadius = radius * view.unitsPerPixel;
  let nearest: { line: SketchLine; distance: number } | null = null;
  let captionHit: { line: SketchLine; pixels: number } | null = null;
  for (const line of prepared.sketch.lines) {
    const a = prepared.pointsById.get(line.a);
    const b = prepared.pointsById.get(line.b);
    if (!a || !b) continue;
    const [fromModel, toModel] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
    const from = view.toScreen(fromModel);
    const to = view.toScreen(toModel);
    if (!from || !to) continue;
    const distance = screenSegmentDistance(screenPointer, from, to);
    if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { line, distance };
    for (const path of lineRelationPolylines(prepared, line, a, b)) {
      for (let index = 0; index + 1 < path.length; index += 1) {
        const markFrom = view.toScreen(path[index]);
        const markTo = view.toScreen(path[index + 1]);
        if (!markFrom || !markTo) continue;
        const markDistance = screenSegmentDistance(screenPointer, markFrom, markTo);
        if (markDistance <= radius && (!nearest || markDistance < nearest.distance)) nearest = { line, distance: markDistance };
      }
    }
    const captionBounds = lineCaptionBounds(line, a, b);
    if (modelPointer && captionBounds && sketchTextTargetContains(modelPointer, captionBounds, modelRadius)) {
      captionHit = { line, pixels: sketchRectDistance(modelPointer, captionBounds) / view.unitsPerPixel };
    }
  }
  // Captions are painted after their line and can sit well away from its centreline;
  // treating the visible text as part of the owner keeps the far edge selectable.
  return captionHit ?? (nearest ? { line: nearest.line, pixels: nearest.distance } : null);
}

/**
 * The angle mark under the pointer: the hit is computed against the arc itself (or the little
 * square), not the whole angle, with the mark radius converted to screen points so that the
 * drawing and the hit speak of one and the same arc. The mark is drawn over the lines, so
 * `objectAt` checks it before them.
 */
export function angleAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchAngle | null {
  const screenPointer: Pt2 = [pointer.clientX, pointer.clientY];
  const radius = pickRadiusPx(pointer.pointerType);
  const perUnit = view.unitsPerPixel;
  if (perUnit <= 0) return null;
  const modelPointer = view.toModel(pointer);
  for (const angle of prepared.sketch.angles) {
    const vertex = prepared.pointsById.get(angle.vertex);
    const a = prepared.pointsById.get(angle.a);
    const b = prepared.pointsById.get(angle.b);
    if (!vertex || !a || !b) continue;
    const sv = view.toScreen([vertex.x, vertex.y]);
    const sa = view.toScreen([a.x, a.y]);
    const sb = view.toScreen([b.x, b.y]);
    if (!sv || !sa || !sb) continue;
    if (modelPointer && angle.label && !angle.labelPlacement?.hidden) {
      const modelMark = angleMark([vertex.x, vertex.y], [a.x, a.y], [b.x, b.y], UNIT * 1.1, { arcs: angle.arcs, square: angle.square });
      const bounds = modelMark ? sketchPlacedTextBounds(modelMark.labelAt, angle.label, UNIT * 0.9, 'middle', angle.labelPlacement) : null;
      if (bounds && sketchTextTargetContains(modelPointer, bounds, radius * perUnit)) return angle;
    }
    const markRadius = (UNIT * 1.1) / perUnit;
    if (angleMarkHit(sv, sa, sb, markRadius, { arcs: angle.arcs, square: angle.square }, screenPointer, radius)) return angle;
  }
  return null;
}

/** The nearest pencil stroke under the pointer, by the links of its polyline as a line is by its segment. */
export function strokeAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchStroke | null {
  return strokeHit(prepared, view, pointer)?.stroke ?? null;
}

function strokeHit(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): { stroke: SketchStroke; pixels: number } | null {
  const screenPointer: Pt2 = [pointer.clientX, pointer.clientY];
  const radius = pickRadiusPx(pointer.pointerType);
  let nearest: { stroke: SketchStroke; distance: number } | null = null;
  for (const stroke of prepared.sketch.strokes) {
    const visiblePath = smoothOpenPoints(stroke.path);
    for (let index = 0; index < visiblePath.length - 1; index += 1) {
      const from = view.toScreen(visiblePath[index]);
      const to = view.toScreen(visiblePath[index + 1]);
      if (!from || !to) continue;
      const distance = screenSegmentDistance(screenPointer, from, to);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { stroke, distance };
    }
  }
  return nearest ? { stroke: nearest.stroke, pixels: nearest.distance } : null;
}

/**
 * The nearest circle by its outline, not by the disc inside: a sketch circle is a line, not a
 * fill, and a click in its middle should go to whatever is drawn there.
 */
export function circleAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchCircle | null {
  return circleHit(prepared, view, pointer)?.circle ?? null;
}

function circleHit(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): { circle: SketchCircle; pixels: number } | null {
  const spot = view.toModel(pointer);
  if (!spot) return null;
  const radius = pickRadiusPx(pointer.pointerType) * view.unitsPerPixel;
  let nearest: { circle: SketchCircle; distance: number } | null = null;
  for (const circle of prepared.sketch.circles) {
    const distance = ellipseOutlineDistance(spot, circle);
    if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { circle, distance };
  }
  return nearest ? { circle: nearest.circle, pixels: nearest.distance / view.unitsPerPixel } : null;
}

/** The free text whose box (or, while empty, anchor mark) is under the pointer; the nearest anchor wins. */
export function labelAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchLabel | null {
  const spot = view.toModel(pointer);
  if (!spot) return null;
  const radius = pickRadiusPx(pointer.pointerType) * view.unitsPerPixel;
  let nearest: { label: SketchLabel; distance: number } | null = null;
  for (const label of prepared.sketch.labels) {
    const hitsText = pointInRect(spot, expandedSketchRect(labelBounds(label), radius));
    const hitsEmptyAnchor = label.text.trim() === '' && Math.hypot(spot[0] - label.x, spot[1] - label.y) <= UNIT * 0.42 + radius;
    if (!hitsText && !hitsEmptyAnchor) continue;
    const distance = Math.hypot(spot[0] - label.x, spot[1] - label.y);
    if (!nearest || distance < nearest.distance) nearest = { label, distance };
  }
  return nearest?.label ?? null;
}

/**
 * The smallest cloud containing the spot wins (`pickBlob`'s doc comment), not the last one
 * drawn: a small plane cut from a bigger one stays reachable everywhere it visibly sits on top
 * of the bigger cloud.
 */
export function blobAt(prepared: PreparedSketch, view: SketchView, spot: Pt2 | null, pointerType = 'mouse'): SketchBlob | null {
  if (!spot) return null;
  const modelRadius = pickRadiusPx(pointerType) * view.unitsPerPixel;
  return pickBlobWithLabelTargets(spot, prepared.sketch.blobs, prepared.blobLabelTargets, modelRadius);
}

/** The area containing the spot; of overlapping ones, the last drawn. */
export function areaAt(prepared: PreparedSketch, spot: Pt2 | null): SketchArea | null {
  if (!spot) return null;
  for (let index = prepared.sketch.areas.length - 1; index >= 0; index -= 1) {
    const area = prepared.sketch.areas[index];
    const polygon = areaPolygon(prepared, area);
    if (polygon && pointInPolygon(spot, polygon)) return area;
  }
  return null;
}

/**
 * What stands under the pointer, with the priority every drawing uses: point, angle mark, line, stroke, circle, text, area, cloud.
 *
 * A point stays easy to grab: the letter the pointer is on, then a dot within the pick radius. A
 * name's target, though, is padded by that radius (on a board a field far wider than the letter),
 * and where the padding covers the stroke of a line, a pencil stroke or a circle, the pointer
 * belongs to the nearer of the two by real distance: the middle of a short line selects the line.
 */
export function objectAt(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): SketchSelection | null {
  const { dot, name } = pointHits(prepared, view, pointer);
  const point =
    name && name.pixels === 0 ? name : (dot ?? (name && name.pixels <= thinObjectPixels(prepared, view, pointer) ? name : null));
  if (point) return { kind: 'point', id: point.point.id };
  const angle = angleAt(prepared, view, pointer);
  if (angle) return { kind: 'angle', id: angle.id };
  const line = lineAt(prepared, view, pointer);
  if (line) return { kind: 'line', id: line.id };
  const stroke = strokeAt(prepared, view, pointer);
  if (stroke) return { kind: 'stroke', id: stroke.id };
  const circle = circleAt(prepared, view, pointer);
  if (circle) return { kind: 'circle', id: circle.id };
  const label = labelAt(prepared, view, pointer);
  if (label) return { kind: 'label', id: label.id };
  const spot = view.toModel(pointer);
  const area = areaAt(prepared, spot);
  if (area) return { kind: 'area', id: area.id };
  const blob = blobAt(prepared, view, spot, pointer.pointerType);
  if (blob) return { kind: 'blob', id: blob.id };
  return null;
}

/** Screen pixels from the pointer to the nearest line, pencil stroke or circle it is on; infinite when it is on none. */
function thinObjectPixels(prepared: PreparedSketch, view: SketchView, pointer: SketchPointer): number {
  return Math.min(
    lineHit(prepared, view, pointer)?.pixels ?? Infinity,
    strokeHit(prepared, view, pointer)?.pixels ?? Infinity,
    circleHit(prepared, view, pointer)?.pixels ?? Infinity,
  );
}

/**
 * The handle of the one selected circle or cloud under the pointer, as the start of a
 * transform drag. `handleGap` is the stem length of the rotate handle, in sketch units.
 */
export function transformHandleAt(
  prepared: PreparedSketch,
  view: SketchView,
  pointer: SketchPointer,
  selections: readonly SketchSelection[],
  handleGap: number,
): TransformPayload | null {
  if (selections.length !== 1) return null;
  const selected = selections[0];
  const spot = view.toModel(pointer);
  if (!spot) return null;
  const radius = pickRadiusPx(pointer.pointerType) + 4;
  const hit = (point: Pt2): boolean => {
    const screen = view.toScreen(point);
    return !!screen && Math.hypot(pointer.clientX - screen[0], pointer.clientY - screen[1]) <= radius;
  };
  if (selected.kind === 'circle') {
    const circle = prepared.sketch.circles.find((item) => item.id === selected.id);
    if (!circle) return null;
    const handles = circleHandleGeometry(circle, handleGap);
    if (hit(handles.rotate)) return { kind: 'circle-rotate', circle, start: spot };
    if (hit(handles.x)) return { kind: 'circle-x', circle, start: spot };
    if (hit(handles.y)) return { kind: 'circle-y', circle, start: spot };
  }
  if (selected.kind === 'blob') {
    const blob = prepared.sketch.blobs.find((item) => item.id === selected.id);
    const frame = blob ? sketchBlobFrame(blob) : null;
    if (!blob || !frame) return null;
    const handles = blobHandleGeometry(frame, handleGap);
    if (hit(handles.rotate)) return { kind: 'blob-rotate', blob, start: spot, frame };
    if (hit(handles.resize)) return { kind: 'blob-resize', blob, start: spot, frame };
  }
  return null;
}

/** Every object whose bounds touch the rectangle spanned by two sketch points (marquee selection). */
export function objectsInRect(prepared: PreparedSketch, one: Pt2, two: Pt2): SketchSelection[] {
  const { sketch } = prepared;
  const area = rectFromPoints(one, two);
  const picked: SketchSelection[] = [];
  for (const point of sketch.points) {
    const nameBounds = pointNameBounds(point);
    if (pointInRect([point.x, point.y], area) || (nameBounds && sketchRectsIntersect(area, nameBounds))) {
      picked.push({ kind: 'point', id: point.id });
    }
  }
  for (const line of sketch.lines) {
    const a = prepared.pointsById.get(line.a);
    const b = prepared.pointsById.get(line.b);
    if (!a || !b) continue;
    const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
    const captionBounds = lineCaptionBounds(line, a, b);
    const hitsCaption = captionBounds ? sketchRectsIntersect(area, captionBounds) : false;
    const hitsRelation = lineRelationPolylines(prepared, line, a, b).some((path) => polylineIntersectsRect(path, area));
    if (segmentIntersectsRect(from, to, area) || hitsCaption || hitsRelation) picked.push({ kind: 'line', id: line.id });
  }
  // A moved plane label is foreground ink, just like it is for direct pointer picking. If a
  // narrow marquee reaches that label while lying over another cloud, selecting the
  // background cloud as well would make the label owner's inspector unreachable, so the
  // cloud layer prefers the exterior-label owners; the other kinds keep the usual rules.
  const foregroundBlobLabels = new Set(
    prepared.blobLabelTargets
      .filter((target) => target.exterior && sketchRectsIntersect(area, target.bounds))
      .map((target) => target.blob.id),
  );
  for (const blob of sketch.blobs) {
    const target = prepared.blobLabelTargets.find((candidate) => candidate.blob.id === blob.id);
    const hitsLabel = !!(target && sketchRectsIntersect(area, target.bounds));
    if (foregroundBlobLabels.size > 0 ? foregroundBlobLabels.has(blob.id) : smoothClosedIntersectsRect(blob.path, area) || hitsLabel) {
      picked.push({ kind: 'blob', id: blob.id });
    }
  }
  for (const label of sketch.labels) {
    if (pointInRect([label.x, label.y], area) || sketchRectsIntersect(area, labelBounds(label)))
      picked.push({ kind: 'label', id: label.id });
  }
  for (const stroke of sketch.strokes) if (smoothOpenIntersectsRect(stroke.path, area)) picked.push({ kind: 'stroke', id: stroke.id });
  for (const circle of sketch.circles) {
    if (ellipseOutlineIntersectsRect(circle, area)) picked.push({ kind: 'circle', id: circle.id });
  }
  for (const angle of sketch.angles) {
    const vertex = prepared.pointsById.get(angle.vertex);
    const a = prepared.pointsById.get(angle.a);
    const b = prepared.pointsById.get(angle.b);
    if (!vertex || !a || !b) continue;
    const shape = { arcs: angle.arcs, square: angle.square };
    const mark = angleMark([vertex.x, vertex.y], [a.x, a.y], [b.x, b.y], UNIT * 1.1, shape);
    const bounds =
      mark && angle.label ? sketchPlacedTextBounds(mark.labelAt, angle.label, UNIT * 0.9, 'middle', angle.labelPlacement) : null;
    const hitsLabel = !!(bounds && sketchRectsIntersect(area, bounds));
    if (hitsLabel || angleMarkIntersectsRect([vertex.x, vertex.y], [a.x, a.y], [b.x, b.y], UNIT * 1.1, shape, area)) {
      picked.push({ kind: 'angle', id: angle.id });
    }
  }
  for (const areaObject of sketch.areas) {
    const polygon = areaPolygon(prepared, areaObject);
    if (polygon && polygonIntersectsRect(polygon, area)) picked.push({ kind: 'area', id: areaObject.id });
  }
  return picked;
}
