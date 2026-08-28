import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from './figure';
import { resolveScene, sceneFromTemplate } from './scene';
import {
  addSketchBlob,
  addSketchLabel,
  addSketchLine,
  addSketchPoint,
  cycleSketchLineEqualMarks,
  cycleSketchLineParallelMarks,
  deleteSketchBlob,
  deleteSketchLabel,
  deleteSketchLine,
  deleteSketchLineWithOwnedPoints,
  deleteSketchPoint,
  editSketchLabel,
  emptySketch,
  isSketchEmpty,
  moveSketchBlob,
  moveSketchLabel,
  moveSketchPoint,
  nextSketchLabelId,
  nextSketchPointName,
  relabelSketchBlob,
  renameSketchPoint,
  reshapeSketchBlob,
  sketchBounds,
  toggleSketchLineDashed,
} from './sketch';
import type { Scene, Sketch } from './types';

function sketchWithNames(names: readonly string[]): Sketch {
  return { ...emptySketch(), points: names.map((name, index) => ({ id: `p${index}`, name, x: 0, y: 0 })) };
}

describe('emptySketch', () => {
  it('has nothing in any of its four lists', () => {
    expect(emptySketch()).toEqual({ points: [], lines: [], blobs: [], labels: [] });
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

  it('toggles dashed back and forth from either starting state', () => {
    for (const start of [false, true]) {
      let { sketch, id } = lineSketch();
      if (start) sketch = toggleSketchLineDashed(sketch, id);
      const once = toggleSketchLineDashed(sketch, id);
      const twice = toggleSketchLineDashed(once, id);
      expect(once.lines.find((l) => l.id === id)?.dashed).toBe(!start);
      expect(twice.lines.find((l) => l.id === id)?.dashed).toBe(start);
    }
  });

  it('cycles equal-length marks 0→1→2→3→0 from every starting point in the cycle', () => {
    for (let start = 0; start < 4; start += 1) {
      const { sketch, id } = lineSketch();
      let current = { ...sketch, lines: sketch.lines.map((l) => (l.id === id ? { ...l, equalMarks: start as 0 | 1 | 2 | 3 } : l)) };
      for (let step = 0; step < 4; step += 1) {
        current = cycleSketchLineEqualMarks(current, id);
        expect(current.lines.find((l) => l.id === id)?.equalMarks).toBe((start + step + 1) % 4);
      }
    }
  });

  it('cycles parallel marks 0→1→2→0 from every starting point in the cycle', () => {
    for (let start = 0; start < 3; start += 1) {
      const { sketch, id } = lineSketch();
      let current = { ...sketch, lines: sketch.lines.map((l) => (l.id === id ? { ...l, parallelMarks: start as 0 | 1 | 2 } : l)) };
      for (let step = 0; step < 3; step += 1) {
        current = cycleSketchLineParallelMarks(current, id);
        expect(current.lines.find((l) => l.id === id)?.parallelMarks).toBe((start + step + 1) % 3);
      }
    }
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
 * Isolation: a sketch is illustration, not mathematics (AGENTS.md, "не выдавайте
 * приближённую визуализацию за точную математику"). This checks the boundary at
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
