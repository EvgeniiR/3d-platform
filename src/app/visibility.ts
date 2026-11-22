/**
 * What the drawings leave out, and why.
 *
 * Visibility is a property of the object in the document, not a state of the workspace
 * (D-055): a lesson is prepared in advance and handed on as a link, so the recipient has
 * to see the drawing the way it was assembled. Hence one field on the object, saved with
 * the document, taken back by the ordinary Ctrl+Z.
 *
 * Two rules live here and nowhere else, so that the 3D scene, the net and the
 * orthographic drawing cannot answer «is this visible» differently.
 *
 * **Hiding never spreads.** It removes exactly the object it was asked about and nothing
 * else. A segment whose end is hidden keeps both of its ends — a point marker went away,
 * the line did not; a solid whose centre is hidden keeps its shape, because the centre is
 * a point and the solid is a solid. The alternative — hiding what leans on the hidden —
 * makes objects disappear that nobody asked about, and the teacher has no way to find out
 * which press did it.
 *
 * **The task outranks the decluttering.** An object the statement names or a task field
 * holds is drawn whatever its flag says, so a solution hint never points into emptiness.
 * The hide action for such an object is unavailable and says so; if the object is named
 * after it was hidden — a task kind that takes the only solid of the scene by itself, for
 * instance — it comes back for the same, stated reason. A plane section is the one
 * deliberate exception, and `hiddenObjects` says why where it is made.
 *
 * **The teacher's staging outranks the task** (D-104). Inside the walkthrough of the teacher's own
 * solution the objects its steps bring in are absent until the step is revealed, whatever the task
 * names: the teacher staged the drawing, and a statement token still names the object.
 */

import { scenePolygons } from '../model/polygons';
import { segmentId } from '../model/sceneObjects';
import { sceneMarks } from '../model/markDefinition';
import { mayAppear, type TeacherStepObject } from '../model/teacherSolution';
import type { Scene, SceneBody, SceneMark } from '../model/types';
import type { StatementState } from './document';
import type { SceneObjectSelection } from './selection';
import { slotIds, type SlotValue } from '../solve/types';

/** An object that can be taken off the drawings: a construction, never figure topology. */
export type HideableRef =
  | { kind: 'point'; id: string }
  | { kind: 'segment'; id: string }
  | { kind: 'circle'; id: string }
  | { kind: 'polyhedron'; id: string }
  | { kind: 'polygon'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'body'; id: string }
  | { kind: 'mark'; id: string };

/** Everything the drawings must leave out right now, by kind. */
export interface HiddenObjects {
  points: ReadonlySet<string>;
  segments: ReadonlySet<string>;
  circles: ReadonlySet<string>;
  polyhedra: ReadonlySet<string>;
  polygons: ReadonlySet<string>;
  sections: ReadonlySet<string>;
  bodies: ReadonlySet<string>;
  marks: ReadonlySet<string>;
}

/** The part of the document visibility depends on. `AppState` and a saved document both fit. */
export interface VisibilityInput {
  scene: Scene;
  slots: Record<string, SlotValue>;
  statement: StatementState;
  /** Present on a workspace state; a saved document has no walkthrough and so no staging. */
  walkthrough?: 'card' | 'collapsed' | null;
  walkthroughSource?: 'solver' | 'teacher';
  revealed?: number;
}

const NOTHING_HIDDEN: HiddenObjects = {
  points: new Set(),
  segments: new Set(),
  circles: new Set(),
  polyhedra: new Set(),
  polygons: new Set(),
  sections: new Set(),
  bodies: new Set(),
  marks: new Set(),
};

/**
 * What the object is in the model, when it is one of the things that can be hidden.
 *
 * A vertex, an edge and a face of the polyhedron return `null`: the figure is its
 * vertices (D-030), and «a hidden vertex» would mean another figure. They do not get the
 * action at all, rather than a disabled one — there is nothing to explain about a
 * question that is not asked.
 */
