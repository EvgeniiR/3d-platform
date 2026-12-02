import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radMul, radSub } from '../../math/rad';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, LineRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sourceAdmit } from './pilotSources';
import { sectionNativeFace, sectionNoncollinear } from './sectionIncidence';
import * as R from './sectionRatios';

const div = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: q(t) });
const scale = (first: LineRef, second: LineRef, k: string): Claim => ({ kind: 'directed-scale', first, second, scale: q(k) });
const nc = (triangle: readonly [string, string, string]): Claim => ({ kind: 'noncollinear', triangle });
const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
function pyramid(extra: readonly (readonly [string, string, string, string])[] = []) {
  const scene = templateScene('pyramid', { a: '6', h: '6', n: '4' });
  const defs = [
    ['M', 'S', 'B', '1/2'],
    ['N', 'S', 'D', '1/2'],
    ['O', 'B', 'D', '1/2'],
    ['T', 'M', 'N', '1/2'],
    ['E', 'S', 'A', '1/2'],
    ['P', 'S', 'A', '1/3'],
    ...extra,
  ];
  defs.forEach(([id, a, b, t]) => scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } }));
  return createFigureSnapshot(
    scene,
    defs.map((d) => d[0]),
    { sab: { triple: ['S', 'A', 'B'] } },
    {},
  )!;
}
function check(s: ProofSnapshot, r: RuleSpec, b: RuleBinding, p: readonly Claim[]) {
  expect(FIGURE_AUTHORITY.validate(s)).toBe(true);
  p.forEach((c) => expect(holds(s, c), factKey(c)).toBe(true));
  const answer = r.check(s, b, p);
  expect(answer, b.kind).not.toBeNull();
  answer!.outputs.forEach((c) => expect(holds(s, c), factKey(c)).toBe(true));
  for (let i = 0; i < p.length; i++) {
    const remaining = p.filter((_c, j) => i !== j),
      removed = p[i];
    // A legacy parallel premise can be removed only when the retained nonzero
    // signed scale independently certifies that very same correspondence side.
    const alternate =
      b.kind === 'section.triangle-scale' &&
      removed.kind === 'parallel-directions' &&
      remaining.some(
        (c) =>
          (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') &&
          R.directedScaleValue(c, removed.first, removed.second) !== null,
      );
    const reduced = r.check(s, b, remaining);
    if (alternate && removed.kind === 'parallel-directions') {
      const witness = remaining.find(
        (c) =>
          (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') &&
          R.directedScaleValue(c, removed.first, removed.second) !== null,
      )!;
      const reordered = [...new Map(p.map((c, j) => (j === i ? witness : c)).map((c) => [factKey(c), c])).values()];
      expect(r.check(s, b, reordered), `${b.kind} retained direction alternative`).not.toBeNull();
      if (reordered.map(factKey).join() === remaining.map(factKey).join()) expect(reduced).not.toBeNull();
      else expect(reduced, 'Literal premise order is retained').toBeNull();
    } else expect(reduced, `${b.kind} missing ${i}`).toBeNull();
  }
  return answer!;
}

describe('typed signed section ratios', () => {
  it('derives the pyramid MC parallel BD corner share through common apex, median, correspondence and two equations', () => {
    const s = pyramid();
    const first = check(s, R.sectionThalesConverse, { kind: 'section.thales-converse', apex: 'S', first: ['B', 'D'], second: ['M', 'N'] }, [
      nc(['S', 'B', 'D']),
      div('M', 'S', 'B', '1/2'),
      div('N', 'S', 'D', '1/2'),
    ]);
    const triangles = first.outputs.find((c) => c.kind === 'parallel-triangles')!;
    const t = check(
      s,
      R.sectionMidlineMedian,
      { kind: 'section.midline-median', apex: 'S', outer: ['B', 'D'], inner: ['M', 'N'], outerPoint: 'O', innerPoint: 'T' },
      [triangles, div('O', 'B', 'D', '1/2'), div('T', 'M', 'N', '1/2')],
    );
    expect(t.outputs).toContainEqual(div('T', 'S', 'O', '1/2'));
    check(s, R.sectionThalesNonparallel, { kind: 'section.thales-nonparallel', apex: 'O', first: ['A', 'S'], second: ['C', 'T'] }, [
      nc(['O', 'A', 'S']),
      div('C', 'O', 'A', '-1'),
      div('T', 'O', 'S', '1/2'),
    ]);
    const et = check(s, R.sectionThalesConverse, { kind: 'section.thales-converse', apex: 'S', first: ['A', 'O'], second: ['E', 'T'] }, [
      nc(['S', 'A', 'O']),
      div('E', 'S', 'A', '1/2'),
      div('T', 'S', 'O', '1/2'),
    ]);
    expect(et.outputs).toContainEqual(scale(['E', 'T'], ['A', 'O'], '1/2'));
    check(s, R.sectionScaleCompose, { kind: 'section.scale-compose', first: ['E', 'T'], via: ['A', 'O'], second: ['A', 'C'] }, [
      scale(['E', 'T'], ['A', 'O'], '1/2'),
      scale(['A', 'O'], ['A', 'C'], '1/2'),
    ]);
    const similar = check(
      s,
      R.sectionTriangleScale,
      { kind: 'section.triangle-scale', first: ['P', 'E', 'T'], second: ['P', 'A', 'C'], knownFirst: ['E', 'T'], knownSecond: ['A', 'C'] },
      [
        nc(['P', 'A', 'C']),
        par(['P', 'E'], ['P', 'A']),
        par(['P', 'T'], ['P', 'C']),
        par(['E', 'T'], ['A', 'C']),
        scale(['E', 'T'], ['A', 'C'], '1/4'),
      ],
    );
    expect(similar.outputs).toContainEqual(scale(['P', 'E'], ['P', 'A'], '1/4'));
    const e = check(s, R.sectionScaleAsDivision, { kind: 'section.scale-as-division', point: 'E', a: 'P', b: 'A' }, [
      scale(['P', 'E'], ['P', 'A'], '1/4'),
    ]);
    const answer = check(
      s,
      R.sectionDivisionSolve,
      {
        kind: 'section.division-solve',
        equations: [
          { point: 'E', a: 'P', b: 'A' },
          { point: 'E', a: 'S', b: 'A' },
        ],
        target: { point: 'P', a: 'S', b: 'A' },
      },
      [e.outputs[0], div('E', 'S', 'A', '1/2')],
    );
    expect(answer.outputs).toEqual([div('P', 'S', 'A', '1/3')]);
    // These are theorem checks on honestly authored fixture points, not a complete corner-construction DAG.
  });
  it('uses retained nonzero scales or directed equalities as each correspondence direction without parallel co-outputs', () => {
    const s = createFigureSnapshot(templateScene('cube'), [], {}, {})!;
    const first = ['A1', 'B1', 'C1'] as const,
      second = ['A', 'B', 'C'] as const;
    const binding = { kind: 'section.triangle-scale', first, second, knownFirst: ['A1', 'B1'], knownSecond: ['A', 'B'] } as const;
    const pairs = [
      [
        ['A1', 'B1'],
        ['A', 'B'],
      ],
      [
        ['A1', 'C1'],
        ['A', 'C'],
      ],
      [
        ['B1', 'C1'],
        ['B', 'C'],
      ],
    ] as const;
    const choices = pairs.map(([a, b]): Claim[] => [par(a, b), scale(a, b, '1'), { kind: 'equal-directed-segments', first: a, second: b }]);
    const known = scale(binding.knownFirst, binding.knownSecond, '1');
    for (const a of choices[0])
      for (const b of choices[1])
        for (const c of choices[2]) {
          const premises = [
            ...new Map(
              [nc(second), a, b, c, ...(a.kind === 'parallel-directions' ? [known] : [])].map((claim) => [factKey(claim), claim]),
            ).values(),
          ];
          const result = check(s, R.sectionTriangleScale, binding, premises);
          expect(result.outputs.some((claim) => claim.kind === 'parallel-directions')).toBe(false);
          expect(result.outputs).toContainEqual({ kind: 'parallel-triangles', first, second, scale: q('1') });
          const proposals = [
            ...R.sectionTriangleScale.propose({
              snapshot: s,
              facts: premises.map((claim) => ({ key: factKey(claim), claim })),
              spend: () => true,
            }),
          ];
          expect(
            proposals.some(
              (p) => JSON.stringify(p.binding) === JSON.stringify(binding) && p.premises.join() === premises.map(factKey).join(),
            ),
          ).toBe(true);
        }
    const zero = scale(['A1', 'C1'], ['A', 'C'], '0'),
      bad = [nc(second), known, zero, choices[2][0]];
    expect(R.sectionTriangleScale.check(s, binding, bad)).toBeNull();
    expect([
      ...R.sectionTriangleScale.propose({ snapshot: s, facts: bad.map((claim) => ({ key: factKey(claim), claim })), spend: () => true }),
    ]).toEqual([]);
    let charges = 0;
    expect([
      ...R.sectionTriangleScale.propose({
        snapshot: s,
        facts: [nc(second), known, choices[1][1], choices[2][2]].map((claim) => ({ key: factKey(claim), claim })),
        spend: () => ++charges < 3,
      }),
    ]).toEqual([]);
    expect(charges).toBeGreaterThan(0);
  });
  it('uses Thales only with both incidences, parallel cut and a proved signed division', () => {
    for (const t of ['-2', '-1/3', '1/5', '2/3', '3']) {
      const s = pyramid([
        ['X', 'S', 'A', t],
        ['Y', 'S', 'B', t],
      ]);
      const b: RuleBinding = { kind: 'section.thales', apex: 'S', first: ['A', 'B'], second: ['X', 'Y'] };
      const p: Claim[] = [
        nc(['S', 'A', 'B']),
        { kind: 'on-line', point: 'X', line: ['S', 'A'] },
        { kind: 'on-line', point: 'Y', line: ['S', 'B'] },
        par(['X', 'Y'], ['A', 'B']),
        div('X', 'S', 'A', t),
      ];
      expect(check(s, R.sectionThales, b, p).outputs).toContainEqual(div('Y', 'S', 'B', t));
      const wrong = p.map((c) => (c.kind === 'division' ? { ...c, t: q('7') } : c));
      expect(R.sectionThales.check(s, b, wrong)).toBeNull();
    }
  });
  it('preserves reversed divisions and negative triangle correspondence, rejecting swapped or missing side evidence', () => {
    const s = pyramid([
      ['X', 'S', 'A', '-1'],
      ['Y', 'S', 'B', '-1'],
    ]);
    const b: Extract<RuleBinding, { kind: 'section.triangle-scale' }> = {
      kind: 'section.triangle-scale',
      first: ['S', 'X', 'Y'],
      second: ['S', 'A', 'B'],
      knownFirst: ['X', 'S'],
      knownSecond: ['A', 'S'],
    };
    const p: Claim[] = [
      nc(['S', 'A', 'B']),
      par(['S', 'X'], ['S', 'A']),
      par(['S', 'Y'], ['S', 'B']),
      par(['X', 'Y'], ['A', 'B']),
      scale(['S', 'X'], ['S', 'A'], '-1'),
    ];
    expect(check(s, R.sectionTriangleScale, b, p).outputs).toContainEqual({
      kind: 'parallel-triangles',
      first: ['S', 'X', 'Y'],
      second: ['S', 'A', 'B'],
      scale: q('-1'),
    });
    expect(R.sectionTriangleScale.check(s, { ...b, knownSecond: ['S', 'A'] }, p)).toBeNull();
    expect(R.sectionTriangleScale.check(s, { ...b, first: ['S', 'Y', 'X'] }, p)).toBeNull();
    check(s, R.sectionThalesConverse, { kind: 'section.thales-converse', apex: 'S', first: ['A', 'B'], second: ['X', 'Y'] }, [
      nc(['S', 'A', 'B']),
      div('X', 'A', 'S', '2'),
      div('Y', 'B', 'S', '2'),
    ]);
  });
  it('rejects equal and zero shares in the nonparallel schema, and unequal shares in the converse', () => {
    const s = pyramid(),
      b: Extract<RuleBinding, { kind: 'section.thales-nonparallel' }> = {
        kind: 'section.thales-nonparallel',
        apex: 'S',
        first: ['B', 'D'],
        second: ['M', 'N'],
      };
    const p = [nc(['S', 'B', 'D']), div('M', 'S', 'B', '1/2'), div('N', 'S', 'D', '1/2')];
    expect(R.sectionThalesNonparallel.check(s, b, p)).toBeNull();
    const different = pyramid([['Z', 'S', 'D', '1/3']]);
    expect(
      R.sectionThalesConverse.check(different, { kind: 'section.thales-converse', apex: 'S', first: ['B', 'D'], second: ['M', 'Z'] }, [
        nc(['S', 'B', 'D']),
        div('M', 'S', 'B', '1/2'),
        div('Z', 'S', 'D', '1/3'),
      ]),
    ).toBeNull();
    const zero = pyramid([['Z', 'S', 'D', '0']]);
    expect(
      R.sectionThalesNonparallel.check(zero, { ...b, second: ['M', 'Z'] }, [
        nc(['S', 'B', 'D']),
        div('M', 'S', 'B', '1/2'),
        div('Z', 'S', 'D', '0'),
      ]),
    ).toBeNull();
  });
  it('derives nonzero subsegment scales, endpoint incidence cases and exact measured lengths', () => {
    for (const t of ['-3/2', '0', '1/3', '1', '5/2']) {
      const s = pyramid([['X', 'S', 'A', t]]),
        b: RuleBinding = { kind: 'section.division-scale', division: { point: 'X', a: 'S', b: 'A' } };
      const answer = check(s, R.sectionDivisionScale, b, [div('X', 'S', 'A', t)]);
      expect(answer.outputs).toHaveLength(t === '0' || t === '1' ? 1 : 2);
      for (const c of answer.outputs)
        if (c.kind === 'directed-scale') {
          const length = check(s, R.sectionScaleLength, { kind: 'section.scale-length', first: c.first, second: c.second }, [
            c,
            { kind: 'length-sq', segment: ['S', 'A'], value: q('54') },
          ]);
          expect(length.outputs[0]).toMatchObject({ kind: 'length-sq', value: radMul(radMul(c.scale, c.scale), q('54')) });
        }
    }
  });
  it('composes inverse directed scales and accepts directed equality as the scale-one bridge', () => {
    const scene = templateScene('cube', { a: '6' });
    scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } });
    const s = createFigureSnapshot(scene, ['H'], {}, {})!;
    const p: Claim[] = [scale(['B', 'A'], ['A', 'H'], '-3'), { kind: 'equal-directed-segments', first: ['D', 'C'], second: ['A', 'B'] }];
    expect(
      check(s, R.sectionScaleCompose, { kind: 'section.scale-compose', first: ['A', 'H'], via: ['A', 'B'], second: ['D', 'C'] }, p).outputs,
    ).toEqual([scale(['A', 'H'], ['D', 'C'], '1/3')]);
    check(s, R.sectionScaleLength, { kind: 'section.scale-length', first: ['D', 'C'], second: ['A', 'B'] }, [
      p[1],
      { kind: 'length-sq', segment: ['B', 'A'], value: q('36') },
    ]);
    expect(
      R.sectionScaleCompose.check(s, { kind: 'section.scale-compose', first: ['A', 'H'], via: ['A', 'B'], second: ['A', 'H'] }, [p[0]]),
    ).toBeNull();
  });
  it('solves only unique one/two-equation scalar rebasing, without accepting a true unproved target', () => {
    for (const t of ['-2', '1/3', '3/4', '2']) {
      const s = pyramid([['X', 'S', 'A', t]]);
      const result = check(
        s,
        R.sectionDivisionSolve,
        { kind: 'section.division-solve', equations: [{ point: 'X', a: 'S', b: 'A' }], target: { point: 'A', a: 'S', b: 'X' } },
        [div('X', 'S', 'A', t)],
      );
      expect(result.outputs).toEqual([{ kind: 'division', point: 'A', a: 'S', b: 'X', t: radDiv(q('1'), q(t)) }]);
    }
    const s = pyramid();
    const b: Extract<RuleBinding, { kind: 'section.division-solve' }> = {
      kind: 'section.division-solve',
      equations: [
        { point: 'E', a: 'S', b: 'A' },
        { point: 'M', a: 'S', b: 'B' },
      ],
      target: { point: 'P', a: 'S', b: 'A' },
    };
    expect(R.sectionDivisionSolve.check(s, b, [div('E', 'S', 'A', '1/2'), div('M', 'S', 'B', '1/2')])).toBeNull();
    expect(
      R.sectionDivisionSolve.check(
        s,
        {
          ...b,
          equations: [
            { point: 'E', a: 'S', b: 'A' },
            { point: 'E', a: 'A', b: 'S' },
          ],
          target: { point: 'A', a: 'S', b: 'E' },
        },
        [div('E', 'S', 'A', '1/2'), div('E', 'A', 'S', '1/2')],
      ),
    ).toBeNull();
    expect(R.sectionDivisionSolve.check(s, { ...b, equations: [{ point: 'P', a: 'S', b: 'A' }] }, [div('P', 'S', 'A', '1/3')])).toBeNull();
    const collapsed = pyramid([['X', 'S', 'A', '0']]);
    expect(
      R.sectionDivisionSolve.check(
        collapsed,
        { kind: 'section.division-solve', equations: [{ point: 'X', a: 'S', b: 'A' }], target: { point: 'A', a: 'S', b: 'X' } },
        [div('X', 'S', 'A', '0')],
      ),
    ).toBeNull();
    // Reversed equation carriers are normalized from typed shares, not from realization.
    expect(
      check(
        s,
        R.sectionDivisionSolve,
        {
          kind: 'section.division-solve',
          equations: [
            { point: 'E', a: 'A', b: 'P' },
            { point: 'E', a: 'A', b: 'S' },
          ],
          target: { point: 'P', a: 'S', b: 'A' },
        },
        [div('E', 'P', 'A', '1/4'), div('E', 'S', 'A', '1/2')],
      ).outputs,
    ).toEqual([div('P', 'S', 'A', '1/3')]);
  });
  it('eliminates two scalar equations over signed and radical shares, rejecting lost rank', () => {
    for (const x of ['-2', '1/3', 'sqrt(2)', '3'])
      for (const u of ['-1', '1/4', '2']) {
        const scene = templateScene('cube', { a: '6' });
        scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: x } });
        scene.points.push({ id: 'Y', name: 'Y', role: 'aux', def: { kind: 'on-line', a: 'X', b: 'B', t: u } });
        const s = createFigureSnapshot(scene, ['Y'], {}, {})!;
        const t = radAdd(q(u), radMul(radSub(q('1'), q(u)), q(x)));
        const b: RuleBinding = {
          kind: 'section.division-solve',
          equations: [
            { point: 'Y', a: 'X', b: 'B' },
            { point: 'Y', a: 'A', b: 'B' },
          ],
          target: { point: 'X', a: 'A', b: 'B' },
        };
        const p: Claim[] = [div('Y', 'X', 'B', u), { kind: 'division', point: 'Y', a: 'A', b: 'B', t }];
        expect(check(s, R.sectionDivisionSolve, b, p).outputs).toEqual([div('X', 'A', 'B', x)]);
        expect(
          R.sectionDivisionSolve.check(s, b, [p[0], { ...p[1], kind: 'division', point: 'Y', a: 'A', b: 'B', t: radAdd(t, q('1')) }]),
        ).toBeNull();
      }
    const scene = templateScene('cube', { a: '6' });
    scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } });
    scene.points.push({ id: 'Y', name: 'Y', role: 'aux', def: { kind: 'on-line', a: 'X', b: 'B', t: '1' } });
    const s = createFigureSnapshot(scene, ['Y'], {}, {})!;
    expect(
      R.sectionDivisionSolve.check(
        s,
        {
          kind: 'section.division-solve',
          equations: [
            { point: 'Y', a: 'X', b: 'B' },
            { point: 'Y', a: 'A', b: 'B' },
          ],
          target: { point: 'X', a: 'A', b: 'B' },
        },
        [div('Y', 'X', 'B', '1'), div('Y', 'A', 'B', '1')],
      ),
    ).toBeNull();
  });
  it('transfers equal signed edge shares and leaves midpoint ownership to the existing rule', () => {
    for (const t of ['-1', '0', '1/3', '1', '2']) {
      const scene = templateScene('cube', { a: '6' });
      for (const [id, a, b] of [
        ['H', 'A', 'B'],
        ['J', 'D', 'C'],
      ])
        scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
      const s = createFigureSnapshot(scene, ['H', 'J'], {}, {})!;
      const b: RuleBinding = { kind: 'section.parallel-division-transfer', a: 'A', b: 'B', p: 'D', q: 'C', h: 'H', m: 'J' };
      const p: Claim[] = [
        { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] },
        div('H', 'A', 'B', t),
        div('J', 'C', 'D', String(t === '-1' ? '2' : t === '0' ? '1' : t === '1/3' ? '2/3' : t === '1' ? '0' : '-1')),
      ];
      expect(check(s, R.sectionParallelDivisionTransfer, b, p).outputs).toContainEqual({
        kind: 'equal-directed-segments',
        first: ['H', 'J'],
        second: ['A', 'D'],
      });
    }
    const scene = templateScene('cube', { a: '6' });
    for (const [id, a, b] of [
      ['H', 'A', 'B'],
      ['J', 'D', 'C'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
    const s = createFigureSnapshot(scene, ['H', 'J'], {}, {})!;
    expect(
      R.sectionParallelDivisionTransfer.check(
        s,
        { kind: 'section.parallel-division-transfer', a: 'A', b: 'B', p: 'D', q: 'C', h: 'H', m: 'J' },
        [{ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] }, div('H', 'A', 'B', '1/2'), div('J', 'D', 'C', '1/2')],
      ),
    ).toBeNull();
  });
  it('independently replays source-backed common-apex similarity with explicit chapter/method context', () => {
    const s = pyramid(),
      apps: Application[] = [],
      evidence = new Map<string, EvidenceRef>();
    const add = (rule: RuleSpec, b: RuleBinding, p: readonly Claim[] = []) => {
      const r = check(s, rule, b, p);
      const app = application(
        s,
        b,
        p.map((c) => {
          const e = evidence.get(factKey(c));
          if (!e) throw new Error('Missing ancestry');
          return e;
        }),
        r.outputs,
        r.introduces,
      );
      apps.push(app);
      r.outputs.forEach((c, i) => evidence.set(factKey(c), ref(app, i)));
    };
    add(sourceAdmit, { kind: 'source.admit', source: 'definition.E' });
    add(sourceAdmit, { kind: 'source.admit', source: 'definition.M' });
    add(sectionNativeFace, { kind: 'section.native-face', cycle: ['S', 'A', 'B'], plane: 'sab' });
    add(sectionNoncollinear, { kind: 'section.noncollinear', triangle: ['S', 'A', 'B'], cycle: ['S', 'A', 'B'] }, [
      { kind: 'convex-polygon', cycle: ['S', 'A', 'B'] },
    ]);
    add(R.sectionThalesConverse, { kind: 'section.thales-converse', apex: 'S', first: ['A', 'B'], second: ['E', 'M'] }, [
      nc(['S', 'A', 'B']),
      div('E', 'S', 'A', '1/2'),
      div('M', 'S', 'B', '1/2'),
    ]);
    const graph = candidate(apps);
    expect(
      replay(
        s,
        graph.candidate,
        graph.store,
        [sourceAdmit, sectionNativeFace, sectionNoncollinear, ...R.SECTION_RATIO_RULES],
        undefined,
        FIGURE_AUTHORITY,
        { context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } },
      ),
    ).toMatchObject({ ok: true });
  });
  it('proposes finite typed bindings with a charged stop and recomputable results', () => {
    const s = pyramid(),
      facts: Claim[] = [nc(['S', 'A', 'B']), div('E', 'S', 'A', '1/2'), div('M', 'S', 'B', '1/2')];
    for (const r of R.SECTION_RATIO_RULES) {
      let n = 0;
      expect([
        ...r.propose({
          snapshot: s,
          facts: facts.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => {
            n++;
            return false;
          },
        }),
      ]).toEqual([]);
      expect(n).toBeLessThanOrEqual(3);
    }
    const proposals = [
      ...R.sectionThalesConverse.propose({ snapshot: s, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true }),
    ];
    expect(proposals.length).toBeGreaterThan(0);
    for (const p of proposals)
      expect(
        R.sectionThalesConverse.check(
          s,
          p.binding,
          p.premises.map((key) => facts.find((c) => factKey(c) === key)!),
        ),
      ).not.toBeNull();
  });
});

