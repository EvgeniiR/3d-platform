import { describe, expect, it } from 'vitest';
import { dot, unit, type Vec } from '../geometry/vec';
import { v3int } from '../math/vec3';
import type { Cue } from '../solve/types';
import { readableCueDirection } from './cueView';

describe('automatic solution plane readability', () => {
  it('keeps readable views and repairs edge-on planes and end-on normals over viewing directions', () => {
    for (const normal of [
      [1, 0, 0],
      [0, 0, 1],
      [1, -2, 3],
      [2, 3, -1],
    ] as [number, number, number][]) {
      const n = unit(normal)!;
      for (const showNormal of [false, true]) {
        const cues: Cue[] = [{ kind: 'plane', plane: { point: v3int(0, 0, 0), normal: v3int(...normal) }, color: 'a' }];
        if (showNormal) cues.push({ kind: 'vector', from: v3int(0, 0, 0), to: v3int(...normal), color: 'result' });
        for (let elevation = -75; elevation <= 75; elevation += 15)
          for (let azimuth = 0; azimuth < 360; azimuth += 15) {
            const a = (azimuth * Math.PI) / 180,
              e = (elevation * Math.PI) / 180;
            const eye: Vec = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
            const before = Math.abs(dot(n, eye));
            const result = readableCueDirection(cues, eye);
            const readable = before >= 0.3 && (!showNormal || before <= 0.9);
            expect(result === null).toBe(readable);
            const after = Math.abs(dot(n, result ?? eye));
            expect(after).toBeGreaterThanOrEqual(0.3 - 1e-12);
            if (showNormal) expect(after).toBeLessThanOrEqual(0.9 + 1e-12);
            expect(Math.hypot(...(result ?? eye))).toBeCloseTo(1, 12);
          }
      }
    }
  });

  it('does not invent a plane for empty or collinear cues', () => {
    expect(readableCueDirection([], [1, 0, 0])).toBeNull();
    expect(
      readableCueDirection([{ kind: 'polygon', points: [v3int(0, 0, 0), v3int(1, 0, 0), v3int(2, 0, 0)], color: 'result' }], [1, 0, 0]),
    ).toBeNull();
  });
});
