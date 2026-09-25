import { afterEach, describe, expect, it } from 'vitest';
import { bodyColor, cssColor, PALETTE, segmentColor, setPaletteTheme } from './palette';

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

  it('leaves the signal colours — the ones already checked for colour-blind safety — untouched', () => {
    const light = { ...PALETTE, cue: { ...PALETTE.cue } };
    setPaletteTheme('dark');
    for (const key of ['drawn', 'practice', 'selection', 'hover', 'draggable'] as const) {
      expect(PALETTE[key]).toBe(light[key]);
    }
    for (const key of ['a', 'b', 'result', 'aux', 'focus'] as const) {
      expect(PALETTE.cue[key]).toBe(light.cue[key]);
    }
  });

  it('matches the dark `--scene-surface` token so the canvas keeps blending with its tab', () => {
    // The other half of this invariant lives in `src/ui/contrast.test.ts`, which reads
    // `--scene-surface` back out of `styles.css`; kept in two places because a test cannot
    // reach into a stylesheet from here, but the two literals must never drift apart.
    setPaletteTheme('dark');
    expect(cssColor(PALETTE.background)).toBe('#10192a');
  });
});
