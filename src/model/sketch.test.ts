import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from './figure';
import { resolveScene, sceneFromTemplate } from './scene';
import {
  addSketchAngle,
  addSketchArea,
  addSketchBlob,
  addSketchCircle,
  addSketchLabel,
  addSketchLine,
  addSketchPoint,
  addSketchStroke,
  captionSketchLine,
  canReverseSketchLine,
  canSetSketchLineKind,
  deleteSketchBlob,
  deleteSketchAngle,
  deleteSketchArea,
  deleteSketchLabel,
  deleteSketchLine,
  deleteSketchLineWithOwnedPoints,
  deleteSketchObjects,
  deleteSketchPoint,
  deleteSketchStroke,
  editSketchLabel,
  duplicateSketchObjects,
  emptySketch,
  isSketchEmpty,
  MIN_CIRCLE_RADIUS,
  moveSketchBlob,
  moveSketchCircle,
  moveSketchLabel,
  moveSketchObjects,
  moveSketchPoint,
  moveSketchStroke,
  nextSketchLabelId,
  nextSketchPointName,
  relabelSketchAngle,
  relabelSketchBlob,
  renameSketchPoint,
  reverseSketchLine,
  reverseSketchLineIssue,
  reshapeSketchBlob,
  setSketchAccent,
  setSketchAngleArcs,
  setSketchAngleSquare,
  setSketchAreaStyle,
  setSketchCircleStyle,
  setSketchLineDashed,
  setSketchLineEqualMarks,
  setSketchLineKind,
  setSketchLineKindIssue,
  setSketchLineParallelMarks,
  setSketchLineOccludedByList,
  setSketchLinePerpendicularTo,
  setSketchStrokeArrow,
  setSketchStrokeDashed,
  sketchBlobFrame,
  sketchBlobPathInFrame,
  sketchBounds,
  sketchLineMidpoint,
  sketchObjectsMoveIssue,
  sketchPointMoveIssue,
  sketchPointAt,
  transformSketchBlob,
  transformSketchCircle,
  type SketchObjectKind,
} from './sketch';
import type { Scene, Sketch } from './types';

function sketchWithNames(names: readonly string[]): Sketch {
  return { ...emptySketch(), points: names.map((name, index) => ({ id: `p${index}`, name, x: 0, y: 0 })) };
}

describe('emptySketch', () => {
  it('has nothing in any of its lists', () => {
    expect(emptySketch()).toEqual({
      points: [], lines: [], blobs: [], labels: [], strokes: [], circles: [], angles: [], areas: [],
    });
  });
});

describe('runtime numeric invariants', () => {
  it('keeps malformed primitive creators out of the model', () => {
    const sketch = emptySketch();
    expect(addSketchPoint(sketch, Number.NaN, 0).sketch).toBe(sketch);
    expect(addSketchBlob(sketch, []).sketch).toBe(sketch);
    expect(addSketchBlob(sketch, [[0, 0], [1, 0], [Number.POSITIVE_INFINITY, 1]]).sketch).toBe(sketch);
    expect(addSketchLabel(sketch, 0, Number.NEGATIVE_INFINITY).sketch).toBe(sketch);
    expect(addSketchStroke(sketch, [[0, 0], [Number.NaN, 1]])).toBeNull();
    expect(addSketchCircle(sketch, 0, 0, Number.POSITIVE_INFINITY, 1)).toBeNull();
  });

  it('keeps every non-finite direct or group move as strict identity', () => {
    const point = addSketchPoint(emptySketch(), 0, 0);
    const blob = addSketchBlob(point.sketch, [[0, 0], [2, 0], [1, 1]]);
    const label = addSketchLabel(blob.sketch, 0, 0, 'x');
    const stroke = addSketchStroke(label.sketch, [[0, 0], [1, 1]])!;
    const circle = addSketchCircle(stroke.sketch, 0, 0, 1, 1)!;
    const sketch = circle.sketch;

    expect(moveSketchPoint(sketch, point.id, Number.NaN, 0)).toBe(sketch);
    expect(moveSketchBlob(sketch, blob.id, Number.POSITIVE_INFINITY, 0)).toBe(sketch);
    expect(moveSketchLabel(sketch, label.id, 0, Number.NEGATIVE_INFINITY)).toBe(sketch);
    expect(moveSketchStroke(sketch, stroke.id, Number.NaN, 0)).toBe(sketch);
    expect(moveSketchCircle(sketch, circle.id, 0, Number.POSITIVE_INFINITY)).toBe(sketch);
    expect(moveSketchObjects(sketch, [{ kind: 'point', id: point.id }], Number.NaN, 1)).toBe(sketch);
    expect(duplicateSketchObjects(sketch, [{ kind: 'point', id: point.id }], Number.POSITIVE_INFINITY, 0).sketch)
      .toBe(sketch);
  });
});

describe('nextSketchPointName', () => {
  // Same order the app documents for a fresh label: the letters, in this order, then
  // each letter again with a «1» suffix, then «2», and so on — this is the contract, not
  // an implementation detail, so it is fine for the oracle below to state it directly.
  const LETTERS = 'ABCDEFGHKLMNPQRSTUVWXYZ'.split('');
  function candidateSequence(rounds: number): string[] {
    const seq = [...LETTERS];
    for (let round = 1; round <= rounds; round += 1) {
      for (const letter of LETTERS) seq.push(`${letter}${round}`);
    }
    return seq;
  }

  it('picks the first unused name in that sequence for every "used first k" prefix', () => {
    const sequence = candidateSequence(3);
    // Stay within the enumerated sequence: at k === sequence.length everything named
    // here is used, and the real next name (round 4) is simply outside `sequence`.
    for (let k = 0; k < sequence.length; k += 1) {
      const used = sequence.slice(0, k);
      const expected = sequence[k];
      expect(nextSketchPointName(sketchWithNames(used))).toBe(expected);
    }
  });

  it('picks the first unused name when exactly one earlier candidate is missing (a gap)', () => {
    const sequence = candidateSequence(2);
    // Only test gaps within the range the used prefix would otherwise fill solid.
    for (let gap = 0; gap < LETTERS.length * 2; gap += 1) {
      const used = sequence.slice(0, LETTERS.length * 2 + 5).filter((_, index) => index !== gap);
      expect(nextSketchPointName(sketchWithNames(used))).toBe(sequence[gap]);
    }
  });

  it('starts at «A» regardless of what names are already used elsewhere in the document', () => {
    // The sketch has its own namespace: a figure that already used A..Z (as `ScenePoint`
    // names) has no bearing on this function, because it never looks outside `Sketch`.
    expect(nextSketchPointName(emptySketch())).toBe('A');
  });

  it('falls back to P<n> once a hundred rounds of every letter are exhausted', () => {
    const sequence = candidateSequence(99);
    expect(sequence.length).toBe(LETTERS.length * 100);
    expect(nextSketchPointName(sketchWithNames(sequence))).toBe(`P${sequence.length + 1}`);
  });
});

describe('sketch points', () => {
  it('assigns the next free name and a distinct id on every add, in any add order', () => {
    let sketch = emptySketch();
    const ids = new Set<string>();
    const names: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      const before = nextSketchPointName(sketch);
      const result = addSketchPoint(sketch, i, -i);
      sketch = result.sketch;
      const point = sketch.points.find((p) => p.id === result.id);
      expect(point?.name).toBe(before);
      expect(ids.has(result.id)).toBe(false);
      ids.add(result.id);
      names.push(before);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it('honours an explicit name instead of allocating one', () => {
    const { sketch, id } = addSketchPoint(emptySketch(), 1, 2, 'φ');
    expect(sketch.points.find((p) => p.id === id)?.name).toBe('φ');
  });

  it('moves exactly the targeted point, over a grid of coordinates, leaving others untouched', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 5, 5);
    const untouched = b.sketch.points.find((p) => p.id === a.id)!;

    for (let x = -6; x <= 6; x += 1.5) {
      for (let y = -6; y <= 6; y += 1.5) {
        const moved = moveSketchPoint(b.sketch, b.id, x, y);
        const point = moved.points.find((p) => p.id === b.id);
        expect(point?.x).toBe(x);
        expect(point?.y).toBe(y);
        // The other point never moves and never changes identity.
        expect(moved.points.find((p) => p.id === a.id)).toEqual(untouched);
      }
    }
  });

  it('renames only the targeted point', () => {
    const a = addSketchPoint(emptySketch(), 0, 0, 'A');
    const b = addSketchPoint(a.sketch, 1, 1, 'B');
    const renamed = renameSketchPoint(b.sketch, a.id, 'α-vertex');
    expect(renamed.points.find((p) => p.id === a.id)?.name).toBe('α-vertex');
    expect(renamed.points.find((p) => p.id === b.id)?.name).toBe('B');
  });
});

