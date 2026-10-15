import { describe, expect, it } from 'vitest';
import { SKETCH_PRESETS, getSketchPreset } from './sketchPresets';
import type { Sketch } from './types';

describe('every sketch preset builds a valid, well-formed sketch', () => {
  it('has a unique id and a non-empty Russian title and note', () => {
    const ids = new Set<string>();
    for (const preset of SKETCH_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.title.trim().length).toBeGreaterThan(0);
      expect(preset.note.trim().length).toBeGreaterThan(0);
    }
  });

  for (const preset of SKETCH_PRESETS) {
    describe(preset.id, () => {
      const sketch = preset.build();

      it('is non-empty', () => {
        expect(sketch.points.length).toBeGreaterThan(0);
      });

      it('names no two points the same', () => {
        const names = sketch.points.map((p) => p.name);
        expect(new Set(names).size).toBe(names.length);
      });

      it('gives every point a unique id', () => {
        const ids = sketch.points.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it('never lets a line name a point that is not in the sketch', () => {
        const pointIds = new Set(sketch.points.map((p) => p.id));
        for (const line of sketch.lines) {
          expect(pointIds.has(line.a)).toBe(true);
          expect(pointIds.has(line.b)).toBe(true);
          expect(line.a).not.toBe(line.b);
        }
      });

      it('every blob carries a Greek label and a closed outline of at least three vertices', () => {
        for (const blob of sketch.blobs) {
          expect(blob.label.length).toBeGreaterThan(0);
          expect(blob.path.length).toBeGreaterThanOrEqual(3);
        }
      });

      it('builds the same sketch (same names, same shape) on every call', () => {
        const again = preset.build();
        expect(again.points.map((p) => p.name)).toEqual(sketch.points.map((p) => p.name));
        expect(again.lines.length).toBe(sketch.lines.length);
      });
    });
  }
});

/**
 * The marks are the whole point of a schematic (stage-3 brief): a preset with everything
 * solid and unmarked would not show what its configuration actually states. Each entry
 * below names the relation the six reference problems state and checks the built sketch
 * actually carries the mark for it, by point name rather than array position — resilient
 * to reordering `build()`'s internal calls.
 */
function lineByNames(sketch: Sketch, nameA: string, nameB: string) {
  const byId = new Map(sketch.points.map((p) => [p.id, p.name]));
  const line = sketch.lines.find((l) => {
    const a = byId.get(l.a);
    const b = byId.get(l.b);
    return (a === nameA && b === nameB) || (a === nameB && b === nameA);
  });
  if (!line) throw new Error(`no line ${nameA}-${nameB} in this preset`);
  return line;
}

describe('every configuration marks the relation its statement names', () => {
  it('1. two perpendiculars to a plane: nothing is occluded, so A1B1 and the perpendiculars all stay solid', () => {
    const sketch = getSketchPreset('plane-perpendiculars')!.build();
    // A1B1 lies in the plane, exactly like A1 and B1 themselves — a plane cloud is a
    // label, not an opaque sheet, so lying in it is not a reason to dash.
    expect(lineByNames(sketch, 'A1', 'B1').dashed).toBe(false);
    expect(lineByNames(sketch, 'A', 'A1').dashed).toBe(false);
    expect(lineByNames(sketch, 'B', 'B1').dashed).toBe(false);
  });

  it('2. triangle cut by a parallel line: EF and BC both carry a parallel chevron', () => {
    const sketch = getSketchPreset('triangle-parallel-cut')!.build();
    expect(lineByNames(sketch, 'E', 'F').parallelMarks).toBeGreaterThan(0);
    expect(lineByNames(sketch, 'B', 'C').parallelMarks).toBeGreaterThan(0);
  });

  it('3. a line crossing a plane: CC1 ∥ BB1 are marked, and the A-C1-B1 trace stays solid', () => {
    const sketch = getSketchPreset('plane-crossing-line')!.build();
    expect(lineByNames(sketch, 'C', 'C1').parallelMarks).toBeGreaterThan(0);
    expect(lineByNames(sketch, 'B', 'B1').parallelMarks).toBeGreaterThan(0);
    expect(lineByNames(sketch, 'C', 'C1').parallelMarks).toBe(lineByNames(sketch, 'B', 'B1').parallelMarks);
    // The trace lies in the plane, same as its own endpoints — not a reason to dash.
    expect(lineByNames(sketch, 'C1', 'A').dashed).toBe(false);
    expect(lineByNames(sketch, 'A', 'B1').dashed).toBe(false);
  });

  it('4. square and trapezoid: every square side has an equal-length tick, AD and KL are marked and genuinely parallel, MKLN is a true parallelogram, and BC is dashed behind the square', () => {
    const sketch = getSketchPreset('square-trapezoid')!.build();
    for (const [a, b] of [
      ['M', 'K'],
      ['K', 'L'],
      ['L', 'N'],
      ['N', 'M'],
    ] as const) {
      expect(lineByNames(sketch, a, b).equalMarks).toBeGreaterThan(0);
    }
    expect(lineByNames(sketch, 'D', 'A').parallelMarks).toBeGreaterThan(0);
    expect(lineByNames(sketch, 'K', 'L').parallelMarks).toBeGreaterThan(0);

    const byName = new Map(sketch.points.map((p) => [p.name, p] as const));
    const at = (name: string) => {
      const point = byName.get(name);
      if (!point) throw new Error(`no point ${name}`);
      return [point.x, point.y] as const;
    };
    const [, ay] = at('A');
    const [, dy] = at('D');
    const [kx, ky] = at('K');
    const [lx, ly] = at('L');
    // AD and KL are actually horizontal and mutually parallel, not just chevron-marked.
    expect(ay).toBeCloseTo(dy);
    expect(ky).toBeCloseTo(ly);

    const [mx, my] = at('M');
    const [nx, ny] = at('N');
    // MKLN is a real parallelogram (M-K ∥ N-L, M-N ∥ K-L) rather than an axis-aligned
    // square parallel to the picture plane — the drawing must not contradict the
    // statement that the square does not lie in the trapezoid's plane.
    expect(kx - mx).toBeCloseTo(lx - nx);
    expect(ky - my).toBeCloseTo(ly - ny);
    expect(nx - mx).toBeCloseTo(lx - kx);
    expect(ny - my).toBeCloseTo(ly - ky);
    // Not axis-aligned: the "receding" side is drawn at an angle, not straight up.
    expect(kx - mx).not.toBeCloseTo(0);

    // The square and trapezoid overlap where M/N meet B/C, reading as one configuration
    // rather than two shapes stacked with a gap between them.
    const [bx, by] = at('B');
    const [cx, cy] = at('C');
    expect(Math.hypot(mx - bx, my - by)).toBeLessThan(2);
    expect(Math.hypot(nx - cx, ny - cy)).toBeLessThan(2);

    // BC is the one genuinely hidden edge — behind the square's plane — and is dashed;
    // nothing else in this configuration is.
    expect(lineByNames(sketch, 'B', 'C').dashed).toBe(true);
    for (const [a, b] of [
      ['M', 'K'],
      ['K', 'L'],
      ['L', 'N'],
      ['N', 'M'],
      ['A', 'B'],
      ['C', 'D'],
      ['A', 'D'],
    ] as const) {
      expect(lineByNames(sketch, a, b).dashed).toBe(false);
    }
  });

  it('5. three parallel segments: AA1, MM1, BB1 share one parallel mark, and the in-plane trace stays solid', () => {
    const sketch = getSketchPreset('three-parallels')!.build();
    const marks = [
      lineByNames(sketch, 'A', 'A1').parallelMarks,
      lineByNames(sketch, 'M', 'M1').parallelMarks,
      lineByNames(sketch, 'B', 'B1').parallelMarks,
    ];
    expect(marks.every((m) => m > 0)).toBe(true);
    expect(new Set(marks).size).toBe(1);
    // The trace lies in the plane, same as its own endpoints — not a reason to dash.
    expect(lineByNames(sketch, 'A1', 'M1').dashed).toBe(false);
    expect(lineByNames(sketch, 'M1', 'B1').dashed).toBe(false);
  });

  it('6. quadrilateral midpoints: each half-side is tick-marked equal, the far side is dashed, EMFN stays unmarked', () => {
    const sketch = getSketchPreset('quad-midpoints')!.build();
    for (const [a, b] of [
      ['A', 'E'],
      ['E', 'D'],
      ['D', 'M'],
      ['M', 'C'],
      ['C', 'F'],
      ['F', 'B'],
      ['B', 'N'],
      ['N', 'A'],
    ] as const) {
      expect(lineByNames(sketch, a, b).equalMarks).toBeGreaterThan(0);
    }
    expect(lineByNames(sketch, 'D', 'M').dashed).toBe(true);
    expect(lineByNames(sketch, 'M', 'C').dashed).toBe(true);
    for (const [a, b] of [
      ['E', 'M'],
      ['M', 'F'],
      ['F', 'N'],
      ['N', 'E'],
    ] as const) {
      const line = lineByNames(sketch, a, b);
      expect(line.dashed).toBe(false);
      expect(line.equalMarks).toBe(0);
    }
  });
});

describe('getSketchPreset', () => {
  it('finds every preset in the list by its own id, and nothing for an unknown id', () => {
    for (const preset of SKETCH_PRESETS) {
      expect(getSketchPreset(preset.id)).toBe(preset);
    }
    expect(getSketchPreset('not-a-real-preset')).toBeUndefined();
  });
});
