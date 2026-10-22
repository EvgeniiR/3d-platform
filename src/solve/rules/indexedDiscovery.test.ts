/** Frozen scan oracle compares bindings and ordered evidence, rather than only theorem conclusions. */
import { describe, expect, it } from 'vitest';
import { radAdd, radDiv, radFromInt, radMul, radSign, radSqrt } from '../../math/rad';
import { createProofAgenda } from '../claim/agenda';
import { fixed, q, R, X, Y, world } from '../claim/core.testSupport';
import { createFactIndex } from '../claim/factIndex';
import { factShape } from '../claim/factShape';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim, Cycle, FactEntry, ProposalWorkPhase, RuleBinding, RuleProposal, RuleView, Square } from '../claim/types';
import {
  direction,
  findClaim,
  incidencePointOnContainedLine,
  makeRule,
  matchingShape,
  orthogonal,
  planeNormal,
  result,
  sameLine,
} from './pilotIncidence';
import { sectionAreaParallelBases } from './sectionAreaRelations';
import { sectionAreaPerpendicularDiagonals } from './sectionAreas';

const entry = (claim: Claim): FactEntry => ({ key: factKey(claim), claim });
const validCycle = (cycle: Cycle) => cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length;
const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
const sameCycle = (first: Cycle, second: Cycle) => factKey(convex(first)) === factKey(convex(second));
type ParallelBinding = Extract<RuleBinding, { kind: 'section.area-parallel-bases' }>;

// Retain the pre-index binding loops and their reserved full-scan work in this oracle.
function* demanded(view: RuleView, kind: ParallelBinding['kind']): Iterable<ParallelBinding> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== kind) continue;
    for (let role = 0; role < 7; role++) {
      if (!view.spend()) return;
      for (const _fact of view.facts) if (!view.spend()) return;
    }
    yield binding;
  }
}
const scanParallelBases = makeRule({
  id: 'section.area-parallel-bases',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    // Explicit requests remain optional acceleration; the theorem's mathematical
    // roles can be enumerated from any proved quadrilateral and known altitude.
    yield* demanded(view, 'section.area-parallel-bases');
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'convex-polygon' || claim.cycle.length !== 4) continue;
      if (view.requestedPolygons && !view.requestedPolygons.some((cycle) => sameCycle(cycle, claim.cycle))) continue;
      const cycle = claim.cycle as readonly [string, string, string, string];
      for (let at = 0; at < 4; at++) {
        const first = [cycle[at], cycle[(at + 1) % 4]] as const;
        const second = [cycle[(at + 2) % 4], cycle[(at + 3) % 4]] as const;
        for (const { claim: incidence } of view.facts) {
          if (!view.spend()) return;
          if (incidence.kind !== 'on-line' || !sameLine(incidence.line, first)) continue;
          for (const vertex of second) {
            if (!view.spend()) return;
            if (vertex !== incidence.point)
              yield { kind: 'section.area-parallel-bases', cycle, bases: [first, second], vertex, foot: incidence.point };
          }
        }
      }
    }
  },
  hypotheses(snapshot, { cycle, bases, vertex, foot }, facts) {
    if (
      cycle.length !== 4 ||
      !validCycle(cycle) ||
      !bases[1].includes(vertex) ||
      vertex === foot ||
      !direction(snapshot, bases[0]) ||
      !direction(snapshot, bases[1]) ||
      !direction(snapshot, [vertex, foot])
    )
      return null;
    const edge = (line: (typeof bases)[0]) => cycle.findIndex((point, i) => sameLine(line, [point, cycle[(i + 1) % 4]]));
    const first = edge(bases[0]),
      second = edge(bases[1]);
    if (first < 0 || second < 0 || (first + 2) % 4 !== second) return null;
    const metrics = [...bases, [vertex, foot] as const].map((line) =>
      findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line) && radSign(claim.value) > 0),
    );
    const [u, v, h] = metrics;
    if (!u || !v || !h || !radSqrt(radMul(u.value, v.value))) return null;
    return [
      convex(cycle),
      { kind: 'parallel-directions', first: bases[0], second: bases[1] },
      { kind: 'on-line', point: foot, line: bases[0] },
      orthogonal([vertex, foot], bases[0]),
      u,
      v,
      h,
    ];
  },
  conclude(_snapshot, { cycle }, premises) {
    const [u, v, h] = premises.slice(4);
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || h.kind !== 'length-sq') return null;
    const product = radSqrt(radMul(u.value, v.value));
    return product
      ? result({
          kind: 'polygon-area-sq',
          cycle,
          value: radDiv(radMul(h.value, radAdd(radAdd(u.value, v.value), radMul(radFromInt(2), product))), radFromInt(4))!,
        })
      : null;
  },
});