describe('deleting a sketch point cascades to its lines', () => {
  /** A five-point sketch with every possible line already drawn (a complete graph). */
  function completeSketch(): { sketch: Sketch; ids: string[] } {
    let sketch = emptySketch();
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const result = addSketchPoint(sketch, i, i);
      sketch = result.sketch;
      ids.push(result.id);
    }
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const result = addSketchLine(sketch, ids[i], ids[j]);
        if (result) sketch = result.sketch;
      }
    }
    return { sketch, ids };
  }

  it('removes exactly the point and exactly the lines that named it, whichever point is deleted', () => {
    const { sketch, ids } = completeSketch();
    for (const target of ids) {
      const after = deleteSketchPoint(sketch, target);
      expect(after.points.some((p) => p.id === target)).toBe(false);
      expect(after.points.length).toBe(sketch.points.length - 1);
      for (const line of sketch.lines) {
        const touchedTarget = line.a === target || line.b === target;
        expect(after.lines.some((l) => l.id === line.id)).toBe(!touchedTarget);
      }
      expect(after.lines.length).toBe(sketch.lines.filter((l) => l.a !== target && l.b !== target).length);
    }
  });

  it('cascades correctly no matter the order several points are deleted in', () => {
    const { sketch, ids } = completeSketch();
    // Every rotation of the deletion order should land on the same final sketch.
    for (let rotation = 0; rotation < ids.length; rotation += 1) {
      const order = [...ids.slice(rotation), ...ids.slice(0, rotation)];
      let current = sketch;
      for (const id of order) current = deleteSketchPoint(current, id);
      expect(current.points).toEqual([]);
      expect(current.lines).toEqual([]);
    }
  });
});

describe('sketch lines', () => {
  it('refuses a line with coincident ends or an unknown point', () => {
    const { sketch, id } = addSketchPoint(emptySketch(), 0, 0);
    expect(addSketchLine(sketch, id, id)).toBeNull();
    expect(addSketchLine(sketch, id, 'ghost')).toBeNull();
  });

  it('is the same line regardless of which end is named first, and never duplicates', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 1, 1);
    const first = addSketchLine(b.sketch, a.id, b.id)!;
    const again = addSketchLine(first.sketch, b.id, a.id)!;
    expect(again.id).toBe(first.id);
    expect(again.sketch.lines.length).toBe(1);
  });

  it('starts with no dashing and no marks', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 1, 1);
    const { sketch, id } = addSketchLine(b.sketch, a.id, b.id)!;
    const line = sketch.lines.find((l) => l.id === id)!;
    expect(line).toMatchObject({ dashed: false, equalMarks: 0, parallelMarks: 0 });
  });

  it('deletes exactly the targeted line', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 1, 1);
    const { sketch, id } = addSketchLine(b.sketch, a.id, b.id)!;
    expect(deleteSketchLine(sketch, id).lines).toEqual([]);
  });

  function lineSketch(): { sketch: Sketch; id: string } {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 1, 1);
    return addSketchLine(b.sketch, a.id, b.id)!;
  }

  it('assigns dashed from either starting state, and repeats are not changes', () => {
    for (const start of [false, true]) {
      const { sketch, id } = lineSketch();
      const from = setSketchLineDashed(sketch, id, start);
      for (const target of [false, true]) {
        const next = setSketchLineDashed(from, id, target);
        expect(next.lines.find((line) => line.id === id)?.dashed).toBe(target);
        if (target === start) expect(next).toBe(from);
      }
    }
  });

  it('assigns any equal-mark count from any other, and repeats are not changes', () => {
    for (const start of [0, 1, 2, 3] as const) {
      const { sketch, id } = lineSketch();
      const from = setSketchLineEqualMarks(sketch, id, start);
      for (const target of [0, 1, 2, 3] as const) {
        const next = setSketchLineEqualMarks(from, id, target);
        expect(next.lines.find((line) => line.id === id)?.equalMarks).toBe(target);
        if (target === start) expect(next).toBe(from);
      }
    }
  });

  it('assigns any parallel-mark count from any other, and repeats are not changes', () => {
    for (const start of [0, 1, 2] as const) {
      const { sketch, id } = lineSketch();
      const from = setSketchLineParallelMarks(sketch, id, start);
      for (const target of [0, 1, 2] as const) {
        const next = setSketchLineParallelMarks(from, id, target);
        expect(next.lines.find((line) => line.id === id)?.parallelMarks).toBe(target);
        if (target === start) expect(next).toBe(from);
      }
    }
  });
});

