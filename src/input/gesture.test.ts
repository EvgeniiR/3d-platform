import { describe, expect, it } from 'vitest';
import { advanceGesture, beginGesture, gestureSlop, isTap, pickRadiusPx, pointerKind } from './gesture';

function sample(
  x: number,
  y: number,
  pointerType = 'mouse',
): {
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType: string;
} {
  return { clientX: x, clientY: y, pointerId: 1, pointerType };
}

describe('thresholds', () => {
  it('a pen counts as a coarse pointer', () => {
    expect(pointerKind('mouse')).toBe('mouse');
    expect(pointerKind('touch')).toBe('coarse');
    expect(pointerKind('pen')).toBe('coarse');
  });

  it('touch tolerates a tremor of up to 12 px inclusive', () => {
    expect(gestureSlop('touch', 'click')).toBeGreaterThan(12);
    expect(gestureSlop('mouse', 'click')).toBe(5);
  });

  it('a finger has a wider picking radius', () => {
    expect(pickRadiusPx('mouse')).toBe(10);
    expect(pickRadiusPx('touch')).toBe(20);
  });
});

describe('advanceGesture', () => {
  it('mouse: 4 px is still a click, 6 px is already a drag', () => {
    const session = beginGesture(sample(100, 100), null);
    expect(advanceGesture(session, sample(104, 100), 'click')).toEqual({ kind: 'below-slop' });
    expect(session.phase).toBe('candidate');

    const move = advanceGesture(session, sample(106, 100), 'click');
    expect(move.kind).toBe('started');
    if (move.kind === 'below-slop') throw new Error('the threshold did not trigger');
    expect(Math.hypot(move.dx, move.dy)).toBeCloseTo(1, 12);
    expect(move.dy).toBeCloseTo(0, 12);
  });

  it('the direction of the offset is preserved', () => {
    const session = beginGesture(sample(0, 0), null);
    const move = advanceGesture(session, sample(30, 40), 'click');
    if (move.kind === 'below-slop') throw new Error('the threshold did not trigger');
    // Original direction (3,4)/5; length 50 − 5 = 45.
    expect(move.dx).toBeCloseTo(27, 12);
    expect(move.dy).toBeCloseTo(36, 12);
  });

  it('touch: 12 px is still a click, 15 px is already a drag', () => {
    const session = beginGesture(sample(0, 0, 'touch'), null);
    expect(advanceGesture(session, sample(12, 0, 'touch'), 'click')).toEqual({ kind: 'below-slop' });
    const move = advanceGesture(session, sample(15, 0, 'touch'), 'click');
    expect(move.kind).toBe('started');
    if (move.kind === 'below-slop') throw new Error('the threshold did not trigger');
    expect(move.dx).toBeCloseTo(1, 12);
  });

  it('the drawing does not jump when the gesture triggers and then follows the finger one to one', () => {
    const session = beginGesture(sample(0, 0), null);
    const slop = gestureSlop('mouse', 'click');
    let previous = 0;
    for (let x = slop; x <= 100; x += 1) {
      const move = advanceGesture(session, sample(x, 0), 'click');
      if (move.kind === 'below-slop') throw new Error(`the threshold did not trigger at ${x}`);
      expect(move.dx).toBeGreaterThanOrEqual(previous);
      expect(move.dx - previous).toBeLessThanOrEqual(1 + 1e-9);
      previous = move.dx;
    }
    expect(previous).toBeCloseTo(100 - slop, 12);
  });

  it('returning the finger to the press point returns the drawing instead of pushing it back', () => {
    const session = beginGesture(sample(0, 0), null);
    advanceGesture(session, sample(40, 0), 'click');
    const back = advanceGesture(session, sample(0, 0), 'click');
    if (back.kind === 'below-slop') throw new Error('a started gesture must not return to candidates');
    expect(back.dx).toBe(0);
    expect(back.dy).toBe(0);
    expect(session.phase).toBe('moving');
  });

  it('the drag threshold is below the click threshold', () => {
    const session = beginGesture(sample(0, 0), null);
    expect(advanceGesture(session, sample(4.5, 0), 'drag').kind).toBe('started');
  });
});

describe('isTap', () => {
  it('is true before the threshold and false once movement has started', () => {
    const session = beginGesture(sample(0, 0), null);
    expect(isTap(session, sample(3, 0))).toBe(true);
    advanceGesture(session, sample(30, 0), 'click');
    expect(isTap(session, sample(0, 0))).toBe(false);
  });

  it('a drag past the click threshold does not count as a click even without intermediate events', () => {
    const session = beginGesture(sample(0, 0), null);
    expect(isTap(session, sample(20, 0))).toBe(false);
  });
});
