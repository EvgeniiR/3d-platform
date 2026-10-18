import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq, radNeg, radSub } from '../../math/rad';
import { v3int, vEq, vNeg, vSub } from '../../math/vec3';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { addPoint } from '../../model/sceneObjects';
import { resolveScene } from '../../model/resolveScene';
import { findLibraryTask } from '../../tasks/library';
import { TEACHER_REFERENCES } from './references';
import { COORDINATE_C2_REFERENCES, type CoordinateC2Reference } from './references.coordinate-c2';
import { COORDINATE_C2_PRESENTATION_REFERENCES } from './references.coordinate-c2-acceptance';
import { COORDINATE_C2_FIXTURES, COORDINATE_C2_HISTORICAL_INPUTS, type CoordinateC2Fixture } from './references.coordinate-c2-fixtures';
import { coordinateC2Parallelogram, coordinateC2Source, validateCoordinateC2Reference } from './references.coordinate-c2-validation';

const fixture = (id: string) => COORDINATE_C2_FIXTURES.find((f) => f.id === id)!;
const reference = (id: string) => COORDINATE_C2_REFERENCES.find((f) => f.fixture === id)!;
type Checks = ReturnType<typeof validateCoordinateC2Reference>;
const accepted = (checks: Checks) => {
  expect(checks.length).toBeGreaterThan(0);
  expect(checks.filter((c) => !c.holds)).toEqual([]);
};
function rejected(run: () => Checks) {
  let bad = false;
  try {
    bad = run().some((c) => !c.holds);
  } catch {
    bad = true;
  }
  expect(bad).toBe(true);
}
function livePositions(f: CoordinateC2Fixture) {
  const built = sceneFromTemplate(f.template.id, { ...f.template.params });
  if (!built.ok) throw new Error(built.error);
  let scene = built.scene;
  const byName = new Map(scene.points.map((p) => [p.name, p.id]));
  for (const extra of f.extras) {
    const def = extra.def;
    const result = addPoint(scene, { name: extra.name, role: 'aux', def: { ...def, a: byName.get(def.a)!, b: byName.get(def.b)! } });
    scene = result.scene;
    byName.set(extra.name, result.id);
  }
  const resolved = resolveScene(scene);
  return Object.fromEntries(
    [...byName].map(([name, id]) => {
      const point = resolved.points.find((point) => point.id === id);
      if (!point?.position) throw new Error(`Live model cannot resolve ${name}`);
      return [name, point.position];
    }),
  );
}