describe('line types and plane relations', () => {
  function relatedLine(): { sketch: Sketch; lineId: string; blobId: string; a: string; b: string } {
    const a = addSketchPoint(emptySketch(), -2, 0);
    const b = addSketchPoint(a.sketch, 2, 0);
    const blob = addSketchBlob(b.sketch, [[-1, -1], [1, -1], [1, 1], [-1, 1]], 'α');
    const line = addSketchLine(blob.sketch, a.id, b.id)!;
    return { sketch: line.sketch, lineId: line.id, blobId: blob.id, a: a.id, b: b.id };
  }

  it('stores the authored kind, partial occlusion and perpendicular endpoint independently', () => {
    const source = relatedLine();
    let sketch = setSketchLineKind(source.sketch, source.lineId, 'vector');
    sketch = setSketchLineOccludedByList(sketch, source.lineId, [source.blobId]);
    sketch = setSketchLinePerpendicularTo(sketch, source.lineId, { blobId: source.blobId, at: 'b' });
    expect(sketch.lines[0]).toMatchObject({
      kind: 'vector',
      occludedBy: [source.blobId],
      perpendicularTo: { blobId: source.blobId, at: 'b' },
    });
    expect(sketch.lines[0].dashed).toBe(false);
  });

  it('removing a plane scrubs every relation that named it but leaves the line', () => {
    const source = relatedLine();
    let sketch = setSketchLineOccludedByList(source.sketch, source.lineId, [source.blobId]);
    sketch = setSketchLinePerpendicularTo(sketch, source.lineId, { blobId: source.blobId, at: 'a' });
    sketch = deleteSketchBlob(sketch, source.blobId);
    expect(sketch.lines).toHaveLength(1);
    expect(sketch.lines[0].occludedBy).toBeUndefined();
    expect(sketch.lines[0].perpendicularTo).toBeUndefined();
  });

  it('hands back untouched lines by identity, so one plane deletion is not a change to all of them', () => {
    // The page is memoised on object identity — the artwork, the snap-preparation cache,
    // the marquee geometry. A line that never named the deleted cloud has not changed, and
    // handing back a fresh copy of it would make every line look as if it had.
    const source = relatedLine();
    const other = addSketchPoint(source.sketch, 0, 4);
    const bystander = addSketchLine(other.sketch, source.a, other.id)!;
    const related = setSketchLineOccludedByList(bystander.sketch, source.lineId, [source.blobId]);
    const before = related.lines.find((line) => line.id === bystander.id);

    const after = deleteSketchBlob(related, source.blobId);
    expect(after.lines.find((line) => line.id === bystander.id)).toBe(before);
    // The line that did name the cloud is a new object, because it genuinely changed.
    expect(after.lines.find((line) => line.id === source.lineId))
      .not.toBe(related.lines.find((line) => line.id === source.lineId));
  });

  it('keeps opposite directed vectors distinct while deduplicating undirected lines', () => {
    const a = addSketchPoint(emptySketch(), -1, 0);
    const b = addSketchPoint(a.sketch, 1, 0);
    const forward = addSketchLine(b.sketch, a.id, b.id, 'vector')!;
    const same = addSketchLine(forward.sketch, a.id, b.id, 'vector')!;
    const opposite = addSketchLine(same.sketch, b.id, a.id, 'vector')!;
    expect(same.id).toBe(forward.id);
    expect(opposite.id).not.toBe(forward.id);
    expect(opposite.sketch.lines).toHaveLength(2);
  });

  it('reverses a ray while keeping the perpendicular mark on the same physical point', () => {
    const source = relatedLine();
    let sketch = setSketchLineKind(source.sketch, source.lineId, 'ray');
    sketch = setSketchLinePerpendicularTo(sketch, source.lineId, { blobId: source.blobId, at: 'a' });
    const reversed = reverseSketchLine(sketch, source.lineId);
    expect(reversed.lines[0]).toMatchObject({
      a: source.b,
      b: source.a,
      perpendicularTo: { blobId: source.blobId, at: 'b' },
    });
  });

  it('refuses kind changes and reversals that would collide with an existing definition', () => {
    const a = addSketchPoint(emptySketch(), -1, 0);
    const b = addSketchPoint(a.sketch, 1, 0);
    const segment = addSketchLine(b.sketch, a.id, b.id, 'segment')!;
    const forwardRay = addSketchLine(segment.sketch, a.id, b.id, 'ray')!;
    const backwardRay = addSketchLine(forwardRay.sketch, b.id, a.id, 'ray')!;
    const marked = setSketchLineDashed(backwardRay.sketch, segment.id, true);

    // No merge is safe here: the selected segment carries its own styling, so changing
    // kind into the existing ray is an exact no-op rather than silently losing either
    // object's properties or stacking two identical definitions.
    expect(setSketchLineKind(marked, segment.id, 'ray')).toBe(marked);
    expect(marked.lines.find((line) => line.id === segment.id)).toMatchObject({ dashed: true });
    expect(reverseSketchLine(marked, forwardRay.id)).toBe(marked);
    expect(marked.lines).toHaveLength(3);

    const withoutCollision = deleteSketchLine(marked, backwardRay.id);
    const reversed = reverseSketchLine(withoutCollision, forwardRay.id);
    expect(reversed).not.toBe(withoutCollision);
    expect(reversed.lines.find((line) => line.id === forwardRay.id)).toMatchObject({ a: b.id, b: a.id, kind: 'ray' });
    expect(reverseSketchLine(reversed, segment.id)).toBe(reversed);
  });

  it('exposes stable issue codes for line-kind and reverse affordances', () => {
    const a = addSketchPoint(emptySketch(), -1, 0);
    const b = addSketchPoint(a.sketch, 1, 0);
    const segment = addSketchLine(b.sketch, a.id, b.id, 'segment')!;
    const forward = addSketchLine(segment.sketch, a.id, b.id, 'ray')!;
    const backward = addSketchLine(forward.sketch, b.id, a.id, 'ray')!;

    expect(setSketchLineKindIssue(backward.sketch, segment.id, 'ray')).toBe('duplicate');
    expect(canSetSketchLineKind(backward.sketch, segment.id, 'ray')).toBe(false);
    expect(setSketchLineKindIssue(backward.sketch, segment.id, 'segment')).toBeNull();
    expect(canSetSketchLineKind(backward.sketch, segment.id, 'segment')).toBe(true);
    expect(setSketchLineKindIssue(backward.sketch, 'gone', 'segment')).toBe('missing-line');

    expect(reverseSketchLineIssue(backward.sketch, forward.id)).toBe('duplicate');
    expect(canReverseSketchLine(backward.sketch, forward.id)).toBe(false);
    expect(reverseSketchLineIssue(backward.sketch, segment.id)).toBe('not-directed');
    expect(reverseSketchLineIssue(backward.sketch, 'gone')).toBe('missing-line');
  });

  it('deduplicates every directed and undirected line definition by kind', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 2, 0);
    for (const kind of ['segment', 'line', 'ray', 'vector'] as const) {
      const first = addSketchLine(b.sketch, a.id, b.id, kind)!;
      expect(addSketchLine(first.sketch, a.id, b.id, kind)?.id).toBe(first.id);
      const reverse = addSketchLine(first.sketch, b.id, a.id, kind)!;
      expect(reverse.id === first.id).toBe(kind === 'segment' || kind === 'line');
    }
  });

  it('clears equal marks when a segment becomes a ray or an infinite line', () => {
    const source = relatedLine();
    const marked = setSketchLineEqualMarks(source.sketch, source.lineId, 3);
    for (const kind of ['ray', 'line'] as const) {
      const changed = setSketchLineKind(marked, source.lineId, kind);
      expect(changed.lines[0].equalMarks).toBe(0);
      expect(setSketchLineEqualMarks(changed, source.lineId, 2)).toBe(changed);
    }
  });
});

describe('sketch object groups', () => {
  it('preserves identity for stale-only move and delete refs', () => {
    const point = addSketchPoint(emptySketch(), 0, 0).sketch;
    const stale = [{ kind: 'point' as const, id: 'gone' }, { kind: 'line' as const, id: 'gone' }];
    expect(moveSketchObjects(point, stale, 1, 1)).toBe(point);
    expect(deleteSketchObjects(point, stale)).toBe(point);
  });

  it('moves shared defining points once when a connected pair of lines is selected', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 2, 0);
    const c = addSketchPoint(b.sketch, 4, 0);
    const ab = addSketchLine(c.sketch, a.id, b.id)!;
    const bc = addSketchLine(ab.sketch, b.id, c.id)!;
    const moved = moveSketchObjects(bc.sketch, [
      { kind: 'line', id: ab.id },
      { kind: 'line', id: bc.id },
    ], 1, -2);
    expect(moved.points.find((point) => point.id === b.id)).toMatchObject({ x: 3, y: -2 });
    expect(moved.points.map((point) => [point.x, point.y])).toEqual([[1, -2], [3, -2], [5, -2]]);
  });

  it('duplicates a line and plane with new ids and remaps their occlusion relation', () => {
    const a = addSketchPoint(emptySketch(), -2, 0);
    const b = addSketchPoint(a.sketch, 2, 0);
    const plane = addSketchBlob(b.sketch, [[-1, -1], [1, -1], [1, 1], [-1, 1]], 'α');
    const line = addSketchLine(plane.sketch, a.id, b.id)!;
    const related = setSketchLineOccludedByList(line.sketch, line.id, [plane.id]);
    const result = duplicateSketchObjects(related, [
      { kind: 'blob', id: plane.id },
      { kind: 'line', id: line.id },
    ]);
    expect(result.refs).toHaveLength(2);
    expect(result.sketch.blobs).toHaveLength(2);
    expect(result.sketch.lines).toHaveLength(2);
    const copiedBlob = result.refs.find((ref) => ref.kind === 'blob')!;
    const copiedLine = result.refs.find((ref) => ref.kind === 'line')!;
    expect(result.sketch.lines.find((item) => item.id === copiedLine.id)?.occludedBy).toEqual([copiedBlob.id]);
    expect(result.sketch.lines.find((item) => item.id === copiedLine.id)?.a).not.toBe(a.id);
  });

  it('deletes a heterogeneous group and leaves no dangling line-to-plane relation', () => {
    const point = addSketchPoint(emptySketch(), 0, 0);
    const plane = addSketchBlob(point.sketch, [[-1, -1], [1, -1], [1, 1]], 'α');
    const label = addSketchLabel(plane.sketch, 3, 3, 'x');
    const after = deleteSketchObjects(label.sketch, [
      { kind: 'point', id: point.id },
      { kind: 'blob', id: plane.id },
      { kind: 'label', id: label.id },
    ]);
    expect(after.points).toEqual([]);
    expect(after.blobs).toEqual([]);
    expect(after.labels).toEqual([]);
  });
});

