import { describe, expect, it } from 'vitest';

import { CueFramePreparation } from './cueFrame';

describe('prepared explanation camera bounds', () => {
  it('prepares the view again only for a later solution that reaches farther, and never over a teacher view', () => {
    const preparation = new CueFramePreparation();
    expect(preparation.prepare(true, 10)).toBe(true);
    // The same or a smaller solution — a reveal, another method that fits — keeps the camera.
    expect(preparation.prepare(true, 10)).toBe(false);
    expect(preparation.prepare(true, 7)).toBe(false);
    // One that draws farther out (a copy of the solid attached by an edge) widens the frame once.
    expect(preparation.prepare(true, 18)).toBe(true);
    expect(preparation.prepare(true, 18)).toBe(false);
    expect(preparation.prepare(true, 12)).toBe(false);
    // The teacher's own view is never taken back.
    preparation.chooseView();
    expect(preparation.prepare(true, 40)).toBe(false);
    preparation.reset();
    expect(preparation.prepare(true, 40)).toBe(true);
  });
  it('prepares only an untouched initial view and never overrides a teacher view or disclosure', () => {
    for (const action of ['orbit', 'zoom', 'pan', 'preset', 'fit']) {
      const preparation = new CueFramePreparation();
      expect(preparation.prepare(false)).toBe(false);
      preparation.chooseView();
      expect(preparation.prepare(true), action).toBe(false);
      preparation.reset();
      expect(preparation.prepare(true)).toBe(true);
      for (const update of ['reveal', 'collapse', 'method', 'scale', 'repeat solve']) expect(preparation.prepare(true), update).toBe(false);
    }
  });
});
