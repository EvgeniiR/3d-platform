import { describe, expect, it } from 'vitest';
import { radDiv, radMul, radSquare, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { application, candidate, fixed, graphRule, q, ref } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds } from './truth';
import type { Claim, PointRecord, RuleBinding, Tetra, Triple } from './types';

const whole: Tetra = ['O', 'A', 'B', 'C'],
  cut: Triple = ['P', 'Q', 'R'];
const small: Tetra = ['O', ...cut],
  remainder = ['A', 'B', 'C', ...cut];
const partition: Extract<Claim, { kind: 'tetrahedron-partition' }> = { kind: 'tetrahedron-partition', tetra: whole, cut };
const volume = (vertices: readonly string[], value: string): Claim => ({ kind: 'polyhedron-volume-sq', vertices, value: q(value) });
const ratio = (numerator: readonly string[], denominator: readonly string[], value: string): Claim => ({
  kind: 'volume-ratio',
  numerator,
  denominator,
  value: q(value),
});
/** Geometry-only fixtures; they do not authorize source facts or the parts theorems. */
function fixture(dimensions = [6, 8, 10], shares = ['1/2', '1/3', '1/4'], reverse = false) {
  const points: Record<string, PointRecord> = {
    O: fixed(0, 0, 0),
    A: fixed(dimensions[0], 0, 0),
    B: fixed(0, dimensions[1], 0),
    C: fixed(0, 0, dimensions[2]),
    alias: fixed(dimensions[0], 0, 0),
    inside: fixed(1, 1, 1),
    onFace: fixed(1, 1, 0),
  };
  cut.forEach((id, i) => {
    points[id] = {
      origin: 'given',
      definition: {
        kind: 'division',
        a: reverse ? whole[i + 1] : 'O',
        b: reverse ? 'O' : whole[i + 1],
        t: reverse ? radSub(q('1'), q(shares[i])) : q(shares[i]),
      },
    };
  });
  return freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
}
const orders = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