describe('circle transforms', () => {
  it('resizes, moves and rotates one ellipse while preserving its style', () => {
    const circle = addSketchCircle(emptySketch(), 0, 0, 2, 1)!;
    const transformed = transformSketchCircle(circle.sketch, circle.id, {
      cx: 3,
      cy: -2,
      rx: 4,
      ry: 0.5,
      rotation: 35,
    });
    expect(transformed.circles[0]).toMatchObject({ cx: 3, cy: -2, rx: 4, ry: 0.5, rotation: 35, style: 'solid' });
  });
});

describe('deleteSketchLineWithOwnedPoints', () => {
  type EndpointKind = 'deliberate' | 'implicit';
  const ENDPOINT_KINDS: EndpointKind[] = ['deliberate', 'implicit'];

  function endpointPoint(sketch: Sketch, x: number, y: number, kind: EndpointKind) {
    return addSketchPoint(sketch, x, y, undefined, kind === 'implicit' ? 'line' : undefined);
  }

  function twoPointLine(
    originA: EndpointKind,
    originB: EndpointKind,
  ): { sketch: Sketch; lineId: string; a: string; b: string } {
    const pa = endpointPoint(emptySketch(), 0, 0, originA);
    const pb = endpointPoint(pa.sketch, 1, 1, originB);
    const line = addSketchLine(pb.sketch, pa.id, pb.id)!;
    return { sketch: line.sketch, lineId: line.id, a: pa.id, b: pb.id };
  }

  // Enumerated over every combination of endpoint origin, per AGENTS.md: the defect lives
  // in exactly this parameter (which end, if either, was drawn implicitly), so a single
  // worked example would not have caught a one-sided mistake.
  it('removes exactly the implicit endpoints and only those, over every combination of endpoint kinds', () => {
    for (const originA of ENDPOINT_KINDS) {
      for (const originB of ENDPOINT_KINDS) {
        const { sketch, lineId, a, b } = twoPointLine(originA, originB);
        const { sketch: after, removedPointIds } = deleteSketchLineWithOwnedPoints(sketch, lineId);
        const expectedRemoved = [
          ...(originA === 'implicit' ? [a] : []),
          ...(originB === 'implicit' ? [b] : []),
        ];
        expect(new Set(removedPointIds)).toEqual(new Set(expectedRemoved));
        expect(after.lines).toEqual([]);
        expect(after.points.map((p) => p.id).sort()).toEqual(
          [a, b].filter((id) => !expectedRemoved.includes(id)).sort(),
        );
      }
    }
  });

  it('prunes the opposite implicit endpoint after a single or group point deletion, but not an unrelated pending one', () => {
    for (const remove of [
      (sketch: Sketch, id: string) => deleteSketchPoint(sketch, id),
      (sketch: Sketch, id: string) => deleteSketchObjects(sketch, [{ kind: 'point', id }]),
    ]) {
      const a = addSketchPoint(emptySketch(), 0, 0, undefined, 'line');
      const b = addSketchPoint(a.sketch, 2, 0, undefined, 'line');
      const line = addSketchLine(b.sketch, a.id, b.id)!;
      const pending = addSketchPoint(line.sketch, 5, 5, undefined, 'line');
      const after = remove(pending.sketch, a.id);
      expect(after.lines).toEqual([]);
      expect(after.points.map((point) => point.id)).toEqual([pending.id]);
    }
  });

  it('an implicit endpoint still named by another line survives, over every combination', () => {
    for (const originA of ENDPOINT_KINDS) {
      for (const originB of ENDPOINT_KINDS) {
        const { sketch, lineId, a, b } = twoPointLine(originA, originB);
        // A third point joined to `b` keeps `b` referenced once the first line is gone,
        // whatever `b`'s own origin is.
        const third = addSketchPoint(sketch, 5, 5);
        const secondLine = addSketchLine(third.sketch, b, third.id)!;
        const { sketch: after, removedPointIds } = deleteSketchLineWithOwnedPoints(secondLine.sketch, lineId);
        expect(removedPointIds).toEqual(originA === 'implicit' ? [a] : []);
        expect(after.points.some((p) => p.id === b)).toBe(true);
        expect(after.lines.map((l) => l.id)).toEqual([secondLine.id]);
      }
    }
  });

  it('keeps implicit endpoints that define an angle when their line is deleted', () => {
    const a = addSketchPoint(emptySketch(), 0, 0, undefined, 'line');
    const b = addSketchPoint(a.sketch, 3, 0, undefined, 'line');
    const c = addSketchPoint(b.sketch, 0, 2);
    const line = addSketchLine(c.sketch, a.id, b.id)!;
    const angle = addSketchAngle(line.sketch, a.id, b.id, c.id)!;

    const removed = deleteSketchLineWithOwnedPoints(angle.sketch, line.id);

    expect(removed.removedPointIds).toEqual([]);
    expect(removed.sketch.lines).toEqual([]);
    expect(removed.sketch.points.map((point) => point.id)).toEqual([a.id, b.id, c.id]);
    expect(removed.sketch.angles).toEqual(angle.sketch.angles);
  });

  it('prunes line-created endpoints when their last angle or area dependency is deleted', () => {
    const a = addSketchPoint(emptySketch(), 0, 0, undefined, 'line');
    const b = addSketchPoint(a.sketch, 3, 0, undefined, 'line');
    const c = addSketchPoint(b.sketch, 0, 2);
    const line = addSketchLine(c.sketch, a.id, b.id)!;
    const angle = addSketchAngle(line.sketch, a.id, b.id, c.id)!;
    const withoutLine = deleteSketchLineWithOwnedPoints(angle.sketch, line.id).sketch;
    expect(deleteSketchAngle(withoutLine, angle.id).points.map((point) => point.id)).toEqual([c.id]);

    const area = addSketchArea(line.sketch, [a.id, b.id, c.id])!;
    const areaWithoutLine = deleteSketchLineWithOwnedPoints(area.sketch, line.id).sketch;
    expect(deleteSketchArea(areaWithoutLine, area.id).points.map((point) => point.id)).toEqual([c.id]);
  });

  it('keeps deliberate and shared line-created points until the final dependency is gone', () => {
    const a = addSketchPoint(emptySketch(), 0, 0, undefined, 'line');
    const b = addSketchPoint(a.sketch, 3, 0, undefined, 'line');
    const deliberate = addSketchPoint(b.sketch, 0, 2);
    const fourth = addSketchPoint(deliberate.sketch, -2, 0);
    const line = addSketchLine(fourth.sketch, a.id, b.id)!;
    const first = addSketchAngle(line.sketch, a.id, b.id, deliberate.id)!;
    const second = addSketchAngle(first.sketch, a.id, deliberate.id, fourth.id)!;
    const withoutLine = deleteSketchLineWithOwnedPoints(second.sketch, line.id).sketch;
    const oneLeft = deleteSketchAngle(withoutLine, first.id);
    expect(oneLeft.points.some((point) => point.id === a.id)).toBe(true);
    expect(oneLeft.points.some((point) => point.id === b.id)).toBe(false);
    const noneLeft = deleteSketchAngle(oneLeft, second.id);
    expect(noneLeft.points.some((point) => point.id === a.id)).toBe(false);
    expect(noneLeft.points.some((point) => point.id === deliberate.id)).toBe(true);
  });

  it('does nothing for an unknown line id', () => {
    const { sketch } = twoPointLine('implicit', 'implicit');
    const result = deleteSketchLineWithOwnedPoints(sketch, 'ghost');
    expect(result.sketch).toBe(sketch);
    expect(result.removedPointIds).toEqual([]);
  });

  it('a point shared by two lines goes only once both lines are gone, in either deletion order', () => {
    for (const order of [['first', 'second'], ['second', 'first']] as const) {
      const a = addSketchPoint(emptySketch(), 0, 0);
      const shared = endpointPoint(a.sketch, 1, 0, 'implicit');
      const c = addSketchPoint(shared.sketch, 2, 0);
      const first = addSketchLine(c.sketch, a.id, shared.id)!;
      const second = addSketchLine(first.sketch, shared.id, c.id)!;
      let sketch = second.sketch;
      const lineIds = { first: first.id, second: second.id };

      const beforeSecondDeletion = deleteSketchLineWithOwnedPoints(sketch, lineIds[order[0]]);
      // Only the first deletion in this order still leaves the other line standing, so
      // the shared point must still be there.
      expect(beforeSecondDeletion.sketch.points.some((p) => p.id === shared.id)).toBe(true);
      sketch = beforeSecondDeletion.sketch;

      const afterSecondDeletion = deleteSketchLineWithOwnedPoints(sketch, lineIds[order[1]]);
      expect(afterSecondDeletion.removedPointIds).toEqual([shared.id]);
      sketch = afterSecondDeletion.sketch;

      expect(sketch.points.map((p) => p.id).sort()).toEqual([a.id, c.id].sort());
      expect(sketch.lines).toEqual([]);
    }
  });
});

