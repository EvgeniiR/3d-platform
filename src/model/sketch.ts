/**
 * Pure operations on a `Sketch`: the flat, non-exact «Набросок» page of the document.
 *
 * A sketch is a schematic textbook drawing, not geometry: points sit wherever the
 * teacher put them, a line is solid or dashed by choice, and a "plane" is a labelled
 * freehand cloud, never a face. Nothing here computes a position from another position
 * — there is no expression, no convex hull, no resolver — so every function only ever
 * reads the numbers already stored and writes a new `Sketch` back.
 *
 * The module has no road to a solver, `StatementReference`, or coordinate export: it
 * imports nothing from `./scene`, `../solve` or `../geometry`, and nothing outside this
 * file has a reason to import from here except the sketch panel and the document layer.
 * That import boundary is the product boundary from the schematic-diagrams proposal,
 * made structural rather than just promised.
 */

import type {
  Sketch,
  SketchAngle,
  SketchBlob,
  SketchCircle,
  SketchLabel,
  SketchLine,
  SketchPoint,
  SketchStroke,
} from './types';

export function emptySketch(): Sketch {
  return { points: [], lines: [], blobs: [], labels: [], strokes: [], circles: [], angles: [] };
}

/**
 * The kinds of object a sketch holds — the one list every "which object is this" switch
 * in the feature is written against: the workspace selection (`app/sketchSelection.ts`),
 * the drag targets (`SketchDragTarget` in `app/store.ts`), and `setSketchAccent` below.
 * Naming them once here is what makes adding a kind a compile error in each of those
 * places rather than a silently missing branch.
 */
export type SketchObjectKind = 'point' | 'line' | 'blob' | 'label' | 'stroke' | 'circle' | 'angle';

/**
 * True when a teacher has drawn nothing yet. Lines never need a check of their own: a
 * line only ever names points that exist (`deleteSketchPoint` removes every line that
 * named a deleted point), so an empty `points` list already implies an empty `lines`
 * list. Used to decide whether a destructive whole-sketch action needs a confirmation
 * (`sketchPresetReplacementConfirmation`/`sketchClearConfirmation` in
 * `app/sketchPresetChange.ts`) — nothing is lost by replacing or clearing a sketch that
 * looks exactly like this. Also gates whether «Очистить набросок» is offered at all
 * (`SketchOverview` in `ui/SketchInspector.tsx`): an action that could only ever do
 * nothing must not sit there looking available.
 */
export function isSketchEmpty(sketch: Sketch): boolean {
  return sketch.points.length === 0
    && sketch.blobs.length === 0
    && sketch.labels.length === 0
    && sketch.strokes.length === 0
    && sketch.circles.length === 0;
}

/**
 * The rectangle every visible sketch object sits in, or `null` when there is nothing to
 * bound. Shared by `SketchPanel`'s «вписать» (fit to content) and the preset picker's
 * preview frame, so the two ways of asking "what does this sketch occupy" agree.
 */
export function sketchBounds(sketch: Sketch): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const spots: [number, number][] = [
    ...sketch.points.map((point): [number, number] => [point.x, point.y]),
    ...sketch.labels.map((label): [number, number] => [label.x, label.y]),
    ...sketch.blobs.flatMap((blob) => blob.path),
    ...sketch.strokes.flatMap((stroke) => stroke.path),
    // A circle is bounded by its own box, not by its centre: fitting to a drawing that is
    // one big circle must show the circle, not a point in the middle of it.
    ...sketch.circles.flatMap((circle): [number, number][] => [
      [circle.cx - circle.rx, circle.cy - circle.ry],
      [circle.cx + circle.rx, circle.cy + circle.ry],
    ]),
  ];
  // Angle marks sit at points that are already in the list above, so they add nothing.
  if (spots.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of spots) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Letters offered for a new sketch point — same alphabet `suggestVertexName` in
 * `model/scene.ts` offers a new vertex (skipping I, J, O: too easily read as 1 or 0),
 * but counted in the sketch's own namespace. A sketch point starts again at «A» even
 * when the figure already has an A: the label is what tells a teacher a schematic point
 * from a real vertex, so reusing the figure's count would erase exactly that signal.
 */
const SKETCH_POINT_LETTERS = 'ABCDEFGHKLMNPQRSTUVWXYZ'.split('');

