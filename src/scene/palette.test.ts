import { afterEach, describe, expect, it } from 'vitest';
import { color } from '../ui/themeTokens.testSupport';
import { bodyColor, canvasIsDark, cssColor, PALETTE, SEGMENT_COLORS, segmentColor, setPaletteTheme, themePalette } from './palette';

/** WCAG 2.1 contrast of two colours given as numbers. */
function contrast(one: number, two: number): number {
  const luminance = (value: number) => {
    const [r, g, b] = [16, 8, 0]
      .map((shift) => ((value >> shift) & 0xff) / 255)
      .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(one), luminance(two)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe('scene colours', () => {
  it('keeps a default round solid distinct from a user construction', () => {
    expect(bodyColor()).toBe(PALETTE.solid);
    expect(bodyColor()).not.toBe(segmentColor('drawn'));
  });

  it('honours an explicit teacher colour for a round solid', () => {
    expect(bodyColor('violet')).toBe(segmentColor('drawn', 'violet'));
  });
});

describe('theme switch', () => {
  afterEach(() => setPaletteTheme('light'));

  it('repaints the structural colours in place, without replacing the object', () => {
    const reference = PALETTE;
    const lightEdge = PALETTE.edge;
    setPaletteTheme('dark');
    expect(PALETTE).toBe(reference);
    expect(PALETTE.edge).not.toBe(lightEdge);
    setPaletteTheme('light');
    expect(PALETTE.edge).toBe(lightEdge);
  });

  it('leaves the bright signal colours alone and gives the step cues their dark set', () => {
    const light = themePalette('light');
    setPaletteTheme('dark');
    for (const key of ['drawn', 'practice', 'selection', 'hover', 'draggable'] as const) {
      expect(PALETTE[key]).toBe(light[key]);
    }
    for (const key of ['a', 'b', 'result', 'aux', 'focus'] as const) {
      expect(PALETTE.cue[key], key).toBe(themePalette('dark').cue[key]);
      expect(PALETTE.cue[key], key).not.toBe(light.cue[key]);
    }
  });

  it('a segment colour follows the theme instead of the value it had at import', () => {
    const lightBlue = segmentColor('drawn', 'blue');
    setPaletteTheme('dark');
    expect(segmentColor('drawn', 'blue')).toBe(PALETTE.cue.a);
    expect(segmentColor('drawn', 'blue')).not.toBe(lightBlue);
    expect(segmentColor('drawn', 'dark')).toBe(PALETTE.segment.neutral);
  });

  it('every colour a line can wear stands out from the canvas of either theme', () => {
    // Everything that carries the meaning of a line — the step cues, each colour a teacher
    // can give a segment, the figure's edges — against the canvas it is drawn on: 3:1, the
    // WCAG floor for graphics, on the light canvas, and 4.5:1 on the dark one, where a
    // projector loses contrast first.
    for (const [theme, floor] of [
      ['light', 3],
      ['dark', 4.5],
    ] as const) {
      setPaletteTheme(theme);
      const inks = [
        ...(['a', 'b', 'result', 'aux', 'focus'] as const).map((key) => [`cue.${key}`, PALETTE.cue[key]] as const),
        ...SEGMENT_COLORS.map((option) => [option.key, segmentColor('drawn', option.key)] as const),
        ['edge', PALETTE.edge] as const,
      ];
      for (const [name, ink] of inks) {
        expect(contrast(ink, PALETTE.background), `${theme} ${name}`).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it('the constructed-segment colour of the panels is the one the drawing uses', () => {
    // The object list draws a segment's icon in `--drawn`; the two are kept by hand.
    expect(color('--drawn', 'light')).toBe(cssColor(PALETTE.drawn));
  });

  it('matches the dark `--scene-surface` token so the canvas keeps blending with its tab', () => {
    // The other half of this invariant lives in `src/ui/contrast.test.ts`, which reads
    // `--scene-surface` back out of `styles.css`; kept in two places because a test cannot
    // reach into a stylesheet from here, but the two literals must never drift apart.
    setPaletteTheme('dark');
    expect(cssColor(PALETTE.background)).toBe('#10192a');
  });

  it('tells the dark canvas from the light one, as the washes of a plane window need', () => {
    setPaletteTheme('dark');
    expect(canvasIsDark()).toBe(true);
    setPaletteTheme('light');
    expect(canvasIsDark()).toBe(false);
  });
});
