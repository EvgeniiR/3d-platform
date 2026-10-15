import { describe, expect, it } from 'vitest';
import { SKETCH_PRESETS } from '../../model/sketchPresets';
import { smoothClosedPoints } from './sketchCloud';
import { pointInPolygon } from '../polygonHit';
import { blobLabelAnchor, pickBlob, pickBlobWithLabelTargets, polygonArea } from './sketchPick';

type Pt2 = [number, number];

function square(cx: number, cy: number, half: number): Pt2[] {
  return [
    [cx - half, cy - half],
    [cx + half, cy - half],
    [cx + half, cy + half],
    [cx - half, cy + half],
  ];
}

describe('polygonArea', () => {
  it('measures a square exactly at any position, winding direction, or starting vertex', () => {
    for (const half of [0.5, 1, 3, 7.25]) {
      for (const [cx, cy] of [
        [0, 0],
        [5, -2],
        [-10, 4],
      ] as Pt2[]) {
        const outline = square(cx, cy, half);
        const expected = (2 * half) ** 2;
        expect(polygonArea(outline)).toBeCloseTo(expected, 9);
        expect(polygonArea([...outline].reverse())).toBeCloseTo(expected, 9);
        for (let rotate = 0; rotate < outline.length; rotate += 1) {
          const rotated = [...outline.slice(rotate), ...outline.slice(0, rotate)];
          expect(polygonArea(rotated)).toBeCloseTo(expected, 9);
        }
      }
    }
  });

  it('measures a right triangle by its legs', () => {
    for (const [a, b] of [
      [3, 4],
      [1, 1],
      [10, 0.5],
      [2.5, 6],
    ] as Pt2[]) {
      const triangle: Pt2[] = [
        [0, 0],
        [a, 0],
        [0, b],
      ];
      expect(polygonArea(triangle)).toBeCloseTo((a * b) / 2, 9);
    }
  });

  it('measures a regular n-gon by the closed-form formula, for several n and radii', () => {
    for (const n of [3, 5, 6, 8, 12]) {
      for (const r of [1, 2.5, 6]) {
        const outline: Pt2[] = [];
        for (let i = 0; i < n; i += 1) {
          const t = (i / n) * Math.PI * 2;
          outline.push([r * Math.cos(t), r * Math.sin(t)]);
        }
        const expected = (n * r * r * Math.sin((2 * Math.PI) / n)) / 2;
        expect(polygonArea(outline)).toBeCloseTo(expected, 9);
      }
    }
  });
});

describe('pointInPolygon', () => {
  it('agrees with a hand-picked point inside and outside a triangle', () => {
    const triangle: Pt2[] = [
      [0, 0],
      [4, 0],
      [0, 4],
    ];
    expect(pointInPolygon([1, 1], triangle)).toBe(true);
    expect(pointInPolygon([3, 3], triangle)).toBe(false);
    expect(pointInPolygon([-1, 1], triangle)).toBe(false);
  });
});

interface TestBlob {
  id: string;
  cx: number;
  cy: number;
  half: number;
  path: Pt2[];
}

function blob(id: string, cx: number, cy: number, half: number): TestBlob {
  return { id, cx, cy, half, path: square(cx, cy, half) };
}