describe('explicit sketch setters', () => {
  it('return the original sketch for an already active value', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 2, 0);
    const c = addSketchPoint(b.sketch, 0, 2);
    const line = addSketchLine(c.sketch, a.id, b.id)!;
    const circle = addSketchCircle(line.sketch, 0, 0, 2, 1)!;
    const angle = addSketchAngle(circle.sketch, a.id, b.id, c.id)!;
    const sketch = angle.sketch;

    expect(setSketchLineDashed(sketch, line.id, false)).toBe(sketch);
    expect(setSketchLineKind(sketch, line.id, 'segment')).toBe(sketch);
    expect(setSketchLineEqualMarks(sketch, line.id, 0)).toBe(sketch);
    expect(setSketchCircleStyle(sketch, circle.id, 'solid')).toBe(sketch);
    expect(setSketchAngleSquare(sketch, angle.id, false)).toBe(sketch);
    expect(setSketchAngleArcs(sketch, angle.id, 1)).toBe(sketch);
  });
});

describe('sketch blobs', () => {
  const path: [number, number][] = [[0, 0], [4, 0], [4, 3], [0, 3]];

  it('translates every vertex of the path by the same offset, over a grid of offsets', () => {
    const { sketch, id } = addSketchBlob(emptySketch(), path, 'α');
    for (let dx = -5; dx <= 5; dx += 2.5) {
      for (let dy = -5; dy <= 5; dy += 2.5) {
        const moved = moveSketchBlob(sketch, id, dx, dy);
        const blob = moved.blobs.find((b) => b.id === id)!;
        expect(blob.path).toEqual(path.map(([x, y]): [number, number] => [x + dx, y + dy]));
      }
    }
  });

  it('reshape replaces the outline entirely', () => {
    const { sketch, id } = addSketchBlob(emptySketch(), path, 'α');
    const newPath: [number, number][] = [[10, 10], [12, 10], [11, 13]];
    const reshaped = reshapeSketchBlob(sketch, id, newPath);
    expect(reshaped.blobs.find((b) => b.id === id)?.path).toEqual(newPath);
  });

  it('relabels only the targeted blob', () => {
    const first = addSketchBlob(emptySketch(), path, 'α');
    const second = addSketchBlob(first.sketch, path, 'β');
    const relabelled = relabelSketchBlob(second.sketch, first.id, 'γ');
    expect(relabelled.blobs.find((b) => b.id === first.id)?.label).toBe('γ');
    expect(relabelled.blobs.find((b) => b.id === second.id)?.label).toBe('β');
  });

  it('deletes exactly the targeted blob', () => {
    const first = addSketchBlob(emptySketch(), path, 'α');
    const second = addSketchBlob(first.sketch, path, 'β');
    const after = deleteSketchBlob(second.sketch, first.id);
    expect(after.blobs.map((b) => b.id)).toEqual([second.id]);
  });
});

describe('sketch labels', () => {
  it('moves exactly the targeted label over a grid of positions', () => {
    const { sketch, id } = addSketchLabel(emptySketch(), 0, 0, 'AB ∥ CD');
    for (let x = -4; x <= 4; x += 2) {
      for (let y = -4; y <= 4; y += 2) {
        const moved = moveSketchLabel(sketch, id, x, y);
        const label = moved.labels.find((l) => l.id === id);
        expect(label?.x).toBe(x);
        expect(label?.y).toBe(y);
      }
    }
  });

  it('edits only the targeted label text', () => {
    const first = addSketchLabel(emptySketch(), 0, 0, 'первая');
    const second = addSketchLabel(first.sketch, 1, 1, 'вторая');
    const edited = editSketchLabel(second.sketch, first.id, 'первая (правка)');
    expect(edited.labels.find((l) => l.id === first.id)?.text).toBe('первая (правка)');
    expect(edited.labels.find((l) => l.id === second.id)?.text).toBe('вторая');
  });

  it('deletes exactly the targeted label', () => {
    const first = addSketchLabel(emptySketch(), 0, 0, 'a');
    const second = addSketchLabel(first.sketch, 1, 1, 'b');
    const after = deleteSketchLabel(second.sketch, first.id);
    expect(after.labels.map((l) => l.id)).toEqual([second.id]);
  });

  // `SketchPanel` calls `nextSketchLabelId` right before dispatching `add-sketch-label` to
  // select the label it is about to create (D-1): the two must always agree, over any
  // sequence of labels added and removed, or the panel would select an object that does
  // not exist, or one that already does.
  it('predicts exactly the id a new label is about to get, over many add/delete sequences', () => {
    let sketch = emptySketch();
    const ids: string[] = [];
    for (let step = 0; step < 12; step += 1) {
      const predicted = nextSketchLabelId(sketch);
      expect(ids).not.toContain(predicted);
      const added = addSketchLabel(sketch, step, step, `label-${step}`);
      expect(added.id).toBe(predicted);
      sketch = added.sketch;
      ids.push(added.id);
      // Every third label is deleted right after creation — the next prediction must
      // still land on a fresh id, not the one just freed up by chance reuse.
      if (step % 3 === 2) {
        const removed = ids.pop();
        if (removed) sketch = deleteSketchLabel(sketch, removed);
      }
    }
  });
});

describe('isSketchEmpty', () => {
  it('is true only for the sketch with nothing in it', () => {
    expect(isSketchEmpty(emptySketch())).toBe(true);
    expect(isSketchEmpty(addSketchPoint(emptySketch(), 0, 0).sketch)).toBe(false);
    expect(isSketchEmpty(addSketchBlob(emptySketch(), [[0, 0], [1, 0], [1, 1]]).sketch)).toBe(false);
    expect(isSketchEmpty(addSketchLabel(emptySketch(), 0, 0, 'x').sketch)).toBe(false);
  });

  it('stays true after adding and then removing the same point (lines cannot outlive it)', () => {
    const { sketch, id } = addSketchPoint(emptySketch(), 0, 0);
    expect(isSketchEmpty(deleteSketchPoint(sketch, id))).toBe(true);
  });
});

describe('sketchBounds', () => {
  it('is null for a sketch with nothing placed', () => {
    expect(sketchBounds(emptySketch())).toBeNull();
  });

  it('covers every point, label and blob vertex, over a grid of positions', () => {
    for (let x = -6; x <= 6; x += 3) {
      for (let y = -6; y <= 6; y += 3) {
        let sketch = addSketchPoint(emptySketch(), x, y).sketch;
        sketch = addSketchLabel(sketch, x - 2, y + 1, 't').sketch;
        sketch = addSketchBlob(sketch, [[x + 3, y + 3], [x + 5, y + 3], [x + 5, y + 5]]).sketch;
        const bounds = sketchBounds(sketch)!;
        expect(bounds.minX).toBeLessThanOrEqual(Math.min(x, x - 2));
        expect(bounds.minY).toBeLessThanOrEqual(Math.min(y, y + 1));
        expect(bounds.maxX).toBeGreaterThanOrEqual(x + 5);
        expect(bounds.maxY).toBeGreaterThanOrEqual(y + 5);
      }
    }
  });
});

/**
 * Isolation: a sketch is illustration, not mathematics (AGENTS.md, "Do not present an
 * approximate visualization as exact mathematics"). This checks the boundary at
 * runtime rather than trusting that nothing was ever wired up by accident.
 */
