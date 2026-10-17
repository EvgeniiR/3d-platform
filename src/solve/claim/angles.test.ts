import { describe, expect, it } from 'vitest';
import { radMul } from '../../math/rad';
import { v3, v3int, vScale } from '../../math/vec3';
import { application, candidate, fixtureAuthority, fixed, graphRule, q, ref, R, source, world } from './core.testSupport';
import { applicationShape, auxiliaryId, factKey, freezeSnapshot as freeze, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay } from './replay';
import { claimPoints, definitionParents, holds, resolvePoint } from './truth';
import type {
  AngleTarget,
  AngleValue,
  Claim,
  PointRecord,
  ProofSnapshot,
  RuleBinding,
  RuleSpec,
  SnapshotInput,
  SourceAuthority,
  Triple,
} from './types';

const freezeSnapshot = ({ id: _id, ...input }: SnapshotInput & { id?: string }): ProofSnapshot => freeze(input);

const angle = (target: AngleTarget, squared: string, sign: AngleValue['cosSign']): Claim => ({
  kind: 'angle',
  target,
  value: { cosSquared: q(squared), cosSign: sign },
});
function angleWorld(scale = '1'): ProofSnapshot {
  const points = {
    O: fixed(0, 0, 0),
    X: fixed(1, 0, 0),
    Y: fixed(0, 1, 0),
    Z: fixed(0, 0, 1),
    N: fixed(-1, 1, 0),
    E: fixed(1, 0, 1),
    C: fixed(0, 0, 2),
    T: fixed(-1, 1, 3),
    opposite: fixed(1, -1, 0),
    coincident: fixed(1, 0, 0),
  };
  return freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(points).map(([id, p]) => [
        id,
        {
          ...p,
          definition: {
            kind: 'fixed',
            position: vScale(p.definition.kind === 'fixed' ? p.definition.position : v3int(0, 0, 0), q(scale)),
          },
        },
      ]),
    ),
    planes: { xy: { triple: ['O', 'X', 'Y'] }, yz: { triple: ['O', 'Y', 'Z'] }, diagonal: { triple: ['O', 'Y', 'E'] } },
    sources: {},
    reservedNames: [],
  });
}