describe('pickBlob', () => {
  const arrangements: { name: string; blobs: TestBlob[] }[] = [
    {
      name: 'nested — small drawn first, big drawn on top',
      blobs: [blob('small', 0, 0, 1), blob('big', 0, 0, 5)],
    },
    {
      name: 'nested — big drawn first, small drawn on top (the common textbook case)',
      blobs: [blob('big', 0, 0, 5), blob('small', 0, 0, 1)],
    },
    {
      name: 'off-centre nesting, big drawn first',
      blobs: [blob('big', 0, 0, 6), blob('small', 3, 2, 1.5)],
    },
    {
      name: 'three-deep nesting, largest to smallest',
      blobs: [blob('outer', 0, 0, 6), blob('middle', 0, 0, 3), blob('inner', 0, 0, 1)],
    },
    {
      name: 'three-deep nesting, smallest drawn first',
      blobs: [blob('inner', 0, 0, 1), blob('middle', 0, 0, 3), blob('outer', 0, 0, 6)],
    },
    {
      name: 'overlapping, equal size — a tie keeps the last one drawn',
      blobs: [blob('first', 0, 0, 2), blob('second', 2, 0, 2)],
    },
    {
      name: 'overlapping, different sizes',
      blobs: [blob('small', 1, 0, 1.5), blob('big', 0, 0, 3)],
    },
    {
      name: 'disjoint clouds',
      blobs: [blob('left', -5, 0, 1), blob('right', 5, 0, 2)],
    },
    {
      name: 'a single cloud',
      blobs: [blob('only', 0, 0, 2)],
    },
    {
      name: 'no clouds at all',
      blobs: [],
    },
  ];

  it('picks the smallest containing cloud at every point of a grid, for every arrangement', () => {
    // Offset off every square's own edges (all at multiples of 0.5) on purpose: a point
    // exactly on a boundary is a degenerate case whose in/out answer is a convention of
    // the point-in-polygon algorithm, not a property `pickBlob` is meant to guarantee —
    // the grid below tests containment, not edge conventions.
    for (const { name, blobs } of arrangements) {
      for (let x = -7.87; x <= 8; x += 0.5) {
        for (let y = -7.87; y <= 8; y += 0.5) {
          const point: Pt2 = [x, y];
          // Reference winner over the same visible tessellation: smallest containing
          // cloud by true area, ties resolved toward the later (topmost) entry.
          let expectedId: string | null = null;
          let expectedArea = Infinity;
          for (const candidate of blobs) {
            const outline = smoothClosedPoints(candidate.path);
            if (!pointInPolygon(point, outline)) continue;
            const area = polygonArea(outline);
            if (area <= expectedArea) {
              expectedId = candidate.id;
              expectedArea = area;
            }
          }
          const picked = pickBlob(point, blobs);
          expect(picked?.id ?? null, `${name} at (${x}, ${y})`).toBe(expectedId);
        }
      }
    }
  });

  it('reaches the whole area of every blob in a nested pair, not just its centre', () => {
    // A regression check for the defect itself: before the fix, every point of the small
    // cloud picked the big one instead, so the small cloud had no reachable area at all.
    const blobs = [blob('big', 0, 0, 5), blob('small', 0, 0, 1)];
    for (let x = -0.9; x <= 0.9; x += 0.3) {
      for (let y = -0.9; y <= 0.9; y += 0.3) {
        expect(pickBlob([x, y], blobs)?.id).toBe('small');
      }
    }
    expect(pickBlob([3, 3], blobs)?.id).toBe('big');
    expect(pickBlob([9, 9], blobs)).toBeNull();
  });

  it('prioritizes an owner-exterior label, then nested geometry, with mouse/touch padding', () => {
    const big = blob('big', 0, 0, 5);
    const small = blob('small', 0, 0, 1);
    const bigCentredLabel = { blob: big, bounds: { minX: -2, minY: -1, maxX: 2, maxY: 1 }, exterior: false };
    expect(pickBlobWithLabelTargets([0, 0], [small, big], [bigCentredLabel], 0.2)?.id).toBe('small');

    // The small label was moved outside its own cloud but remains over the big cloud.
    // Its visible foreground ink must stay reachable instead of silently selecting big.
    const overBig = { blob: small, bounds: { minX: 2.5, minY: -0.5, maxX: 3.5, maxY: 0.5 }, exterior: true };
    expect(pickBlobWithLabelTargets([3, 0], [small, big], [overBig], 0)?.id).toBe('small');
    expect(pickBlobWithLabelTargets([3.59, 0], [small, big], [overBig], 0.1)?.id).toBe('small');
    expect(pickBlobWithLabelTargets([3.69, 0], [small, big], [overBig], 0.2)?.id).toBe('small');

    const moved = { blob: small, bounds: { minX: 10, minY: 2, maxX: 12, maxY: 3 }, exterior: true };
    expect(pickBlobWithLabelTargets([12.09, 2.5], [small, big], [moved], 0.1)?.id).toBe('small');
    expect(pickBlobWithLabelTargets([12.19, 2.5], [small, big], [moved], 0.1)).toBeNull();
    expect(pickBlobWithLabelTargets([12.19, 2.5], [small, big], [moved], 0.2)?.id).toBe('small');
  });

  it('reads "foreground" off the label, never off where the click landed', () => {
    // A letter still written inside its own cloud is decoration, however far its glyph box
    // spills past the outline. Judging by the pointer instead — "the click is outside the
    // small cloud, so its label is foreground" — handed the small cloud every click in that
    // spill, including clicks plainly aimed at the big cloud around it.
    const big = blob('big', 0, 0, 5);
    const small = blob('small', 0, 0, 1);
    const spilling = { blob: small, bounds: { minX: -2, minY: -0.4, maxX: 2, maxY: 0.4 }, exterior: false };
    // Inside both the box and the small cloud: geometry decides, and the smallest wins.
    expect(pickBlobWithLabelTargets([0, 0], [small, big], [spilling], 0.1)?.id).toBe('small');
    // Inside the box but outside the small cloud — the smoothed outline is what "outside"
    // means here, so the spill points are taken from it rather than from the square path.
    const outline = smoothClosedPoints(small.path);
    const spill = [1.8, -1.8].filter((x) => !pointInPolygon([x, 0], outline));
    expect(spill).toHaveLength(2);
    for (const x of spill) {
      expect(pickBlobWithLabelTargets([x, 0], [small, big], [spilling], 0.1)?.id, `x=${x}`).toBe('big');
    }
    // The same box, once the teacher actually carries the letter out, does claim the click.
    const carried = { ...spilling, exterior: true };
    expect(pickBlobWithLabelTargets([spill[0], 0], [small, big], [carried], 0.1)?.id).toBe('small');
  });
});

