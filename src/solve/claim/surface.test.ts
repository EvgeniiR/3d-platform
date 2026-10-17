import { describe, expect, it } from 'vitest';
import type { RootSumTerm } from '../../math/format';
import { rat } from '../../math/rational';
import { radSquare, radMul } from '../../math/rad';
import { v3int, vAdd, vScale } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { shape } from '../planning/demands';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { application, candidate, fixtureAuthority, graphRule, q, R, ref, world } from './core.testSupport';
import { applicationShape, canonicalSurfaceTerms, factKey, freezeSnapshot, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds, resolvePoint } from './truth';
import type { Claim, PointRecord, RuleBinding } from './types';

type Surface = Extract<Claim, { kind: 'solid-surface-area' }>;
const term = (coefficient: number, radicand: string): RootSumTerm => ({ coefficient: rat(coefficient), radicand: q(radicand) });
function native(kind = 'box', params: Record<string, string> = { a: '2', b: '3', c: '5' }) {
  const scene = templateScene(kind, params),
    snapshot = createFigureSnapshot(scene, [scene.points[0].id], {}, {})!;
  return { snapshot, vertices: scene.points.map((point) => point.id) };
}
const cases: readonly [string, Record<string, string>, readonly RootSumTerm[]][] = [
  ['cube', { a: '2' }, [term(6, '16')]],
  ['box', { a: '2', b: '3', c: '5' }, [term(2, '36'), term(2, '100'), term(2, '225')]],
  ['tetrahedron', { a: '2' }, [term(4, '3')]],
  ['octahedron', { a: '2' }, [term(8, '3')]],
  ['prism', { n: '8', a: '2', h: '3' }, [term(8, '36'), term(2, '64*(3+2*sqrt(2))')]],
  ['prism', { n: '12', a: '2', h: '3' }, [term(12, '36'), term(2, '144*(7+4*sqrt(3))')]],
  ['pyramid', { n: '12', a: '2', h: '3' }, [term(12, '16+4*sqrt(3)'), term(1, '144*(7+4*sqrt(3))')]],
];