describe('targeted original signed-scale composition', () => {
  it('uses held equality ports without demanding a duplicate scale representation', () => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '6' }), [], {}, {})!;
    const first: LineRef = ['A', 'B'],
      via: LineRef = ['A1', 'B1'],
      second: LineRef = ['D1', 'C1'];
    const facts: Claim[] = [scale(first, via, '1'), { kind: 'equal-directed-segments', first: via, second }];
    const cursor = R.sectionScaleCompose.theorem!.inverse!({
      goal: scale(first, second, '1'),
      snapshot: () => snapshot,
      points: () => Object.keys(snapshot.points),
      facts: () => facts,
      factsOfKinds: () => facts,
      spend: () => true,
    });
    const rows: Extract<import('./incrementalGeometry').IncrementalGeometryEvent, { kind: 'row' }>[] = [];
    for (let next = cursor.next(); !next.done; next = cursor.next(null)) if (next.value.kind === 'row') rows.push(next.value);
    const row = rows.find((event) =>
      event.obligation.premises.every((pattern) => facts.some((claim) => factKey(claim) === factKey(pattern as Claim))),
    );
    expect(row).toBeDefined();
    if (!row) throw Error('Missing original composition ports');
    const premises = row.obligation.premises.map((pattern) => facts.find((claim) => factKey(claim) === factKey(pattern as Claim))!);
    expect(premises.some((claim) => claim.kind === 'equal-directed-segments')).toBe(true);
    check(snapshot, R.sectionScaleCompose, row.obligation.binding, premises);
  });
});
