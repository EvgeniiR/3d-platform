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
  SketchArea,
  SketchBlob,
  SketchCircle,
  SketchLabel,
  SketchLabelPlacement,
  SketchLine,
  SketchPoint,
  SketchStroke,
} from './types';

export function emptySketch(): Sketch {
  return { points: [], lines: [], blobs: [], labels: [], strokes: [], circles: [], angles: [], areas: [] };
}

/**
 * The kinds of object a sketch holds — the one list every "which object is this" switch
 * in the feature is written against: the workspace selection (`app/sketchSelection.ts`),
 * the drag targets (`SketchDragTarget` in `app/store.ts`), and `setSketchAccent` below.
 * Naming them once here is what makes adding a kind a compile error in each of those
 * places rather than a silently missing branch.
 */
export type SketchObjectKind = 'point' | 'line' | 'blob' | 'label' | 'stroke' | 'circle' | 'angle' | 'area';

/** A transient reference used by marquee selection and group actions. */
export type SketchObjectRef = { kind: SketchObjectKind; id: string };

/** Object-owned text that has an automatic anchor and can therefore need an adjustment. */
export type SketchAnchoredLabelKind = 'point' | 'line' | 'blob' | 'angle';

type SketchAnchoredLabelOwner = SketchPoint | SketchLine | SketchBlob | SketchAngle;

/** One persisted/display precision for numeric sketch inspector fields. */
export function normalizeSketchGeometryValue(value: number): number {
  return Number(value.toFixed(3));
}

function sameLabelPlacement(
  one: SketchLabelPlacement | undefined,
  two: SketchLabelPlacement | undefined,
): boolean {
  const oneOffset = one?.offset ?? [0, 0];
  const twoOffset = two?.offset ?? [0, 0];
  return oneOffset[0] === twoOffset[0]
    && oneOffset[1] === twoOffset[1]
    && Boolean(one?.hidden) === Boolean(two?.hidden);
}

/** Drops default values so reset placement is identical to a never-adjusted object. */
export function normalizeSketchLabelPlacement(
  placement: SketchLabelPlacement | undefined,
): SketchLabelPlacement | undefined {
  const rawX = placement?.offset?.[0] ?? 0;
  const rawY = placement?.offset?.[1] ?? 0;
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return undefined;
  const x = normalizeSketchGeometryValue(rawX);
  const y = normalizeSketchGeometryValue(rawY);
  const next: SketchLabelPlacement = {};
  if (x !== 0 || y !== 0) next.offset = [x, y];
  if (placement?.hidden) next.hidden = true;
  return next.offset || next.hidden ? next : undefined;
}

/** Reads the common placement contract without making callers switch over object lists. */
export function sketchLabelPlacement(
  sketch: Sketch,
  kind: SketchAnchoredLabelKind,
  id: string,
): SketchLabelPlacement | undefined {
  const owner = kind === 'point'
    ? sketch.points.find((item) => item.id === id)
    : kind === 'line'
      ? sketch.lines.find((item) => item.id === id)
      : kind === 'blob'
        ? sketch.blobs.find((item) => item.id === id)
        : sketch.angles.find((item) => item.id === id);
  return owner?.labelPlacement;
}

function ownerWithLabelPlacement<T extends SketchAnchoredLabelOwner>(
  owner: T,
  placement: SketchLabelPlacement | undefined,
): T {
  const normalized = normalizeSketchLabelPlacement(placement);
  if (sameLabelPlacement(owner.labelPlacement, normalized)) return owner;
  const next = { ...owner };
  if (normalized) next.labelPlacement = normalized;
  else delete next.labelPlacement;
  return next;
}

/** Replaces an object's complete placement in one immutable, idempotent model operation. */
export function setSketchLabelPlacement(
  sketch: Sketch,
  kind: SketchAnchoredLabelKind,
  id: string,
  placement: SketchLabelPlacement | undefined,
): Sketch {
  if (placement?.offset && !placement.offset.every(Number.isFinite)) return sketch;
  const update = <T extends SketchAnchoredLabelOwner>(items: T[]): T[] => {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) return items;
    const nextOwner = ownerWithLabelPlacement(items[index], placement);
    if (nextOwner === items[index]) return items;
    const next = items.slice();
    next[index] = nextOwner;
    return next;
  };
  if (kind === 'point') {
    const points = update(sketch.points);
    return points === sketch.points ? sketch : { ...sketch, points };
  }
  if (kind === 'line') {
    const lines = update(sketch.lines);
    return lines === sketch.lines ? sketch : { ...sketch, lines };
  }
  if (kind === 'blob') {
    const blobs = update(sketch.blobs);
    return blobs === sketch.blobs ? sketch : { ...sketch, blobs };
  }
  const angles = update(sketch.angles);
  return angles === sketch.angles ? sketch : { ...sketch, angles };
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
  return sketch.points.length === 0
    && sketch.blobs.length === 0
    && sketch.labels.length === 0
    && sketch.strokes.length === 0
    && sketch.circles.length === 0
    && sketch.areas.length === 0;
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
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { sketch, id };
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

function sketchPointMoveCandidate(sketch: Sketch, id: string, x: number, y: number): Sketch | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const index = sketch.points.findIndex((point) => point.id === id);
  if (index < 0 || (sketch.points[index].x === x && sketch.points[index].y === y)) return null;
  const points = sketch.points.slice();
  points[index] = { ...points[index], x, y };
  return { ...sketch, points };
}

/** Why a proposed point move would break an authored area boundary, if it would. */
export function sketchPointMoveIssue(
  sketch: Sketch,
  id: string,
  x: number,
  y: number,
): SketchAreaIssue | null {
  const candidate = sketchPointMoveCandidate(sketch, id, x, y);
  return candidate ? firstSketchAreaIssue(candidate) : null;
}

export function moveSketchPoint(sketch: Sketch, id: string, x: number, y: number): Sketch {
  const candidate = sketchPointMoveCandidate(sketch, id, x, y);
  return candidate && firstSketchAreaIssue(candidate) === null ? candidate : sketch;
}

export function renameSketchPoint(sketch: Sketch, id: string, name: string): Sketch {
  const index = sketch.points.findIndex((point) => point.id === id);
  if (index < 0 || sketch.points[index].name === name) return sketch;
  const points = sketch.points.slice();
  points[index] = { ...points[index], name };
  return { ...sketch, points };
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
  if (!sketch.points.some((point) => point.id === id)) return sketch;
  const removedLines = sketch.lines.filter((line) => line.a === id || line.b === id);
  const removedAngles = sketch.angles.filter((angle) => angle.vertex === id || angle.a === id || angle.b === id);
  const removedAreas = sketch.areas.filter((area) => area.points.includes(id));
  const candidates = relationPointIds(removedLines, removedAngles, removedAreas);
  return pruneUnreferencedLinePoints({
    ...sketch,
    points: sketch.points.filter((point) => point.id !== id),
    lines: sketch.lines.filter((line) => line.a !== id && line.b !== id),
    angles: sketch.angles.filter((angle) => angle.vertex !== id && angle.a !== id && angle.b !== id),
    areas: sketch.areas.filter((area) => !area.points.includes(id)),
  }, candidates);
}

// ───────────────────────────── lines ─────────────────────────────

export function canonicalSketchLineDefinition(
  a: string,
  b: string,
  kind: NonNullable<SketchLine['kind']>,
): string {
  const directed = kind === 'ray' || kind === 'vector';
  const ends = directed || a <= b ? [a, b] : [b, a];
  // JSON is a collision-free tuple encoding even when a handwritten id contains the
  // punctuation that a delimiter-based key would use.
  return JSON.stringify([kind, ...ends]);
}

