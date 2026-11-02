import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type {
  Application,
  Claim,
  EvidenceRef,
  LineRef,
  PlaneRecord,
  PointRecord,
  ProofSnapshot,
  RuleBinding,
  RuleSpec,
} from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sourceAdmit } from './pilotSources';
import { incidenceAffine, incidenceLineInPlane } from './pilotIncidence';
import * as R from './sectionIncidence';
import { sectionThalesNonparallel } from './sectionRatios';

const context = { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } as const;
const member = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
const contained = (line: LineRef, plane = 'base'): Claim => ({ kind: 'line-in-plane', line, plane });
const din = (line: LineRef, plane = 'base'): Claim => ({ kind: 'direction-in-plane', line, plane });
const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const np = (first: LineRef, second: LineRef): Claim => ({ kind: 'not-parallel-directions', first, second });
const nc = (triangle: readonly [string, string, string]): Claim => ({ kind: 'noncollinear', triangle });
const div = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: q(t) });
function check(s: ProofSnapshot, r: RuleSpec, b: RuleBinding, p: readonly Claim[]) {
  expect(FIGURE_AUTHORITY.validate(s)).toBe(true);
  p.forEach((c) => expect(holds(s, c), factKey(c)).toBe(true));
  const answer = r.check(s, b, p);
  expect(answer, b.kind).not.toBeNull();
  answer!.outputs.forEach((c) => expect(holds(s, c), factKey(c)).toBe(true));
  for (let i = 0; i < p.length; i++)
    expect(
      r.check(
        s,
        b,
        p.filter((_c, j) => j !== i),
      ),
      `${b.kind}: missing premise ${i}`,
    ).toBeNull();
  expect(r.check(s, b, [...p, { kind: 'length-sq', segment: ['A', 'B'], value: q('999') }])).toBeNull();
  return answer!;
}
function cube(extra: Record<string, PointRecord> = {}, planes: Record<string, PlaneRecord> = {}) {
  return createFigureSnapshot(
    templateScene('cube', { a: '6' }),
    [],
    {
      base: { triple: ['A', 'B', 'C'] },
      top: { triple: ['A1', 'B1', 'C1'] },
      front: { triple: ['A', 'B', 'A1'] },
      ...planes,
    },
    extra,
  )!;
}

