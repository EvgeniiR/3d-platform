import { describe, expect, it } from 'vitest';
import { coverOf, type SideCover } from './drawerCover';
import {
  fitFrame,
  inkOnStage,
  MAX_FONT_RAISE,
  MIN_ANNOTATION_PX,
  readableFont,
  visibleStrip,
  type FloatingControl,
  type ViewBox,
} from './flatFrame';

/** The middle of the drawing — what must land on the middle of the canvas. */
function centreOf(box: ViewBox): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/**
 * The labels around the geometry. They are asymmetric on purpose: «A(A₁)» extends to the right
 * of its vertex, and a fit that centred the frame on the measured area would shift the drawing.
 */
function withLabels(geometry: ViewBox): ViewBox {
  const right = geometry.w * 0.16;
  const up = geometry.h * 0.05;
  return { x: geometry.x, y: geometry.y - up, w: geometry.w + right, h: geometry.h + up };
}

/**
 * The fit of a flat drawing.
 *
 * The defect lives in parameters — the proportions of the canvas and of the drawing — not in
 * one unlucky case: the earlier fit left a margin as a share of the drawing's size, and that
 * matched the on-screen size of the buttons only for suitable window proportions. So the
 * check runs over a grid: a square drawing and an elongated one, a wide canvas and a tall one.
 */

/** The button strips are like those of real drawings: groups at the corners, height 50. */
function controls(stage: { width: number; height: number }): FloatingControl[] {
  return [
    { side: 'top', left: 8, top: 8, right: 234, bottom: 58 },
    { side: 'top', left: stage.width - 198, top: 8, right: stage.width - 8, bottom: 58 },
    { side: 'bottom', left: stage.width - 179, top: stage.height - 58, right: stage.width - 8, bottom: stage.height - 8 },
  ];
}

const STAGES = [
  { width: 764, height: 384 },
  { width: 764, height: 900 },
  { width: 380, height: 700 },
  { width: 1200, height: 300 },
  { width: 420, height: 420 },
];

const INKS: ViewBox[] = [
  { x: -0.56, y: -4.56, w: 5.12, h: 5.12 },
  { x: -5.28, y: -9.28, w: 14.56, h: 18.56 },
  { x: 0, y: 0, w: 40, h: 1 },
  { x: -3, y: -3, w: 1, h: 40 },
  { x: 100, y: -250, w: 0.5, h: 0.5 },
];

function overlaps(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
): boolean {
  return a.right > b.left + 0.001 && a.left < b.right - 0.001 && a.bottom > b.top + 0.001 && a.top < b.bottom - 0.001;
}

