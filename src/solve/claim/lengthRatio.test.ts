import { describe, expect, it } from 'vitest';
import { radDiv, radSquare } from '../../math/rad';
import { v3int, vAdd, vScale } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { shape } from '../planning/demands';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { application, candidate, fixed, graphRule, q, ref } from './core.testSupport';
import { applicationShape, factKey, freezeSnapshot } from './identity';
import { applicationCost, PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds, resolvePoint } from './truth';
import type { Claim, LineRef, PointRecord, RuleBinding } from './types';

type Ratio = Extract<Claim, { kind: 'length-ratio-sq' }>;
const ratio: Ratio = { kind: 'length-ratio-sq', numerator: ['A', 'B'], denominator: ['A', 'C'], value: q('4/9') };
const edge: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('4') };
const bindings: readonly Extract<RuleBinding, { kind: 'measure.ratio-lengths' | 'measure.ratio-scale' }>[] = [
  { kind: 'measure.ratio-lengths', numerator: ratio.numerator, denominator: ratio.denominator },
  { kind: 'measure.ratio-scale', numerator: ratio.numerator, denominator: ratio.denominator },
];
/** Geometry-only fixture; it does not authorize a public source or a ratio theorem. */
const fixture = () =>
  freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(2, 0, 0), C: fixed(0, 3, 0), E: fixed(6, 0, 0), F: fixed(2, 3, 0), alias: fixed(2, 0, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });

describe('ordered positive length-ratio core contract', () => {
  it('canonicalizes each segment while preserving numerator, denominator, value and semantic IDs', () => {
    const snapshot = fixture();
    for (const numerator of [ratio.numerator, ['B', 'A'] as const])
      for (const denominator of [ratio.denominator, ['C', 'A'] as const]) {
        expect(factKey({ ...ratio, numerator, denominator })).toBe(factKey(ratio));
        expect(holds(snapshot, { ...ratio, numerator, denominator })).toBe(true);
      }
    const reciprocal = { ...ratio, numerator: ratio.denominator, denominator: ratio.numerator, value: q('9/4') };
    expect(holds(snapshot, reciprocal)).toBe(true);
    expect(holds(snapshot, { ...reciprocal, value: ratio.value })).toBe(false);
    expect(factKey(reciprocal)).not.toBe(factKey(ratio));
    const unit = { ...ratio, value: q('1') };
    expect(factKey(unit)).not.toBe(factKey({ ...unit, numerator: unit.denominator, denominator: unit.numerator }));
    const alias: Ratio = { ...ratio, numerator: ['A', 'alias'] };
    expect(holds(snapshot, alias)).toBe(true);
    expect(factKey(alias)).not.toBe(factKey(ratio));
    expect(factKey({ ...ratio, value: q('1/2') })).not.toBe(factKey(ratio));
    expect(claimPoints(snapshot, ratio)).toEqual(['A', 'B', 'A', 'C']);
  });

  it('checks positive exact ratios independently of dimension, orientation and common scale', () => {
    for (const [a, b] of [
      ['2', '3'],
      ['1/7', 'sqrt(2)'],
      ['3+sqrt(2)', '2-sqrt(3)'],
    ]) {
      const original = fixture(),
        value = radDiv(radSquare(q(a)), radSquare(q(b)))!;
      for (const scale of ['1', '-2', 'sqrt(3)']) {
        const points: Record<string, PointRecord> = { ...original.points };
        for (const [id, p] of Object.entries({
          A: v3int(0, 0, 0),
          B: { x: q(a), y: q('0'), z: q('0') },
          C: { x: q('0'), y: q(b), z: q('0') },
        }))
          points[id] = { origin: 'given', definition: { kind: 'fixed', position: vAdd(v3int(5, -3, 7), vScale(p, q(scale))) } };
        expect(holds(freezeSnapshot({ ...original, points }), { ...ratio, value })).toBe(true);
      }
    }
  });

  it('rejects zero carriers, coordinate-coincident endpoints, bad arities and nonpositive or wrong values', () => {
    const snapshot = fixture();
    for (const segment of [['A', 'A'], ['B', 'alias'], ['A', 'missing'], ['A'], ['A', 'B', 'C']] as readonly (readonly string[])[])
      for (const key of ['numerator', 'denominator'] as const) expect(holds(snapshot, { ...ratio, [key]: segment as LineRef })).toBe(false);
    for (const value of ['0', '-4/9', '2/3', '9/4', '4/9+1/1000000000000000000000000000000'])
      expect(holds(snapshot, { ...ratio, value: q(value) })).toBe(false);
    expect(holds(snapshot, { ...ratio, denominator: ratio.numerator, value: q('1') })).toBe(true);
  });

  it('matches existing signed-scale meaning without inventing a scale premise', () => {
    const snapshot = fixture();
    for (const [first, scale] of [
      [['A', 'B'], '1/3'],
      [['B', 'A'], '-1/3'],
    ] as const) {
      expect(holds(snapshot, { kind: 'directed-scale', first, second: ['A', 'E'], scale: q(scale) })).toBe(true);
      expect(holds(snapshot, { ...ratio, numerator: first, denominator: ['A', 'E'], value: q('1/9') })).toBe(true);
    }
    expect(holds(snapshot, { kind: 'directed-scale', first: ['A', 'B'], second: ['A', 'E'], scale: q('0') })).toBe(false);
    expect(holds(snapshot, { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['C', 'F'] })).toBe(true);
    expect(holds(snapshot, { ...ratio, denominator: ['C', 'F'], value: q('1') })).toBe(true);
  });

  it('traverses all binding and output endpoints and retains directed binding roles', () => {
    const original = fixture(),
      snapshot = freezeSnapshot({
        ...original,
        points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
      });
    const check = (binding: RuleBinding, output: Claim = edge) => {
      const app = application(snapshot, binding, [], [output]),
        graph = candidate([app]);
      // Injected rule ignores geometry so only core dependency bookkeeping can reject hidden H.
      return replay(
        snapshot,
        graph.candidate,
        graph.store,
        [graphRule(binding, [], [output])],
        {},
        { validate: (s) => s.id === snapshot.id },
        { context: PILOT_PROOF_CONTEXT },
      );
    };
    for (const binding of bindings) {
      expect(check(binding).ok).toBe(true);
      for (const field of ['numerator', 'denominator'] as const)
        for (let endpoint = 0; endpoint < 2; endpoint++) {
          const replacement = ratio[field].map((id, i) => (i === endpoint ? 'H' : id));
          expect(check({ ...binding, [field]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
          expect(check(binding, { ...ratio, [field]: replacement } as Ratio)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
        }
      const reversed = { ...binding, numerator: ['B', 'A'] as LineRef };
      expect(application(snapshot, binding, [], [ratio]).id).not.toBe(application(snapshot, reversed, [], [ratio]).id);
    }
  });

  it('keeps actual value evidence while focusing by ordered segment pair without a value oracle', () => {
    const snapshot = fixture(),
      changed = { ...ratio, value: q('5/9') },
      swapped = { ...ratio, numerator: ratio.denominator, denominator: ratio.numerator };
    expect(shape(ratio)).toBe(shape(changed));
    expect(shape(ratio)).not.toBe(shape(swapped));
    const first = application(snapshot, bindings[0], [], [ratio]),
      other = application(snapshot, bindings[0], [], [changed]);
    expect(first.id).not.toBe(other.id);
    expect(applicationShape(first)).toBe(applicationShape(other));
    expect(applicationShape(first)).not.toBe(applicationShape(application(snapshot, bindings[0], [], [swapped])));
    const rule = graphRule(bindings[0], [ratio], [edge]);
    const [focused] = focusRules(
      snapshot,
      [{ binding: bindings[0], facts: [{ kind: ratio.kind, numerator: ['B', 'A'], denominator: ['C', 'A'] }] }],
      [rule],
    );
    expect(focused.check).toBe(rule.check);
    expect([...focused.propose({ snapshot, facts: [{ key: factKey(ratio), claim: ratio }], spend: () => true })]).toEqual([
      { binding: bindings[0], premises: [factKey(ratio)] },
    ]);
    for (const binding of bindings) {
      const reader = { ...graphRule(binding, [], [ratio]), family: 'formula' as const, chapter: 'planimetry' as const };
      expect(applicationCost(reader, { introduces: [] }, PILOT_PROOF_CONTEXT)).toBe(0);
      expect(applicationCost(reader, { introduces: [] }, { ...PILOT_PROOF_CONTEXT, chapter: 'foundations' })).toBe(1);
      expect(applicationCost({ ...reader, cost: 2 }, { introduces: [] }, PILOT_PROOF_CONTEXT)).toBe(2);
    }
  });

  it('requires authorized native sources and both retained producers even for a numerically true ratio', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
      snapshot = createFigureSnapshot(scene, [], {}, {})!;
    const sources = Object.entries(snapshot.sources)
      .filter(([, source]) => source.claim.kind === 'length-sq')
      .slice(0, 2);
    const [first, second] = sources.map(([, source]) => source.claim);
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq') throw new Error('Expected actual stated edges');
    const claim: Ratio = {
      kind: 'length-ratio-sq',
      numerator: first.segment,
      denominator: second.segment,
      value: radDiv(first.value, second.value)!,
    };
    expect(holds(snapshot, claim)).toBe(true);
    const seeds = sources.map(([source, fact]) => application(snapshot, { kind: 'source.admit', source }, [], [fact.claim]));
    const binding: RuleBinding = { kind: 'measure.ratio-lengths', numerator: claim.numerator, denominator: claim.denominator };
    // Real source rule; injected terminal rule tests core provenance, not the future leaf's arithmetic.
    const rules = [sourceAdmit, graphRule(binding, [first, second], [claim])];
    const run = (premises: typeof seeds, authorized = true) => {
      const root = application(
          snapshot,
          binding,
          premises.map((app) => ref(app)),
          [claim],
        ),
        graph = candidate([...premises, root]);
      return replay(snapshot, graph.candidate, graph.store, rules, {}, authorized ? FIGURE_AUTHORITY : { validate: () => false }, {
        context: PILOT_PROOF_CONTEXT,
      });
    };
    expect(run(seeds).ok).toBe(true);
    expect(run(seeds, false).ok).toBe(false);
    expect(run(seeds.slice(0, 1)).ok).toBe(false);
    expect(run(seeds.slice(1)).ok).toBe(false);
    expect(run([]).ok).toBe(false);
    const moved = freezeSnapshot({
      ...snapshot,
      points: {
        ...snapshot.points,
        [first.segment[0]]: {
          origin: 'given',
          definition: { kind: 'fixed', position: vAdd(resolvePoint(snapshot, first.segment[0])!, v3int(1, 1, 1)) },
        },
      },
    });
    expect(FIGURE_AUTHORITY.validate(moved)).toBe(false);
  });
});
