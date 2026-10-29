import { describe, expect, it } from 'vitest';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, PointDefinition, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact as n } from '../../math/parse';
import { existence, incidenceDefinition } from './pilotIncidence';
import { constructionTranslation, incidenceTranslation, metricTranslationLength, TRANSLATION_RULES } from './translation';
import { vLenSq, vSub } from '../../math/vec3';

const fixed = (x: string, y: string, z = '0'): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
});
const definition = { kind: 'translation', origin: 'O', from: 'A', to: 'B' } as const;
function fixture(width = '2', offset = '3') {
  const point = auxiliaryId(definition);
  const snapshot = freezeSnapshot({
    points: {
      O: fixed('0', offset),
      A: fixed('0', '0'),
      B: fixed(width, '0'),
      X: fixed(width, offset),
      [point]: { origin: 'auxiliary', definition },
    },
    planes: { base: { triple: ['O', 'A', 'B'] } },
    sources: {},
    reservedNames: [],
  });
  return { snapshot, point, binding: { kind: 'construction.translation', point, origin: 'O', from: 'A', to: 'B' } satisfies RuleBinding };
}
const equality = (point: string): Claim => ({ kind: 'equal-directed-segments', first: ['O', point], second: ['A', 'B'] });
function proposals(rule: RuleSpec, snapshot: ProofSnapshot, facts: readonly Claim[], spend = () => true) {
  return [...rule.propose({ snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend })];
}

