import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact } from '../../math/parse';
import { parallelMidpointTransfer, parallelPerpendicularTransfer, metricEqualSegment } from './parallelTransport';

const n = parseExact;
function fixture(width = '6', height = '4') {
  const fixed = (x: string, y: string, z: string): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
  });
  return freezeSnapshot({
    points: {
      A: fixed('0', '0', '0'),
      B: fixed(width, '0', '0'),
      P: fixed('0', '0', height),
      Q: fixed(width, '0', height),
      D: fixed('0', '3', '0'),
      X: fixed('0', '0', '0'),
      H: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      M: { origin: 'given', definition: { kind: 'midpoint', a: 'P', b: 'Q' } },
    },
    planes: { base: { triple: ['A', 'B', 'D'] } },
    sources: {},
    reservedNames: [],
  });
}
const translation: Claim = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['P', 'Q'] };
const half = n('1/2');
const midpoints: Claim[] = [
  translation,
  { kind: 'division', point: 'H', a: 'A', b: 'B', t: half },
  { kind: 'division', point: 'M', a: 'P', b: 'Q', t: half },
];
const midpointBinding: RuleBinding = { kind: 'parallel.midpoint-transfer', a: 'A', b: 'B', p: 'P', q: 'Q', h: 'H', m: 'M' };

function check(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const checked = rule.check(snapshot, binding, premises);
  expect(checked).not.toBeNull();
  checked!.outputs.forEach((output) => expect(holds(snapshot, output)).toBe(true));
  for (let index = 0; index < premises.length; index++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_claim, at) => at !== index),
      ),
      `missing premise ${index}`,
    ).toBeNull();
  expect(rule.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
  return checked!.outputs;
}

