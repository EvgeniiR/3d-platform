import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { parseExact as n } from '../../math/parse';
import { RAD_ONE, radAbs, radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { resolvePoint, holds } from '../claim/truth';
import type { Claim, LineRef, RuleBinding, RuleSpec } from '../claim/types';
import { fixed } from '../claim/core.testSupport';
import { v3int, vScale } from '../../math/vec3';
import { createFigureSnapshot } from './figureSources';
import {
  hypotenuseComparison,
  isoscelesNonorthogonal,
  dividedChordsUnequal,
  scaledLengthsUnequal,
  pythagorasExclusion,
  equidistantAxis,
  planeNonorthogonal,
} from './qualitativeRelations';
function fixture(h = '6', t = '1/3', u = '1/2') {
  let scene = templateScene('pyramid', { n: '3', a: '6', h, origin: 'center' });
  for (const [name, a, b, share] of [
    ['K', 'S', 'A', t],
    ['L', 'S', 'B', u],
    ['P', 'C', 'A', t],
    ['Q', 'C', 'B', u],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t: share } }).scene;
  const snapshot = createFigureSnapshot(scene, ['K', 'L', 'P', 'Q'], {}, {});
  if (!snapshot) throw Error('source');
  const length = (a: string, b: string): Claim => ({
    kind: 'length-sq',
    segment: [a, b],
    value: vLenSq(vSub(resolvePoint(snapshot, a)!, resolvePoint(snapshot, b)!)),
  });
  const divisions: Claim[] = [
    ['K', 'S', 'A', t],
    ['L', 'S', 'B', u],
    ['P', 'C', 'A', t],
    ['Q', 'C', 'B', u],
  ].map(([point, a, b, t]) => ({ kind: 'division', point, a, b, t: n(t) }));
  return { snapshot, length, divisions };
}
function complete(rule: RuleSpec, snapshot: ReturnType<typeof fixture>['snapshot'], binding: RuleBinding, facts: Claim[]) {
  const checked = rule.check(snapshot, binding, facts);
  expect(checked).not.toBeNull();
  for (const claim of checked!.outputs) expect(holds(snapshot, claim)).toBe(true);
  for (let i = 0; i < facts.length; i++)
    expect(
      rule.check(
        snapshot,
        binding,
        facts.filter((_, j) => i !== j),
      ),
    ).toBeNull();
  return checked!;
}
it('compares divided chords over rational shares and heights with complete cosine-law premises', () => {
  for (const h of ['2', '6', '9/2'])
    for (const t of ['1/5', '1/3', '3/4'])
      for (const u of ['1/4', '1/2', '4/5']) {
        const { snapshot, length, divisions } = fixture(h, t, u);
        complete(
          dividedChordsUnequal,
          snapshot,
          {
            kind: 'relation.divided-chords-unequal',
            first: ['S', 'A', 'B'],
            second: ['C', 'A', 'B'],
            firstChord: ['K', 'L'],
            secondChord: ['P', 'Q'],
          },
          [
            ...divisions.slice(0, 2),
            length('S', 'A'),
            length('S', 'B'),
            length('A', 'B'),
            ...divisions.slice(2),
            length('C', 'A'),
            length('C', 'B'),
            { kind: 'noncollinear', triangle: ['S', 'A', 'B'] },
            { kind: 'noncollinear', triangle: ['C', 'A', 'B'] },
          ],
        );
      }
  const { snapshot, length, divisions } = fixture('6', '1/3', '1/3');
  expect(
    dividedChordsUnequal.check(
      snapshot,
      {
        kind: 'relation.divided-chords-unequal',
        first: ['S', 'A', 'B'],
        second: ['C', 'A', 'B'],
        firstChord: ['K', 'L'],
        secondChord: ['P', 'Q'],
      },
      [
        ...divisions.slice(0, 2),
        length('S', 'A'),
        length('S', 'B'),
        length('A', 'B'),
        ...divisions.slice(2),
        length('C', 'A'),
        length('C', 'B'),
        { kind: 'noncollinear', triangle: ['S', 'A', 'B'] },
        { kind: 'noncollinear', triangle: ['C', 'A', 'B'] },
      ],
    ),
  ).toBeNull();
});
it('compares absolute directed scales and rejects opposite equal scales or degeneracy', () => {
  const { snapshot } = fixture();
  const binding: RuleBinding = { kind: 'relation.scaled-lengths-unequal', first: ['S', 'K'], second: ['S', 'L'], reference: ['S', 'A'] };
  // Isolated hypotheses are checked algebraically; realization validation remains an independent gate.
  for (const x of ['-2', '-1/2', '1/3', '2'])
    for (const y of ['-2', '-1/2', '1/3', '2']) {
      const current = freezeSnapshot({
        points: {
          S: fixed(0, 0, 0),
          A: fixed(1, 0, 0),
          K: { origin: 'given', definition: { kind: 'fixed', position: vScale(v3int(1, 0, 0), n(x)) } },
          L: { origin: 'given', definition: { kind: 'fixed', position: vScale(v3int(1, 0, 0), n(y)) } },
        },
        planes: {},
        sources: {},
        reservedNames: [],
      });
      const facts: Claim[] = [
        { kind: 'directed-scale', first: ['S', 'K'], second: ['S', 'A'], scale: n(x) },
        { kind: 'directed-scale', first: ['S', 'L'], second: ['S', 'A'], scale: n(y) },
      ];
      expect(!!scaledLengthsUnequal.check(current, binding, facts)).toBe(!radEq(radAbs(n(x)), radAbs(n(y))));
    }
  expect(
    scaledLengthsUnequal.check(snapshot, binding, [
      { kind: 'directed-scale', first: ['S', 'K'], second: ['S', 'A'], scale: n('0') },
      { kind: 'directed-scale', first: ['S', 'L'], second: ['S', 'A'], scale: RAD_ONE },
    ]),
  ).toBeNull();
});
it('retains both equal-distance pairs and all perpendicular-plane contradiction guards', () => {
  const { snapshot, length } = fixture();
  complete(
    equidistantAxis,
    snapshot,
    { kind: 'relation.equidistant-axis', axis: ['S', 'C'], ends: ['A', 'B'] },
    [
      ['S', 'A'],
      ['S', 'B'],
      ['C', 'A'],
      ['C', 'B'],
    ].map(([a, b]) => length(a, b)),
  );
  complete(pythagorasExclusion, snapshot, { kind: 'relation.pythagoras-exclusion', at: 'S', a: 'C', b: 'A' }, [
    length('S', 'C'),
    length('S', 'A'),
    length('C', 'A'),
  ]);
  const plane = 'test-plane',
    s = freezeSnapshot({ ...snapshot, planes: { [plane]: { triple: ['S', 'A', 'B'] } } });
  const facts: Claim[] = [
    { kind: 'orthogonal-directions', first: ['S', 'C'], second: ['A', 'B'] },
    { kind: 'not-orthogonal-directions', first: ['S', 'C'], second: ['S', 'A'] },
    { kind: 'not-parallel-directions', first: ['A', 'B'], second: ['K', 'L'] },
    ...(
      [
        ['A', 'B'],
        ['K', 'L'],
        ['S', 'A'],
      ] as LineRef[]
    ).map((line) => ({ kind: 'line-in-plane' as const, line, plane })),
  ];
  complete(
    planeNonorthogonal,
    s,
    { kind: 'relation.plane-nonorthogonal', normal: ['S', 'C'], reference: ['A', 'B'], target: ['K', 'L'], witness: ['S', 'A'], plane },
    facts,
  );
});

