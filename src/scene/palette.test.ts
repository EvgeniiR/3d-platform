import { describe, expect, it } from 'vitest';
import { bodyColor, PALETTE, segmentColor } from './palette';

describe('scene colours', () => {
  it('keeps a default round solid distinct from a user construction', () => {
    expect(bodyColor()).toBe(PALETTE.solid);
    expect(bodyColor()).not.toBe(segmentColor('drawn'));
  });

  it('honours an explicit teacher colour for a round solid', () => {
    expect(bodyColor('violet')).toBe(segmentColor('drawn', 'violet'));
  });
});