describe('exact signed angle claims', () => {
  it('keeps signed rays distinct from non-obtuse lines over exact scales and independent endpoint reversals', () => {
    for (const scale of ['1', '2/3', 'sqrt(2)']) {
      const snapshot = angleWorld(scale);
      const ray = angle({ kind: 'rays', at: 'O', first: 'X', second: 'N' }, '1/2', -1);
      expect(holds(snapshot, ray)).toBe(true);
      expect(holds(snapshot, angle({ kind: 'rays', at: 'O', first: 'X', second: 'opposite' }, '1/2', 1))).toBe(true);
      expect(holds(snapshot, angle({ kind: 'rays', at: 'O', first: 'X', second: 'N' }, '1/2', 1))).toBe(false);
      for (const first of [
        ['O', 'X'],
        ['X', 'O'],
      ] as const)
        for (const second of [
          ['O', 'N'],
          ['N', 'O'],
        ] as const) {
          const claim = angle({ kind: 'lines', first, second }, '1/2', 1);
          expect(holds(snapshot, claim)).toBe(true);
          expect(factKey(claim)).toBe(factKey(angle({ kind: 'lines', first: ['N', 'O'], second: ['X', 'O'] }, '1/2', 1)));
        }
      expect(factKey(ray)).toBe(factKey(angle({ kind: 'rays', at: 'O', first: 'N', second: 'X' }, '1/2', -1)));
      expect(factKey(ray)).not.toBe(factKey(angle({ kind: 'rays', at: 'O', first: 'coincident', second: 'N' }, '1/2', -1)));
      expect(holds(snapshot, angle({ kind: 'lines', first: ['O', 'X'], second: ['Z', 'E'] }, '1', 1))).toBe(true);
    }
  });

  it('certifies zero, straight and right rays without accepting malformed angle values or collapsed carriers', () => {
    const snapshot = angleWorld();
    const target: AngleTarget = { kind: 'rays', at: 'O', first: 'X', second: 'Y' };
    const binding: RuleBinding = { kind: 'angle.cosine', at: 'O', a: 'X', b: 'Y' };
    expect(applicationShape(application(snapshot, binding, [], [angle(target, '1/2', -1)]))).toBe(
      applicationShape(application(snapshot, binding, [], [angle(target, '1/3', 1)])),
    );

    expect(holds(snapshot, angle(target, '0', 0))).toBe(true);
    expect(holds(snapshot, angle({ kind: 'rays', at: 'O', first: 'N', second: 'opposite' }, '1', -1))).toBe(true);
    expect(holds(snapshot, angle({ kind: 'rays', at: 'O', first: 'X', second: 'coincident' }, '1', 1))).toBe(true);
    for (const [squared, sign] of [
      ['0', 1],
      ['0', -1],
      ['1/2', 0],
      ['-1', 1],
      ['2', 1],
    ] as const)
      expect(holds(snapshot, angle(target, squared, sign))).toBe(false);
    expect(holds(snapshot, { kind: 'angle', target, value: { cosSquared: q('0'), cosSign: 2 } } as unknown as Claim)).toBe(false);
    for (const bad of [
      angle({ kind: 'rays', at: 'O', first: 'O', second: 'X' }, '1', 1),
      angle({ kind: 'lines', first: ['X', 'coincident'], second: ['O', 'Y'] }, '1', 1),
      angle({ kind: 'dihedral', edge: ['O', 'Z'], first: 'C', second: 'X' }, '1', 1),
      angle({ kind: 'planes', first: 'xy', second: 'missing' }, '1', 1),
    ])
      expect(holds(snapshot, bad)).toBe(false);
  });

  it('reconstructs plane angles and line-plane complements from carriers under every plane vertex order', () => {
    const original = angleWorld();
    const triples: Triple[] = [
      ['O', 'X', 'Y'],
      ['O', 'Y', 'X'],
      ['X', 'O', 'Y'],
      ['X', 'Y', 'O'],
      ['Y', 'O', 'X'],
      ['Y', 'X', 'O'],
    ];
    for (const triple of triples) {
      const snapshot = freezeSnapshot({ ...original, planes: { ...original.planes, xy: { triple } } });
      expect(holds(snapshot, angle({ kind: 'planes', first: 'xy', second: 'diagonal' }, '1/2', 1))).toBe(true);
      expect(holds(snapshot, angle({ kind: 'planes', first: 'xy', second: 'diagonal' }, '1/2', -1))).toBe(false);
      expect(holds(snapshot, angle({ kind: 'line-plane', line: ['O', 'E'], plane: 'xy' }, '1/2', 1))).toBe(true);
      expect(holds(snapshot, angle({ kind: 'line-plane', line: ['O', 'Z'], plane: 'xy' }, '0', 0))).toBe(true);
      expect(holds(snapshot, angle({ kind: 'line-plane', line: ['Z', 'E'], plane: 'xy' }, '1', 1))).toBe(true);
      expect(holds(snapshot, { kind: 'planes-perpendicular', first: 'xy', second: 'yz' })).toBe(true);
      expect(holds(snapshot, { kind: 'planes-perpendicular', first: 'xy', second: 'diagonal' })).toBe(false);
    }
    const planes = angle({ kind: 'planes', first: 'xy', second: 'yz' }, '0', 0);
    expect(factKey(planes)).toBe(factKey(angle({ kind: 'planes', first: 'yz', second: 'xy' }, '0', 0)));
    expect(new Set(claimPoints(original, planes))).toEqual(new Set(['O', 'X', 'Y', 'Z']));
  });

  it('retains the requested half-planes under edge reversal and different perpendicular feet', () => {
    const snapshot = angleWorld();
    for (const edge of [
      ['O', 'Z'],
      ['Z', 'O'],
    ] as const) {
      const claim = angle({ kind: 'dihedral', edge, first: 'X', second: 'T' }, '1/2', -1);
      expect(holds(snapshot, claim)).toBe(true);
      expect(factKey(claim)).toBe(factKey(angle({ kind: 'dihedral', edge: ['O', 'Z'], first: 'T', second: 'X' }, '1/2', -1)));
      expect(holds(snapshot, angle({ kind: 'dihedral', edge, first: 'X', second: 'opposite' }, '1/2', 1))).toBe(true);
      expect(holds(snapshot, angle({ kind: 'dihedral', edge, first: 'X', second: 'T' }, '1/2', 1))).toBe(false);
    }
  });

  it('certifies the obtuse octahedral dihedral separately from the acute plane angle', () => {
    const snapshot = freezeSnapshot({
      points: { A: fixed(1, 0, 0), B: fixed(0, 1, 0), C: fixed(-1, 0, 0), D: fixed(0, -1, 0), S: fixed(0, 0, 1), T: fixed(0, 0, -1) },
      planes: { upper: { triple: ['S', 'A', 'B'] }, lower: { triple: ['T', 'B', 'A'] } },
      sources: {},
      reservedNames: [],
      figure: { kind: 'regular-octahedron', equator: ['A', 'B', 'C', 'D'], poles: ['S', 'T'], edge: q('sqrt(2)'), mode: 'edge' },
    });
    expect(holds(snapshot, angle({ kind: 'dihedral', edge: ['A', 'B'], first: 'S', second: 'T' }, '1/9', -1))).toBe(true);
    expect(holds(snapshot, angle({ kind: 'planes', first: 'upper', second: 'lower' }, '1/9', 1))).toBe(true);
    expect(holds(snapshot, angle({ kind: 'dihedral', edge: ['A', 'B'], first: 'S', second: 'T' }, '1/9', 1))).toBe(false);
    const authority: SourceAuthority = {
      validate: (input) =>
        Object.entries(input.points).every(
          ([id, record]) =>
            record.origin !== 'given' ||
            (!!snapshot.points[id] && stableKey(record.definition) === stableKey(snapshot.points[id].definition)),
        ),
    };
    const binding: RuleBinding = { kind: 'definition.octahedron', source: 'figure' };
    const output: Claim = { kind: 'square', cycle: ['A', 'B', 'C', 'D'] };
    const app = application(snapshot, binding, [], [output]),
      graph = candidate([app]);
    const rule = graphRule(binding, [], [output]);
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, authority, { context }).ok).toBe(true);
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, undefined, { context })).toMatchObject({
      ok: false,
      error: 'Unverified given authority',
    });
    const forged = freezeSnapshot({
      ...snapshot,
      points: { ...snapshot.points, T: { origin: 'auxiliary', definition: { kind: 'translation', origin: 'A', from: 'B', to: 'C' } } },
    });
    const stolen = application(forged, binding, [], [output]),
      stolenGraph = candidate([stolen]);
    expect(replay(forged, stolenGraph.candidate, stolenGraph.store, [rule], undefined, authority, { context })).toMatchObject({
      ok: false,
      error: 'Point absent from premise ancestry',
    });
  });

  it('measures point-line distance including external and zero feet without creating a zero-length line', () => {
    const snapshot = angleWorld();
    const positive: Claim = { kind: 'distance-to-line-sq', point: 'N', line: ['O', 'X'], value: q('1') };
    expect(holds(snapshot, positive)).toBe(true);
    expect(factKey(positive)).toBe(factKey({ ...positive, line: ['X', 'O'] }));
    expect(holds(snapshot, { ...positive, point: 'coincident', value: q('0') })).toBe(true);
    expect(holds(snapshot, { ...positive, line: ['X', 'coincident'], value: q('0') })).toBe(false);
    expect(holds(snapshot, { ...positive, value: q('-1') })).toBe(false);
  });
});

