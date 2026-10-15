import { describe, expect, it, vi } from 'vitest';
import {
  ALIGN_REACH_SHARE,
  alignReachFor,
  ANGLE_STEP_DEG,
  ANGLE_TOLERANCE_DEG,
  createSketchSnapPreparationCache,
  MIN_COMPOSE_ANGLE_DEG,
  prepareSketchSnap,
  resolveDrawSnap,
  sketchSnapGeometryKey,
  type Pt2,
  type SketchSnapOptions,
} from './sketchSnap';

const ANCHOR_ONLY: SketchSnapOptions = { anchor: true, grid: false };
const GRID_ONLY: SketchSnapOptions = { anchor: false, grid: true };
const NEITHER: SketchSnapOptions = { anchor: false, grid: false };

function distanceBetween(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function pointerAt(start: Pt2, angleDeg: number, length: number): Pt2 {
  const rad = (angleDeg * Math.PI) / 180;
  return [start[0] + Math.cos(rad) * length, start[1] + Math.sin(rad) * length];
}

describe('resolveDrawSnap: existing point', () => {
  it('takes an existing point within radius over every other candidate, at a grid of offsets and radii', () => {
    const anchor: Pt2 = [3, -2];
    for (const radius of [0.1, 0.3, 0.6, 1.2]) {
      for (let dx = -1.5; dx <= 1.5; dx += 0.25) {
        for (let dy = -1.5; dy <= 1.5; dy += 0.25) {
          const raw: Pt2 = [anchor[0] + dx, anchor[1] + dy];
          const within = Math.hypot(dx, dy) <= radius;
          const result = resolveDrawSnap({
            raw,
            start: null,
            points: [{ id: 'p1', at: anchor }],
            lines: [],
            pointRadius: radius,
            options: ANCHOR_ONLY,
          });
          // Outside the circle, both alignment axes can still match — the row and the
          // column of this very point — and their crossing *is* the point. Landing there
          // reports the point rather than planting an unnamed twin on top of it
          // (`reusingExistingPoint`), so that corner of the sweep is the one exception to
          // "outside the radius is not a point snap".
          const crossesOnIt = Math.abs(dx) <= radius && Math.abs(dy) <= radius;
          if (within || crossesOnIt) {
            expect(result.kind).toBe('point');
            expect(result.pointId).toBe('p1');
            expect(result.point).toEqual(anchor);
          } else {
            expect(result.kind).not.toBe('point');
          }
        }
      }
    }
  });

  it('picks the nearer of two points within radius', () => {
    const near: Pt2 = [0, 0];
    const far: Pt2 = [0.5, 0];
    const result = resolveDrawSnap({
      raw: [0.1, 0],
      start: null,
      points: [
        { id: 'far', at: far },
        { id: 'near', at: near },
      ],
      lines: [],
      pointRadius: 1,
      options: ANCHOR_ONLY,
    });
    expect(result.pointId).toBe('near');
  });
});

describe('resolveDrawSnap: circle and ellipse features', () => {
  it('snaps to an ellipse centre and its rotated outline', () => {
    const ellipse = { id: 'e', cx: 2, cy: -1, rx: 4, ry: 1, rotation: 90 };
    const centre = resolveDrawSnap({
      raw: [2.1, -1.05],
      start: null,
      points: [],
      lines: [],
      circles: [ellipse],
      pointRadius: 0.2,
      options: NEITHER,
    });
    expect(centre).toMatchObject({ kind: 'circle-center', point: [2, -1] });

    const outline = resolveDrawSnap({
      raw: [2, 3.08],
      start: null,
      points: [],
      lines: [],
      circles: [ellipse],
      pointRadius: 0.2,
      options: NEITHER,
    });
    expect(outline.kind).toBe('on-circle');
    expect(outline.point[0]).toBeCloseTo(2, 6);
    expect(outline.point[1]).toBeCloseTo(3, 6);
  });

  it('snaps to line-circle and circle-circle intersections, including tangency', () => {
    const circle = { id: 'c1', cx: 0, cy: 0, rx: 2, ry: 2 };
    const lineHit = resolveDrawSnap({
      raw: [-1.92, 0.04],
      start: null,
      points: [],
      lines: [{ id: 'line', a: [-3, 0], b: [3, 0] }],
      circles: [circle],
      pointRadius: 0.2,
      options: NEITHER,
    });
    expect(lineHit).toMatchObject({ kind: 'intersection', point: [-2, 0] });

    const second = { id: 'c2', cx: 3, cy: 0, rx: 2, ry: 2 };
    const y = Math.sqrt(4 - 1.5 ** 2);
    const circleHit = resolveDrawSnap({
      raw: [1.48, y + 0.03],
      start: null,
      points: [],
      lines: [],
      circles: [circle, second],
      pointRadius: 0.2,
      options: NEITHER,
    });
    expect(circleHit.kind).toBe('intersection');
    expect(circleHit.point[0]).toBeCloseTo(1.5, 8);
    expect(circleHit.point[1]).toBeCloseTo(y, 8);

    const tangent = resolveDrawSnap({
      raw: [2.02, 0],
      start: null,
      points: [],
      lines: [],
      circles: [circle, { id: 'c3', cx: 4, cy: 0, rx: 2, ry: 2 }],
      pointRadius: 0.1,
      options: NEITHER,
    });
    expect(tangent).toMatchObject({ kind: 'intersection', point: [2, 0] });
  });

  it('snaps to segment–ellipse and ellipse–ellipse intersections, including rotated tangency', () => {
    const result = resolveDrawSnap({
      raw: [-0.96, 0.03],
      start: null,
      points: [],
      lines: [{ id: 'line', a: [-3, 0], b: [3, 0] }],
      circles: [{ id: 'e', cx: 0, cy: 0, rx: 4, ry: 1, rotation: 90 }],
      pointRadius: 0.1,
      options: NEITHER,
    });
    expect(result.kind).toBe('intersection');
    expect(result.point[0]).toBeCloseTo(-1, 8);
    expect(result.point[1]).toBeCloseTo(0, 8);

    const one = { id: 'e1', cx: 0, cy: 0, rx: 3, ry: 2, rotation: 0 };
    const two = { id: 'e2', cx: 4, cy: 0, rx: 3, ry: 2, rotation: 0 };
    const crossingY = Math.sqrt(20 / 9);
    const crossing = resolveDrawSnap({
      raw: [2.02, crossingY - 0.02],
      start: null,
      points: [],
      lines: [],
      circles: [one, two],
      pointRadius: 0.1,
      options: NEITHER,
    });
    expect(crossing.kind).toBe('intersection');
    expect(crossing.point[0]).toBeCloseTo(2, 7);
    expect(crossing.point[1]).toBeCloseTo(crossingY, 7);

    const radians = (25 * Math.PI) / 180;
    const tangent = resolveDrawSnap({
      raw: [2 * Math.cos(radians), 2 * Math.sin(radians)],
      start: null,
      points: [],
      lines: [],
      circles: [
        { id: 'left', cx: 0, cy: 0, rx: 2, ry: 0.8, rotation: 25 },
        { id: 'right', cx: 4 * Math.cos(radians), cy: 4 * Math.sin(radians), rx: 2, ry: 0.8, rotation: 25 },
      ],
      pointRadius: 0.1,
      options: NEITHER,
    });
    expect(tangent.kind).toBe('intersection');
  });

  it('prepares pointer-independent intersections once and reuses them across pointer positions', () => {
    const lines = [
      {
        id: 'ray',
        a: [-2, 0] as Pt2,
        b: [6, 0] as Pt2,
        authoredA: [0, 0] as Pt2,
        authoredB: [2, 0] as Pt2,
      },
    ];
    const circles = [
      { id: 'left', cx: 0, cy: 0, rx: 1, ry: 1 },
      { id: 'right', cx: 4, cy: 0, rx: 1, ry: 1 },
    ];
    const prepared = prepareSketchSnap(lines, circles);
    expect(prepared.intersections).toHaveLength(4);

    for (const raw of [
      [-1.02, 0.01],
      [1.01, -0.01],
      [3.01, 0.02],
      [5.02, -0.01],
    ] as Pt2[]) {
      const result = resolveDrawSnap({
        raw,
        start: null,
        points: [],
        lines,
        circles,
        prepared,
        pointRadius: 0.08,
        options: NEITHER,
      });
      expect(result.kind).toBe('intersection');
    }
  });

  it('keeps prepared intersections by numeric geometry across immutable presentation edits', () => {
    const compute = vi.fn(prepareSketchSnap);
    const cache = createSketchSnapPreparationCache(compute);
    const lines = [{ id: 'line', a: [-3, 0] as Pt2, b: [3, 0] as Pt2 }];
    const circles = [{ id: 'circle', cx: 0, cy: 0, rx: 2, ry: 1 }];
    const key = sketchSnapGeometryKey(lines, circles);
    const first = cache.get(key, lines, circles);
    // New immutable identities stand in for caption/style/label-placement updates. They
    // carry the exact same snap geometry and must reuse the prepared object by identity.
    const presentationLines = lines.map((line) => ({ ...line }));
    const presentationCircles = circles.map((circle) => ({ ...circle }));
    const second = cache.get(sketchSnapGeometryKey(presentationLines, presentationCircles), presentationLines, presentationCircles);
    expect(second).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);

    const moved = [{ ...presentationCircles[0], cx: 0.25 }];
    const third = cache.get(sketchSnapGeometryKey(presentationLines, moved), presentationLines, moved);
    expect(third).not.toBe(first);
    expect(compute).toHaveBeenCalledTimes(2);
  });
});

