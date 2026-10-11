/**
 * The frame of a flat drawing: how much of it is visible and at what scale.
 *
 * Shared by the net and the detached drawing. Both show the drawing in an SVG with a `viewBox`,
 * both let it be dragged and scaled, and both keep floating groups of buttons over it —
 * «+ − fit» at the top, the label toggles at the bottom.
 *
 * Hence the fitting rule. «Fit» is a promise to show the whole drawing, and it is visible whole
 * only when none of its edges has slipped under those groups: the label of a corner vertex
 * covered by a button reads as «B(B₁» without the closing bracket, and nothing but moving the
 * drawing away reveals it. The earlier fit computed the margin as a share of the drawing's size
 * and knew nothing of the buttons: a share lives in drawing coordinates, while the buttons
 * occupy fixed screen points, and the two coincided only for suitable window proportions.
 *
 * So the fit is computed in screen points: everything drawn, labels included, is taken and
 * fitted into the part of the canvas the buttons do not occupy.
 *
 * Two things must hold exactly, and both are about place, not size.
 *
 * The middle of the canvas is the middle of the drawing. A click at the canvas centre must hit
 * the centre of a face, not next to it: the «face centre» snap is narrow, and a miss of a couple
 * of dozen points turns it into a snap to the quarters. So the centre of the frame is taken
 * from the geometry, while labels and buttons remain a condition on size: the frame grows until
 * it holds everything measured, but is not shifted sideways for that. Labels stand
 * asymmetrically — «A(A₁)» extends to the right of its vertex — and centring the frame on them
 * would shift the drawing by the width of a label.
 *
 * «Fit» on an unchanged drawing gives the same frame every time. What prevents that is that
 * `getBBox` of a `<text>` is not scale-invariant: glyph outlines are computed from the device
 * raster, and the same word at another zoom is measured a fraction of a percent differently
 * (geometry — polygons, lines, arcs — is measured bit for bit the same). So the measurement is
 * made once per drawing and on a frame known in advance, not on whichever one happens to be
 * shown at that moment.
 *
 * An overlay drawer changes what «the canvas» means. On a narrow screen a side column comes
 * over the drawing without resizing it, and a fit into the whole pane would leave half of a
 * step's triangle under the drawer. So a fit takes the part of the canvas the drawers leave
 * (`drawerCover`): the middle of that strip is the middle of the drawing, and the drawing
 * fits the strip's width. The canvas box itself does not change, so opening or closing a
 * drawer does not refit by itself — as with the scene's camera — and the next fit, a press
 * of “fit” or a new drawing, takes the drawers as they are then.
 */

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { drawerCover, NO_COVER, type SideCover } from './drawerCover';

/** The drawing's frame — what goes into the `viewBox` of its SVG. */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A rectangle in screen points, measured from the top-left corner of the canvas. */
export interface StageRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A floating group of buttons and the canvas edge it is pressed against. */
export interface FloatingControl extends StageRect {
  side: 'top' | 'bottom';
}

/** The margin from the canvas edge — the same one the button groups themselves keep. */
const MARGIN = 8;

/**
 * The least share of the canvas a drawer must leave for a fit to aim into it; below it the
 * strip is a sliver, and the drawing is fitted to the whole canvas as if nothing covered it.
 */
const LEAST_VISIBLE_SHARE = 0.25;

/**
 * The strip of the canvas a fit aims into: what the drawers leave, or the whole canvas when
 * they leave too little to draw in.
 */
export function visibleStrip(width: number, cover: SideCover): { left: number; width: number } {
  const left = Math.max(0, cover.left);
  const rest = width - left - Math.max(0, cover.right);
  return rest >= width * LEAST_VISIBLE_SHARE && rest > 0 ? { left, width: rest } : { left: 0, width };
}

/**
 * A frame in which everything drawn is visible in full, does not go under the buttons and is
 * centred.
 *
 * `centre` is the middle of the geometry in drawing coordinates: it becomes the middle of the
 * canvas. `ink` is everything drawn together with the labels; only its size is taken from
 * there. `stage` is the canvas size in screen points, `controls` the rectangles of the
 * floating groups, measured from the canvas corner.
 *
 * The buttons stand at the corners, not in a continuous strip, so room for them is not always
 * set aside: first the drawing is fitted into the canvas with the usual margin, and the strip
 * grows only when a button really covered the drawing. It grows on both sides at once —
 * otherwise the safe area would slide off the middle of the canvas and drag the drawing with
 * it. The walk is finite: each button adds at most one step, and after its step the drawing
 * is already moved away from it.
 *
 * `cover` is what an overlay drawer takes of the canvas's width from each edge: the
 * drawing is then fitted into the strip that remains (`visibleStrip`), centred on its
 * middle. The frame still spans the whole canvas, so the drawing under the drawer is
 * there when it closes.
 */
