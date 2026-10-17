import { describe, expect, it } from 'vitest';
import { radMul, radSquare } from '../../math/rad';
import { v3int, vAdd, vScale } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { application, candidate, fixtureAuthority, graphRule, q, R, ref, world } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds, resolvePoint } from './truth';
import type { Claim, RuleBinding } from './types';

type SolidVolume = Extract<Claim, { kind: 'solid-volume-sq' }>;
function native(kind = 'box', params = { a: '2', b: '3', c: '5' } as Record<string, string>) {
  const scene = templateScene(kind, params);
  const snapshot = createFigureSnapshot(scene, [scene.points[0].id], {}, {})!;
  const claim: SolidVolume = { kind: 'solid-volume-sq', vertices: scene.points.map((point) => point.id), value: q('900') };
  return { snapshot, claim };
}

describe('native whole-solid volume core contract', () => {
  it('canonicalizes the full semantic set without erasing multiplicity, values or coincident aliases', () => {
    const { snapshot, claim } = native();
    const key = factKey(claim);
    expect(factKey({ ...claim, vertices: [...claim.vertices].reverse() })).toBe(key);
    expect(factKey({ ...claim, vertices: [...claim.vertices.slice(3), ...claim.vertices.slice(0, 3)] })).toBe(key);
    expect(factKey({ ...claim, vertices: [...claim.vertices, claim.vertices[0]] })).not.toBe(key);
    expect(factKey({ ...claim, vertices: ['alias', ...claim.vertices.slice(1)] })).not.toBe(key);
    expect(factKey({ ...claim, value: q('901') })).not.toBe(key);
    expect(claimPoints(snapshot, claim)).toEqual(claim.vertices);
  });

  it('checks native families against independent exact volume formula expectations', () => {
    const cases: readonly [string, Record<string, string>, string][] = [
      ['cube', { a: '2' }, '64'],
      ['box', { a: '2', b: '3', c: '5' }, '900'],
      ['prism', { n: '3', a: '2', h: '3' }, '27'],
      ['prism', { n: '6', a: '2', h: '3' }, '972'],
      ['prism', { n: '8', a: '2', h: '3' }, '576*(3+2*sqrt(2))'],
      ['prism', { n: '12', a: '2', h: '3' }, '1296*(7+4*sqrt(3))'],
      ['pyramid', { n: '4', a: '6', h: '4' }, '2304'],
      ['tetrahedron', { a: '2' }, '8/9'],
      ['octahedron', { a: '2' }, '128/9'],
    ];
    for (const [kind, params, squaredVolume] of cases) {
      const { snapshot, claim } = native(kind, params);
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      expect(holds(snapshot, { ...claim, value: q(squaredVolume) }), kind).toBe(true);
    }
  });

  it('preserves exact volume squared under vertex reordering, translation, scaling and orientation reversal', () => {
    const { snapshot, claim } = native();
    for (const scalar of ['1/3', 'sqrt(2)', '-2']) {
      const scale = q(scalar);
      // Oracle-only transformations: these are not new source-admitted school givens.
      const moved = freezeSnapshot({
        ...snapshot,
        points: Object.fromEntries(
          Object.entries(snapshot.points).map(([id, record]) => [
            id,
            { ...record, definition: { kind: 'fixed', position: vAdd(v3int(7, -3, 11), vScale(resolvePoint(snapshot, id)!, scale)) } },
          ]),
        ),
      });
      const value = radMul(claim.value, radSquare(radMul(radSquare(scale), scale)));
      for (const vertices of [claim.vertices, [...claim.vertices].reverse(), [...claim.vertices.slice(2), ...claim.vertices.slice(0, 2)]])
        expect(holds(moved, { ...claim, vertices, value })).toBe(true);
    }
  });

  it('rejects nonpositive values, incomplete or aliased targets and non-volume regions', () => {
    const { snapshot, claim } = native();
    const alias = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, alias: snapshot.points[claim.vertices[0]] } });
    for (const bad of [
      { ...claim, value: q('0') },
      { ...claim, value: q('-900') },
      { ...claim, value: q('901') },
      { ...claim, vertices: claim.vertices.slice(0, -1) },
      { ...claim, vertices: [...claim.vertices, claim.vertices[0]] },
      { ...claim, vertices: ['alias', ...claim.vertices.slice(1)] },
      { ...claim, vertices: ['missing', ...claim.vertices.slice(1)] },
      { ...claim, vertices: [] },
    ])
      expect(holds(alias, bad)).toBe(false);
    expect(holds(freezeSnapshot({ ...snapshot, figure: undefined }), claim)).toBe(false);
    for (const defect of ['coincident', 'interior', 'coplanar'] as const) {
      const points = { ...snapshot.points };
      if (defect === 'coplanar') {
        for (const id of claim.vertices) {
          const p = resolvePoint(snapshot, id)!;
          points[id] = { ...points[id], definition: { kind: 'fixed', position: { ...p, z: q('0') } } };
        }
      } else {
        const position = defect === 'coincident' ? resolvePoint(snapshot, claim.vertices[0])! : v3int(1, 1, 1);
        points[claim.vertices.at(-1)!] = { ...points[claim.vertices.at(-1)!], definition: { kind: 'fixed', position } };
      }
      expect(holds(freezeSnapshot({ ...snapshot, points }), claim), defect).toBe(false);
    }
  });

  it('checks all binding witnesses and relative-plane dependencies before the injected theorem', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: { ...base.points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'C', b: 'D' } } },
      planes: { ...base.planes, hidden: { definition: { form: 'parallel-line', points: ['A', 'B'], line: ['C', 'M'] } } },
    });
    for (const kind of ['solid.prism-volume', 'solid.pyramid-volume'] as const) {
      const binding: RuleBinding = { kind, vertices: ['A', 'B', 'C', 'D'], base: ['A', 'B', 'C'], basePlane: 'base', apex: 'D', foot: 'A' };
      // Injected rules isolate core dependency bookkeeping; they do not implement solid theorems.
      const check = (actual: RuleBinding, output: Claim = R) => {
        const app = application(snapshot, actual, [], [output]),
          graph = candidate([app]);
        return replay(snapshot, graph.candidate, graph.store, [graphRule(actual, [], [output])], {}, fixtureAuthority, {
          context: PILOT_PROOF_CONTEXT,
        });
      };
      expect(check(binding).ok).toBe(true);
      for (const [key, value] of Object.entries(binding)) {
        if (key === 'kind') continue;
        const replacements = Array.isArray(value)
          ? value.map((_, i) => value.map((point, j) => (i === j ? 'M' : point)))
          : [key === 'basePlane' ? 'hidden' : 'M'];
        for (const replacement of replacements)
          expect(check({ ...binding, [key]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
      expect(check(binding, { kind: 'solid-volume-sq', vertices: ['A', 'B', 'C', 'M'], value: q('1') })).toMatchObject({
        ok: false,
        error: 'Point absent from premise ancestry',
      });
    }
  });

  it('does not replace premise or source authority checks with numeric volume truth', () => {
    const { snapshot, claim } = native();
    const [sourceId, sourceFact] = Object.entries(snapshot.sources)[0];
    const binding: RuleBinding = {
      kind: 'solid.prism-volume',
      vertices: claim.vertices,
      base: claim.vertices.slice(0, 4),
      basePlane: 'base',
      apex: claim.vertices[4],
      foot: claim.vertices[0],
    };
    const withPlane = freezeSnapshot({
      ...snapshot,
      planes: { base: { triple: [claim.vertices[0], claim.vertices[1], claim.vertices[2]] } },
    });
    const sourceBinding: RuleBinding = { kind: 'source.admit', source: sourceId };
    const seed = application(withPlane, sourceBinding, [], [sourceFact.claim]);
    const rules = [graphRule(sourceBinding, [], [sourceFact.claim]), graphRule(binding, [sourceFact.claim], [claim])];
    for (const supplied of [false, true]) {
      const app = application(withPlane, binding, supplied ? [ref(seed)] : [], [claim]),
        graph = candidate(supplied ? [seed, app] : [app]);
      expect(replay(withPlane, graph.candidate, graph.store, rules, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        supplied,
      );
      expect(
        replay(withPlane, graph.candidate, graph.store, rules, {}, { validate: () => false }, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
  });

  it('focuses the value-free volume demand without erasing the checked fact value', () => {
    const { snapshot, claim } = native();
    const binding: RuleBinding = {
      kind: 'solid.prism-volume',
      vertices: claim.vertices,
      base: claim.vertices.slice(0, 4),
      basePlane: 'base',
      apex: claim.vertices[4],
      foot: claim.vertices[0],
    };
    const rule = graphRule(binding, [claim], [R]);
    const [focused] = focusRules(snapshot, [{ binding, facts: [{ kind: claim.kind, vertices: [...claim.vertices].reverse() }] }], [rule]);
    expect(focused.check).toBe(rule.check);
    expect([...focused.propose({ snapshot, facts: [{ key: factKey(claim), claim }], spend: () => true })]).toEqual([
      { binding, premises: [factKey(claim)] },
    ]);
  });
});
