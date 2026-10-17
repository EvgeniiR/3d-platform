import { describe, expect, it } from 'vitest';
import { fixed, q } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { incidenceDefinition, incidenceLineInPlane } from './pilotIncidence';
import { constructionFootLine, metricPythagoras } from './pilotMetric';
import { constructionLineIntersection, constructionParallelIntersection } from './sectionIncidence';
import { sectionThales, sectionThalesConverse, sectionThalesNonparallel, sectionScaleCompose } from './sectionRatios';

const lineDefinition = { kind: 'line-intersection', first: ['A', 'B'], second: ['C', 'X'] } as const;
const parallelDefinition = { kind: 'parallel-intersection', through: 'X', direction: ['A', 'C'], carrier: ['B', 'C'] } as const;
const footDefinition = { kind: 'foot-line', point: 'D', line: ['A', 'B'] } as const;
const meet = auxiliaryId(lineDefinition),
  parallel = auxiliaryId(parallelDefinition),
  foot = auxiliaryId(footDefinition);
const points: Record<string, PointRecord> = {
  A: fixed(0, 0, 0),
  B: fixed(6, 0, 0),
  C: fixed(0, 6, 0),
  D: fixed(0, 0, 6),
  X: fixed(3, 0, 0),
  Y: fixed(0, 3, 0),
  Z: fixed(0, 2, 0),
  [meet]: { origin: 'auxiliary', definition: lineDefinition },
  [parallel]: { origin: 'auxiliary', definition: parallelDefinition },
  [foot]: { origin: 'auxiliary', definition: footDefinition },
};
const snapshot = freezeSnapshot({ points, planes: { base: { triple: ['A', 'B', 'C'] } }, sources: {}, reservedNames: [] });
const division = (point: string, a: string, b: string, value: string): Claim => ({ kind: 'division', point, a, b, t: q(value) });
const nc: Claim = { kind: 'noncollinear', triangle: ['A', 'B', 'C'] };
const dx = division('X', 'A', 'B', '1/2'),
  dy = division('Y', 'A', 'C', '1/2'),
  dz = division('Z', 'A', 'C', '1/3');
const thales = { apex: 'A', first: ['B', 'C'], second: ['X', 'Y'] } as const;
const cases: { rule: RuleSpec; binding: RuleBinding; facts: Claim[] }[] = [
  {
    rule: constructionLineIntersection,
    binding: { ...lineDefinition, kind: 'construction.line-intersection', point: meet, plane: 'base' },
    facts: [
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'line-in-plane', line: ['C', 'X'], plane: 'base' },
      { kind: 'not-parallel-directions', first: ['A', 'B'], second: ['C', 'X'] },
    ],
  },
  {
    rule: constructionParallelIntersection,
    binding: { ...parallelDefinition, kind: 'construction.parallel-intersection', point: parallel, plane: 'base' },
    facts: [
      { kind: 'in-plane', point: 'X', plane: 'base' },
      { kind: 'direction-in-plane', line: ['A', 'C'], plane: 'base' },
      { kind: 'line-in-plane', line: ['B', 'C'], plane: 'base' },
      { kind: 'not-parallel-directions', first: ['B', 'C'], second: ['A', 'C'] },
    ],
  },
  { rule: constructionFootLine, binding: { kind: 'construction.foot-line', point: 'D', line: ['A', 'B'], foot }, facts: [] },
  {
    rule: incidenceLineInPlane,
    binding: { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' },
    facts: [
      { kind: 'in-plane', point: 'A', plane: 'base' },
      { kind: 'in-plane', point: 'B', plane: 'base' },
    ],
  },
  {
    rule: sectionThales,
    binding: { kind: 'section.thales', ...thales },
    facts: [
      nc,
      { kind: 'on-line', point: 'X', line: ['A', 'B'] },
      { kind: 'on-line', point: 'Y', line: ['A', 'C'] },
      { kind: 'parallel-directions', first: ['X', 'Y'], second: ['B', 'C'] },
      dx,
    ],
  },
  { rule: sectionThalesConverse, binding: { kind: 'section.thales-converse', ...thales }, facts: [nc, dx, dy] },
  { rule: sectionThalesNonparallel, binding: { kind: 'section.thales-nonparallel', ...thales, second: ['X', 'Z'] }, facts: [nc, dx, dz] },
  {
    rule: metricPythagoras,
    binding: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
    facts: [
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
      { kind: 'length-sq', segment: ['A', 'B'], value: q('36') },
      { kind: 'length-sq', segment: ['A', 'C'], value: q('36') },
    ],
  },
];
function collect(rule: RuleSpec, facts: readonly Claim[], requestedBindings?: readonly RuleBinding[], limit = 10000, s = snapshot) {
  let charges = 0;
  const view: RuleView = {
    snapshot: s,
    facts: facts.map((claim) => ({ key: factKey(claim), claim })),
    requestedLines: [['A', 'B']],
    ...(requestedBindings === undefined ? {} : { requestedBindings }),
    spend: () => charges < limit && ++charges > 0,
  };
  return { proposals: [...rule.propose(view)], charges };
}

