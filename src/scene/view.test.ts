import { describe, expect, it } from 'vitest';
import { LABEL_SCALES, LABEL_SCALE_STEPS, labelScaleFactor } from './view';

/**
 * The table of drawing sizes is read by the scene, by both flat drawings and by the
 * stylesheet through the renderer. Steps must grow from the readable default, which
 * can itself be larger than the renderers' base sizes.
 */
describe('drawing size steps', () => {
  it('starts with the normal step without shrinking the base drawing', () => {
    expect(LABEL_SCALES[0]).toBe('normal');
    expect(labelScaleFactor('normal')).toBeGreaterThanOrEqual(1);
  });

  it('grows with every step and reaches about double at the top', () => {
    const factors = LABEL_SCALES.map(labelScaleFactor);
    expect(factors).toEqual([...factors].sort((a, b) => a - b));
    expect(new Set(factors).size).toBe(factors.length);
    expect(factors.at(-1)).toBeGreaterThanOrEqual(1.7);
  });

  it('covers every step, and only lets the enlarged ones dim the drawing behind a label', () => {
    expect(Object.keys(LABEL_SCALE_STEPS).sort()).toEqual([...LABEL_SCALES].sort());
    for (const scale of LABEL_SCALES) {
      const { factor, veil } = LABEL_SCALE_STEPS[scale];
      expect(veil).toBeGreaterThanOrEqual(LABEL_SCALE_STEPS.normal.veil);
      expect(veil).toBeLessThanOrEqual(1);
      if (factor > LABEL_SCALE_STEPS.normal.factor) expect(veil).toBeGreaterThan(LABEL_SCALE_STEPS.normal.veil);
    }
  });
});
