import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as n } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { angleEquilateral, angleScaledRays } from './angleMetric';
import { metricCongruentRightTriangles } from './elementaryMetric';
import { regularSideAltitude } from './regularMetric';
import { metricEqualSegment } from './parallelTransport';

const metric = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: n(value) });
describe('structural metric and angle consequences', () => {
  it('shares a hypotenuse only with both right angles and checked corresponding equal legs', () => {
    for (const size of ['1/7', '2', 'sqrt(3)']) {
      const snapshot = createFigureSnapshot(templateScene('cube', { a: size }), [], {}, {})!;
      const sq = radSquare(n(size));
      const facts: Claim[] = [
        { kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'C'] },
        { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'A1'] },
        ...[
          ['B', 'A'],
          ['B', 'C'],
          ['A', 'A1'],
        ].map(([a, b]): Claim => ({ kind: 'length-sq', segment: [a, b], value: sq })),
      ];
      const binding = {
        kind: 'metric.congruent-right-triangles' as const,
        first: ['B', 'A', 'C'] as const,
        second: ['A', 'B', 'A1'] as const,
      };
      const checked = metricCongruentRightTriangles.check(snapshot, binding, facts);
      expect(checked?.outputs).toEqual([{ kind: 'equal-length', first: ['A', 'C'], second: ['A1', 'B'] }]);
      for (let i = 0; i < facts.length; i++)
        expect(
          metricCongruentRightTriangles.check(
            snapshot,
            binding,
            facts.filter((_, j) => i !== j),
          ),
        ).toBeNull();
      const transferred = metricEqualSegment.check(snapshot, { kind: 'metric.equal-segment', first: ['C', 'A'], second: ['B', 'A1'] }, [
        checked!.outputs[0],
        { kind: 'length-sq', segment: ['A', 'C'], value: radMul(n('2'), sq) },
      ]);
      expect(transferred?.outputs.every((c) => holds(snapshot, c))).toBe(true);
      expect(
        metricEqualSegment.check(snapshot, { kind: 'metric.equal-segment', first: ['C', 'A'], second: ['B', 'A1'] }, [
          { kind: 'parallel-directions', first: ['A', 'C'], second: ['A1', 'B'] },
          { kind: 'length-sq', segment: ['A', 'C'], value: radMul(n('2'), sq) },
        ]),
      ).toBeNull();
    }
    const box = createFigureSnapshot(templateScene('box', { a: '2', b: '3', c: '4' }), [], {}, {})!;
    expect(
      metricCongruentRightTriangles.check(
        box,
        { kind: 'metric.congruent-right-triangles', first: ['A', 'B', 'D'], second: ['A', 'B', 'A1'] },
        [
          { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
          { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'A1'] },
          metric('A', 'B', '4'),
          metric('A', 'D', '9'),
          metric('A', 'A1', '16'),
        ],
      ),
    ).toBeNull();
  });
  it.each(['1/7', '2', 'sqrt(3)'])('compares two right triangles without measuring their common leg at scale %s', (size) => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: size }), [], {}, {})!;
    const binding = {
      kind: 'metric.congruent-right-triangles' as const,
      first: ['C', 'B', 'C1'] as const,
      second: ['C', 'D', 'C1'] as const,
    };
    const right: Claim[] = [
      { kind: 'orthogonal-directions', first: ['C', 'B'], second: ['C', 'C1'] },
      { kind: 'orthogonal-directions', first: ['C', 'D'], second: ['C', 'C1'] },
    ];
    const equality: Claim = { kind: 'equal-length', first: ['B', 'C'], second: ['C', 'D'] };
    const squared = radSquare(n(size));
    const firstLength: Claim = { kind: 'length-sq', segment: ['B', 'C'], value: squared };
    const secondLength: Claim = { kind: 'length-sq', segment: ['C', 'D'], value: squared };
    const commonLength: Claim = { kind: 'length-sq', segment: ['C', 'C1'], value: squared };
    const output = { kind: 'equal-length', first: ['B', 'C1'], second: ['C1', 'D'] };
    for (const evidence of [[equality], [firstLength, secondLength]]) {
      const premises = [...right, ...evidence];
      expect(metricCongruentRightTriangles.check(snapshot, binding, premises)?.outputs).toEqual([output]);
      premises.forEach((_, index) => {
        expect(
          metricCongruentRightTriangles.check(
            snapshot,
            binding,
            premises.filter((_, at) => at !== index),
          ),
        ).toBeNull();
      });
    }
    expect(metricCongruentRightTriangles.check(snapshot, binding, [...right, firstLength, commonLength, secondLength])?.outputs).toEqual([
      output,
    ]);
  });
  it('reads sixty degrees from equal checked sides and rejects every missing side', () => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], {}, {})!;
    const facts = [metric('A', 'C', '8'), metric('A', 'B1', '8'), metric('C', 'B1', '8')];
    const binding = { kind: 'angle.equilateral' as const, at: 'A', a: 'C', b: 'B1' };
    const checked = angleEquilateral.check(snapshot, binding, facts);
    expect(checked?.outputs).toEqual([
      { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'C', second: 'B1' }, value: { cosSquared: n('1/4'), cosSign: 1 } },
    ]);
    for (let i = 0; i < 3; i++)
      expect(
        angleEquilateral.check(
          snapshot,
          binding,
          facts.filter((_, j) => i !== j),
        ),
      ).toBeNull();
    expect(angleEquilateral.check(snapshot, binding, [...facts.slice(0, 2), metric('C', 'B1', '9')])).toBeNull();
  });
  it('requires all three incident squares to read their diagonal triangle and its median', () => {
    for (const size of ['1/7', '2', 'sqrt(3)']) {
      const scene = templateScene('cube', { a: size });
      scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } });
      const snapshot = createFigureSnapshot(scene, ['H'], {}, {})!;
      const squares: Claim[] = [
        { kind: 'square', cycle: ['A1', 'A', 'B', 'B1'] },
        { kind: 'square', cycle: ['B', 'C', 'D', 'A'] },
        { kind: 'square', cycle: ['A1', 'D1', 'D', 'A'] },
      ];
      const angle = { kind: 'angle.equilateral' as const, at: 'A1', a: 'B', b: 'D' };
      expect(angleEquilateral.check(snapshot, angle, squares)?.outputs[0]).toMatchObject({ value: { cosSquared: n('1/4'), cosSign: 1 } });
      const altitude = {
        kind: 'regular.side-altitude' as const,
        cycle: ['A1', 'B', 'D'] as const,
        vertex: 'A1',
        side: ['B', 'D'] as const,
        foot: 'H',
      };
      const premises: Claim[] = [
        ...squares,
        { kind: 'division', point: 'H', a: 'B', b: 'D', t: n('1/2') },
        { kind: 'on-line', point: 'H', line: ['B', 'D'] },
        { kind: 'length-sq', segment: ['B', 'D'], value: radMul(n('2'), radSquare(n(size))) },
      ];
      expect(regularSideAltitude.check(snapshot, altitude, premises)?.outputs).toContainEqual({
        kind: 'length-sq',
        segment: ['A1', 'H'],
        value: radMul(n('3/2'), radSquare(n(size))),
      });
      for (let at = 0; at < premises.length; at++) {
        if (at < squares.length)
          expect(
            angleEquilateral.check(
              snapshot,
              angle,
              squares.filter((_, i) => i !== at),
            ),
          ).toBeNull();
        expect(
          regularSideAltitude.check(
            snapshot,
            altitude,
            premises.filter((_, i) => i !== at),
          ),
        ).toBeNull();
      }
      expect(angleEquilateral.check(snapshot, angle, [squares[0], squares[1], squares[0]])).toBeNull();
    }
  });
  it('sweeps signed scales and reversed reference segments without losing the interior-angle sign', () => {
    for (const t of ['-3', '-1/7', '1/9', '2'])
      for (const u of ['-2', '-1/5', '1/11', '3']) {
        const fixed = (x: string, y: string): PointRecord => ({
          origin: 'given',
          definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n('0') } },
        });
        const snapshot = freezeSnapshot({
          points: {
            O: fixed('0', '0'),
            U: fixed('2', '0'),
            V: fixed('1', 'sqrt(3)'),
            P: fixed('10', '0'),
            X: { origin: 'given', definition: { kind: 'fixed', position: { x: n(`10+2*(${t})`), y: n('0'), z: n('0') } } },
            Y: {
              origin: 'given',
              definition: { kind: 'fixed', position: { x: n(`10+(${u})`), y: radMul(n(u), n('sqrt(3)')), z: n('0') } },
            },
          },
          planes: {},
          sources: {},
          reservedNames: [],
        });
        const angle: Claim = {
          kind: 'angle',
          target: { kind: 'rays', at: 'O', first: 'U', second: 'V' },
          value: { cosSquared: n('1/4'), cosSign: 1 },
        };
        const facts: Claim[] = [
          angle,
          { kind: 'directed-scale', first: ['P', 'X'], second: ['O', 'U'], scale: n(t) },
          { kind: 'directed-scale', first: ['Y', 'P'], second: ['V', 'O'], scale: n(u) },
        ];
        const binding = { kind: 'angle.scaled-rays' as const, at: 'P', a: 'X', b: 'Y', reference: ['O', 'U', 'V'] as const };
        const output = angleScaledRays.check(snapshot, binding, facts)?.outputs[0];
        expect([
          ...angleScaledRays.boundDiscovery!.propose(
            { snapshot, facts: facts.map((claim) => ({ key: factKey(claim), claim })), spend: () => true },
            binding,
          ),
        ]).toHaveLength(1);
        expect(output?.kind).toBe('angle');
        if (output?.kind === 'angle') {
          expect(radEq(output.value.cosSquared, n('1/4'))).toBe(true);
          expect(output.value.cosSign).toBe(t.startsWith('-') === u.startsWith('-') ? 1 : -1);
        }
        for (let i = 0; i < 3; i++)
          expect(
            angleScaledRays.check(
              snapshot,
              binding,
              facts.filter((_, j) => i !== j),
            ),
          ).toBeNull();
        expect(
          angleScaledRays.check(snapshot, binding, [
            ...facts.slice(0, 2),
            { ...facts[2], kind: 'directed-scale', first: ['Y', 'P'], second: ['O', 'V'], scale: n(u) },
          ]),
        ).toBeNull();
      }
  });

  it('takes a ray that is its own reference as scaled by one, and still needs the scale of the other ray', () => {
    const snapshot = freezeSnapshot({
      points: Object.fromEntries(
        Object.entries({ O: ['0', '0'], U: ['4', '0'], V: ['2', '2'], W: ['4', '4'] }).map(([id, [x, y]]) => [
          id,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position: { x: n(x), y: n(y), z: n('0') } } },
        ]),
      ) as Record<string, PointRecord>,
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const angle: Claim = {
      kind: 'angle',
      target: { kind: 'rays', at: 'O', first: 'U', second: 'V' },
      value: { cosSquared: n('1/2'), cosSign: 1 },
    };
    const scale: Claim = { kind: 'directed-scale', first: ['O', 'W'], second: ['O', 'V'], scale: n('2') };
    const binding = { kind: 'angle.scaled-rays' as const, at: 'O', a: 'U', b: 'W', reference: ['O', 'U', 'V'] as const };
    const output = angleScaledRays.check(snapshot, binding, [angle, scale])?.outputs[0];
    expect(output?.kind === 'angle' && radEq(output.value.cosSquared, n('1/2')) && output.value.cosSign === 1).toBe(true);
    expect(angleScaledRays.check(snapshot, binding, [angle])).toBeNull();
    expect(angleScaledRays.check(snapshot, binding, [scale])).toBeNull();
  });
});
