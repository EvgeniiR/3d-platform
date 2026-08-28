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

import type { Sketch, SketchBlob, SketchLabel, SketchLine, SketchPoint } from './types';

export function emptySketch(): Sketch {
  return { points: [], lines: [], blobs: [], labels: [] };
}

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
  return sketch.points.length === 0 && sketch.blobs.length === 0 && sketch.labels.length === 0;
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
  ];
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

export function moveSketchPoint(sketch: Sketch, id: string, x: number, y: number): Sketch {
  return { ...sketch, points: sketch.points.map((point) => (point.id === id ? { ...point, x, y } : point)) };
}

export function renameSketchPoint(sketch: Sketch, id: string, name: string): Sketch {
  return { ...sketch, points: sketch.points.map((point) => (point.id === id ? { ...point, name } : point)) };
}

/**
 * Deleting a point also deletes every line that named it as an end — the same "what
 * disappears with this" question `withoutPoint` in `model/scene.ts` asks about a scene
 * point, asked here about a sketch point instead. Blobs and labels never reference a
 * point id, so they are never touched by this.
 */
export function deleteSketchPoint(sketch: Sketch, id: string): Sketch {
  return {
    ...sketch,
    points: sketch.points.filter((point) => point.id !== id),
    lines: sketch.lines.filter((line) => line.a !== id && line.b !== id),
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