export function fitFrame(
  centre: { x: number; y: number },
  ink: ViewBox,
  stage: { width: number; height: number },
  controls: readonly FloatingControl[],
  cover: SideCover = NO_COVER,
): ViewBox {
  const reach = reachAbout(centre, ink);
  const strip = visibleStrip(stage.width, cover);
  let side = { x: MARGIN, y: MARGIN };
  let frame = frameAbout(centre, reach, stage, side, strip);
  for (let pass = 0; pass <= controls.length; pass += 1) {
    const grown = clearOfControls(side, inkOnStage(ink, frame, stage), stage, controls);
    if (!grown) break;
    side = grown;
    frame = frameAbout(centre, reach, stage, side, strip);
  }
  return frame;
}

/** Where the drawing will land on the canvas if shown with this frame. */
export function inkOnStage(ink: ViewBox, frame: ViewBox, stage: { width: number }): StageRect {
  const scale = stage.width / frame.w;
  const left = (ink.x - frame.x) * scale;
  const top = (ink.y - frame.y) * scale;
  return { left, top, right: left + ink.w * scale, bottom: top + ink.h * scale };
}

/**
 * How far the drawing extends from the centre — by its farthest side.
 *
 * The centre is set by the geometry while the labels around it are asymmetric, so what has to
 * fit is not the width of the drawing but twice the reach to the worse side: the frame is
 * symmetric about the centre, and the shorter side gets as much room as the longer one. That
 * is the price of keeping the middle of the canvas the middle of the drawing.
 */
function reachAbout(centre: { x: number; y: number }, ink: ViewBox): { x: number; y: number } {
  return {
    x: Math.max(centre.x - ink.x, ink.x + ink.w - centre.x, 1e-9),
    y: Math.max(centre.y - ink.y, ink.y + ink.h - centre.y, 1e-9),
  };
}

/**
 * A frame around the centre: the whole canvas, equal margins on both sides. The centre stands at
 * the middle of `strip` — the canvas, or the part of it a drawer leaves — and the reach
 * fits the strip's width.
 */
function frameAbout(
  centre: { x: number; y: number },
  reach: { x: number; y: number },
  stage: { width: number; height: number },
  side: { x: number; y: number },
  strip: { left: number; width: number } = { left: 0, width: stage.width },
): ViewBox {
  // The margins do not eat the whole canvas: there can be more buttons than room for them — in
  // a narrow window both strips together are taller than the canvas — and then it is better to
  // show the drawing smaller than not to show it at all.
  const safeW = Math.max(strip.width - 2 * side.x, strip.width * 0.25);
  const safeH = Math.max(stage.height - 2 * side.y, stage.height * 0.25);
  const scale = Math.min(safeW / (2 * reach.x), safeH / (2 * reach.y));
  const w = stage.width / scale;
  const h = stage.height / scale;
  // The frame covers the whole canvas and repeats its proportions, so `meet` adds nothing of its
  // own, and the middle of the strip falls exactly on the centre of the drawing.
  const middle = strip.left + strip.width / 2;
  return { x: centre.x - middle / scale, y: centre.y - h / 2, w, h };
}

/** The margins that move the drawing away from the buttons that covered it. Nothing covered — null. */
function clearOfControls(
  side: { x: number; y: number },
  ink: StageRect,
  stage: { height: number },
  controls: readonly FloatingControl[],
): { x: number; y: number } | null {
  let grown = side;
  for (const control of controls) {
    if (ink.right <= control.left || ink.left >= control.right) continue;
    if (ink.bottom <= control.top || ink.top >= control.bottom) continue;
    const needed = control.side === 'top'
      ? control.bottom + MARGIN
      : stage.height - control.top + MARGIN;
    if (needed > grown.y) grown = { ...grown, y: needed };
  }
  return grown === side ? null : grown;
}

/**
 * Everything drawn on the drawing, labels included: their edges are what goes under the buttons.
 *
 * It is measured on a given frame, not on the one shown now. `getBBox` of a text depends on the
 * rendering scale — glyph outlines come from the raster — and the measurement of the same
 * drawing at another zoom differs by a fraction of a percent. That is less than a pixel in
 * itself, but «fit» must give the same frame every time, so the measurement scale is fixed: the
 * frame is put into the markup, the measurement is taken and the markup is restored as it was.
 * All of this happens within one layout pass, before painting, and the intermediate state never
 * reaches the screen.
 */