// Same clearance `SketchArtwork.tsx` passes (`SKETCH_UNIT * 0.9`, `SKETCH_UNIT = 0.6`),
// duplicated here rather than imported: this module is split out precisely so it is
// reachable from the plain node test environment, and `SketchArtwork.tsx` is a `.tsx`
// component that environment cannot load at all (`sketchCloud.ts`'s own doc comment).
const LABEL_CLEARANCE = 0.6 * 0.9;

describe('blobLabelAnchor', () => {
  it('leaves the label at the plain centroid when nothing runs near it', () => {
    for (const [cx, cy] of [
      [0, 0],
      [5, -3],
      [-8, 12],
    ] as Pt2[]) {
      const path = square(cx, cy, 4);
      const farLine = { a: [cx + 100, cy] as Pt2, b: [cx + 101, cy] as Pt2 };
      expect(blobLabelAnchor(path, [farLine], LABEL_CLEARANCE)).toEqual([cx, cy]);
      expect(blobLabelAnchor(path, [], LABEL_CLEARANCE)).toEqual([cx, cy]);
    }
  });

  it('clears a line crossing directly through the centroid, at every angle around the clock', () => {
    // A defect in this rule would live in the angle of the offending line or in how far
    // off-centre the outline itself already is — enumerated here rather than picked once.
    for (const [cx, cy] of [
      [0, 0],
      [3, -2],
    ] as Pt2[]) {
      for (let deg = 0; deg < 360; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
        const path = square(cx, cy, 3);
        const line = { a: [cx - ux * 10, cy - uy * 10] as Pt2, b: [cx + ux * 10, cy + uy * 10] as Pt2 };
        const anchor = blobLabelAnchor(path, [line], LABEL_CLEARANCE);
        const dx = anchor[0] - cx;
        const dy = anchor[1] - cy;
        // Distance from the resolved anchor to the (infinite-through-centroid) line: the
        // perpendicular component of the offset, since the line passes through (cx, cy).
        const perpendicular = Math.abs(dx * uy - dy * ux);
        expect(perpendicular, `line at ${deg}°`).toBeGreaterThanOrEqual(LABEL_CLEARANCE - 1e-9);
      }
    }
  });

  it('does not move the label once it already clears every line', () => {
    const path = square(0, 0, 3);
    const justClear = { a: [-10, LABEL_CLEARANCE * 1.5] as Pt2, b: [10, LABEL_CLEARANCE * 1.5] as Pt2 };
    expect(blobLabelAnchor(path, [justClear], LABEL_CLEARANCE)).toEqual([0, 0]);
  });

  it('clears every line of every ready-made preset that has a plane cloud', () => {
    // The regression this rule exists for: `plane-perpendiculars`' A₁B₁ trace ran directly
    // under the label before this fix. Checked over the whole library, not just that one
    // preset, the way the task asked for a general rule rather than a single nudge.
    for (const preset of SKETCH_PRESETS) {
      const sketch = preset.build();
      if (sketch.blobs.length === 0) continue;
      const byId = new Map(sketch.points.map((point) => [point.id, point]));
      const lines = sketch.lines
        .map((line) => {
          const a = byId.get(line.a);
          const b = byId.get(line.b);
          return a && b ? { a: [a.x, -a.y] as Pt2, b: [b.x, -b.y] as Pt2 } : null;
        })
        .filter((segment): segment is { a: Pt2; b: Pt2 } => segment !== null);
      for (const blob of sketch.blobs) {
        const path = blob.path.map(([x, y]): Pt2 => [x, -y]);
        const anchor = blobLabelAnchor(path, lines, LABEL_CLEARANCE);
        for (const line of lines) {
          const dx = line.b[0] - line.a[0];
          const dy = line.b[1] - line.a[1];
          const lengthSq = dx * dx + dy * dy;
          const t =
            lengthSq < 1e-12 ? 0 : Math.max(0, Math.min(1, ((anchor[0] - line.a[0]) * dx + (anchor[1] - line.a[1]) * dy) / lengthSq));
          const closest: Pt2 = [line.a[0] + dx * t, line.a[1] + dy * t];
          const distance = Math.hypot(anchor[0] - closest[0], anchor[1] - closest[1]);
          expect(distance, `${preset.id}, blob ${blob.label}`).toBeGreaterThanOrEqual(LABEL_CLEARANCE - 1e-6);
        }
      }
    }
  });
});