describe('coordinate C2 independent references with public integration', () => {
  it('retains the exact sixteen historical input definitions, without reading their answers', () => {
    expect(COORDINATE_C2_HISTORICAL_INPUTS).toHaveLength(16);
    expect(COORDINATE_C2_HISTORICAL_INPUTS.filter((f) => f.template.id === 'cube')).toHaveLength(12);
    for (const f of COORDINATE_C2_HISTORICAL_INPUTS) {
      const task = findLibraryTask(f.historicalTask!);
      expect(task?.kind).toBe('section');
      expect(task?.template).toEqual(f.template);
      expect(task?.extras ?? []).toEqual(f.extras);
      expect(task?.slots.plane).toEqual(f.plane.form ? f.plane : [...f.plane.refs]);
      expect(reference(f.id)).toBeDefined();
    }
  });
  it('keeps fixtures unique, provenance honest and coordinate coverage separate from school rules', () => {
    expect(new Set(COORDINATE_C2_REFERENCES.map((r) => r.fixture)).size).toBe(COORDINATE_C2_FIXTURES.length);
    for (const r of COORDINATE_C2_REFERENCES) {
      expect(r.integration).toBe('product-integrated');
      expect(r.provenance.source).toBe('src/solve/bench/references.coordinate-c2-fixtures.ts');
      expect(r.provenance.status).toBe('agent-drafted/unreviewed');
      expect(r.validation.proofReplay).toBe('not-implemented');
      expect(r.validation.scope).toBe('answer-and-selected-intermediates');
      expect(r.validation.pedagogy).toBe('unreviewed');
      expect(r.keyRules).toEqual([]);
      expect(TEACHER_REFERENCES.some((old) => old === r)).toBe(false);
    }
  });
  it('enrolls every mandatory migrated source under its original full-writeup ceiling', () => {
    expect(COORDINATE_C2_PRESENTATION_REFERENCES).toHaveLength(39);
    expect(COORDINATE_C2_PRESENTATION_REFERENCES.map((r) => r.fixture).sort()).toEqual(COORDINATE_C2_FIXTURES.map((f) => f.id).sort());
    for (const frozen of COORDINATE_C2_PRESENTATION_REFERENCES) {
      const ref = reference(frozen.fixture);
      const older = TEACHER_REFERENCES.find((r) => r.task === frozen.fixture && r.method === 'coordinate');
      // The final C2 paragraph compares a second recipe; it is not part of the fan proof.
      const fullFan = ref.costs.length > 1 ? ref.teacherSteps.slice(0, -1) : ref.teacherSteps;
      const fullWriteup = older && older.teacherSteps.length < fullFan.length ? older.teacherSteps : fullFan;
      expect(frozen.teacherSteps).toEqual(fullWriteup);
      expect(frozen.maxSteps).toBe(ref.physicalTarget ?? Math.max(fullWriteup.length + 1, fullWriteup.length * 1.25));
      expect(frozen.review).toBe('agent-drafted/unreviewed');
    }
    expect(COORDINATE_C2_PRESENTATION_REFERENCES.find((r) => r.fixture === 'school-box-diagonal-section')?.maxSteps).toBe(4);
  });
  it.each(COORDINATE_C2_REFERENCES)('$fixture has exact independently checked mathematics and costs', (r) =>
    accepted(validateCoordinateC2Reference(r, fixture(r.fixture))),
  );
  it.each(COORDINATE_C2_FIXTURES)('$id matches original live model coordinates, not generated solver output', (f) => {
    const own = coordinateC2Source(f).positions,
      live = livePositions(f);
    for (const [id, p] of Object.entries(own)) expect(vEq(p, live[id]), `${f.id}:${id}`).toBe(true);
    accepted(validateCoordinateC2Reference(reference(f.id), f, f, live));
  });
  it('freezes both headline hexagons with raw normals, complete ledgers and authored corner reuse', () => {
    const first = reference('cube-section-hexagon'),
      second = reference('supplement1-cube-parallel-a1bc1');
    expect(first.normal).toEqual(v3int(4, -4, 4));
    expect(first.sum).toEqual(v3int(24, -24, 24));
    expect(radEq(first.expected.squared, parseExact('432'))).toBe(true);
    expect(second.normal).toEqual(v3int(36, -36, 36));
    expect(second.sum).toEqual(v3int(52, -52, 52));
    expect(radEq(second.expected.squared, parseExact('2028'))).toBe(true);
    for (const r of [first, second]) {
      expect(r.ledger).toHaveLength(12);
      expect(r.fan).toHaveLength(4);
      expect(r.costs.map((c) => c.total)).toEqual([85]);
      expect(r.physicalTarget).toBe(10);
    }
    expect(first.costs[0].newCorners).toBe(3);
    expect(second.costs[0].newCorners).toBe(5);
    expect(first.boundary.filter((p) => ['M', 'N', 'K'].includes(p.id))).toHaveLength(3);
  });
  it('covers all four native forms twice and keeps full fan and cheaper parallelogram costs distinct', () => {
    for (const template of ['cube', 'box'])
      for (let i = 0; i < 4; i++) {
        const r = reference(`c2-${template}-horizontal-${i}`);
        expect(r.costs.map((c) => c.total)).toEqual([69, 63]);
        expect(r.physicalTarget).toBe(9);
        expect(radEq(r.expected.squared, parseExact(template === 'cube' ? '256' : '2304'))).toBe(true);
      }
    expect(reference('school-box-diagonal-section').costs.map((c) => c.total)).toEqual([61, 55]);
  });
  it('uses regular native topology and charges the centre table in both required origins', () => {
    for (const origin of ['vertex', 'center'])
      for (const dims of [
        ['6', '8'],
        ['4', '10'],
      ]) {
        const r = reference(`c2-prism3-${dims[0]}-${dims[1]}-${origin}`);
        expect(r.ledger).toHaveLength(9);
        expect(r.costs[0].total).toBe(origin === 'vertex' ? 53 : 56);
      }
    for (const origin of ['vertex', 'center'])
      for (const dims of [
        ['6', '4'],
        ['8', '6'],
      ]) {
        const r = reference(`c2-pyramid4-${dims[0]}-${dims[1]}-${origin}`);
        expect(r.ledger).toHaveLength(8);
        expect(r.costs.map((c) => c.total)).toEqual([62, 56]);
        expect(r.costs[0].operations.find((p) => p.operation === 'regular.base')?.unitCost).toBe(7);
      }
  });
});

