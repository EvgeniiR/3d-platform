import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, Cycle, ProofSnapshot, RuleBinding, RuleSpec, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sourceAdmit } from './pilotSources';
import {
  SECTION_AREA_RULES,
  sectionAreaCornerCuts,
  sectionAreaFan,
  sectionAreaGoal,
  sectionAreaPerpendicularDiagonals,
  sectionAreaProjection,
  sectionAreaRectangle,
} from './sectionAreas';

const area = (cycle: Cycle, value: string): Claim => ({ kind: 'polygon-area-sq', cycle, value: q(value) });
const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
const triangle = (a: string, b: string, c: string, value: string): Claim => ({
  kind: 'triangle-area-sq',
  triangle: [a, b, c],
  value: q(value),
});
const square: Square = ['A', 'B', 'C', 'D'];
const quadrilateral: Square = ['J', 'K', 'L', 'M'];
function quadrilateralSnapshot(coordinates: readonly (readonly [string, string, string])[]) {
  const scene = templateScene('cube', { a: '6' });
  coordinates.forEach(([x, y, z], i) => {
    const id = quadrilateral[i];
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'coords', x, y, z } });
  });
  // Authored selected points locate theorem fixtures; they supply no derived metric sources.
  const snapshot = createFigureSnapshot(scene, quadrilateral, {}, {})!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  return snapshot;
}
function diagonalInputs(cycle: Square, first: string, second: string): Claim[] {
  return [
    convex(cycle),
    { kind: 'orthogonal-directions', first: [cycle[0], cycle[2]], second: [cycle[1], cycle[3]] },
    { kind: 'length-sq', segment: [cycle[0], cycle[2]], value: q(first) },
    { kind: 'length-sq', segment: [cycle[1], cycle[3]], value: q(second) },
  ];
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  for (const output of result!.outputs) expect(holds(snapshot, output)).toBe(true);
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
      `${binding.kind}: missing hypothesis ${at}`,
    ).toBeNull();
  const proposals = [...rule.propose({ snapshot, facts: premises.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true })];
  expect(
    proposals.some((p) => JSON.stringify(p.binding) === JSON.stringify(binding)),
    `${binding.kind}: proposal`,
  ).toBe(true);
  return result!.outputs;
}
function clippedCube(t = '1/3', a = '6') {
  const scene = templateScene('cube', { a });
  const placements = [
    ['K', 'A', 'A1', t],
    ['P', 'A', 'B', t],
    ['Q', 'B', 'C', `1-(${t})`],
    ['R', 'C', 'C1', t],
    ['U', 'D1', 'C1', t],
    ['V', 'A1', 'D1', `1-(${t})`],
    ['U0', 'D', 'C', t],
    ['V0', 'A', 'D', `1-(${t})`],
  ];
  // These theorem fixtures are explicitly authored selected givens, not an introduced-corner proof.
  for (const [id, a, b, t] of placements) scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
  const snapshot = createFigureSnapshot(
    scene,
    placements.map(([id]) => id),
    {
      base: { triple: ['A', 'B', 'C'] },
      cut: { triple: ['K', 'P', 'Q'] },
    },
    {},
  )!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const cycle = ['K', 'P', 'Q', 'R', 'U', 'V'],
    projected = ['A', 'P', 'Q', 'C', 'U0', 'V0'];
  const aa = radSquare(q(a)),
    tt = q(t),
    rest = radSub(RAD_ONE, tt);
  const cuts = [
    { corner: 1 as const, incoming: 'P', outgoing: 'Q' },
    { corner: 3 as const, incoming: 'U0', outgoing: 'V0' },
  ];
  const binding: Extract<RuleBinding, { kind: 'section.area-corner-cuts' }> = {
    kind: 'section.area-corner-cuts',
    rectangle: square,
    outline: projected,
    cuts,
  };
  const claims: Claim[] = [
    { kind: 'square', cycle: square },
    { kind: 'polygon-area-sq', cycle: square, value: radSquare(aa) },
    { kind: 'division', point: 'P', a: 'A', b: 'B', t: tt },
    { kind: 'division', point: 'Q', a: 'B', b: 'C', t: rest },
    { kind: 'division', point: 'U0', a: 'C', b: 'D', t: rest },
    { kind: 'division', point: 'V0', a: 'D', b: 'A', t: tt },
    { kind: 'triangle-area-sq', triangle: ['P', 'B', 'Q'], value: radMul(q('1/4'), radSquare(radMul(aa, radSquare(rest)))) },
    { kind: 'triangle-area-sq', triangle: ['U0', 'D', 'V0'], value: radMul(q('1/4'), radSquare(radMul(aa, radSquare(tt)))) },
  ];
  return { snapshot, cycle, projected, binding, claims, aa, tt };
}
function projectedInputs(f: ReturnType<typeof clippedCube>, tail: readonly Claim[]): Claim[] {
  return [
    convex(f.cycle),
    tail[0],
    ...f.cycle.flatMap((point, i): Claim[] => [
      { kind: 'in-plane', point, plane: 'cut' },
      { kind: 'in-plane', point: f.projected[i], plane: 'base' },
    ]),
    ...f.cycle.flatMap((point, i): Claim[] =>
      point === f.projected[i] ? [] : [{ kind: 'foot-plane', point, plane: 'base', foot: f.projected[i] }],
    ),
    tail[1],
    { kind: 'angle', target: { kind: 'planes', first: 'cut', second: 'base' }, value: { cosSquared: q('1/3'), cosSign: 1 } },
  ];
}

