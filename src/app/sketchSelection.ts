/**
 * Objects currently selected on the flat «Набросок» page.
 *
 * Kept apart from `SceneObjectSelection` (`app/selection.ts`) on purpose: that type feeds
 * task slots, `StatementReference`, and `objectActions` — every one of the exact model's
 * surfaces that a sketch must never reach (see `model/sketch.ts` and
 * `model/types.ts`'s `Sketch` doc comment). A single shared selection type would have been
 * one accidental switch-case away from wiring a schematic point into the solver. A single
 * member and the multi-selection built from it are transient workspace state: neither is
 * written into the document, undo history, or autosave.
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
export type SketchSelections = SketchSelection[];

/** Visible transient workflow for assigning a line-to-plane schematic relation on canvas. */
export type SketchRelationPick =
  | { kind: 'occlusion'; lineId: string; blobIds: string[] }
  | { kind: 'perpendicular'; lineId: string; blobId: string | null; at: 'a' | 'b' };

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
    area: sketch.areas,
  };
  return alive[selection.kind].some((object) => object.id === selection.id) ? selection : null;
}

/** Keeps a heterogeneous multi-selection live and removes accidental duplicates. */
export function liveSketchSelections(selections: readonly SketchSelection[], sketch: Sketch): SketchSelections {
  const live: SketchSelections = [];
  for (const selection of selections) {
    if (!liveSketchSelection(selection, sketch)) continue;
    if (live.some((item) => sameSketchSelection(item, selection))) continue;
    live.push(selection);
  }
  return live;
}

/** Replace the selection, or toggle one member when Shift/Ctrl/⌘ or board multi-select is active. */
export function selectSketchObject(
  current: readonly SketchSelection[],
  selection: SketchSelection | null,
  additive = false,
): SketchSelections {
  if (!selection) return [];
  if (!additive) return [selection];
  const exists = current.some((item) => sameSketchSelection(item, selection));
  return exists
    ? current.filter((item) => !sameSketchSelection(item, selection))
    : [...current, selection];
}
