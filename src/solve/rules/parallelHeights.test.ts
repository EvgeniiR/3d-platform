import { describe, expect, it } from 'vitest';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, RAD_ZERO, radAdd, radEq, radMul, radSquare, radSub } from '../../math/rad';
import type { Claim, PointRecord } from '../claim/types';
import { metricParallelHeights } from './parallelHeights';
import { holds } from '../claim/truth';

function fixture(s: string, t: string, reverse: boolean) {
  const share = q(s),
    other = q(t);
  const fixed = (x: string, z: string): PointRecord => ({
    origin: 'given',
    definition: {
      kind: 'fixed',
      position: { x: q(x), y: RAD_ZERO, z: q(z) },
    },
  });
  const division = (a: string, b: string, value: ReturnType<typeof q>): PointRecord => ({
    origin: 'given',
    definition: {
      kind: 'division',
      a: reverse ? b : a,
      b: reverse ? a : b,
      t: reverse ? radSub(RAD_ONE, value) : value,
    },
  });
  const first = s === '0' ? 'A' : s === '1' ? 'A1' : 'M',
    second = t === '0' ? 'B' : t === '1' ? 'B1' : 'N';
  const definition = { kind: 'division', a: 'B', b: 'B1', t: share } as const;
  const helper = s === '0' ? 'B' : s === '1' ? 'B1' : radEq(share, other) ? second : auxiliaryId(definition);
  const points: Record<string, PointRecord> = {
    A: fixed('0', '0'),
    B: fixed('3', '0'),
    A1: fixed('0', '12'),
    B1: fixed('3', '12'),
    M: division('A', 'A1', share),
    N: division('B', 'B1', other),
    C: {
      origin: 'given',
      definition: {
        kind: 'fixed',
        position: { x: RAD_ZERO, y: q('4'), z: RAD_ZERO },
      },
    },
  };
  if (helper.startsWith('aux:')) points[helper] = { origin: 'auxiliary', definition };
  const snapshot = freezeSnapshot({ points, planes: { base: { triple: ['A', 'B', 'C'] } }, sources: {}, reservedNames: [] });
  const facts: Claim[] = [];
  for (const point of [first, second])
    if (point === 'M' || point === 'N') {
      const d = points[point].definition;
      if (d.kind === 'division') facts.push({ ...d, point });
    }
  if (points[helper]?.origin === 'auxiliary') facts.push({ ...definition, point: helper });
  facts.push(
    { kind: 'equal-directed-segments', first: ['A', 'A1'], second: ['B', 'B1'] },
    { kind: 'line-perp-plane', line: ['A', 'A1'], plane: 'base' },
    { kind: 'line-perp-plane', line: ['B', 'B1'], plane: 'base' },
    { kind: 'in-plane', point: 'A', plane: 'base' },
    { kind: 'in-plane', point: 'B', plane: 'base' },
    { kind: 'length-sq', segment: ['A', 'B'], value: q('9') },
    { kind: 'length-sq', segment: ['A', 'A1'], value: q('144') },
  );
  return {
    snapshot,
    facts,
    binding: {
      kind: 'metric.parallel-heights',
      first,
      second,
      firstFoot: 'A',
      secondFoot: 'B',
      firstTop: 'A1',
      secondTop: 'B1',
      helper,
      plane: 'base',
    } as const,
    expected: radAdd(q('9'), radMul(q('144'), radSquare(radSub(share, other)))),
  };
}
describe('parallel edge height differences', () => {
  it('derives sides across signed, equal, endpoint and reversed authored shares without admitting measured answers', () => {
    for (const s of ['-1/3', '0', '1/4', '1', '3/2'])
      for (const t of ['-1/3', '0', '1/2', '1', '3/2'])
        for (const reverse of [false, true]) {
          const { snapshot, facts, binding, expected } = fixture(s, t, reverse);
          const result = metricParallelHeights.check(snapshot, binding, facts);
          expect(result, JSON.stringify({ s, t, reverse })).not.toBeNull();
          expect(result!.introduces).toEqual([]);
          for (const claim of result!.outputs) expect(holds(snapshot, claim)).toBe(true);
          expect(result!.outputs[0].kind === 'length-sq' && radEq(result!.outputs[0].value, expected)).toBe(true);
          for (let at = 0; at < facts.length; at++)
            expect(
              metricParallelHeights.check(
                snapshot,
                binding,
                facts.filter((_f, index) => index !== at),
              ),
            ).toBeNull();
        }
  });
});
