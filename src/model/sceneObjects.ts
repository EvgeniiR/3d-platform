/**
 * The scene as a collection: ids and their allocation, adding, updating and removing points,
 * segments, circles, sections and bodies, auxiliary names and the point lookups.
 */

import { getTemplate } from './templates';
import { templateNativeSlots } from './templateNativeSlots';
import { bodyBodyRefs, bodyRefs } from './bodies';
import { emptySketch } from './sketch';
import { markPoints, newMarkId, sceneMarks, withMarkList, type NewMark } from './markDefinition';
import { coordinatePlaneOf, planeRefKey, readPlaneRef, type PointPlaneRef } from './planeRef';
import { SEGMENT_COLORS, type SegmentColor } from '../scene/palette';
import {
  type EdgeStyleOverride,
  type NewBody,
  type PointDef,
  type Scene,
  type SceneBody,
  type SceneCircle,
  type ScenePoint,
  SPACE_TARGET,
  type SceneSection,
  type Segment,
  type SceneMark,
} from './types';
import { bodyDefinitionKey, circleId, definitionBodyId, definitionCircleId, definitionRefs, definitionSectionId, sameDefinition } from './definitions';

/**
 * Point ids are readable and derived from the name: point A gets id `A`, vertex B₁ gets
 * `B1`, an auxiliary point M gets `M`.
 *
 * This way a document can be written and read by hand: `slots: { l1: ["A","C1"] }` instead
 * of a table of opaque keys. The former session-wide counter could not do that, and it also
 * collided: after opening a document with more points than the counter had handed out, the
 * next point received an id that was already taken.
 *
 * A point keeps its id for good: renaming changes the name but not the id, otherwise
 * everything that refers to the point would have to be rewritten. So the id is the "name at
 * birth", not the current name, and the two must not be assumed to coincide.
 *
 * A freed id may be issued again, except for a native slot reserved by the current template.
 * Reusing a deleted native id would silently turn a later construction into a template vertex.
 */
const ID_ALLOWED = /[^\p{L}\p{N}_.-]/gu;

export function idFromName(name: string): string {
  const cleaned = name.normalize('NFC').replace(ID_ALLOWED, '');
  return cleaned === '' ? 'p' : cleaned;
}

/** A free id based on the name: a taken name gets the suffix `_2`, `_3`, … */
export function allocateId(name: string, used: ReadonlySet<string>): string {
  const root = idFromName(name);
  if (!used.has(root)) return root;
  for (let index = 2; ; index += 1) {
    const candidate = `${root}_${index}`;
    if (!used.has(candidate)) return candidate;
  }
}

function pointIdSet(scene: Scene): Set<string> {
  return new Set(scene.points.map((point) => point.id));
}

/**
 * A segment's id is derived from its ends rather than stored separately: the scene holds
 * exactly one segment between two points (`withSegment` does not create a second), so the
 * pair of ends is its name. The order of the ends does not matter — "reverse the vector"
 * changes the direction, not the segment.
 */
export function segmentId(a: string, b: string): string {
  return `s:${canonicalEdgeKey(a, b)}`;
}

export function withCircle(scene: Scene, kind: SceneCircle['kind'], refs: readonly string[]): Scene {
  const id = circleId(kind, refs);
  if (scene.circles.some((circle) => circle.id === id)) return scene;
  return { ...scene, circles: [...scene.circles, { id, kind, refs: [...refs] }] };
}

export function withoutCircle(scene: Scene, id: string): Scene {
  let next = { ...scene, circles: scene.circles.filter((circle) => circle.id !== id) };
  for (const point of scene.points) {
    if (definitionCircleId(point.def) === id) next = withoutPoint(next, point.id);
  }
  return next;
}

export function updateCircle(scene: Scene, id: string, patch: Partial<SceneCircle>): Scene {
  return { ...scene, circles: scene.circles.map((circle) => (circle.id === id ? { ...circle, ...patch } : circle)) };
}