const cycle: Square = ['A', 'B', 'C', 'D'];
const snapshot = freezeSnapshot({
  points: { A: fixed(0, 0, 0), B: fixed(4, 0, 0), C: fixed(3, 3, 0), D: fixed(1, 3, 0), H: fixed(1, 0, 0), K: fixed(3, 0, 0) },
  planes: { base: { triple: ['A', 'B', 'C'] }, alias: { triple: ['A', 'B', 'C'] } },
  sources: {},
  reservedNames: [],
});
const requested: ParallelBinding = {
  kind: 'section.area-parallel-bases',
  cycle,
  bases: [
    ['B', 'A'],
    ['D', 'C'],
  ],
  vertex: 'D',
  foot: 'H',
};
const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(value) });
const on = (point: string, a: string, b: string): Claim => ({ kind: 'on-line', point, line: [a, b] });
const contained = (a: string, b: string, plane = 'base'): Claim => ({ kind: 'line-in-plane', line: [a, b], plane });
function parallelFacts(outline: Cycle = cycle): Claim[] {
  return [
    convex(outline),
    { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
    on('H', 'A', 'B'),
    on('K', 'B', 'A'),
    orthogonal(['D', 'H'], ['A', 'B']),
    orthogonal(['C', 'K'], ['B', 'A']),
    length('A', 'B', '16'),
    length('C', 'D', '4'),
    length('D', 'H', '9'),
    length('C', 'K', '9'),
  ];
}
function shuffled<T>(values: readonly T[], seed: number): T[] {
  const ordered = [...values];
  let state = seed;
  for (let at = ordered.length - 1; at > 0; at--) {
    state = (state * 48271) % 2147483647;
    const other = state % (at + 1);
    [ordered[at], ordered[other]] = [ordered[other], ordered[at]];
  }
  return ordered;
}
function orientations(): Square[] {
  return [cycle, [...cycle].reverse()].flatMap((order) =>
    order.map((_, start) => [...order.slice(start), ...order.slice(0, start)] as unknown as Square),
  );
}
function captured(index: ReturnType<typeof createFactIndex>, spend: RuleView['spend'] = () => true): RuleView {
  const facts = index.capture(undefined, () => true)!;
  return { snapshot, facts, byKey: index.keyed(facts), byShape: index.shaped(facts), factRevision: index.revision, spend };
}
function collect(view: RuleView, cap = Number.POSITIVE_INFINITY, finite?: RuleBinding) {
  const phases: ProposalWorkPhase[] = [];
  const actual = {
    ...view,
    spend(phase: ProposalWorkPhase = 'legacy') {
      if (phases.length >= cap) return false;
      phases.push(phase);
      return true;
    },
  };
  const proposals = [
    ...(finite ? sectionAreaPerpendicularDiagonals.boundDiscovery!.propose(actual, finite) : sectionAreaParallelBases.propose(actual)),
  ];
  return { proposals, phases };
}

describe('indexed theorem discovery preserves the scan evidence language', () => {
  it('preserves parallel-base order, requested duplicates and first positive metrics across orientations and fact orders', () => {
    const noise = Array.from({ length: 12 }, (_, at) => length(`unused-${at}`, 'elsewhere', '1'));
    for (const outline of orientations()) {
      for (let seed = 1; seed <= 12; seed++) {
        const claims = shuffled(
          [...parallelFacts(outline), ...noise, length('B', 'A', '-1'), length('C', 'D', '0'), length('B', 'A', '25'), on('H', 'A', 'A')],
          seed,
        );
        const index = createFactIndex();
        index.append(claims.map(entry), () => true);
        const hints = {
          requestedBindings: seed % 2 ? [requested, requested] : undefined,
          requestedPolygons: seed % 3 ? [outline] : [],
        };
        const hand: RuleView = {
          snapshot,
          facts: claims.map(entry),
          // Lookup-map iteration order is deliberately different from the authoritative fact slice.
          byKey: new Map([...claims].reverse().map((claim) => [factKey(claim), entry(claim)])),
          ...hints,
          spend: () => true,
        };
        for (const view of [hand, { ...captured(index), ...hints }])
          expect([...sectionAreaParallelBases.propose(view)]).toEqual([...scanParallelBases.propose(view)]);
      }
    }
  });

  it('keeps missing and late metrics inside their captured generation and queries existing facts for new requests', () => {
    const claims = parallelFacts();
    const index = createFactIndex();
    index.append(claims.slice(0, -2).map(entry), () => true);
    const before = { ...captured(index), requestedBindings: [requested] };
    expect([...sectionAreaParallelBases.propose(before)]).toEqual([]);
    index.append(claims.slice(-2).map(entry), () => true);
    const after = captured(index);
    expect([...sectionAreaParallelBases.propose(before)]).toEqual([]);
    expect([...sectionAreaParallelBases.propose(after)]).toEqual([...scanParallelBases.propose(after)]);
    const newlyRequested = { ...after, requestedBindings: [requested] };
    const proposals = [...sectionAreaParallelBases.propose(newlyRequested)];
    expect(proposals[0]).toEqual({
      binding: requested,
      premises: [
        convex(cycle),
        { kind: 'parallel-directions' as const, first: requested.bases[0], second: requested.bases[1] },
        on('H', 'B', 'A'),
        orthogonal(['D', 'H'], ['B', 'A']),
        length('A', 'B', '16'),
        length('C', 'D', '4'),
        length('D', 'H', '9'),
      ].map(factKey),
    });
    for (const proposal of proposals)
      expect(
        sectionAreaParallelBases.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => after.byKey!.get(key)!.claim),
        ),
      ).not.toBeNull();
    const foreign = createFactIndex();
    foreign.append(claims.slice(0, -2).map(entry), () => true);
    expect([...sectionAreaParallelBases.propose({ ...captured(foreign), requestedBindings: [requested] })]).toEqual([]);
  });

  it('does not replace a first positive metric with a numerically true later witness', () => {
    const claims = [length('A', 'B', '25'), ...parallelFacts()];
    const view: RuleView = { snapshot, facts: claims.map(entry), requestedBindings: [requested], spend: () => true };
    const proposal = [...sectionAreaParallelBases.propose(view)][0];
    expect(proposal.premises[4]).toBe(factKey(claims[0]));
    expect(
      sectionAreaParallelBases.check(
        snapshot,
        proposal.binding,
        proposal.premises.map((key) => claims.find((claim) => factKey(claim) === key)!),
      ),
    ).toBeNull();
  });

  it('emits only complete prefixes when paid parallel-base discovery is interrupted', () => {
    const index = createFactIndex();
    index.append(parallelFacts().map(entry), () => true);
    const view = { ...captured(index), requestedBindings: [requested] };
    const full = collect(view);
    expect(full.proposals.length).toBeGreaterThan(1);
    for (const cap of [0, 1, 2, 8, 16, 32, full.phases.length - 1, full.phases.length]) {
      const partial = collect(view, cap);
      expect(partial.phases.length).toBeLessThanOrEqual(cap);
      expect(partial.proposals).toEqual(full.proposals.slice(0, partial.proposals.length));
    }
  });

  it('preserves every finite perpendicular-diagonal metric tuple and ordered role under rotations and batch orders', () => {
    for (const outline of orientations()) {
      const [a, b, c, d] = outline;
      const binding: RuleBinding = { kind: 'section.area-perpendicular-diagonals', cycle: outline };
      const support = [convex(outline), orthogonal([a, c], [b, d])];
      const claims = [
        ...support,
        length('A', 'C', '-1'),
        length('A', 'C', '0'),
        length('A', 'C', '18'),
        length('C', 'A', '27'),
        length('B', 'D', '18'),
        length('D', 'B', '25'),
      ];
      for (let seed = 1; seed <= 6; seed++) {
        const index = createFactIndex(),
          ordered = shuffled(claims, seed);
        const split = seed % ordered.length;
        index.append(ordered.slice(0, split).map(entry), () => true);
        const before = captured(index);
        const beforeProposals = collect(before, Number.POSITIVE_INFINITY, binding).proposals;
        index.append(ordered.slice(split).map(entry), () => true);
        const view = captured(index);
        const first = view.facts
          .map(({ claim }) => claim)
          .filter((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, [a, c]) && radSign(claim.value) > 0);
        const second = view.facts
          .map(({ claim }) => claim)
          .filter((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, [b, d]) && radSign(claim.value) > 0);
        const expected = first.flatMap((u) => second.map((v) => ({ binding, premises: [...support, u, v].map(factKey) })));
        const full = collect(view, Number.POSITIVE_INFINITY, binding);
        expect(full.proposals).toEqual(expected);
        expect(collect({ ...view, byShape: undefined }, Number.POSITIVE_INFINITY, binding).proposals).toEqual(expected);
        expect(collect(before, Number.POSITIVE_INFINITY, binding).proposals).toEqual(beforeProposals);
        for (let cap = 0; cap < full.phases.length; cap++) {
          const partial = collect(view, cap, binding);
          expect(partial.phases.length).toBeLessThanOrEqual(cap);
          expect(partial.proposals).toEqual(expected.slice(0, partial.proposals.length));
        }
      }
    }
  });

  it('charges finite diagonal queries for the visited buckets, independently of unrelated metric growth', () => {
    const support = [convex(cycle), orthogonal(['A', 'C'], ['B', 'D']), length('A', 'C', '18'), length('B', 'D', '18')];
    const binding: RuleBinding = { kind: 'section.area-perpendicular-diagonals', cycle };
    const small = createFactIndex(),
      large = createFactIndex();
    small.append(support.map(entry), () => true);
    large.append([...support, ...Array.from({ length: 200 }, (_, at) => length(`unused-${at}`, 'other', '1'))].map(entry), () => true);
    const a = collect(captured(small), Number.POSITIVE_INFINITY, binding),
      b = collect(captured(large), Number.POSITIVE_INFINITY, binding);
    expect(b).toEqual(a);
    expect(a.proposals).toHaveLength(1);
    expect(sectionAreaPerpendicularDiagonals.check(snapshot, binding, support)).not.toBeNull();
  });

  it('keeps shape lookup ordered by facts and pays for rejected entries in its complete fallback', () => {
    const claims = [length('A', 'B', '0'), length('B', 'A', '16'), length('C', 'D', '4'), length('A', 'B', '25')];
    let charges = 0;
    const view: RuleView = {
      snapshot,
      facts: claims.map(entry),
      byKey: new Map([...claims].reverse().map((claim) => [factKey(claim), entry(claim)])),
      spend: () => ++charges > 0,
    };
    const found = [...matchingShape<'length-sq'>(view, { kind: 'length-sq', segment: ['A', 'B'] }, (claim) => radSign(claim.value) > 0)];
    expect(found).toEqual([claims[1], claims[3]]);
    expect(charges).toBe(1 + claims.length);
    const index = createFactIndex();
    index.append(claims.map(entry), () => true);
    charges = 0;
    const actual = captured(index, () => ++charges > 0);
    expect([...matchingShape<'length-sq'>(actual, { kind: 'length-sq', segment: ['A', 'B'] })]).toEqual(
      actual.facts.filter(({ claim }) => factShape(claim) === factShape(claims[0])).map(({ claim }) => claim),
    );
    expect(charges).toBe(4);
    charges = 0;
    expect([...matchingShape<'length-sq'>(actual, { kind: 'length-sq', segment: ['A', 'K'] })]).toEqual([]);
    expect(charges).toBe(1);
  });

  it('retains incidence join order and separate semantic plane identities for every input order', () => {
    const claims = [
      on('H', 'A', 'B'),
      on('K', 'B', 'A'),
      on('C', 'C', 'D'),
      contained('A', 'B'),
      contained('B', 'A', 'alias'),
      contained('C', 'D'),
      length('A', 'B', '16'),
    ];
    function oracle(view: RuleView): RuleProposal[] {
      const members = view.facts.map(({ claim }) => claim).filter((claim) => claim.kind === 'on-line');
      const planes = view.facts.map(({ claim }) => claim).filter((claim) => claim.kind === 'line-in-plane');
      return members.flatMap((first) =>
        planes
          .filter((second) => sameLine(first.line, second.line) && direction(snapshot, first.line) && planeNormal(snapshot, second.plane))
          .map((second) => ({
            binding: { kind: 'incidence.point-on-contained-line', point: first.point, line: first.line, plane: second.plane } as const,
            premises: [factKey(first), factKey(second)],
          })),
      );
    }
    for (let seed = 1; seed <= 24; seed++) {
      const ordered = shuffled(claims, seed),
        index = createFactIndex();
      index.append(ordered.map(entry), () => true);
      for (const view of [{ snapshot, facts: ordered.map(entry), spend: () => true }, captured(index)]) {
        const found = [...incidencePointOnContainedLine.propose(view)];
        expect(found).toEqual(oracle(view));
        for (const proposal of found)
          expect(
            incidencePointOnContainedLine.check(
              snapshot,
              proposal.binding,
              proposal.premises.map((key) => view.facts.find((fact) => fact.key === key)!.claim),
            ),
          ).not.toBeNull();
      }
    }
  });

  it('retains added producer and output alternatives without restarting indexed incidence discovery', () => {
    const index = createFactIndex(),
      frontiers = new Map<string, { revision: number; alternatives: readonly string[] }>();
    const visited: { proposal: RuleProposal; selected: readonly string[] }[] = [];
    let starts = 0;
    const rule = {
      ...incidencePointOnContainedLine,
      *propose(view: RuleView) {
        starts++;
        yield* incidencePointOnContainedLine.propose(view);
      },
    };
    const agenda = createProofAgenda<string>({
      rules: [rule],
      publish: (claims, spend) => index.append(claims.map(entry), spend),
      view: (spend, shapes) => {
        const facts = index.capture(shapes, spend);
        return facts && { snapshot, facts, byKey: index.keyed(facts), byShape: index.shaped(facts), spend };
      },
      frontier: (key) => frontiers.get(key) ?? { revision: 0, alternatives: [] },
      identity: (producer) => producer,
      spend: () => true,
      stopped: () => false,
      valid: () => true,
      admit(proposal, selected) {
        expect(
          rule.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => index.keyed(index.capture(undefined, () => true)!)!.get(key)!.claim),
          ),
        ).not.toBeNull();
        visited.push({ proposal, selected });
      },
    });
    function publish(claim: Claim, alternatives: readonly string[]) {
      const key = factKey(claim),
        previous = frontiers.get(key);
      frontiers.set(key, { revision: (previous?.revision ?? 0) + 1, alternatives });
      agenda.notify(previous ? [] : [claim], [key]);
      expect(agenda.run()).toBe(true);
    }
    publish(on('H', 'A', 'B'), ['on:0']);
    expect(visited).toEqual([]);
    publish(contained('A', 'B'), ['plane:0']);
    const before = starts;
    publish(on('H', 'A', 'B'), ['on:0', 'on:1']);
    publish(contained('A', 'B'), ['plane:0', 'plane:2']);
    expect(starts).toBe(before);
    publish(contained('A', 'B', 'alias'), ['alias:0']);
    expect(visited.map(({ selected }) => selected.join('/')).sort()).toEqual(
      ['on:0/plane:0', 'on:1/plane:0', 'on:0/plane:2', 'on:1/plane:2', 'on:0/alias:0', 'on:1/alias:0'].sort(),
    );
    expect(
      new Set(visited.map(({ proposal }) => proposal.binding.kind === 'incidence.point-on-contained-line' && proposal.binding.plane)),
    ).toEqual(new Set(['base', 'alias']));
  });

  it('keeps discovery selectors separate from replay and preserves repeated ordered premise roles', () => {
    const binding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' } as const;
    let checks = 0;
    const make = (selected: readonly Claim[]) =>
      makeRule({
        id: binding.kind,
        family: 'definition',
        chapter: 'foundations',
        cost: 0,
        *bindings() {
          yield binding;
        },
        hypotheses: () => [R, R, X],
        discoveryHypotheses: () => selected,
        conclude() {
          checks++;
          return result(Y);
        },
      });
    const view: RuleView = { snapshot: world(), facts: [R, X].map(entry), spend: () => true };
    const rule = make([R, R, X]);
    expect([...rule.propose(view)]).toEqual([{ binding, premises: [R, R, X].map(factKey) }]);
    expect(checks).toBe(0);
    expect(rule.check(world(), binding, [R, R, X])).toEqual(result(Y));
    expect(checks).toBe(1);
    expect(rule.check(world(), binding, [R, X, R])).toBeNull();
    expect([...rule.propose({ ...view, facts: [X].map(entry) })]).toEqual([]);
    const wrongSelector = make([X, R, R]);
    expect([...wrongSelector.propose(view)]).toEqual([{ binding, premises: [X, R, R].map(factKey) }]);
    expect(wrongSelector.check(world(), binding, [X, R, R])).toBeNull();
  });

  it('never publishes a discovery selector result after a failed spend, even when that selector ignores it', () => {
    const binding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' } as const;
    const rule = makeRule({
      id: binding.kind,
      family: 'definition',
      chapter: 'foundations',
      cost: 0,
      *bindings() {
        yield binding;
      },
      hypotheses: () => [],
      conclude: () => result(Y),
      discoveryHypotheses(view) {
        while (view.spend()) {
          /* Exhaust the finite query budget. */
        }
        return [];
      },
    });
    for (let cap = 0; cap < 12; cap++) {
      let charges = 0;
      const proposals = [...rule.propose({ snapshot: world(), facts: [], byKey: new Map(), spend: () => charges < cap && ++charges > 0 })];
      expect(charges).toBeLessThanOrEqual(cap);
      expect(proposals).toEqual([]);
    }
  });
});