describe('fitFrame', () => {
  it('leaves no part of the drawing under a floating control', () => {
    const covered: string[] = [];
    for (const stage of STAGES) {
      for (const ink of INKS) {
        const shown = inkOnStage(ink, fitFrame(centreOf(ink), ink, stage, controls(stage)), stage);
        for (const control of controls(stage)) {
          if (overlaps(shown, control)) {
            covered.push(`${stage.width}×${stage.height}, drawing ${ink.w}×${ink.h}, buttons ${control.side}`);
          }
        }
      }
    }
    expect(covered).toEqual([]);
  });

  it('keeps the whole drawing inside the stage', () => {
    const clipped: string[] = [];
    for (const stage of STAGES) {
      for (const ink of INKS) {
        const shown = inkOnStage(ink, fitFrame(centreOf(ink), ink, stage, controls(stage)), stage);
        if (shown.left < -0.001 || shown.top < -0.001 || shown.right > stage.width + 0.001 || shown.bottom > stage.height + 0.001) {
          clipped.push(`${stage.width}×${stage.height}, drawing ${ink.w}×${ink.h}: ${JSON.stringify(shown)}`);
        }
      }
    }
    expect(clipped).toEqual([]);
  });

  /**
   * The frame repeats the canvas proportions. Otherwise `preserveAspectRatio="xMidYMid meet"`
   * adds margins of its own, and the room set aside for the buttons stops being what the fit
   * computed.
   */
  it('repeats the aspect ratio of the stage', () => {
    for (const stage of STAGES) {
      for (const ink of INKS) {
        const frame = fitFrame(centreOf(ink), ink, stage, controls(stage));
        expect(frame.w / frame.h).toBeCloseTo(stage.width / stage.height, 6);
      }
    }
  });

  /**
   * Room for the buttons is set aside only where a button really covered the drawing: the
   * groups stand at the corners, and a narrow net in the middle of the canvas owes them nothing.
   */
  it('gives up height only to a control the drawing runs into', () => {
    const stage = { width: 764, height: 384 };
    const narrow: ViewBox = { x: -1, y: -10, w: 2, h: 18 };
    const free = inkOnStage(narrow, fitFrame(centreOf(narrow), narrow, stage, []), stage);
    const beside = inkOnStage(narrow, fitFrame(centreOf(narrow), narrow, stage, controls(stage)), stage);
    expect(beside.bottom - beside.top).toBeCloseTo(free.bottom - free.top, 6);
  });

  /**
   * The middle of the canvas is the middle of the drawing.
   *
   * This is about hitting, not looks: a click at the canvas centre must hit the centre of a
   * face, and the «face centre» snap is narrow. The labels around the geometry stand
   * asymmetrically, and a fit that centres the frame on the area measured with them moves the
   * drawing by the width of a label.
   */
  it('puts the middle of the drawing in the middle of the stage', () => {
    const adrift: string[] = [];
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        const centre = centreOf(geometry);
        const frame = fitFrame(centre, withLabels(geometry), stage, controls(stage));
        const scale = stage.width / frame.w;
        const onStage = {
          x: (centre.x - frame.x) * scale,
          y: (centre.y - frame.y) * scale,
        };
        if (Math.abs(onStage.x - stage.width / 2) > 0.5 || Math.abs(onStage.y - stage.height / 2) > 0.5) {
          adrift.push(`${stage.width}×${stage.height}, drawing ${geometry.w}×${geometry.h}: ${JSON.stringify(onStage)}`);
        }
      }
    }
    expect(adrift).toEqual([]);
  });

  /** Asymmetric labels still fit in full. */
  it('still fits labels that stick out to one side', () => {
    const clipped: string[] = [];
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        const ink = withLabels(geometry);
        const shown = inkOnStage(ink, fitFrame(centreOf(geometry), ink, stage, controls(stage)), stage);
        if (shown.left < -0.001 || shown.top < -0.001 || shown.right > stage.width + 0.001 || shown.bottom > stage.height + 0.001) {
          clipped.push(`${stage.width}×${stage.height}, drawing ${geometry.w}×${geometry.h}`);
        }
      }
    }
    expect(clipped).toEqual([]);
  });

  /**
   * The fit is a pure function of its arguments: the same numbers give the same frame. That
   * is obvious in itself, but the property is lost if the drawing is measured anew on every
   * fit: text measurement depends on the scale, and by the second time the scale is different.
   */
  it('answers the same frame for the same drawing', () => {
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        const ink = withLabels(geometry);
        const once = fitFrame(centreOf(geometry), ink, stage, controls(stage));
        const twice = fitFrame(centreOf(geometry), ink, stage, controls(stage));
        expect(twice).toEqual(once);
      }
    }
  });

  it('shows the drawing smaller rather than not at all when the controls outgrow the stage', () => {
    const stage = { width: 300, height: 90 };
    const ink: ViewBox = { x: 0, y: 0, w: 4, h: 4 };
    const shown = inkOnStage(ink, fitFrame(centreOf(ink), ink, stage, controls(stage)), stage);
    expect(shown.right - shown.left).toBeGreaterThan(0);
    expect(shown.bottom - shown.top).toBeGreaterThan(0);
    expect(shown.top).toBeGreaterThanOrEqual(-0.001);
    expect(shown.bottom).toBeLessThanOrEqual(stage.height + 0.001);
  });
});