describe('a sketch never reaches the solvers or coordinate export', () => {
  function cube(): Scene {
    const built = sceneFromTemplate('cube', { a: '2' });
    if (!built.ok) throw new Error(built.error);
    return built.scene;
  }

  it('resolveScene, computeFigure and toSolvePoints are identical with and without a sketch', () => {
    const bare = cube();
    let decorated = bare;
    let sketch = emptySketch();
    for (let i = 0; i < 5; i += 1) {
      const point = addSketchPoint(sketch, i, i);
      sketch = point.sketch;
    }
    const withLine = addSketchLine(sketch, sketch.points[0].id, sketch.points[1].id);
    if (withLine) sketch = withLine.sketch;
    sketch = addSketchBlob(sketch, [[0, 0], [1, 0], [1, 1]], 'α').sketch;
    sketch = addSketchLabel(sketch, 0, 0, 'note').sketch;
    decorated = { ...bare, sketch };

    const bareResolved = resolveScene(bare);
    const decoratedResolved = resolveScene(decorated);
    expect(decoratedResolved.points.map((p) => p.id)).toEqual(bareResolved.points.map((p) => p.id));
    expect(decoratedResolved.valid.length).toBe(bareResolved.valid.length);

    const bareFigure = computeFigure(bare, bareResolved);
    const decoratedFigure = computeFigure(decorated, decoratedResolved);
    expect(decoratedFigure.faces).toEqual(bareFigure.faces);
    expect(decoratedFigure.points.map((p) => p.id)).toEqual(bareFigure.points.map((p) => p.id));

    expect(toSolvePoints(decoratedFigure).map((p) => p.id)).toEqual(toSolvePoints(bareFigure).map((p) => p.id));
    // None of a sketch's own ids ever appear among the points solvers see.
    const solveIds = new Set(toSolvePoints(decoratedFigure).map((p) => p.id));
    for (const point of sketch.points) expect(solveIds.has(point.id)).toBe(false);
  });
});

describe('freehand strokes', () => {
  it('stores the traced path as given, and refuses one that is not a path', () => {
    const traced: [number, number][] = [[0, 0], [1, 2], [3, 1]];
    const added = addSketchStroke(emptySketch(), traced);
    expect(added?.sketch.strokes[0].path).toEqual(traced);
    expect(added?.sketch.strokes[0].dashed).toBe(false);
    expect(addSketchStroke(emptySketch(), [[0, 0]])).toBeNull();
    expect(addSketchStroke(emptySketch(), [])).toBeNull();
  });

  it('copies the path rather than keeping the caller’s array', () => {
    const traced: [number, number][] = [[0, 0], [1, 1]];
    const added = addSketchStroke(emptySketch(), traced);
    traced[0][0] = 99;
    expect(added?.sketch.strokes[0].path[0][0]).toBe(0);
  });

  it('moves as one mark, every point by the same offset', () => {
    const added = addSketchStroke(emptySketch(), [[0, 0], [2, 1], [4, -3]]);
    const moved = moveSketchStroke(added!.sketch, added!.id, 1.5, -0.5);
    expect(moved.strokes[0].path).toEqual([[1.5, -0.5], [3.5, 0.5], [5.5, -3.5]]);
  });

  it('assigns dashed and deletes without touching anything else', () => {
    const one = addSketchStroke(emptySketch(), [[0, 0], [1, 1]])!;
    const two = addSketchStroke(one.sketch, [[2, 2], [3, 3]])!;
    const dashed = setSketchStrokeDashed(two.sketch, one.id, true);
    expect(dashed.strokes[0].dashed).toBe(true);
    expect(dashed.strokes[1].dashed).toBe(false);
    // Assigning the value it already has is not a change, so it cannot cost an Undo step.
    expect(setSketchStrokeDashed(dashed, one.id, true)).toBe(dashed);
    expect(setSketchStrokeDashed(dashed, one.id, false).strokes[0].dashed).toBe(false);
    expect(deleteSketchStroke(dashed, one.id).strokes.map((stroke) => stroke.id)).toEqual([two.id]);
  });

  it('adds and removes an arrowhead idempotently for curved leaders', () => {
    const added = addSketchStroke(emptySketch(), [[0, 0], [1, 2], [3, 1]])!;
    const arrow = setSketchStrokeArrow(added.sketch, added.id, true);
    expect(arrow.strokes[0].arrow).toBe(true);
    expect(setSketchStrokeArrow(arrow, added.id, true)).toBe(arrow);
    const plain = setSketchStrokeArrow(arrow, added.id, false);
    expect(plain.strokes[0].arrow).toBeUndefined();
  });
});

describe('circles', () => {
  it('refuses a drag too small to be a circle at all', () => {
    expect(addSketchCircle(emptySketch(), 0, 0, MIN_CIRCLE_RADIUS / 2, 3)).toBeNull();
    expect(addSketchCircle(emptySketch(), 0, 0, 3, 0)).toBeNull();
    expect(addSketchCircle(emptySketch(), 0, 0, MIN_CIRCLE_RADIUS, MIN_CIRCLE_RADIUS)).not.toBeNull();
  });

  it('keeps the two half-extents apart, so one tool draws both a circle and a base ellipse', () => {
    const added = addSketchCircle(emptySketch(), 1, -2, 4, 1.5)!;
    expect(added.sketch.circles[0]).toMatchObject({ cx: 1, cy: -2, rx: 4, ry: 1.5, style: 'solid' });
  });

  it('takes each of the three answers to «which part is hidden» directly', () => {
    const added = addSketchCircle(emptySketch(), 0, 0, 2, 2)!;
    expect(added.sketch.circles[0].style).toBe('solid');
    for (const style of ['dashed', 'far-dashed', 'solid'] as const) {
      expect(setSketchCircleStyle(added.sketch, added.id, style).circles[0].style).toBe(style);
    }
    expect(setSketchCircleStyle(added.sketch, added.id, 'solid')).toBe(added.sketch);
  });

  it('moves by an offset, keeping its size', () => {
    const added = addSketchCircle(emptySketch(), 1, 1, 2, 3)!;
    const moved = moveSketchCircle(added.sketch, added.id, -4, 0.5);
    expect(moved.circles[0]).toMatchObject({ cx: -3, cy: 1.5, rx: 2, ry: 3 });
  });
});

describe('angle marks', () => {
  /** Three points named A, B, C — the corner is at B. */
  function triangle(): { sketch: Sketch; ids: [string, string, string] } {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 4, 0);
    const c = addSketchPoint(b.sketch, 4, 3);
    return { sketch: c.sketch, ids: [a.id, b.id, c.id] };
  }

  it('needs three distinct points of this very sketch', () => {
    const { sketch, ids } = triangle();
    expect(addSketchAngle(sketch, ids[1], ids[1], ids[2])).toBeNull();
    expect(addSketchAngle(sketch, ids[1], ids[0], ids[0])).toBeNull();
    expect(addSketchAngle(sketch, ids[1], ids[0], 'sk-p-99')).toBeNull();
    expect(addSketchAngle(sketch, ids[1], ids[0], ids[2])).not.toBeNull();
  });

  it('is born as one arc, unnamed and not square', () => {
    const { sketch, ids } = triangle();
    const added = addSketchAngle(sketch, ids[1], ids[0], ids[2])!;
    expect(added.sketch.angles[0]).toMatchObject({ vertex: ids[1], label: '', square: false, arcs: 1 });
  });

  it('hands back the mark already at that corner rather than stacking a second one, either way round', () => {
    const { sketch, ids } = triangle();
    const first = addSketchAngle(sketch, ids[1], ids[0], ids[2])!;
    const again = addSketchAngle(first.sketch, ids[1], ids[2], ids[0])!;
    expect(again.id).toBe(first.id);
    expect(again.sketch.angles).toHaveLength(1);
    // A different corner is a different mark.
    const other = addSketchAngle(again.sketch, ids[0], ids[1], ids[2])!;
    expect(other.sketch.angles).toHaveLength(2);
  });

  it('takes one, two or three arcs and is born with one — never none', () => {
    const { sketch, ids } = triangle();
    const added = addSketchAngle(sketch, ids[1], ids[0], ids[2])!;
    expect(added.sketch.angles[0].arcs).toBe(1);
    for (const arcs of [2, 3, 1] as const) {
      expect(setSketchAngleArcs(added.sketch, added.id, arcs).angles[0].arcs).toBe(arcs);
    }
    expect(setSketchAngleArcs(added.sketch, added.id, 1)).toBe(added.sketch);
  });

  it('takes a caption and the right-angle square', () => {
    const { sketch, ids } = triangle();
    const added = addSketchAngle(sketch, ids[1], ids[0], ids[2])!;
    const named = relabelSketchAngle(added.sketch, added.id, '30°');
    expect(named.angles[0].label).toBe('30°');
    const square = setSketchAngleSquare(named, added.id, true);
    expect(square.angles[0].square).toBe(true);
    expect(setSketchAngleSquare(square, added.id, true)).toBe(square);
    expect(setSketchAngleSquare(square, added.id, false).angles[0].square).toBe(false);
  });

  it('goes with whichever of its three points is deleted — there is no corner left to draw', () => {
    const { sketch, ids } = triangle();
    const added = addSketchAngle(sketch, ids[1], ids[0], ids[2])!;
    for (const id of ids) {
      expect(deleteSketchPoint(added.sketch, id).angles).toEqual([]);
    }
    // A fourth point, named by nothing, leaves it standing.
    const spare = addSketchPoint(added.sketch, 9, 9);
    expect(deleteSketchPoint(spare.sketch, spare.id).angles).toHaveLength(1);
  });
});

