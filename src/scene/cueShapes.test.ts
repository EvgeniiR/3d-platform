import { describe, expect, it } from 'vitest';
import { v3int } from '../math/vec3';
import { v3, vAdd } from '../math/vec3';
import { radFromRat } from '../math/rad';
import { rat } from '../math/rational';
import type { Cue } from '../solve/types';
import { dot, length, sub, unit, type Vec } from '../geometry/vec';
import { ARC_STEPS, angleMark } from './cueShapes';

type AngleCue = Extract<Cue, { kind: 'angle' }>;

function angle(toward1: [number, number, number], toward2: [number, number, number]): AngleCue {
  return {
    kind: 'angle',
    at: v3int(0, 0, 0),
    toward1: v3int(...toward1),
    toward2: v3int(...toward2),
    color: 'accent' as AngleCue['color'],
  };
}

describe('the mark of an angle cue', () => {
  it('is a square corner, not filled, for an exact right angle', () => {
    const mark = angleMark(angle([3, 0, 0], [0, 2, 0]), 10)!;
    expect(mark.sector).toBeNull();
    expect(mark.stroke).toHaveLength(3);
    expect(mark.label.offset).toBe(0);
    expect(mark.label.anchor).toEqual(mark.stroke[1]);
    // The corner is the third vertex of the square built on the two arms from the vertex.
    expect(mark.stroke[1][0]).toBeCloseTo(mark.stroke[0][0], 12);
    expect(mark.stroke[1][1]).toBeCloseTo(mark.stroke[2][1], 12);
  });

  it('decides a right angle exactly: an angle a hair off the right one is an arc', () => {
    const a = angle([1, 0, 0], [0, 1, 0]);
    const off: AngleCue = {
      ...a,
      toward2: vAdd(a.toward2, v3(radFromRat(rat(1, 1_000_000_000_000)), radFromRat(rat(0)), radFromRat(rat(0)))),
    };
    expect(angleMark(off, 10)!.sector).not.toBeNull();
  });

  it('is an arc of constant radius from the first arm to the second, over a sweep of arms', () => {
    let checked = 0;
    for (let a = -3; a <= 3; a += 1)
      for (let b = -3; b <= 3; b += 1)
        for (let c = -3; c <= 3; c += 1)
          for (const other of [
            [2, 1, 0],
            [0, 2, 3],
            [-1, 1, 2],
          ] as const) {
            const first: [number, number, number] = [a, b, c];
            const where = `arms (${first}) and (${other})`;
            const d1 = unit(first as unknown as Vec);
            const d2 = unit(other as unknown as Vec);
            if (!d1 || !d2) continue;
            const cos = dot(d1, d2);
            const mark = angleMark(angle(first, [...other]), 100);
            if (Math.abs(Math.abs(cos) - 1) < 1e-12) {
              expect(mark, where).toBeNull();
              continue;
            }
            if (Math.abs(cos) < 1e-12) continue;
            expect(mark, where).not.toBeNull();
            const arc = mark!.stroke;
            expect(arc, where).toHaveLength(ARC_STEPS + 1);
            const radius = length(arc[0]);
            for (const point of arc) expect(length(point), where).toBeCloseTo(radius, 9);
            // It starts along the first arm, ends along the second, and lies in their plane.
            const start = unit(arc[0])!;
            const end = unit(arc[arc.length - 1])!;
            for (let i = 0; i < 3; i += 1) {
              expect(start[i], where).toBeCloseTo(d1[i], 9);
              expect(end[i], where).toBeCloseTo(d2[i], 9);
            }
            const normal = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]] as unknown as Vec;
            for (const point of arc) expect(dot(point, normal), where).toBeCloseTo(0, 9);
            // The letter stands past the middle of the arc.
            expect(length(mark!.label.anchor), where).toBeCloseTo(radius, 9);
            expect(mark!.label.offset, where).toBeCloseTo(radius / 2, 9);
            checked += 1;
          }
    expect(checked).toBeGreaterThan(200);
  });

  it('is capped by the size of the figure, however long the arms are', () => {
    const mark = angleMark(angle([100, 0, 0], [60, 80, 0]), 2)!;
    expect(length(mark.stroke[0])).toBeCloseTo(2 * 0.32, 12);
    const small = angleMark(angle([1, 0, 0], [0, 0, 1]), 50)!;
    // Short arms rule: the mark is a share of the shorter arm.
    expect(length(sub(small.stroke[0], small.vertex))).toBeCloseTo(0.32 * 0.75, 12);
  });

  it('has no mark for a zero arm or arms along one line', () => {
    expect(angleMark(angle([0, 0, 0], [1, 0, 0]), 5)).toBeNull();
    expect(angleMark(angle([1, 0, 0], [2, 0, 0]), 5)).toBeNull();
    expect(angleMark(angle([1, 0, 0], [-3, 0, 0]), 5)).toBeNull();
  });
});
