import { tr } from '../i18n/messages';
/** One palette for the scene and the panels, so a step's highlight and its labels match. */

/**
 * Hues shared by both themes.
 *
 * The bright signal colours — a constructed segment, hover, selection, the practice halo, a
 * point that can be dragged — are saturated and light enough to hold on either canvas: each
 * clears 4.5:1 against the dark one and keeps the distance to its neighbours it has on the
 * light one. The step cue colours are not among them (see `THEMED`).
 */
const SHARED = {
  /**
   * Every segment the teacher constructs. A shade deeper than the bright orange it replaced
   * (#e07b1a), which stood at 2.8:1 against the light canvas — below the 3:1 a line that
   * carries meaning needs, and the first to wash out on a projector. The deeper shade also
   * sits further from `hover` and `practice` for a red-green deficient eye.
   */
  drawn: 0xd06e12,
  practice: 0xffa400,
  /**
   * Lime, not a neighbouring shade of red: next to `cue.result` any pink or scarlet nearly
   * merged with it in lightness, only a hue difference of 10-15° would have told them apart,
   * and even that would not have been enough. The selection halo is now not in the warm part of
   * the hue circle at all.
   */
  selection: 0x84cc16,
  /**
   * Yellow, not orange: next to `axisX` and `drawn` the same warm hue got lost.
   * Not the brightest yellow: that one grew too light against the scene background and lost contrast.
   */
  hover: 0xeab308,
  /** The halo around a point that can be grabbed and moved. */
  draggable: 0x0ea5e9,
};

/**
 * Hues that change with the theme: the canvas, the figure itself, the axes, and the cue
 * colours of a solution step.
 *
 * The cue colours belong here because the light set is tuned against a light canvas: its
 * blue and violet sit at 3.1–3.4:1 against the dark one, the first lines a projector would
 * lose. `--cue-*` in `styles.css` carries the same numbers per theme, and
 * `statementAccent.test.ts` holds each CSS set to its palette.
 */
const LIGHT = {
  /** The same colour as `--scene-surface` in the styles: the active tab merges with it. */
  background: 0xf4f6fa,
  face: 0xa9c1de,
  edge: 0x33415a,
  /** Round solids are mathematical objects, not orange user constructions. */
  solid: 0x0e7490,
  vertex: 0x1e293b,
  aux: 0x0f766e,
  /**
   * Dark, muted rust, not the same orange as `drawn`: with protanopia and deuteranopia (~8% of
   * men) their former pair nearly merged — the colour kept the difference by hue alone, and hue
   * is exactly what fails in red-green colour blindness. The difference in lightness helps here
   * even where the hue no longer does.
   */
  axisX: 0x7c2d12,
  axisY: 0x15803d,
  /** Dark indigo, not the same blue as `cue.a`: the axis is background, not a step cue,
   *  and a nearly indistinguishable blue could not tell them apart. */
  axisZ: 0x312e81,
  grid: 0xc9d2e0,
  cue: {
    a: 0x2563eb,
    b: 0x7c3aed,
    /** Crimson, not the same red as `--danger` in the styles: the «answer» cue is
     *  not an error message, and in colour it must not read the same. */
    result: 0xe11d48,
    /** Muted: keeps the projection plane and the rest of the step's background quieter than the figure. */
    aux: 0x64748b,
    /** Separate from `aux`: the same grey was used to paint the object a reference in the
     *  statement points at — and the figure is already grey-blue, so such a highlight got lost on it. */
    focus: 0xc026d3,
  },
  /** The two segment colours of `SEGMENT_COLORS` that are not cue colours. */
  segment: {
    /**
     * Emerald rather than the bright #22c55e it replaced (2.1:1 against the light canvas):
     * dark enough for 3:1, and leaning to blue-green so that darkening it did not walk it
     * onto the Y axis or, for a deuteranope, onto `cue.result`.
     */
    green: 0x059669,
    /** The neutral ink: near-black on the light canvas. */
    neutral: 0x57534e,
    /** Water: sky blue, apart from the step cue blue and the green; 4.1:1 against the light canvas. */
    water: 0x0284c7,
  },
};

/**
 * The dark theme keeps the light one's differences in lightness, inverted: what was dark on
 * the light canvas (edges, vertices) turns light on the dark one. `--scene-surface` in the
 * dark block of the stylesheet holds the same number as `background` here —
 * `contrast.test.ts` and `palette.test.ts` keep the two in step.
 */
const DARK: typeof LIGHT = {
  background: 0x10192a,
  face: 0x5b82ad,
  edge: 0x9db3cf,
  solid: 0x22b8c7,
  vertex: 0xe8edf5,
  aux: 0x34d3ba,
  /**
   * Muted rather than bright: an axis is background, and a light red X axis stood almost on
   * top of `cue.result` — the answer's colour. Lower lightness keeps all three apart from
   * the cue colours for a red-green deficient eye too, the way the light triad is kept apart
   * from `drawn`.
   */
  axisX: 0xb45a32,
  axisY: 0x2f9458,
  axisZ: 0x7078d0,
  grid: 0x22304a,
  cue: {
    /**
     * The first object is the darker blue and the second the light lavender, not two
     * equally light tints: blue and violet of one lightness collapse into one colour for a
     * deuteranope, and on the light theme that pair relies on hue alone. Here the lightness
     * difference carries it (4.8:1 and 9.5:1 against the canvas).
     */
    a: 0x3b82f6,
    b: 0xc4b5fd,
    result: 0xfb7185,
    aux: 0x8391a7,
    focus: 0xe879f9,
  },
  segment: {
    green: 0x22c55e,
    /** The neutral ink stays the colour that stands out least from the page: light grey here. */
    neutral: 0xd6d3d1,
    water: 0x38bdf8,
  },
};