describe('native exact surface root', () => {
  it('collects equal positive radicands with rational coefficients, stable order and no input mutation', () => {
    const terms = [
        term(2, '3'),
        { coefficient: { n: 2n, d: 4n }, radicand: q('16+4*sqrt(3)') },
        { coefficient: rat(3, 2), radicand: q('16+4*sqrt(3)') },
      ],
      before = stableKey(terms);
    const canonical = canonicalSurfaceTerms(terms);
    expect(canonical).toHaveLength(2);
    expect(canonical).toEqual(canonicalSurfaceTerms([term(2, '16+4*sqrt(3)'), term(2, '3')]));
    expect(canonicalSurfaceTerms([...terms].reverse())).toEqual(canonical);
    expect(stableKey(terms)).toBe(before);
    expect(Object.isFrozen(canonical)).toBe(true);
    for (const coefficient of [rat(0), rat(-1), { n: 1n, d: 0n }, { n: -1n, d: -1n }])
      expect(canonicalSurfaceTerms([{ coefficient, radicand: q('3') }])).toBeNull();
    for (const radicand of ['0', '-1', '1-sqrt(2)']) expect(canonicalSurfaceTerms([term(1, radicand)])).toBeNull();
    expect(canonicalSurfaceTerms([])).toEqual([]);
    // Equal numerical sums with different radicands are deliberately not a new CAS equivalence.
    expect(canonicalSurfaceTerms([term(1, '4')])).not.toEqual(canonicalSurfaceTerms([term(2, '1')]));
  });

  it('checks full native surfaces against independent exact face formulas including nested radicals', () => {
    for (const [kind, params, terms] of cases) {
      const { snapshot, vertices } = native(kind, params),
        claim: Surface = { kind: 'solid-surface-area', vertices, terms };
      expect(FIGURE_AUTHORITY.validate(snapshot), kind).toBe(true);
      expect(holds(snapshot, claim), `${kind}:${params.n ?? ''}`).toBe(true);
      expect(claimPoints(snapshot, claim)).toEqual(vertices);
      const reordered = { ...claim, vertices: [...vertices].reverse(), terms: [...terms].reverse() };
      expect(factKey(reordered)).toBe(factKey(claim));
      expect(holds(snapshot, reordered)).toBe(true);
      const split = terms.flatMap((entry) => [
        { ...entry, coefficient: rat(entry.coefficient.n, entry.coefficient.d * 2n) },
        { ...entry, coefficient: rat(entry.coefficient.n, entry.coefficient.d * 2n) },
      ]);
      expect(factKey({ ...claim, terms: split })).toBe(factKey(claim));
      expect(holds(snapshot, { ...claim, terms: split })).toBe(true);
      expect(holds(snapshot, { ...claim, terms: [...terms, terms[0]] })).toBe(false);
      expect(holds(snapshot, { ...claim, terms: terms.slice(1) })).toBe(false);
    }
  });

  it('retains exact truth under orientation, scale and translation without authorizing new sources', () => {
    const { snapshot, vertices } = native('tetrahedron', { a: '2' });
    for (const scalar of ['-2', '1/3', 'sqrt(2)']) {
      const scale = q(scalar),
        points: Record<string, PointRecord> = {};
      for (const [id, record] of Object.entries(snapshot.points))
        points[id] = {
          ...record,
          definition: { kind: 'fixed', position: vAdd(v3int(7, -3, 11), vScale(resolvePoint(snapshot, id)!, scale)) },
        };
      const moved = freezeSnapshot({ ...snapshot, points });
      const claim: Surface = {
        kind: 'solid-surface-area',
        vertices,
        terms: [{ coefficient: rat(4), radicand: radMul(q('3'), radSquare(radSquare(scale))) }],
      };
      expect(holds(moved, claim)).toBe(true);
      expect(FIGURE_AUTHORITY.validate(moved)).toBe(false);
    }
  });

  it('rejects wrong totals and incomplete, duplicate, aliased or degenerate native vertex sets', () => {
    const { snapshot, vertices } = native('cube', { a: '2' }),
      claim: Surface = { kind: 'solid-surface-area', vertices, terms: [term(6, '16')] };
    const alias = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, alias: snapshot.points[vertices[0]] } });
    for (const selected of [
      [],
      vertices.slice(1),
      [...vertices, vertices[0]],
      ['alias', ...vertices.slice(1)],
      ['missing', ...vertices.slice(1)],
    ]) {
      expect(holds(alias, { ...claim, vertices: selected })).toBe(false);
      expect(factKey({ ...claim, vertices: selected })).not.toBe(factKey(claim));
    }
    for (const terms of [
      [],
      [term(5, '16')],
      [term(6, '17')],
      [term(6, '0')],
      [term(0, '16')],
      [term(-6, '16')],
      [term(6, '-16')],
      [term(1, '576')],
    ])
      expect(holds(snapshot, { ...claim, terms })).toBe(false);
    expect(holds(freezeSnapshot({ ...snapshot, figure: undefined }), claim)).toBe(false);
    for (const defect of ['coincident', 'interior', 'coplanar'] as const) {
      const points = { ...snapshot.points };
      for (const id of defect === 'coplanar' ? vertices : [vertices.at(-1)!]) {
        const p = resolvePoint(snapshot, id)!;
        points[id] = {
          ...points[id],
          definition: {
            kind: 'fixed',
            position:
              defect === 'coplanar' ? { ...p, z: q('0') } : defect === 'interior' ? v3int(1, 1, 1) : resolvePoint(snapshot, vertices[0])!,
          },
        };
      }
      expect(holds(freezeSnapshot({ ...snapshot, points }), claim), defect).toBe(false);
    }
  });

  it('checks every nested face, pole, centre and plane dependency in all six bindings', () => {
    const original = world(),
      snapshot = freezeSnapshot({
        ...original,
        points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
        planes: { ...original.planes, hidden: { triple: ['A', 'B', 'H'] } },
      });
    const bindings: readonly RuleBinding[] = [
      { kind: 'area.triangle-polygon', cycle: ['A', 'B', 'C'] },
      { kind: 'area.regular-fan', cycle: ['A', 'B', 'C'], centre: 'D' },
      { kind: 'solid.tetrahedron-volume', vertices: ['A', 'B', 'C', 'D'] },
      {
        kind: 'solid.octahedron-volume',
        vertices: ['A', 'B', 'C', 'D'],
        equator: ['A', 'B', 'C', 'D'],
        poles: ['A', 'D'],
        centre: 'B',
        plane: 'base',
      },
      {
        kind: 'area.native-congruent-faces',
        representative: ['A', 'B', 'C'],
        faces: [
          ['A', 'B', 'D'],
          ['B', 'C', 'D'],
        ],
      },
      {
        kind: 'solid.surface-sum',
        vertices: ['A', 'B', 'C', 'D'],
        faces: [
          ['A', 'B', 'C'],
          ['A', 'B', 'D'],
        ],
      },
    ];
    const check = (binding: RuleBinding, output: Claim = R) => {
      // Injected rules test core traversal only; these are not native theorem fixtures.
      const app = application(snapshot, binding, [], [output]),
        graph = candidate([app]);
      return replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [output])], {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      });
    };
    const replaceOne = (value: unknown): unknown[] =>
      Array.isArray(value)
        ? value.flatMap((child, i) => replaceOne(child).map((changed) => value.map((old, j) => (i === j ? changed : old))))
        : ['H'];
    for (const binding of bindings) {
      expect(check(binding).ok).toBe(true);
      for (const [key, value] of Object.entries(binding)) {
        if (key === 'kind') continue;
        for (const replacement of key === 'plane' ? ['hidden'] : replaceOne(value))
          expect(check({ ...binding, [key]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
    }
    expect(check(bindings[0], { kind: 'solid-surface-area', vertices: ['A', 'B', 'C', 'H'], terms: [term(1, '1')] })).toMatchObject({
      ok: false,
      error: 'Point absent from premise ancestry',
    });
  });

  it('ignores terms only in metric shapes while preserving native vertex targets and actual evidence', () => {
    const { snapshot, vertices } = native(),
      claim: Surface = { kind: 'solid-surface-area', vertices, terms: cases[1][2] };
    const changed = { ...claim, terms: [term(99, '7')] },
      other = { ...claim, vertices: [...vertices.slice(1), 'alias'] };
    const binding: RuleBinding = { kind: 'solid.surface-sum', vertices, faces: [] };
    const original = application(snapshot, binding, [], [claim]),
      numeric = application(snapshot, binding, [], [changed]);
    expect(factKey(claim)).not.toBe(factKey(changed));
    expect(original.id).not.toBe(numeric.id);
    expect(applicationShape(original)).toBe(applicationShape(numeric));
    expect(applicationShape(original)).not.toBe(applicationShape(application(snapshot, binding, [], [other])));
    expect(shape(claim)).toBe(shape(changed));
    expect(shape(claim)).not.toBe(shape(other));
    const rule = graphRule(binding, [claim], [R]);
    const [focused] = focusRules(
      snapshot,
      [{ binding, facts: [{ kind: 'solid-surface-area', vertices: [...vertices].reverse() }] }],
      [rule],
    );
    expect(focused.check).toBe(rule.check);
    expect(focused.cost).toBe(rule.cost);
    expect([...focused.propose({ snapshot, facts: [{ key: factKey(claim), claim }], spend: () => true })]).toEqual([
      { binding, premises: [factKey(claim)] },
    ]);
  });

  it('requires source authority and retained premises even when the surface total is true', () => {
    const { snapshot, vertices } = native(),
      claim: Surface = { kind: 'solid-surface-area', vertices, terms: cases[1][2] };
    const [sourceId, sourceFact] = Object.entries(snapshot.sources)[0],
      sourceBinding: RuleBinding = { kind: 'source.admit', source: sourceId };
    const binding: RuleBinding = { kind: 'solid.surface-sum', vertices, faces: [] };
    // A deliberately injected rule isolates provenance. Actual face partition checks belong to the leaf rule.
    const source = application(snapshot, sourceBinding, [], [sourceFact.claim]),
      rules = [graphRule(sourceBinding, [], [sourceFact.claim]), graphRule(binding, [sourceFact.claim], [claim])];
    for (const provided of [false, true]) {
      const app = application(snapshot, binding, provided ? [ref(source)] : [], [claim]),
        graph = candidate(provided ? [source, app] : [app]);
      expect(replay(snapshot, graph.candidate, graph.store, rules, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        provided,
      );
      expect(
        replay(snapshot, graph.candidate, graph.store, rules, {}, { validate: () => false }, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
  });
});
