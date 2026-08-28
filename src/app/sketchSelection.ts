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

import type { Sketch } from '../model/types';

export type SketchSelection =
  | { kind: 'point'; id: string }
  | { kind: 'line'; id: string }
  | { kind: 'blob'; id: string }
  | { kind: 'label'; id: string };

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
  switch (selection.kind) {
    case 'point':
      return sketch.points.some((point) => point.id === selection.id) ? selection : null;
    case 'line':
      return sketch.lines.some((line) => line.id === selection.id) ? selection : null;
    case 'blob':
      return sketch.blobs.some((blob) => blob.id === selection.id) ? selection : null;
    case 'label':
      return sketch.labels.some((label) => label.id === selection.id) ? selection : null;
  }
}