function inkOf(svg: SVGSVGElement, at: ViewBox): ViewBox | null {
  const shown = svg.getAttribute('viewBox');
  svg.setAttribute('viewBox', `${at.x} ${at.y} ${at.w} ${at.h}`);
  // The canvas decoration does not count as drawn. `getBBox` measures all descendants without
  // distinction, and an element with `data-ink="none"` is not the drawing but the paper under
  // it: the sketch's grid deliberately extends beyond the frame so as not to break off at the
  // canvas edge, and were it measured, «fit» would fit the frame to the grid it drew itself and
  // would drift away from the drawing every time.
  const decoration = svg.querySelectorAll<SVGElement>('[data-ink="none"]');
  for (const node of decoration) node.style.display = 'none';
  const box = svg.getBBox();
  for (const node of decoration) node.style.removeProperty('display');
  if (shown === null) svg.removeAttribute('viewBox');
  else svg.setAttribute('viewBox', shown);
  return box.width > 0 && box.height > 0
    ? { x: box.x, y: box.y, w: box.width, h: box.height }
    : null;
}

/** The middle of the drawing: it is what the middle of the canvas gets. */
function centreOf(box: ViewBox): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** This drawing's floating button groups — in points measured from the canvas corner. */
function floatingControls(svg: SVGSVGElement): FloatingControl[] {
  const host = svg.parentElement;
  if (!host) return [];
  const stage = svg.getBoundingClientRect();
  const found: FloatingControl[] = [];
  for (const row of host.querySelectorAll('.canvas-overlay')) {
    const side = row.classList.contains('canvas-overlay--bottom') ? 'bottom' : 'top';
    for (const group of row.querySelectorAll('.overlay-group')) {
      const box = group.getBoundingClientRect();
      // An empty spacer group occupies a zero rectangle and covers nothing.
      if (box.width < 1 || box.height < 1) continue;
      found.push({
        side,
        left: box.left - stage.left,
        top: box.top - stage.top,
        right: box.right - stage.left,
        bottom: box.bottom - stage.top,
      });
    }
  }
  return found;
}

/** The drawing's frame and what changes it. */
export interface FlatView {
  /** What is shown now; null — nothing to draw. */
  box: ViewBox | null;
  /** A frame set by hand: dragging and scaling. */
  setBox: Dispatch<SetStateAction<ViewBox | null>>;
  /** Show the whole drawing. */
  fit: () => void;
  /** The frame the last fit set, kept after the frame is moved by hand: the text size is read from it. */
  fitted: ViewBox | null;
  /**
   * The drawn text changed size, so the drawing is measured again; a frame set by hand stays.
   * `useReadableFont` calls it.
   */
  remeasure: (key: number) => void;
}

/**
 * The frame state of one flat drawing.
 *
 * `content` is the drawing in its own coordinates: the middle is taken from it, and the size
 * too while there is no canvas yet and nothing to measure. A change of `content` means a new
 * drawing, and it is shown whole: the earlier scale belonged to the earlier figure.
 */
export function useFlatView(
  svgRef: RefObject<SVGSVGElement | null>,
  content: ViewBox | null,
): FlatView {
  const [box, setBox] = useState<ViewBox | null>(content);
  /** The frame set by the last fit: it shows whether the frame has been touched since. */
  const fitted = useRef<ViewBox | null>(null);
  const [fittedBox, setFittedBox] = useState<ViewBox | null>(null);
  const shown = useRef<ViewBox | null>(box);
  shown.current = box;
  /**
   * The measurement of the drawing is a property of the drawing itself, not of the current
   * frame, so it is made once per drawing. Measuring anew on every fit means getting a slightly
   * different answer each time: the scale is by then different, and text outlines depend on
   * the scale.
   */
  const measured = useRef<{ of: ViewBox | null; ink: ViewBox | null; key: number }>({ of: null, ink: null, key: 0 });
  /** The size class of the text the drawing carries now; a measurement made at another one is stale. */
  const textKey = useRef(0);
  /** How many refits the text has asked for since the last fit made for any other reason. */
  const textRefits = useRef(0);

  const place = useCallback(() => {
    const svg = svgRef.current;
    const stage = svg?.getBoundingClientRect();
    if (!content || !svg || !stage || stage.width <= 1 || stage.height <= 1) {
      fitted.current = content;
      setFittedBox(content);
      setBox(content);
      return;
    }
    if (measured.current.of !== content || measured.current.key !== textKey.current) {
      measured.current = { of: content, ink: inkOf(svg, content), key: textKey.current };
    }
    const frame = fitFrame(
      centreOf(content),
      measured.current.ink ?? content,
      stage,
      floatingControls(svg),
      drawerCover(svg),
    );
    fitted.current = frame;
    setFittedBox(frame);
    setBox(frame);
  }, [content, svgRef]);

  const fit = useCallback(() => {
    textRefits.current = 0;
    place();
  }, [place]);

  // The fit comes before the frame is painted, not after: the canvas is already laid out and
  // there is something to measure, whereas an ordinary effect would show one frame of the old
  // fit and make the drawing jump.
  useLayoutEffect(fit, [fit]);

  // The canvas size is set by the layout and the fit is recorded in screen points: when the
  // layout changes, the earlier frame no longer belongs to the canvas. A frame set by hand is
  // left alone: a person chose it and knows what they are looking at.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (sameBox(shown.current, fitted.current)) fit();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [fit, svgRef]);

  // Each refit runs inside the layout pass the font change started, so React counts the chain
  // as nested updates and abandons the panel past its limit. The chain is cut well before that,
  // and the last frame may be a few percent off the fit of the text it ends with.
  const remeasure = useCallback((key: number) => {
    if (textKey.current === key) return;
    textKey.current = key;
    if (!sameBox(shown.current, fitted.current) || textRefits.current >= MAX_TEXT_REFITS) return;
    textRefits.current += 1;
    place();
  }, [place]);

  return { box, setBox, fit, fitted: fittedBox, remeasure };
}