/**
 * The fit beside an overlay drawer. The drawer covers the canvas from one edge or both
 * without resizing it, and the fit aims into what it leaves: a grid of canvas shapes,
 * drawings and covers rather than the one drawer of one screenshot.
 */
describe('fitFrame around corner controls', () => {
  it('keeps compact walkthrough ink large when clearing a control sideways needs less shrinkage', () => {
    const stage = { width: 700, height: 243.5 };
    const ink = { x: -1.6311837434768677, y: -5.12278413772583, w: 7.356379508972168, h: 6.125419437885284 };
    const buttons: FloatingControl[] = [
      { side: 'top', left: 8, top: 8, right: 224.21875, bottom: 58 },
      { side: 'top', left: 506.59375, top: 8, right: 692, bottom: 58 },
      { side: 'bottom', left: 521.1875, top: 185.5, right: 692, bottom: 235.5 },
    ];
    const frame = fitFrame({ x: 2, y: -2 }, ink, stage, buttons);
    const scale = stage.width / frame.w;
    expect(scale).toBeCloseTo((350 - 224.21875 - 8) / (2 - ink.x), 10);
    expect(4 * scale).toBeGreaterThan(120);
    const shown = inkOnStage(ink, frame, stage);
    expect(buttons.some((button) => overlaps(shown, button))).toBe(false);
  });

  it('uses the whole available height when real 48-pixel board controls leave a clear centre', () => {
    const stage = { width: 692, height: 189.5 };
    const ink = { x: -3.5790157318115234, y: -5.685314178466797, w: 10.139891624450684, h: 8.353782653808594 };
    const buttons: FloatingControl[] = [
      { side: 'top', left: 8, top: 8, right: 231.578125, bottom: 66 },
      { side: 'top', left: 498.59375, top: 8, right: 684, bottom: 66 },
      { side: 'bottom', left: 506.28125, top: 123.5, right: 684, bottom: 181.5 },
    ];
    const frame = fitFrame({ x: 2, y: -2 }, ink, stage, buttons);
    expect(frame).toEqual(fitFrame({ x: 2, y: -2 }, ink, stage, []));
    expect(buttons.some((button) => overlaps(inkOnStage(ink, frame, stage), button))).toBe(false);
  });

  it('finds at least every feasible sampled scale across pane sizes, shifted controls and reserved bands', () => {
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        for (const position of [0, 0.2, 0.4, 0.6, 0.8]) {
          for (const bottomShare of [0, 0.15, 0.35]) {
            const cover = { left: stage.width * 0.1, right: stage.width * 0.2, bottom: stage.height * bottomShare };
            const ink = withLabels(geometry);
            const centre = centreOf(geometry);
            const buttons: FloatingControl[] = [
              ...controls(stage),
              { side: 'top', left: stage.width * position, right: stage.width * position + stage.width * 0.15, top: 8, bottom: 74 },
            ];
            const clearances = buttons.map((button) => ({
              left: button.left - 8,
              right: button.right + 8,
              top: button.top - 8,
              bottom: button.bottom + 8,
            }));
            const free = fitFrame(centre, ink, stage, [], cover);
            const maximum = stage.width / free.w;
            const frame = fitFrame(centre, ink, stage, buttons, cover);
            const chosen = stage.width / frame.w;
            const middle = { x: cover.left + (stage.width - cover.left - cover.right) / 2, y: (stage.height - cover.bottom) / 2 };
            let feasible = false;
            for (let sample = 1; sample <= 256; sample += 1) {
              const scale = (maximum * sample) / 256;
              const candidate = {
                left: middle.x + (ink.x - centre.x) * scale,
                right: middle.x + (ink.x + ink.w - centre.x) * scale,
                top: middle.y + (ink.y - centre.y) * scale,
                bottom: middle.y + (ink.y + ink.h - centre.y) * scale,
              };
              if (
                clearances.some(
                  (button) =>
                    candidate.right > button.left &&
                    candidate.left < button.right &&
                    candidate.bottom > button.top &&
                    candidate.top < button.bottom,
                )
              )
                continue;
              feasible = true;
              expect(chosen + 1e-8).toBeGreaterThanOrEqual(scale);
            }
            if (feasible) expect(clearances.some((button) => overlaps(inkOnStage(ink, frame, stage), button))).toBe(false);
            expect(fitFrame(centre, ink, stage, [...buttons].reverse(), cover)).toEqual(frame);
          }
        }
      }
    }
  });
});