function sameSketchLineDefinition(
  candidate: SketchLine,
  a: string,
  b: string,
  kind: NonNullable<SketchLine['kind']>,
): boolean {
  return canonicalSketchLineDefinition(candidate.a, candidate.b, candidate.kind ?? 'segment')
    === canonicalSketchLineDefinition(a, b, kind);
}

/**
 * A line between two sketch points — `null` when there is nothing sensible to draw:
 * the ends coincide, one of them is not a point of this sketch, or the two are already
 * joined (drawing it again just selects the line that is already there, exactly as a
 * repeated scene edge does in `withSegment`).
 */
export function addSketchLine(
  sketch: Sketch,
  a: string,
  b: string,
  kind: NonNullable<SketchLine['kind']> = 'segment',
): { sketch: Sketch; id: string } | null {
  if (a === b) return null;
  const ids = new Set(sketch.points.map((point) => point.id));
  if (!ids.has(a) || !ids.has(b)) return null;
  const existing = sketch.lines.find((line) => sameSketchLineDefinition(line, a, b, kind));
  if (existing) return { sketch, id: existing.id };
  const id = nextId('sk-l', new Set(sketch.lines.map((line) => line.id)));
  const line: SketchLine = {
    id,
    a,
    b,
    dashed: false,
    equalMarks: 0,
    parallelMarks: 0,
    ...(kind === 'segment' ? {} : { kind }),
  };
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
  if (!sketch.lines.some((line) => line.id === id)) return sketch;
  return { ...sketch, lines: sketch.lines.filter((line) => line.id !== id) };
}

/**
 * Deletes a line and the endpoints it alone brought into being — the sketch's own
 * `removeSegmentsWithOwnedPoints` (`app/store.ts`), asked about one line instead of a
 * set of segments. Lines and angle marks can name a sketch point (blobs store a freehand
 * outline, labels a plain spot — see `deleteSketchPoint` above), so "still needed"
 * checks both after this line is gone. An endpoint that another construction still names
 * survives exactly like a scene point another segment still uses.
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
  // Angle marks are first-class dependants of their three defining points. An endpoint
  // born while drawing a line is no longer "owned only by the line" once an angle names
  // it. Keeping this dependency here prevents a line deletion from leaving an angle that
  // persistence must reject on the next load.
  for (const angle of sketch.angles) {
    stillUsed.add(angle.vertex);
    stillUsed.add(angle.a);
    stillUsed.add(angle.b);
  }
  for (const area of sketch.areas) for (const pointId of area.points) stillUsed.add(pointId);
  const removedPointIds = [line.a, line.b].filter((pointId) => {
    const point = sketch.points.find((candidate) => candidate.id === pointId);
    return point?.origin === 'line' && !stillUsed.has(pointId);
  });
  const removed = new Set(removedPointIds);
  const points = sketch.points.filter((point) => !removed.has(point.id));
  return { sketch: { ...sketch, points, lines }, removedPointIds };
}

/** Drops only line-created candidates that no surviving line, angle or area still names. */
function pruneUnreferencedLinePoints(sketch: Sketch, candidates: Iterable<string>): Sketch {
  const candidateIds = new Set(candidates);
  if (candidateIds.size === 0) return sketch;
  const used = new Set<string>();
  for (const line of sketch.lines) {
    used.add(line.a);
    used.add(line.b);
  }
  for (const angle of sketch.angles) {
    used.add(angle.vertex);
    used.add(angle.a);
    used.add(angle.b);
  }
  for (const area of sketch.areas) for (const id of area.points) used.add(id);
  const points = sketch.points.filter((point) =>
    !(candidateIds.has(point.id) && point.origin === 'line' && !used.has(point.id)));
  return points.length === sketch.points.length ? sketch : { ...sketch, points };
}

function relationPointIds(
  lines: readonly SketchLine[],
  angles: readonly SketchAngle[],
  areas: readonly SketchArea[],
): Set<string> {
  const ids = new Set<string>();
  for (const line of lines) {
    ids.add(line.a);
    ids.add(line.b);
  }
  for (const angle of angles) {
    ids.add(angle.vertex);
    ids.add(angle.a);
    ids.add(angle.b);
  }
  for (const area of areas) for (const id of area.points) ids.add(id);
  return ids;
}

function updateSketchLine(sketch: Sketch, id: string, change: (line: SketchLine) => SketchLine): Sketch {
  const index = sketch.lines.findIndex((line) => line.id === id);
  if (index < 0) return sketch;
  const current = sketch.lines[index];
  const next = change(current);
  if (next === current) return sketch;
  const lines = sketch.lines.slice();
  lines[index] = next;
  return { ...sketch, lines };
}

export function toggleSketchLineDashed(sketch: Sketch, id: string): Sketch {
  if (!sketch.lines.some((line) => line.id === id)) return sketch;
  return updateSketchLine(sketch, id, (line) => ({ ...line, dashed: !line.dashed }));
}

export function setSketchLineDashed(sketch: Sketch, id: string, dashed: boolean): Sketch {
  return updateSketchLine(sketch, id, (line) => line.dashed === dashed ? line : { ...line, dashed });
}

export type SketchLineChangeIssue = 'missing-line' | 'not-directed' | 'duplicate' | null;

export function setSketchLineKindIssue(
  sketch: Sketch,
  id: string,
  kind: NonNullable<SketchLine['kind']>,
): SketchLineChangeIssue {
  const current = sketch.lines.find((line) => line.id === id);
  if (!current) return 'missing-line';
  return sketch.lines.some((line) => line.id !== id
    && sameSketchLineDefinition(line, current.a, current.b, kind)) ? 'duplicate' : null;
}

export function canSetSketchLineKind(
  sketch: Sketch,
  id: string,
  kind: NonNullable<SketchLine['kind']>,
): boolean {
  return setSketchLineKindIssue(sketch, id, kind) === null;
}

export function setSketchLineKind(sketch: Sketch, id: string, kind: NonNullable<SketchLine['kind']>): Sketch {
  if (!canSetSketchLineKind(sketch, id, kind)) return sketch;
  return updateSketchLine(sketch, id, (line) => {
    const clearsEqualMarks = (kind === 'ray' || kind === 'line') && line.equalMarks !== 0;
    if ((line.kind ?? 'segment') === kind && !clearsEqualMarks) return line;
    const next = { ...line };
    if (kind === 'segment') delete next.kind;
    else next.kind = kind;
    if (kind === 'ray' || kind === 'line') next.equalMarks = 0;
    return next;
  });
}

export function reverseSketchLineIssue(sketch: Sketch, id: string): SketchLineChangeIssue {
  const current = sketch.lines.find((line) => line.id === id);
  if (!current) return 'missing-line';
  const kind = current.kind ?? 'segment';
  if (kind !== 'ray' && kind !== 'vector') return 'not-directed';
  return sketch.lines.some((line) => line.id !== id
    && sameSketchLineDefinition(line, current.b, current.a, kind)) ? 'duplicate' : null;
}

export function canReverseSketchLine(sketch: Sketch, id: string): boolean {
  return reverseSketchLineIssue(sketch, id) === null;
}

/** Swap a directed line's authored direction without moving either physical endpoint. */
export function reverseSketchLine(sketch: Sketch, id: string): Sketch {
  if (!canReverseSketchLine(sketch, id)) return sketch;
  return updateSketchLine(sketch, id, (line) => ({
    ...line,
    a: line.b,
    b: line.a,
    ...(line.perpendicularTo ? {
      perpendicularTo: {
        ...line.perpendicularTo,
        at: line.perpendicularTo.at === 'a' ? 'b' : 'a',
      },
    } : {}),
  }));
}

