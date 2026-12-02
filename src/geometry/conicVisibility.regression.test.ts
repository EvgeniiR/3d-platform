import { describe, expect, it } from 'vitest';
import { conicOutline, type ConicSolid } from './conicOutline';
import { bodyKey, containmentOf } from './containment';
import { sceneVisibility, surfaceSpanPieces } from './sceneVisibility';
import { add, dot, length, scale, sub, unit, type Vec } from './vec';

/**
 * A conic section lies on the lateral surface of its solid, so "inside the solid" is false for its
 * points and the general rule would leave all of it solid: its spans ask the surface rule at a point
 * of the curve. The oracle is written apart from the module: on a single convex solid a point of the
 * lateral surface is hidden exactly when its outward normal turns from the eye.
 */
function outwardNormal(solid: ConicSolid, at: Vec): Vec {
  const far = solid.kind === 'cone' ? solid.apex : solid.top;
  const axis = unit(sub(far, solid.base)) as Vec;
  const height = length(sub(far, solid.base));
  const offset = sub(at, solid.base);
  const along = dot(offset, axis);
  const radial = unit(sub(offset, scale(axis, along))) as Vec;
  if (solid.kind === 'cylinder') return radial;
  // The normal of a cone's lateral surface leans toward the apex: h·radial + r·axis.
  return unit(add(scale(radial, height), scale(axis, solid.radius))) as Vec;
}

describe('the visibility of the curve of an oblique section', () => {
  const solids: ConicSolid[] = [
    { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 6], radius: 2 },
    { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 6], radius: 3 },
  ];

  for (const solid of solids)
    it(`hides exactly the spans whose surface turns from the eye, on a ${solid.kind}`, () => {
      const outline = conicOutline(solid, [0.2, 0.1, 2.5], [0.4, 0.2, 1]) as NonNullable<ReturnType<typeof conicOutline>>;
      expect(outline).not.toBeNull();
      let checked = 0;
      let wrong = 0;
      for (let x = -3; x <= 3; x += 1)
        for (let y = -3; y <= 3; y += 1)
          for (let z = -3; z <= 3; z += 1) {
            if (x === 0 && y === 0 && z === 0) continue;
            const direction: Vec = [x, y, z];
            const containment = containmentOf([{ key: bodyKey('b'), kind: 'round', solid }], 1e-7);
            const visibility = sceneVisibility(
              { faces: [], centre: [0, 0, 3], solids: [solid] },
              { kind: 'parallel', direction },
              { bodyIds: ['b'], containment },
            );
            const pieces = surfaceSpanPieces(visibility, solid, outline.spans, 'b');
            const toEye = unit(scale(direction, -1)) as Vec;
            pieces.forEach((piece, index) => {
              const facing = dot(outwardNormal(solid, outline.spans[index].mid), toEye);
              if (Math.abs(facing) < 1e-3) return;
              checked += 1;
              if (piece.hidden !== facing < 0) wrong += 1;
            });
          }
      expect(checked).toBeGreaterThan(5000);
      expect(wrong).toBe(0);
    });
});
