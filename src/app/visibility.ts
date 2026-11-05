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
 */

import { segmentId } from '../model/sceneObjects';
import type { Scene, SceneBody } from '../model/types';
import type { StatementState } from './document';
import type { SceneObjectSelection } from './selection';
import { slotIds, type SlotValue } from '../solve/types';

/** An object that can be taken off the drawings: a construction, never figure topology. */
export type HideableRef =
  | { kind: 'point'; id: string }
  | { kind: 'segment'; id: string }
  | { kind: 'circle'; id: string }
  | { kind: 'polyhedron'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'body'; id: string };

/** Everything the drawings must leave out right now, by kind. */
export interface HiddenObjects {
  points: ReadonlySet<string>;
  segments: ReadonlySet<string>;
  circles: ReadonlySet<string>;
  polyhedra: ReadonlySet<string>;
  sections: ReadonlySet<string>;
  bodies: ReadonlySet<string>;
}

/** The part of the document visibility depends on. `AppState` and a saved document both fit. */
export interface VisibilityInput {
  scene: Scene;
  slots: Record<string, SlotValue>;
  statement: StatementState;
}

const NOTHING_HIDDEN: HiddenObjects = {
  points: new Set(),
  segments: new Set(),
  circles: new Set(),
  polyhedra: new Set(),
  sections: new Set(),
  bodies: new Set(),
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
    case 'polyhedron':
      return scene.polyhedra.some((polyhedron) => polyhedron.id === selection.id) ? { kind: 'polyhedron', id: selection.id } : null;
    case 'section':
      return scene.sections.some((section) => section.id === selection.id) ? { kind: 'section', id: selection.id } : null;
    case 'body':
      return scene.bodies.some((body) => body.id === selection.id) ? { kind: 'body', id: selection.id } : null;
    case 'edge':
    case 'face':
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
    case 'polyhedron':
      return scene.polyhedra.some((polyhedron) => polyhedron.id === ref.id && polyhedron.hidden === true);
    case 'section':
      return scene.sections.some((section) => section.id === ref.id && section.hidden === true);
    case 'body':
      return scene.bodies.some((body) => body.id === ref.id && body.hidden === true);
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
    scene.sections.some((section) => section.hidden) ||
    scene.bodies.some((body) => body.hidden);
  if (!anyFlag) return NOTHING_HIDDEN;
  const named = namedByTask(input);
  const take = (ids: readonly { id: string; hidden?: true }[]): Set<string> =>
    new Set(ids.filter((item) => item.hidden === true && !named.has(item.id)).map((item) => item.id));
  return {
    points: take(scene.points),
    segments: take(scene.segments),
    circles: take(scene.circles),
    polyhedra: take(scene.polyhedra),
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
    sections: take(scene.sections),
    bodies: take(scene.bodies),
  };
}

/** Is there anything to bring back — the condition “Show all hidden objects” appears under. */
export function hasHiddenObjects(input: VisibilityInput): boolean {
  const hidden = hiddenObjects(input);
  return (
    hidden.points.size > 0 ||
    hidden.segments.size > 0 ||
    hidden.circles.size > 0 ||
    hidden.polyhedra.size > 0 ||
    hidden.sections.size > 0 ||
    hidden.bodies.size > 0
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
    sections: scene.sections.map(show),
    // The cast is the one `updateBody` already uses: spreading a discriminated union
    // loses the tag for the compiler, though not for the value.
    bodies: scene.bodies.map((body) => show(body) as SceneBody),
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
  }
}