describe('angle and translation proof admission', () => {
  it('requires theorem premises even when an angle is numerically true and rejects a false signed conclusion', () => {
    const snapshot = world(),
      seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const binding: RuleBinding = { kind: 'angle.cosine', at: 'A', a: 'B', b: 'C' };
    const claim = angle({ kind: 'rays', at: 'A', first: 'B', second: 'C' }, '0', 0);
    const rule = graphRule(binding, [R], [claim], 1);
    for (const includePremise of [false, true]) {
      const app = application(snapshot, binding, includePremise ? [ref(seed)] : [], [claim]);
      const graph = candidate(includePremise ? [seed, app] : [app]);
      const checked = replay(snapshot, graph.candidate, graph.store, [source(), rule], undefined, fixtureAuthority, { context });
      expect(checked.ok).toBe(includePremise);
    }
    const falseClaim = angle({ kind: 'rays', at: 'A', first: 'B', second: 'C' }, '1/2', -1);
    const app = application(snapshot, binding, [ref(seed)], [falseClaim]);
    const graph = candidate([seed, app]);
    expect(
      replay(snapshot, graph.candidate, graph.store, [source(), graphRule(binding, [R], [falseClaim])], undefined, fixtureAuthority, {
        context,
      }),
    ).toMatchObject({ ok: false, error: 'False or undefined conclusion' });
  });

  it('owns directed translations, charges their introduction once and rejects borrowed or relabelled points', () => {
    const original = world();
    const definition = { kind: 'translation', origin: 'C', from: 'A', to: 'B' } as const;
    const snapshot = freezeSnapshot({ ...original, points: { ...original.points, M: { origin: 'auxiliary', definition } } });
    expect(resolvePoint(snapshot, 'M')).toEqual(v3int(1, 1, 0));
    expect(definitionParents(definition)).toEqual(['C', 'A', 'B']);
    expect(auxiliaryId(definition)).not.toBe(auxiliaryId({ ...definition, from: 'B', to: 'A' }));
    expect(auxiliaryId(definition)).not.toBe(auxiliaryId({ ...definition, origin: 'B', to: 'C' }));
    const build: RuleBinding = { ...definition, point: 'M', kind: 'construction.translation' };
    const translated: Claim = { kind: 'equal-directed-segments', first: ['C', 'M'], second: ['A', 'B'] };
    const builder: RuleSpec = { ...graphRule(build, [], [translated]), check: () => ({ outputs: [translated], introduces: ['M'] }) };
    const built = application(snapshot, build, [], [translated], ['M']);
    const use: RuleBinding = { kind: 'angle.rays-directions', at: 'A', a: 'B', b: 'M' };
    const output = angle({ kind: 'rays', at: 'A', first: 'B', second: 'M' }, '1/2', 1);
    const reader = graphRule(use, [translated], [output], 1);
    const app = application(snapshot, use, [ref(built)], [output]);
    const graph = candidate([built, app]);
    expect(replay(snapshot, graph.candidate, graph.store, [builder, reader], undefined, fixtureAuthority, { context })).toMatchObject({
      ok: true,
      proof: { cost: 3 },
    });
    const stolen = application(snapshot, use, [], [output]),
      stolenGraph = candidate([stolen]);
    expect(
      replay(snapshot, stolenGraph.candidate, { ...stolenGraph.store, [built.id]: built }, [reader], undefined, fixtureAuthority, {
        context,
      }),
    ).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
    const wrong = { ...build, origin: 'B', to: 'C' };
    const forged = application(snapshot, wrong, [], [translated], ['M']),
      forgedGraph = candidate([forged]);
    expect(replay(snapshot, forgedGraph.candidate, forgedGraph.store, [builder], undefined, fixtureAuthority, { context })).toMatchObject({
      ok: false,
      error: 'Conflicting construction ownership',
    });
    const laundered = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, M: { origin: 'given', definition } } });
    const free = application(laundered, use, [], [output]),
      freeGraph = candidate([free]);
    expect(
      replay(laundered, freeGraph.candidate, freeGraph.store, [graphRule(use, [], [output])], undefined, fixtureAuthority, { context }),
    ).toMatchObject({ ok: false, error: 'Unverified given authority' });
    const zero = freezeSnapshot({
      ...original,
      points: { ...original.points, M: { origin: 'auxiliary', definition: { ...definition, to: 'A' } } },
    });
    expect(resolvePoint(zero, 'M')).toBeNull();
    const circular = freezeSnapshot({
      ...original,
      points: { ...original.points, M: { origin: 'auxiliary', definition: { ...definition, origin: 'M' } } },
    });
    expect(resolvePoint(circular, 'M')).toBeNull();
  });

  it('requires carrier and side witnesses in the ancestry even when they are not in the output', () => {
    const original = world();
    const snapshot = freezeSnapshot({
      ...original,
      points: { ...original.points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
      planes: { ...original.planes, hidden: { triple: ['A', 'M', 'D'] } },
    });
    const output = angle({ kind: 'rays', at: 'A', first: 'B', second: 'C' }, '0', 0);
    for (const binding of [
      { kind: 'angle.line-plane-normal', line: ['A', 'B'], plane: 'hidden', normal: ['A', 'C'] },
      { kind: 'angle.linear-dihedral', edge: ['A', 'B'], first: 'C', second: 'D', firstFoot: 'A', secondFoot: 'B', translated: 'M' },
      { kind: 'regular.chord', cycle: ['A', 'B', 'C'], centre: 'M', first: 'A', second: 'B' },
    ] satisfies RuleBinding[]) {
      const app = application(snapshot, binding, [], [output]),
        graph = candidate([app]);
      expect(
        replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [output])], undefined, fixtureAuthority, { context }),
      ).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
    }
  });

  it('keeps zero-cost angle cycles subject to the same acyclic replay boundary', () => {
    const snapshot = world();
    const binding: RuleBinding = { kind: 'angle.lines-directions', first: ['A', 'B'], second: ['A', 'C'] };
    const output = angle({ kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] }, '0', 0);
    const app = { ...application(snapshot, binding, [], [output]), id: 'circular-angle' };
    const graph = candidate([{ ...app, premises: [ref(app)] }]);
    expect(
      replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [output], [output])], undefined, fixtureAuthority, { context }),
    ).toMatchObject({ ok: false, error: 'Circular application evidence' });
  });
});

