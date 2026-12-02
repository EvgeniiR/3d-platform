import { describe, expect, it } from 'vitest';
import type { Span } from '../geometry/sceneVisibility';
import type { Vec } from '../geometry/vec';
import { routeLinePieces } from './dashing';

const from: Vec = [0, 0, 0];
const to: Vec = [4, 0, 0];
const mid: Vec = [2, 0, 0];
/** Half visible, half hidden, as a diagonal behind a face. */
const spans: Span[] = [
  { from, to: mid, hidden: false },
  { from: mid, to, hidden: true },
];

describe('which pieces of a line are solid and which are dashed', () => {
  it('a line the teacher made dashed is dashed over its whole length, with hidden lines dashed on or off', () => {
    const line = { from, to, dashed: true };
    for (const flag of [true, false]) {
      expect(routeLinePieces(line, flag, () => spans)).toEqual({ solid: [], dashed: [[from, to]] });
    }
  });

  it('a dashed line does not ask for the visibility spans', () => {
    let asked = 0;
    routeLinePieces({ from, to, dashed: true }, true, () => (asked++, spans));
    expect(asked).toBe(0);
  });

  it('an ordinary line is solid when hidden lines are not dashed, and does not ask for the spans', () => {
    let asked = 0;
    const pieces = routeLinePieces({ from, to, dashed: false }, false, () => (asked++, spans));
    expect(pieces).toEqual({ solid: [[from, to]], dashed: [] });
    expect(asked).toBe(0);
  });

  it('an ordinary line is cut at the boundary of what is hidden when they are', () => {
    expect(routeLinePieces({ from, to, dashed: false }, true, () => spans)).toEqual({
      solid: [[from, mid]],
      dashed: [[mid, to]],
    });
  });

  it('a line wholly visible or wholly hidden goes whole to one copy', () => {
    expect(routeLinePieces({ from, to, dashed: false }, true, () => [{ from, to, hidden: false }])).toEqual({
      solid: [[from, to]],
      dashed: [],
    });
    expect(routeLinePieces({ from, to, dashed: false }, true, () => [{ from, to, hidden: true }])).toEqual({
      solid: [],
      dashed: [[from, to]],
    });
  });
});
