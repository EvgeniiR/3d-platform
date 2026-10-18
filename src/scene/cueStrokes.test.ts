import { describe, expect, it } from 'vitest';
import { rat } from '../math/rational';
import { v3int, vAdd, vScaleRat } from '../math/vec3';
import type { Cue, CueColor } from '../solve/types';
import { ownsCueStroke, uniqueCues } from './cueStrokes';

const a = v3int(0, 0, 0),
  b = v3int(4, 0, 0),
  c = v3int(0, 3, 0);
const colors: CueColor[] = ['aux', 'b', 'a', 'result', 'focus'];

describe('coincident solution strokes', () => {
  it('folds repeated calculation fragments without compounding their planes or labels', () => {
    const plane: Cue = { kind: 'plane', plane: { point: a, normal: v3int(0, 0, 1) }, color: 'aux' };
    const vector: Cue = { kind: 'vector', from: a, to: b, color: 'result', label: 'n' };
    expect(uniqueCues([plane, vector, structuredClone(plane), structuredClone(vector)])).toEqual([plane, vector]);
    const cues: Cue[] = [plane, { kind: 'segment', from: a, to: b, color: 'aux' }];
    const outlined = [{ ...plane, outline: [a, b, c] } as Cue, cues[1]];
    expect(ownsCueStroke(outlined, 1, a, b, false), 'an unprojected plane cannot suppress a projected segment').toBe(true);
  });
  it('gives every exact segment one owner across color, dash and endpoint order', () => {
    for (const color of colors)
      for (const other of colors)
        for (const dashed of [false, true])
          for (const reversed of [false, true]) {
            const cues: Cue[] = [
              { kind: 'segment', from: a, to: b, color, dashed },
              { kind: 'segment', from: reversed ? b : a, to: reversed ? a : b, color: other },
            ];
            const owners = cues.flatMap((_, index) => (ownsCueStroke(cues, index, a, b) ? [index] : []));
            expect(owners).toHaveLength(1);
            if (color === other && dashed) expect(owners).toEqual([1]);
            if (colors.indexOf(other) > colors.indexOf(color)) expect(owners).toEqual([1]);
          }
  });

  it('shares polygon and plane outlines with segments without removing the arrow', () => {
    const cues: Cue[] = [
      { kind: 'polygon', points: [a, b, c], color: 'result' },
      { kind: 'plane', plane: { point: a, normal: v3int(0, 0, 1) }, outline: [a, b, c], color: 'aux' },
      { kind: 'segment', from: b, to: a, color: 'a', dashed: true },
      { kind: 'vector', from: a, to: b, color: 'b' },
    ];
    expect(cues.map((_, index) => ownsCueStroke(cues, index, a, b))).toEqual([false, false, false, true]);
    expect(ownsCueStroke(cues, 0, b, c)).toBe(true);
  });

  it('keeps distinct exact lines however close they are on the screen', () => {
    const offset = vScaleRat(v3int(0, 1, 0), rat(1n, 10n ** 18n));
    const cues: Cue[] = [
      { kind: 'segment', from: a, to: b, color: 'a' },
      { kind: 'segment', from: vAdd(a, offset), to: vAdd(b, offset), color: 'result' },
    ];
    expect(ownsCueStroke(cues, 0, a, b)).toBe(true);
    expect(ownsCueStroke(cues, 1, vAdd(a, offset), vAdd(b, offset))).toBe(true);
  });
});