/** Explicitly assigns how many equal-length marks are visible instead of cycling blindly. */
export function setSketchLineEqualMarks(sketch: Sketch, id: string, marks: SketchLine['equalMarks']): Sketch {
  return updateSketchLine(sketch, id, (line) => {
    const kind = line.kind ?? 'segment';
    if (kind === 'ray' || kind === 'line' || line.equalMarks === marks) return line;
    return { ...line, equalMarks: marks };
  });
}

/** Explicitly assigns how many parallel chevrons are visible instead of cycling blindly. */
export function setSketchLineParallelMarks(sketch: Sketch, id: string, marks: SketchLine['parallelMarks']): Sketch {
  return updateSketchLine(sketch, id, (line) => line.parallelMarks === marks ? line : { ...line, parallelMarks: marks });
}

/**
 * Shows or hides the fragment of one line that falls under a named plane cloud. The
 * relation is kept as a unique, stable list so the canvas picker can toggle planes without
 * producing order-only revisions or duplicate targets.
 */
export function setSketchLineOccludedBy(sketch: Sketch, id: string, blobId: string, occluded: boolean): Sketch {
  if (!sketch.blobs.some((blob) => blob.id === blobId)) return sketch;
  return updateSketchLine(sketch, id, (line) => {
    const ids = new Set(line.occludedBy ?? []);
    if (ids.has(blobId) === occluded) return line;
    if (occluded) ids.add(blobId);
    else ids.delete(blobId);
    const next = { ...line };
    if (ids.size > 0) next.occludedBy = [...ids];
    else delete next.occludedBy;
    return next;
  });
}

/** Replaces the full plane set in one undoable canvas-pick operation. */
export function setSketchLineOccludedByList(sketch: Sketch, id: string, blobIds: readonly string[]): Sketch {
  const requested = new Set(blobIds);
  // Store relations in model order. The canvas picker is a set-like interaction, so
  // toggling one plane off and back on must not manufacture a history entry merely by
  // moving its id to the end of an otherwise unchanged array.
  const nextIds = sketch.blobs.filter((blob) => requested.has(blob.id)).map((blob) => blob.id);
  return updateSketchLine(sketch, id, (line) => {
    const current = line.occludedBy ?? [];
    if (current.length === nextIds.length && current.every((blobId, index) => blobId === nextIds[index])) return line;
    const next = { ...line };
    if (nextIds.length > 0) next.occludedBy = nextIds;
    else delete next.occludedBy;
    return next;
  });
}

export function setSketchLinePerpendicularTo(
  sketch: Sketch,
  id: string,
  perpendicularTo: SketchLine['perpendicularTo'] | undefined,
): Sketch {
  if (perpendicularTo && !sketch.blobs.some((blob) => blob.id === perpendicularTo.blobId)) return sketch;
  return updateSketchLine(sketch, id, (line) => {
    if (line.perpendicularTo?.blobId === perpendicularTo?.blobId
      && line.perpendicularTo?.at === perpendicularTo?.at) return line;
    const next = { ...line };
    if (perpendicularTo) next.perpendicularTo = perpendicularTo;
    else delete next.perpendicularTo;
    return next;
  });
}

/** One more equal-length tick, wrapping from three strokes back to none. */
export function cycleSketchLineEqualMarks(sketch: Sketch, id: string): Sketch {
  if (!sketch.lines.some((line) => line.id === id)) return sketch;
  return updateSketchLine(sketch, id, (line) => {
    const kind = line.kind ?? 'segment';
    return kind === 'ray' || kind === 'line' ? line : {
      ...line,
      equalMarks: (((line.equalMarks + 1) % 4) as 0 | 1 | 2 | 3),
    };
  });
}

/** One more parallelism chevron, wrapping from two back to none. */
export function cycleSketchLineParallelMarks(sketch: Sketch, id: string): Sketch {
  if (!sketch.lines.some((line) => line.id === id)) return sketch;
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
    if ((line.caption ?? '') === caption) return line;
    const next = { ...line };
    if (caption === '') delete next.caption;
    else next.caption = caption;
    return next;
  });
}

// ───────────────────────────── blobs ─────────────────────────────

export function addSketchBlob(sketch: Sketch, path: readonly [number, number][], label?: string): { sketch: Sketch; id: string } {
  const id = nextId('sk-b', new Set(sketch.blobs.map((blob) => blob.id)));
  if (path.length < 3 || path.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) {
    return { sketch, id };
  }
  const blob: SketchBlob = { id, label: label ?? nextSketchBlobLabel(sketch), path: path.map(([x, y]) => [x, y]) };
  return { sketch: { ...sketch, blobs: [...sketch.blobs, blob] }, id };
}

/** Slides the whole cloud by one offset — it moves as one object, not by its points. */
export function moveSketchBlob(sketch: Sketch, id: string, dx: number, dy: number): Sketch {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)
    || (!dx && !dy) || !sketch.blobs.some((blob) => blob.id === id)) return sketch;
  const selected = sketch.blobs.find((blob) => blob.id === id)!;
  if (selected.path.some(([x, y]) => !Number.isFinite(x + dx) || !Number.isFinite(y + dy))) return sketch;
  return {
    ...sketch,
    blobs: sketch.blobs.map((blob) =>
      blob.id === id ? { ...blob, path: blob.path.map(([x, y]): [number, number] => [x + dx, y + dy]) } : blob),
  };
}

