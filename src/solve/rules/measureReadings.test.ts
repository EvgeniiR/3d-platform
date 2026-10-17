import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, LineRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { MEASURE_READING_RULES, measureRatioLengths, measureRatioScale } from './measureReadings';
import { sourceAdmit } from './pilotSources';
import { sectionDivisionScale } from './sectionRatios';

function world(t = '1/3') {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } });
  scene.points.push({ id: 'Alias', name: 'Alias', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '0' } });
  const snapshot = createFigureSnapshot(scene, ['P', 'Alias'], {}, {})!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  return snapshot;
}
const replayOptions = { context: { chapter: 'planimetry' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const } };
const ratio = (numerator: LineRef, denominator: LineRef, value: string): Claim => ({
  kind: 'length-ratio-sq',
  numerator,
  denominator,
  value: q(value),
});
const length = (segment: LineRef, value: string): Claim => ({ kind: 'length-sq', segment, value: q(value) });
const scale = (first: LineRef, second: LineRef, value: string): Claim => ({ kind: 'directed-scale', first, second, scale: q(value) });
const facts = (claims: readonly Claim[]) => claims.map((claim) => ({ claim, key: factKey(claim) }));
function checked(snapshot: ProofSnapshot, rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[]) {
  expect(premises.every((claim) => holds(snapshot, claim))).toBe(true);
  const result = rule.check(snapshot, binding, premises);
  expect(result).not.toBeNull();
  expect(result!.introduces).toEqual([]);
  expect(result!.outputs).toHaveLength(1);
  expect(holds(snapshot, result!.outputs[0])).toBe(true);
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
    ).toBeNull();
  return result!.outputs;
}