describe('selected volume and paired tetrahedron partition claims', () => {
  it('checks the independent unequal-share box and midpoint cube reference values', () => {
    for (const reverse of [false, true]) {
      const box = fixture(undefined, undefined, reverse),
        cube = fixture([6, 6, 6], ['1/2', '1/2', '1/2'], reverse);
      for (const [snapshot, expected] of [
        [box, ['6400', '100/9', '52900/9', '1/24', '1/23', '23']],
        [cube, ['1296', '81/4', '3969/4', '1/8', '1/7', '7']],
      ] as const) {
        expect(holds(snapshot, partition)).toBe(true);
        const [w, s, h, sw, sh, hs] = expected;
        for (const claim of [
          volume(whole, w),
          volume(small, s),
          volume(remainder, h),
          ratio(small, whole, sw),
          ratio(small, remainder, sh),
          ratio(remainder, small, hs),
          ratio(remainder, remainder, '1'),
        ])
          expect(holds(snapshot, claim), claim.kind).toBe(true);
      }
    }
  });

  it('preserves exact unsquared quotients across varying dimensions and strict shares', () => {
    for (const dimensions of [
      [1, 2, 3],
      [3, 7, 11],
      [6, 8, 10],
    ])
      for (const shares of [
        ['1/2', '1/3', '1/4'],
        ['2/3', '3/4', '4/5'],
        ['1/7', '1/11', '1/13'],
      ]) {
        const snapshot = fixture(dimensions, shares);
        const w = radDiv(dimensions.map(String).map(q).reduce(radMul), q('6'))!;
        const r = shares.map(q).reduce(radMul),
          volumes = [w, radMul(w, r), radMul(w, radSub(q('1'), r))];
        const bodies = [whole, small, remainder];
        expect(holds(snapshot, partition)).toBe(true);
        bodies.forEach((vertices, i) => {
          expect(holds(snapshot, { kind: 'polyhedron-volume-sq', vertices, value: radSquare(volumes[i]) })).toBe(true);
          bodies.forEach((denominator, j) => {
            expect(
              holds(snapshot, { kind: 'volume-ratio', numerator: vertices, denominator, value: radDiv(volumes[i], volumes[j])! }),
            ).toBe(true);
          });
        });
      }
  });

  it('canonicalizes body sets independently and pairs cut roles only under simultaneous permutations', () => {
    const snapshot = fixture();
    expect(factKey(volume([...whole].reverse(), '6400'))).toBe(factKey(volume(whole, '6400')));
    expect(factKey(ratio([...small].reverse(), [...remainder].reverse(), '1/23'))).toBe(factKey(ratio(small, remainder, '1/23')));
    expect(factKey(ratio(small, remainder, '1'))).not.toBe(factKey(ratio(remainder, small, '1')));
    for (const order of orders) {
      const changed = {
        ...partition,
        tetra: ['O', whole[order[0] + 1], whole[order[1] + 1], whole[order[2] + 1]] as Tetra,
        cut: [cut[order[0]], cut[order[1]], cut[order[2]]] as Triple,
      };
      expect(factKey(changed)).toBe(factKey(partition));
      expect(holds(snapshot, changed)).toBe(true);
    }
    for (const changed of [
      { ...partition, cut: ['Q', 'P', 'R'] as Triple },
      { ...partition, tetra: ['A', 'O', 'B', 'C'] as Tetra },
    ]) {
      expect(factKey(changed)).not.toBe(factKey(partition));
      expect(holds(snapshot, changed)).toBe(false);
    }
    expect(factKey(volume([...whole, 'A'], '6400'))).not.toBe(factKey(volume(whole, '6400')));
    expect(factKey(volume(['O', 'alias', 'B', 'C'], '6400'))).not.toBe(factKey(volume(whole, '6400')));
  });

  it('rejects non-extreme selections, duplicate/coincident vertices and false or nonpositive metrics', () => {
    const snapshot = fixture();
    const invalid = [
      whole.slice(0, 3),
      [...whole, 'A'],
      [...whole, 'alias'],
      [...whole, 'inside'],
      [...whole, 'onFace'],
      ['O', 'A', 'B', 'P'],
      ['O', 'A', 'B', 'missing'],
      Array<string>(41).fill('A'),
    ];
    for (const vertices of invalid) {
      expect(holds(snapshot, volume(vertices, '6400'))).toBe(false);
      expect(holds(snapshot, ratio(vertices, whole, '1'))).toBe(false);
      expect(holds(snapshot, ratio(whole, vertices, '1'))).toBe(false);
    }
    for (const value of ['0', '-6400', '80', '6401']) expect(holds(snapshot, volume(whole, value))).toBe(false);
    for (const value of ['0', '-1/24', '1/576', '24']) expect(holds(snapshot, ratio(small, whole, value))).toBe(false);
    expect(holds(snapshot, ratio(small, remainder, '23'))).toBe(false);
  });

  it('rejects non-extreme edge, face and interior points across exact dimensions and shares', () => {
    for (const dimensions of [
      [6, 8, 10],
      [12, 16, 20],
      [18, 24, 30],
    ]) {
      const original = fixture(dimensions);
      const value = radSquare(radDiv(dimensions.map(String).map(q).reduce(radMul), q('6'))!);
      const additions: PointRecord[] = [fixed(1, 1, 1)];
      for (let i = 0; i < whole.length; i++) {
        additions.push({
          origin: 'given',
          definition: { kind: 'face-center', definition: 'triangle-medians', refs: whole.filter((_, j) => i !== j) as unknown as Triple },
        });
        for (let j = i + 1; j < whole.length; j++)
          for (const share of ['1/7', '1/2', '6/7'])
            additions.push({ origin: 'given', definition: { kind: 'division', a: whole[i], b: whole[j], t: q(share) } });
      }
      for (const E of additions) {
        const snapshot = freezeSnapshot({ ...original, points: { ...original.points, E } });
        const augmented = [...whole, 'E'];
        expect(holds(snapshot, { kind: 'polyhedron-volume-sq', vertices: whole, value })).toBe(true);
        expect(holds(snapshot, { kind: 'polyhedron-volume-sq', vertices: augmented, value })).toBe(false);
        expect(holds(snapshot, ratio(augmented, whole, '1'))).toBe(false);
        expect(holds(snapshot, ratio(whole, augmented, '1'))).toBe(false);
        expect(holds(snapshot, ratio(augmented, augmented, '1'))).toBe(false);
      }
    }
  });

  it('rejects a native box edge midpoint in a selected hull without rejecting native corners', () => {
    const original = createFigureSnapshot(templateScene('box', { a: '6', b: '8', c: '10' }), [], {}, {})!;
    if (original.figure?.kind !== 'box') throw new Error('Expected box source');
    const { bottom, top } = original.figure;
    const snapshot = freezeSnapshot({
      ...original,
      points: { ...original.points, P: { origin: 'given', definition: { kind: 'midpoint', a: bottom[0], b: bottom[1] } } },
    });
    const selected = [bottom[0], bottom[1], bottom[3], top[0], 'P'];
    expect(holds(snapshot, volume(selected, '6400'))).toBe(false);
    expect(holds(snapshot, ratio(selected, selected, '1'))).toBe(false);
    const native = [...bottom, ...top];
    expect(holds(snapshot, volume(native, '230400'))).toBe(true);
    expect(holds(snapshot, ratio(native, native, '1'))).toBe(true);
    expect(holds(snapshot, { kind: 'solid-volume-sq', vertices: native, value: q('230400') })).toBe(true);
  });

  it('requires strict correctly paired edge cuts and the actual separating partition', () => {
    for (const invalidShare of ['0', '1', '-1/2', '3/2'])
      for (let i = 0; i < 3; i++) {
        const shares = ['1/2', '1/3', '1/4'];
        shares[i] = invalidShare;
        expect(holds(fixture(undefined, shares), partition)).toBe(false);
      }
    const original = fixture();
    for (const replacement of [fixed(3, 1, 0), fixed(0, 0, 0), fixed(0, 4, 0)])
      expect(holds(freezeSnapshot({ ...original, points: { ...original.points, P: replacement } }), partition)).toBe(false);
    expect(holds(fixture([6, 8, 0]), partition)).toBe(false);
    expect(holds(original, { ...partition, tetra: ['O', 'A', 'A', 'C'] })).toBe(false);
    expect(holds(original, { ...partition, cut: ['P', 'Q', 'Q'] })).toBe(false);
    expect(holds(original, { ...partition, cut: ['P', 'Q'] as unknown as Triple })).toBe(false);
    const wrongPair = { ...partition, cut: ['Q', 'P', 'R'] as Triple };
    expect(holds(original, ratio(['O', ...wrongPair.cut], whole, '1/24'))).toBe(true);
    expect(holds(original, wrongPair)).toBe(false); // Same hull volumes do not certify the edge-role correspondence.
  });

  it('keeps native whole-solid restrictions and source authority independent of selected-hull truth', () => {
    const snapshot = createFigureSnapshot(templateScene('box', { a: '6', b: '8', c: '10' }), [], {}, {})!;
    if (snapshot.figure?.kind !== 'box') throw new Error('Expected box source');
    const { bottom, top } = snapshot.figure;
    const tetra: Tetra = [bottom[0], bottom[1], bottom[3], top[0]];
    const selected = volume(tetra, '6400');
    expect(holds(snapshot, selected)).toBe(true);
    expect(holds(snapshot, { kind: 'solid-volume-sq', vertices: tetra, value: q('6400') })).toBe(false);
    expect(holds(snapshot, { kind: 'solid-volume-sq', vertices: [...bottom, ...top], value: q('230400') })).toBe(true);
    const [sourceId, source] = Object.entries(snapshot.sources).find(([, entry]) => entry.claim.kind === 'length-sq')!;
    const seed = application(snapshot, { kind: 'source.admit', source: sourceId }, [], [source.claim]);
    const binding: RuleBinding = { kind: 'volume.selected-tetrahedron', tetra };
    // Real source admission plus an injected terminal schema tests core authority, not a volume theorem.
    const rules = [sourceAdmit, graphRule(binding, [source.claim], [selected])];
    const root = application(snapshot, binding, [ref(seed)], [selected]),
      graph = candidate([seed, root]);
    expect(replay(snapshot, graph.candidate, graph.store, rules, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(true);
    expect(replay(snapshot, graph.candidate, graph.store, rules, {}, { validate: () => false }, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
      false,
    );
    expect(
      replay(snapshot, { ...graph.candidate, applications: [root.id] }, graph.store, rules, {}, FIGURE_AUTHORITY, {
        context: PILOT_PROOF_CONTEXT,
      }).ok,
    ).toBe(false);
  });

  it('traverses both body sets and all partition roles, rejecting hidden output-only auxiliaries', () => {
    const original = fixture();
    const snapshot = freezeSnapshot({
      ...original,
      points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'O', b: 'A' } } },
    });
    expect(claimPoints(snapshot, partition)).toEqual([...whole, ...cut]);
    expect(claimPoints(snapshot, volume(remainder, '52900/9'))).toEqual(remainder);
    expect(claimPoints(snapshot, ratio(small, remainder, '1/23'))).toEqual([...small, ...remainder]);
    const binding: RuleBinding = { kind: 'volume.selected-tetrahedron', tetra: whole };
    for (const claim of [volume(whole, '6400'), ratio(small, remainder, '1/23'), partition])
      for (const [field, value] of Object.entries(claim))
        if (Array.isArray(value))
          for (let i = 0; i < value.length; i++) {
            const output = { ...claim, [field]: value.map((p, j) => (i === j ? 'H' : p)) } as Claim;
            const root = application(snapshot, binding, [], [output]),
              graph = candidate([root]);
            const checked = replay(
              snapshot,
              graph.candidate,
              graph.store,
              [graphRule(binding, [], [output])],
              {},
              { validate: (s) => s.id === snapshot.id },
              { context: PILOT_PROOF_CONTEXT },
            );
            expect(checked).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
          }
  });
});