describe('parallel and metric transport', () => {
  it('derives the directed midpoint translation for signed and radical edge directions', () => {
    for (const width of ['1/9', '6', '-6', 'sqrt(2)'])
      for (const height of ['1/7', '4', '-4', 'sqrt(3)']) {
        const snapshot = fixture(width, height);
        expect(check(parallelMidpointTransfer, snapshot, midpointBinding, midpoints)).toEqual([
          { kind: 'equal-directed-segments', first: ['H', 'M'], second: ['A', 'P'] },
          { kind: 'parallel-directions', first: ['H', 'M'], second: ['A', 'P'] },
        ]);
        check(parallelMidpointTransfer, snapshot, { ...midpointBinding, a: 'B', b: 'A', p: 'Q', q: 'P' }, [
          { kind: 'equal-directed-segments', first: ['B', 'A'], second: ['Q', 'P'] },
          midpoints[1],
          midpoints[2],
        ]);
      }
  });
  it('requires midpoint evidence even for coincident authored midpoint positions', () => {
    const snapshot = fixture();
    const { id: _id, ...input } = snapshot;
    const fixed = freezeSnapshot({
      ...input,
      points: { ...snapshot.points, H: { origin: 'given', definition: { kind: 'fixed', position: { x: n('3'), y: n('0'), z: n('0') } } } },
    });
    expect(holds(fixed, { kind: 'equal-directed-segments', first: ['H', 'M'], second: ['A', 'P'] })).toBe(true);
    expect(parallelMidpointTransfer.check(fixed, midpointBinding, [translation, midpoints[2]])).toBeNull();
    expect(
      parallelMidpointTransfer.check(snapshot, midpointBinding, [
        { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['Q', 'P'] },
        midpoints[1],
        midpoints[2],
      ]),
    ).toBeNull();
    expect(
      parallelMidpointTransfer.check(snapshot, midpointBinding, [
        { kind: 'parallel-directions', first: ['A', 'B'], second: ['P', 'Q'] },
        midpoints[1],
        midpoints[2],
      ]),
    ).toBeNull();
    for (const t of ['-1', '0', '1/3', '1', '2'])
      expect(
        parallelMidpointTransfer.check(snapshot, midpointBinding, [
          translation,
          { kind: 'division', point: 'H', a: 'A', b: 'B', t: n(t) },
          midpoints[2],
        ]),
      ).toBeNull();
  });
  it('transfers perpendicularity with either established relation and either normal orientation', () => {
    const snapshot = fixture();
    for (const relation of [translation, { kind: 'parallel-directions', first: ['Q', 'P'], second: ['B', 'A'] } satisfies Claim])
      for (const normal of [
        ['A', 'D'],
        ['D', 'A'],
      ] as const)
        check(
          parallelPerpendicularTransfer,
          snapshot,
          { kind: 'parallel.perpendicular-transfer', first: ['A', 'B'], second: ['P', 'Q'], normal },
          [relation, { kind: 'orthogonal-directions', first: normal, second: ['B', 'A'] }],
        );
  });
  it('transfers unsigned lengths through directed equality in either endpoint order', () => {
    const snapshot = fixture();
    const metric: Claim = { kind: 'length-sq', segment: ['B', 'A'], value: n('36') };
    const binding: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['P', 'Q'] };
    check(metricEqualSegment, snapshot, binding, [translation, metric]);
    check(metricEqualSegment, snapshot, { ...binding, first: ['P', 'Q'], second: ['A', 'B'] }, [
      translation,
      { kind: 'length-sq', segment: ['P', 'Q'], value: n('36') },
    ]);
    expect(holds(snapshot, { kind: 'length-sq', segment: ['Q', 'P'], value: n('36') })).toBe(true);
    check(metricEqualSegment, snapshot, { ...binding, second: ['Q', 'P'] }, [translation, metric]);
    expect(
      metricEqualSegment.check(snapshot, binding, [{ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['Q', 'P'] }, metric]),
    ).toBeNull();
    expect(
      metricEqualSegment.check(snapshot, binding, [{ kind: 'parallel-directions', first: ['A', 'B'], second: ['P', 'Q'] }, metric]),
    ).toBeNull();
    for (const value of ['0', '-36', '35'])
      expect(metricEqualSegment.check(snapshot, binding, [translation, { ...metric, value: n(value) }])).toBeNull();
  });
  it('rejects zero-length carriers even when their semantic endpoints differ', () => {
    const snapshot = fixture();
    expect(
      parallelPerpendicularTransfer.check(
        snapshot,
        { kind: 'parallel.perpendicular-transfer', first: ['A', 'X'], second: ['P', 'Q'], normal: ['A', 'D'] },
        [
          { kind: 'parallel-directions', first: ['A', 'X'], second: ['P', 'Q'] },
          { kind: 'orthogonal-directions', first: ['A', 'X'], second: ['A', 'D'] },
        ],
      ),
    ).toBeNull();
    expect(parallelMidpointTransfer.check(fixture('6', '0'), midpointBinding, midpoints)).toBeNull();
  });
  it('enumerates the same directed midpoint transfers for equivalent equality spellings', () => {
    const snapshot = fixture();
    const proposals = (equality: Claim) => [
      ...parallelMidpointTransfer.propose({
        snapshot,
        facts: [equality, ...midpoints.slice(1)].map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => true,
      }),
    ];
    const canonical = proposals(translation);
    expect(canonical).toHaveLength(4);
    for (const equality of [
      { kind: 'equal-directed-segments', first: ['P', 'Q'], second: ['A', 'B'] },
      { kind: 'equal-directed-segments', first: ['B', 'A'], second: ['Q', 'P'] },
      { kind: 'equal-directed-segments', first: ['Q', 'P'], second: ['B', 'A'] },
    ] satisfies Claim[])
      expect(proposals(equality)).toEqual(canonical);
  });
  it('enumerates only indexed joins and stops as soon as its charge is refused', () => {
    const snapshot = fixture();
    const facts: Claim[] = [
      ...midpoints,
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
      { kind: 'length-sq', segment: ['A', 'B'], value: n('36') },
    ];
    for (const rule of [parallelMidpointTransfer, parallelPerpendicularTransfer, metricEqualSegment]) {
      let charges = 0;
      const proposals = [
        ...rule.propose({
          snapshot,
          facts: facts.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => {
            charges++;
            return true;
          },
        }),
      ];
      expect(proposals.length).toBeGreaterThan(0);
      expect(charges).toBeGreaterThan(facts.length);
      for (const proposal of proposals) {
        const premises = proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!);
        expect(rule.check(snapshot, proposal.binding, premises)).not.toBeNull();
      }
      for (const cap of [0, 1, facts.length]) {
        let used = 0;
        expect([
          ...rule.propose({ snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => ++used <= cap }),
        ]).toEqual([]);
        expect(used).toBe(cap + 1);
      }
    }
  });
});