/** Replaces the whole outline — a resize, a rotation or a fresh freehand redraw. */
export function reshapeSketchBlob(
  sketch: Sketch,
  id: string,
  path: readonly [number, number][],
  rotation?: number,
): Sketch {
  const index = sketch.blobs.findIndex((blob) => blob.id === id);
  if (index < 0 || path.length < 3 || path.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return sketch;
  const blob = sketch.blobs[index];
  const nextRotation = rotation === undefined ? (blob.rotation ?? 0) : rotation;
  if (!Number.isFinite(nextRotation)) return sketch;
  const samePath = blob.path.length === path.length
    && blob.path.every(([x, y], at) => x === path[at][0] && y === path[at][1]);
  if (samePath && Math.abs((blob.rotation ?? 0) - nextRotation) < 1e-9) return sketch;
  const next: SketchBlob = { ...blob, path: path.map(([x, y]): [number, number] => [x, y]) };
  if (Math.abs(nextRotation) > 1e-9) next.rotation = nextRotation;
  else delete next.rotation;
  const blobs = sketch.blobs.slice();
  blobs[index] = next;
  return { ...sketch, blobs };
}

export interface SketchBlobGeometry {
  width: number;
  height: number;
  rotation: number;
}

/**
 * The cloud's intrinsic, rotated frame. Width and height are measured along the
 * cloud's own axes, never from its axis-aligned bounds on the page. The centre is
 * derived from the outline rather than persisted so old documents remain compatible.
 */
export interface SketchBlobFrame extends SketchBlobGeometry {
  cx: number;
  cy: number;
}

function rotateSketchPoint(
  point: readonly [number, number],
  centre: readonly [number, number],
  degrees: number,
): [number, number] {
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point[0] - centre[0];
  const dy = point[1] - centre[1];
  return [centre[0] + dx * cos - dy * sin, centre[1] + dx * sin + dy * cos];
}

/**
 * Returns the local frame used by both numeric fields and direct transform handles.
 *
 * `path` stores page coordinates, including every visual rotation already applied to
 * it. Measuring that path directly would make a 90° turn swap width and height and a
 * 45° turn inflate both with the world AABB. Instead, this removes the accumulated
 * rotation first and measures the resulting local outline. The arithmetic mean is an
 * affine-equivariant temporary origin; the actual frame centre is the midpoint of the
 * local bounds transformed back to the page.
 */
export function sketchBlobFrame(blob: SketchBlob): SketchBlobFrame | null {
  if (blob.path.length < 3
    || blob.path.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const rotation = blob.rotation ?? 0;
  if (!Number.isFinite(rotation)) return null;

  const mean: [number, number] = [
    blob.path.reduce((sum, [x]) => sum + x, 0) / blob.path.length,
    blob.path.reduce((sum, [, y]) => sum + y, 0) / blob.path.length,
  ];
  const local = blob.path.map((point) => rotateSketchPoint(point, mean, -rotation));
  const minX = Math.min(...local.map(([x]) => x));
  const maxX = Math.max(...local.map(([x]) => x));
  const minY = Math.min(...local.map(([, y]) => y));
  const maxY = Math.max(...local.map(([, y]) => y));
  const width = maxX - minX;
  const height = maxY - minY;
  if (width <= 1e-9 || height <= 1e-9) return null;

  const localCentre: [number, number] = [(minX + maxX) / 2, (minY + maxY) / 2];
  const centre = rotateSketchPoint(localCentre, mean, rotation);
  return { cx: centre[0], cy: centre[1], width, height, rotation };
}

/**
 * Reframes an outline without changing its authored wobble. Direct handles pass an
 * explicit centre (a corner resize moves it); numeric fields reuse the current centre.
 */
export function sketchBlobPathInFrame(
  blob: SketchBlob,
  frame: SketchBlobFrame,
): [number, number][] | null {
  if (![frame.cx, frame.cy, frame.width, frame.height, frame.rotation].every(Number.isFinite)
    || frame.width <= 0 || frame.height <= 0) return null;
  const current = sketchBlobFrame(blob);
  if (!current) return null;
  const scaleX = frame.width / current.width;
  const scaleY = frame.height / current.height;
  const radians = frame.rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const inverseRadians = -current.rotation * Math.PI / 180;
  const inverseCos = Math.cos(inverseRadians);
  const inverseSin = Math.sin(inverseRadians);

  return blob.path.map(([x, y]): [number, number] => {
    const dx = x - current.cx;
    const dy = y - current.cy;
    const localX = (dx * inverseCos - dy * inverseSin) * scaleX;
    const localY = (dx * inverseSin + dy * inverseCos) * scaleY;
    return [
      frame.cx + localX * cos - localY * sin,
      frame.cy + localX * sin + localY * cos,
    ];
  });
}

/** Numeric counterpart of the cloud's resize/rotate handles. */
export function transformSketchBlob(sketch: Sketch, id: string, geometry: SketchBlobGeometry): Sketch {
  if (![geometry.width, geometry.height, geometry.rotation].every(Number.isFinite)
    || geometry.width <= 0 || geometry.height <= 0) return sketch;
  const blob = sketch.blobs.find((candidate) => candidate.id === id);
  if (!blob) return sketch;
  const current = sketchBlobFrame(blob);
  if (!current) return sketch;
  if (Math.abs(current.width - geometry.width) < 1e-9
    && Math.abs(current.height - geometry.height) < 1e-9
    && Math.abs(current.rotation - geometry.rotation) < 1e-9) return sketch;
  const path = sketchBlobPathInFrame(blob, { ...geometry, cx: current.cx, cy: current.cy });
  if (!path) return sketch;
  return reshapeSketchBlob(sketch, id, path, geometry.rotation);
}

export function relabelSketchBlob(sketch: Sketch, id: string, label: string): Sketch {
  const index = sketch.blobs.findIndex((blob) => blob.id === id);
  if (index < 0 || sketch.blobs[index].label === label) return sketch;
  const blobs = sketch.blobs.slice();
  blobs[index] = { ...blobs[index], label };
  return { ...sketch, blobs };
}

export function deleteSketchBlob(sketch: Sketch, id: string): Sketch {
  if (!sketch.blobs.some((blob) => blob.id === id)) return sketch;
  return {
    ...sketch,
    blobs: sketch.blobs.filter((blob) => blob.id !== id),
    lines: sketch.lines.map((line) => {
      const next = { ...line };
      const occludedBy = (line.occludedBy ?? []).filter((blobId) => blobId !== id);
      if (occludedBy.length > 0) next.occludedBy = occludedBy;
      else delete next.occludedBy;
      if (next.perpendicularTo?.blobId === id) delete next.perpendicularTo;
      return next;
    }),
  };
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
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { sketch, id };
  const label: SketchLabel = { id, x, y, text };
  return { sketch: { ...sketch, labels: [...sketch.labels, label] }, id };
}

export function moveSketchLabel(sketch: Sketch, id: string, x: number, y: number): Sketch {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return sketch;
  const index = sketch.labels.findIndex((label) => label.id === id);
  if (index < 0 || (sketch.labels[index].x === x && sketch.labels[index].y === y)) return sketch;
  const labels = sketch.labels.slice();
  labels[index] = { ...labels[index], x, y };
  return { ...sketch, labels };
}

export function editSketchLabel(sketch: Sketch, id: string, text: string): Sketch {
  const index = sketch.labels.findIndex((label) => label.id === id);
  if (index < 0 || sketch.labels[index].text === text) return sketch;
  const labels = sketch.labels.slice();
  labels[index] = { ...labels[index], text };
  return { ...sketch, labels };
}

export function deleteSketchLabel(sketch: Sketch, id: string): Sketch {
  if (!sketch.labels.some((label) => label.id === id)) return sketch;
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
  if (path.length < 2 || path.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const id = nextId('sk-s', new Set(sketch.strokes.map((stroke) => stroke.id)));
  const stroke: SketchStroke = { id, path: path.map(([x, y]): [number, number] => [x, y]), dashed: false };
  return { sketch: { ...sketch, strokes: [...sketch.strokes, stroke] }, id };
}

/** Slides the whole stroke — it moves as one mark, not by its points, exactly like a cloud. */
export function moveSketchStroke(sketch: Sketch, id: string, dx: number, dy: number): Sketch {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)
    || (!dx && !dy) || !sketch.strokes.some((stroke) => stroke.id === id)) return sketch;
  const selected = sketch.strokes.find((stroke) => stroke.id === id)!;
  if (selected.path.some(([x, y]) => !Number.isFinite(x + dx) || !Number.isFinite(y + dy))) return sketch;
  return {
    ...sketch,
    strokes: sketch.strokes.map((stroke) =>
      stroke.id === id ? { ...stroke, path: stroke.path.map(([x, y]): [number, number] => [x + dx, y + dy]) } : stroke),
  };
}

export function toggleSketchStrokeDashed(sketch: Sketch, id: string): Sketch {
  if (!sketch.strokes.some((stroke) => stroke.id === id)) return sketch;
  return {
    ...sketch,
    strokes: sketch.strokes.map((stroke) => (stroke.id === id ? { ...stroke, dashed: !stroke.dashed } : stroke)),
  };
}

export function setSketchStrokeArrow(sketch: Sketch, id: string, arrow: boolean): Sketch {
  const index = sketch.strokes.findIndex((stroke) => stroke.id === id);
  if (index < 0 || Boolean(sketch.strokes[index].arrow) === arrow) return sketch;
  const strokes = sketch.strokes.slice();
  const next = { ...strokes[index] };
  if (arrow) next.arrow = true;
  else delete next.arrow;
  strokes[index] = next;
  return { ...sketch, strokes };
}

export function deleteSketchStroke(sketch: Sketch, id: string): Sketch {
  if (!sketch.strokes.some((stroke) => stroke.id === id)) return sketch;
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
  if (![cx, cy, rx, ry].every(Number.isFinite)
    || !(rx >= MIN_CIRCLE_RADIUS) || !(ry >= MIN_CIRCLE_RADIUS)) return null;
  const id = nextId('sk-c', new Set(sketch.circles.map((circle) => circle.id)));
  const circle: SketchCircle = { id, cx, cy, rx, ry, style: 'solid' };
  return { sketch: { ...sketch, circles: [...sketch.circles, circle] }, id };
}

export function moveSketchCircle(sketch: Sketch, id: string, dx: number, dy: number): Sketch {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)
    || (!dx && !dy) || !sketch.circles.some((circle) => circle.id === id)) return sketch;
  const selected = sketch.circles.find((circle) => circle.id === id)!;
  if (!Number.isFinite(selected.cx + dx) || !Number.isFinite(selected.cy + dy)) return sketch;
  return {
    ...sketch,
    circles: sketch.circles.map((circle) =>
      circle.id === id ? { ...circle, cx: circle.cx + dx, cy: circle.cy + dy } : circle),
  };
}