describe('regular polygon boundary for direct octagonal and dodecagonal sources', () => {
  it('certifies exact cycles while rejecting star order, repeated positions and unsupported counts', () => {
    const polygons = [
      [
        ['1', '0'],
        ['sqrt(2)/2', 'sqrt(2)/2'],
        ['0', '1'],
        ['-sqrt(2)/2', 'sqrt(2)/2'],
        ['-1', '0'],
        ['-sqrt(2)/2', '-sqrt(2)/2'],
        ['0', '-1'],
        ['sqrt(2)/2', '-sqrt(2)/2'],
      ],
      [
        ['1', '0'],
        ['sqrt(3)/2', '1/2'],
        ['1/2', 'sqrt(3)/2'],
        ['0', '1'],
        ['-1/2', 'sqrt(3)/2'],
        ['-sqrt(3)/2', '1/2'],
        ['-1', '0'],
        ['-sqrt(3)/2', '-1/2'],
        ['-1/2', '-sqrt(3)/2'],
        ['0', '-1'],
        ['1/2', '-sqrt(3)/2'],
        ['sqrt(3)/2', '-1/2'],
      ],
    ];
    for (const coordinates of polygons)
      for (const scale of ['1', '2/3', 'sqrt(2)']) {
        const points: Record<string, PointRecord> = Object.fromEntries(
          coordinates.map(([x, y], i) => [
            String(i),
            { origin: 'given', definition: { kind: 'fixed', position: v3(radMul(q(x), q(scale)), radMul(q(y), q(scale)), q('0')) } },
          ]),
        );
        points.O = fixed(0, 0, 0);
        const snapshot = freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
        const cycle = coordinates.map((_, i) => String(i)),
          n = cycle.length;
        for (const order of [cycle, [...cycle].reverse()])
          for (let start = 0; start < n; start++) {
            const rotated = [...order.slice(start), ...order.slice(0, start)];
            expect(holds(snapshot, { kind: 'regular-polygon', cycle: rotated })).toBe(true);
            expect(holds(snapshot, { kind: 'polygon-centre', point: 'O', cycle: rotated })).toBe(true);
          }
        const star = cycle.map((_, i) => cycle[(i * (n === 8 ? 3 : 5)) % n]);
        expect(holds(snapshot, { kind: 'regular-polygon', cycle: star })).toBe(false);
        expect(holds(snapshot, { kind: 'regular-polygon', cycle: cycle.slice(0, 5) })).toBe(false);
        const coincident = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, '1': snapshot.points['0'] } });
        expect(holds(coincident, { kind: 'regular-polygon', cycle })).toBe(false);
      }
  });
});