describe('line captions', () => {
  it('stores a caption and drops the field entirely when it is cleared', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 3, 0);
    const line = addSketchLine(b.sketch, a.id, b.id)!;
    const named = captionSketchLine(line.sketch, line.id, '5 см');
    expect(named.lines[0].caption).toBe('5 см');
    // Cleared, the line must equal the line that never had one: undo/redo compares documents.
    expect(captionSketchLine(named, line.id, '').lines[0]).toEqual(line.sketch.lines[0]);
  });
});

describe('closed sketch areas', () => {
  it('builds one cyclic polygon, changes its treatment and follows defining points', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 4, 0);
    const c = addSketchPoint(b.sketch, 1, 3);
    const area = addSketchArea(c.sketch, [a.id, b.id, c.id])!;
    expect(area.sketch.areas[0]).toMatchObject({ points: [a.id, b.id, c.id], style: 'fill' });
    expect(addSketchArea(area.sketch, [b.id, c.id, a.id])?.id).toBe(area.id);
    expect(addSketchArea(area.sketch, [c.id, b.id, a.id])?.id).toBe(area.id);
    expect(setSketchAreaStyle(area.sketch, area.id, 'hatch').areas[0].style).toBe('hatch');

    const moved = moveSketchObjects(area.sketch, [{ kind: 'area', id: area.id }], 2, -1);
    expect(moved.points.map((point) => [point.x, point.y])).toEqual([[2, -1], [6, -1], [3, 2]]);
  });

  it('rejects an open/invalid boundary and removes the area with any defining point', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 4, 0);
    const c = addSketchPoint(b.sketch, 1, 3);
    expect(addSketchArea(c.sketch, [a.id, b.id])).toBeNull();
    expect(addSketchArea(c.sketch, [a.id, b.id, a.id])).toBeNull();
    const area = addSketchArea(c.sketch, [a.id, b.id, c.id])!;
    expect(deleteSketchPoint(area.sketch, b.id).areas).toEqual([]);
  });

  it('rejects near-zero and self-intersecting boundaries while preserving a concave order', () => {
    let sketch = emptySketch();
    const ids: string[] = [];
    for (const [x, y] of [[0, 0], [4, 0], [1, 1], [4, 4], [0, 4]] as const) {
      const added = addSketchPoint(sketch, x, y);
      sketch = added.sketch;
      ids.push(added.id);
    }
    const concave = addSketchArea(sketch, ids)!;
    expect(concave.sketch.areas[0].points).toEqual(ids);

    // The same vertices in a crossing order form a bow-tie, not a fillable region.
    expect(addSketchArea(sketch, [ids[0], ids[1], ids[4], ids[3]])).toBeNull();

    const almost = addSketchPoint(sketch, 2, 1e-12);
    expect(addSketchArea(almost.sketch, [ids[0], ids[1], almost.id])).toBeNull();
  });

  it('rejects single and partial group moves atomically when they would cross an existing boundary', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 2, 0);
    const c = addSketchPoint(b.sketch, 2, 2);
    const d = addSketchPoint(c.sketch, 0, 2);
    const area = addSketchArea(d.sketch, [a.id, b.id, c.id, d.id])!;

    expect(sketchPointMoveIssue(area.sketch, b.id, 1, 3)).toBe('self-intersection');
    expect(moveSketchPoint(area.sketch, b.id, 1, 3)).toBe(area.sketch);
    const ref = [{ kind: 'point' as const, id: b.id }];
    expect(sketchObjectsMoveIssue(area.sketch, ref, -1, 3)).toBe('self-intersection');
    expect(moveSketchObjects(area.sketch, ref, -1, 3)).toBe(area.sketch);

    const translated = moveSketchObjects(area.sketch, [{ kind: 'area', id: area.id }], 4, -2);
    expect(translated).not.toBe(area.sketch);
    expect(translated.points.map(({ x, y }) => [x, y])).toEqual([[4, -2], [6, -2], [6, 0], [4, 0]]);
  });
});