export function setSketchCircleStyle(sketch: Sketch, id: string, style: SketchCircle['style']): Sketch {
  const index = sketch.circles.findIndex((circle) => circle.id === id);
  if (index < 0 || sketch.circles[index].style === style) return sketch;
  const circles = sketch.circles.slice();
  circles[index] = { ...circles[index], style };
  return { ...sketch, circles };
}

/** Resize and rotate an ellipse from direct-manipulation handles. */
export function transformSketchCircle(
  sketch: Sketch,
  id: string,
  geometry: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry'> & { rotation?: number },
): Sketch {
  if (![geometry.cx, geometry.cy, geometry.rx, geometry.ry, geometry.rotation ?? 0].every(Number.isFinite)
    || geometry.rx < MIN_CIRCLE_RADIUS || geometry.ry < MIN_CIRCLE_RADIUS) return sketch;
  const index = sketch.circles.findIndex((circle) => circle.id === id);
  if (index < 0) return sketch;
  const circle = sketch.circles[index];
  const rotation = geometry.rotation ?? 0;
  if (circle.cx === geometry.cx && circle.cy === geometry.cy
    && circle.rx === geometry.rx && circle.ry === geometry.ry
    && Math.abs((circle.rotation ?? 0) - rotation) < 1e-9) return sketch;
  const next: SketchCircle = { ...circle, cx: geometry.cx, cy: geometry.cy, rx: geometry.rx, ry: geometry.ry };
  if (Math.abs(rotation) > 1e-9) next.rotation = rotation;
  else delete next.rotation;
  const circles = sketch.circles.slice();
  circles[index] = next;
  return { ...sketch, circles };
}

/** Solid → dashed → far half dashed → solid: the three answers to "which part is hidden" (see `SketchCircle.style`). */
export function cycleSketchCircleStyle(sketch: Sketch, id: string): Sketch {
  if (!sketch.circles.some((circle) => circle.id === id)) return sketch;
  const order: SketchCircle['style'][] = ['solid', 'dashed', 'far-dashed'];
  return {
    ...sketch,
    circles: sketch.circles.map((circle) =>
      circle.id === id ? { ...circle, style: order[(order.indexOf(circle.style) + 1) % order.length] } : circle),
  };
}

export function deleteSketchCircle(sketch: Sketch, id: string): Sketch {
  if (!sketch.circles.some((circle) => circle.id === id)) return sketch;
  return { ...sketch, circles: sketch.circles.filter((circle) => circle.id !== id) };
}

// ───────────────────────────── angle marks ─────────────────────────────

export function canonicalSketchAngleDefinition(vertex: string, a: string, b: string): string {
  return JSON.stringify([vertex, ...(a <= b ? [a, b] : [b, a])]);
}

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
  const definition = canonicalSketchAngleDefinition(vertex, a, b);
  const existing = sketch.angles.find((angle) =>
    canonicalSketchAngleDefinition(angle.vertex, angle.a, angle.b) === definition);
  if (existing) return { sketch, id: existing.id };
  const id = nextId('sk-a', new Set(sketch.angles.map((angle) => angle.id)));
  const angle: SketchAngle = { id, vertex, a, b, label: '', square: false, arcs: 1 };
  return { sketch: { ...sketch, angles: [...sketch.angles, angle] }, id };
}

function updateSketchAngle(sketch: Sketch, id: string, change: (angle: SketchAngle) => SketchAngle): Sketch {
  const index = sketch.angles.findIndex((angle) => angle.id === id);
  if (index < 0) return sketch;
  const current = sketch.angles[index];
  const next = change(current);
  if (next === current) return sketch;
  const angles = sketch.angles.slice();
  angles[index] = next;
  return { ...sketch, angles };
}

export function relabelSketchAngle(sketch: Sketch, id: string, label: string): Sketch {
  return updateSketchAngle(sketch, id, (angle) => (
    angle.label === label ? angle : { ...angle, label }
  ));
}

/** «Прямой угол»: the square instead of arcs — the teacher's assertion, not a measurement (see `SketchAngle`). */
export function toggleSketchAngleSquare(sketch: Sketch, id: string): Sketch {
  if (!sketch.angles.some((angle) => angle.id === id)) return sketch;
  return updateSketchAngle(sketch, id, (angle) => ({ ...angle, square: !angle.square }));
}

/** One more concentric arc, wrapping from three back to one — an angle always draws at least one. */
export function cycleSketchAngleArcs(sketch: Sketch, id: string): Sketch {
  if (!sketch.angles.some((angle) => angle.id === id)) return sketch;
  return updateSketchAngle(sketch, id, (angle) => ({ ...angle, arcs: ((angle.arcs % 3) + 1) as 1 | 2 | 3 }));
}

export function setSketchAngleArcs(sketch: Sketch, id: string, arcs: SketchAngle['arcs']): Sketch {
  return updateSketchAngle(sketch, id, (angle) => angle.arcs === arcs ? angle : { ...angle, arcs });
}

export function setSketchAngleSquare(sketch: Sketch, id: string, square: boolean): Sketch {
  return updateSketchAngle(sketch, id, (angle) => angle.square === square ? angle : { ...angle, square });
}

export function deleteSketchAngle(sketch: Sketch, id: string): Sketch {
  const removed = sketch.angles.find((angle) => angle.id === id);
  if (!removed) return sketch;
  return pruneUnreferencedLinePoints(
    { ...sketch, angles: sketch.angles.filter((angle) => angle.id !== id) },
    [removed.vertex, removed.a, removed.b],
  );
}

// ───────────────────────────── closed areas ─────────────────────────────

export type SketchAreaIssue = 'too-few-points' | 'missing-point' | 'degenerate' | 'self-intersection';

export function canonicalSketchAreaBoundary(pointIds: readonly string[]): string {
  const points = [...pointIds];
  if (points.length > 1 && points[0] === points.at(-1)) points.pop();
  if (points.length === 0) return JSON.stringify([]);
  const candidates: string[] = [];
  const orientations = [points, [...points].reverse()];
  for (const orientation of orientations) {
    for (let offset = 0; offset < orientation.length; offset += 1) {
      candidates.push(JSON.stringify([
        ...orientation.slice(offset),
        ...orientation.slice(0, offset),
      ]));
    }
  }
  candidates.sort();
  return candidates[0];
}