describe('source authority, affine domain and semantic plane roles', () => {
  const f = fixture('cube-section-hexagon'),
    r = reference(f.id);
  it('rejects changed templates, forged definitions and supplied stale positions', () => {
    rejected(() => validateCoordinateC2Reference(r, f, { ...f, template: { id: 'cube', params: { a: '6' } } }));
    rejected(() =>
      validateCoordinateC2Reference(r, f, {
        ...f,
        extras: f.extras.map((e) => (e.name === 'M' ? { ...e, def: { kind: 'midpoint', a: 'A1', b: 'B1' } } : e)),
      }),
    );
    // Same position is not authority for changing the retained definition discriminant.
    rejected(() =>
      validateCoordinateC2Reference(r, f, {
        ...f,
        extras: f.extras.map((e) => (e.name === 'M' ? { ...e, def: { kind: 'on-line', a: 'A', b: 'B', t: '1/2' } } : e)),
      }),
    );
    const source = coordinateC2Source(f);
    rejected(() => validateCoordinateC2Reference(r, f, f, { ...source.positions, M: source.positions.N }));
  });
  it('accepts reordered definitions and reversed authored endpoints with their directed meaning', () => {
    accepted(validateCoordinateC2Reference(r, f, { ...f, extras: [...f.extras].reverse() }));
    const reverse = { ...f, extras: f.extras.map((e) => ({ ...e, def: { ...e.def, a: e.def.b, b: e.def.a } })) };
    accepted(validateCoordinateC2Reference(r, reverse));
    const ratio = fixture('supplement1-cube-parallel-a1bc1');
    const reversed: CoordinateC2Fixture = { ...ratio, extras: [{ name: 'K', def: { kind: 'ratio', a: 'A1', b: 'A', m: '2', n: '1' } }] };
    accepted(validateCoordinateC2Reference(reference(ratio.id), reversed));
  });
  it('preserves named point roles when authored names are permuted', () => {
    const names: Record<string, string> = { M: 'named-K', N: 'named-M', K: 'named-N' },
      name = (id: string) => names[id] ?? id;
    const renamed: CoordinateC2Fixture = {
      ...f,
      extras: f.extras.map((e) => ({ ...e, name: name(e.name) })),
      plane: { refs: f.plane.refs.map(name) },
    };
    const rr: CoordinateC2Reference = {
      ...r,
      authored: Object.fromEntries(Object.entries(r.authored).map(([id, p]) => [name(id), p])),
      boundary: r.boundary.map((p) => ({ ...p, id: name(p.id) })),
      ledger: r.ledger.map((e) => ({ ...e, points: e.points.map(name) })),
    };
    accepted(validateCoordinateC2Reference(rr, renamed));
  });
  it('reverses the raw normal with reversed plane roles, without changing the plane geometry', () => {
    const original = coordinateC2Source(f),
      reversed = coordinateC2Source({ ...f, plane: { refs: ['N', 'M', 'K'] } });
    expect(vEq(reversed.directions[0], vNeg(original.directions[0]))).toBe(true);
    expect(vEq(reversed.directions[1], vSub(original.directions[1], original.directions[0]))).toBe(true);
    expect(vEq(reversed.normal, vNeg(original.normal))).toBe(true);
    expect(radEq(reversed.offset, radNeg(original.offset))).toBe(true);
  });
  it('handles nested affine dependencies and all requested signed/radical on-line coefficients', () => {
    for (const [i, t] of ['-1', '0', '1', '2', '√2/2'].entries()) {
      const input = fixture(`c2-on-line-${i}`),
        source = coordinateC2Source(input);
      expect(radEq(source.shares.P, parseExact(t))).toBe(true);
      accepted(validateCoordinateC2Reference(reference(input.id), input));
    }
    expect(coordinateC2Source(fixture('c2-nested-midpoints')).authored).toEqual(['Q', 'P']);
  });
  it('enforces ratio versus on-line parsing and detects dependency cycles/missing parents', () => {
    const base = fixture('c2-on-line-0');
    for (const [m, n] of [
      ['-1', '2'],
      ['√2', '1'],
      ['0', '0'],
    ])
      expect(() => coordinateC2Source({ ...base, extras: [{ name: 'P', def: { kind: 'ratio', a: 'A', b: 'A1', m, n } }] })).toThrow();
    for (const [m, n, t] of [
      ['0', '3', '0'],
      ['3', '0', '1'],
    ])
      expect(
        radEq(
          coordinateC2Source({ ...base, extras: [{ name: 'P', def: { kind: 'ratio', a: 'A', b: 'A1', m, n } }] }).shares.P,
          parseExact(t),
        ),
      ).toBe(true);
    expect(() => coordinateC2Source({ ...base, extras: [{ name: 'P', def: { kind: 'midpoint', a: 'P', b: 'A' } }] })).toThrow();
    expect(() => coordinateC2Source({ ...base, extras: [{ name: 'P', def: { kind: 'midpoint', a: 'missing', b: 'A' } }] })).toThrow();
    expect(() => coordinateC2Source({ ...base, extras: [{ name: 'P', def: { kind: 'on-line', a: 'A', b: 'A', t: '2' } }] })).toThrow();
  });
  it('rejects contained parallel carriers, noncoplanar extra reference points and malformed cardinalities', () => {
    const base = fixture('c2-cube-horizontal-0');
    for (const plane of [
      { form: 'parallel-line', refs: ['A', 'B', 'D', 'C'] },
      { form: 'parallel-lines', refs: ['A', 'A', 'B', 'A', 'D'] },
      { form: 'parallel-lines', refs: ['M', 'A', 'B', 'D', 'C'] },
      { form: 'parallel-plane', refs: ['A', 'A', 'B', 'C', 'D'] },
      { form: 'parallel-plane', refs: ['M', 'A', 'B', 'C', 'D1'] },
      { form: 'parallel-line', refs: ['M', 'A', 'B'] },
    ] as const)
      expect(() => coordinateC2Source({ ...base, plane })).toThrow();
  });
  it('refuses inverse dimensions and regular frames outside the explicitly referenced first slice', () => {
    expect(() => coordinateC2Source({ ...f, template: { ...f.template, params: { a: '4', definition: 'face-diagonal' } } })).toThrow();
    const regular = fixture('c2-pyramid4-6-4-center');
    for (const params of [
      { ...regular.template.params, baseMeasure: 'circumradius' },
      { ...regular.template.params, heightMode: 'lateral-edge' },
      { ...regular.template.params, n: '6' },
    ])
      expect(() => coordinateC2Source({ ...regular, template: { ...regular.template, params } })).toThrow();
  });
});