export function hideableRef(scene: Scene, selection: SceneObjectSelection): HideableRef | null {
  switch (selection.kind) {
    case 'point': {
      const point = scene.points.find((candidate) => candidate.id === selection.id);
      return point && point.role === 'aux' ? { kind: 'point', id: point.id } : null;
    }
    case 'segment': {
      const segment = scene.segments.find((candidate) => candidate.id === selection.id);
      return segment && segment.kind === 'drawn' ? { kind: 'segment', id: segment.id } : null;
    }
    case 'circle':
      return scene.circles.some((circle) => circle.id === selection.id) ? { kind: 'circle', id: selection.id } : null;
    case 'polygon':
      return scenePolygons(scene).some((polygon) => polygon.id === selection.id) ? { kind: 'polygon', id: selection.id } : null;
    case 'polyhedron':
      return scene.polyhedra.some((polyhedron) => polyhedron.id === selection.id) ? { kind: 'polyhedron', id: selection.id } : null;
    case 'section':
      return scene.sections.some((section) => section.id === selection.id) ? { kind: 'section', id: selection.id } : null;
    case 'body':
      return scene.bodies.some((body) => body.id === selection.id) ? { kind: 'body', id: selection.id } : null;
    case 'mark':
      return sceneMarks(scene).some((mark) => mark.id === selection.id) ? { kind: 'mark', id: selection.id } : null;
    case 'edge':
    case 'face':
    case 'figure':
    case 'polyhedron-face':
    // Whether the axes are drawn is the View menu's switch, not a per-object flag.
    case 'axis':
      return null;
  }
}

/** Is the flag set on this object — regardless of whether the task overrides it. */
export function flaggedHidden(scene: Scene, ref: HideableRef): boolean {
  switch (ref.kind) {
    case 'point':
      return scene.points.some((point) => point.id === ref.id && point.hidden === true);
    case 'segment':
      return scene.segments.some((segment) => segment.id === ref.id && segment.hidden === true);
    case 'circle':
      return scene.circles.some((circle) => circle.id === ref.id && circle.hidden === true);
    case 'polygon':
      return scenePolygons(scene).some((polygon) => polygon.id === ref.id && polygon.hidden === true);
    case 'polyhedron':
      return scene.polyhedra.some((polyhedron) => polyhedron.id === ref.id && polyhedron.hidden === true);
    case 'section':
      return scene.sections.some((section) => section.id === ref.id && section.hidden === true);
    case 'body':
      return scene.bodies.some((body) => body.id === ref.id && body.hidden === true);
    case 'mark':
      return sceneMarks(scene).some((mark) => mark.id === ref.id && mark.hidden === true);
  }
}

/**
 * Everything the statement and the task fields name, by id.
 *
 * A line reference contributes its two ends and the drawn segment between them: the
 * segment's id is derived from its ends (`segmentId`), so no second spelling appears.
 * A task field holds ids too — points in every task, the body of a round-solid task —
 * so one flat set answers for both halves.
 */
function namedByTask(input: VisibilityInput): Set<string> {
  const named = new Set<string>();
  const slotValues = Object.values(input.slots).map(slotIds);
  for (const values of slotValues) {
    for (const value of values) named.add(value);
  }
  // A line field persists its two endpoints rather than a second segment identity.
  // Preserve the construction that supplied those endpoints too; otherwise the same
  // segment could be hidden immediately after it was chosen for the task.
  for (const segment of input.scene.segments) {
    if (slotValues.some((values) => values.includes(segment.a) && values.includes(segment.b))) {
      named.add(segment.id);
    }
  }
  if (input.statement.mode === 'scene') {
    for (const node of input.statement.nodes) {
      if (node.kind !== 'reference') continue;
      const reference = node.reference;
      switch (reference.kind) {
        case 'point':
          named.add(reference.pointId);
          break;
        case 'line':
          named.add(reference.a);
          named.add(reference.b);
          named.add(segmentId(reference.a, reference.b));
          break;
        case 'face':
          for (const ref of reference.refs) named.add(ref);
          break;
        case 'body':
          named.add(reference.bodyId);
          break;
        default:
          break;
      }
    }
  }
  return named;
}

/** Is this object one the task speaks about, and therefore drawn whatever its flag says. */
export function namedByStatement(input: VisibilityInput, ref: HideableRef): boolean {
  return namedByTask(input).has(ref.id);
}

/**
 * The constructions the teacher's steps have not brought in yet: the `appears` of every step beyond the
 * revealed ones, while the teacher's walkthrough is open. Nothing of the figure itself can be held back (D-055).
 */