describe('resolveDrawSnap: clean-angle ladder', () => {
  const start: Pt2 = [0, 0];

  it('locks onto every ladder direction within tolerance, and lets go just outside it', () => {
    for (let k = 0; k * ANGLE_STEP_DEG < 360; k += 1) {
      const target = k * ANGLE_STEP_DEG;
      for (const delta of [0, 1, ANGLE_TOLERANCE_DEG - 0.5, ANGLE_TOLERANCE_DEG]) {
        for (const sign of [-1, 1]) {
          const angle = target + sign * delta;
          const raw = pointerAt(start, angle, 5);
          const result = resolveDrawSnap({
            raw,
            start,
            points: [],
            lines: [],
            pointRadius: 0,
            options: ANCHOR_ONLY,
          });
          expect(result.kind, `angle ${angle}° toward ladder ${target}°`).toBe('angle');
          // The resolved point still lies on the exact ladder ray, regardless of how far
          // off (within tolerance) the raw pointer angle was.
          const resolvedAngle = (Math.atan2(result.point[1] - start[1], result.point[0] - start[0]) * 180) / Math.PI;
          const normalised = resolvedAngle < 0 ? resolvedAngle + 360 : resolvedAngle;
          const diff = Math.min(Math.abs(normalised - target), 360 - Math.abs(normalised - target));
          expect(diff).toBeLessThan(1e-6);
        }
      }
      for (const delta of [ANGLE_TOLERANCE_DEG + 1, ANGLE_STEP_DEG / 2]) {
        const angle = target + delta;
        const raw = pointerAt(start, angle, 5);
        const result = resolveDrawSnap({ raw, start, points: [], lines: [], pointRadius: 0, options: ANCHOR_ONLY });
        expect(result.kind, `angle ${angle}° should be free of ladder ${target}°`).toBe('none');
        expect(result.point).toEqual(raw);
      }
    }
  });

  it('places the resolved point at the pointer’s own distance along the locked direction', () => {
    for (const length of [0.5, 1, 3.7, 10]) {
      const raw = pointerAt(start, 90, length);
      const result = resolveDrawSnap({ raw, start, points: [], lines: [], pointRadius: 0, options: ANCHOR_ONLY });
      expect(result.kind).toBe('angle');
      expect(result.point[0]).toBeCloseTo(0, 9);
      expect(result.point[1]).toBeCloseTo(length, 9);
    }
  });

  it('never locks an angle when the anchor option is off, regardless of how exact the angle is', () => {
    for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const raw = pointerAt(start, angle, 4);
      const result = resolveDrawSnap({ raw, start, points: [], lines: [], pointRadius: 0, options: GRID_ONLY });
      expect(result.kind).not.toBe('angle');
    }
  });
});

describe('resolveDrawSnap: parallel and extension', () => {
  it('classifies extension from authored endpoints rather than rendered ray/line ends', () => {
    const rendered = {
      id: 'ray',
      a: [-1.8, 0] as Pt2,
      b: [3.8, 0] as Pt2,
      authoredA: [0, 0] as Pt2,
      authoredB: [2, 0] as Pt2,
    };
    const fromAuthored = resolveDrawSnap({
      raw: [4, 0.05],
      start: [0, 0],
      points: [],
      lines: [rendered],
      pointRadius: 0,
      options: ANCHOR_ONLY,
    });
    expect(fromAuthored.kind).toBe('extension');

    const fromDisplayOnly = resolveDrawSnap({
      raw: [4, 0.05],
      start: [-1.8, 0],
      points: [],
      lines: [rendered],
      pointRadius: 0,
      options: ANCHOR_ONLY,
    });
    expect(fromDisplayOnly.kind).toBe('parallel');
  });

  it('reads a line touching the start point as an extension, and any other line as parallel, at a grid of directions', () => {
    const start: Pt2 = [1, 1];
    for (const lineAngle of [10, 37, 63, 100, 142, 200, 260, 300]) {
      const other: Pt2 = pointerAt(start, lineAngle, 3) as Pt2;
      const incidentLine = { id: 'incident', a: start, b: other };
      const detachedA: Pt2 = [start[0] + 5, start[1] + 5];
      const detachedB: Pt2 = pointerAt(detachedA, lineAngle, 3) as Pt2;
      const detachedLine = { id: 'detached', a: detachedA, b: detachedB };

      for (const testAngle of [lineAngle, lineAngle + 180]) {
        const raw = pointerAt(start, testAngle, 4);
        const withIncident = resolveDrawSnap({
          raw,
          start,
          points: [],
          lines: [incidentLine],
          pointRadius: 0,
          options: ANCHOR_ONLY,
        });
        expect(withIncident.kind, `incident, line ${lineAngle}°, test ${testAngle}°`).toBe('extension');
        expect(withIncident.guides?.[0]?.sourceLineId).toBe('incident');
        expect(withIncident.guides).toHaveLength(1);

        const withDetached = resolveDrawSnap({
          raw,
          start,
          points: [],
          lines: [detachedLine],
          pointRadius: 0,
          options: ANCHOR_ONLY,
        });
        expect(withDetached.kind, `detached, line ${lineAngle}°, test ${testAngle}°`).toBe('parallel');
        expect(withDetached.guides?.[0]?.sourceLineId).toBe('detached');
        expect(withDetached.guides).toHaveLength(1);
      }
    }
  });

  it('prefers extension/parallel over the ladder when a real line and the ladder tie in angle', () => {
    // A horizontal existing line touching the start coincides with the 0° ladder rung.
    const start: Pt2 = [0, 0];
    const line = { id: 'horizontal', a: start, b: [4, 0] as Pt2 };
    const raw = pointerAt(start, 1, 5);
    const result = resolveDrawSnap({ raw, start, points: [], lines: [line], pointRadius: 0, options: ANCHOR_ONLY });
    expect(result.kind).toBe('extension');
  });

  it('prefers the closer-in-angle candidate when a ladder rung and a line direction disagree', () => {
    const start: Pt2 = [0, 0];
    // A line at 20° never enters the ladder's own tolerance band around 0° or 45°.
    const line = { id: 'oblique', a: start, b: pointerAt(start, 20, 4) as Pt2 };
    const nearLadder = resolveDrawSnap({
      raw: pointerAt(start, 2, 5),
      start,
      points: [],
      lines: [line],
      pointRadius: 0,
      options: ANCHOR_ONLY,
    });
    expect(nearLadder.kind).toBe('angle');
    const nearLine = resolveDrawSnap({
      raw: pointerAt(start, 21, 5),
      start,
      points: [],
      lines: [line],
      pointRadius: 0,
      options: ANCHOR_ONLY,
    });
    expect(nearLine.kind).toBe('extension');
  });

  it('ignores a degenerate zero-length line as a direction candidate', () => {
    const start: Pt2 = [0, 0];
    const degenerate = { id: 'dot', a: [2, 2] as Pt2, b: [2, 2] as Pt2 };
    const raw = pointerAt(start, 20, 4);
    const result = resolveDrawSnap({ raw, start, points: [], lines: [degenerate], pointRadius: 0, options: ANCHOR_ONLY });
    expect(result.kind).not.toBe('extension');
    expect(result.kind).not.toBe('parallel');
  });
});