describe('semantic directed translation', () => {
  it('introduces only the owned definition and proves its directed equality across signed radical directions', () => {
    for (const width of ['-5', '-1/11', '1/13', '2', 'sqrt(2)'])
      for (const offset of ['-3', '1/7', 'sqrt(3)']) {
        const { snapshot, point, binding } = fixture(width, offset);
        const answer = constructionTranslation.check(snapshot, binding, []);
        expect(answer).toEqual({
          outputs: [
            equality(point),
            { kind: 'parallel-directions', first: ['O', point], second: ['A', 'B'] },
            { kind: 'equal-directed-segments', first: ['B', point], second: ['A', 'O'] },
          ],
          introduces: [point],
        });
        for (const claim of answer!.outputs) expect(holds(snapshot, claim)).toBe(true);
        expect(resolvePoint(snapshot, point)).toEqual(resolvePoint(snapshot, 'X'));
        expect(point).not.toBe('X');
        expect(proposals(constructionTranslation, snapshot, [])).toEqual([{ binding, premises: [] }]);
        expect(constructionTranslation.check(snapshot, { ...binding, from: 'B', to: 'A' }, [])).toBeNull();
        expect(constructionTranslation.check(snapshot, { ...binding, point: 'X' }, [])).toBeNull();
      }
  });
  it('requires established parents, including the canonical evidence of a translated parent', () => {
    const { snapshot: initial, point, binding } = fixture();
    const second: PointDefinition = { kind: 'translation', origin: point, from: 'A', to: 'B' };
    const id = auxiliaryId(second);
    const { id: _id, ...input } = initial;
    const snapshot = freezeSnapshot({ ...input, points: { ...input.points, [id]: { origin: 'auxiliary', definition: second } } });
    const secondBinding: RuleBinding = { kind: 'construction.translation', point: id, origin: point, from: 'A', to: 'B' };
    expect(resolvePoint(snapshot, id)).not.toBeNull();
    expect(constructionTranslation.check(snapshot, secondBinding, [])).toBeNull();
    const first = constructionTranslation.check(snapshot, binding, [])!;
    const answer = constructionTranslation.check(snapshot, secondBinding, [first.outputs[0]]);
    expect(answer?.introduces).toEqual([id]);
    for (const equivalent of [
      first.outputs[0],
      { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['O', point] },
      { kind: 'equal-directed-segments', first: [point, 'O'], second: ['B', 'A'] },
    ] satisfies Claim[])
      expect(existence(snapshot, [point], [equivalent])).toEqual([equivalent]);
    expect(existence(snapshot, [point], [{ kind: 'parallel-directions', first: ['O', point], second: ['A', 'B'] }])).toBeNull();
    expect(existence(snapshot, [point], [{ kind: 'equal-directed-segments', first: [point, 'O'], second: ['A', 'B'] }])).toBeNull();
    const firstApp = application(snapshot, binding, [], first.outputs, first.introduces);
    const secondApp = application(snapshot, secondBinding, [ref(firstApp)], answer!.outputs, answer!.introduces);
    const proof = candidate([firstApp, secondApp]);
    const authority = {
      validate: (world: ProofSnapshot) =>
        Object.entries(world.points).every(
          ([id, record]) => record.origin === 'auxiliary' || stableKey(record) === stableKey(snapshot.points[id]),
        ),
    };
    expect(
      replay(snapshot, proof.candidate, proof.store, TRANSLATION_RULES, undefined, authority, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
    const unowned = application(snapshot, secondBinding, [], answer!.outputs, answer!.introduces);
    const invalid = candidate([unowned]);
    expect(
      replay(snapshot, invalid.candidate, invalid.store, TRANSLATION_RULES, undefined, authority, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
  });
  it('checks authored translations without introducing them and refuses fixed, misidentified and zero-direction constructions', () => {
    const { snapshot, point, binding } = fixture();
    const { id: _id, ...input } = snapshot;
    const authored = freezeSnapshot({ ...input, points: { ...input.points, [point]: { origin: 'given', definition } } });
    expect(constructionTranslation.check(authored, binding, [])).toEqual({
      outputs: constructionTranslation.check(snapshot, binding, [])!.outputs,
      introduces: [],
    });
    const fixed = freezeSnapshot({
      ...input,
      points: {
        ...input.points,
        [point]: { origin: 'auxiliary', definition: { kind: 'fixed', position: resolvePoint(snapshot, point)! } },
      },
    });
    expect(constructionTranslation.check(fixed, binding, [])).toBeNull();
    const zero = fixture('0');
    expect(constructionTranslation.check(zero.snapshot, zero.binding, [])).toBeNull();
    const bad = freezeSnapshot({ ...input, points: { ...input.points, impostor: { origin: 'auxiliary', definition } } });
    expect(constructionTranslation.check(bad, { ...binding, point: 'impostor' }, [])).toBeNull();
    expect(constructionTranslation.check(snapshot, binding, [equality(point)])).toBeNull();
  });
  it('derives in-plane membership only from the directed definition and all three parent memberships', () => {
    const { snapshot, point } = fixture();
    const binding: RuleBinding = { kind: 'incidence.translation', point, origin: 'O', from: 'A', to: 'B', plane: 'base' };
    const facts: Claim[] = [
      equality(point),
      ...['O', 'A', 'B'].map((parent): Claim => ({ kind: 'in-plane', point: parent, plane: 'base' })),
    ];
    const answer = incidenceTranslation.check(snapshot, binding, facts);
    expect(answer).toEqual({ outputs: [{ kind: 'in-plane', point, plane: 'base' }], introduces: [] });
    expect(holds(snapshot, answer!.outputs[0])).toBe(true);
    for (let i = 0; i < facts.length; i++)
      expect(
        incidenceTranslation.check(
          snapshot,
          binding,
          facts.filter((_, at) => at !== i),
        ),
      ).toBeNull();
    expect(
      incidenceTranslation.check(snapshot, { ...binding, point: 'X' }, [
        { kind: 'equal-directed-segments', first: ['O', 'X'], second: ['A', 'B'] },
        ...facts.slice(1),
      ]),
    ).toBeNull();
    expect(
      incidenceTranslation.check(snapshot, binding, [
        { kind: 'parallel-directions', first: ['O', point], second: ['A', 'B'] },
        ...facts.slice(1),
      ]),
    ).toBeNull();
    expect(proposals(incidenceTranslation, snapshot, facts)).toEqual([{ binding, premises: facts.map(factKey) }]);
  });
  it('requests only the semantic translation carriers and retains introduction evidence for their endpoint incidence', () => {
    const { snapshot, point } = fixture();
    const found = proposals(incidenceDefinition, snapshot, [equality(point)]);
    const translated = found.filter(
      ({ binding }) => binding.kind === 'incidence.definition' && binding.carrier.kind === 'line' && binding.carrier.line.includes(point),
    );
    expect(translated).toHaveLength(4);
    expect(translated.every(({ premises }) => premises.includes(factKey(equality(point))))).toBe(true);
    expect(
      proposals(incidenceDefinition, snapshot, []).filter(
        ({ binding }) => binding.kind === 'incidence.definition' && binding.carrier.kind === 'line' && binding.carrier.line.includes(point),
      ),
    ).toEqual([]);
    for (const proposal of translated) expect(incidenceDefinition.check(snapshot, proposal.binding, [equality(point)])).not.toBeNull();
  });
  it('charges construction scans and indexed plane joins and honors refusal immediately', () => {
    const { snapshot, point } = fixture();
    const facts: Claim[] = [equality(point), ...['O', 'A', 'B'].map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' }))];
    for (const rule of [constructionTranslation, incidenceTranslation]) {
      let charges = 0;
      expect(
        proposals(rule, snapshot, facts, () => {
          charges++;
          return true;
        }).length,
      ).toBeGreaterThan(0);
      expect(charges).toBeGreaterThan(facts.length);
      let spent = 0;
      expect(proposals(rule, snapshot, facts, () => ++spent <= 1)).toEqual([]);
      expect(spent).toBe(2);
    }
  });
  it('derives the translated length by diagonal bisection and the median identity', () => {
    for (const height of ['-4', '1/7', 'sqrt(3)']) {
      const d = { kind: 'translation', origin: 'O', from: 'B', to: 'C' } as const,
        point = auxiliaryId(d);
      const midpoint = auxiliaryId({ kind: 'midpoint', a: 'O', b: 'C' });
      const snapshot = freezeSnapshot({
        points: {
          O: fixed('0', '0'),
          B: fixed('2', '0'),
          C: fixed('2', '3'),
          V: fixed('1', '1', height),
          [point]: { origin: 'auxiliary', definition: d },
          [midpoint]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'O', b: 'C' } },
        },
        planes: {},
        sources: {},
        reservedNames: [],
      });
      const measured = (a: string, b: string): Claim => ({
        kind: 'length-sq',
        segment: [a, b],
        value: vLenSq(vSub(resolvePoint(snapshot, a)!, resolvePoint(snapshot, b)!)),
      });
      const premises: Claim[] = [
        { kind: 'equal-directed-segments', first: ['O', point], second: ['B', 'C'] },
        { kind: 'division', point: midpoint, a: 'O', b: 'C', t: n('1/2') },
        measured('V', midpoint),
        measured('V', 'B'),
        measured('B', midpoint),
      ];
      const binding: RuleBinding = { kind: 'metric.translation-length', point, origin: 'O', from: 'B', to: 'C', vertex: 'V', midpoint };
      expect(metricTranslationLength.check(snapshot, binding, premises)?.outputs).toEqual([measured('V', point)]);
      for (let i = 0; i < premises.length; i++)
        expect(
          metricTranslationLength.check(
            snapshot,
            binding,
            premises.filter((_, at) => at !== i),
          ),
        ).toBeNull();
      expect(
        proposals(metricTranslationLength, snapshot, premises).some((proposal) => stableKey(proposal.binding) === stableKey(binding)),
      ).toBe(true);
      let spent = 0;
      expect(proposals(metricTranslationLength, snapshot, premises, () => ++spent <= 1)).toEqual([]);
      expect(spent).toBe(2);
      const { id: _id, ...input } = snapshot;
      for (const points of [
        { ...snapshot.points, V: fixed('4', '-3') },
        { ...snapshot.points, C: fixed('4', '0') },
      ]) {
        const collinear = freezeSnapshot({ ...input, points });
        const values = (a: string, b: string): Claim => ({
          kind: 'length-sq',
          segment: [a, b],
          value: vLenSq(vSub(resolvePoint(collinear, a)!, resolvePoint(collinear, b)!)),
        });
        expect(
          metricTranslationLength.check(collinear, binding, [
            ...premises.slice(0, 2),
            values('V', midpoint),
            values('V', 'B'),
            values('B', midpoint),
          ]),
        ).toBeNull();
      }
    }
  });
  it('charges and deduplicates explicit requested carriers without changing omitted-hint enumeration', () => {
    const snapshot = freezeSnapshot({ points: { A: fixed('0', '0'), B: fixed('2', '0') }, planes: {}, sources: {}, reservedNames: [] });
    let charges = 0;
    expect([
      ...incidenceDefinition.propose({
        snapshot,
        facts: [],
        spend: () => {
          charges++;
          return true;
        },
      }),
    ]).toEqual([]);
    expect(charges).toBe(0);
    const requestedLines = [
      ['A', 'B'],
      ['B', 'A'],
      ['A', 'A'],
    ] as const;
    const found = [
      ...incidenceDefinition.propose({
        snapshot,
        facts: [],
        requestedLines,
        spend: () => {
          charges++;
          return true;
        },
      }),
    ];
    expect(found).toHaveLength(2);
    expect(charges).toBe(5);
    let spent = 0;
    expect([...incidenceDefinition.propose({ snapshot, facts: [], requestedLines, spend: () => ++spent <= 1 })]).toEqual([]);
    expect(spent).toBe(2);
  });
});
