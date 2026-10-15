import { describe, expect, it } from 'vitest';
import { unfoldSolid, type NetSolid } from './solidNet';

/**
 * Independent check of a round solid's net: through areas.
 *
 * `solidNet.test.ts` sits next to it and checks the module by its own notions — the width
 * of the rectangle, the angle of the sector, tangencies. Here the oracle is different and
 * external: unfolding is a motion, so the area of each piece must equal the area of the part
 * of the surface it comes from. These formulas (2πrh, πrl, πr²) do not appear in the module
 * at all, so the agreement inherits nothing from the code under test.
 */

function areaOf(solid: NetSolid): { drawn: number; expected: number } {
  const outcome = unfoldSolid(solid);
  if (!outcome.ok) throw new Error(outcome.reason);
  const { rects, sectors, circles } = outcome.net;

  const drawn =
    rects.reduce((sum, rect) => sum + rect.width * rect.height, 0) +
    sectors.reduce((sum, sector) => sum + ((sector.to - sector.from) / 2) * sector.radius ** 2, 0) +
    circles.reduce((sum, circle) => sum + Math.PI * circle.radius ** 2, 0);

  if (solid.kind === 'sphere') throw new Error('a sphere has no net');
  const { radius, height } = solid;
  const lateral = solid.kind === 'cylinder' ? 2 * Math.PI * radius * height : Math.PI * radius * Math.hypot(radius, height);
  const bases = (solid.kind === 'cylinder' ? 2 : 1) * Math.PI * radius ** 2;
  return { drawn, expected: lateral + bases };
}

describe('the net of a round solid keeps its area', () => {
  it('a cylinder net measures 2πrh plus two bases', () => {
    for (const [radius, height] of [
      [2, 5],
      [1, 1],
      [0.5, 12],
      [7, 0.25],
    ]) {
      const { drawn, expected } = areaOf({ kind: 'cylinder', radius, height });
      expect(drawn, `r=${radius} h=${height}`).toBeCloseTo(expected, 9);
    }
  });

  it('a cone net measures πrl plus one base', () => {
    for (const [radius, height] of [
      [2, 5],
      [3, 1],
      [1, 10],
      [4, 4],
    ]) {
      const { drawn, expected } = areaOf({ kind: 'cone', radius, height });
      expect(drawn, `r=${radius} h=${height}`).toBeCloseTo(expected, 9);
    }
  });

  it('the sector of a cone spans less than a full turn, and approaches one as it flattens', () => {
    const narrow = unfoldSolid({ kind: 'cone', radius: 1, height: 10 });
    const flat = unfoldSolid({ kind: 'cone', radius: 1, height: 0.01 });
    expect(narrow.ok && flat.ok).toBe(true);
    if (!narrow.ok || !flat.ok) return;

    const span = (outcome: typeof narrow) => outcome.net.sectors[0].to - outcome.net.sectors[0].from;
    expect(span(narrow)).toBeLessThan(span(flat));
    expect(span(flat)).toBeLessThan(2 * Math.PI);
    // An almost flat cone unfolds into an almost full disc.
    expect(span(flat)).toBeGreaterThan(2 * Math.PI - 0.01);
  });

  it('every drawn shape sits inside the reported bounds', () => {
    for (const solid of [
      { kind: 'cylinder', radius: 2, height: 5 },
      { kind: 'cone', radius: 3, height: 1 },
    ] as NetSolid[]) {
      const outcome = unfoldSolid(solid);
      if (!outcome.ok) throw new Error(outcome.reason);
      const { min, max } = outcome.net.bounds;

      const inside = (at: [number, number]) =>
        at[0] >= min[0] - 1e-9 && at[0] <= max[0] + 1e-9 && at[1] >= min[1] - 1e-9 && at[1] <= max[1] + 1e-9;

      for (const circle of outcome.net.circles) {
        for (let step = 0; step < 64; step += 1) {
          const angle = (2 * Math.PI * step) / 64;
          expect(
            inside([circle.center[0] + circle.radius * Math.cos(angle), circle.center[1] + circle.radius * Math.sin(angle)]),
            solid.kind,
          ).toBe(true);
        }
      }
      for (const sector of outcome.net.sectors) {
        for (let step = 0; step <= 64; step += 1) {
          const angle = sector.from + ((sector.to - sector.from) * step) / 64;
          expect(
            inside([sector.center[0] + sector.radius * Math.cos(angle), sector.center[1] + sector.radius * Math.sin(angle)]),
            solid.kind,
          ).toBe(true);
        }
      }
      for (const rect of outcome.net.rects) {
        expect(inside(rect.at as [number, number]), solid.kind).toBe(true);
        expect(inside([rect.at[0] + rect.width, rect.at[1] + rect.height]), solid.kind).toBe(true);
      }
    }
  });
});