describe('independent geometric and manifest tamper gates', () => {
  const f = fixture('cube-section-hexagon'),
    r = reference(f.id);
  it('rejects separate corner, order, share, edge-kind, fan and answer corruptions', () => {
    const mutations: CoordinateC2Reference[] = [
      { ...r, boundary: r.boundary.map((p, i) => (i === 0 ? { ...p, at: v3int(1, 0, 0) } : p)) },
      { ...r, boundary: [r.boundary[0], r.boundary[2], r.boundary[1], ...r.boundary.slice(3)] },
      { ...r, ledger: r.ledger.map((e, i) => (i === 0 ? { ...e, share: parseExact('1/3') } : e)) },
      { ...r, ledger: r.ledger.map((e, i) => (i === 0 ? { ...e, kind: 'endpoint' } : e)) },
      { ...r, ledger: r.ledger.slice(1) },
      { ...r, fan: r.fan.map((v, i) => (i === 0 ? v3int(0, 0, 0) : v)) },
      { ...r, normal: v3int(1, -1, 1), offset: parseExact('2') },
      { ...r, expected: { ...r.expected, squared: parseExact('433') } },
    ];
    for (const mutation of mutations) rejected(() => validateCoordinateC2Reference(mutation, f));
  });
  it('keeps endpoint and contained-face identities without fresh-corner charges', () => {
    for (const id of ['cube-section-triangle', 'school-box-diagonal-section', 'c2-contained-face', 'c2-on-line-1']) {
      const ref = reference(id);
      expect(ref.costs[0].newCorners).toBe(0);
      accepted(validateCoordinateC2Reference(ref, fixture(id)));
    }
    expect(reference('c2-contained-face').ledger.filter((e) => e.kind === 'contained')).toHaveLength(4);
  });
  it('refuses the parallelogram shortcut for a non-parallelogram quadrilateral', () => {
    const ref = reference('supplement1-cube-klm'),
      input = fixture(ref.fixture);
    expect(ref.boundary).toHaveLength(4);
    expect(coordinateC2Parallelogram(ref.boundary.map((p) => p.at))).toBe(false);
    expect(ref.costs.map((c) => c.recipe)).toEqual(['fan']);
    rejected(() => validateCoordinateC2Reference({ ...ref, costs: [...ref.costs, { ...ref.costs[0], recipe: 'parallelogram' }] }, input));
  });
  it.each(['cube-section-hexagon', 'c2-cube-horizontal-0', 'c2-prism3-6-8-vertex', 'c2-pyramid4-6-4-center'])(
    '%s rejects omitted required operations despite a matching reduced total',
    (id) => {
      const ref = reference(id);
      for (const [index, cost] of ref.costs.entries())
        for (const omitted of cost.operations.filter((op) => op.count > 0)) {
          const incomplete = {
            ...cost,
            operations: cost.operations.filter((op) => op.operation !== omitted.operation),
            total: cost.total - omitted.count * omitted.unitCost,
          };
          const checks = validateCoordinateC2Reference(
            { ...ref, costs: ref.costs.map((entry, at) => (at === index ? incomplete : entry)) },
            fixture(id),
          );
          expect(checks.find((c) => c.claim === 'Frozen operation total includes genuinely new corners' && !c.holds)).toBeUndefined();
          expect(
            checks.some((c) => c.role === 'manifest' && c.claim === 'Every recipe operation has its exact count' && !c.holds),
            `${cost.recipe}: omitted ${omitted.operation}`,
          ).toBe(true);
        }
    },
  );
  it('rejects altered counts and operations from another area recipe with recomputed totals', () => {
    const ref = reference('c2-cube-horizontal-0');
    for (const cost of ref.costs) {
      const extra =
        cost.recipe === 'fan'
          ? { operation: 'area.from-parallelogram', count: 1, unitCost: 2 }
          : { operation: 'area.from-cross', count: 1, unitCost: 2 };
      for (const operations of [
        [...cost.operations, extra],
        [...cost.operations, { operation: 'regular.frame', count: 1, unitCost: 1 }],
        [
          ...cost.operations,
          { operation: fixture(ref.fixture).plane.form ? 'plane.equation' : 'plane.equation-defined', count: 1, unitCost: 1 },
        ],
        cost.operations.map((op) => (op.operation === 'plane.normal' ? { ...op, count: 2 } : op)),
      ]) {
        const changed = { ...cost, operations, total: operations.reduce((sum, op) => sum + op.count * op.unitCost, 2 * cost.newCorners) };
        expect(
          validateCoordinateC2Reference(
            { ...ref, costs: ref.costs.map((entry) => (entry === cost ? changed : entry)) },
            fixture(ref.fixture),
          ).some((c) => c.role === 'manifest' && !c.holds),
        ).toBe(true);
      }
    }
  });
  it('requires exactly one fan and exactly one parallelogram candidate when applicable', () => {
    for (const id of ['cube-section-hexagon', 'c2-cube-horizontal-0']) {
      const ref = reference(id);
      for (const costs of [
        [],
        ...ref.costs.map((omitted) => ref.costs.filter((cost) => cost !== omitted)),
        ...ref.costs.map((duplicate) => [...ref.costs, duplicate]),
      ])
        expect(validateCoordinateC2Reference({ ...ref, costs }, fixture(id)).some((c) => c.role === 'manifest' && !c.holds)).toBe(true);
    }
  });
  it('normalizes absent zero counts without omitting required zero-cost sources', () => {
    const ref = reference('cube-section-triangle');
    const costs = ref.costs.map((cost) => ({
      ...cost,
      operations: [...cost.operations.filter((op) => op.count > 0), { operation: 'regular.frame', count: 0, unitCost: 1 }],
    }));
    accepted(validateCoordinateC2Reference({ ...ref, costs }, fixture(ref.fixture)));
  });
  it('rejects cost relabelling and missing operation charges while preserving the full fan', () => {
    rejected(() => validateCoordinateC2Reference({ ...r, costs: r.costs.map((c) => ({ ...c, total: c.total - 2 })) }, f));
    rejected(() => validateCoordinateC2Reference({ ...r, costs: r.costs.map((c) => ({ ...c, newCorners: 0, total: c.total - 6 })) }, f));
    rejected(() =>
      validateCoordinateC2Reference(
        {
          ...r,
          costs: r.costs.map((c) => ({
            ...c,
            operations: c.operations.map((op) => (op.operation === 'point.affine' ? { ...op, unitCost: 0 } : op)),
            total: c.total - 6,
          })),
        },
        f,
      ),
    );
    const changed = { ...r, vertexValues: { ...r.vertexValues, A: radSub(r.vertexValues.A, parseExact('1')) } };
    rejected(() => validateCoordinateC2Reference(changed, f));
  });
});