/**
 * A section's id comes from the whole of its definition: what is cut, and the plane.
 *
 * The plane enters by `planeRefKey`, which forgets what the construction does not mean — MNK
 * and NKM are one plane, «K, L ∥ SC» is «L, K ∥ CS» — so a section asked for twice comes out
 * the same object rather than a second one (D-039). The order is still stored: it is what
 * lets the object be called «сечение MNK». A plane given by parallelism adds its form code,
 * so it can never meet a key of three points; a plane through three points adds nothing,
 * and every id written before the forms existed stays the id it was.
 *
 * The target enters the name for the reason a radius enters a round solid's
 * (`bodyDefinitionKey`): one plane cuts a prism and the cylinder inscribed in it along two
 * different figures, and those are two objects. The polyhedron's spelling is unchanged — an
 * absent `target` gives the name it always gave, so no stored document notices.
 */
export function sectionId(plane: SectionPlaneInput, target?: string): string {
  const ref = asPlaneRef(plane);
  return `x:${target === undefined ? '' : `${target}:`}${ref.form ? `${ref.form}:` : ''}${planeRefKey(ref)}`;
}

/**
 * A plane as a caller may hand it to the section functions: a `PlaneRef`, or a bare list of
 * three point ids — the one spelling a plane through three points has everywhere it is
 * written as a list (a stored section, a task field), so it is not a second notation.
 */
export type SectionPlaneInput = PointPlaneRef | readonly string[];

function asPlaneRef(plane: SectionPlaneInput): PointPlaneRef {
  return Array.isArray(plane) ? { refs: plane } : (plane as PointPlaneRef);
}

/** The plane a stored section stands on, in the one shape every plane reader takes. */
export function sectionPlaneRef(section: Pick<SceneSection, 'plane' | 'form'>): PointPlaneRef {
  return section.form === undefined ? { refs: section.plane } : { refs: section.plane, form: section.form };
}

/**
 * Can this plane be a section's plane at all — before any geometry?
 *
 * The structure `readPlaneRef` checks, with exactly three points when no form is given (a
 * section is never named by a whole face cycle), and every point present in the scene.
 * Whether the plane exists for these coordinates, and what it cuts, is `resolveSections`'
 * question.
 */
function sectionPlaneReadable(ref: PointPlaneRef): boolean {
  return typeof readPlaneRef(ref, { exactlyThree: ref.form === undefined }) !== 'string';
}

/**
 * The section standing on this plane — one answer for every surface that asks.
 *
 * The task panel asks it, so does the highlight a statement reference draws, and so does
 * the inspector: a task field holds a plane while the drawing may hold an object on it, and
 * the link between those two facts has to be a single one. The key is the pair «what is
 * cut, which plane», never the plane alone, or a task about a cylinder would recognise a
 * section of the polyhedron in its own three points.
 */
export function sectionOnPlane(scene: Scene, plane: SectionPlaneInput, target?: string): SceneSection | null {
  const ref = asPlaneRef(plane);
  if (!sectionPlaneReadable(ref)) return null;
  const id = sectionId(ref, target);
  return scene.sections.find((section) => section.id === id) ?? null;
}

/**
 * Whether this plane is fit to define a section — before any geometry.
 *
 * Structurally whole (`readPlaneRef`: three different points, or a well-formed parallel
 * construction) and made of points the scene holds. «Лежат на одной прямой» (collinear),
 * «прямая лежит в плоскости» (a line lies in the plane) concern coordinates, and
 * `resolveSections` answers those.
 */
export function validSectionPlaneRef(scene: Scene, plane: SectionPlaneInput): boolean {
  const ref = asPlaneRef(plane);
  if (!sectionPlaneReadable(ref)) return false;
  return ref.refs.every((id) => scene.points.some((point) => point.id === id));
}

// γ is left to the teacher: next to the axis letter y it reads as the same sign.
const PLANE_LETTERS = ['α', 'β', 'δ', 'ε', 'ζ', 'η', 'θ', 'κ', 'λ', 'μ', 'ν', 'π', 'ρ', 'σ', 'τ', 'φ', 'ψ', 'ω'];

