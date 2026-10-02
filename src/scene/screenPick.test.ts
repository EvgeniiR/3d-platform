import { describe, expect, it } from 'vitest';
import { choosePoint, type ScreenCandidate } from './screenPick';

function candidate(id: string, x: number, y: number, extra: Partial<ScreenCandidate> = {}): ScreenCandidate {
  return { id, x, y, depth: 10, occluded: false, ...extra };
}

describe('choosePoint', () => {
  it('nobody is picked beyond the radius', () => {
    expect(choosePoint([candidate('a', 30, 0)], [0, 0], 20)).toBeNull();
  });

  it('a finger reaches where a mouse does not', () => {
    const points = [candidate('a', 18, 0)];
    expect(choosePoint(points, [0, 0], 10)).toBeNull();
    expect(choosePoint(points, [0, 0], 20)).toBe('a');
  });

  it('a near point beats a far one even if the far one is closer to the pointer', () => {
    const points = [candidate('far', 1, 0, { depth: 30 }), candidate('near', 8, 0, { depth: 5 })];
    expect(choosePoint(points, [0, 0], 20)).toBe('near');
  });

  it('an open point beats one hidden by the body', () => {
    const points = [candidate('hidden', 1, 0, { depth: 5, occluded: true }), candidate('shown', 9, 0, { depth: 20 })];
    expect(choosePoint(points, [0, 0], 20)).toBe('shown');
  });

  it('at equal depth the one closest to the pointer wins', () => {
    const points = [candidate('far', 9, 0), candidate('near', 3, 0)];
    expect(choosePoint(points, [0, 0], 20)).toBe('near');
  });

  it('coinciding points are resolved stably, not by order in the list', () => {
    const points = [candidate('b', 2, 0), candidate('a', 2, 0)];
    expect(choosePoint(points, [0, 0], 20)).toBe('a');
    expect(choosePoint([...points].reverse(), [0, 0], 20)).toBe('a');
  });

  it('a tiny depth difference does not override closeness to the pointer', () => {
    // Two vertices on one face: the depths differ in the sixth digit, and the choice
    // must not jump between them from frame to frame.
    const points = [candidate('deep', 2, 0, { depth: 10.000001 }), candidate('shallow', 12, 0, { depth: 10 })];
    expect(choosePoint(points, [0, 0], 20)).toBe('deep');
  });
});
