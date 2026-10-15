/** The interaction tools and which of them a drawing can honour. */
import type { CenterView } from '../document';
import type { InteractionMode } from './types';

/** Tools whose button exists only in the sketch rail (`SKETCH_TOOLS`). */
const SKETCH_ONLY_MODES: readonly InteractionMode[] = ['pan', 'blob', 'label', 'pencil', 'circle', 'angle'];

/**
 * The tool a drawing opens with, until the teacher picks another one.
 *
 * For the sketch that is “Pan”, the hand. The active tool is stored nowhere — not in the
 * document and not in `PresentationState`, so a task arriving by link never brings its
 * author's tool with it — which means every page load and every opened task starts from this
 * default. On a schematic the first act is almost always to look around and move the sheet
 * rather than to build: a hand creates nothing, so a miss with it costs nothing, while a page
 * opened on “Place point” answers the first stray click with a point. The other drawings
 * open on “Select”: a drag there already moves the sheet or turns the camera, and they have
 * no hand of their own.
 */
export function defaultModeFor(view: CenterView): InteractionMode {
  return view === 'sketch' ? 'pan' : 'select';
}

/**
 * A tool this drawing can honour: one that belongs to another page becomes the page default.
 *
 * Needed wherever the active tool and the drawing on screen change independently — otherwise
 * a state is left in which no rail button is pressed and a click on the drawing does nothing:
 * `PICK_ORDER` is empty for a sketch tool on the 3D scene. There are two such places: the
 * view switch (`set-center-view`) and an opened document, which may come with another drawing.
 *
 * `from` is the drawing being left, when leaving is the reason for asking. A tool that is
 * merely the page that page opened with (its `defaultModeFor`) was never chosen — it came to
 * the teacher by itself, so there is nothing to carry over to another page, which has a
 * default of its own. Without this the default would hold only until the first tab switch:
 * sketch → “Figure” → sketch came back on “Select”, because the hand cannot live on the
 * figure and was replaced there, while “Select” is valid on the sketch and therefore stayed.
 * Anything picked by hand that exists on the new page survives the switch untouched —
 * “Place point” and “Line” are not taken away.
 */
export function modeForView(mode: InteractionMode, view: CenterView, from?: CenterView): InteractionMode {
  if (from !== undefined && mode === defaultModeFor(from)) return defaultModeFor(view);
  if (view === 'sketch') return mode === 'move' ? defaultModeFor(view) : mode;
  return SKETCH_ONLY_MODES.includes(mode) ? defaultModeFor(view) : mode;
}
