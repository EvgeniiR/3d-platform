import { describe, expect, it } from 'vitest';
import { emptySketch } from '../../model/sketch';
import type { SketchCircle } from '../../model/types';
import {
  ellipseClosestPoint,
  ellipseEllipseIntersections,
  ellipseOutlineDistance,
  ellipseOutlineIntersectsRect,
  expandedSketchRect,
  lineEllipseIntersections,
  lineDisplayEnds,
  polylineIntersectsRect,
  rotatedEllipseBounds,
  segmentIntersectsRect,
  sketchBlobLabelAnchor,
  sketchDisplayBounds,
  sketchLineRelationPaths,
  sketchLineRelationPolylines,
  sketchPlacedTextBounds,
  sketchRectsIntersect,
  SKETCH_TEXT_EM_PER_CODE_POINT,
  sketchTextBounds,
  sketchVisibleLineSegments,
  smoothClosedIntersectsRect,
  smoothOpenIntersectsRect,
} from './sketchGeometry';
import { smoothClosedPoints } from './sketchCloud';
import { smoothOpenPoints } from './sketchStroke';

function ellipseResidual(point: readonly [number, number], circle: SketchCircle): number {
  const rotation = -((circle.rotation ?? 0) * Math.PI) / 180;
  const dx = point[0] - circle.cx;
  const dy = point[1] - circle.cy;
  const x = (dx * Math.cos(rotation) - dy * Math.sin(rotation)) / circle.rx;
  const y = (dx * Math.sin(rotation) + dy * Math.cos(rotation)) / circle.ry;
  return x * x + y * y - 1;
}

