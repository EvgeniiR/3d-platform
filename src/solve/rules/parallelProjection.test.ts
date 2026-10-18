import { describe, expect, it } from 'vitest';
import { parseExact as n } from '../../math/parse';
import { radMul, radSub, RAD_ZERO, RAD_ONE } from '../../math/rad';
import { vAdd, vScale, vSub, type V3 } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord } from '../claim/types';
import { projectionParallelDivision, projectionParallelLine, projectionParallelSegment } from './parallelProjection';

const fixed = (position: V3): PointRecord => ({ origin: 'given', definition: { kind: 'fixed', position } });
const p = (x: string, y: string, z: string): V3 => ({ x: n(x), y: n(y), z: n(z) });
const member = (point: string): Claim => ({ kind: 'in-plane', point, plane: 'plane' });

describe('checked parallel projection school lemmas', () => {
  it('preserves arbitrary signed shares over oblique affine families without extracting a metric from coordinates', () => {
    for (const share of ['-3', '-1/3', '1/5', '1/2', '4/3', '5'])
      for (const shear of ['-2', '0', '3/2']) {
        const t = n(share),
          w = n(shear),
          A = p('1', '2', '1'),
          B = p('4', '4', '3'),
          P = vAdd(A, vScale(vSub(B, A), t));
        const project = (point: V3): V3 => ({ x: radSub(point.x, radMul(w, point.z)), y: point.y, z: RAD_ZERO });
        const snapshot = freezeSnapshot({
          points: {
            U: fixed(p('0', '0', '0')),
            V: fixed({ x: w, y: RAD_ZERO, z: RAD_ONE }),
            X: fixed(p('1', '0', '0')),
            Y: fixed(p('0', '1', '0')),
            A: fixed(A),
            B: fixed(B),
            P: fixed(P),
            AF: fixed(project(A)),
            BF: fixed(project(B)),
            PF: fixed(project(P)),
          },
          planes: { plane: { triple: ['U', 'X', 'Y'] } },
          sources: {},
          reservedNames: [],
        });
        const axis = ['U', 'V'] as const;
        const facts: Claim[] = [
          { kind: 'division', point: 'P', a: 'A', b: 'B', t },
          member('U'),
          { kind: 'not-in-plane', point: 'V', plane: 'plane' },
          member('AF'),
          { kind: 'parallel-directions', first: ['A', 'AF'], second: axis },
          member('BF'),
          { kind: 'parallel-directions', first: ['B', 'BF'], second: axis },
          member('PF'),
          { kind: 'parallel-directions', first: ['P', 'PF'], second: axis },
        ];
        const binding = {
          kind: 'projection.parallel-division',
          point: 'P',
          a: 'A',
          b: 'B',
          foot: 'PF',
          firstFoot: 'AF',
          secondFoot: 'BF',
          direction: axis,
          plane: 'plane',
        } as const;
        const result = projectionParallelDivision.check(snapshot, binding, facts);
        expect(result, `${share}/${shear}`).not.toBeNull();
        expect(result!.outputs[0]).toEqual({ kind: 'division', point: 'PF', a: 'AF', b: 'BF', t });
        expect(result!.outputs.every((claim) => holds(snapshot, claim))).toBe(true);
        for (let i = 0; i < facts.length; i++)
          expect(
            projectionParallelDivision.check(
              snapshot,
              binding,
              facts.filter((_, j) => i !== j),
            ),
          ).toBeNull();
        expect(
          projectionParallelDivision.check(snapshot, binding, [...facts, { kind: 'division', point: 'PF', a: 'AF', b: 'BF', t }]),
        ).toBeNull();
        const lineFacts: Claim[] = [{ kind: 'on-line', point: 'P', line: ['A', 'B'] }, ...facts.slice(1)];
        const line = projectionParallelLine.check(snapshot, { ...binding, kind: 'projection.parallel-line' }, lineFacts);
        expect(line!.outputs).toEqual([{ kind: 'on-line', point: 'PF', line: ['AF', 'BF'] }]);
        expect(line!.outputs.some((claim) => claim.kind === 'division')).toBe(false);
      }
  });

  it('requires an in-plane segment direction before equating a segment with its projection', () => {
    const snapshot = freezeSnapshot({
      points: {
        U: fixed(p('0', '0', '0')),
        V: fixed(p('1', '0', '1')),
        X: fixed(p('1', '0', '0')),
        Y: fixed(p('0', '1', '0')),
        A: fixed(p('2', '3', '1')),
        B: fixed(p('5', '5', '1')),
        AF: fixed(p('1', '3', '0')),
        BF: fixed(p('4', '5', '0')),
        C: fixed(p('0', '0', '0')),
        D: fixed(p('3', '2', '0')),
      },
      planes: { plane: { triple: ['U', 'X', 'Y'] } },
      sources: {},
      reservedNames: [],
    });
    const binding = {
      kind: 'projection.parallel-segment',
      first: ['A', 'B'],
      second: ['AF', 'BF'],
      reference: ['C', 'D'],
      direction: ['U', 'V'],
      plane: 'plane',
    } as const;
    const facts: Claim[] = [
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
      member('C'),
      member('D'),
      member('U'),
      { kind: 'not-in-plane', point: 'V', plane: 'plane' },
      member('AF'),
      { kind: 'parallel-directions', first: ['A', 'AF'], second: ['U', 'V'] },
      member('BF'),
      { kind: 'parallel-directions', first: ['B', 'BF'], second: ['U', 'V'] },
    ];
    const result = projectionParallelSegment.check(snapshot, binding, facts);
    expect(result?.outputs[0]).toEqual({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['AF', 'BF'] });
    for (let i = 0; i < facts.length; i++)
      expect(
        projectionParallelSegment.check(
          snapshot,
          binding,
          facts.filter((_, j) => i !== j),
        ),
      ).toBeNull();
    expect(projectionParallelSegment.check(snapshot, { ...binding, reference: ['U', 'V'] }, facts)).toBeNull();
  });
});
