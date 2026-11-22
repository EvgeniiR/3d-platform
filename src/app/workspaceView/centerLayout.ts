/**
 * What stands in the centre of the workspace: which flat drawing is on screen, whether the 3D
 * scene stands beside it, and whose column and tool rail it is. These are separate questions
 * with one answer for the strip, the rail, the panels and the camera.
 */

import { tr } from '../../i18n/messages';
import { isSceneEmpty } from '../../model/sceneObjects';
import type { Scene } from '../../model/types';
import type { CenterView } from '../store';

export interface CenterLayoutInput {
  centerView: CenterView;
  /** The saved choice «фигура рядом»: the figure stands beside a flat drawing. */
  withFigurePreference: boolean;
  sketchFocus: CenterView;
  scene: Scene;
  /** What the net can draw. */
  net: { hasFaces: boolean; hasBodies: boolean; warning: string | null; bodyWarning: string | undefined };
  projection: {
    hasFaces: boolean;
    hasBodies: boolean;
    /** A scene with no figure that holds points, lines or planes: it is drawn from them. */
    hasSpaceObjects: boolean;
    hasStepFigure: boolean;
    hasTrueShape?: boolean;
    warning: string | null | undefined;
  };
  /** What the moving fold has to move. */
  fold: { hasFaces: boolean; hasCones: boolean };
}

export interface CenterLayout {
  /** The flat drawing on screen; null when the scene alone is. */
  flatPanel: Exclude<CenterView, 'figure'> | null;
  /** Whether the drawing can stand beside the scene at all. */
  pairAvailable: boolean;
  withFigure: boolean;
  foldAvailable: boolean;
  flatAvailable: boolean;
  flatUnavailableMessage: string | null;
  layout: 'both' | 'figure' | CenterView;
  moveDisabled: boolean;
  sketchPaired: boolean;
  focusView: CenterView;
}

export function centerLayout(input: CenterLayoutInput): CenterLayout {
  const { centerView, scene } = input;
  const flatPanel = centerView === 'figure' ? null : centerView;
  /*
   * Whether this drawing can stand beside the scene at all.
   *
   * For the net and the projection the answer is always «yes»: they are views of the figure,
   * and without it they have nothing to show by themselves. The sketch is the only drawing that
   * lives in a document without a single vertex (that is its main scenario), and there is
   * nothing to put beside it: an empty three-dimensional stand would take half of the canvas
   * and show nothing. So for a sketch the pair is offered exactly when the document has a
   * figure. A pair of a schematic drawing with an exact one is not the confusion the page must
   * rule out: that confusion is guarded against by the sketch's own palette, handwritten
   * language, properties column and the ban on a sketch reaching the solver.
   */
  const pairAvailable = centerView !== 'sketch' || !isSceneEmpty(scene);
  const withFigure = centerView === 'figure' || (input.withFigurePreference && pairAvailable);
  const foldAvailable = withFigure && (input.fold.hasFaces || input.fold.hasCones);
  const flatAvailable =
    flatPanel === 'net'
      ? input.net.hasFaces || input.net.hasBodies
      : flatPanel === 'projection'
        ? input.projection.hasFaces ||
          input.projection.hasBodies ||
          input.projection.hasSpaceObjects ||
          input.projection.hasStepFigure ||
          input.projection.hasTrueShape === true
        : flatPanel === 'sketch';
  const flatUnavailableMessage =
    flatPanel === 'net'
      ? (input.net.bodyWarning ?? input.net.warning ?? tr('Для этой фигуры развёртка недоступна'))
      : flatPanel === 'projection'
        ? (input.projection.warning ?? tr('Для этой фигуры выносной чертёж недоступен'))
        : null;
  // An unavailable companion must not reserve half of the central stage: the useful
  // 3D scene remains full-size and the refusal is shown as an explicit overlay.
  const layout = flatPanel && withFigure && flatAvailable ? 'both' : withFigure ? 'figure' : centerView;
  // The net and the projection compute a dragged point's new place via the 3D scene's own ray
  // math, so «Перенести» needs the figure sitting beside them. A sketch drags itself, in its
  // own flat coordinates, so it is never disabled.
  const moveDisabled = (flatPanel === 'net' || flatPanel === 'projection') && !withFigure;
  /** Both panels are shown at once — there is someone to hand the column and the tool rail to. */
  const sketchPaired = centerView === 'sketch' && layout === 'both';
  // Outside the pair, or outside «Набросок», both parts of the screen follow the open tab.
  const focusView: CenterView = sketchPaired ? input.sketchFocus : centerView;
  return {
    flatPanel,
    pairAvailable,
    withFigure,
    foldAvailable,
    flatAvailable,
    flatUnavailableMessage,
    layout,
    moveDisabled,
    sketchPaired,
    focusView,
  };
}