describe('fitFrame beside an overlay drawer', () => {
  const covers = (stage: { width: number }): SideCover[] => [
    { left: 0, right: stage.width * 0.3 },
    { left: 0, right: stage.width * 0.5 },
    { left: 0, right: stage.width * 0.7 },
    { left: stage.width * 0.4, right: 0 },
    { left: stage.width * 0.2, right: stage.width * 0.35 },
  ];
  /** The corner groups as the workspace lays them out: inside the strip the drawer leaves. */
  const stripControls = (stage: { width: number; height: number }, cover: SideCover): FloatingControl[] => {
    const right = stage.width - cover.right;
    return [
      { side: 'top', left: cover.left + 8, top: 8, right: cover.left + 234, bottom: 58 },
      { side: 'top', left: right - 198, top: 66, right: right - 8, bottom: 116 },
      { side: 'bottom', left: right - 179, top: stage.height - 58, right: right - 8, bottom: stage.height - 8 },
    ];
  };

  it('keeps the whole drawing, labels included, inside the strip the drawer leaves', () => {
    const outside: string[] = [];
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        for (const cover of covers(stage)) {
          const ink = withLabels(geometry);
          const shown = inkOnStage(ink, fitFrame(centreOf(geometry), ink, stage, stripControls(stage, cover), cover), stage);
          if (
            shown.left < cover.left - 0.001 ||
            shown.right > stage.width - cover.right + 0.001 ||
            shown.top < -0.001 ||
            shown.bottom > stage.height + 0.001
          ) {
            outside.push(
              `${stage.width}×${stage.height}, drawing ${geometry.w}×${geometry.h}, cover ${JSON.stringify(cover)}: ${JSON.stringify(shown)}`,
            );
          }
          // Two rows of controls over a canvas this low leave it less than a quarter of its
          // height, and the drawing is then shown smaller under them rather than not at all.
          if (stage.height < 384) continue;
          for (const control of stripControls(stage, cover)) {
            if (overlaps(shown, control)) outside.push(`${stage.width}×${stage.height}, ${JSON.stringify(cover)}: under a control`);
          }
        }
      }
    }
    expect(outside).toEqual([]);
  });

  it('puts the middle of the drawing in the middle of that strip', () => {
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        for (const cover of covers(stage)) {
          const centre = centreOf(geometry);
          const frame = fitFrame(centre, withLabels(geometry), stage, [], cover);
          const scale = stage.width / frame.w;
          const middle = cover.left + (stage.width - cover.left - cover.right) / 2;
          expect((centre.x - frame.x) * scale).toBeCloseTo(middle, 6);
          expect((centre.y - frame.y) * scale).toBeCloseTo(stage.height / 2, 6);
          // The frame still spans the whole canvas: what is under the drawer is drawn too.
          expect(frame.w / frame.h).toBeCloseTo(stage.width / stage.height, 6);
        }
      }
    }
  });

  it('fits the whole canvas when the drawer leaves only a sliver of it, or covers nothing', () => {
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        const whole = fitFrame(centreOf(geometry), geometry, stage, controls(stage));
        expect(fitFrame(centreOf(geometry), geometry, stage, controls(stage), { left: 0, right: 0 })).toEqual(whole);
        expect(fitFrame(centreOf(geometry), geometry, stage, controls(stage), { left: 0, right: stage.width * 0.8 })).toEqual(whole);
      }
    }
    expect(visibleStrip(800, { left: 0, right: 700 })).toEqual({ left: 0, width: 800 });
    expect(visibleStrip(800, { left: 100, right: 300 })).toEqual({ left: 100, width: 400 });
  });

  it('counts only the part of a drawer that reaches the drawing', () => {
    const workspace = { left: 0, right: 1680 };
    const insets = { left: 480, right: 480 };
    // A drawing in the right half, beside the figure: the left drawer ends before it.
    expect(coverOf({ left: 900, right: 1668 }, workspace, insets)).toEqual({ left: 0, right: 468 });
    // A drawing across the whole centre: both drawers take their part.
    expect(coverOf({ left: 108, right: 1668 }, workspace, insets)).toEqual({ left: 372, right: 468 });
    // A drawing wholly behind a drawer is covered whole, never more than its width.
    expect(coverOf({ left: 1300, right: 1668 }, workspace, { left: 0, right: 480 })).toEqual({ left: 0, right: 368 });
    expect(coverOf({ left: 108, right: 1668 }, workspace, { left: 0, right: 0 })).toEqual({ left: 0, right: 0 });
  });
});

