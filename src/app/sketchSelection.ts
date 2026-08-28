/**
 * The object currently selected on the flat «Набросок» page.
 *
 * Kept apart from `SceneObjectSelection` (`app/selection.ts`) on purpose: that type feeds
 * task slots, `StatementReference`, and `objectActions` — every one of the exact model's
 * surfaces that a sketch must never reach (see `model/sketch.ts` and
 * `model/types.ts`'s `Sketch` doc comment). A single shared selection type would have been
 * one accidental switch-case away from wiring a schematic point into the solver. Like
 * `SceneObjectSelection`, this is transient workspace state: it is never written into the
 * document, undo history, or autosave.
 */

import type { SketchObjectKind } from '../model/sketch';
import type { Sketch } from '../model/types';

/**
 * One object of the sketch, named by its kind and id. The kinds are `SketchObjectKind`
 * (`model/sketch.ts`) one for one — the model's list of what a sketch holds is the list of
 * what can be selected on it, so a kind added there is a compile error here until it is
 * given a route in `SketchInspector` and a way to be picked in `SketchPanel`.
 */
export type SketchSelection = { kind: SketchObjectKind; id: string };

export function sameSketchSelection(one: SketchSelection, two: SketchSelection): boolean {
  return one.kind === two.kind && one.id === two.id;
}

/**
 * A selection whose object still exists. Deletion, undo, and loading another document
 * must not leave a stale selection pointing at nothing — the same rule `liveSelection`
 * applies to the exact model's selection.
 */
export function liveSketchSelection(selection: SketchSelection | null, sketch: Sketch): SketchSelection | null {
  if (!selection) return null;
  const alive: Record<SketchObjectKind, readonly { id: string }[]> = {
    point: sketch.points,
    line: sketch.lines,
    blob: sketch.blobs,
    label: sketch.labels,
    stroke: sketch.strokes,
    circle: sketch.circles,
    angle: sketch.angles,
  };
  return alive[selection.kind].some((object) => object.id === selection.id) ? selection : null;
}