describe('sketch display geometry', () => {
  it('uses the same finite continuation for rays and infinite lines', () => {
    expect(lineDisplayEnds([0, 0], [2, 0], 'ray')).toEqual([
      [0, 0],
      [3.8, 0],
    ]);
    const [lineStart, lineEnd] = lineDisplayEnds([0, 0], [2, 0], 'line');
    expect(lineStart[0]).toBeCloseTo(-1.8, 9);
    expect(lineStart[1]).toBe(0);
    expect(lineEnd).toEqual([3.8, 0]);
    expect(lineDisplayEnds([0, 0], [2, 0], 'vector')).toEqual([
      [0, 0],
      [2, 0],
    ]);
  });

  it('bounds a rotated ellipse by its true axis-aligned extrema', () => {
    const bounds = rotatedEllipseBounds({ cx: 2, cy: -1, rx: 4, ry: 1, rotation: 45 });
    expect(bounds.minX).toBeCloseTo(2 - Math.sqrt(8.5), 9);
    expect(bounds.maxX).toBeCloseTo(2 + Math.sqrt(8.5), 9);
    expect(bounds.minY).toBeCloseTo(-1 - Math.sqrt(8.5), 9);
    expect(bounds.maxY).toBeCloseTo(-1 + Math.sqrt(8.5), 9);
  });

  it('includes visible line continuations and rotated ellipses in fit bounds', () => {
    const sketch = {
      ...emptySketch(),
      points: [
        { id: 'a', name: 'A', x: 0, y: 0 },
        { id: 'b', name: 'B', x: 2, y: 0 },
      ],
      lines: [{ id: 'l', a: 'a', b: 'b', kind: 'line' as const, dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const }],
      circles: [{ id: 'c', cx: 10, cy: 0, rx: 4, ry: 1, rotation: 45, style: 'solid' as const }],
    };
    const bounds = sketchDisplayBounds(sketch)!;
    expect(bounds.minX).toBeCloseTo(-1.8 - 0.6 * 0.12, 9);
    // Fit bounds include the ellipse ink, not only its mathematical centreline.
    expect(bounds.maxX).toBeCloseTo(10 + Math.sqrt(8.5) + 0.6 * 0.12, 9);
  });

  it('includes captions, angle labels and arrowhead ink in fit bounds', () => {
    const base = {
      ...emptySketch(),
      points: [
        { id: 'v', name: 'V', x: 0, y: 0 },
        { id: 'a', name: 'A', x: 2, y: 0 },
        { id: 'b', name: 'B', x: 0, y: 2 },
      ],
      lines: [{ id: 'l', a: 'v', b: 'a', kind: 'vector' as const, dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const }],
      strokes: [
        {
          id: 's',
          path: [
            [0, -2],
            [2, -2],
          ] as [number, number][],
          dashed: false,
          arrow: true,
        },
      ],
    };
    const plain = sketchDisplayBounds(base)!;
    const annotated = sketchDisplayBounds({
      ...base,
      lines: [{ ...base.lines[0], caption: 'a very long segment caption' }],
      angles: [{ id: 'angle', vertex: 'v', a: 'a', b: 'b', label: 'a very long angle label', arcs: 3, square: false }],
    })!;
    expect(plain.minY).toBeLessThan(-2.3); // the stroke arrow extends beyond its centreline
    expect(annotated.maxX).toBeGreaterThan(plain.maxX + 2);
    expect(annotated.minX).toBeLessThan(plain.minX - 2);
  });

  it('uses the same conservative text rectangles for distant hit and marquee targets', () => {
    const bounds = sketchTextBounds([2, 3], 'very long visible caption', 0.54, 'middle');
    expect(bounds.minX).toBeLessThan(-2);
    expect(bounds.maxX).toBeGreaterThan(6);
    expect(
      sketchRectsIntersect(bounds, {
        minX: bounds.maxX - 0.02,
        minY: 2.7,
        maxX: bounds.maxX + 0.02,
        maxY: 3.1,
      }),
    ).toBe(true);
    const padded = expandedSketchRect(bounds, 0.3);
    expect(padded.minX).toBeCloseTo(bounds.minX - 0.3, 12);
    expect(padded.maxY).toBeCloseTo(bounds.maxY + 0.3, 12);
  });

  it('treats trim-empty owned labels as absent and bounds wide Unicode glyphs conservatively', () => {
    expect(sketchPlacedTextBounds([50, 50], '   ', 1, 'middle', { offset: [100, 100] })).toBeNull();
    for (const text of ['WWWWWWWW', 'ШШШШШШШШ', 'ЩЩЩЩЩЩЩЩ', 'ЖЖЖЖЖЖЖЖ', '👩‍🏫👩‍🏫']) {
      const bounds = sketchPlacedTextBounds([0, 0], text, 1, 'middle', undefined)!;
      expect(bounds.maxX - bounds.minX).toBeGreaterThanOrEqual(Array.from(text).length * SKETCH_TEXT_EM_PER_CODE_POINT);
      expect(
        sketchRectsIntersect(bounds, {
          minX: bounds.maxX - 0.01,
          minY: -0.1,
          maxX: bounds.maxX + 0.01,
          maxY: 0.1,
        }),
      ).toBe(true);
    }
  });

  it('shares every relation glyph with marquee and exact fit geometry', () => {
    const line = {
      id: 'line',
      a: 'a',
      b: 'b',
      dashed: false,
      equalMarks: 2 as const,
      parallelMarks: 2 as const,
      perpendicularTo: { blobId: 'plane', at: 'a' as const },
    };
    const paths = sketchLineRelationPaths([0, 0], [10, 0], line, true);
    expect(paths.equal).toHaveLength(2);
    expect(paths.parallel).toHaveLength(2);
    expect(paths.perpendicular).toHaveLength(3);
    const polylines = sketchLineRelationPolylines(paths);
    const tips = polylines.map((path) => path[Math.floor(path.length / 2)]);
    for (const tip of tips) {
      const narrow = { minX: tip[0] - 0.005, minY: tip[1] - 0.005, maxX: tip[0] + 0.005, maxY: tip[1] + 0.005 };
      expect(polylines.some((path) => polylineIntersectsRect(path, narrow))).toBe(true);
    }
    const sketch = {
      ...emptySketch(),
      points: [
        { id: 'a', name: 'A', x: 0, y: 0 },
        { id: 'b', name: 'B', x: 10, y: 0 },
      ],
      lines: [line],
      blobs: [
        {
          id: 'plane',
          label: '',
          path: [
            [-1, -1],
            [1, -1],
            [1, 1],
          ] as [number, number][],
        },
      ],
    };
    const bounds = sketchDisplayBounds(sketch)!;
    for (const path of polylines)
      for (const [x, y] of path) {
        expect(x).toBeGreaterThanOrEqual(bounds.minX);
        expect(x).toBeLessThanOrEqual(bounds.maxX);
        expect(y).toBeGreaterThanOrEqual(bounds.minY);
        expect(y).toBeLessThanOrEqual(bounds.maxY);
      }
  });

  it('bounds the actual plane-label anchor after repeated line avoidance and ray extension', () => {
    const points = [
      { id: 'a0', name: 'A', x: -3, y: 0 },
      { id: 'b0', name: 'B', x: 3, y: 0 },
      { id: 'a1', name: 'C', x: -3, y: 0.45 },
      { id: 'b1', name: 'D', x: 3, y: 0.45 },
      { id: 'a2', name: 'E', x: -3, y: 0.9 },
      { id: 'b2', name: 'F', x: 3, y: 0.9 },
      { id: 'ra', name: 'G', x: -4, y: -0.45 },
      { id: 'rb', name: 'H', x: -2, y: -0.45 },
    ];
    const lines = [
      { id: 'l0', a: 'a0', b: 'b0', dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const },
      { id: 'l1', a: 'a1', b: 'b1', dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const },
      { id: 'l2', a: 'a2', b: 'b2', dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const },
      { id: 'ray', a: 'ra', b: 'rb', kind: 'ray' as const, dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const },
    ];
    const blob = {
      id: 'plane',
      label: 'α-long',
      path: [
        [-2, -2],
        [2, -2],
        [2, 2],
        [-2, 2],
      ] as [number, number][],
    };
    const sketch = { ...emptySketch(), points, lines, blobs: [blob] };
    const visible = sketchVisibleLineSegments(sketch);
    expect(visible.at(-1)?.b[0]).toBeGreaterThan(-1); // the ray's rendered continuation reaches the cloud
    const anchor = sketchBlobLabelAnchor(blob.path, visible, 0.6 * 0.9);
    expect(anchor).not.toEqual([0, 0]);
    const label = sketchTextBounds(anchor, blob.label, 0.6 * 1.5, 'middle');
    const bounds = sketchDisplayBounds(sketch)!;
    expect(bounds.minX).toBeLessThanOrEqual(label.minX);
    expect(bounds.minY).toBeLessThanOrEqual(label.minY);
    expect(bounds.maxX).toBeGreaterThanOrEqual(label.maxX);
    expect(bounds.maxY).toBeGreaterThanOrEqual(label.maxY);
  });

  it('measures the exact tessellated stroke that the artwork renders', () => {
    const path: [number, number][] = [
      [0, 0],
      [1, 3],
      [2, -1],
      [4, 2],
    ];
    const visible = smoothOpenPoints(path);
    const bounds = sketchDisplayBounds({
      ...emptySketch(),
      strokes: [{ id: 'stroke', path, dashed: false }],
    })!;
    expect(bounds.minX).toBeCloseTo(Math.min(...visible.map((point) => point[0])), 12);
    expect(bounds.minY).toBeCloseTo(Math.min(...visible.map((point) => point[1])), 12);
    expect(bounds.maxX).toBeCloseTo(Math.max(...visible.map((point) => point[0])), 12);
    expect(bounds.maxY).toBeCloseTo(Math.max(...visible.map((point) => point[1])), 12);
  });
});