/** The first Greek letter, γ aside, that no plane of the scene is called by; past the alphabet, numbered. */
function nextPlaneLetter(scene: Scene): string {
  const taken = new Set(scene.sections.map((section) => section.name));
  const free = PLANE_LETTERS.find((letter) => !taken.has(letter));
  if (free !== undefined) return free;
  for (let index = 1; ; index += 1) if (!taken.has(`α${index}`)) return `α${index}`;
}

/**
 * The colour a new plane in space is born with: the first of the palette that no plane in space uses,
 * and once every colour is used, the first of the least used. Planes of one scene — Oxy, Oyz, Ozx —
 * so differ on the drawing without the teacher choosing; the choice stays the teacher's afterwards.
 * The palette's default is the colour of a section and «вода» the liquid's, so a plane is born in neither.
 */
function nextPlaneColor(scene: Scene): SegmentColor {
  const own = SEGMENT_COLORS.filter((color) => color.key !== 'default' && color.key !== 'water');
  const used = new Map<SegmentColor, number>(own.map((color) => [color.key, 0]));
  for (const section of scene.sections) {
    const color = section.color ?? 'default';
    if (section.target === SPACE_TARGET && used.has(color)) used.set(color, (used.get(color) ?? 0) + 1);
  }
  const least = Math.min(...used.values());
  return own.find((color) => used.get(color.key) === least)?.key ?? 'blue';
}

/** The colour field of a new plane in space: a stored colour, so that the plane differs from the section the palette's default draws. */
const planeColor = (scene: Scene): { color: SegmentColor } => ({ color: nextPlaneColor(scene) });

export function withSection(scene: Scene, plane: SectionPlaneInput, target?: string): Scene {
  const ref = asPlaneRef(plane);
  const id = sectionId(ref, target);
  if (scene.sections.some((section) => section.id === id)) return scene;
  const section: SceneSection = {
    id,
    plane: [...ref.refs],
    ...(ref.form === undefined ? {} : { form: ref.form }),
    ...(target === undefined ? {} : { target }),
    // A coordinate plane is named Oxy, Oyz, Ozx and takes no letter (D-103).
    ...(target === SPACE_TARGET
      ? { ...(coordinatePlaneOf(ref) === null ? { name: nextPlaneLetter(scene) } : {}), ...planeColor(scene) }
      : {}),
  };
  return { ...scene, sections: [...scene.sections, section] };
}

export function withMark(scene: Scene, mark: NewMark): Scene {
  const id = newMarkId(mark);
  const stored = { ...mark, id } as SceneMark;
  const marks = sceneMarks(scene);
  return withMarkList(
    scene,
    marks.some((item) => item.id === id)
      ? marks.map((item) => (item.id === id ? { ...stored, ...(item.hidden === true ? { hidden: true as const } : {}) } : item))
      : [...marks, stored],
  );
}

export function withoutMark(scene: Scene, id: string): Scene {
  return withMarkList(
    scene,
    sceneMarks(scene).filter((mark) => mark.id !== id),
  );
}

export function updateMark(scene: Scene, id: string, patch: Partial<SceneMark>): Scene {
  return withMarkList(
    scene,
    sceneMarks(scene).map((mark) => (mark.id === id ? ({ ...mark, ...patch } as SceneMark) : mark)),
  );
}

export function withoutSection(scene: Scene, id: string): Scene {
  let next = { ...scene, sections: scene.sections.filter((section) => section.id !== id) };
  for (const point of scene.points) {
    if (definitionSectionId(point.def) === id && next.points.some((candidate) => candidate.id === point.id)) {
      next = withoutPoint(next, point.id);
    }
  }
  return withoutLostPyramidBases(next);
}

/** Removing a selected base leaves the hull on its original points. */
export function withoutLostPyramidBases(scene: Scene): Scene {
  const lost = scene.polyhedra.filter((body) => body.pyramidBase && !scene.sections.some((section) => section.id === body.pyramidBase?.id));
  if (lost.length === 0) return scene;
  return {
    ...scene,
    polyhedra: scene.polyhedra.map((body) => {
      if (!lost.includes(body)) return body;
      const { pyramidBase: _source, ...hull } = body;
      return hull;
    }),
  };
}