function polygonSegmentsIntersect(
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
  d: readonly [number, number],
  epsilon: number,
): boolean {
  const cross = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const on = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]): boolean =>
    Math.abs(cross(p, q, r)) <= epsilon
    && r[0] >= Math.min(p[0], q[0]) - epsilon && r[0] <= Math.max(p[0], q[0]) + epsilon
    && r[1] >= Math.min(p[1], q[1]) - epsilon && r[1] <= Math.max(p[1], q[1]) + epsilon;
  const one = cross(a, b, c);
  const two = cross(a, b, d);
  const three = cross(c, d, a);
  const four = cross(c, d, b);
  if (((one > epsilon && two < -epsilon) || (one < -epsilon && two > epsilon))
    && ((three > epsilon && four < -epsilon) || (three < -epsilon && four > epsilon))) return true;
  return on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
}

/** Validation shared by the authoring action and document parser; order is never rewritten. */
export function sketchAreaIssue(sketch: Sketch, pointIds: readonly string[]): SketchAreaIssue | null {
  const points = [...pointIds];
  if (points.length > 1 && points[0] === points.at(-1)) points.pop();
  if (points.length < 3 || new Set(points).size !== points.length) return 'too-few-points';
  const byId = new Map(sketch.points.map((point) => [point.id, point]));
  const polygon = points.map((id) => byId.get(id));
  if (polygon.some((point) => !point)) return 'missing-point';
  const path = polygon.map((point): [number, number] => [point!.x, point!.y]);
  const xs = path.map((point) => point[0]);
  const ys = path.map((point) => point[1]);
  const scale = Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const epsilon = scale * scale * 1e-9;
  for (let one = 0; one < path.length; one += 1) {
    const oneNext = (one + 1) % path.length;
    for (let two = one + 1; two < path.length; two += 1) {
      const twoNext = (two + 1) % path.length;
      if (one === two || oneNext === two || twoNext === one) continue;
      if (polygonSegmentsIntersect(path[one], path[oneNext], path[two], path[twoNext], epsilon)) {
        return 'self-intersection';
      }
    }
  }
  let twiceArea = 0;
  for (let index = 0; index < path.length; index += 1) {
    const next = path[(index + 1) % path.length];
    twiceArea += path[index][0] * next[1] - next[0] * path[index][1];
  }
  if (Math.abs(twiceArea) <= epsilon) return 'degenerate';
  return null;
}

function firstSketchAreaIssue(sketch: Sketch): SketchAreaIssue | null {
  for (const area of sketch.areas) {
    const issue = sketchAreaIssue(sketch, area.points);
    if (issue) return issue;
  }
  return null;
}

export function addSketchArea(
  sketch: Sketch,
  pointIds: readonly string[],
  style: SketchArea['style'] = 'fill',
): { sketch: Sketch; id: string } | null {
  const points = [...pointIds];
  if (points.length > 1 && points[0] === points.at(-1)) points.pop();
  if (sketchAreaIssue(sketch, points)) return null;
  const boundary = canonicalSketchAreaBoundary(points);
  const existing = sketch.areas.find((candidate) =>
    candidate.points.length === points.length
    && canonicalSketchAreaBoundary(candidate.points) === boundary);
  if (existing) return { sketch, id: existing.id };
  const id = nextId('sk-r', new Set(sketch.areas.map((area) => area.id)));
  return { sketch: { ...sketch, areas: [...sketch.areas, { id, points, style }] }, id };
}

export function setSketchAreaStyle(sketch: Sketch, id: string, style: SketchArea['style']): Sketch {
  const index = sketch.areas.findIndex((area) => area.id === id);
  if (index < 0 || sketch.areas[index].style === style) return sketch;
  const areas = sketch.areas.slice();
  areas[index] = { ...areas[index], style };
  return { ...sketch, areas };
}

export function deleteSketchArea(sketch: Sketch, id: string): Sketch {
  const removed = sketch.areas.find((area) => area.id === id);
  if (!removed) return sketch;
  const areas = sketch.areas.filter((area) => area.id !== id);
  return pruneUnreferencedLinePoints({ ...sketch, areas }, removed.points);
}

// ───────────────────────────── object groups ─────────────────────────────

function refKey(ref: SketchObjectRef): string {
  return `${ref.kind}:${ref.id}`;
}

function liveSketchObjectRefs(sketch: Sketch, refs: readonly SketchObjectRef[]): SketchObjectRef[] {
  const idsByKind: Record<SketchObjectKind, ReadonlySet<string>> = {
    point: new Set(sketch.points.map((item) => item.id)),
    line: new Set(sketch.lines.map((item) => item.id)),
    blob: new Set(sketch.blobs.map((item) => item.id)),
    label: new Set(sketch.labels.map((item) => item.id)),
    stroke: new Set(sketch.strokes.map((item) => item.id)),
    circle: new Set(sketch.circles.map((item) => item.id)),
    angle: new Set(sketch.angles.map((item) => item.id)),
    area: new Set(sketch.areas.map((item) => item.id)),
  };
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = refKey(ref);
    if (seen.has(key) || !idsByKind[ref.kind].has(ref.id)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Moves every explicitly selected object as one group. Lines and angle marks contribute
 * their defining points; a shared point is moved once, so connected constructions keep
 * their joins instead of tearing apart during a group drag.
 */
function sketchObjectsMoveCandidate(
  sketch: Sketch,
  refs: readonly SketchObjectRef[],
  dx: number,
  dy: number,
): Sketch | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy) || refs.length === 0) return null;
  const liveRefs = liveSketchObjectRefs(sketch, refs);
  if (liveRefs.length === 0) return null;
  const selected = new Set(liveRefs.map(refKey));
  const pointIds = new Set(liveRefs.filter((ref) => ref.kind === 'point').map((ref) => ref.id));
  for (const line of sketch.lines) {
    if (!selected.has(refKey({ kind: 'line', id: line.id }))) continue;
    pointIds.add(line.a);
    pointIds.add(line.b);
  }
  for (const angle of sketch.angles) {
    if (!selected.has(refKey({ kind: 'angle', id: angle.id }))) continue;
    pointIds.add(angle.vertex);
    pointIds.add(angle.a);
    pointIds.add(angle.b);
  }
  for (const area of sketch.areas) {
    if (!selected.has(refKey({ kind: 'area', id: area.id }))) continue;
    for (const id of area.points) pointIds.add(id);
  }
  const candidate: Sketch = {
    ...sketch,
    points: sketch.points.map((point) => pointIds.has(point.id) ? { ...point, x: point.x + dx, y: point.y + dy } : point),
    blobs: sketch.blobs.map((blob) => selected.has(refKey({ kind: 'blob', id: blob.id }))
      ? { ...blob, path: blob.path.map(([x, y]): [number, number] => [x + dx, y + dy]) }
      : blob),
    labels: sketch.labels.map((label) => selected.has(refKey({ kind: 'label', id: label.id }))
      ? { ...label, x: label.x + dx, y: label.y + dy }
      : label),
    strokes: sketch.strokes.map((stroke) => selected.has(refKey({ kind: 'stroke', id: stroke.id }))
      ? { ...stroke, path: stroke.path.map(([x, y]): [number, number] => [x + dx, y + dy]) }
      : stroke),
    circles: sketch.circles.map((circle) => selected.has(refKey({ kind: 'circle', id: circle.id }))
      ? { ...circle, cx: circle.cx + dx, cy: circle.cy + dy }
      : circle),
  };
  return sketchCoordinatesFinite(candidate) ? candidate : null;
}