export type ThemeName = 'light' | 'dark';

const THEMED: Record<ThemeName, typeof LIGHT> = { light: LIGHT, dark: DARK };

/**
 * The palette is a shared mutable object, not a value: the scene and both flat drawings read
 * `PALETTE.xxx` anew on every rebuild instead of remembering a number once at module load, so a
 * theme change alters exactly these fields without replacing the object itself and without making
 * anyone who already did `import { PALETTE }` obtain a new reference.
 */
export const PALETTE = { ...LIGHT, ...SHARED };

/** The palette of a theme without switching to it — for checks that compare the two. */
export function themePalette(theme: ThemeName): typeof PALETTE {
  return { ...THEMED[theme], ...SHARED };
}

/** Switches the theme in place: see the comment at `PALETTE`. */
export function setPaletteTheme(theme: ThemeName): void {
  Object.assign(PALETTE, THEMED[theme]);
}

/**
 * The colours a teacher uses to mark segments and vectors. The set is deliberately short and
 * taken from the same palette as the rest of the platform: these colours have already been checked
 * on a projector and on a white background, whereas a free eyedropper easily yields a line
 * that cannot be seen from the back desk.
 *
 * What goes into the scene and the file is the colour **name**, not a code: the palette can be
 * retuned in one place while a saved task stays readable.
 */
export const SEGMENT_COLORS = [
  { key: 'default', label: tr('обычный') },
  { key: 'blue', label: tr('синий') },
  { key: 'violet', label: tr('фиолетовый') },
  { key: 'red', label: tr('красный') },
  // Own values, not PALETTE.axisY / PALETTE.edge: a segment along an axis or next to a figure
  // edge must not merge with them into one and the same colour.
  { key: 'green', label: tr('зелёный') },
  // Stored as `dark`, the code it has always had; the label names what it is on both
  // themes — near-black ink on the light canvas, light grey on the dark one.
  { key: 'dark', label: tr('серый') },
  // The colour «Налить до уровня» gives the liquid: one fixed hue, so the part below the level reads as water.
  { key: 'water', label: tr('вода') },
] as const;

export type SegmentColor = (typeof SEGMENT_COLORS)[number]['key'];

export function isSegmentColor(value: unknown): value is SegmentColor {
  return SEGMENT_COLORS.some((color) => color.key === value);
}

/**
 * A segment's colour. With no colour chosen the line keeps the colour of its kind — an edge dark,
 * a constructed segment orange — so an untouched figure changes nothing.
 */
export function segmentColor(kind: 'edge' | 'drawn', color?: SegmentColor): number {
  switch (color) {
    case undefined:
    case 'default':
      return kind === 'edge' ? PALETTE.edge : PALETTE.drawn;
    // The value is read from the palette at the call, not captured at import: the cue
    // colours and the neutral ink change with the theme.
    case 'blue':
      return PALETTE.cue.a;
    case 'violet':
      return PALETTE.cue.b;
    case 'red':
      return PALETTE.cue.result;
    case 'green':
      return PALETTE.segment.green;
    case 'dark':
      return PALETTE.segment.neutral;
    case 'water':
      return PALETTE.segment.water;
  }
}

/**
 * A teacher's mark on the drawing. With no colour chosen it is the accent violet, not the ink of the
 * edges it stands beside: an equal-sides tick or a right-angle corner in the colour of the line it
 * annotates cannot be told from the line from the back row.
 */
export function markColor(color?: SegmentColor): number {
  return color === undefined || color === 'default' ? PALETTE.cue.b : segmentColor('edge', color);
}

/**
 * A polyhedron on chosen points is drawn as a body: its sides in the ink of the figure's edges
 * (a teacher colour tints them), its faces in the face fill.
 */
export function polyhedronColor(color?: SegmentColor): number {
  return segmentColor('edge', color);
}

/** The translucent fill of a polyhedron on points: the face fill, or the teacher's colour. */
export function polyhedronFill(color?: SegmentColor): number {
  return !color || color === 'default' ? PALETTE.face : segmentColor('drawn', color);
}

/** Default bodies have their own colour; an explicit teacher choice still wins. */
export function bodyColor(color?: SegmentColor): number {
  if (!color || color === 'default') return PALETTE.solid;
  return segmentColor('drawn', color);
}

/** Whether the canvas is the dark theme's: the palette's background is nearer black than white. */
export function canvasIsDark(): boolean {
  const { background } = PALETTE;
  const luminance = (0.2126 * ((background >> 16) & 255) + 0.7152 * ((background >> 8) & 255) + 0.0722 * (background & 255)) / 255;
  return luminance < 0.5;
}

/** A CSS string of the same colour — for labels and the legend in the panels. */
export function cssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}