export function updateSection(scene: Scene, id: string, patch: Partial<SceneSection>): Scene {
  return {
    ...scene,
    sections: scene.sections.map((section) => (section.id === id ? { ...section, ...patch } : section)),
  };
}

export function withBody(scene: Scene, body: NewBody): Scene {
  const definition = bodyDefinitionKey(body);
  if (scene.bodies.some((item) => bodyDefinitionKey(item) === definition)) return scene;
  const used = new Set(scene.bodies.map((item) => item.id));
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  const native = template ? templateNativeSlots(template, scene) : null;
  native?.built.bodies?.forEach((_body, index) => used.add(`body-${index + 1}`));
  let index = scene.bodies.length + 1;
  let id = `body-${index}`;
  while (used.has(id)) {
    index += 1;
    id = `body-${index}`;
  }
  return { ...scene, bodies: [...scene.bodies, { ...body, id } as SceneBody] };
}

export function withoutBody(scene: Scene, id: string): Scene {
  // A body whose radius is taken from this one goes with it, and so does every body that follows that one.
  const doomed = new Set([id]);
  for (let grown = true; grown;) {
    grown = false;
    for (const body of scene.bodies) {
      if (!doomed.has(body.id) && bodyBodyRefs(body).some((ref) => doomed.has(ref))) {
        doomed.add(body.id);
        grown = true;
      }
    }
  }
  let after = { ...scene, bodies: scene.bodies.filter((body) => !doomed.has(body.id)) };
  // A cut goes with the body it names, and constructions on its plane go with the cut.
  for (const section of scene.sections) {
    if (section.target !== undefined && doomed.has(section.target)) after = withoutSection(after, section.id);
  }
  for (const point of scene.points) {
    const standsOn = definitionBodyId(point.def);
    if (standsOn !== null && doomed.has(standsOn) && after.points.some((candidate) => candidate.id === point.id)) {
      after = withoutPoint(after, point.id);
    }
  }
  return withoutLostPyramidBases(after);
}

export function updateBody(scene: Scene, id: string, patch: Partial<SceneBody>): Scene {
  return {
    ...scene,
    bodies: scene.bodies.map((body) => (body.id === id ? ({ ...body, ...patch } as SceneBody) : body)),
  };
}

/**
 * The points the body rests on: the centres of the bases, the apex of a cone, the centre of
 * a sphere.
 *
 * They are needed in both directions. The body inspector draws the axis through them, and
 * the point inspector says which body rests on it: the centre of a sphere stands exactly in
 * the middle of its outline, and a click on the sphere — the most natural one — goes to the
 * point, not the body. Without the back reference the body inspector was unreachable from
 * where the person pressed.
 */
export function bodyAnchorIds(body: SceneBody | NewBody): string[] {
  if (body.kind === 'sphere') return [body.center];
  return body.kind === 'cone' ? [body.base, body.apex] : [body.base, body.top];
}

/**
 * True when the document has no figure at all — no vertex, no round solid, nothing the 3D
 * stage could show. Reached through «Изменить → Заготовка фигуры → Пустая сцена», and
 * the ordinary state of a document a teacher starts on the «Набросок» page.
 *
 * Used to decide whether pairing a flat drawing with the figure is an offer worth making:
 * «фигура рядом» on the sketch page would otherwise hand half the stage to an empty stage
 * (`App.tsx`). The sketch itself has its own, separate `isSketchEmpty` — a document can
 * easily have one of the two and not the other, which is the whole point of the page.
 */
export function isSceneEmpty(scene: Scene): boolean {
  return scene.points.length === 0 && scene.bodies.length === 0 && scene.circles.length === 0;
}

/** Names for auxiliary points: first the plain M, N, K…, then with indices. */
const AUX_NAMES = ['M', 'N', 'K', 'P', 'Q', 'R', 'T', 'F', 'G', 'H'];