export function nextSketchPointName(sketch: Sketch): string {
  const used = new Set(sketch.points.map((point) => point.name));
  for (const letter of SKETCH_POINT_LETTERS) {
    if (!used.has(letter)) return letter;
  }
  for (let index = 1; index < 100; index += 1) {
    for (const letter of SKETCH_POINT_LETTERS) {
      const candidate = `${letter}${index}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return `P${sketch.points.length + 1}`;
}

/**
 * Letters offered for a new plane cloud: the Greek ones a textbook uses for a plane,
 * in their usual order. A plane in the reference is never unlabelled — «α» is how the
 * statement refers to it — so a new cloud is born named, exactly as a new sketch point is
 * born «A» rather than waiting for the teacher to think of a name.
 */
const SKETCH_BLOB_LETTERS = ['α', 'β', 'γ', 'δ', 'ε', 'σ', 'τ', 'φ', 'ω'];

export function nextSketchBlobLabel(sketch: Sketch): string {
  const used = new Set(sketch.blobs.map((blob) => blob.label));
  for (const letter of SKETCH_BLOB_LETTERS) {
    if (!used.has(letter)) return letter;
  }
  for (let index = 1; index < 100; index += 1) {
    for (const letter of SKETCH_BLOB_LETTERS) {
      const candidate = `${letter}${index}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return '';
}

/** A free id within one list: `prefix-1`, `prefix-2`, … — the first one nothing already uses. */
function nextId(prefix: string, used: ReadonlySet<string>): string {
  let index = used.size + 1;
  let id = `${prefix}-${index}`;
  while (used.has(id)) {
    index += 1;
    id = `${prefix}-${index}`;
  }
  return id;
}

// ───────────────────────────── points ─────────────────────────────

/**
 * `origin` is left unset by every caller that places a point on purpose — `add-sketch-point`
 * in `app/store.ts`, and every preset in `model/sketchPresets.ts` — and passed as `'line'`
 * only from `sketch-draw-at`, the one place a point is a line's own by-product rather than
 * something the teacher asked for in its own right. See `SketchPoint.origin`.
 */
export function addSketchPoint(
  sketch: Sketch,
  x: number,
  y: number,
  name?: string,
  origin?: 'line',
): { sketch: Sketch; id: string } {
  const id = nextId('sk-p', new Set(sketch.points.map((point) => point.id)));
  const point: SketchPoint = {
    id,
    name: name ?? nextSketchPointName(sketch),
    x,
    y,
    ...(origin ? { origin } : {}),
  };
  return { sketch: { ...sketch, points: [...sketch.points, point] }, id };
}

/**
 * The point already standing exactly at `x, y`, if any — the one "this spot is taken" test
 * the page has, shared by every caller that puts a point somewhere: a tap with «Поставить
 * точку» (`add-sketch-point`) and «Добавить середину» (`add-sketch-midpoint`), both in
 * `app/store.ts`, plus the inspector button that greys itself out rather than offering an
 * action that could only refuse.
 *
 * Exact equality, not a radius: this answers "would this be a second point at the very same
 * coordinate", which is a question about the numbers, not about how near the teacher aimed.
 * How near counts as aiming *at* a point is a different question with a different answer,
 * and it lives where the pointer is (`pointUnderPointer` in `ui/sketchSnap.ts`).
 */
export function sketchPointAt(sketch: Sketch, x: number, y: number): SketchPoint | undefined {
  return sketch.points.find((point) => point.x === x && point.y === y);
}

export function moveSketchPoint(sketch: Sketch, id: string, x: number, y: number): Sketch {
  return { ...sketch, points: sketch.points.map((point) => (point.id === id ? { ...point, x, y } : point)) };
}

export function renameSketchPoint(sketch: Sketch, id: string, name: string): Sketch {
  return { ...sketch, points: sketch.points.map((point) => (point.id === id ? { ...point, name } : point)) };
}

/**
 * Deleting a point also deletes every line that named it as an end, and every angle mark
 * written in terms of it — the same "what disappears with this" question `withoutPoint` in
 * `model/scene.ts` asks about a scene point, asked here about a sketch point instead. An
 * angle mark has no meaning at all without its three points (there is no corner left to
 * draw an arc in), so it goes whichever of the three is deleted. Blobs, labels, strokes and
 * circles never reference a point id, so they are never touched by this.
 */
export function deleteSketchPoint(sketch: Sketch, id: string): Sketch {
  return {
    ...sketch,
    points: sketch.points.filter((point) => point.id !== id),
    lines: sketch.lines.filter((line) => line.a !== id && line.b !== id),
    angles: sketch.angles.filter((angle) => angle.vertex !== id && angle.a !== id && angle.b !== id),
  };
}

// ───────────────────────────── lines ─────────────────────────────

/**
 * A line between two sketch points — `null` when there is nothing sensible to draw:
 * the ends coincide, one of them is not a point of this sketch, or the two are already
 * joined (drawing it again just selects the line that is already there, exactly as a
 * repeated scene edge does in `withSegment`).
 */
export function addSketchLine(sketch: Sketch, a: string, b: string): { sketch: Sketch; id: string } | null {
  if (a === b) return null;
  const ids = new Set(sketch.points.map((point) => point.id));
  if (!ids.has(a) || !ids.has(b)) return null;
  const existing = sketch.lines.find((line) => (line.a === a && line.b === b) || (line.a === b && line.b === a));
  if (existing) return { sketch, id: existing.id };
  const id = nextId('sk-l', new Set(sketch.lines.map((line) => line.id)));
  const line: SketchLine = { id, a, b, dashed: false, equalMarks: 0, parallelMarks: 0 };
  return { sketch: { ...sketch, lines: [...sketch.lines, line] }, id };
}

/**
 * Where the middle of a line is, or `null` when there is no such line (or an end of it has
 * gone missing). A plain average of the two ends — see `addSketchPoint`'s callers for what
 * is done with it.
 *
 * Nothing in this module ever stores "the midpoint of AB" as a *relationship*: the point
 * «Добавить середину» places is an ordinary sketch point, put once where the middle is at
 * that moment, and dragging an end afterwards leaves it where it was. That is the same rule
 * the whole page runs on — a sketch coordinate is never computed from another coordinate
 * (see this module's own doc comment) — and it is the honest one here: the exact scene's own
 * midpoint *is* a relationship (`PointDef: { kind: 'midpoint' }`), and it stays the midpoint
 * because a solver recomputes it. A schematic has no solver to keep such a promise with, so
 * it does not make one.
 */
export function sketchLineMidpoint(sketch: Sketch, id: string): [number, number] | null {
  const line = sketch.lines.find((candidate) => candidate.id === id);
  if (!line) return null;
  const a = sketch.points.find((point) => point.id === line.a);
  const b = sketch.points.find((point) => point.id === line.b);
  if (!a || !b) return null;
  return [(a.x + b.x) / 2, (a.y + b.y) / 2];
}

export function deleteSketchLine(sketch: Sketch, id: string): Sketch {
  return { ...sketch, lines: sketch.lines.filter((line) => line.id !== id) };
}

/**
 * Deletes a line and the endpoints it alone brought into being — the sketch's own
 * `removeSegmentsWithOwnedPoints` (`app/store.ts`), asked about one line instead of a
 * set of segments. Only a line can name a sketch point (blobs store a freehand outline,
 * labels a plain spot — see `deleteSketchPoint` above), so "still needed" only has to
 * check the *other* lines left once this one is gone: an endpoint that another line still
 * names — the shared-point case — survives exactly like a scene point another segment
 * still uses.
 *
 * A point the teacher placed on purpose (`origin` unset) is never a candidate at all,
 * whichever end of the deleted line it sits on.
 */
export function deleteSketchLineWithOwnedPoints(
  sketch: Sketch,
  id: string,
): { sketch: Sketch; removedPointIds: string[] } {
  const line = sketch.lines.find((candidate) => candidate.id === id);
  if (!line) return { sketch, removedPointIds: [] };

  const lines = sketch.lines.filter((candidate) => candidate.id !== id);
  const stillUsed = new Set<string>();
  for (const remaining of lines) {
    stillUsed.add(remaining.a);
    stillUsed.add(remaining.b);
  }
  const removedPointIds = [line.a, line.b].filter((pointId) => {
    const point = sketch.points.find((candidate) => candidate.id === pointId);
    return point?.origin === 'line' && !stillUsed.has(pointId);
  });
  const removed = new Set(removedPointIds);
  const points = sketch.points.filter((point) => !removed.has(point.id));
  return { sketch: { ...sketch, points, lines }, removedPointIds };
}

function updateSketchLine(sketch: Sketch, id: string, change: (line: SketchLine) => SketchLine): Sketch {
  return { ...sketch, lines: sketch.lines.map((line) => (line.id === id ? change(line) : line)) };
}

export function toggleSketchLineDashed(sketch: Sketch, id: string): Sketch {
  return updateSketchLine(sketch, id, (line) => ({ ...line, dashed: !line.dashed }));
}

/** One more equal-length tick, wrapping from three strokes back to none. */
export function cycleSketchLineEqualMarks(sketch: Sketch, id: string): Sketch {
  return updateSketchLine(sketch, id, (line) => ({
    ...line,
    equalMarks: (((line.equalMarks + 1) % 4) as 0 | 1 | 2 | 3),
  }));
}

/** One more parallelism chevron, wrapping from two back to none. */
export function cycleSketchLineParallelMarks(sketch: Sketch, id: string): Sketch {
  return updateSketchLine(sketch, id, (line) => ({
    ...line,
    parallelMarks: (((line.parallelMarks + 1) % 3) as 0 | 1 | 2),
  }));
}

/**
 * The caption riding at the middle of the line (`SketchLine.caption`). Empty text drops
 * the field rather than storing `''`: a line without a caption and a line whose caption
 * was cleared are the same line, and keeping them equal keeps the undo/redo document
 * comparison (`questionScene` in `app/store.ts`) from seeing a change that is not one.
 */
export function captionSketchLine(sketch: Sketch, id: string, caption: string): Sketch {
  return updateSketchLine(sketch, id, (line) => {
    const next = { ...line };
    if (caption === '') delete next.caption;
    else next.caption = caption;
    return next;
  });
}

// ───────────────────────────── blobs ─────────────────────────────

export function addSketchBlob(sketch: Sketch, path: readonly [number, number][], label?: string): { sketch: Sketch; id: string } {
  const id = nextId('sk-b', new Set(sketch.blobs.map((blob) => blob.id)));
  const blob: SketchBlob = { id, label: label ?? nextSketchBlobLabel(sketch), path: path.map(([x, y]) => [x, y]) };
  return { sketch: { ...sketch, blobs: [...sketch.blobs, blob] }, id };
}

/** Slides the whole cloud by one offset — it moves as one object, not by its points. */
export function moveSketchBlob(sketch: Sketch, id: string, dx: number, dy: number): Sketch {
  return {
    ...sketch,
    blobs: sketch.blobs.map((blob) =>
      blob.id === id ? { ...blob, path: blob.path.map(([x, y]): [number, number] => [x + dx, y + dy]) } : blob),
  };
}

/** Replaces the whole outline — a resize, a rotation or a fresh freehand redraw. */
export function reshapeSketchBlob(sketch: Sketch, id: string, path: readonly [number, number][]): Sketch {
  return {
    ...sketch,
    blobs: sketch.blobs.map((blob) => (blob.id === id ? { ...blob, path: path.map(([x, y]): [number, number] => [x, y]) } : blob)),
  };
}

export function relabelSketchBlob(sketch: Sketch, id: string, label: string): Sketch {
  return { ...sketch, blobs: sketch.blobs.map((blob) => (blob.id === id ? { ...blob, label } : blob)) };
}

export function deleteSketchBlob(sketch: Sketch, id: string): Sketch {
  return { ...sketch, blobs: sketch.blobs.filter((blob) => blob.id !== id) };
}

// ───────────────────────────── labels ─────────────────────────────

/**
 * The id a new label would get right now, without creating it — deterministic and pure,
 * so a caller can know an object's id before the store round-trips the action that
 * actually creates it. `SketchPanel` uses this to select a label the instant it is
 * placed (see its own doc comment): the id it predicts here and the id
 * `addSketchLabel` assigns a moment later come from the exact same computation over the
 * exact same `sketch`, so the two can never disagree within one synchronous event.
 */
export function nextSketchLabelId(sketch: Sketch): string {
  return nextId('sk-t', new Set(sketch.labels.map((label) => label.id)));
}

export function addSketchLabel(sketch: Sketch, x: number, y: number, text = ''): { sketch: Sketch; id: string } {
  const id = nextSketchLabelId(sketch);
  const label: SketchLabel = { id, x, y, text };
  return { sketch: { ...sketch, labels: [...sketch.labels, label] }, id };
}

export function moveSketchLabel(sketch: Sketch, id: string, x: number, y: number): Sketch {
  return { ...sketch, labels: sketch.labels.map((label) => (label.id === id ? { ...label, x, y } : label)) };
}

export function editSketchLabel(sketch: Sketch, id: string, text: string): Sketch {
  return { ...sketch, labels: sketch.labels.map((label) => (label.id === id ? { ...label, text } : label)) };
}

export function deleteSketchLabel(sketch: Sketch, id: string): Sketch {
  return { ...sketch, labels: sketch.labels.filter((label) => label.id !== id) };
}

// ───────────────────────────── strokes ─────────────────────────────

/**
 * A freehand stroke, exactly as traced. The path arrives already thinned
 * (`simplifyStroke` in `ui/sketchStroke.ts`) — this layer stores what it is given and
 * refuses only what could not be drawn at all.
 */
export function addSketchStroke(
  sketch: Sketch,
  path: readonly [number, number][],
): { sketch: Sketch; id: string } | null {
  if (path.length < 2) return null;
  const id = nextId('sk-s', new Set(sketch.strokes.map((stroke) => stroke.id)));
  const stroke: SketchStroke = { id, path: path.map(([x, y]): [number, number] => [x, y]), dashed: false };
  return { sketch: { ...sketch, strokes: [...sketch.strokes, stroke] }, id };
}

/** Slides the whole stroke — it moves as one mark, not by its points, exactly like a cloud. */
export function moveSketchStroke(sketch: Sketch, id: string, dx: number, dy: number): Sketch {
  return {
    ...sketch,
    strokes: sketch.strokes.map((stroke) =>
      stroke.id === id ? { ...stroke, path: stroke.path.map(([x, y]): [number, number] => [x + dx, y + dy]) } : stroke),
  };
}

export function toggleSketchStrokeDashed(sketch: Sketch, id: string): Sketch {
  return {
    ...sketch,
    strokes: sketch.strokes.map((stroke) => (stroke.id === id ? { ...stroke, dashed: !stroke.dashed } : stroke)),
  };
}

export function deleteSketchStroke(sketch: Sketch, id: string): Sketch {
  return { ...sketch, strokes: sketch.strokes.filter((stroke) => stroke.id !== id) };
}

// ───────────────────────────── circles ─────────────────────────────

/** The smallest half-extent a circle keeps, so a stray click never leaves an invisible object behind. */
export const MIN_CIRCLE_RADIUS = 0.15;

/**
 * A circle or ellipse from its centre and half-extents — `null` when the drag was too
 * small to mean anything, which is how a tap that merely missed another object stops
 * short of littering the page with a dot-sized outline.
 */
export function addSketchCircle(
  sketch: Sketch,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): { sketch: Sketch; id: string } | null {
  if (!(rx >= MIN_CIRCLE_RADIUS) || !(ry >= MIN_CIRCLE_RADIUS)) return null;
  const id = nextId('sk-c', new Set(sketch.circles.map((circle) => circle.id)));
  const circle: SketchCircle = { id, cx, cy, rx, ry, style: 'solid' };
  return { sketch: { ...sketch, circles: [...sketch.circles, circle] }, id };
}

export function moveSketchCircle(sketch: Sketch, id: string, dx: number, dy: number): Sketch {
  return {
    ...sketch,
    circles: sketch.circles.map((circle) =>
      circle.id === id ? { ...circle, cx: circle.cx + dx, cy: circle.cy + dy } : circle),
  };
}

/** Solid → dashed → far half dashed → solid: the three answers to "which part is hidden" (see `SketchCircle.style`). */
export function cycleSketchCircleStyle(sketch: Sketch, id: string): Sketch {
  const order: SketchCircle['style'][] = ['solid', 'dashed', 'far-dashed'];
  return {
    ...sketch,
    circles: sketch.circles.map((circle) =>
      circle.id === id ? { ...circle, style: order[(order.indexOf(circle.style) + 1) % order.length] } : circle),
  };
}

export function deleteSketchCircle(sketch: Sketch, id: string): Sketch {
  return { ...sketch, circles: sketch.circles.filter((circle) => circle.id !== id) };
}

// ───────────────────────────── angle marks ─────────────────────────────

/**
 * An angle mark at `vertex`, between the rays to `a` and to `b` — `null` when there is no
 * angle to mark: the three ids are not three distinct points of this sketch. Marking the
 * same corner twice returns the mark already there, the same way `addSketchLine` hands
 * back the line that already joins two points instead of stacking a second one on it; the
 * two rays are unordered for that test, because ∠ABC and ∠CBA are the same corner.
 */
export function addSketchAngle(
  sketch: Sketch,
  vertex: string,
  a: string,
  b: string,
): { sketch: Sketch; id: string } | null {
  if (vertex === a || vertex === b || a === b) return null;
  const ids = new Set(sketch.points.map((point) => point.id));
  if (!ids.has(vertex) || !ids.has(a) || !ids.has(b)) return null;
  const existing = sketch.angles.find((angle) =>
    angle.vertex === vertex && ((angle.a === a && angle.b === b) || (angle.a === b && angle.b === a)));
  if (existing) return { sketch, id: existing.id };
  const id = nextId('sk-a', new Set(sketch.angles.map((angle) => angle.id)));
  const angle: SketchAngle = { id, vertex, a, b, label: '', square: false, arcs: 1 };
  return { sketch: { ...sketch, angles: [...sketch.angles, angle] }, id };
}

function updateSketchAngle(sketch: Sketch, id: string, change: (angle: SketchAngle) => SketchAngle): Sketch {
  return { ...sketch, angles: sketch.angles.map((angle) => (angle.id === id ? change(angle) : angle)) };
}

export function relabelSketchAngle(sketch: Sketch, id: string, label: string): Sketch {
  return updateSketchAngle(sketch, id, (angle) => ({ ...angle, label }));
}

/** «Прямой угол»: the square instead of arcs — the teacher's assertion, not a measurement (see `SketchAngle`). */
export function toggleSketchAngleSquare(sketch: Sketch, id: string): Sketch {
  return updateSketchAngle(sketch, id, (angle) => ({ ...angle, square: !angle.square }));
}

/** One more concentric arc, wrapping from three back to one — an angle always draws at least one. */
export function cycleSketchAngleArcs(sketch: Sketch, id: string): Sketch {
  return updateSketchAngle(sketch, id, (angle) => ({ ...angle, arcs: ((angle.arcs % 3) + 1) as 1 | 2 | 3 }));
}

export function deleteSketchAngle(sketch: Sketch, id: string): Sketch {
  return { ...sketch, angles: sketch.angles.filter((angle) => angle.id !== id) };
}

// ───────────────────────────── accent ─────────────────────────────

/**
 * Sets (or clears) the accent flag on one object of any kind — see `SketchAccent` in
 * `model/types.ts` for what the flag means and why there is one rather than a palette.
 *
 * `false` deletes the field instead of storing it, for the same reason
 * `captionSketchLine` drops an empty caption: an object that was never accented and one
 * whose accent was turned off are the same object, and the document comparison behind
 * undo/redo must not see a difference between them.
 */
export function setSketchAccent(sketch: Sketch, kind: SketchObjectKind, id: string, accent: boolean): Sketch {
  const apply = <T extends { id: string; accent?: boolean }>(items: T[]): T[] =>
    items.map((item) => {
      if (item.id !== id) return item;
      const next = { ...item };
      if (accent) next.accent = true;
      else delete next.accent;
      return next;
    });
  switch (kind) {
    case 'point':
      return { ...sketch, points: apply(sketch.points) };
    case 'line':
      return { ...sketch, lines: apply(sketch.lines) };
    case 'blob':
      return { ...sketch, blobs: apply(sketch.blobs) };
    case 'label':
      return { ...sketch, labels: apply(sketch.labels) };
    case 'stroke':
      return { ...sketch, strokes: apply(sketch.strokes) };
    case 'circle':
      return { ...sketch, circles: apply(sketch.circles) };
    case 'angle':
      return { ...sketch, angles: apply(sketch.angles) };
  }
}
