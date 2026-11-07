import { describe, expect, it } from 'vitest';
import { follow, type Point } from './hand';

const HEIGHT = 1080;
const FRAME = 1 / 60;
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('what the hand holds', () => {
  it('turns a step of one pixel into a glide of a fifth of a pixel a frame at most, and arrives', () => {
    let at: Point = [100, 100];
    const target: Point = [101, 100];
    let frames = 0;
    while (at !== target) {
      const next = follow(at, target, FRAME, HEIGHT);
      if (next !== target) expect(gap(next, at)).toBeLessThan(0.2);
      at = next;
      frames += 1;
    }
    expect(frames).toBeLessThan(30);
  });

  it('never falls further behind than its leash, at any speed and any frame rate', () => {
    for (const fps of [15, 30, 60, 144]) {
      for (let speed = 10; speed <= 8000; speed *= 1.5) {
        let at: Point = [0, 0];
        for (let i = 1; i <= 120; i++) {
          const target: Point = [(speed * i) / fps, (speed * i) / fps / 2];
          at = follow(at, target, 1 / fps, HEIGHT);
          expect(gap(at, target)).toBeLessThanOrEqual(16 + 1e-9);
        }
      }
    }
  });

  it('comes to the same place after it stops, within the time the hand counts as stopped', () => {
    let at: Point = [0, 0];
    const target: Point = [16, 0];
    for (let t = 0; t < 0.4; t += FRAME) at = follow(at, target, FRAME, HEIGHT);
    expect(at).toEqual(target);
  });

  it('holds a tremor of the hand to a fraction of it', () => {
    let at: Point = [0, 0];
    let widest = 0;
    for (let i = 0; i < 240; i++) {
      at = follow(at, [i % 2 ? 1 : -1, 0], FRAME, HEIGHT);
      if (i > 60) widest = Math.max(widest, Math.abs(at[0]));
    }
    expect(widest).toBeLessThan(0.25);
  });
});