describe('audited finite binding proposals', () => {
  for (const { rule, binding, facts } of cases) {
    it(`${rule.id} retains legacy premises and independent checking`, () => {
      const legacy = collect(rule, facts).proposals.filter((p) => stableKey(p.binding) === stableKey(binding));
      const hinted = collect(rule, facts, [binding]).proposals;
      expect(legacy.length).toBeGreaterThan(0);
      expect(hinted).toEqual([legacy[0]]);
      expect(rule.check(snapshot, binding, facts)).not.toBeNull();
      for (let i = 0; i < facts.length; i++) {
        const remaining = facts.filter((_, j) => i !== j);
        expect(collect(rule, remaining, [binding]).proposals).toEqual([]);
        expect(rule.check(snapshot, binding, remaining)).toBeNull();
      }
      expect(collect(rule, facts, []).proposals).toEqual([]);
    });
  }

  it('keeps undefined-hint legacy ordering and charges exactly, including unlisted exclusions', () => {
    const f = cases.at(-1)!;
    // One orthogonal fact enumerates one binding; the legacy callback charges once.
    expect(collect(f.rule, f.facts).charges).toBe(1);
    expect(collect(f.rule, f.facts, undefined)).toEqual(collect(f.rule, f.facts));
    const sourceClaim: Claim = { kind: 'in-plane', point: 'A', plane: 'base' };
    const { id: _id, ...input } = snapshot;
    const seeded = freezeSnapshot({
      ...input,
      sources: { declared: { claim: sourceClaim, origin: { kind: 'template', clause: 'stated' } } },
    });
    const suppressed: RuleBinding = { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'base' } };
    const old = collect(incidenceDefinition, [], undefined, 10000, seeded);
    expect(collect(incidenceDefinition, [], [suppressed], 10000, seeded)).toEqual(old);
    expect(collect(incidenceDefinition, [], [], 10000, seeded)).toEqual(old);
    expect(old.proposals.some((p) => stableKey(p.binding) === stableKey(suppressed))).toBe(false);
    const compose: RuleBinding = { kind: 'section.scale-compose', first: ['A', 'B'], via: ['A', 'X'], second: ['A', 'B'] };
    const scales: Claim[] = [{ kind: 'directed-scale', first: ['A', 'B'], second: ['A', 'X'], scale: q('2') }];
    expect(collect(sectionScaleCompose, scales, [compose])).toEqual(collect(sectionScaleCompose, scales));
  });

  it('charges fact preparation, requests, key normalization, hypotheses, membership and yields; stops without a partial proposal', () => {
    const f = cases.at(-1)!;
    const complete = collect(f.rule, f.facts, [f.binding]);
    expect(complete.charges).toBe(10); // Three facts, request/key/callback, three keys, yield.
    for (let limit = 0; limit < 10; limit++)
      expect(collect(f.rule, f.facts, [f.binding], limit)).toEqual({ proposals: [], charges: limit });
    const foreign: RuleBinding = { kind: 'source.admit', source: 'forged' };
    expect(collect(f.rule, f.facts, [foreign]).proposals).toEqual([]);
    expect(collect(f.rule, f.facts, [f.binding, f.binding]).proposals).toEqual(complete.proposals);
  });

  it('retains directed binding variants without synthesizing values or accepting false premises', () => {
    const f = cases.at(-1)!,
      reversed: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'B' };
    const hinted = collect(f.rule, f.facts, [f.binding, reversed]).proposals;
    expect(hinted.map((p) => p.binding)).toEqual([f.binding, reversed]);
    expect(hinted[1].premises).toEqual([factKey(f.facts[0]), factKey(f.facts[2]), factKey(f.facts[1])]);
    const falseFacts: Claim[] = [f.facts[0], { kind: 'length-sq', segment: ['A', 'B'], value: q('99') }, f.facts[2]];
    expect(f.rule.check(snapshot, f.binding, falseFacts)).toBeNull();
    expect(collect(f.rule, [], [f.binding]).proposals).toEqual([]);
  });

  it('does not allow hints to authorize forged auxiliary definitions, collapsed carriers or wrong ratios', () => {
    const { id: _id, ...input } = snapshot;
    for (const f of cases.slice(0, 3)) {
      const point = f.binding.kind === 'construction.foot-line' ? f.binding.foot : 'point' in f.binding ? f.binding.point : '';
      const forged: ProofSnapshot = freezeSnapshot({
        ...input,
        points: { ...points, [point]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
      });
      expect(f.rule.check(forged, f.binding, f.facts)).toBeNull();
    }
    expect(
      collect(incidenceLineInPlane, cases[3].facts, [{ kind: 'incidence.line-in-plane', line: ['A', 'A'], plane: 'base' }]).proposals,
    ).toEqual([]);
    expect(
      collect(sectionThalesConverse, [nc, dx, dz], [{ kind: 'section.thales-converse', ...thales, second: ['X', 'Z'] }]).proposals,
    ).toEqual([]);
    expect(collect(sectionThalesNonparallel, [nc, dx, dy], [{ kind: 'section.thales-nonparallel', ...thales }]).proposals).toEqual([]);
  });
});