export function suggestAuxName(scene: Scene): string {
  return nextAuxName(new Set(scene.points.map((p) => p.name)));
}

/** The letters school geometry gives the centres of a triangle: the centroid G, the incentre I, the circumcentre O, the orthocentre H. */
const TRIANGLE_CENTRE_LETTERS = { centroid: 'G', incentre: 'I', circumcentre: 'O', orthocentre: 'H' } as const;

/** The name a construction suggests for its point: its customary letter while free, otherwise the next auxiliary one. */
export function suggestPointName(scene: Scene, def: PointDef): string {
  const letter = def.kind === 'triangle-point' ? TRIANGLE_CENTRE_LETTERS[def.centre] : null;
  return letter !== null && isFreePointName(scene, letter) ? letter : suggestAuxName(scene);
}

/** Whether a letter is free for a new point: no point of the scene has it and no solution step reserves it. */
export function isFreePointName(scene: Scene, name: string): boolean {
  return !reservedPointNames.has(name) && !scene.points.some((point) => point.name === name);
}

/**
 * Letters that no new auxiliary point may take, set for the duration of one call.
 *
 * Which letters are free is a fact about the scene and, while a solution is shown, about the
 * solution too: its steps name the points they build, and a point the teacher draws for the
 * class must not be taken for one of them (D-024). Every construction that names a point asks
 * `suggestAuxName`/`nextAuxName` from deep inside the planners, so the reducer sets the
 * reservation once around the action instead of threading a parameter through all of them.
 */
let reservedPointNames: ReadonlySet<string> = new Set();

export function withReservedPointNames<T>(names: Iterable<string>, run: () => T): T {
  const previous = reservedPointNames;
  reservedPointNames = new Set(names);
  try {
    return run();
  } finally {
    reservedPointNames = previous;
  }
}

/**
 * The same choice asked of a set of names rather than of a scene.
 *
 * It exists for the one caller that has to name a point *before* building it: the fixed
 * introduction says «поставит точку N» while the request is still collecting, and the
 * letter in that sentence has to be the letter the drawing will then show.
 */
export function nextAuxName(used: ReadonlySet<string>): string {
  const taken = (name: string): boolean => used.has(name) || reservedPointNames.has(name);
  for (const name of AUX_NAMES) if (!taken(name)) return name;
  for (let i = 1; i < 100; i += 1) {
    for (const name of AUX_NAMES) {
      const candidate = `${name}${i}`;
      if (!taken(candidate)) return candidate;
    }
  }
  return `X${used.size + 1}`;
}

/**
 * A name made of a base and the least free index: M → M1, M2, … The projections of one point
 * read as M₁, M₂ (`displayName` subscripts the digits). Reserved letters are honoured as in
 * `nextAuxName`.
 */
export function nextIndexedName(scene: Scene, base: string): string {
  const used = new Set(scene.points.map((p) => p.name));
  for (let i = 1; ; i += 1) {
    const candidate = `${base}${i}`;
    if (!used.has(candidate) && !reservedPointNames.has(candidate)) return candidate;
  }
}

/**
 * The same, with an index the caller would like: the name `base` + `preferred` when it is free,
 * else the least free index. The projections of a point onto the axes and the planes use it so
 * that a name tells the target (M₁, M₂, M₃ on Ox, Oy, Oz) whatever was built first.
 */
export function preferredIndexedName(scene: Scene, base: string, preferred: number): string {
  const candidate = `${base}${preferred}`;
  const taken = scene.points.some((p) => p.name === candidate) || reservedPointNames.has(candidate);
  return taken ? nextIndexedName(scene, base) : candidate;
}