describe('fitFrame above a walkthrough caption', () => {
  it('fits asymmetric labels above each caption height with drawers and corner controls', () => {
    for (const stage of STAGES) {
      for (const geometry of INKS) {
        for (const share of [0.05, 0.15, 0.3, 0.5, 0.7]) {
          const cover = { left: stage.width * 0.1, right: stage.width * 0.2, bottom: stage.height * share };
          const ink = withLabels(geometry);
          const frame = fitFrame(centreOf(geometry), ink, stage, controls(stage), cover);
          const shown = inkOnStage(ink, frame, stage);
          expect(shown.bottom).toBeLessThanOrEqual(stage.height - cover.bottom + 0.001);
          expect(shown.top).toBeGreaterThanOrEqual(-0.001);
          expect(shown.left).toBeGreaterThanOrEqual(cover.left - 0.001);
          expect(shown.right).toBeLessThanOrEqual(stage.width - cover.right + 0.001);
          expect(frame.w / frame.h).toBeCloseTo(stage.width / stage.height, 6);
          expect(fitFrame(centreOf(geometry), ink, stage, controls(stage), cover)).toEqual(frame);
        }
      }
    }
  });

  it('uses the whole height when a caption leaves less than a quarter of the pane', () => {
    for (const stage of STAGES) {
      const ink = INKS[0];
      expect(fitFrame(centreOf(ink), ink, stage, [], { left: 0, right: 0, bottom: stage.height * 0.8 })).toEqual(
        fitFrame(centreOf(ink), ink, stage, []),
      );
    }
  });
});

describe('readableFont', () => {
  // A sweep of screen scales, from a sheet shown huge to one squeezed into a few points.
  const scales = Array.from({ length: 60 }, (_, i) => 10 ** (-3 + i * 0.1));

  it('never draws text under the floor while the raise stays within its bound', () => {
    for (const scale of scales) {
      const font = readableFont(2, 0.7, scale);
      expect(font).toBeGreaterThanOrEqual(2);
      expect(font).toBeLessThanOrEqual(2 * MAX_FONT_RAISE + 1e-12);
      if (font < 2 * MAX_FONT_RAISE) expect(font * 0.7 * scale).toBeGreaterThanOrEqual(MIN_ANNOTATION_PX - 1e-9);
    }
  });

  it('grows as the scale falls and stops at the bound on a tiny canvas', () => {
    const fonts = scales.map((scale) => readableFont(2, 0.7, scale));
    for (let i = 1; i < fonts.length; i += 1) expect(fonts[i]).toBeLessThanOrEqual(fonts[i - 1]);
    expect(readableFont(2, 0.7, 1e-6)).toBe(2 * MAX_FONT_RAISE);
    expect(readableFont(2, 0.7, null)).toBe(2);
  });
});
