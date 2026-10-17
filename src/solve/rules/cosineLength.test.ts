import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ZERO, radAdd, radDiv, radMul, radSign, radSqrt, radSquare, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, PointRecord, ProofSnapshot, RuleBinding } from '../claim/types';
import { lengthCosine, COSINE_LENGTH_RULES } from './cosineLength';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sourceAdmit } from './pilotSources';

const binding = { kind: 'length.cosine', at: 'A', first: 'B', second: 'C' } as const;
const context = { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false } as const;
function sourceFixture(kind = 'general-prism', a = '5', b = '10', angle = '60') {
  const snapshot = createFigureSnapshot(
    templateScene(kind, { a, b, h: '3', angle, foot: kind === 'parallelogram-pyramid' ? 'center' : 'A' }),
    [],
    {},
    {},
  )!;
  const actual = { ...binding, second: kind === 'parallelogram-pyramid' || kind === 'parallelepiped' ? 'D' : 'C' };
  const claims = Object.values(snapshot.sources)
    .map((s) => s.claim)
    .filter((c) => c.kind !== 'orthogonal-directions');
  return { snapshot, binding: actual, claims };
}
function geometricFixture(x: string, y: string, firstScale = '1', secondScale = '1') {
  const sx = q(firstScale),
    sy = q(secondScale),
    bx = radMul(q(x), sy),
    by = radMul(q(y), sy);
  const fixed = (x: ReturnType<typeof q>, y = RAD_ZERO): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: { x, y, z: RAD_ZERO } },
  });
  const snapshot = freezeSnapshot({
    points: { A: fixed(RAD_ZERO), B: fixed(sx), C: fixed(bx, by), R: fixed(radMul(q('-1'), sx)) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const v = radAdd(radSquare(bx), radSquare(by));
  const claims: Claim[] = [
    { kind: 'length-sq', segment: ['A', 'B'], value: radSquare(sx) },
    { kind: 'length-sq', segment: ['A', 'C'], value: v },
    {
      kind: 'angle',
      target: { kind: 'rays', at: 'A', first: 'B', second: 'C' },
      value: { cosSquared: radDiv(radSquare(bx), v)!, cosSign: radSign(bx) },
    },
  ];
  const expected = radAdd(radSquare(radSub(bx, sx)), radSquare(by));
  return { snapshot, claims, expected };
}
function proposals(snapshot: ProofSnapshot, claims: readonly Claim[], demand?: RuleBinding, cap = Infinity) {
  let paid = 0,
    stopped = false;
  const view = {
    snapshot,
    facts: claims.map((claim) => ({ claim, key: factKey(claim) })),
    spend() {
      if (stopped || paid >= cap) {
        stopped = true;
        return false;
      }
      paid++;
      return true;
    },
  };
  const found = [],
    emittedAt: number[] = [];
  for (const proposal of demand ? lengthCosine.boundDiscovery!.propose(view, demand) : lengthCosine.propose(view)) {
    expect(stopped).toBe(false);
    found.push(proposal);
    emittedAt.push(paid);
  }
  return { proposals: found, paid, emittedAt };
}
describe('general signed cosine length theorem', () => {
  it('exports a frozen cost-two step rule with no source restriction', () => {
    expect(Object.isFrozen(COSINE_LENGTH_RULES)).toBe(true);
    expect(COSINE_LENGTH_RULES).toEqual([lengthCosine]);
    expect(Object.isFrozen(lengthCosine)).toBe(true);
    expect(lengthCosine).toMatchObject({ revision: 1, family: 'planimetry', chapter: 'planimetry', cost: 2, print: 'step' });
  });
  it('replays actual SAS sources for both reference values and the right-angle sum', () => {
    for (const [kind, a, b, angle, expected] of [
      ['general-prism', '5', '10', '60', '75'],
      ['parallelogram-pyramid', '6', '4', '60', '28'],
      ['parallelepiped', '5', '10', '90', '125'],
    ]) {
      const f = sourceFixture(kind, a, b, angle);
      expect(FIGURE_AUTHORITY.validate(f.snapshot)).toBe(true);
      const sources: Application[] = Object.entries(f.snapshot.sources)
        .filter(([, entry]) => entry.claim.kind !== 'orthogonal-directions')
        .map(([source, entry]) => application(f.snapshot, { kind: 'source.admit', source }, [], [entry.claim]));
      const inputs = sources.map((s) => s.outputs[0]);
      const checked = lengthCosine.check(f.snapshot, f.binding, inputs)!;
      expect(checked).toEqual({
        outputs: [{ kind: 'length-sq', segment: [f.binding.first, f.binding.second], value: q(expected) }],
        introduces: [],
      });
      const leaf = application(
        f.snapshot,
        f.binding,
        sources.map((s) => ref(s)),
        checked.outputs,
      );
      const graph = candidate([...sources, leaf]);
      const replayed = replay(
        f.snapshot,
        graph.candidate,
        graph.store,
        [sourceAdmit, ...COSINE_LENGTH_RULES],
        undefined,
        FIGURE_AUTHORITY,
        { context },
      );
      expect(replayed.ok).toBe(true);
      if (replayed.ok) expect(replayed.proof.cost).toBe(2);
      for (const producer of sources) {
        const store = { ...graph.store };
        delete store[producer.id];
        expect(
          replay(f.snapshot, graph.candidate, store, [sourceAdmit, ...COSINE_LENGTH_RULES], undefined, FIGURE_AUTHORITY, { context }).ok,
        ).toBe(false);
      }
      for (let i = 0; i < inputs.length; i++)
        expect(
          lengthCosine.check(
            f.snapshot,
            f.binding,
            inputs.filter((_, at) => at !== i),
          ),
        ).toBeNull();
      expect(proposals(f.snapshot, inputs).proposals).toEqual([{ binding: f.binding, premises: inputs.map(factKey) }]);
    }
  });
  it('sweeps signed rays and unequal rational and radical scales without scene metrics as premises', () => {
    for (const x of ['-7', '-1/5', '0', '2/7', '3'])
      for (const y of ['1/3', '2', 'sqrt(3)'])
        for (const [u, v] of [
          ['1', '2'],
          ['2/3', '5/7'],
          ['sqrt(2)', 'sqrt(3)'],
          ['1+sqrt(2)', '3'],
        ]) {
          const f = geometricFixture(x, y, u, v);
          const checked = lengthCosine.check(f.snapshot, binding, f.claims);
          // This sweep has representable root products; individual angle roots need not exist.
          expect(checked, `${x}/${y}/${u}/${v}`).toEqual({
            outputs: [{ kind: 'length-sq', segment: ['B', 'C'], value: f.expected }],
            introduces: [],
          });
          expect(holds(f.snapshot, checked!.outputs[0])).toBe(true);
          const exchanged = { ...binding, first: 'C', second: 'B' };
          expect(lengthCosine.check(f.snapshot, exchanged, [f.claims[1], f.claims[0], f.claims[2]])).toEqual(checked);
          expect(lengthCosine.check(f.snapshot, binding, [f.claims[1], f.claims[0], f.claims[2]])).toBeNull();
        }
  });
  it('refuses a true but unrepresentable multiradical product root', () => {
    const fixed = (x: string, y: string): PointRecord => ({
      origin: 'given',
      definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: RAD_ZERO } },
    });
    const snapshot = freezeSnapshot({
      points: { A: fixed('0', '0'), B: fixed('1+sqrt(2)', 'sqrt(3)'), C: fixed('2+sqrt(3)', 'sqrt(5)') },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const u = q('6+2sqrt(2)'),
      v = q('12+4sqrt(3)'),
      dot = q('2+2sqrt(2)+sqrt(3)+sqrt(6)+sqrt(15)');
    const cosine = radDiv(radSquare(dot), radMul(u, v))!;
    const claims: Claim[] = [
      { kind: 'length-sq', segment: ['A', 'B'], value: u },
      { kind: 'length-sq', segment: ['A', 'C'], value: v },
      { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: 'C' }, value: { cosSquared: cosine, cosSign: 1 } },
    ];
    expect(radSqrt(u)).toBeNull();
    expect(radSqrt(v)).toBeNull();
    expect(radSqrt(cosine)).toBeNull();
    // This true product has a multiradical square root unsupported by radSqrt.
    expect(claims.every((claim) => holds(snapshot, claim))).toBe(true);
    expect(lengthCosine.check(snapshot, binding, claims)).toBeNull();
  });
  it('accepts product roots when individual side or angle roots are unrepresentable', () => {
    const fixed = (x: string, y: string): PointRecord => ({
      origin: 'given',
      definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: RAD_ZERO } },
    });
    const examples = [
      { b: ['1+sqrt(2)', 'sqrt(3)'], c: ['1+sqrt(2)', '-sqrt(3)'], u: '6+2sqrt(2)', v: '6+2sqrt(2)', dot: '2sqrt(2)' },
      { b: ['1', 'sqrt(2)'], c: ['1+sqrt(3)', '-sqrt(6)/2'], u: '3', v: '11/2+2sqrt(3)', dot: '1' },
    ];
    for (const [index, e] of examples.entries()) {
      const snapshot = freezeSnapshot({
        points: { A: fixed('0', '0'), B: fixed(e.b[0], e.b[1]), C: fixed(e.c[0], e.c[1]) },
        planes: {},
        sources: {},
        reservedNames: [],
      });
      const u = q(e.u),
        v = q(e.v),
        dot = q(e.dot),
        cosSquared = radDiv(radSquare(dot), radMul(u, v))!;
      const claims: Claim[] = [
        { kind: 'length-sq', segment: ['A', 'B'], value: u },
        { kind: 'length-sq', segment: ['A', 'C'], value: v },
        { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: 'C' }, value: { cosSquared, cosSign: 1 } },
      ];
      expect(claims.every((claim) => holds(snapshot, claim))).toBe(true);
      expect(radSqrt(v)).toBeNull();
      if (index === 0) expect(radSqrt(u)).toBeNull();
      else expect(radSqrt(cosSquared)).toBeNull();
      const expected = radSub(radAdd(u, v), radMul(q('2'), dot));
      expect(lengthCosine.check(snapshot, binding, claims)).toEqual({
        outputs: [{ kind: 'length-sq', segment: ['B', 'C'], value: expected }],
        introduces: [],
      });
    }
  });
  it('distinguishes exchanging rays from reversing one ray and its cosine sign', () => {
    const f = geometricFixture('1', '2', '3', '1');
    const [u, v, angle] = f.claims;
    if (u.kind !== 'length-sq' || angle.kind !== 'angle') throw new Error('Typed premises required');
    const opposite = { ...binding, first: 'R' };
    const claims: Claim[] = [
      { ...u, segment: ['A', 'R'] },
      v,
      { ...angle, target: { kind: 'rays', at: 'A', first: 'R', second: 'C' }, value: { ...angle.value, cosSign: -1 } },
    ];
    expect(lengthCosine.check(f.snapshot, opposite, claims)).toEqual({
      outputs: [{ kind: 'length-sq', segment: ['C', 'R'], value: q('20') }],
      introduces: [],
    });
    expect(lengthCosine.check(f.snapshot, opposite, f.claims)).toBeNull();
    expect(lengthCosine.check(f.snapshot, binding, claims)).toBeNull();
  });
  it('rejects non-ray, reversed, absent, extra, reordered, zero and false metric premises', () => {
    const f = geometricFixture('1', '2', '3', '1');
    const [u, v, a] = f.claims;
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || a.kind !== 'angle') throw new Error('Typed fixture required');
    const nonRay: Claim = { ...a, target: { kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] } };
    const reversed: Claim = { ...a, target: { kind: 'rays', at: 'A', first: 'R', second: 'C' } };
    for (const claims of [
      [],
      [u, v],
      [a, u, v],
      [u, v, a, a],
      [u, v, nonRay],
      [u, v, reversed],
      [u, u, a],
      [{ ...u, value: q('0') }, v, a],
      [{ ...u, value: q('-1') }, v, a],
      [{ ...u, value: q('10') }, v, a],
    ])
      expect(lengthCosine.check(f.snapshot, binding, claims)).toBeNull();
    for (const cosSquared of ['-1', '1', '2'])
      expect(lengthCosine.check(f.snapshot, binding, [u, v, { ...a, value: { cosSquared: q(cosSquared), cosSign: 1 } }])).toBeNull();
    for (const value of [
      { cosSquared: q('0'), cosSign: 1 },
      { cosSquared: q('1/5'), cosSign: 0 },
      { cosSquared: q('1/5'), cosSign: -1 },
    ] as const)
      expect(lengthCosine.check(f.snapshot, binding, [u, v, { ...a, value }])).toBeNull();
    const invalid = structuredClone(a);
    Reflect.set(invalid.value, 'cosSign', 2);
    expect(lengthCosine.check(f.snapshot, binding, [u, v, invalid])).toBeNull();
    for (const collapsed of [
      { ...binding, first: 'A' },
      { ...binding, second: 'A' },
      { ...binding, second: 'B' },
    ])
      expect(lengthCosine.check(f.snapshot, collapsed, f.claims)).toBeNull();
    expect(lengthCosine.check(f.snapshot, { kind: 'angle.cosine', at: 'A', a: 'B', b: 'C' }, f.claims)).toBeNull();
    expect(proposals(f.snapshot, [u, v]).proposals).toEqual([]);
  });
  it('preserves actual ordered lists under local restriction, alternatives, exchanged demand and interrupted scans', () => {
    const f = sourceFixture();
    const [u, v, a] = f.claims;
    if (a.kind !== 'angle' || a.target.kind !== 'rays') throw new Error('Ray angle required');
    // The same rays in the other order are one fact, so the exchanged reading adds no alternative list.
    const exchanged: Claim = { ...a, target: { ...a.target, first: 'C', second: 'B' } };
    expect(factKey(exchanged)).toBe(factKey(a));
    const noise: Claim = { kind: 'length-sq', segment: ['A', 'B1'], value: q('17') };
    const full = proposals(f.snapshot, [noise, u, v, a, exchanged], f.binding);
    expect(full.proposals.map((p) => p.premises)).toEqual([[u, v, a].map(factKey)]);
    expect(proposals(f.snapshot, f.claims, f.binding).proposals[0]).toEqual(full.proposals[0]);
    const reverseDemand = { ...f.binding, first: 'C', second: 'B' };
    expect(proposals(f.snapshot, f.claims, reverseDemand).proposals[0].premises).toEqual([v, u, a].map(factKey));
    for (let i = 0; i < f.claims.length; i++)
      expect(
        proposals(
          f.snapshot,
          f.claims.filter((_, at) => i !== at),
          f.binding,
        ).proposals,
      ).toEqual([]);
    const one = proposals(f.snapshot, [noise, ...f.claims], f.binding);
    for (let cap = 0; cap < one.emittedAt[0]; cap++)
      expect(proposals(f.snapshot, [noise, ...f.claims], f.binding, cap).proposals).toEqual([]);
    for (const p of full.proposals) {
      const claims = p.premises.map((key) => [noise, u, v, a, exchanged].find((c) => factKey(c) === key)!);
      expect(lengthCosine.check(f.snapshot, p.binding, claims)).not.toBeNull();
    }
  });
});