describe('resolveDrawSnap: point alignment', () => {
  const TOLERANCE = 0.4;

  it('locks the row to another point within tolerance across a grid of offsets, rows and pointer columns, and releases just outside it', () => {
    for (const rowY of [-2, 0, 3.5]) {
      const source: Pt2 = [1, rowY];
      // Offsets deliberately never land at exactly ±TOLERANCE (see the dedicated boundary
      // test below for that edge) and columns deliberately stay far enough from the
      // source's own x that Euclidean distance never enters the point-hit radius, so this
      // grid tests the alignment path alone, not a mix of it and priority 1.
      for (const dy of [-0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6]) {
        for (const dx of [2, -2, 5]) {
          const raw: Pt2 = [source[0] + dx, rowY + dy];
          const within = Math.abs(dy) <= TOLERANCE;
          const result = resolveDrawSnap({
            raw,
            start: null,
            points: [{ id: 'row', at: source }],
            lines: [],
            pointRadius: TOLERANCE,
            options: ANCHOR_ONLY,
          });
          if (within) {
            expect(result.kind, `dy ${dy}, dx ${dx}`).toBe('align');
            expect(result.point[1]).toBeCloseTo(rowY, 9);
            expect(result.point[0]).toBeCloseTo(raw[0], 9); // the free axis keeps the pointer's own value
            expect(result.guides).toHaveLength(1);
            const guide = result.guides?.[0];
            expect(guide?.sourcePointId).toBe('row');
            // A row (horizontal) lock must draw a HORIZONTAL rail — both ends at the same
            // y, spanning a real range of x — never the other axis.
            expect(guide?.from[1]).toBeCloseTo(rowY, 9);
            expect(guide?.to[1]).toBeCloseTo(rowY, 9);
            expect(Math.abs((guide?.to[0] ?? 0) - (guide?.from[0] ?? 0))).toBeGreaterThan(0.5);
          } else {
            expect(result.kind, `dy ${dy}, dx ${dx}`).not.toBe('align');
          }
        }
      }
    }
  });

  it('locks the column to another point within tolerance across the same grid, mirrored onto the other axis', () => {
    for (const colX of [-2, 0, 3.5]) {
      const source: Pt2 = [colX, 1];
      for (const dx of [-0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6]) {
        for (const dy of [2, -2, 5]) {
          const raw: Pt2 = [colX + dx, source[1] + dy];
          const within = Math.abs(dx) <= TOLERANCE;
          const result = resolveDrawSnap({
            raw,
            start: null,
            points: [{ id: 'col', at: source }],
            lines: [],
            pointRadius: TOLERANCE,
            options: ANCHOR_ONLY,
          });
          if (within) {
            expect(result.kind, `dx ${dx}, dy ${dy}`).toBe('align');
            expect(result.point[0]).toBeCloseTo(colX, 9);
            expect(result.point[1]).toBeCloseTo(raw[1], 9);
            expect(result.guides).toHaveLength(1);
            const guide = result.guides?.[0];
            expect(guide?.sourcePointId).toBe('col');
            // A column (vertical) lock must draw a VERTICAL rail — both ends at the same
            // x, spanning a real range of y — never the other axis.
            expect(guide?.from[0]).toBeCloseTo(colX, 9);
            expect(guide?.to[0]).toBeCloseTo(colX, 9);
            expect(Math.abs((guide?.to[1] ?? 0) - (guide?.from[1] ?? 0))).toBeGreaterThan(0.5);
          } else {
            expect(result.kind, `dx ${dx}, dy ${dy}`).not.toBe('align');
          }
        }
      }
    }
  });

  it('locks exactly at the tolerance boundary and releases just beyond it, on both sides', () => {
    const source: Pt2 = [0, 0];
    for (const sign of [-1, 1]) {
      const atBoundary: Pt2 = [4, sign * TOLERANCE];
      const justBeyond: Pt2 = [4, sign * (TOLERANCE + 0.02)];
      const locked = resolveDrawSnap({
        raw: atBoundary,
        start: null,
        points: [{ id: 's', at: source }],
        lines: [],
        pointRadius: TOLERANCE,
        options: ANCHOR_ONLY,
      });
      expect(locked.kind).toBe('align');
      const released = resolveDrawSnap({
        raw: justBeyond,
        start: null,
        points: [{ id: 's', at: source }],
        lines: [],
        pointRadius: TOLERANCE,
        options: ANCHOR_ONLY,
      });
      expect(released.kind).not.toBe('align');
    }
  });

  it('resolves to the crossing when a horizontal and a vertical candidate both match, from two different points, with both guides present', () => {
    const rowPoint: Pt2 = [10, 2]; // offers the row, y = 2
    const colPoint: Pt2 = [-3, -10]; // offers the column, x = -3
    const raw: Pt2 = [-3.05, 2.05];
    const result = resolveDrawSnap({
      raw,
      start: null,
      points: [
        { id: 'row', at: rowPoint },
        { id: 'col', at: colPoint },
      ],
      lines: [],
      pointRadius: 0.3,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('align');
    expect(result.point[0]).toBeCloseTo(-3, 9);
    expect(result.point[1]).toBeCloseTo(2, 9);
    expect(result.guides).toHaveLength(2);
    expect(result.guides?.map((g) => g.sourcePointId).sort()).toEqual(['col', 'row']);

    const rowGuide = result.guides?.find((g) => g.sourcePointId === 'row');
    const colGuide = result.guides?.find((g) => g.sourcePointId === 'col');
    // The row guide is horizontal (constant y = 2), the column guide is vertical
    // (constant x = -3) — the exact bug this shape of assertion is meant to catch:
    // an axis mix-up renders each guide perpendicular to what it claims to explain.
    expect(rowGuide?.from[1]).toBeCloseTo(2, 9);
    expect(rowGuide?.to[1]).toBeCloseTo(2, 9);
    expect(Math.abs((rowGuide?.to[0] ?? 0) - (rowGuide?.from[0] ?? 0))).toBeGreaterThan(0.5);
    expect(colGuide?.from[0]).toBeCloseTo(-3, 9);
    expect(colGuide?.to[0]).toBeCloseTo(-3, 9);
    expect(Math.abs((colGuide?.to[1] ?? 0) - (colGuide?.from[1] ?? 0))).toBeGreaterThan(0.5);
  });

  it('breaks a tie between two same-axis candidates by the smaller perpendicular offset, then by distance to the pointer, then by array order', () => {
    const raw: Pt2 = [0, 0];

    const near: Pt2 = [5, 0.1];
    const far: Pt2 = [5, 0.3];
    const byOffset = resolveDrawSnap({
      raw,
      start: null,
      points: [
        { id: 'far', at: far },
        { id: 'near', at: near },
      ],
      lines: [],
      pointRadius: 0.5,
      options: ANCHOR_ONLY,
    });
    expect(byOffset.guides?.[0]?.sourcePointId).toBe('near');

    const closer: Pt2 = [1, 0.1];
    const farther: Pt2 = [8, 0.1];
    const byReach = resolveDrawSnap({
      raw,
      start: null,
      points: [
        { id: 'farther', at: farther },
        { id: 'closer', at: closer },
      ],
      lines: [],
      pointRadius: 0.5,
      options: ANCHOR_ONLY,
    });
    expect(byReach.guides?.[0]?.sourcePointId).toBe('closer');

    // Same offset, same reach (mirrored across the pointer) — array order breaks the tie.
    const twinA: Pt2 = [3, 0.1];
    const twinB: Pt2 = [-3, 0.1];
    const byOrder = resolveDrawSnap({
      raw,
      start: null,
      points: [
        { id: 'first', at: twinA },
        { id: 'second', at: twinB },
      ],
      lines: [],
      pointRadius: 0.5,
      options: ANCHOR_ONLY,
    });
    expect(byOrder.guides?.[0]?.sourcePointId).toBe('first');
  });

  it('composes the direction-from-start lock with a well-conditioned alignment axis instead of one blocking the other', () => {
    const start: Pt2 = [0, 0];
    const raw = pointerAt(start, 90, 5); // dead vertical from start — locks the 90° rung
    // A second point whose row nearly matches raw's own y, well off to the side. The
    // vertical ray from `start` is perpendicular to a row alignment (well-conditioned), so
    // rather than the direction lock silently discarding this candidate, the two compose:
    // the resolved point stays exactly on the vertical ray (x = 0) AND exactly level with
    // `other` (y = other.y), the kind still reported as the direction that picked the ray.
    const other: Pt2 = [3, raw[1] + 0.05];
    const result = resolveDrawSnap({
      raw,
      start,
      points: [{ id: 'other', at: other }],
      lines: [],
      pointRadius: 0.5,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('angle');
    expect(result.point[0]).toBeCloseTo(0, 9);
    expect(result.point[1]).toBeCloseTo(other[1], 9);
    expect(result.guides).toHaveLength(2);
    expect(result.guides?.some((g) => g.sourcePointId === 'other')).toBe(true);
  });

  it('aligns the free end of a line to another point once no direction lock applies', () => {
    const start: Pt2 = [0, 0];
    // ~26.8° from start — comfortably outside the ladder's tolerance band around 0°/45°,
    // and no other line to be parallel to.
    const raw: Pt2 = [4, 2.02];
    const other: Pt2 = [10, 2];
    const result = resolveDrawSnap({
      raw,
      start,
      points: [{ id: 'other', at: other }],
      lines: [],
      pointRadius: 0.5,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('align');
    expect(result.point[1]).toBeCloseTo(2, 9);
    expect(result.point[0]).toBeCloseTo(4, 9);
  });

  it("never aligns when the anchor option is off, even exactly on another point's row", () => {
    const raw: Pt2 = [5, 2];
    const other: Pt2 = [0, 2];
    const result = resolveDrawSnap({ raw, start: null, points: [{ id: 'o', at: other }], lines: [], pointRadius: 0.5, options: GRID_ONLY });
    expect(result.kind).not.toBe('align');
  });

  it('never aligns when the pick radius is zero, matching the point-hit test at the same radius', () => {
    const raw: Pt2 = [5, 2];
    const other: Pt2 = [0, 2];
    const result = resolveDrawSnap({ raw, start: null, points: [{ id: 'o', at: other }], lines: [], pointRadius: 0, options: ANCHOR_ONLY });
    expect(result.kind).not.toBe('align');
  });

  it('ignores a point level with the pointer but farther away than the alignment may reach', () => {
    // The bug: a mark left far off in the drawing — or scrolled clean off the page — kept
    // its row and column alive across the whole plane, so a placement aimed nowhere near it
    // jumped onto a rail whose other end was nothing the teacher could see.
    const raw: Pt2 = [0, 2.05];
    for (const far of [12, 40, 500] as const) {
      const result = resolveDrawSnap({
        raw,
        start: null,
        points: [{ id: 'far', at: [far, 2] }],
        lines: [],
        pointRadius: 0.3,
        options: { anchor: true, grid: false, alignReach: 10 },
      });
      // Dropped exactly as if nothing had been level with the pointer at all: the raw
      // position stands, never a pull towards the distant point.
      expect(result.kind, `far ${far}`).toBe('none');
      expect(result.point).toEqual(raw);
    }
  });

  it('keeps aligning to a point just inside the reach and stops just outside it', () => {
    const raw: Pt2 = [0, 2.05];
    const reach = 10;
    for (const [dx, aligns] of [
      [9.5, true],
      [9.99, true],
      [10.01, false],
      [11, false],
    ] as const) {
      const result = resolveDrawSnap({
        raw,
        start: null,
        points: [{ id: 'other', at: [dx, 2] }],
        lines: [],
        pointRadius: 0.3,
        options: { anchor: true, grid: false, alignReach: reach },
      });
      expect(result.kind, `dx ${dx}`).toBe(aligns ? 'align' : 'none');
      if (aligns) expect(result.point[1]).toBeCloseTo(2, 9);
    }
  });

  it('measures the reach to the point itself, so the same distance is refused in every direction', () => {
    // A row and a column of one point are the same candidate seen twice; the ceiling is a
    // plain distance to the point, so both fall away at the same remove from the pointer.
    for (const axis of ['row', 'column'] as const) {
      const source: Pt2 = axis === 'row' ? [8, 2] : [2, 8];
      const raw: Pt2 = axis === 'row' ? [0, 2.05] : [2.05, 0];
      const near = resolveDrawSnap({
        raw,
        start: null,
        points: [{ id: 'o', at: source }],
        lines: [],
        pointRadius: 0.3,
        options: { anchor: true, grid: false, alignReach: 9 },
      });
      const far = resolveDrawSnap({
        raw,
        start: null,
        points: [{ id: 'o', at: source }],
        lines: [],
        pointRadius: 0.3,
        options: { anchor: true, grid: false, alignReach: 7 },
      });
      expect(near.kind, axis).toBe('align');
      expect(far.kind, axis).toBe('none');
    }
  });

  it('leaves a drawn line reachable at any distance — the pointer is on the stroke itself', () => {
    // A line only ever fires with the pointer between its own two ends, so a reach ceiling
    // that would refuse its far endpoint must not refuse the line.
    const result = resolveDrawSnap({
      raw: [0, 0.05],
      start: null,
      points: [
        { id: 'a', at: [-40, 0] },
        { id: 'b', at: [40, 0] },
      ],
      lines: [{ id: 'l1', a: [-40, 0], b: [40, 0] }],
      pointRadius: 0.3,
      options: { anchor: true, grid: false, alignReach: 1 },
    });
    expect(result.kind).toBe('on-line');
    expect(result.point[1]).toBeCloseTo(0, 9);
    expect(result.guides?.[0]?.sourceLineId).toBe('l1');
  });

  it('never composes a locked direction with an alignment source beyond the reach', () => {
    // The composition reads the very same candidates, so the ceiling holds there too: the
    // vertical ray keeps its own placement instead of being flung onto a far point's row.
    const start: Pt2 = [0, 0];
    const raw: Pt2 = [0.02, 4];
    const points = [{ id: 'far', at: [30, 4.05] as Pt2 }];
    const composed = resolveDrawSnap({
      raw,
      start,
      points,
      lines: [],
      pointRadius: 0.3,
      options: { anchor: true, grid: false, alignReach: 40 },
    });
    expect(composed.guides).toHaveLength(2);
    expect(composed.point[1]).toBeCloseTo(4.05, 9);
    const alone = resolveDrawSnap({
      raw,
      start,
      points,
      lines: [],
      pointRadius: 0.3,
      options: { anchor: true, grid: false, alignReach: 10 },
    });
    expect(alone.kind).toBe('angle');
    expect(alone.guides).toHaveLength(1);
    expect(alone.point[1]).toBeCloseTo(4, 9);
  });

  it('reaches without limit when no ceiling is given at all', () => {
    const result = resolveDrawSnap({
      raw: [0, 2.05],
      start: null,
      points: [{ id: 'far', at: [1000, 2] }],
      lines: [],
      pointRadius: 0.3,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('align');
  });

  it('slides along an alignment rail onto the grid without letting go of the locked row', () => {
    const raw: Pt2 = [5.13, 2.05]; // 5.13 is not a half-unit multiple: the grid owns this, the free coordinate
    const other: Pt2 = [0, 2.13]; // 2.13 is not one either: the lock owns this one, and the grid must not touch it
    const result = resolveDrawSnap({
      raw,
      start: null,
      points: [{ id: 'o', at: other }],
      lines: [],
      pointRadius: 0.3,
      options: { anchor: true, grid: true },
    });
    expect(result.kind).toBe('align');
    expect(result.point[0]).toBeCloseTo(5, 9);
    expect(result.point[1]).toBeCloseTo(2.13, 9);
  });

  it('leaves the alignment exactly where the pointer put it along the rail while the grid is off', () => {
    const result = resolveDrawSnap({
      raw: [5.13, 2.05],
      start: null,
      points: [{ id: 'o', at: [0, 2.13] }],
      lines: [],
      pointRadius: 0.3,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('align');
    expect(result.point[0]).toBeCloseTo(5.13, 9);
    expect(result.point[1]).toBeCloseTo(2.13, 9);
  });
});

describe('alignReachFor', () => {
  it('takes the agreed share of the shorter visible side, so the reach means one thing in every direction', () => {
    expect(alignReachFor({ w: 20, h: 12 })).toBeCloseTo(12 * ALIGN_REACH_SHARE, 9);
    expect(alignReachFor({ w: 12, h: 20 })).toBeCloseTo(12 * ALIGN_REACH_SHARE, 9);
    expect(alignReachFor({ w: 18, h: 18 })).toBeCloseTo(18 * ALIGN_REACH_SHARE, 9);
  });

  it('stays under a whole screen, so an aligned point is always on the page with the pointer', () => {
    expect(ALIGN_REACH_SHARE).toBeGreaterThan(0);
    expect(ALIGN_REACH_SHARE).toBeLessThan(1);
  });

  it('reaches without limit while there is no measured page to reach across', () => {
    expect(alignReachFor(null)).toBe(Number.POSITIVE_INFINITY);
    expect(alignReachFor({ w: 0, h: 0 })).toBe(Number.POSITIVE_INFINITY);
    expect(alignReachFor({ w: Number.NaN, h: 10 })).toBe(Number.POSITIVE_INFINITY);
    expect(alignReachFor({ w: Number.POSITIVE_INFINITY, h: Number.POSITIVE_INFINITY })).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('resolveDrawSnap: direction × alignment composition', () => {
  it('composes a locked ladder direction with a well-conditioned alignment axis into a point exactly on the ray AND exactly on the axis, across angles, axes, starts and distances', () => {
    const starts: Pt2[] = [
      [0, 0],
      [2, -3],
      [-1.5, 1],
    ];
    // A wide safety margin above MIN_COMPOSE_ANGLE_DEG, so this test is purely about the
    // well-conditioned case; the boundary itself gets its own dedicated test below.
    const marginDeg = MIN_COMPOSE_ANGLE_DEG + 15;
    const minComponent = Math.sin((marginDeg * Math.PI) / 180);

    for (const start of starts) {
      for (let k = 0; k * ANGLE_STEP_DEG < 360; k += 1) {
        const angleDeg = k * ANGLE_STEP_DEG;
        const rad = (angleDeg * Math.PI) / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
        for (const axis of [0, 1] as const) {
          const component = axis === 0 ? ux : uy;
          if (Math.abs(component) < minComponent) continue; // degenerate for this axis — skip
          for (const pointerDist of [2, 5]) {
            const raw = pointerAt(start, angleDeg, pointerDist);
            for (const delta of [-0.2, -0.1, 0, 0.1, 0.2]) {
              const sourceValue = raw[axis] + delta;
              const free = axis === 0 ? 1 : 0;
              const sourceAt: Pt2 = axis === 0 ? [sourceValue, raw[free] + 6] : [raw[free] + 6, sourceValue];
              const label = `start ${start}, angle ${angleDeg}, axis ${axis}, dist ${pointerDist}, delta ${delta}`;
              const result = resolveDrawSnap({
                raw,
                start,
                points: [{ id: 'src', at: sourceAt }],
                lines: [],
                pointRadius: 0.5,
                options: ANCHOR_ONLY,
              });
              expect(result.kind, label).toBe('angle');
              expect(result.guides, label).toHaveLength(2);
              expect(
                result.guides?.some((g) => g.sourcePointId === 'src'),
                label,
              ).toBe(true);
              // Locked exactly onto the alignment's own row/column...
              expect(result.point[axis], label).toBeCloseTo(sourceValue, 9);
              // ...while staying exactly on the direction ray from `start` (collinearity).
              const cross = (result.point[0] - start[0]) * uy - (result.point[1] - start[1]) * ux;
              expect(Math.abs(cross), label).toBeLessThan(1e-9);
            }
          }
        }
      }
    }
  });

  it("reproduces the reported bug: a new line drawn a hair off dead-level, near an earlier horizontal line, locks BOTH level with its own start AND onto the earlier line's far endpoint", () => {
    // The existing horizontal line the teacher drew first, and its two named points — a
    // line's endpoints are ordinary sketch points too, and alignment only ever considers
    // named points, never a line as such (this module's own doc comment above).
    const upperLine = { id: 'upper', a: [0, 3] as Pt2, b: [6, 3] as Pt2 };
    const upperPoints = [
      { id: 'upperA', at: upperLine.a },
      { id: 'upperEnd', at: upperLine.b },
    ];
    // The new line's own start, a bit below and to the left.
    const newStart: Pt2 = [0, 1];
    // The teacher drags a hair off dead-level while aiming to land under the upper line's
    // right endpoint (6, 3) — i.e. at x = 6 — in one gesture: comfortably inside
    // ANGLE_TOLERANCE_DEG of both the 0° ladder rung and the upper line's own (identical)
    // direction, so the lock fires regardless of the jitter's sign.
    for (const verticalJitter of [-0.05, 0, 0.05]) {
      const raw: Pt2 = [6.1, newStart[1] + verticalJitter];
      const result = resolveDrawSnap({
        raw,
        start: newStart,
        points: upperPoints,
        lines: [upperLine],
        pointRadius: 0.4,
        options: ANCHOR_ONLY,
      });
      // Parallel to the upper line wins the direction lock (it ties the ladder's own 0°
      // rung, and KIND_PRIORITY prefers a real drawn line)...
      expect(result.kind, `jitter ${verticalJitter}`).toBe('parallel');
      // ...and composes with the column alignment onto the upper line's own right endpoint:
      // level with the new line's own start (unchanged by the direction) AND under (6, 3),
      // both at once — the exact combination the bug report says today's code refuses.
      expect(result.point[0], `jitter ${verticalJitter}`).toBeCloseTo(6, 9);
      expect(result.point[1], `jitter ${verticalJitter}`).toBeCloseTo(newStart[1], 9);
      expect(result.guides, `jitter ${verticalJitter}`).toHaveLength(2);
      expect(
        result.guides?.some((g) => g.sourceLineId === 'upper'),
        `jitter ${verticalJitter}`,
      ).toBe(true);
      expect(
        result.guides?.some((g) => g.sourcePointId === 'upperEnd'),
        `jitter ${verticalJitter}`,
      ).toBe(true);
    }
  });

  it('drops the row alignment when the locked direction runs within MIN_COMPOSE_ANGLE_DEG of horizontal, and composes with it just past the threshold', () => {
    const start: Pt2 = [0, 0];
    for (const [lineAngleDeg, shouldCompose] of [
      [MIN_COMPOSE_ANGLE_DEG - 3, false],
      [MIN_COMPOSE_ANGLE_DEG + 3, true],
    ] as const) {
      const other = pointerAt(start, lineAngleDeg, 3) as Pt2;
      const line = { id: 'incident', a: start, b: other };
      const raw = pointerAt(start, lineAngleDeg, 5); // exactly on the line's own angle — locks 'extension'
      const rowSource: Pt2 = [raw[0] + 8, raw[1] + 0.15]; // offers a row just within tolerance of raw's own y
      const label = `line angle ${lineAngleDeg}`;
      const result = resolveDrawSnap({
        raw,
        start,
        points: [{ id: 'row', at: rowSource }],
        lines: [line],
        pointRadius: 0.5,
        options: ANCHOR_ONLY,
      });
      expect(result.kind, label).toBe('extension');
      if (shouldCompose) {
        expect(result.guides, label).toHaveLength(2);
        expect(result.point[1], label).toBeCloseTo(rowSource[1], 9);
      } else {
        // The alignment is dropped entirely, exactly as if no candidate had been nearby —
        // the plain direction-only point, dead on the extension ray at the pointer's own
        // distance, not some average or a jump toward the discarded row.
        expect(result.guides, label).toHaveLength(1);
        expect(result.point[0], label).toBeCloseTo(raw[0], 9);
        expect(result.point[1], label).toBeCloseTo(raw[1], 9);
      }
    }
  });

  it('picks whichever alignment axis is nearer to the pointer when a diagonal direction could compose with either', () => {
    const start: Pt2 = [0, 0];
    const raw = pointerAt(start, 45, 5); // the 45° ladder rung — equally well-conditioned for both axes

    const nearRow: Pt2 = [raw[0] + 4, raw[1] + 0.1];
    const farColumn: Pt2 = [raw[0] + 0.3, raw[1] + 4];
    const rowWins = resolveDrawSnap({
      raw,
      start,
      points: [
        { id: 'row', at: nearRow },
        { id: 'col', at: farColumn },
      ],
      lines: [],
      pointRadius: 1,
      options: ANCHOR_ONLY,
    });
    expect(rowWins.guides?.find((g) => g.sourcePointId)?.sourcePointId).toBe('row');
    expect(rowWins.point[1]).toBeCloseTo(nearRow[1], 9);

    const farRow: Pt2 = [raw[0] + 4, raw[1] + 0.3];
    const nearColumn: Pt2 = [raw[0] + 0.1, raw[1] + 4];
    const colWins = resolveDrawSnap({
      raw,
      start,
      points: [
        { id: 'row', at: farRow },
        { id: 'col', at: nearColumn },
      ],
      lines: [],
      pointRadius: 1,
      options: ANCHOR_ONLY,
    });
    expect(colWins.guides?.find((g) => g.sourcePointId)?.sourcePointId).toBe('col');
    expect(colWins.point[0]).toBeCloseTo(nearColumn[0], 9);
  });

  it('falls back to the plain direction lock, never flipping the segment backward, when the only composable axis would need a negative reach', () => {
    const start: Pt2 = [0, 0];
    // A very short pointer travel, still within ANGLE_TOLERANCE_DEG of the 0° ladder rung.
    const raw = pointerAt(start, 0, 0.05);
    // A column candidate close enough to raw's own x to pass the tolerance gate, but on the
    // opposite side of `start` from the direction the pointer is actually pointing — solving
    // for the intersection would need to travel backward along the ray.
    const behind: Pt2 = [-0.25, 5];
    const result = resolveDrawSnap({
      raw,
      start,
      points: [{ id: 'behind', at: behind }],
      lines: [],
      pointRadius: 0.5,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('angle');
    expect(result.guides).toHaveLength(1);
    expect(result.point[0]).toBeCloseTo(raw[0], 9);
    expect(result.point[1]).toBeCloseTo(raw[1], 9);
  });
});

describe('resolveDrawSnap: grid fallback', () => {
  it('snaps a free point (no start) to the half-unit grid across a fine sweep, only when the option is on', () => {
    for (let x = -3; x <= 3; x += 0.3) {
      for (let y = -3; y <= 3; y += 0.3) {
        const raw: Pt2 = [x, y];
        const snapped = resolveDrawSnap({ raw, start: null, points: [], lines: [], pointRadius: 0, options: GRID_ONLY });
        expect(snapped.kind).toBe('grid');
        expect(snapped.point[0] * 2).toBeCloseTo(Math.round(snapped.point[0] * 2), 9);
        expect(snapped.point[1] * 2).toBeCloseTo(Math.round(snapped.point[1] * 2), 9);

        const free = resolveDrawSnap({ raw, start: null, points: [], lines: [], pointRadius: 0, options: NEITHER });
        expect(free.kind).toBe('none');
        expect(free.point).toEqual(raw);
      }
    }
  });

  /**
   * The reported bug: the grid quietly stopped working at exactly the directions a
   * schematic is made of. A line drawn at 63° landed on a grid node (no lock had fired to
   * skip the grid), while the same line drawn horizontally, vertically or at 45° ended
   * wherever the pointer happened to sit along its own ray.
   */
  it('ends a locked line on the grid, on the ray, at every ladder direction, distance and step', () => {
    const start: Pt2 = [0, 0];
    for (const step of [0.25, 0.5, 2]) {
      for (let angle = 0; angle < 360; angle += ANGLE_STEP_DEG) {
        for (const length of [1.3, 2.7, 3.13, 5.05, 7.77]) {
          // A drag shorter than the ray's own grid period has no crossing in front of the
          // start to land on; its own rule, and its own test, follow this one.
          if (length < step * 1.5) continue;
          const raw = pointerAt(start, angle, length);
          const result = resolveDrawSnap({
            raw,
            start,
            points: [],
            lines: [],
            pointRadius: 0,
            options: { anchor: true, grid: true, gridStep: step },
          });
          const where = `${angle}° · ${length} · шаг ${step}`;
          expect(result.kind, where).toBe('angle');
          // On the grid: the start is a grid node and every ladder direction crosses the
          // grid, so both coordinates land on it — not merely one of them.
          expect(result.point[0] / step, where).toBeCloseTo(Math.round(result.point[0] / step), 9);
          expect(result.point[1] / step, where).toBeCloseTo(Math.round(result.point[1] / step), 9);
          // Still on the ray, and still in front of the start rather than behind it.
          const rad = (angle * Math.PI) / 180;
          const reach = result.point[0] * Math.cos(rad) + result.point[1] * Math.sin(rad);
          expect(reach, where).toBeGreaterThan(0);
          expect(distanceBetween(result.point, pointerAt(start, angle, reach)), where).toBeLessThan(1e-9);
          // And no further from the length the pointer asked for than the grid itself is coarse.
          expect(Math.abs(reach - length), where).toBeLessThanOrEqual(step * 0.7072);
        }
      }
    }
  });

  it('keeps the pointer’s own length when the only grid crossing along the ray is the start itself', () => {
    // Half a cell of a coarse grid: rounding the length down would put the free end back on
    // the start point, which finishes the polyline instead of drawing a short segment.
    const start: Pt2 = [0, 0];
    const raw = pointerAt(start, 45, 1.3);
    const result = resolveDrawSnap({
      raw,
      start,
      points: [],
      lines: [],
      pointRadius: 0,
      options: { anchor: true, grid: true, gridStep: 2 },
    });
    expect(result.kind).toBe('angle');
    expect(result.point[0]).toBeCloseTo(raw[0], 9);
    expect(result.point[1]).toBeCloseTo(raw[1], 9);
  });

  it('leaves the locked length exactly where the pointer put it while the grid is off', () => {
    const start: Pt2 = [0, 0];
    const result = resolveDrawSnap({
      raw: pointerAt(start, 90, 3.13),
      start,
      points: [],
      lines: [],
      pointRadius: 0,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('angle');
    expect(result.point[1]).toBeCloseTo(3.13, 9);
  });

  it('never moves a placement that two locks have already fully determined', () => {
    // A ladder direction crossing an alignment axis: the crossing is the whole answer, and
    // the grid has no freedom left to claim without breaking one of the two locks.
    const start: Pt2 = [0, 0];
    const other: Pt2 = [3.13, 4.27];
    const result = resolveDrawSnap({
      raw: pointerAt(start, 45, 4.5),
      start,
      points: [{ id: 'o', at: other }],
      lines: [],
      pointRadius: 0.3,
      options: { anchor: true, grid: true },
    });
    expect(result.kind).toBe('angle');
    expect(result.guides).toHaveLength(2);
    expect(result.point[0]).toBeCloseTo(3.13, 9);
    expect(result.point[1]).toBeCloseTo(3.13, 9);
  });
});

describe('resolveDrawSnap: landing on a drawn line', () => {
  /** Perpendicular distance from `p` to the infinite line through `a` and `b`. */
  function offLine(p: Pt2, a: Pt2, b: Pt2): number {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    return Math.abs(((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / length);
  }

  /** `raw` offset perpendicularly from the point `t` of the way along `a`→`b`. */
  function besideLine(a: Pt2, b: Pt2, t: number, off: number): Pt2 {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    return [a[0] + dx * t - (dy / length) * off, a[1] + dy * t + (dx / length) * off];
  }

  it('puts the point exactly on a slanted line at every slope, wherever along it the pointer is, with the anchors off', () => {
    // The reported bug: only a horizontal or a vertical line ever caught a point, and then
    // only because a row/column alignment through its own endpoint happened to run along it.
    const a: Pt2 = [-2, -1];
    for (const angleDeg of [0, 17, 33, 45, 62, 90, 118, 151]) {
      const b = pointerAt(a, angleDeg, 6);
      for (const t of [0.05, 0.25, 0.5, 0.8, 0.95]) {
        for (const off of [-0.2, -0.05, 0, 0.05, 0.2]) {
          const raw = besideLine(a, b, t, off);
          const result = resolveDrawSnap({
            raw,
            start: null,
            points: [],
            lines: [{ id: 'l1', a, b }],
            pointRadius: 0.3,
            options: NEITHER,
          });
          expect(result.kind).toBe('on-line');
          expect(offLine(result.point, a, b)).toBeLessThan(1e-9);
          // Straight onto the line, not slid along it: the foot of the perpendicular.
          expect(distanceBetween(result.point, raw)).toBeCloseTo(Math.abs(off), 9);
          expect(result.guides?.[0]?.sourceLineId).toBe('l1');
        }
      }
    }
  });

  it('lets go of the line just outside the pick radius, at a sweep of radii', () => {
    const a: Pt2 = [0, 0];
    const b: Pt2 = [4, 2];
    for (const radius of [0.1, 0.25, 0.5, 1]) {
      const inside = resolveDrawSnap({
        raw: besideLine(a, b, 0.5, radius - 1e-6),
        start: null,
        points: [],
        lines: [{ id: 'l1', a, b }],
        pointRadius: radius,
        options: NEITHER,
      });
      expect(inside.kind).toBe('on-line');
      const outside = resolveDrawSnap({
        raw: besideLine(a, b, 0.5, radius + 1e-3),
        start: null,
        points: [],
        lines: [{ id: 'l1', a, b }],
        pointRadius: radius,
        options: NEITHER,
      });
      expect(outside.kind).toBe('none');
    }
  });

  it('never catches on the continuation past either end of the segment', () => {
    const a: Pt2 = [0, 0];
    const b: Pt2 = [4, 2];
    for (const t of [-0.6, -0.2, -0.05, 1.05, 1.2, 1.6]) {
      const raw = besideLine(a, b, t, 0);
      const result = resolveDrawSnap({
        raw,
        start: null,
        points: [],
        lines: [{ id: 'l1', a, b }],
        pointRadius: 0.3,
        options: NEITHER,
      });
      // Just off the end, the endpoint itself is within the radius and wins as a point;
      // further out, nothing catches at all. Neither is ever `'on-line'`.
      expect(result.kind).not.toBe('on-line');
    }
  });

  it('beats the grid: a point aimed at a line lands on the line, not on the nearest grid node', () => {
    const a: Pt2 = [0, 0];
    const b: Pt2 = [4, 2];
    const raw = besideLine(a, b, 0.37, 0.04);
    const result = resolveDrawSnap({
      raw,
      start: null,
      points: [],
      lines: [{ id: 'l1', a, b }],
      pointRadius: 0.3,
      options: GRID_ONLY,
    });
    expect(result.kind).toBe('on-line');
    expect(offLine(result.point, a, b)).toBeLessThan(1e-9);
  });

  it('slides along the line onto the grid, at a sweep of slopes and places along it', () => {
    for (const b of [
      [4, 2],
      [3, 3],
      [5, 1],
      [1, 4],
      [4, -3],
    ] as Pt2[]) {
      for (const t of [0.25, 0.4, 0.55, 0.7]) {
        const a: Pt2 = [0, 0];
        const raw = besideLine(a, b, t, 0.05);
        const result = resolveDrawSnap({
          raw,
          start: null,
          points: [],
          lines: [{ id: 'l1', a, b }],
          pointRadius: 0.3,
          options: GRID_ONLY,
        });
        const where = `${JSON.stringify(b)} · ${t}`;
        expect(result.kind, where).toBe('on-line');
        // Still exactly on the line — the grid claimed the freedom along it, nothing else.
        expect(offLine(result.point, a, b), where).toBeLessThan(1e-9);
        // And on the grid: a slanted line meets one family of grid lines at a time, so the
        // promise it can keep is that one coordinate is a whole step.
        const residual = Math.min(
          Math.abs(result.point[0] * 2 - Math.round(result.point[0] * 2)),
          Math.abs(result.point[1] * 2 - Math.round(result.point[1] * 2)),
        );
        expect(residual, where).toBeLessThan(1e-9);
      }
    }
  });

  it('never slides onto the start of the line in progress, which would finish the polyline', () => {
    // The start is on the line *and* on a grid crossing of it — exactly what this feature
    // produces when a point is placed on a line with the grid on. A tap a little further
    // along, too far out for the pick radius to read as that point, must not be pulled back
    // onto it: `SketchPanel` would dispatch the start's own id, and tapping the start ends
    // the chain instead of drawing a segment.
    const a: Pt2 = [0, 0];
    const b: Pt2 = [6, 0];
    const start: Pt2 = [2, 0];
    // Outside both regions that would read the pointer as the start point itself — wider
    // than its grid cell (0.32 > half a step) and further than the pick radius
    // (hypot(0.2, 0.32) ≈ 0.377 > 0.35) — but still on the stroke, and within half a step
    // along it, which is exactly where the slide would reach back to the start.
    const raw: Pt2 = [2.2, 0.32];
    const result = resolveDrawSnap({
      raw,
      start,
      points: [{ id: 'p', at: start }],
      lines: [{ id: 'l1', a, b }],
      pointRadius: 0.35,
      options: { anchor: false, grid: true },
    });
    expect(result.kind).toBe('on-line');
    expect(result.pointId).toBeUndefined();
    expect(result.point[0]).toBeCloseTo(2.2, 9);
    expect(result.point[1]).toBeCloseTo(0, 9);

    // With no line in progress the same tap is free to land on the crossing as usual.
    const standalone = resolveDrawSnap({
      raw,
      start: null,
      points: [],
      lines: [{ id: 'l1', a, b }],
      pointRadius: 0.35,
      options: { anchor: false, grid: true },
    });
    expect(standalone.point[0]).toBeCloseTo(2, 9);
  });

  it('keeps the plain foot when the grid crossing would fall past the end of the line', () => {
    const a: Pt2 = [0, 0];
    const b: Pt2 = [3.4, 0];
    const raw: Pt2 = [3.38, 0.05];
    const result = resolveDrawSnap({
      raw,
      start: null,
      points: [],
      lines: [{ id: 'l1', a, b }],
      pointRadius: 0.3,
      options: GRID_ONLY,
    });
    expect(result.kind).toBe('on-line');
    // 3.5 is the nearest grid line, and it is off the end of the segment: the foot stands.
    expect(result.point[0]).toBeCloseTo(3.38, 9);
    expect(result.point[1]).toBeCloseTo(0, 9);
  });

  it('leaves the crossing of two drawn lines exactly where they cross, grid or no grid', () => {
    const first = { id: 'l1', a: [0, 0] as Pt2, b: [4.13, 4.13] as Pt2 };
    const second = { id: 'l2', a: [0, 4.13] as Pt2, b: [4.13, 0] as Pt2 };
    const result = resolveDrawSnap({
      raw: [2.1, 2.02],
      start: null,
      points: [],
      lines: [first, second],
      pointRadius: 0.3,
      options: GRID_ONLY,
    });
    expect(result.kind).toBe('on-line');
    expect(result.point[0]).toBeCloseTo(2.065, 9);
    expect(result.point[1]).toBeCloseTo(2.065, 9);
  });

  it('loses to an existing point sitting on the same line', () => {
    const a: Pt2 = [0, 0];
    const b: Pt2 = [4, 2];
    const on: Pt2 = [2, 1];
    const result = resolveDrawSnap({
      raw: [2.02, 1.01],
      start: null,
      points: [{ id: 'p1', at: on }],
      lines: [{ id: 'l1', a, b }],
      pointRadius: 0.3,
      options: NEITHER,
    });
    expect(result.kind).toBe('point');
    expect(result.point).toEqual(on);
  });

  it('resolves to the crossing of two drawn lines when the pointer is near both', () => {
    const one = { id: 'l1', a: [-3, -3] as Pt2, b: [3, 3] as Pt2 };
    const two = { id: 'l2', a: [-3, 3] as Pt2, b: [3, -3] as Pt2 };
    const result = resolveDrawSnap({
      raw: [0.06, -0.04],
      start: null,
      points: [],
      lines: [one, two],
      pointRadius: 0.3,
      options: NEITHER,
    });
    expect(result.kind).toBe('on-line');
    expect(result.point[0]).toBeCloseTo(0, 9);
    expect(result.point[1]).toBeCloseTo(0, 9);
    expect(result.guides?.map((guide) => guide.sourceLineId).sort()).toEqual(['l1', 'l2']);
  });

  it('does not cross two near-parallel lines into a far-off point, resolving onto the nearer one instead', () => {
    const one = { id: 'l1', a: [-5, 0] as Pt2, b: [5, 0] as Pt2 };
    // 4° apart: well inside MIN_COMPOSE_ANGLE_DEG, so their crossing is numerical noise.
    const two = { id: 'l2', a: [-5, -0.1] as Pt2, b: [5, 0.6] as Pt2 };
    const result = resolveDrawSnap({
      raw: [0, 0.02],
      start: null,
      points: [],
      lines: [one, two],
      pointRadius: 0.3,
      options: NEITHER,
    });
    expect(result.kind).toBe('on-line');
    expect(result.guides).toHaveLength(1);
    expect(Math.abs(result.point[0])).toBeLessThan(1);
  });

  it('crosses a drawn line with a point alignment when the pointer is near both', () => {
    const line = { id: 'l1', a: [0, -4] as Pt2, b: [0, 4] as Pt2 }; // the column x = 0
    const other: Pt2 = [6, 2]; // offers the row y = 2
    const result = resolveDrawSnap({
      raw: [0.05, 2.04],
      start: null,
      points: [{ id: 'other', at: other }],
      lines: [line],
      pointRadius: 0.3,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('on-line');
    expect(result.point[0]).toBeCloseTo(0, 9);
    expect(result.point[1]).toBeCloseTo(2, 9);
    expect(result.guides?.some((guide) => guide.sourceLineId === 'l1')).toBe(true);
    expect(result.guides?.some((guide) => guide.sourcePointId === 'other')).toBe(true);
  });

  it('ends a line drawn at a locked angle exactly where the ray meets another line', () => {
    const start: Pt2 = [0, 0];
    const crossing = { id: 'l1', a: [3, -2] as Pt2, b: [3, 6] as Pt2 }; // the column x = 3
    // A hair off dead-horizontal: the 0° rung locks, and the ray meets the column at (3, 0).
    const raw: Pt2 = [2.97, 0.06];
    const result = resolveDrawSnap({
      raw,
      start,
      points: [],
      lines: [crossing],
      pointRadius: 0.3,
      options: ANCHOR_ONLY,
    });
    expect(result.kind).toBe('angle');
    expect(result.point[0]).toBeCloseTo(3, 9);
    expect(result.point[1]).toBeCloseTo(0, 9);
    expect(result.guides).toHaveLength(2);
    expect(result.guides?.some((guide) => guide.sourceLineId === 'l1')).toBe(true);
  });

  it('ignores a degenerate zero-length line as a place to land', () => {
    const result = resolveDrawSnap({
      raw: [1, 1],
      start: null,
      points: [],
      lines: [{ id: 'l1', a: [1, 1], b: [1, 1] }],
      pointRadius: 0.5,
      options: NEITHER,
    });
    expect(result.kind).toBe('none');
  });
});

describe('resolveDrawSnap: grid step', () => {
  it('rounds to whatever step the visible grid is drawn at, not to a fixed one', () => {
    for (const step of [0.125, 0.25, 0.5, 1, 2, 4]) {
      const result = resolveDrawSnap({
        raw: [3.3, -1.7],
        start: null,
        points: [],
        lines: [],
        pointRadius: 0.2,
        options: { anchor: false, grid: true, gridStep: step },
      });
      expect(result.kind).toBe('grid');
      expect(result.point[0] / step).toBeCloseTo(Math.round(result.point[0] / step), 9);
      expect(result.point[1] / step).toBeCloseTo(Math.round(result.point[1] / step), 9);
      expect(distanceBetween(result.point, [3.3, -1.7])).toBeLessThanOrEqual(step * Math.SQRT1_2 + 1e-9);
    }
  });
});

describe('resolveDrawSnap: the grid landing on a point that is already there', () => {
  it('resolves to the existing point rather than a twin on top of it, at every step', () => {
    for (const step of [0.5, 1, 2]) {
      const on: Pt2 = [2 * step, -step];
      // Far enough from the point to miss the pick radius, but rounded onto it all the same:
      // a coarse grid pulls further than `pointRadius`, which is what made the twin.
      const raw: Pt2 = [on[0] + step * 0.4, on[1] - step * 0.4];
      const result = resolveDrawSnap({
        raw,
        start: null,
        points: [{ id: 'p1', at: on }],
        lines: [],
        pointRadius: step * 0.1,
        options: { anchor: false, grid: true, gridStep: step },
      });
      expect(result.kind).toBe('point');
      expect(result.pointId).toBe('p1');
      expect(result.point).toEqual(on);
    }
  });

  it('still reports a plain grid landing when no point is on that node', () => {
    const result = resolveDrawSnap({
      raw: [0.4, 0.4],
      start: null,
      points: [{ id: 'p1', at: [3, 3] }],
      lines: [],
      pointRadius: 0.05,
      options: { anchor: false, grid: true, gridStep: 0.5 },
    });
    expect(result.kind).toBe('grid');
    expect(result.point).toEqual([0.5, 0.5]);
  });
});

describe('resolveDrawSnap: a point owns its grid cell', () => {
  it('reuses a point the grid would have rounded onto anyway, even beyond the pick radius', () => {
    const on: Pt2 = [2, -1];
    for (const step of [0.5, 1, 2]) {
      // Just inside the cell on both axes, but comfortably outside a pick radius a tenth
      // its size: the tap a teacher makes at the spot they clicked to place the point.
      const raw: Pt2 = [on[0] + step * 0.49, on[1] - step * 0.49];
      const result = resolveDrawSnap({
        raw,
        start: null,
        points: [{ id: 'p1', at: on }],
        lines: [],
        pointRadius: step * 0.1,
        options: { anchor: false, grid: true, gridStep: step },
      });
      expect(result.kind).toBe('point');
      expect(result.pointId).toBe('p1');
    }
  });

  it('lets go just outside the cell, landing on the neighbouring grid node instead', () => {
    const step = 1;
    const on: Pt2 = [2, -1];
    const result = resolveDrawSnap({
      raw: [on[0] + step * 0.6, on[1]],
      start: null,
      points: [{ id: 'p1', at: on }],
      lines: [],
      pointRadius: step * 0.1,
      options: { anchor: false, grid: true, gridStep: step },
    });
    expect(result.kind).toBe('grid');
    expect(result.point).toEqual([3, -1]);
  });

  it('claims no cell at all while the grid is off', () => {
    const result = resolveDrawSnap({
      raw: [2.4, -1],
      start: null,
      points: [{ id: 'p1', at: [2, -1] }],
      lines: [],
      pointRadius: 0.1,
      options: { anchor: false, grid: false, gridStep: 1 },
    });
    expect(result.kind).toBe('none');
  });
});