export function suggestVertexName(scene: Scene): string {
  const used = new Set(scene.points.map((p) => p.name));
  const letters = 'ABCDEFGHKLMNPQRSTUVWXYZ'.split('');
  for (const letter of letters) if (!used.has(letter)) return letter;
  for (let i = 1; i < 100; i += 1) {
    for (const letter of letters) {
      const candidate = `${letter}${i}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return `V${scene.points.length + 1}`;
}

/**
 * The title is empty until a person enters one.
 *
 * An automatic title is a label, not data: putting the string «Куб» into the document would
 * nail the scene to the Russian language for good. The document keeps `template.id`, and
 * `sceneDisplayTitle` assembles the visible title at display time.
 */
export function emptyScene(title = ''): Scene {
  return {
    title,
    template: null,
    points: [],
    segments: [],
    circles: [],
    polyhedra: [],
    sections: [],
    bodies: [],
    edgeStyles: [],
    faceStyles: [],
    sketch: emptySketch(),
  };
}

export function canonicalEdgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * The key a face's presentation is stored under.
 *
 * Sorted ids, for the same reason an edge's key is sorted: face identity is cyclic and
 * orientation-free, so ABCD, BCDA and ADCB are one face and must be one key. What the face
 * is *called* is a separate question, answered at display time by `faceRefsForDisplay`.
 */
export function canonicalFaceKey(ids: readonly string[]): string {
  return [...ids].sort().join('|');
}

export function findPoint(scene: Scene, id: string): ScenePoint | undefined {
  return scene.points.find((p) => p.id === id);
}

/**
 * The point built by exactly this definition.
 *
 * The build button asks about it so as not to breed a duplicate but to offer to remove what
 * is already built — like the face-circle button. A match by place will not do here: a point
 * on a face may happen to stand at the centre, but that does not make it the face's centre,
 * and removing it with the centre button would be a forgery. For place there is `findPointAt`.
 */
export function findPointByDefinition(scene: Scene, def: PointDef): ScenePoint | null {
  return scene.points.find((point) => sameDefinition(point.def, def)) ?? null;
}

/**
 * Adding a segment without duplicates (the order of the ends does not matter).
 *
 * The edges of the polyhedron come from outside: the scene itself does not know them, they
 * are derived from the vertices. A segment cannot be drawn along an edge — it is already drawn as an edge.
 */
export function withSegment(
  scene: Scene,
  edges: ReadonlySet<string>,
  a: string,
  b: string,
  kind: Segment['kind'] = 'drawn',
  /**
   * The look a newly drawn line is born with.
   *
   * Only a new line takes it: a line that already stands keeps what the teacher gave it,
   * for the same reason its origin is fixed above. Today one caller uses it — the sides
   * of a section are born in the section's own colour, so that one object is one colour
   * on the drawing (D-092).
   */
  style?: Pick<Segment, 'color' | 'bold' | 'dashed' | 'arrow' | 'extend'>,
): Scene {
  if (a === b) return scene;
  if (edges.has(canonicalEdgeKey(a, b))) return scene;
  const exists = scene.segments.find((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));
  // The origin of an existing line is unchanged: drawing an edge again does not turn it
  // into a user construction, and vice versa.
  if (exists) return scene;
  const segment: Segment = {
    id: segmentId(a, b),
    a,
    b,
    kind,
    ...(style?.color === undefined ? {} : { color: style.color }),
    ...(style?.bold === true ? { bold: true } : {}),
    ...(style?.dashed === true && kind === 'drawn' ? { dashed: true as const } : {}),
    ...(style?.arrow === true && style.extend !== true ? { arrow: true } : {}),
    ...(style?.extend === true && kind === 'drawn' ? { extend: true } : {}),
  };
  return { ...scene, segments: [...scene.segments, segment] };
}

/**
 * Continuing a line past its ends, as the drawn line stores it.
 *
 * A vector ends at its arrowhead and goes no further, so switching the continuation on
 * takes the arrow off. The rule is written once and is read by the «Продолжить прямую»
 * action and by the construction that continues both lines to build their intersection —
 * two surfaces of one operation, not two operations (D-072).
 */
export function extendedSegment(segment: Segment): Segment {
  return { ...segment, extend: true, arrow: false };
}

/** The same rule for the hull's own line, whose arrow is stored as the end it stands on. */
export function extendedEdgeStyle(style: EdgeStyleOverride): EdgeStyleOverride {
  const { arrowTo: _arrowTo, ...rest } = style;
  return { ...rest, extend: true };
}

/** Deleting a point together with the segments and derived points that referred to it. */
export function withoutPoint(scene: Scene, id: string): Scene {
  const dependants = new Set<string>([id]);
  const removedBodies = new Set<string>();
  const removedCircles = new Set<string>();
  const removedSections = new Set<string>();
  let grown = true;
  while (grown) {
    grown = false;
    for (const body of scene.bodies) {
      if (removedBodies.has(body.id)) continue;
      if (bodyRefs(body).some((ref) => dependants.has(ref)) || bodyBodyRefs(body).some((ref) => removedBodies.has(ref))) {
        removedBodies.add(body.id);
        grown = true;
      }
    }
    for (const circle of scene.circles) {
      if (!removedCircles.has(circle.id) && circle.refs.some((ref) => dependants.has(ref))) {
        removedCircles.add(circle.id);
        grown = true;
      }
    }
    for (const section of scene.sections) {
      if (removedSections.has(section.id)) continue;
      if (section.plane.some((ref) => dependants.has(ref)) || (section.target !== undefined && removedBodies.has(section.target))) {
        removedSections.add(section.id);
        grown = true;
      }
    }
    for (const p of scene.points) {
      if (dependants.has(p.id)) continue;
      const refs = definitionRefs(p.def);
      const standsOn = definitionBodyId(p.def);
      const onCircle = definitionCircleId(p.def);
      const onSection = definitionSectionId(p.def);
      if (
        (onSection !== null && removedSections.has(onSection)) ||
        (onCircle !== null && removedCircles.has(onCircle)) ||
        refs.some((ref) => dependants.has(ref)) ||
        (standsOn !== null && removedBodies.has(standsOn))
      ) {
        dependants.add(p.id);
        grown = true;
      }
    }
  }
  const { polygons: oldPolygons, ...rest } = scene;
  const polygons = oldPolygons?.filter((polygon) => polygon.refs.every((ref) => !dependants.has(ref)));
  return withMarkList(
    withoutLostPyramidBases({
      ...rest,
      ...(polygons?.length ? { polygons } : {}),
      points: scene.points.filter((p) => !dependants.has(p.id)),
      segments: scene.segments.filter((s) => !dependants.has(s.a) && !dependants.has(s.b)),
      circles: scene.circles.filter((circle) => circle.refs.every((ref) => !dependants.has(ref))),
      // A polyhedron on chosen points is those points: without one of them it is another set,
      // not the same object with a corner missing (D-039), so it goes with the point.
      polyhedra: scene.polyhedra.filter((polyhedron) => polyhedron.refs.every((ref) => !dependants.has(ref))),
      // A section is its cutting plane, and the plane is its construction: take one of its
      // points away and there is no plane left to recompute the polygon from (D-092).
      sections: scene.sections.filter((section) => !removedSections.has(section.id)),
      bodies: scene.bodies.filter((body) => !removedBodies.has(body.id)),
      edgeStyles: scene.edgeStyles.filter((style) => style.key.split('|').every((endpoint) => !dependants.has(endpoint))),
      faceStyles: scene.faceStyles.filter((style) => style.key.split('|').every((corner) => !dependants.has(corner))),
      // (a mark is a claim about its points: with one of them gone it claims nothing)
    }),
    sceneMarks(scene).filter((mark) => markPoints(mark).every((ref) => !dependants.has(ref))),
  );
}

export function addPoint(scene: Scene, point: Omit<ScenePoint, 'id'>): { scene: Scene; id: string } {
  const used = pointIdSet(scene);
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  const native = template ? templateNativeSlots(template, scene) : null;
  native?.built.points.forEach((point) => used.add(point.name));
  const id = allocateId(point.name, used);
  return { scene: { ...scene, points: [...scene.points, { ...point, id }] }, id };
}

export function updatePoint(scene: Scene, id: string, patch: Partial<ScenePoint>): Scene {
  return { ...scene, points: scene.points.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}