export function notYetAppeared(input: VisibilityInput): HiddenObjects | null {
  const steps = input.scene.teacherSolution?.steps;
  if (input.walkthroughSource !== 'teacher' || !input.walkthrough || !steps) return null;
  const objects = steps.slice(Math.max(0, input.revealed ?? 0)).flatMap((step) => step.appears);
  if (objects.length === 0) return null;
  const held = {
    points: new Set<string>(),
    segments: new Set<string>(),
    circles: new Set<string>(),
    polyhedra: new Set<string>(),
    polygons: new Set<string>(),
    sections: new Set<string>(),
    bodies: new Set<string>(),
    marks: new Set<string>(),
  };
  const hold = (object: TeacherStepObject): void => {
    if (!mayAppear(input.scene, object)) return;
    switch (object.kind) {
      case 'point':
        held.points.add(object.id);
        break;
      case 'segment':
        held.segments.add(object.id);
        break;
      case 'circle':
        held.circles.add(object.id);
        break;
      case 'polyhedron':
        held.polyhedra.add(object.id);
        break;
      case 'polygon':
        held.polygons.add(object.id);
        break;
      case 'section':
        held.sections.add(object.id);
        break;
      case 'body':
        held.bodies.add(object.id);
        break;
      case 'mark':
        held.marks.add(object.id);
        break;
      case 'edge':
      case 'face':
        break;
    }
  };
  objects.forEach(hold);
  return held;
}

/**
 * The number (from 1) of the teacher's step that brings the object in, while that step is not revealed yet; `null` for an
 * object that is not held back. The list and the inspector say so, so an object that is not on the drawing yet is not
 * mistaken for one that is.
 */
export function appearsAtStep(input: VisibilityInput, ref: HideableRef): number | null {
  const steps = input.scene.teacherSolution?.steps;
  if (input.walkthroughSource !== 'teacher' || !input.walkthrough || !steps) return null;
  const from = Math.max(0, input.revealed ?? 0);
  const at = steps.findIndex(
    (step, index) =>
      index >= from &&
      step.appears.some((object) => 'id' in object && object.kind === ref.kind && object.id === ref.id && mayAppear(input.scene, object)),
  );
  return at < 0 ? null : at + 1;
}

/** A selected face of a derived body appears with that body. */
export function selectionAppearsAtStep(input: VisibilityInput, selection: SceneObjectSelection): number | null {
  const ref =
    selection.kind === 'polyhedron-face'
      ? { kind: 'polyhedron' as const, id: selection.polyhedronId }
      : hideableRef(input.scene, selection);
  return ref ? appearsAtStep(input, ref) : null;
}

/**
 * The single answer to «what is not drawn now». Every drawing filters by this set, and
 * so does every hit test: a hidden object is gone from the drawing entirely, and an
 * invisible object must never stay an unexpected active area (AGENTS, UX).
 */
export function hiddenObjects(input: VisibilityInput): HiddenObjects {
  const scene = input.scene;
  const anyFlag =
    scene.points.some((point) => point.hidden) ||
    scene.segments.some((segment) => segment.hidden) ||
    scene.circles.some((circle) => circle.hidden) ||
    scene.polyhedra.some((polyhedron) => polyhedron.hidden) ||
    scenePolygons(scene).some((polygon) => polygon.hidden) ||
    scene.sections.some((section) => section.hidden) ||
    scene.bodies.some((body) => body.hidden) ||
    sceneMarks(scene).some((mark) => mark.hidden);
  const staged = notYetAppeared(input);
  if (!anyFlag && staged === null) return NOTHING_HIDDEN;
  const named = namedByTask(input);
  const take = (ids: readonly { id: string; hidden?: true }[], held?: ReadonlySet<string>): Set<string> =>
    new Set(ids.filter((item) => (item.hidden === true && !named.has(item.id)) || held?.has(item.id) === true).map((item) => item.id));
  return {
    points: take(scene.points, staged?.points),
    segments: take(scene.segments, staged?.segments),
    circles: take(scene.circles, staged?.circles),
    polyhedra: take(scene.polyhedra, staged?.polyhedra),
    polygons: take(scenePolygons(scene), staged?.polygons),
    /*
     * A section stays hidden even while the task speaks about its plane — on purpose.
     *
     * A task field can be recognised as naming one (`sectionOfTaskField`), so this is a
     * decision and no longer a gap. Three things make it the right one. The polygon of a
     * section is normally the *answer*: “construct the section by plane MNK and find its area” is the commonest section task there is, and the inspector already keeps its
     * area behind a deliberate reveal for exactly that reason (D-059) — drawing the shape
     * is a larger disclosure than printing the number. Hiding one is therefore lesson
     * preparation, “construct it yourself”, and the override would take that away and disable
     * “Hide” on top of it.
     *
     * The danger the override exists against does not arise here either: a revealed step
     * draws the cut from its own cue, which the solver computes from the plane and which
     * this set never filters. And what the sentence actually names is the three points of
     * the plane — those are task-field values, so the ordinary rule above already keeps
     * every letter the statement says on the drawing.
     */
    sections: take(scene.sections, staged?.sections),
    bodies: take(scene.bodies, staged?.bodies),
    // A mark is never named by a task: it is a claim on the drawing, and the task outranks nothing here.
    marks: take(sceneMarks(scene), staged?.marks),
  };
}