describe('typed section incidence', () => {
  it('admits only actual native face cycles with their carrier and original template authority', () => {
    const s = cube(),
      b: RuleBinding = { kind: 'section.native-face', cycle: ['A', 'B', 'C', 'D'], plane: 'base' };
    check(s, R.sectionNativeFace, b, []);
    for (const cycle of [
      ['A', 'C', 'B', 'D'],
      ['A', 'B', 'C'],
      ['A', 'B', 'B1', 'A1'],
    ])
      expect(R.sectionNativeFace.check(s, { ...b, cycle }, [])).toBeNull();
    const { id: _id, ...input } = s;
    expect(R.sectionNativeFace.check(freezeSnapshot({ ...input, admission: undefined }), b, [])).toBeNull();
  });
  it('keeps relative plane anchors separate from reference direction witnesses', () => {
    const d = { kind: 'midpoint', a: 'A', b: 'B' } as const,
      p = auxiliaryId(d);
    const s = cube(
      { [p]: { origin: 'auxiliary', definition: d } },
      {
        relative: {
          definition: {
            form: 'parallel-lines',
            point: p,
            lines: [
              ['A', 'C'],
              ['A', 'A1'],
            ],
          },
        },
        parallel: { definition: { form: 'parallel-plane', point: 'A1', reference: ['A', 'B', 'C'] } },
        along: { definition: { form: 'parallel-line', points: ['A1', 'B1'], line: ['A', 'D'] } },
      },
    );
    const result = check(s, R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'relative' }, [div(p, 'A', 'B', '1/2')]);
    expect(result.outputs.filter((c) => c.kind === 'in-plane')).toEqual([member(p, 'relative')]);
    expect(result.outputs).toContainEqual(din(['A', 'C'], 'relative'));
    const other = check(s, R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'parallel' }, []);
    expect(other.outputs).toContainEqual({ kind: 'parallel-plane-directions', first: 'parallel', second: 'base' });
    expect(other.outputs).not.toContainEqual(member('A', 'parallel'));
    expect(check(s, R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'along' }, []).outputs).toContainEqual(
      contained(['A1', 'B1'], 'along'),
    );
  });
  it('derives noncollinearity and direction relations only from their named premises', () => {
    const s = cube();
    check(s, R.sectionNoncollinear, { kind: 'section.noncollinear', triangle: ['A', 'B', 'D'], cycle: ['A', 'B', 'C', 'D'] }, [
      { kind: 'convex-polygon', cycle: ['A', 'B', 'C', 'D'] },
    ]);
    check(s, R.sectionNoncollinearArea, { kind: 'section.noncollinear-area', triangle: ['A', 'B', 'C'] }, [
      { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('324') },
    ]);
    check(
      s,
      R.sectionNoncollinearTransfer,
      { kind: 'section.noncollinear-transfer', triangle: ['A1', 'B1', 'D1'], reference: ['A', 'B', 'D'] },
      [nc(['A', 'B', 'D']), par(['A1', 'B1'], ['A', 'B']), par(['A1', 'D1'], ['A', 'D'])],
    );
    check(s, R.sectionNonparallel, { kind: 'section.nonparallel', first: ['A', 'B'], second: ['B', 'C'], triangle: ['A', 'B', 'C'] }, [
      nc(['A', 'B', 'C']),
    ]);
    expect(
      R.sectionNonparallel.check(s, { kind: 'section.nonparallel', first: ['A', 'B'], second: ['C', 'D'], triangle: ['A', 'B', 'C'] }, [
        nc(['A', 'B', 'C']),
      ]),
    ).toBeNull();
    check(s, R.sectionDirectionContained, { kind: 'section.direction-contained', line: ['A', 'B'], plane: 'base' }, [
      contained(['A', 'B']),
    ]);
    check(s, R.sectionDirectionTransfer, { kind: 'section.direction-transfer', line: ['A1', 'B1'], reference: ['A', 'B'], plane: 'base' }, [
      par(['A1', 'B1'], ['A', 'B']),
      din(['A', 'B']),
    ]);
    check(
      s,
      R.sectionPlaneDirectionTransfer,
      { kind: 'section.plane-direction-transfer', line: ['A', 'B'], first: 'base', second: 'top' },
      [{ kind: 'parallel-plane-directions', first: 'base', second: 'top' }, din(['A', 'B'])],
    );
    check(
      s,
      R.sectionNonparallelTransfer,
      {
        kind: 'section.nonparallel-transfer',
        first: ['A1', 'B1'],
        second: ['B1', 'C1'],
        referenceFirst: ['A', 'B'],
        referenceSecond: ['B', 'C'],
      },
      [np(['A', 'B'], ['B', 'C']), par(['A1', 'B1'], ['A', 'B']), par(['B1', 'C1'], ['B', 'C'])],
    );
    check(
      s,
      R.sectionParallelMembership,
      { kind: 'section.parallel-membership', point: 'D', through: 'A', direction: ['B', 'C'], plane: 'base' },
      [member('A'), par(['A', 'D'], ['B', 'C']), din(['B', 'C'])],
    );
  });
  it('retains scale or directed-equality evidence when transferring noncollinearity', () => {
    const s = cube(),
      binding: Extract<RuleBinding, { kind: 'section.noncollinear-transfer' }> = {
        kind: 'section.noncollinear-transfer',
        triangle: ['A1', 'B1', 'C1'],
        reference: ['A', 'B', 'C'],
      };
    const first: Claim[] = [
      par(['A1', 'B1'], ['A', 'B']),
      { kind: 'directed-scale', first: ['B', 'A'], second: ['A1', 'B1'], scale: q('-1') },
      { kind: 'equal-directed-segments', first: ['B1', 'A1'], second: ['B', 'A'] },
    ];
    const second: Claim[] = [
      par(['A1', 'C1'], ['A', 'C']),
      { kind: 'directed-scale', first: ['A', 'C'], second: ['A1', 'C1'], scale: q('1') },
      { kind: 'equal-directed-segments', first: ['A', 'C'], second: ['A1', 'C1'] },
    ];
    for (const p of first)
      for (const r of second) {
        const premises = [nc(['A', 'B', 'C']), p, r];
        expect(check(s, R.sectionNoncollinearTransfer, binding, premises).outputs).toEqual([nc(['A1', 'B1', 'C1'])]);
        const proposals = [
          ...R.sectionNoncollinearTransfer.propose({
            snapshot: s,
            facts: premises.map((claim) => ({ claim, key: factKey(claim) })),
            spend: () => true,
          }),
        ];
        const found = proposals.find(
          (p) =>
            p.binding.kind === binding.kind &&
            p.binding.triangle.join() === binding.triangle.join() &&
            p.binding.reference.join() === binding.reference.join(),
        );
        expect(found?.premises).toEqual(premises.map(factKey));
      }
    const bad: Claim = { kind: 'directed-scale', first: ['A1', 'B1'], second: ['A', 'B'], scale: q('0') };
    expect(R.sectionNoncollinearTransfer.check(s, binding, [nc(['A', 'B', 'C']), bad, second[0]])).toBeNull();
    expect([
      ...R.sectionNoncollinearTransfer.propose({
        snapshot: s,
        facts: [nc(['A', 'B', 'C']), bad, second[0]].map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => true,
      }),
    ]).toEqual([]);
    let charges = 0;
    expect([
      ...R.sectionNoncollinearTransfer.propose({
        snapshot: s,
        facts: [nc(['A', 'B', 'C']), first[1], second[2]].map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => ++charges < 2,
      }),
    ]).toEqual([]);
    expect(charges).toBeGreaterThan(0);
  });
  it('constructs a checked unique meet and retains its ancestry in a dependent semantic plane', () => {
    const d = { kind: 'line-intersection', first: ['A', 'C'], second: ['B', 'D'] } as const,
      p = auxiliaryId(d);
    const s = cube({ [p]: { origin: 'auxiliary', definition: d } }, { dependent: { triple: [p, 'A1', 'B1'] } });
    const b: RuleBinding = { kind: 'construction.line-intersection', point: p, first: d.first, second: d.second, plane: 'base' };
    const answer = check(s, R.constructionLineIntersection, b, [contained(d.first), contained(d.second), np(d.first, d.second)]);
    expect(answer.introduces).toEqual([p]);
    expect(applicationCost(R.constructionLineIntersection, answer, context)).toBe(2);
    check(s, R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'dependent' }, [answer.outputs[0]]);
    expect(
      R.constructionLineIntersection.check(s, { ...b, point: 'A' }, [contained(d.first), contained(d.second), np(d.first, d.second)]),
    ).toBeNull();
    const zero = { kind: 'line-intersection', first: ['A', 'B'], second: ['C', 'D'] } as const;
    expect(
      createFigureSnapshot(templateScene('cube'), [], {}, { [auxiliaryId(zero)]: { origin: 'auxiliary', definition: zero } }),
    ).toBeNull();
  });
  it('constructs the pyramid SA/CT corner only after the unequal-intercepts nonparallel proof', () => {
    const scene = templateScene('pyramid', { a: '6', h: '6', n: '4' });
    for (const [id, a, b] of [
      ['M', 'S', 'B'],
      ['N', 'S', 'D'],
      ['O', 'A', 'C'],
      ['T', 'M', 'N'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
    const d = { kind: 'line-intersection', first: ['S', 'A'], second: ['C', 'T'] } as const,
      p = auxiliaryId(d);
    const s = createFigureSnapshot(
      scene,
      ['T', 'O'],
      { diagonal: { triple: ['S', 'A', 'C'] } },
      { [p]: { origin: 'auxiliary', definition: d } },
    )!;
    const nonparallel = check(
      s,
      sectionThalesNonparallel,
      { kind: 'section.thales-nonparallel', apex: 'O', first: ['A', 'S'], second: ['C', 'T'] },
      [nc(['O', 'A', 'S']), div('C', 'O', 'A', '-1'), div('T', 'O', 'S', '1/2')],
    ).outputs[0];
    const b: Extract<RuleBinding, { kind: 'construction.line-intersection' }> = {
      kind: 'construction.line-intersection',
      point: p,
      first: d.first,
      second: d.second,
      plane: 'diagonal',
    };
    const premises = [contained(d.first, 'diagonal'), contained(d.second, 'diagonal'), nonparallel];
    expect(check(s, R.constructionLineIntersection, b, premises).introduces).toEqual([p]);
    expect(holds(s, div(p, 'S', 'A', '1/3'))).toBe(true);
    // The resolver may confirm this share but the meet rule must not output it.
    expect(R.constructionLineIntersection.check(s, b, premises)!.outputs.some((c) => c.kind === 'division')).toBe(false);
    expect(R.constructionLineIntersection.check(s, b, premises.slice(0, 2))).toBeNull();
  });
  it('replays the headline cube first corner from real sources, with a paid introduction and no coordinate premise', () => {
    const scene = templateScene('cube', { a: '6' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' } });
    const d = { kind: 'parallel-intersection', through: 'K', direction: ['A1', 'B'], carrier: ['A', 'B'] } as const,
      p = auxiliaryId(d);
    const s = createFigureSnapshot(
      scene,
      ['K'],
      {
        front: { triple: ['A', 'B', 'A1'] },
        reference: { triple: ['A1', 'B', 'C1'] },
        alpha: { definition: { form: 'parallel-plane', point: 'K', reference: ['A1', 'B', 'C1'] } },
      },
      { [p]: { origin: 'auxiliary', definition: d } },
    )!;
    const apps: Application[] = [],
      evidence = new Map<string, EvidenceRef>();
    const add = (r: RuleSpec, b: RuleBinding, premises: readonly Claim[] = []) => {
      const answer = check(s, r, b, premises);
      const app = application(
        s,
        b,
        premises.map((c) => {
          const e = evidence.get(factKey(c));
          if (!e) throw new Error('Missing real ancestry');
          return e;
        }),
        answer.outputs,
        answer.introduces,
      );
      apps.push(app);
      app.outputs.forEach((c, i) => evidence.set(factKey(c), ref(app, i)));
      return answer.outputs;
    };
    const [kDivision] = add(sourceAdmit, { kind: 'source.admit', source: 'definition.K' });
    add(R.sectionNativeFace, { kind: 'section.native-face', cycle: ['A', 'B', 'B1', 'A1'], plane: 'front' });
    add(R.sectionNoncollinear, { kind: 'section.noncollinear', triangle: ['A', 'B', 'A1'], cycle: ['A', 'B', 'B1', 'A1'] }, [
      { kind: 'convex-polygon', cycle: ['A', 'B', 'B1', 'A1'] },
    ]);
    add(R.sectionNonparallel, { kind: 'section.nonparallel', first: ['A', 'B'], second: ['A1', 'B'], triangle: ['A', 'B', 'A1'] }, [
      nc(['A', 'B', 'A1']),
    ]);
    add(incidenceAffine, { kind: 'incidence.affine', point: 'K', carrier: { kind: 'plane', plane: 'front' } }, [
      kDivision,
      member('A', 'front'),
      member('A1', 'front'),
    ]);
    for (const line of [
      ['A', 'B'],
      ['A1', 'B'],
    ] as const)
      add(
        incidenceLineInPlane,
        { kind: 'incidence.line-in-plane', line, plane: 'front' },
        line.map((p) => member(p, 'front')),
      );
    add(R.sectionDirectionContained, { kind: 'section.direction-contained', line: ['A1', 'B'], plane: 'front' }, [
      contained(['A1', 'B'], 'front'),
    ]);
    add(
      R.constructionParallelIntersection,
      { kind: 'construction.parallel-intersection', point: p, through: 'K', direction: ['A1', 'B'], carrier: ['A', 'B'], plane: 'front' },
      [member('K', 'front'), din(['A1', 'B'], 'front'), contained(['A', 'B'], 'front'), np(['A', 'B'], ['A1', 'B'])],
    );
    add(R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'alpha' });
    add(
      R.sectionParallelMembership,
      { kind: 'section.parallel-membership', point: p, through: 'K', direction: ['A1', 'B'], plane: 'alpha' },
      [member('K', 'alpha'), par(['K', p], ['A1', 'B']), din(['A1', 'B'], 'alpha')],
    );
    const graph = candidate(apps);
    const answer = replay(
      s,
      graph.candidate,
      graph.store,
      [...R.SECTION_INCIDENCE_RULES, sourceAdmit, incidenceAffine, incidenceLineInPlane],
      undefined,
      FIGURE_AUTHORITY,
      { context },
    );
    expect(answer).toMatchObject({ ok: true });
    expect(
      replay(
        s,
        graph.candidate,
        graph.store,
        [...R.SECTION_INCIDENCE_RULES, sourceAdmit, incidenceAffine, incidenceLineInPlane],
        { auxiliaries: 0 },
        FIGURE_AUTHORITY,
        { context },
      ).ok,
    ).toBe(false);
  });
  it('certifies full cube and pyramid boundaries from shares, memberships and native supporting faces', () => {
    const cases = [
      {
        shape: 'cube',
        defs: [
          ['K', 'A', 'A1', '1/3'],
          ['P', 'A', 'B', '1/3'],
          ['Q', 'B', 'C', '2/3'],
          ['R', 'C', 'C1', '1/3'],
          ['U', 'D1', 'C1', '1/3'],
          ['V', 'A1', 'D1', '2/3'],
        ],
        cycle: ['K', 'P', 'Q', 'R', 'U', 'V'],
        faces: [
          ['A', 'B', 'B1', 'A1'],
          ['A', 'B', 'C', 'D'],
          ['B', 'C', 'C1', 'B1'],
          ['C', 'D', 'D1', 'C1'],
          ['A1', 'B1', 'C1', 'D1'],
          ['D', 'A', 'A1', 'D1'],
        ],
        plane: { definition: { form: 'parallel-plane', point: 'K', reference: ['A1', 'B', 'C1'] } },
      },
      {
        shape: 'pyramid',
        defs: [
          ['P', 'S', 'A', '1/3'],
          ['M', 'S', 'B', '1/2'],
          ['N', 'S', 'D', '1/2'],
        ],
        cycle: ['P', 'M', 'C', 'N'],
        faces: [
          ['S', 'A', 'B'],
          ['S', 'B', 'C'],
          ['S', 'C', 'D'],
          ['S', 'D', 'A'],
        ],
        plane: { definition: { form: 'parallel-line', points: ['M', 'C'], line: ['B', 'D'] } },
      },
    ] as const;
    for (const c of cases) {
      const scene = templateScene(c.shape, { a: '6', h: '6', n: '4' });
      c.defs.forEach(([id, a, b, t]) => scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } }));
      const s = createFigureSnapshot(
        scene,
        c.defs.map((d) => d[0]),
        { alpha: c.plane },
        {},
      )!;
      const placements = c.cycle.map((point) => {
        const d = c.defs.find((d) => d[0] === point);
        return { point, edge: d ? ([d[1], d[2]] as LineRef) : (['B', 'C'] as LineRef) };
      });
      const b: Extract<RuleBinding, { kind: 'section.boundary' }> = {
        kind: 'section.boundary',
        plane: 'alpha',
        cycle: c.cycle,
        placements,
        faces: c.faces,
      };
      const premises: Claim[] = [
        ...c.cycle.map((p) => member(p, 'alpha')),
        ...c.cycle.flatMap((p) => {
          const d = c.defs.find((d) => d[0] === p);
          return d ? [div(d[0], d[1], d[2], d[3])] : [];
        }),
        nc([c.cycle[0], c.cycle[1], c.cycle[2]]),
      ];
      expect(check(s, R.sectionBoundary, b, premises).outputs).toContainEqual({ kind: 'section-boundary', plane: 'alpha', cycle: c.cycle });
      expect(R.sectionBoundary.check(s, { ...b, faces: [...c.faces.slice(1), c.faces[0]] }, premises)).toBeNull();
      expect(R.sectionBoundary.check(s, { ...b, placements: placements.slice(1) }, premises)).toBeNull();
      expect(
        R.sectionBoundary.check(s, { ...b, placements: placements.map((p, i) => (i ? p : { ...p, edge: ['A', 'C'] })) }, premises),
      ).toBeNull();
      expect(
        R.sectionBoundary.check(
          s,
          { ...b, cycle: c.cycle.slice(1), faces: c.faces.slice(1), placements: placements.slice(1) },
          premises.slice(1),
        ),
      ).toBeNull();
      // Theorem fixture uses genuinely authored selected points. It is not a solver-created corner authority test.
      const { id: _id, ...input } = s;
      const requested = freezeSnapshot({ ...input, section: { kind: 'section', plane: 'alpha', goalCorners: [] } });
      const proposals = [
        ...R.sectionBoundary.propose({
          snapshot: requested,
          facts: premises.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => true,
        }),
      ];
      expect(proposals).toHaveLength(1);
      const ordered = proposals[0].premises.map((key) => premises.find((c) => factKey(c) === key)!);
      expect(R.sectionBoundary.check(requested, proposals[0].binding, ordered)).not.toBeNull();
    }
  });
  it('transports directions through a third carrier only with every explicit endpoint membership', () => {
    const scene = templateScene('pyramid', { a: '6', h: '6', n: '4' });
    scene.points.push({ id: 'E', name: 'E', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'A' } });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'A', t: '1/3' } });
    const s = createFigureSnapshot(scene, ['E', 'P'], {}, {})!;
    const b: Extract<RuleBinding, { kind: 'section.collinear-directions' }> = {
      kind: 'section.collinear-directions',
      first: ['P', 'E'],
      second: ['P', 'A'],
      carrier: ['S', 'A'],
    };
    const facts: Claim[] = ['P', 'E', 'A'].map((point) => ({ kind: 'on-line', point, line: ['S', 'A'] }));
    expect(check(s, R.sectionCollinearDirections, b, facts).outputs).toEqual([par(['P', 'E'], ['P', 'A'])]);
    // Merely knowing PE parallel SA does not establish P/A carrier membership.
    expect(R.sectionCollinearDirections.check(s, b, [par(['P', 'E'], ['S', 'A'])])).toBeNull();
    expect(R.sectionCollinearDirections.check(s, { ...b, second: ['P', 'P'] }, facts)).toBeNull();
    expect(R.sectionCollinearDirections.check(s, { ...b, carrier: ['S', 'B'] }, facts)).toBeNull();
    const proposals = [
      ...R.sectionCollinearDirections.propose({
        snapshot: s,
        facts: facts.map((claim) => ({ claim, key: factKey(claim) })),
        requestedLines: [b.first, b.second],
        spend: () => true,
      }),
    ];
    expect(
      proposals.some(
        (p) => p.binding.kind === b.kind && factKey(par(p.binding.first, p.binding.second)) === factKey(par(b.first, b.second)),
      ),
    ).toBe(true);
    for (const p of proposals)
      expect(
        R.sectionCollinearDirections.check(
          s,
          p.binding,
          p.premises.map((key) => facts.find((c) => factKey(c) === key)!),
        ),
      ).not.toBeNull();
  });
  it('coalesces whole native edges while retaining every incident face obligation', () => {
    const cases = [
      { shape: 'cube', cycle: ['A', 'C', 'C1', 'A1'] },
      { shape: 'cube', cycle: ['A', 'B', 'C1', 'D1'] },
      { shape: 'prism', cycle: ['A', 'D', 'D1', 'A1'] },
      { shape: 'octahedron', cycle: ['A', 'B', 'C', 'D'] },
      { shape: 'pyramid', cycle: ['A', 'G', 'S'] },
    ];
    for (const c of cases) {
      const scene = templateScene(c.shape, { a: '6', h: '5', n: c.shape === 'pyramid' ? '12' : '6' });
      const base = createFigureSnapshot(scene, [], { alpha: { triple: [c.cycle[0], c.cycle[1], c.cycle[2]] } }, {})!;
      const { id: _id, ...data } = base;
      const s = freezeSnapshot({ ...data, section: { kind: 'section', plane: 'alpha', goalCorners: [] } });
      const native = R.sectionNativeFaces(s.figure!);
      for (const reversed of [false, true])
        for (let offset = 0; offset < c.cycle.length; offset++) {
          const ordered = reversed ? [...c.cycle].reverse() : c.cycle;
          const cycle = [...ordered.slice(offset), ...ordered.slice(0, offset)];
          const placements = cycle.map((point) => {
            const face = native.find((f) => f.includes(point))!;
            return { point, edge: [point, face[(face.indexOf(point) + 1) % face.length]] as LineRef };
          });
          const faces = cycle.map((point, i) => native.find((f) => f.includes(point) && f.includes(cycle[(i + 1) % cycle.length]))!);
          const b: Extract<RuleBinding, { kind: 'section.boundary' }> = {
            kind: 'section.boundary',
            plane: 'alpha',
            cycle,
            placements,
            faces,
          };
          const facts = [...cycle.map((p) => member(p, 'alpha')), nc([cycle[0], cycle[1], cycle[2]])];
          check(s, R.sectionBoundary, b, facts);
          const proposalFacts = [...facts, ...cycle.map((p, i) => nc([p, cycle[(i + 1) % cycle.length], cycle[(i + 2) % cycle.length]]))];
          const proposed = [
            ...R.sectionBoundary.propose({
              snapshot: s,
              facts: proposalFacts.map((claim) => ({ claim, key: factKey(claim) })),
              spend: () => true,
            }),
          ];
          expect(proposed).toHaveLength(1);
          expect(
            R.sectionBoundary.check(
              s,
              proposed[0].binding,
              proposed[0].premises.map((key) => proposalFacts.find((c) => factKey(c) === key)!),
            ),
          ).not.toBeNull();
          expect(R.sectionBoundary.check(s, { ...b, faces: faces.slice(1) }, facts)).toBeNull();
          const full = cycle.findIndex(
            (a, i) => native.filter((f) => f.includes(a) && f.includes(cycle[(i + 1) % cycle.length])).length === 2,
          );
          expect(full).toBeGreaterThanOrEqual(0);
          const alternate = native.filter((f) => f.includes(cycle[full]) && f.includes(cycle[(full + 1) % cycle.length]))[1];
          expect(R.sectionBoundary.check(s, { ...b, faces: faces.map((f, i) => (i === full ? alternate : f)) }, facts)).toBeNull();
        }
    }
  });
  it('requires checked endpoint shares and rejects shortened edges, redundant collinear corners and coplanar contact', () => {
    const scene = templateScene('cube', { a: '6' });
    for (const [id, t] of [
      ['M', '1/2'],
      ['X', '0'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t } });
    for (const cycle of [
      ['M', 'C', 'C1', 'A1'],
      ['X', 'C', 'C1', 'A1'],
      ['A', 'C', 'C1', 'A1', 'M'],
      ['A', 'B', 'C', 'D'],
    ]) {
      const s = createFigureSnapshot(
        scene,
        ['M', 'X'],
        { alpha: { triple: cycle.length === 4 && cycle[1] === 'B' ? ['A', 'B', 'C'] : ['A', 'C', 'A1'] } },
        {},
      )!;
      const native = R.sectionNativeFaces(s.figure!);
      const onFace = (p: string, f: readonly string[]) => (p === 'M' || p === 'X' ? f.includes('A') && f.includes('A1') : f.includes(p));
      const placements = cycle.map((point) => {
        const f = native.find((f) => onFace(point, f))!;
        return {
          point,
          edge: point === 'M' || point === 'X' ? (['A', 'A1'] as LineRef) : ([point, f[(f.indexOf(point) + 1) % f.length]] as LineRef),
        };
      });
      const faces = cycle.map((p, i) => native.find((f) => onFace(p, f) && onFace(cycle[(i + 1) % cycle.length], f)) ?? native[0]);
      const b: RuleBinding = { kind: 'section.boundary', plane: 'alpha', cycle, placements, faces };
      const facts = [
        ...cycle.map((p) => member(p, 'alpha')),
        ...cycle.filter((p) => p === 'M' || p === 'X').map((p) => div(p, 'A', 'A1', p === 'M' ? '1/2' : '0')),
        nc([cycle[0], cycle[1], cycle[2]]),
      ];
      if (cycle[0] === 'X') {
        expect(R.sectionBoundary.check(s, b, facts)).not.toBeNull();
        expect(
          R.sectionBoundary.check(
            s,
            b,
            facts.filter((claim) => claim.kind !== 'division'),
          ),
        ).toBeNull();
      } else expect(R.sectionBoundary.check(s, b, facts)).toBeNull();
    }
  });
  it('charges and stops every proposer without hidden coordinate enumeration', () => {
    const s = cube(),
      facts = [nc(['A', 'B', 'C']), par(['A1', 'B1'], ['A', 'B']), contained(['A', 'B']), din(['A', 'B'])];
    for (const rule of R.SECTION_INCIDENCE_RULES) {
      let spent = 0;
      expect([
        ...rule.propose({
          snapshot: s,
          facts: facts.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => {
            spent++;
            return false;
          },
        }),
      ]).toEqual([]);
      expect(spent).toBeLessThanOrEqual(12);
    }
  });
});