function sketchCoordinatesFinite(sketch: Sketch): boolean {
  return sketch.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    && sketch.blobs.every((blob) => blob.path.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))
    && sketch.labels.every((label) => Number.isFinite(label.x) && Number.isFinite(label.y))
    && sketch.strokes.every((stroke) => stroke.path.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))
    && sketch.circles.every((circle) => [circle.cx, circle.cy, circle.rx, circle.ry, circle.rotation ?? 0].every(Number.isFinite));
}

/** Why a proposed heterogeneous move would break an authored area boundary, if it would. */
export function sketchObjectsMoveIssue(
  sketch: Sketch,
  refs: readonly SketchObjectRef[],
  dx: number,
  dy: number,
): SketchAreaIssue | null {
  const candidate = sketchObjectsMoveCandidate(sketch, refs, dx, dy);
  return candidate ? firstSketchAreaIssue(candidate) : null;
}

export function moveSketchObjects(sketch: Sketch, refs: readonly SketchObjectRef[], dx: number, dy: number): Sketch {
  const candidate = sketchObjectsMoveCandidate(sketch, refs, dx, dy);
  return candidate && firstSketchAreaIssue(candidate) === null ? candidate : sketch;
}

/** Deletes a heterogeneous selection in one undo step and cleans every dangling relation. */
export function deleteSketchObjects(sketch: Sketch, refs: readonly SketchObjectRef[]): Sketch {
  if (refs.length === 0) return sketch;
  const liveRefs = liveSketchObjectRefs(sketch, refs);
  if (liveRefs.length === 0) return sketch;
  const ids = (kind: SketchObjectKind): Set<string> =>
    new Set(liveRefs.filter((ref) => ref.kind === kind).map((ref) => ref.id));
  const pointIds = ids('point');
  const lineIds = ids('line');
  const blobIds = ids('blob');
  const labelIds = ids('label');
  const strokeIds = ids('stroke');
  const circleIds = ids('circle');
  const angleIds = ids('angle');
  const areaIds = ids('area');

  let lines = sketch.lines.filter((line) => !lineIds.has(line.id) && !pointIds.has(line.a) && !pointIds.has(line.b));
  let angles = sketch.angles.filter((angle) =>
    !angleIds.has(angle.id)
    && !pointIds.has(angle.vertex)
    && !pointIds.has(angle.a)
    && !pointIds.has(angle.b));
  let areas = sketch.areas.filter((area) => !areaIds.has(area.id) && !area.points.some((id) => pointIds.has(id)));
  // A selected point can cascade through relations that were not selected themselves.
  // Every point named by any relation removed by that cascade is a cleanup candidate;
  // deliberate points and candidates still named elsewhere remain protected below.
  const liveLineIds = new Set(lines.map((line) => line.id));
  const liveAngleIds = new Set(angles.map((angle) => angle.id));
  const liveAreaIds = new Set(areas.map((area) => area.id));
  const ownedCandidates = relationPointIds(
    sketch.lines.filter((line) => !liveLineIds.has(line.id)),
    sketch.angles.filter((angle) => !liveAngleIds.has(angle.id)),
    sketch.areas.filter((area) => !liveAreaIds.has(area.id)),
  );
  const stillUsed = new Set<string>();
  for (const line of lines) {
    stillUsed.add(line.a);
    stillUsed.add(line.b);
  }
  for (const angle of angles) {
    stillUsed.add(angle.vertex);
    stillUsed.add(angle.a);
    stillUsed.add(angle.b);
  }
  for (const area of areas) for (const id of area.points) stillUsed.add(id);
  const points = sketch.points.filter((point) =>
    !pointIds.has(point.id)
    && !(ownedCandidates.has(point.id) && point.origin === 'line' && !stillUsed.has(point.id)));
  const livePointIds = new Set(points.map((point) => point.id));
  lines = lines.filter((line) => livePointIds.has(line.a) && livePointIds.has(line.b));
  angles = angles.filter((angle) => livePointIds.has(angle.vertex) && livePointIds.has(angle.a) && livePointIds.has(angle.b));
  areas = areas.filter((area) => area.points.every((id) => livePointIds.has(id)));

  lines = lines.map((line) => {
    const next = { ...line };
    const occludedBy = (line.occludedBy ?? []).filter((blobId) => !blobIds.has(blobId));
    if (occludedBy.length > 0) next.occludedBy = occludedBy;
    else delete next.occludedBy;
    if (next.perpendicularTo && blobIds.has(next.perpendicularTo.blobId)) delete next.perpendicularTo;
    return next;
  });
  return {
    ...sketch,
    points,
    lines,
    blobs: sketch.blobs.filter((blob) => !blobIds.has(blob.id)),
    labels: sketch.labels.filter((label) => !labelIds.has(label.id)),
    strokes: sketch.strokes.filter((stroke) => !strokeIds.has(stroke.id)),
    circles: sketch.circles.filter((circle) => !circleIds.has(circle.id)),
    angles,
    areas,
  };
}

/**
 * Copies a heterogeneous selection by one offset and returns refs for the visible copies.
 * Defining points of copied lines/angles are copied once and remapped, as are relations to
 * a copied plane. Relations to an unselected plane keep pointing to that original plane.
 */
