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
 * (`sceneCover`): the middle of that strip is the middle of the drawing, and the drawing
 * fits the strip's width. The canvas box itself does not change, so opening or closing a
 * drawer does not refit by itself — as with the scene's camera — and the next fit, a press
 * of “fit” or a new drawing, takes the drawers as they are then. A folded walkthrough
 * caption also reserves its bottom band; its appearance, wrapping and removal refit only
 * a frame that has not been moved by hand.
 */

import { useCallback, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { sceneCover, NO_COVER, type SideCover } from './drawerCover';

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
 * canvas. `ink` is the bounds of everything drawn, including labels, relative to that
 * geometry centre. `stage` is the canvas size in screen points, `controls` the rectangles of the
 * floating groups, measured from the canvas corner.
 *
 * The buttons stand at the corners, not in a continuous strip. At a given scale the
 * drawing's four edges are linear functions of that scale. Each control therefore excludes
 * one open interval of scales; the largest scale outside those intervals fits without
 * shrinking into a full-height band just because one label touches a corner control.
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
  const vertical = visibleStrip(stage.height, { left: 0, right: cover.bottom ?? 0 });
  const safeW = Math.max(strip.width - 2 * MARGIN, strip.width * 0.25);
  const safeH = Math.max(vertical.width - 2 * MARGIN, vertical.width * 0.25);
  let scale = Math.min(safeW / (2 * reach.x), safeH / (2 * reach.y));
  const middle = { x: strip.left + strip.width / 2, y: vertical.width / 2 };
  const forbidden = controls
    .filter((control) => control.right > control.left && control.bottom > control.top)
    .map((control) => coveredScales(centre, ink, middle, control))
    .filter((interval): interval is { from: number; to: number } => interval !== null)
    .sort((a, b) => b.from - a.from);
  // Descending lower endpoints make this finite: after crossing an interval's lower
  // edge, every later candidate stays below it and can never enter that interval again.
  for (const interval of forbidden) {
    if (scale > interval.from && scale < interval.to) scale = interval.from;
  }
  // A control over the geometry's centre can leave no positive clear scale. Keep a
  // small drawing in that overcrowded pane rather than returning an empty frame.
  if (scale <= 0) scale = Math.min((strip.width * 0.25) / (2 * reach.x), (vertical.width * 0.25) / (2 * reach.y));
  return { x: centre.x - middle.x / scale, y: centre.y - middle.y / scale, w: stage.width / scale, h: stage.height / scale };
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
 * Scales at which the ink overlaps a control's rectangle and its eight-pixel clearance.
 * Each overlap condition is a strict linear inequality in scale, so their intersection
 * is one open interval. Its endpoints are allowed: touching the clearance keeps the ink
 * separated from the actual control, without a pixel tolerance or an iterative search.
 */
function coveredScales(
  centre: { x: number; y: number },
  ink: ViewBox,
  middle: { x: number; y: number },
  control: StageRect,
): { from: number; to: number } | null {
  let from = 0;
  let to = Infinity;
  const conditions = [
    [middle.x - control.left + MARGIN, ink.x + ink.w - centre.x],
    [control.right + MARGIN - middle.x, centre.x - ink.x],
    [middle.y - control.top + MARGIN, ink.y + ink.h - centre.y],
    [control.bottom + MARGIN - middle.y, centre.y - ink.y],
  ];
  for (const [constant, slope] of conditions) {
    // constant + slope * scale > 0 means these two edges overlap.
    if (slope === 0) {
      if (constant <= 0) return null;
    } else if (slope > 0) from = Math.max(from, -constant / slope);
    else to = Math.min(to, -constant / slope);
  }
  return to > from ? { from, to } : null;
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
  return box.width > 0 && box.height > 0 ? { x: box.x, y: box.y, w: box.width, h: box.height } : null;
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
  /** Identity of geometry and available screen space, independent of font and measured ink. */
  layout: object | null;
  /**
   * The drawn text changed size, so the drawing is measured again; a frame set by hand stays.
   * `useReadableFont` calls it. Returns false at the refit bound so the font retains its
   * last measured size.
   */
  remeasure: (key: number) => boolean;
  /** Label placement changed at the same font size; invalidate ink without resetting a manual frame. */
  remeasureInk: () => void;
}

/**
 * The frame state of one flat drawing.
 *
 * `content` is the drawing in its own coordinates: the middle is taken from it, and the size
 * too while there is no canvas yet and nothing to measure. A change of `content` means a new
 * drawing, and it is shown whole: the earlier scale belonged to the earlier figure.
 */
export function useFlatView(svgRef: RefObject<SVGSVGElement | null>, content: ViewBox | null): FlatView {
  const [box, setShownBox] = useState<ViewBox | null>(content);
  // Ownership is explicit: several internal layout effects can update the fitted frame
  // before React commits it. Comparing the rendered and fitted numbers in that interval
  // would mistake an automatic refit for a manual gesture and bypass its iteration bound.
  const manual = useRef(false);
  const shownBox = useRef(box);
  shownBox.current = box;
  const setBox = useCallback<Dispatch<SetStateAction<ViewBox | null>>>((update) => {
    const current = shownBox.current;
    const next = typeof update === 'function' ? update(current) : update;
    if (sameBox(current, next)) return;
    manual.current = true;
    shownBox.current = next;
    setShownBox(next);
  }, []);
  /** The last fitted frame supplies text size independently of a later manual frame. */
  const [fittedBox, setFittedBox] = useState<ViewBox | null>(null);
  const [layout, setLayout] = useState<{ content: ViewBox; signature: string } | null>(null);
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
      setFittedBox(content);
      shownBox.current = content;
      setShownBox(content);
      return;
    }
    if (measured.current.of !== content || measured.current.key !== textKey.current) {
      measured.current = { of: content, ink: inkOf(svg, content), key: textKey.current };
    }
    const controls = floatingControls(svg);
    const cover = sceneCover(svg);
    const signature = JSON.stringify([stage.width, stage.height, controls, cover]);
    setLayout((current) => (current?.content === content && current.signature === signature ? current : { content, signature }));
    const frame = fitFrame(centreOf(content), measured.current.ink ?? content, stage, controls, cover);
    setFittedBox(frame);
    shownBox.current = frame;
    setShownBox(frame);
  }, [content, svgRef]);

  const fit = useCallback(() => {
    manual.current = false;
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
    const refit = (): void => {
      if (!manual.current) fit();
    };
    const observer = new ResizeObserver(refit);
    observer.observe(svg);
    const workspace = svg.closest('.workspace');
    let caption: Element | null = null;
    const watchCaption = (): void => {
      const next = workspace?.querySelector('.step-caption') ?? null;
      if (next === caption) return;
      if (caption) observer.unobserve(caption);
      caption = next;
      if (caption) observer.observe(caption);
      refit();
    };
    watchCaption();
    // A caption is outside the SVG and can appear without resizing it. Observe its
    // lifetime separately; its wrapping and content changes are covered by ResizeObserver.
    const mutations = workspace && typeof MutationObserver !== 'undefined' ? new MutationObserver(watchCaption) : null;
    if (workspace) mutations?.observe(workspace, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutations?.disconnect();
    };
  }, [fit, svgRef]);

  // Each refit runs inside the layout pass the font change started, so React counts the chain
  // as nested updates and abandons the panel past its limit. The chain is cut well before that,
  // and the font keeps the last size actually measured when that bound is reached.
  const remeasure = useCallback(
    (key: number) => {
      if (textKey.current === key) return true;
      const automatic = !manual.current;
      if (automatic && textRefits.current >= MAX_TEXT_REFITS) return false;
      textKey.current = key;
      if (automatic) {
        textRefits.current += 1;
        place();
      }
      return true;
    },
    [place],
  );

  const [inkRevision, setInkRevision] = useState(0);
  const remeasureInk = useCallback(() => {
    measured.current.of = null;
    setInkRevision((revision) => revision + 1);
  }, []);
  // Label metrics can arrive in the same layout pass as a font refit. Measure
  // on the next commit, when its finished placement and frame are both in the DOM.
  useLayoutEffect(() => {
    if (inkRevision > 0 && !manual.current) place();
  }, [inkRevision, place]);

  return { box, setBox, fit, fitted: fittedBox, layout, remeasure, remeasureInk };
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
function useScreenScale(svgRef: RefObject<SVGSVGElement | null>, box: ViewBox | null): number | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const read = (): void => {
      const rect = svg.getBoundingClientRect();
      setSize((current) =>
        current && Math.abs(current.width - rect.width) < 0.5 && Math.abs(current.height - rect.height) < 0.5
          ? current
          : { width: rect.width, height: rect.height },
      );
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
 * (`MAX_FONT_RAISE`) and the number of refits (`MAX_TEXT_REFITS`) are bounded. At that bound,
 * keep the last font whose ink was measured, so another Fit restores exactly the same frame.
 * Changed geometry, available screen space or designed font releases that size for the new layout.
 */
export function useReadableFont(svgRef: RefObject<SVGSVGElement | null>, view: FlatView, designed: number, ratio: number): number {
  // The scale of the fitted frame, not of the one shown: a fit made after a zoom by hand has to
  // see the same text as the fit before it, or the same drawing would be fitted differently
  // from one press of «вписать» to the next.
  const screenScale = useScreenScale(svgRef, view.fitted);
  const acceptedFont = useRef(designed);
  const [frozen, setFrozen] = useState<{ font: number; at: object | null; designed: number; ratio: number } | null>(null);
  const frozenHere = frozen && frozen.at === view.layout && frozen.designed === designed && frozen.ratio === ratio;
  const candidate = readableFont(designed, ratio, screenScale);
  // Quantise the rendered font as well as its measurement key. Otherwise a metric
  // observer can keep refitting slightly different glyphs inside the same key forever.
  const rounded = Math.exp(Math.ceil(Math.log(candidate) * 100) / 100);
  const font = frozenHere ? frozen.font : Math.max(designed, Math.min(rounded, designed * MAX_FONT_RAISE));
  const key = font > 0 ? Math.round(Math.log(font) * 100) : 0;
  const { remeasure } = view;
  // The labels are in the layout with the new size by the time this runs, so the measure sees them.
  useLayoutEffect(() => {
    if (remeasure(key)) acceptedFont.current = font;
    else if (!frozenHere) setFrozen({ font: acceptedFont.current, at: view.layout, designed, ratio });
  }, [remeasure, key, font, frozenHere, view.layout, designed, ratio]);
  return font;
}
