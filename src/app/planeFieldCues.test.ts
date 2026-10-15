import { describe, expect, it } from 'vitest';
import { v3int, type V3 } from '../math/vec3';
import { planeFieldCues } from './planeFieldCues';

const positions = new Map<string, V3>([
  ['K', v3int(0, 0, 0)],
  ['L', v3int(1, 0, 0)],
  ['S', v3int(0, 0, 2)],
  ['C', v3int(1, 1, 0)],
  ['M', v3int(0, 1, 0)],
  ['A', v3int(0, 0, 1)],
  ['B', v3int(1, 0, 1)],
  ['D', v3int(1, 1, 1)],
]);
const at = (id: string) => positions.get(id);
const kinds = (cues: ReturnType<typeof planeFieldCues>) => cues.map((cue) => cue.kind);

describe('the cues of a plane given by parallelism', () => {
  it('a point and a line: two points and the line as a segment', () => {
    const cues = planeFieldCues({ refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' }, at);
    expect(kinds(cues)).toEqual(['point', 'point', 'segment']);
    expect(cues[2]).toMatchObject({ kind: 'segment', from: positions.get('S'), to: positions.get('C') });
  });

  it('a point and two lines: the point and both lines', () => {
    const cues = planeFieldCues({ refs: ['K', 'S', 'C', 'A', 'B'], form: 'parallel-lines' }, at);
    expect(kinds(cues)).toEqual(['point', 'segment', 'segment']);
  });

  it('a point and a plane: the point and that plane as one unfilled polygon', () => {
    const cues = planeFieldCues({ refs: ['K', 'A', 'B', 'D'], form: 'parallel-plane' }, at);
    expect(kinds(cues)).toEqual(['point', 'polygon']);
    const polygon = cues[1];
    if (polygon.kind !== 'polygon') throw new Error('not a polygon');
    expect(polygon.points).toHaveLength(3);
    expect(polygon.filled).toBeFalsy();
  });

  it('never a polygon over all refs, and nothing for a plane through points or an unreadable one', () => {
    expect(planeFieldCues({ refs: ['K', 'L', 'S'] }, at)).toEqual([]);
    expect(planeFieldCues({ refs: ['K', 'L'], form: 'parallel-line' }, at)).toEqual([]);
    for (const form of ['parallel-line', 'parallel-lines'] as const) {
      const refs = form === 'parallel-line' ? ['K', 'L', 'S', 'C'] : ['K', 'S', 'C', 'A', 'B'];
      expect(kinds(planeFieldCues({ refs, form }, at))).not.toContain('polygon');
    }
  });

  it('a point that is not on the drawing is left out', () => {
    expect(kinds(planeFieldCues({ refs: ['K', 'gone', 'S', 'C'], form: 'parallel-line' }, at))).toEqual(['point', 'segment']);
  });
});