describe('precise marquee intersections', () => {
  it('rejects a diagonal segment whose bounding box alone overlaps the rectangle', () => {
    expect(segmentIntersectsRect([0, 0], [10, 10], { minX: 0, minY: 8, maxX: 2, maxY: 10 })).toBe(false);
    expect(segmentIntersectsRect([0, 0], [10, 10], { minX: 4, minY: 4, maxX: 6, maxY: 6 })).toBe(true);
  });

  it('selects the same tessellated cloud and stroke pieces that SVG renders', () => {
    const stroke: [number, number][] = [
      [0, 0],
      [1, 3],
      [2, -1],
      [4, 2],
    ];
    const visibleStroke = smoothOpenPoints(stroke);
    const strokePoint = visibleStroke.find((point) => {
      const rect = { minX: point[0] - 0.005, minY: point[1] - 0.005, maxX: point[0] + 0.005, maxY: point[1] + 0.005 };
      return !polylineIntersectsRect(stroke, rect);
    });
    expect(strokePoint).toBeDefined();
    const strokeRect = {
      minX: strokePoint![0] - 0.005,
      minY: strokePoint![1] - 0.005,
      maxX: strokePoint![0] + 0.005,
      maxY: strokePoint![1] + 0.005,
    };
    expect(polylineIntersectsRect(stroke, strokeRect)).toBe(false);
    expect(smoothOpenIntersectsRect(stroke, strokeRect)).toBe(true);

    const cloud: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 2],
    ];
    const visibleCloud = smoothClosedPoints(cloud);
    const cloudPoint = visibleCloud.find((point) => {
      const rect = { minX: point[0] - 0.005, minY: point[1] - 0.005, maxX: point[0] + 0.005, maxY: point[1] + 0.005 };
      return !polylineIntersectsRect([...cloud, cloud[0]], rect);
    });
    expect(cloudPoint).toBeDefined();
    const cloudRect = {
      minX: cloudPoint![0] - 0.005,
      minY: cloudPoint![1] - 0.005,
      maxX: cloudPoint![0] + 0.005,
      maxY: cloudPoint![1] + 0.005,
    };
    expect(smoothClosedIntersectsRect(cloud, cloudRect)).toBe(true);
  });

  it('selects an ellipse outline but not a rectangle lying wholly inside its empty middle', () => {
    const circle: SketchCircle = { id: 'c', cx: 0, cy: 0, rx: 5, ry: 3, rotation: 30, style: 'solid' };
    expect(ellipseOutlineIntersectsRect(circle, { minX: -0.2, minY: -0.2, maxX: 0.2, maxY: 0.2 })).toBe(false);
    expect(ellipseOutlineIntersectsRect(circle, { minX: 3.5, minY: -1, maxX: 5, maxY: 1 })).toBe(true);
    expect(ellipseOutlineIntersectsRect(circle, { minX: -8, minY: -8, maxX: 8, maxY: 8 })).toBe(true);
  });

  it('computes outline distance across rotations and sampled ellipse angles', () => {
    for (let rotation = 0; rotation < 360; rotation += 30) {
      const circle: SketchCircle = { id: 'c', cx: 2, cy: -1, rx: 4, ry: 1.5, rotation, style: 'solid' };
      const radians = (rotation * Math.PI) / 180;
      for (let angle = 0; angle < 360; angle += 15) {
        const local = [4 * Math.cos((angle * Math.PI) / 180), 1.5 * Math.sin((angle * Math.PI) / 180)] as const;
        const point: [number, number] = [
          2 + local[0] * Math.cos(radians) - local[1] * Math.sin(radians),
          -1 + local[0] * Math.sin(radians) + local[1] * Math.cos(radians),
        ];
        expect(ellipseOutlineDistance(point, circle), `rotation=${rotation}, angle=${angle}, point=${point.join(',')}`).toBeLessThan(1e-7);
      }
    }
  });

  it('chooses the global nearest ellipse point for difficult inside, outside and rotated queries', () => {
    const cases: { circle: SketchCircle; point: [number, number] }[] = [
      { circle: { id: 'thin', cx: 0, cy: 0, rx: 10, ry: 1, style: 'solid' }, point: [1.2, 0.05] },
      { circle: { id: 'outside', cx: 0, cy: 0, rx: 3, ry: 1, style: 'solid' }, point: [8, 3] },
      { circle: { id: 'rotated', cx: 2, cy: -3, rx: 7, ry: 0.8, rotation: 37, style: 'solid' }, point: [2.2, -2.7] },
    ];
    for (const { circle, point } of cases) {
      const nearest = ellipseClosestPoint(point, circle);
      const distance = Math.hypot(nearest[0] - point[0], nearest[1] - point[1]);
      let sampled = Infinity;
      for (let step = 0; step < 100_000; step += 1) {
        const angle = (step / 100_000) * Math.PI * 2;
        const rotation = ((circle.rotation ?? 0) * Math.PI) / 180;
        const x = circle.rx * Math.cos(angle);
        const y = circle.ry * Math.sin(angle);
        const candidate: [number, number] = [
          circle.cx + x * Math.cos(rotation) - y * Math.sin(rotation),
          circle.cy + x * Math.sin(rotation) + y * Math.cos(rotation),
        ];
        sampled = Math.min(sampled, Math.hypot(candidate[0] - point[0], candidate[1] - point[1]));
      }
      expect(Math.abs(ellipseResidual(nearest, circle))).toBeLessThan(1e-8);
      expect(distance).toBeLessThanOrEqual(sampled + 1e-7);
    }
    const pathological = ellipseClosestPoint([1.2, 0.05], cases[0].circle);
    expect(Math.hypot(pathological[0] - 1.2, pathological[1] - 0.05)).toBeLessThan(0.95);
  });

  it('intersects visible segments with rotated and very thin ellipses, including tangency', () => {
    const rotated: SketchCircle = { id: 'e', cx: 0, cy: 0, rx: 4, ry: 1, rotation: 90, style: 'solid' };
    expect(
      lineEllipseIntersections([-3, 0], [3, 0], rotated)
        .map((point) => point[0])
        .sort((a, b) => a - b),
    ).toEqual([-1, 1]);
    const tangent = lineEllipseIntersections([-2, 4], [2, 4], rotated);
    expect(tangent).toHaveLength(1);
    expect(tangent[0][0]).toBeCloseTo(0, 8);
    expect(tangent[0][1]).toBeCloseTo(4, 8);
    expect(lineEllipseIntersections([-2, 4.001], [2, 4.001], rotated)).toEqual([]);

    const thin: SketchCircle = { id: 'thin', cx: 0, cy: 0, rx: 0.001, ry: 2, rotation: 23, style: 'solid' };
    const throughCentre = lineEllipseIntersections([-3, 0], [3, 0], thin);
    expect(throughCentre).toHaveLength(2);
    for (const point of throughCentre) expect(Math.abs(ellipseResidual(point, thin))).toBeLessThan(1e-7);
  });

  it('does not promote a long-segment miss to a tangent and keeps shallow crossings', () => {
    const circle: SketchCircle = { id: 'unit', cx: 0, cy: 0, rx: 1, ry: 1, style: 'solid' };
    for (const reach of [100_000, 1_000_000]) {
      expect(lineEllipseIntersections([-reach, 1.001], [reach, 1.001], circle)).toEqual([]);
      const tangent = lineEllipseIntersections([-reach, 1], [reach, 1], circle);
      expect(tangent).toHaveLength(1);
      expect(tangent[0][0]).toBeCloseTo(0, 6);
      expect(tangent[0][1]).toBeCloseTo(1, 9);
      const shallow = lineEllipseIntersections([-reach, 0.999], [reach, 0.999], circle);
      expect(shallow).toHaveLength(2);
      for (const point of shallow) expect(Math.abs(ellipseResidual(point, circle))).toBeLessThan(1e-8);
    }

    const thin: SketchCircle = {
      id: 'translated-thin',
      cx: 1_000_000,
      cy: -2_000_000,
      rx: 0.15,
      ry: 100,
      rotation: 31,
      style: 'solid',
    };
    const radians = (31 * Math.PI) / 180;
    const tangentAt: [number, number] = [thin.cx - thin.ry * Math.sin(radians), thin.cy + thin.ry * Math.cos(radians)];
    const along: [number, number] = [Math.cos(radians), Math.sin(radians)];
    const tangent = lineEllipseIntersections(
      [tangentAt[0] - along[0] * 1_000_000, tangentAt[1] - along[1] * 1_000_000],
      [tangentAt[0] + along[0] * 1_000_000, tangentAt[1] + along[1] * 1_000_000],
      thin,
    );
    expect(tangent).toHaveLength(1);
    expect(Math.abs(ellipseResidual(tangent[0], thin))).toBeLessThan(1e-6);
  });

  it('finds rotated ellipse intersections and retains one point for a tangency', () => {
    const one: SketchCircle = { id: 'one', cx: 0, cy: 0, rx: 3, ry: 2, style: 'solid' };
    const two: SketchCircle = { id: 'two', cx: 4, cy: 0, rx: 3, ry: 2, style: 'solid' };
    const crossings = ellipseEllipseIntersections(one, two).sort((a, b) => a[1] - b[1]);
    expect(crossings).toHaveLength(2);
    for (const point of crossings) {
      expect(point[0]).toBeCloseTo(2, 7);
      expect(Math.abs(ellipseResidual(point, one))).toBeLessThan(1e-7);
      expect(Math.abs(ellipseResidual(point, two))).toBeLessThan(1e-7);
    }

    const rotated: SketchCircle = { id: 'rotated', cx: 0.4, cy: -0.2, rx: 2.7, ry: 0.7, rotation: 41, style: 'solid' };
    const rotatedCrossings = ellipseEllipseIntersections(one, rotated);
    expect(rotatedCrossings.length).toBeGreaterThanOrEqual(2);
    for (const point of rotatedCrossings) {
      expect(Math.abs(ellipseResidual(point, one))).toBeLessThan(1e-6);
      expect(Math.abs(ellipseResidual(point, rotated))).toBeLessThan(1e-6);
    }

    const tangent = ellipseEllipseIntersections(
      { cx: 0, cy: 0, rx: 2, ry: 1, rotation: 18 },
      { cx: 4 * Math.cos((18 * Math.PI) / 180), cy: 4 * Math.sin((18 * Math.PI) / 180), rx: 2, ry: 1, rotation: 18 },
    );
    expect(tangent).toHaveLength(1);
    expect(ellipseEllipseIntersections(one, one)).toEqual([]);
  });

  it('does not turn a scale-small gap beside a very thin ellipse into a tangency', () => {
    const thin: SketchCircle = { id: 'thin', cx: 0, cy: 0, rx: 0.15, ry: 100, style: 'solid' };
    const separate: SketchCircle = { id: 'small', cx: 0.30000003, cy: 0, rx: 0.15, ry: 0.15, style: 'solid' };
    expect(ellipseEllipseIntersections(thin, separate)).toEqual([]);
    expect(ellipseEllipseIntersections(separate, thin)).toEqual([]);
  });

  it('keeps separated thin ellipses separated under large translations', () => {
    for (const translate of [0, 1_000_000, 1_000_000_000_000]) {
      const thin: SketchCircle = {
        id: 'thin',
        cx: translate,
        cy: -translate,
        rx: 0.15,
        ry: 100,
        style: 'solid',
      };
      const separate: SketchCircle = {
        id: 'small',
        cx: translate + 1,
        cy: -translate,
        rx: 0.15,
        ry: 0.15,
        style: 'solid',
      };
      expect(ellipseEllipseIntersections(thin, separate), `translation ${translate}`).toEqual([]);
      expect(ellipseEllipseIntersections(separate, thin), `reverse translation ${translate}`).toEqual([]);
    }
  });

  it('conditions extreme-anisotropy validation by the local ellipse axes', () => {
    for (const translate of [0, 1_000_000, 1_000_000_000_000]) {
      const tall: SketchCircle = {
        id: 'tall',
        cx: 0,
        cy: translate,
        rx: 0.15,
        ry: 1_000_000_000_000,
        style: 'solid',
      };
      const separated: SketchCircle = {
        id: 'separated',
        cx: 1,
        cy: translate,
        rx: 0.15,
        ry: 0.15,
        style: 'solid',
      };
      const tangent: SketchCircle = {
        id: 'tangent',
        cx: 0.3,
        cy: translate,
        rx: 0.15,
        ry: 0.15,
        style: 'solid',
      };

      expect(ellipseEllipseIntersections(tall, separated), `separated at ${translate}`).toEqual([]);
      expect(ellipseEllipseIntersections(separated, tall), `reverse separated at ${translate}`).toEqual([]);
      const tangentForward = ellipseEllipseIntersections(tall, tangent);
      const tangentReverse = ellipseEllipseIntersections(tangent, tall);
      expect(tangentForward, `tangent at ${translate}`).toHaveLength(1);
      expect(tangentReverse, `reverse tangent at ${translate}`).toEqual(tangentForward);
      expect(tangentForward[0]).toEqual([0.15, translate]);
    }
  });

  it('keeps unit-circle separation, tangency and crossings symmetric under large translations', () => {
    const gap = 0.0009765625;
    for (const translate of [0, 1_000_000, 1_000_000_000_000]) {
      const left: SketchCircle = {
        id: 'left',
        cx: translate,
        cy: -translate,
        rx: 1,
        ry: 1,
        style: 'solid',
      };
      const separated: SketchCircle = {
        id: 'separated',
        cx: translate + 2 + gap,
        cy: -translate,
        rx: 1,
        ry: 1,
        style: 'solid',
      };
      const tangent: SketchCircle = {
        id: 'tangent',
        cx: translate + 2,
        cy: -translate,
        rx: 1,
        ry: 1,
        style: 'solid',
      };
      const crossing: SketchCircle = {
        id: 'crossing',
        cx: translate + 1.5,
        cy: -translate,
        rx: 1,
        ry: 1,
        style: 'solid',
      };

      expect(ellipseEllipseIntersections(left, separated), `separated at ${translate}`).toEqual([]);
      expect(ellipseEllipseIntersections(separated, left), `reverse separated at ${translate}`).toEqual([]);

      const tangentForward = ellipseEllipseIntersections(left, tangent);
      const tangentReverse = ellipseEllipseIntersections(tangent, left);
      expect(tangentForward, `tangent at ${translate}`).toHaveLength(1);
      expect(tangentReverse, `reverse tangent at ${translate}`).toEqual(tangentForward);
      expect(tangentForward[0]).toEqual([translate + 1, translate === 0 ? 0 : -translate]);

      const byY = (points: [number, number][]): [number, number][] => [...points].sort((a, b) => a[1] - b[1]);
      const crossingForward = byY(ellipseEllipseIntersections(left, crossing));
      const crossingReverse = byY(ellipseEllipseIntersections(crossing, left));
      expect(crossingForward, `crossing at ${translate}`).toHaveLength(2);
      expect(crossingReverse, `reverse crossing at ${translate}`).toEqual(crossingForward);
      const coordinateTolerance = Math.max(1e-9, Number.EPSILON * Math.max(1, translate));
      const crossingY = Math.sqrt(1 - 0.75 ** 2);
      expect(Math.abs(crossingForward[0][0] - (translate + 0.75))).toBeLessThanOrEqual(coordinateTolerance);
      expect(Math.abs(crossingForward[1][0] - (translate + 0.75))).toBeLessThanOrEqual(coordinateTolerance);
      expect(Math.abs(crossingForward[0][1] - (-translate - crossingY))).toBeLessThanOrEqual(coordinateTolerance);
      expect(Math.abs(crossingForward[1][1] - (-translate + crossingY))).toBeLessThanOrEqual(coordinateTolerance);
    }
  });
});