describe('checked section area theorems', () => {
  it('preserves the five frozen area schemas and appends the perpendicular-diagonal theorem and the corner cuts of a triangle', () => {
    expect(SECTION_AREA_RULES.map((r) => r.id)).toEqual([
      'section.area-rectangle',
      'section.area-fan',
      'section.area-corner-cuts',
      'section.area-projection',
      'section.area-goal',
      'section.area-perpendicular-diagonals',
      'section.area-triangle-cuts',
    ]);
    expect(sectionAreaPerpendicularDiagonals).toMatchObject({
      revision: 1,
      cost: 1,
      family: 'planimetry',
      chapter: 'planimetry',
      print: 'step',
    });
  });
  it('derives general nonrectangle orthodiagonal areas from four indispensable premises, including radical lengths', () => {
    for (const [right, first, expected] of [
      ['3', '25', '625/4'],
      ['sqrt(2)', '6+4*sqrt(2)', '75/2+25*sqrt(2)'],
    ]) {
      const snapshot = quadrilateralSnapshot([
        ['-2', '0', '0'],
        ['0', '1', '0'],
        [right, '0', '0'],
        ['0', '-4', '0'],
      ]);
      expect(holds(snapshot, { kind: 'shape', cycle: quadrilateral, property: 'rectangle' })).toBe(false);
      const binding: RuleBinding = { kind: 'section.area-perpendicular-diagonals', cycle: quadrilateral };
      const premises = diagonalInputs(quadrilateral, first, '25');
      expect(premises.every((claim) => holds(snapshot, claim))).toBe(true);
      expect(checked(sectionAreaPerpendicularDiagonals, snapshot, binding, premises).map(factKey)).toEqual([
        factKey(area(quadrilateral, expected)),
      ]);
      expect(sectionAreaPerpendicularDiagonals.check(snapshot, binding, premises)?.introduces).toEqual([]);
    }
  });
  it('preserves the theorem under boundary rotations, reversal and diagonal endpoint orientation in an oblique plane', () => {
    const snapshot = quadrilateralSnapshot([
      ['-2', '0', '-2'],
      ['0', '1', '0'],
      ['3', '0', '3'],
      ['0', '-4', '0'],
    ]);
    for (const order of [quadrilateral, [...quadrilateral].reverse()]) {
      for (let start = 0; start < 4; start++) {
        const cycle = [...order.slice(start), ...order.slice(0, start)] as unknown as Square;
        const horizontal = cycle[0] === 'J' || cycle[0] === 'L';
        const premises = diagonalInputs(cycle, horizontal ? '50' : '25', horizontal ? '25' : '50');
        premises[1] = { kind: 'orthogonal-directions', first: [cycle[3], cycle[1]], second: [cycle[2], cycle[0]] };
        const binding: RuleBinding = { kind: 'section.area-perpendicular-diagonals', cycle };
        expect(checked(sectionAreaPerpendicularDiagonals, snapshot, binding, premises).map(factKey)).toEqual([
          factKey(area(quadrilateral, '625/2')),
        ]);
      }
    }
  });
  it('rejects wrong and crossed cycles, false perpendicularity, nonpositive or substituted metrics despite a supplied correct answer', () => {
    const snapshot = quadrilateralSnapshot([
      ['-2', '0', '0'],
      ['0', '1', '0'],
      ['3', '0', '0'],
      ['0', '-4', '0'],
    ]);
    const binding: RuleBinding = { kind: 'section.area-perpendicular-diagonals', cycle: quadrilateral };
    const premises = diagonalInputs(quadrilateral, '25', '25');
    for (let index = 0; index < premises.length; index++) {
      const substituted = [...premises];
      substituted[index] = area(quadrilateral, '625/4');
      expect(sectionAreaPerpendicularDiagonals.check(snapshot, binding, substituted)).toBeNull();
    }
    for (const cycle of [
      ['J', 'L', 'K', 'M'],
      ['J', 'K', 'L', 'A'],
      ['J', 'K', 'L', 'J'],
    ] as const) {
      expect(sectionAreaPerpendicularDiagonals.check(snapshot, { ...binding, cycle }, premises)).toBeNull();
      expect(sectionAreaPerpendicularDiagonals.check(snapshot, { ...binding, cycle }, diagonalInputs(cycle, '25', '25'))).toBeNull();
    }
    const sideOrthogonal: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['B', 'C'] };
    expect(holds(snapshot, sideOrthogonal)).toBe(true);
    expect(sectionAreaPerpendicularDiagonals.check(snapshot, binding, [premises[0], sideOrthogonal, ...premises.slice(2)])).toBeNull();
    for (const index of [2, 3]) {
      for (const value of ['0', '-25', '24']) {
        const bad = [...premises];
        const original = bad[index];
        if (original.kind !== 'length-sq') throw new Error('Expected diagonal metric');
        bad[index] = { ...original, value: q(value) };
        expect(sectionAreaPerpendicularDiagonals.check(snapshot, binding, bad)).toBeNull();
      }
    }
  });
  it('rejects concave and crossed orders even with true perpendicular diagonals and true positive lengths', () => {
    for (const [coordinates, first, second] of [
      [
        [
          ['-2', '0', '0'],
          ['0', '1', '0'],
          ['3', '0', '0'],
          ['0', '1/2', '0'],
        ],
        '25',
        '1/4',
      ],
      [
        [
          ['0', '0', '0'],
          ['2', '1', '0'],
          ['1', '0', '0'],
          ['2', '2', '0'],
        ],
        '1',
        '1',
      ],
    ] as const) {
      const snapshot = quadrilateralSnapshot(coordinates);
      const premises = diagonalInputs(quadrilateral, first, second);
      expect(premises.slice(1).every((claim) => holds(snapshot, claim))).toBe(true);
      expect(holds(snapshot, premises[0])).toBe(false);
      expect(
        sectionAreaPerpendicularDiagonals.check(snapshot, { kind: 'section.area-perpendicular-diagonals', cycle: quadrilateral }, premises),
      ).toBeNull();
    }
  });
  it('bounds charged proposals by declared convex cycles and actual diagonal orthogonality without guessing metric facts', () => {
    const snapshot = quadrilateralSnapshot([
      ['-2', '0', '0'],
      ['0', '1', '0'],
      ['3', '0', '0'],
      ['0', '-4', '0'],
    ]);
    const premises = diagonalInputs(quadrilateral, '25', '25');
    const claims = [...premises, convex(['K', 'L', 'M', 'J'])];
    let charged = 0;
    const proposals = [
      ...sectionAreaPerpendicularDiagonals.propose({
        snapshot,
        facts: claims.map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => {
          charged++;
          return true;
        },
      }),
    ];
    expect(proposals).toHaveLength(1);
    expect(charged).toBe(2 * claims.length + 1);
    for (let index = 0; index < premises.length; index++) {
      const facts = premises.filter((_, i) => i !== index).map((claim) => ({ claim, key: factKey(claim) }));
      expect([...sectionAreaPerpendicularDiagonals.propose({ snapshot, facts, spend: () => true })]).toEqual([]);
    }
    charged = 0;
    expect([
      ...sectionAreaPerpendicularDiagonals.propose({
        snapshot,
        facts: claims.map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => ++charged <= 3,
      }),
    ]).toEqual([]);
    expect(charged).toBe(4);
  });
  it('derives a native rectangle from original sources and replays every side and shape dependency', () => {
    const snapshot = createFigureSnapshot(templateScene('pyramid', { n: '4', a: '3', h: '5' }), ['A'], {}, {})!;
    const shape = Object.entries(snapshot.sources).find(([, s]) => s.claim.kind === 'square')!;
    const lengths = ['B', 'C'].map((end, i) =>
      Object.entries(snapshot.sources).find(
        ([, s]) => s.claim.kind === 'length-sq' && s.claim.segment.includes(i ? 'B' : 'A') && s.claim.segment.includes(end),
      )!,
    );
    const stated = [shape, ...lengths],
      premises = stated.map(([, s]) => s.claim);
    const binding: RuleBinding = { kind: 'section.area-rectangle', cycle: square };
    const output = checked(sectionAreaRectangle, snapshot, binding, premises);
    expect(factKey(output[0])).toBe(factKey(area(square, '81')));
    const sources = stated.map(([source, s]) => application(snapshot, { kind: 'source.admit', source }, [], [s.claim]));
    const final = application(
      snapshot,
      binding,
      sources.map((a) => ref(a)),
      output,
    );
    const apps: Application[] = [...sources, final],
      graph = candidate(apps);
    const rules = [sourceAdmit, ...SECTION_AREA_RULES],
      context = { chapter: 'polyhedra' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const };
    expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(true);
    for (const app of apps.slice(0, -1))
      expect(
        replay(
          snapshot,
          { ...graph.candidate, applications: graph.candidate.applications.filter((id) => id !== app.id) },
          graph.store,
          rules,
          undefined,
          FIGURE_AUTHORITY,
          { context },
        ).ok,
      ).toBe(false);
    expect(sectionAreaRectangle.check(snapshot, binding, [premises[0], premises[1], premises[1]])).toBeNull();
  });
  it('proves the cube projection partition and area tail from typed hypotheses at two semantic scales', () => {
    for (const [t, a] of [
      ['1/3', '6'],
      ['2/5', '3*sqrt(2)'],
    ]) {
      const f = clippedCube(t, a),
        clipped = checked(sectionAreaCornerCuts, f.snapshot, f.binding, f.claims);
      const projection: RuleBinding = {
        kind: 'section.area-projection',
        cycle: f.cycle,
        projected: f.projected,
        first: 'cut',
        second: 'base',
      };
      const projected = checked(sectionAreaProjection, f.snapshot, projection, projectedInputs(f, clipped));
      const factor = radSub(radAdd(q('1/2'), f.tt), radSquare(f.tt));
      const expected = radMul(q('3'), radSquare(radMul(f.aa, factor)));
      expect(projected[0].kind === 'polygon-area-sq' && radEq(projected[0].value, expected)).toBe(true);
      if (t === '1/3') expect(factKey(projected[0])).toBe(factKey(area(f.cycle, '2028')));
      const goal: RuleBinding = { kind: 'section.area-goal', plane: 'cut', cycle: f.cycle };
      const root = checked(sectionAreaGoal, f.snapshot, goal, [{ kind: 'section-boundary', plane: 'cut', cycle: f.cycle }, projected[0]]);
      expect(root[0].kind).toBe('section-area-sq');
      expect(sectionAreaGoal.check(f.snapshot, goal, [projected[0]])).toBeNull();
    }
  });
  it('derives the pyramid two-triangle formula from proved triangle areas without a numeric-area oracle', () => {
    for (const [a, h] of [
      ['6', '6'],
      ['2', '3'],
    ]) {
      const scene = templateScene('pyramid', { n: '4', a, h });
      for (const [id, b, t] of [
        ['P', 'A', '1/3'],
        ['M', 'B', '1/2'],
        ['N', 'D', '1/2'],
      ])
        scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b, t } });
      const snapshot = createFigureSnapshot(scene, ['P', 'M', 'N'], { cut: { triple: ['P', 'M', 'C'] } }, {})!;
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      const cycle = ['P', 'M', 'C', 'N'],
        common = radMul(radSquare(q(a)), radAdd(radMul(q('2'), radSquare(q(a))), radSquare(q(h))));
      const premises: Claim[] = [
        convex(cycle),
        { kind: 'triangle-area-sq', triangle: ['M', 'C', 'N'], value: radDiv(common, q('32'))! },
        { kind: 'triangle-area-sq', triangle: ['M', 'N', 'P'], value: radDiv(common, q('288'))! },
      ];
      const binding: RuleBinding = {
        kind: 'section.area-fan',
        cycle,
        triangles: [
          ['M', 'C', 'N'],
          ['M', 'N', 'P'],
        ],
      };
      const [out] = checked(sectionAreaFan, snapshot, binding, premises);
      expect(out.kind === 'polygon-area-sq' && radEq(out.value, radDiv(common, q('18'))!)).toBe(true);
    }
  });
  it('rejects overlap, omission, duplicates and foreign triangles even when overlapping areas sum to the correct answer', () => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), ['A'], {}, {})!;
    const cycle = square;
    const facts = [convex(cycle), triangle('A', 'B', 'C', '4'), triangle('A', 'C', 'D', '4'), triangle('A', 'B', 'D', '4')];
    expect(
      sectionAreaFan.check(
        snapshot,
        {
          kind: 'section.area-fan',
          cycle,
          triangles: [
            ['A', 'B', 'C'],
            ['A', 'C', 'D'],
          ],
        },
        facts.slice(0, 3),
      ),
    ).not.toBeNull();
    // ABC and ABD overlap on half their area but still have the correct total area, 4.
    const falsePartition: RuleBinding = {
      kind: 'section.area-fan',
      cycle,
      triangles: [
        ['A', 'B', 'C'],
        ['A', 'B', 'D'],
      ],
    };
    expect(facts.every((c) => holds(snapshot, c))).toBe(true);
    expect(sectionAreaFan.check(snapshot, falsePartition, [facts[0], facts[1], facts[3]])).toBeNull();
    for (const triangles of [
      [['A', 'B', 'C']],
      [
        ['A', 'B', 'C'],
        ['C', 'B', 'A'],
      ],
      [
        ['A', 'B', 'C'],
        ['A', 'C', 'A1'],
      ],
    ] as const)
      expect(sectionAreaFan.check(snapshot, { kind: 'section.area-fan', cycle, triangles }, facts)).toBeNull();
    expect(
      sectionAreaFan.check(snapshot, { ...falsePartition, cycle: ['A', 'B', 'D', 'C'] }, [
        convex(['A', 'B', 'D', 'C']),
        facts[1],
        facts[3],
      ]),
    ).toBeNull();
  });
  it('accepts a complete non-fan diagonal partition and arbitrary triangle order', () => {
    const f = clippedCube('1/3', '6'),
      cycle = f.projected;
    // Three ears around an interior diagonal triangle: a valid triangulation with no common fan vertex.
    const triangles = [
      ['A', 'P', 'Q'],
      ['Q', 'C', 'U0'],
      ['U0', 'V0', 'A'],
      ['A', 'Q', 'U0'],
    ] as const;
    const values = ['16', '16', '16', '196'];
    const facts: Claim[] = [
      convex(cycle),
      ...triangles.map((t, i): Claim => ({ kind: 'triangle-area-sq', triangle: t, value: q(values[i]) })),
    ];
    expect(facts.every((c) => holds(f.snapshot, c))).toBe(true);
    const binding: RuleBinding = { kind: 'section.area-fan', cycle, triangles: [...triangles].reverse() };
    const result = sectionAreaFan.check(f.snapshot, binding, [facts[0], ...facts.slice(1).reverse()]);
    expect(result?.outputs.map(factKey)).toEqual([factKey(area(cycle, '676'))]);
  });
  it('requires the exact corner outline and ordered strict edge placements', () => {
    const f = clippedCube();
    const reverse = f.claims.map((c): Claim => (c.kind === 'division' ? { ...c, a: c.b, b: c.a, t: radSub(RAD_ONE, c.t) } : c));
    expect(sectionAreaCornerCuts.check(f.snapshot, f.binding, reverse)).not.toBeNull();
    for (const outline of [
      ['A', 'P', 'C', 'Q', 'U0', 'V0'],
      ['P', 'Q', 'C', 'U0', 'V0'],
      ['A', 'P', 'Q', 'C', 'U0', 'V0', 'A'],
    ])
      expect(sectionAreaCornerCuts.check(f.snapshot, { ...f.binding, outline }, f.claims)).toBeNull();
    expect(sectionAreaCornerCuts.check(f.snapshot, { ...f.binding, cuts: [f.binding.cuts[0], f.binding.cuts[0]] }, f.claims)).toBeNull();
    expect(
      sectionAreaCornerCuts.check(
        f.snapshot,
        { ...f.binding, cuts: [{ ...f.binding.cuts[0], incoming: 'Q', outgoing: 'P' }, f.binding.cuts[1]] },
        f.claims,
      ),
    ).toBeNull();
    expect(
      sectionAreaCornerCuts.check(
        f.snapshot,
        { ...f.binding, cuts: [{ ...f.binding.cuts[0], incoming: 'A' }, f.binding.cuts[1]] },
        f.claims,
      ),
    ).toBeNull();
  });
  it('requires the vertexwise projection mapping and a proved positive plane-angle cosine', () => {
    const f = clippedCube(),
      tail = sectionAreaCornerCuts.check(f.snapshot, f.binding, f.claims)!.outputs;
    const binding: RuleBinding = { kind: 'section.area-projection', cycle: f.cycle, projected: f.projected, first: 'cut', second: 'base' };
    const facts = projectedInputs(f, tail);
    const reversedAngle = facts.map((c): Claim =>
      c.kind === 'angle' && c.target.kind === 'planes'
        ? { ...c, target: { ...c.target, first: c.target.second, second: c.target.first } }
        : c,
    );
    expect(sectionAreaProjection.check(f.snapshot, binding, reversedAngle)).not.toBeNull();
    const shifted = [...f.projected.slice(1), f.projected[0]];
    // Same convex projected polygon and same numeric area, but the foot correspondence is wrong.
    expect(sectionAreaProjection.check(f.snapshot, { ...binding, projected: shifted }, facts)).toBeNull();
    for (const value of ['0', '-1', '2']) {
      const bad = facts.map((c): Claim => (c.kind === 'angle' ? { ...c, value: { cosSign: 1, cosSquared: q(value) } } : c));
      expect(sectionAreaProjection.check(f.snapshot, binding, bad)).toBeNull();
    }
    expect(sectionAreaProjection.check(f.snapshot, { ...binding, first: 'base', second: 'cut' }, facts)).toBeNull();
  });
  it('rejects adjacent corner cuts whose intervals overlap even though every input area and placement is true', () => {
    const scene = templateScene('cube', { a: '6' });
    for (const [id, a, b, t] of [
      ['X', 'D', 'A', '1/4'],
      ['Y', 'A', 'B', '3/4'],
      ['Z', 'A', 'B', '1/4'],
      ['W', 'B', 'C', '1/4'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
    const snapshot = createFigureSnapshot(scene, ['X', 'Y', 'Z', 'W'], {}, {})!;
    const facts: Claim[] = [
      { kind: 'square', cycle: square },
      area(square, '1296'),
      { kind: 'division', point: 'X', a: 'D', b: 'A', t: q('1/4') },
      { kind: 'division', point: 'Y', a: 'A', b: 'B', t: q('3/4') },
      { kind: 'division', point: 'Z', a: 'A', b: 'B', t: q('1/4') },
      { kind: 'division', point: 'W', a: 'B', b: 'C', t: q('1/4') },
      triangle('X', 'A', 'Y', '6561/64'),
      triangle('Z', 'B', 'W', '729/64'),
    ];
    expect(facts.every((c) => holds(snapshot, c))).toBe(true);
    const binding: RuleBinding = {
      kind: 'section.area-corner-cuts',
      rectangle: square,
      outline: ['X', 'Y', 'Z', 'W', 'C', 'D'],
      cuts: [
        { corner: 0, incoming: 'X', outgoing: 'Y' },
        { corner: 1, incoming: 'Z', outgoing: 'W' },
      ],
    };
    expect(sectionAreaCornerCuts.check(snapshot, binding, facts)).toBeNull();
  });
  it('refuses an unsupported exact triangle-area root rather than substituting coordinates or a decimal', () => {
    const scene = templateScene('cube', { a: '2' });
    for (const [id, x, y, z] of [
      ['X', '0', '0', '0'],
      ['Y', '1', '0', '0'],
      ['Z', '0', '1', 'sqrt(2)+sqrt(3)'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'coords', x, y, z } });
    const snapshot = createFigureSnapshot(scene, ['X', 'Y', 'Z'], {}, {})!;
    const facts: Claim[] = [convex(['X', 'Y', 'Z']), triangle('X', 'Y', 'Z', '(6+2*sqrt(6))/4')];
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    expect(facts.every((c) => holds(snapshot, c))).toBe(true);
    expect(
      sectionAreaFan.check(snapshot, { kind: 'section.area-fan', cycle: ['X', 'Y', 'Z'], triangles: [['X', 'Y', 'Z']] }, facts),
    ).toBeNull();
  });
  it('supports an identity orthogonal projection using plane memberships and a proved zero plane angle', () => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), ['A'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const facts: Claim[] = [
      convex(square),
      convex(square),
      ...square.flatMap((point): Claim[] => [
        { kind: 'in-plane', point, plane: 'base' },
        { kind: 'in-plane', point, plane: 'base' },
      ]),
      area(square, '16'),
      { kind: 'angle', target: { kind: 'planes', first: 'base', second: 'base' }, value: { cosSquared: RAD_ONE, cosSign: 1 } },
    ];
    const binding: RuleBinding = { kind: 'section.area-projection', cycle: square, projected: square, first: 'base', second: 'base' };
    expect(sectionAreaProjection.check(snapshot, binding, facts)?.outputs.map(factKey)).toEqual([factKey(area(square, '16'))]);
  });
  it('charges enumeration and never proposes an area from coordinates alone', () => {
    const f = clippedCube();
    let spent = 0;
    [
      ...sectionAreaCornerCuts.propose({
        snapshot: f.snapshot,
        facts: f.claims.map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => ++spent <= 42,
      }),
    ];
    expect(spent).toBeLessThanOrEqual(43);
    for (const rule of SECTION_AREA_RULES) {
      let spent = 0;
      expect([
        ...rule.propose({
          snapshot: f.snapshot,
          facts: f.claims.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => ++spent <= 0,
        }),
      ]).toEqual([]);
      expect(spent).toBeLessThanOrEqual(1);
      expect([...rule.propose({ snapshot: f.snapshot, facts: [], spend: () => true })]).toEqual([]);
    }
  });
});