describe('numeric sketch transforms and relation assignment', () => {
  it('resizes and rotates a plane cloud, preserving the rotation on a duplicate', () => {
    const added = addSketchBlob(emptySketch(), [[-1, -0.5], [1, -0.5], [1, 0.5], [-1, 0.5]]);
    const transformed = transformSketchBlob(added.sketch, added.id, { width: 4, height: 2, rotation: 90 });
    const blob = transformed.blobs[0];
    expect(blob.rotation).toBe(90);
    expect(sketchBlobFrame(blob)).toMatchObject({ width: 4, height: 2, rotation: 90 });
    expect(Math.max(...blob.path.map(([x]) => x)) - Math.min(...blob.path.map(([x]) => x))).toBeCloseTo(2, 9);
    expect(Math.max(...blob.path.map(([, y]) => y)) - Math.min(...blob.path.map(([, y]) => y))).toBeCloseTo(4, 9);

    const duplicated = duplicateSketchObjects(transformed, [{ kind: 'blob', id: added.id }]);
    expect(duplicated.sketch.blobs[1].rotation).toBe(90);
  });

  it('keeps intrinsic cloud dimensions through width, rotation, then height edits', () => {
    const added = addSketchBlob(emptySketch(), [
      [-3, -1], [1.5, -1.2], [3, 0.25], [0.75, 1.6], [-2.5, 0.8],
    ]);
    const widened = transformSketchBlob(added.sketch, added.id, { width: 8, height: 3, rotation: 0 });
    const widenedFrame = sketchBlobFrame(widened.blobs[0])!;
    const rotated = transformSketchBlob(widened, added.id, { ...widenedFrame, rotation: 37 });
    const rotatedFrame = sketchBlobFrame(rotated.blobs[0])!;
    const heightened = transformSketchBlob(rotated, added.id, { ...rotatedFrame, height: 5 });
    const finalFrame = sketchBlobFrame(heightened.blobs[0])!;

    expect(widenedFrame.width).toBeCloseTo(8, 9);
    expect(widenedFrame.height).toBeCloseTo(3, 9);
    expect(widenedFrame.rotation).toBe(0);
    expect(rotatedFrame.width).toBeCloseTo(8, 9);
    expect(rotatedFrame.height).toBeCloseTo(3, 9);
    expect(rotatedFrame.rotation).toBe(37);
    expect(finalFrame.width).toBeCloseTo(8, 9);
    expect(finalFrame.height).toBeCloseTo(5, 9);
    expect(finalFrame.rotation).toBe(37);
    expect(finalFrame.cx).toBeCloseTo(widenedFrame.cx, 9);
    expect(finalFrame.cy).toBeCloseTo(widenedFrame.cy, 9);
    expect(transformSketchBlob(heightened, added.id, finalFrame)).toBe(heightened);
  });

  it('reframes a rotated cloud around a fixed opposite corner for direct handles', () => {
    const added = addSketchBlob(emptySketch(), [[-2, -1], [2, -1], [2, 1], [-2, 1]]);
    const rotated = transformSketchBlob(added.sketch, added.id, { width: 4, height: 2, rotation: 30 });
    const blob = rotated.blobs[0];
    const current = sketchBlobFrame(blob)!;
    const radians = current.rotation * Math.PI / 180;
    const rotate = ([x, y]: readonly [number, number]): [number, number] => [
      x * Math.cos(radians) - y * Math.sin(radians),
      x * Math.sin(radians) + y * Math.cos(radians),
    ];
    const anchorOffset = rotate([-current.width / 2, current.height / 2]);
    const anchor: [number, number] = [current.cx + anchorOffset[0], current.cy + anchorOffset[1]];
    const width = 7;
    const height = 3.5;
    const centreOffset = rotate([width / 2, -height / 2]);
    const target = {
      cx: anchor[0] + centreOffset[0],
      cy: anchor[1] + centreOffset[1],
      width,
      height,
      rotation: current.rotation,
    };
    const path = sketchBlobPathInFrame(blob, target)!;
    const reframed = reshapeSketchBlob(rotated, added.id, path, target.rotation);
    const actual = sketchBlobFrame(reframed.blobs[0])!;
    const actualAnchorOffset = rotate([-actual.width / 2, actual.height / 2]);

    expect(actual.width).toBeCloseTo(width, 9);
    expect(actual.height).toBeCloseTo(height, 9);
    expect(actual.rotation).toBe(30);
    expect(actual.cx + actualAnchorOffset[0]).toBeCloseTo(anchor[0], 9);
    expect(actual.cy + actualAnchorOffset[1]).toBeCloseTo(anchor[1], 9);
  });

  it('rejects invalid numeric geometry and leaves already-applied values idempotent', () => {
    const circle = addSketchCircle(emptySketch(), 1, 2, 3, 2)!;
    const geometry = { cx: 1, cy: 2, rx: 4, ry: 1, rotation: 25 };
    const changed = transformSketchCircle(circle.sketch, circle.id, geometry);
    expect(transformSketchCircle(changed, circle.id, geometry)).toBe(changed);
    expect(transformSketchCircle(changed, circle.id, { ...geometry, rx: 0 })).toBe(changed);

    const blob = addSketchBlob(emptySketch(), [[0, 0], [2, 0], [2, 1], [0, 1]]);
    expect(transformSketchBlob(blob.sketch, blob.id, { width: 0, height: 1, rotation: 0 })).toBe(blob.sketch);
  });

  it('replaces a line’s full occlusion set atomically and filters stale plane ids', () => {
    const a = addSketchPoint(emptySketch(), 0, 0);
    const b = addSketchPoint(a.sketch, 3, 0);
    const line = addSketchLine(b.sketch, a.id, b.id)!;
    const alpha = addSketchBlob(line.sketch, [[0, 0], [1, 0], [1, 1]]);
    const beta = addSketchBlob(alpha.sketch, [[2, 0], [3, 0], [3, 1]]);
    const assigned = setSketchLineOccludedByList(beta.sketch, line.id, [beta.id, 'gone', alpha.id, beta.id]);
    expect(assigned.lines[0].occludedBy).toEqual([alpha.id, beta.id]);
    expect(setSketchLineOccludedByList(assigned, line.id, [beta.id, alpha.id])).toBe(assigned);
  });
});

describe('setSketchAccent', () => {
  it('marks and unmarks an object of every kind, leaving nothing behind when it is off', () => {
    let sketch = emptySketch();
    const a = addSketchPoint(sketch, 0, 0);
    const b = addSketchPoint(a.sketch, 4, 0);
    const c = addSketchPoint(b.sketch, 4, 3);
    sketch = c.sketch;
    const line = addSketchLine(sketch, a.id, b.id)!;
    sketch = line.sketch;
    const blob = addSketchBlob(sketch, [[0, 0], [1, 0], [1, 1]]);
    sketch = blob.sketch;
    const label = addSketchLabel(sketch, 2, 2, 'подпись');
    sketch = label.sketch;
    const stroke = addSketchStroke(sketch, [[0, 0], [1, 1]])!;
    sketch = stroke.sketch;
    const circle = addSketchCircle(sketch, 0, 0, 2, 2)!;
    sketch = circle.sketch;
    const angle = addSketchAngle(sketch, b.id, a.id, c.id)!;
    sketch = angle.sketch;
    const area = addSketchArea(sketch, [a.id, b.id, c.id])!;
    sketch = area.sketch;

    const each: [SketchObjectKind, string][] = [
      ['point', a.id], ['line', line.id], ['blob', blob.id], ['label', label.id],
      ['stroke', stroke.id], ['circle', circle.id], ['angle', angle.id], ['area', area.id],
    ];
    for (const [kind, id] of each) {
      const on = setSketchAccent(sketch, kind, id, true);
      const found = [...on.points, ...on.lines, ...on.blobs, ...on.labels, ...on.strokes, ...on.circles, ...on.angles, ...on.areas]
        .find((object) => object.id === id);
      expect(found?.accent).toBe(true);
      // Off again is the document it was before, field and all.
      expect(setSketchAccent(on, kind, id, false)).toEqual(sketch);
    }
  });
});

describe('isSketchEmpty and sketchBounds with the newer objects', () => {
  it('counts a lone stroke or circle as a drawing worth confirming before it is discarded', () => {
    expect(isSketchEmpty(addSketchStroke(emptySketch(), [[0, 0], [1, 1]])!.sketch)).toBe(false);
    expect(isSketchEmpty(addSketchCircle(emptySketch(), 0, 0, 1, 1)!.sketch)).toBe(false);
  });

  it('fits a stroke by its path and a circle by its box, not by its centre', () => {
    const stroke = addSketchStroke(emptySketch(), [[-2, 1], [3, -4]])!;
    expect(sketchBounds(stroke.sketch)).toEqual({ minX: -2, minY: -4, maxX: 3, maxY: 1 });
    const circle = addSketchCircle(emptySketch(), 1, -1, 3, 2)!;
    expect(sketchBounds(circle.sketch)).toEqual({ minX: -2, minY: -3, maxX: 4, maxY: 1 });
  });
});

describe('sketchLineMidpoint and sketchPointAt', () => {
  function joined(ax: number, ay: number, bx: number, by: number): { sketch: Sketch; lineId: string } {
    const a = addSketchPoint(emptySketch(), ax, ay);
    const b = addSketchPoint(a.sketch, bx, by);
    const line = addSketchLine(b.sketch, a.id, b.id);
    if (!line) throw new Error('the line was not built');
    return { sketch: line.sketch, lineId: line.id };
  }

  it('averages the two ends, whichever way round the line was drawn', () => {
    const { sketch, lineId } = joined(-3, 1, 5, -4);
    expect(sketchLineMidpoint(sketch, lineId)).toEqual([1, -1.5]);
    const other = joined(5, -4, -3, 1);
    expect(sketchLineMidpoint(other.sketch, other.lineId)).toEqual([1, -1.5]);
  });

  it('has no midpoint for a line that is not there', () => {
    const { sketch } = joined(0, 0, 2, 2);
    expect(sketchLineMidpoint(sketch, 'sk-l-99')).toBeNull();
    expect(sketchLineMidpoint(emptySketch(), 'sk-l-1')).toBeNull();
  });

  it('finds a point standing at exactly that spot, and only there', () => {
    const one = addSketchPoint(emptySketch(), 1.5, -2);
    expect(sketchPointAt(one.sketch, 1.5, -2)?.id).toBe(one.id);
    expect(sketchPointAt(one.sketch, 1.5, -2.0001)).toBeUndefined();
    expect(sketchPointAt(emptySketch(), 0, 0)).toBeUndefined();
  });
});