it('uses relational chord identities with explicit noncollinearity and refuses exterior divisions', () => {
  const { snapshot, divisions } = fixture();
  const equal = (first: LineRef, second: LineRef): Claim => ({ kind: 'equal-length', first, second });
  const facts: Claim[] = [
    ...divisions,
    equal(['S', 'A'], ['S', 'B']),
    equal(['C', 'A'], ['C', 'B']),
    { kind: 'unequal-length', first: ['S', 'A'], second: ['C', 'A'] },
    { kind: 'noncollinear', triangle: ['S', 'A', 'B'] },
    { kind: 'noncollinear', triangle: ['C', 'A', 'B'] },
  ];
  const binding: RuleBinding = {
    kind: 'relation.divided-chords-unequal',
    first: ['S', 'A', 'B'],
    second: ['C', 'A', 'B'],
    firstChord: ['K', 'L'],
    secondChord: ['P', 'Q'],
  };
  complete(dividedChordsUnequal, snapshot, binding, facts);
  const exterior = fixture('6', '-1/3', '1/2');
  const negative = [...exterior.divisions, ...facts.slice(4)];
  expect(dividedChordsUnequal.check(exterior.snapshot, binding, negative)).toBeNull();
});
it('checks genuine hypotenuse order and isosceles angle exclusions without computed lateral lengths', () => {
  const snapshot = freezeSnapshot({
    points: { O: fixed(0, 0, 0), S: fixed(0, 0, 6), A: fixed(2, 0, 0), B: fixed(0, 3, 0), C: fixed(0, 0, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  complete(
    hypotenuseComparison,
    snapshot,
    { kind: 'relation.hypotenuse-comparison', at: 'O', first: 'S', second: 'A', reference: ['O', 'B'] },
    [
      { kind: 'noncollinear', triangle: ['O', 'S', 'A'] },
      { kind: 'orthogonal-directions', first: ['O', 'S'], second: ['O', 'A'] },
      { kind: 'length-sq', segment: ['O', 'S'], value: n('36') },
      { kind: 'length-sq', segment: ['O', 'B'], value: n('9') },
    ],
  );
  const degenerate = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, A: fixed(0, 0, 0) } });
  expect(
    hypotenuseComparison.check(
      degenerate,
      { kind: 'relation.hypotenuse-comparison', at: 'O', first: 'S', second: 'A', reference: ['O', 'B'] },
      [
        { kind: 'noncollinear', triangle: ['O', 'S', 'A'] },
        { kind: 'orthogonal-directions', first: ['O', 'S'], second: ['O', 'A'] },
        { kind: 'length-sq', segment: ['O', 'S'], value: n('36') },
        { kind: 'length-sq', segment: ['O', 'B'], value: n('9') },
      ],
    ),
  ).toBeNull();
  const f = fixture();
  for (const vertex of ['S', 'C'])
    complete(isoscelesNonorthogonal, f.snapshot, { kind: 'relation.isosceles-nonorthogonal', triangle: ['S', 'A', 'C'], vertex }, [
      { kind: 'noncollinear', triangle: ['S', 'A', 'C'] },
      { kind: 'equal-length', first: ['S', 'A'], second: ['S', 'C'] },
      ...(vertex === 'S' ? [{ kind: 'length-less' as const, first: ['A', 'C'] as LineRef, second: ['S', 'A'] as LineRef }] : []),
    ]);
});
it('enumerates numeric and relational kernels through the same exact bound selectors', () => {
  const { snapshot, length, divisions } = fixture();
  const binding: RuleBinding = {
    kind: 'relation.divided-chords-unequal',
    first: ['S', 'A', 'B'],
    second: ['C', 'A', 'B'],
    firstChord: ['K', 'L'],
    secondChord: ['P', 'Q'],
  };
  const relational: Claim[] = [
    ...divisions,
    { kind: 'equal-length', first: ['S', 'A'], second: ['S', 'B'] },
    { kind: 'equal-length', first: ['C', 'A'], second: ['C', 'B'] },
    { kind: 'unequal-length', first: ['S', 'A'], second: ['C', 'A'] },
    { kind: 'noncollinear', triangle: ['S', 'A', 'B'] },
    { kind: 'noncollinear', triangle: ['C', 'A', 'B'] },
  ];
  const numeric: Claim[] = [
    ...divisions.slice(0, 2),
    length('S', 'A'),
    length('S', 'B'),
    length('A', 'B'),
    ...divisions.slice(2),
    length('C', 'A'),
    length('C', 'B'),
    ...relational.slice(-2),
  ];
  const all = [...new Map([...numeric, ...relational].map((c) => [factKey(c), c])).values()],
    byKey = new Map(all.map((claim) => [factKey(claim), { key: factKey(claim), claim, producers: [] }]));
  const proposals = [
    ...dividedChordsUnequal.boundDiscovery!.propose({ snapshot, facts: [...byKey.values()], byKey, spend: () => true }, binding),
  ];
  expect(proposals).toHaveLength(2);
  for (const proposal of proposals)
    expect(
      dividedChordsUnequal.check(
        snapshot,
        proposal.binding,
        proposal.premises.map((k) => byKey.get(k)!.claim),
      ),
    ).not.toBeNull();
});