/** Is there anything to bring back — the condition “Show all hidden objects” appears under. */
export function hasHiddenObjects(input: VisibilityInput): boolean {
  // Only the flags: what a step has not brought in yet is not one the teacher can "show all" of.
  const hidden = hiddenObjects({ scene: input.scene, slots: input.slots, statement: input.statement });
  return (
    hidden.points.size > 0 ||
    hidden.segments.size > 0 ||
    hidden.circles.size > 0 ||
    hidden.polyhedra.size > 0 ||
    hidden.polygons.size > 0 ||
    hidden.sections.size > 0 ||
    hidden.bodies.size > 0 ||
    hidden.marks.size > 0
  );
}

/** The scene with every hidden flag cleared — what “Show all hidden objects” leaves behind. */
export function withEverythingShown(scene: Scene): Scene {
  const show = <T extends { hidden?: true }>(item: T): T => {
    if (item.hidden !== true) return item;
    const next = { ...item };
    delete next.hidden;
    return next;
  };
  return {
    ...scene,
    points: scene.points.map(show),
    segments: scene.segments.map(show),
    circles: scene.circles.map(show),
    polyhedra: scene.polyhedra.map(show),
    ...(scene.polygons === undefined ? {} : { polygons: scene.polygons.map(show) }),
    sections: scene.sections.map(show),
    // The cast is the one `updateBody` already uses: spreading a discriminated union
    // loses the tag for the compiler, though not for the value.
    bodies: scene.bodies.map((body) => show(body) as SceneBody),
    ...(scene.marks === undefined ? {} : { marks: scene.marks.map(show) }),
  };
}

/** The scene with one object taken off the drawings, or put back on them. */
export function withHidden(scene: Scene, ref: HideableRef, hidden: boolean): Scene {
  const change = <T extends { id: string; hidden?: true }>(item: T, allowed: boolean): T => {
    if (item.id !== ref.id || !allowed) return item;
    if (hidden) return item.hidden === true ? item : { ...item, hidden: true };
    if (item.hidden !== true) return item;
    const next = { ...item };
    delete next.hidden;
    return next;
  };
  const replace = <T>(items: readonly T[], update: (item: T) => T): T[] | null => {
    let changed = false;
    const next = items.map((item) => {
      const result = update(item);
      if (result !== item) changed = true;
      return result;
    });
    return changed ? next : null;
  };
  switch (ref.kind) {
    case 'point': {
      const points = replace(scene.points, (point) => change(point, point.role === 'aux'));
      return points ? { ...scene, points } : scene;
    }
    case 'segment': {
      const segments = replace(scene.segments, (segment) => change(segment, segment.kind === 'drawn'));
      return segments ? { ...scene, segments } : scene;
    }
    case 'circle': {
      const circles = replace(scene.circles, (circle) => change(circle, true));
      return circles ? { ...scene, circles } : scene;
    }
    case 'polygon': {
      const polygons = replace(scenePolygons(scene), (polygon) => change(polygon, true));
      return polygons ? { ...scene, polygons } : scene;
    }
    case 'polyhedron': {
      const polyhedra = replace(scene.polyhedra, (polyhedron) => change(polyhedron, true));
      return polyhedra ? { ...scene, polyhedra } : scene;
    }
    case 'section': {
      const sections = replace(scene.sections, (section) => change(section, true));
      return sections ? { ...scene, sections } : scene;
    }
    case 'body': {
      const bodies = replace(scene.bodies, (body) => change(body, true) as SceneBody);
      return bodies ? { ...scene, bodies } : scene;
    }
    case 'mark': {
      const marks = replace(sceneMarks(scene), (mark) => change(mark, true) as SceneMark);
      return marks ? { ...scene, marks } : scene;
    }
  }
}