export function duplicateSketchObjects(
  sketch: Sketch,
  refs: readonly SketchObjectRef[],
  dx = 1,
  dy = -1,
): { sketch: Sketch; refs: SketchObjectRef[] } {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { sketch, refs: [] };
  const unique = refs.filter((ref, index) => refs.findIndex((item) => refKey(item) === refKey(ref)) === index);
  if (unique.length === 0) return { sketch, refs: [] };
  const selected = new Set(unique.map(refKey));
  const pointsNeeded = new Set<string>();
  const linePointIds = new Set<string>();
  for (const ref of unique) if (ref.kind === 'point') pointsNeeded.add(ref.id);
  for (const line of sketch.lines) {
    if (!selected.has(refKey({ kind: 'line', id: line.id }))) continue;
    pointsNeeded.add(line.a);
    pointsNeeded.add(line.b);
    linePointIds.add(line.a);
    linePointIds.add(line.b);
  }
  for (const angle of sketch.angles) {
    if (!selected.has(refKey({ kind: 'angle', id: angle.id }))) continue;
    pointsNeeded.add(angle.vertex);
    pointsNeeded.add(angle.a);
    pointsNeeded.add(angle.b);
  }
  for (const area of sketch.areas) {
    if (!selected.has(refKey({ kind: 'area', id: area.id }))) continue;
    for (const id of area.points) pointsNeeded.add(id);
  }
  const translatedPointFails = sketch.points.some((point) => pointsNeeded.has(point.id)
    && (!Number.isFinite(point.x + dx) || !Number.isFinite(point.y + dy)));
  const translatedObjectFails = sketch.blobs.some((blob) => selected.has(refKey({ kind: 'blob', id: blob.id }))
    && blob.path.some(([x, y]) => !Number.isFinite(x + dx) || !Number.isFinite(y + dy)))
    || sketch.labels.some((label) => selected.has(refKey({ kind: 'label', id: label.id }))
      && (!Number.isFinite(label.x + dx) || !Number.isFinite(label.y + dy)))
    || sketch.strokes.some((stroke) => selected.has(refKey({ kind: 'stroke', id: stroke.id }))
      && stroke.path.some(([x, y]) => !Number.isFinite(x + dx) || !Number.isFinite(y + dy)))
    || sketch.circles.some((circle) => selected.has(refKey({ kind: 'circle', id: circle.id }))
      && (!Number.isFinite(circle.cx + dx) || !Number.isFinite(circle.cy + dy)));
  if (translatedPointFails || translatedObjectFails) return { sketch, refs: [] };

  let next = sketch;
  const pointMap = new Map<string, string>();
  const blobMap = new Map<string, string>();
  const copied = new Map<string, SketchObjectRef>();

  // Planes first: copied lines can immediately remap their occlusion/perpendicular refs.
  for (const blob of sketch.blobs) {
    const source: SketchObjectRef = { kind: 'blob', id: blob.id };
    if (!selected.has(refKey(source))) continue;
    const translated = blob.path.map(([x, y]): [number, number] => [x + dx, y + dy]);
    const added = addSketchBlob(next, translated, blob.label);
    next = added.sketch;
    if (blob.rotation) next = reshapeSketchBlob(next, added.id, translated, blob.rotation);
    if (blob.labelPlacement) next = setSketchLabelPlacement(next, 'blob', added.id, blob.labelPlacement);
    if (blob.accent) next = setSketchAccent(next, 'blob', added.id, true);
    blobMap.set(blob.id, added.id);
    copied.set(refKey(source), { kind: 'blob', id: added.id });
  }

  for (const point of sketch.points) {
    if (!pointsNeeded.has(point.id)) continue;
    const explicitlySelected = selected.has(refKey({ kind: 'point', id: point.id }));
    const added = addSketchPoint(next, point.x + dx, point.y + dy, undefined, linePointIds.has(point.id) && !explicitlySelected ? 'line' : undefined);
    next = added.sketch;
    if (point.labelPlacement) next = setSketchLabelPlacement(next, 'point', added.id, point.labelPlacement);
    if (point.accent) next = setSketchAccent(next, 'point', added.id, true);
    pointMap.set(point.id, added.id);
    if (explicitlySelected) copied.set(refKey({ kind: 'point', id: point.id }), { kind: 'point', id: added.id });
  }

  for (const label of sketch.labels) {
    const source: SketchObjectRef = { kind: 'label', id: label.id };
    if (!selected.has(refKey(source))) continue;
    const added = addSketchLabel(next, label.x + dx, label.y + dy, label.text);
    next = added.sketch;
    if (label.accent) next = setSketchAccent(next, 'label', added.id, true);
    copied.set(refKey(source), { kind: 'label', id: added.id });
  }

  for (const stroke of sketch.strokes) {
    const source: SketchObjectRef = { kind: 'stroke', id: stroke.id };
    if (!selected.has(refKey(source))) continue;
    const added = addSketchStroke(next, stroke.path.map(([x, y]): [number, number] => [x + dx, y + dy]));
    if (!added) continue;
    next = added.sketch;
    if (stroke.dashed) next = toggleSketchStrokeDashed(next, added.id);
    if (stroke.arrow) next = setSketchStrokeArrow(next, added.id, true);
    if (stroke.accent) next = setSketchAccent(next, 'stroke', added.id, true);
    copied.set(refKey(source), { kind: 'stroke', id: added.id });
  }

  for (const circle of sketch.circles) {
    const source: SketchObjectRef = { kind: 'circle', id: circle.id };
    if (!selected.has(refKey(source))) continue;
    const added = addSketchCircle(next, circle.cx + dx, circle.cy + dy, circle.rx, circle.ry);
    if (!added) continue;
    next = added.sketch;
    next = setSketchCircleStyle(next, added.id, circle.style);
    next = transformSketchCircle(next, added.id, {
      cx: circle.cx + dx,
      cy: circle.cy + dy,
      rx: circle.rx,
      ry: circle.ry,
      rotation: circle.rotation,
    });
    if (circle.accent) next = setSketchAccent(next, 'circle', added.id, true);
    copied.set(refKey(source), { kind: 'circle', id: added.id });
  }

  for (const line of sketch.lines) {
    const source: SketchObjectRef = { kind: 'line', id: line.id };
    if (!selected.has(refKey(source))) continue;
    const a = pointMap.get(line.a);
    const b = pointMap.get(line.b);
    if (!a || !b) continue;
    const added = addSketchLine(next, a, b, line.kind ?? 'segment');
    if (!added) continue;
    next = added.sketch;
    next = updateSketchLine(next, added.id, () => ({
      ...line,
      id: added.id,
      a,
      b,
      ...(line.occludedBy ? { occludedBy: line.occludedBy.map((id) => blobMap.get(id) ?? id) } : {}),
      ...(line.perpendicularTo ? {
        perpendicularTo: {
          ...line.perpendicularTo,
          blobId: blobMap.get(line.perpendicularTo.blobId) ?? line.perpendicularTo.blobId,
        },
      } : {}),
    }));
    copied.set(refKey(source), { kind: 'line', id: added.id });
  }

  for (const angle of sketch.angles) {
    const source: SketchObjectRef = { kind: 'angle', id: angle.id };
    if (!selected.has(refKey(source))) continue;
    const vertex = pointMap.get(angle.vertex);
    const a = pointMap.get(angle.a);
    const b = pointMap.get(angle.b);
    if (!vertex || !a || !b) continue;
    const added = addSketchAngle(next, vertex, a, b);
    if (!added) continue;
    next = added.sketch;
    next = updateSketchAngle(next, added.id, () => ({ ...angle, id: added.id, vertex, a, b }));
    copied.set(refKey(source), { kind: 'angle', id: added.id });
  }

  for (const area of sketch.areas) {
    const source: SketchObjectRef = { kind: 'area', id: area.id };
    if (!selected.has(refKey(source))) continue;
    const points = area.points.map((id) => pointMap.get(id));
    if (points.some((id) => !id)) continue;
    const added = addSketchArea(next, points as string[], area.style);
    if (!added) continue;
    next = added.sketch;
    if (area.accent) next = setSketchAccent(next, 'area', added.id, true);
    copied.set(refKey(source), { kind: 'area', id: added.id });
  }

  return { sketch: next, refs: unique.flatMap((ref) => copied.get(refKey(ref)) ?? []) };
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
  const apply = <T extends { id: string; accent?: boolean }>(items: T[]): T[] => {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0 || Boolean(items[index].accent) === accent) return items;
    const result = items.slice();
    const next = { ...items[index] };
    if (accent) next.accent = true;
    else delete next.accent;
    result[index] = next;
    return result;
  };
  const withItems = <T extends { id: string; accent?: boolean }>(
    items: T[],
    key: keyof Pick<Sketch, 'points' | 'lines' | 'blobs' | 'labels' | 'strokes' | 'circles' | 'angles' | 'areas'>,
  ): Sketch => {
    const next = apply(items);
    return next === items ? sketch : { ...sketch, [key]: next };
  };
  switch (kind) {
    case 'point':
      return withItems(sketch.points, 'points');
    case 'line':
      return withItems(sketch.lines, 'lines');
    case 'blob':
      return withItems(sketch.blobs, 'blobs');
    case 'label':
      return withItems(sketch.labels, 'labels');
    case 'stroke':
      return withItems(sketch.strokes, 'strokes');
    case 'circle':
      return withItems(sketch.circles, 'circles');
    case 'angle':
      return withItems(sketch.angles, 'angles');
    case 'area':
      return withItems(sketch.areas, 'areas');
  }
}