/**
 * How many times in a row the text growing may refit the drawing. A drawing whose text feeds
 * its frame strongly approaches its fit by a few percent per pass — a canvas a few dozen points
 * tall under two rows of buttons — and would need dozens of passes to settle.
 */
const MAX_TEXT_REFITS = 6;

function sameBox(a: ViewBox | null, b: ViewBox | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * The least size, in screen pixels, of the smallest text on a flat drawing: an edge length, a
 * ratio, a mark beside a vertex. The text is set in the drawing's own units, so a sheet that is
 * fitted small on a notebook screen drew them at about nine pixels.
 */
export const MIN_ANNOTATION_PX = 12;

/**
 * How far the floor may raise the text above its designed size. The raised text takes room the
 * fit then gives it, which shrinks the drawing, which raises the text again: on a canvas too
 * small for twelve-pixel labels around the figure, an unbounded floor shrank the figure to a dot
 * among enormous labels. Past this the canvas is simply too small, and the figure keeps its room.
 */
export const MAX_FONT_RAISE = 3;

/**
 * How many screen pixels one unit of the drawing takes at the frame shown: the `meet` scale
 * of the svg's box into its canvas. `null` until the canvas has been measured.
 */
export function useScreenScale(svgRef: RefObject<SVGSVGElement | null>, box: ViewBox | null): number | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const read = (): void => {
      const rect = svg.getBoundingClientRect();
      setSize((current) => (current && Math.abs(current.width - rect.width) < 0.5 && Math.abs(current.height - rect.height) < 0.5
        ? current : { width: rect.width, height: rect.height }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [svgRef]);
  if (!size || !box || box.w <= 0 || box.h <= 0 || size.width <= 1 || size.height <= 1) return null;
  return Math.min(size.width / box.w, size.height / box.h);
}

/**
 * The font size, in drawing units, of text whose designed size is `font` and which stands at
 * `ratio` of it: raised so that it is never under `MIN_ANNOTATION_PX` on the screen, but at most
 * `MAX_FONT_RAISE` times. A large label size already clears the floor and is left as it is.
 */
export function readableFont(font: number, ratio: number, screenScale: number | null): number {
  if (!screenScale) return font;
  return Math.max(font, Math.min(MIN_ANNOTATION_PX / (ratio * screenScale), font * MAX_FONT_RAISE));
}

/**
 * The readable font of a flat drawing, and the refit its growth needs.
 *
 * The floor makes the font depend on the scale the frame is shown at, and the fit measures the
 * ink with the labels at the font they have then: a fit made before the floor applied reserved
 * room for labels of the designed size, and the raised ones reached under the floating
 * controls. So each change of the font — quantised to a percent, so that the pass settles —
 * measures the drawing again and fits it again, unless the frame was set by hand. The passes feed
 * each other — larger text, a larger frame, a smaller scale, larger text — so both the raise
 * (`MAX_FONT_RAISE`) and the number of refits (`MAX_TEXT_REFITS`) are bounded.
 */
export function useReadableFont(
  svgRef: RefObject<SVGSVGElement | null>,
  view: FlatView,
  designed: number,
  ratio: number,
): number {
  // The scale of the fitted frame, not of the one shown: a fit made after a zoom by hand has to
  // see the same text as the fit before it, or the same drawing would be fitted differently
  // from one press of «вписать» to the next.
  const screenScale = useScreenScale(svgRef, view.fitted);
  const font = readableFont(designed, ratio, screenScale);
  const key = font > 0 ? Math.round(Math.log(font) * 100) : 0;
  const { remeasure } = view;
  // The labels are in the layout with the new size by the time this runs, so the measure sees them.
  useLayoutEffect(() => remeasure(key), [remeasure, key]);
  return font;
}