describe('checked length-ratio readings', () => {
  it('exports two zero-cost readers without any construction or conversion rule', () => {
    expect(MEASURE_READING_RULES).toEqual([measureRatioLengths, measureRatioScale]);
    for (const rule of MEASURE_READING_RULES)
      expect(rule).toMatchObject({ revision: 1, family: 'formula', chapter: 'foundations', cost: 0, print: 'step' });
  });
  it('reads both actual positive squared lengths, keeping ordered roles and canonical endpoint identities', () => {
    const snapshot = world();
    const first = length(['B', 'A'], '9'),
      second = length(['A', 'D'], '16');
    const binding: RuleBinding = { kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['D', 'A'] };
    const output = checked(snapshot, measureRatioLengths, binding, [first, second])[0];
    expect(factKey(output)).toBe(factKey(ratio(['B', 'A'], ['A', 'D'], '9/16')));
    expect(factKey(output)).not.toBe(factKey(ratio(['D', 'A'], ['A', 'B'], '9/16')));
    const reversed: RuleBinding = { ...binding, numerator: binding.denominator, denominator: binding.numerator };
    expect(checked(snapshot, measureRatioLengths, reversed, [second, first])).toEqual([
      ratio(reversed.numerator, reversed.denominator, '16/9'),
    ]);
    expect(measureRatioLengths.check(snapshot, reversed, [first, second])).toBeNull();
    expect(checked(snapshot, measureRatioLengths, { ...binding, denominator: ['B', 'A'] }, [first, first])).toEqual([
      ratio(['A', 'B'], ['B', 'A'], '1'),
    ]);
  });
  it('reads negative and radical scale premises and their requested reciprocals without manufacturing a relation', () => {
    for (const [t, squared, reciprocal] of [
      ['-1/2', '1/4', '4'],
      ['sqrt(2)/2', '1/2', '2'],
    ]) {
      const snapshot = world(t);
      const relation = scale(['A', 'P'], ['A', 'B'], t);
      for (const [numerator, denominator, value] of [
        [['A', 'P'], ['A', 'B'], squared],
        [['P', 'A'], ['A', 'B'], squared],
        [['A', 'P'], ['B', 'A'], squared],
        [['B', 'A'], ['P', 'A'], reciprocal],
      ] as const) {
        const binding: RuleBinding = { kind: 'measure.ratio-scale', numerator, denominator };
        expect(checked(snapshot, measureRatioScale, binding, [relation])).toEqual([ratio(numerator, denominator, value)]);
        const proposals = [
          ...measureRatioScale.propose({
            snapshot,
            facts: facts([relation]),
            requestedLengthRatios: [{ numerator, denominator }],
            spend: () => true,
          }),
        ];
        expect(proposals).toEqual([{ binding, premises: [factKey(relation)] }]);
      }
    }
  });
  it('accepts actual equal-directed segments as an explicit alternative but not bare equality or parallelism', () => {
    const snapshot = world();
    const relation: Claim = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] };
    const binding: RuleBinding = { kind: 'measure.ratio-scale', numerator: ['B', 'A'], denominator: ['D', 'C'] };
    expect(checked(snapshot, measureRatioScale, binding, [relation])).toEqual([ratio(binding.numerator, binding.denominator, '1')]);
    for (const kind of ['equal-length', 'parallel-directions'] as const)
      expect(measureRatioScale.check(snapshot, binding, [{ ...relation, kind }])).toBeNull();
    expect(measureRatioScale.check(snapshot, binding, [length(['A', 'B'], '9'), length(['D', 'C'], '9')])).toBeNull();
  });
  it('rejects zero, missing, malformed and coincident carriers and false premises even when squaring hides a wrong sign', () => {
    const snapshot = world('-1/2');
    const binding: RuleBinding = { kind: 'measure.ratio-scale', numerator: ['A', 'P'], denominator: ['A', 'B'] };
    for (const k of ['0', '1/2', '-1'])
      expect(measureRatioScale.check(snapshot, binding, [scale(binding.numerator, binding.denominator, k)])).toBeNull();
    for (const numerator of [
      ['A', 'A'],
      ['A', 'Alias'],
      ['A', 'missing'],
      ['A', 'B', 'C'],
    ] as readonly (readonly string[])[]) {
      const malformed = numerator as LineRef;
      expect(
        measureRatioScale.check(snapshot, { ...binding, numerator: malformed }, [scale(malformed, binding.denominator, '1')]),
      ).toBeNull();
      expect(
        measureRatioLengths.check(snapshot, { kind: 'measure.ratio-lengths', numerator: malformed, denominator: ['A', 'B'] }, [
          length(malformed, '9'),
          length(['A', 'B'], '9'),
        ]),
      ).toBeNull();
    }
    const measured: RuleBinding = { kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['A', 'D'] };
    for (const index of [0, 1])
      for (const value of ['0', '-9', '8']) {
        const premises = [length(['A', 'B'], '9'), length(['A', 'D'], '16')];
        premises[index] = length(index ? ['A', 'D'] : ['A', 'B'], value);
        expect(measureRatioLengths.check(snapshot, measured, premises)).toBeNull();
      }
    // Same-position aliases remain different authored carriers, even when the numerical ratio would agree.
    expect(
      measureRatioScale.check(snapshot, { ...binding, numerator: ['Alias', 'P'] }, [scale(['A', 'P'], ['A', 'B'], '-1/2')]),
    ).toBeNull();
  });
  it('proposes only explicit requested pairs and charges attempts without enumerating unrelated length pairs', () => {
    const snapshot = world();
    const premises = [length(['A', 'B'], '9'), length(['A', 'D'], '16'), length(['A', 'A1'], '25'), scale(['A', 'P'], ['A', 'B'], '1/3')];
    for (const rule of MEASURE_READING_RULES) {
      expect([...rule.propose({ snapshot, facts: facts(premises), spend: () => true })]).toEqual([]);
      const pair = { numerator: ['P', 'A'] as LineRef, denominator: ['B', 'A'] as LineRef };
      let attempts = 0;
      expect([
        ...rule.propose({
          snapshot,
          facts: [],
          requestedLengthRatios: [pair],
          spend: () => {
            attempts++;
            return true;
          },
        }),
      ]).toEqual([]);
      expect(attempts).toBe(2);
      attempts = 0;
      expect([...rule.propose({ snapshot, facts: facts(premises), requestedLengthRatios: [pair], spend: () => ++attempts <= 1 })]).toEqual(
        [],
      );
      expect(attempts).toBe(2);
    }
    const binding: Extract<RuleBinding, { kind: 'measure.ratio-lengths' }> = {
      kind: 'measure.ratio-lengths',
      numerator: ['B', 'A'],
      denominator: ['D', 'A'],
    };
    const [focused] = focusRules(
      snapshot,
      [
        {
          binding,
          facts: [
            { kind: 'length-sq', segment: ['A', 'B'] },
            { kind: 'length-sq', segment: ['A', 'D'] },
          ],
        },
      ],
      [measureRatioLengths],
    );
    expect([...focused.propose({ snapshot, facts: facts(premises), spend: () => true })]).toEqual([
      { binding, premises: [factKey(premises[0]), factKey(premises[1])] },
    ]);
  });
  it('replays original native length sources and rejects deleting either dependency', () => {
    const snapshot = world();
    const claims = [length(['A', 'B'], '9'), length(['A', 'D'], '16')];
    const sources = claims.map((claim) => {
      const [source] = Object.entries(snapshot.sources).find(([, entry]) => factKey(entry.claim) === factKey(claim))!;
      return application(snapshot, { kind: 'source.admit', source }, [], [snapshot.sources[source].claim]);
    });
    const binding: RuleBinding = { kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['A', 'D'] };
    const final = application(
      snapshot,
      binding,
      sources.map((app) => ref(app)),
      checked(
        snapshot,
        measureRatioLengths,
        binding,
        sources.map((app) => app.outputs[0]),
      ),
    );
    const graph = candidate([...sources, final]),
      registry = [sourceAdmit, ...MEASURE_READING_RULES];
    const proof = replay(snapshot, graph.candidate, graph.store, registry, undefined, FIGURE_AUTHORITY, replayOptions);
    expect(proof.ok).toBe(true);
    if (proof.ok) expect(proof.proof.cost).toBe(0);
    for (const source of sources)
      expect(
        replay(
          snapshot,
          { ...graph.candidate, applications: graph.candidate.applications.filter((id) => id !== source.id) },
          graph.store,
          registry,
          undefined,
          FIGURE_AUTHORITY,
          replayOptions,
        ).ok,
      ).toBe(false);
  });
  it('replays a reciprocal negative scale using its original evidence reference and no intermediate conversion', () => {
    const snapshot = world('-1/2');
    const sourceBinding: RuleBinding = { kind: 'source.admit', source: 'definition.P' };
    const source = application(snapshot, sourceBinding, [], sourceAdmit.check(snapshot, sourceBinding, [])!.outputs);
    const scaleBinding: RuleBinding = { kind: 'section.division-scale', division: { point: 'P', a: 'A', b: 'B' } };
    const relation = application(
      snapshot,
      scaleBinding,
      [ref(source)],
      sectionDivisionScale.check(snapshot, scaleBinding, source.outputs)!.outputs,
    );
    const actual = relation.outputs.findIndex(
      (claim) => claim.kind === 'directed-scale' && claim.first[0] === 'A' && claim.first[1] === 'P',
    );
    const binding: RuleBinding = { kind: 'measure.ratio-scale', numerator: ['A', 'B'], denominator: ['P', 'A'] };
    const final = application(
      snapshot,
      binding,
      [ref(relation, actual)],
      checked(snapshot, measureRatioScale, binding, [relation.outputs[actual]]),
    );
    const apps: Application[] = [source, relation, final],
      graph = candidate(apps),
      registry = [sourceAdmit, sectionDivisionScale, ...MEASURE_READING_RULES];
    const result = replay(snapshot, graph.candidate, graph.store, registry, undefined, FIGURE_AUTHORITY, replayOptions);
    expect(result.ok).toBe(true);
    expect(final.outputs).toEqual([ratio(binding.numerator, binding.denominator, '4')]);
    expect(final.premises).toEqual([ref(relation, actual)]);
    for (const dependency of [source, relation])
      expect(
        replay(
          snapshot,
          { ...graph.candidate, applications: graph.candidate.applications.filter((id) => id !== dependency.id) },
          graph.store,
          registry,
          undefined,
          FIGURE_AUTHORITY,
          replayOptions,
        ).ok,
      ).toBe(false);
  });
});
