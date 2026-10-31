import { describe, expect, it } from 'vitest';
import { createProofAgenda } from './agenda';
import { graphRule, R, source, world, X, Y } from './core.testSupport';
import { factShape } from './factShape';
import { factKey, immutable, stableKey } from './identity';
import type { Claim, RuleProposal, RuleSpec, RuleView } from './types';

const binding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' } as const;
const keys = [factKey(R), factKey(X)];
function rule(propose: (view: RuleView) => Iterable<RuleProposal>, shapes: readonly string[] | null = []): RuleSpec {
  return { ...graphRule(binding, [], [Y]), propose, discovery: shapes === null ? undefined : { kind: 'fact-shapes', shapes } };
}
function fixture(rules: readonly RuleSpec[], cap = 8192, hook?: (selected: readonly string[], proposal: RuleProposal) => void) {
  const frontiers = new Map<string, { revision: number; alternatives: readonly string[] }>();
  const facts = new Map<string, Claim>();
  const visited: { proposal: RuleProposal; selected: readonly string[] }[] = [];
  const counters = { proposals: 0, expansions: 0, combinations: 0 };
  let stopped = false;
  const agenda = createProofAgenda<string>({
    rules,
    view: (spend, shapes, kinds) => ({
      snapshot: world(),
      facts: immutable(
        [...facts]
          .filter(
            ([, claim]) =>
              (shapes === undefined || shapes.includes(factShape(claim))) && (kinds === undefined || kinds.includes(claim.kind)),
          )
          .map(([key, claim]) => ({ key, claim })),
      ),
      spend,
    }),
    frontier: (key) => frontiers.get(key) ?? { revision: 0, alternatives: [] },
    identity: (item) => item,
    spend(kind) {
      if (counters[kind] >= cap) {
        stopped = true;
        return false;
      }
      counters[kind]++;
      return true;
    },
    stopped: () => stopped,
    valid: () => true,
    admit(proposal, selected) {
      visited.push({ proposal, selected });
      hook?.(selected, proposal);
    },
  });
  return {
    agenda,
    visited,
    counters,
    stopped: () => stopped,
    set(claim: Claim, alternatives: readonly string[]) {
      const key = factKey(claim),
        old = frontiers.get(key);
      if (stableKey(old?.alternatives ?? []) === stableKey(alternatives)) return;
      const fresh = !facts.has(key);
      facts.set(key, claim);
      frontiers.set(key, { revision: (old?.revision ?? 0) + 1, alternatives: [...alternatives] });
      agenda.notify(fresh ? [claim] : [], [key]);
    },
    tuples: () => visited.map((entry) => entry.selected.join('/')),
  };
}
const proposal: RuleProposal = { binding, premises: keys };
/** Both ledgers partition their budget exactly: proposals by phase and by owner, combinations by phase. */
function expectLedgers(f: ReturnType<typeof fixture>) {
  const d = f.agenda.diagnostics();
  const sum = (record: Readonly<Record<string, number>>) => Object.values(record).reduce((a, b) => a + b, 0);
  expect(sum(d.proposalWork)).toBe(f.counters.proposals);
  expect(sum(d.combinationWork)).toBe(f.counters.combinations);
  for (const phase of ['queue', 'frontier', 'preparation', 'leaf'] as const)
    expect(d.combinationWorkByRule.reduce((total, entry) => total + entry.work[phase], 0)).toBeLessThanOrEqual(d.combinationWork[phase]);
  expect(d.combinationWorkByRule.reduce((total, entry) => total + entry.work.leaf, 0)).toBe(d.combinationWork.leaf);
  expect(d.rules.reduce((total, r) => total + r.discoveryProposalCharges, 0) + d.notificationProposalCharges).toBe(f.counters.proposals);
}

describe('charged incremental proof agenda', () => {
  it('reserves progress for deeper goals and unannotated work beside a busy shallow goal', () => {
    const calls: string[] = [];
    const deep = { ...binding, at: 'D' };
    const finite: RuleSpec = {
      ...graphRule(binding, [], [Y]),
      discovery: {
        kind: 'finite-demands',
        demands: [
          { binding, shapes: [], goalDepth: 0 },
          { binding: deep, shapes: [], goalDepth: 5 },
        ],
        *propose(view, actual) {
          if (actual.kind !== 'metric.pythagoras') return;
          while (view.spend('selector')) {
            calls.push(actual.at);
            yield { binding: actual, premises: [] };
          }
        },
      },
    };
    const independent = rule(function* () {
      calls.push('independent');
    });
    const f = fixture([finite, independent], 80);
    f.agenda.run();
    expect(calls.slice(0, 5)).toContain('A');
    expect(calls.slice(0, 5)).toContain('D');
    expect(calls.slice(0, 5)).toContain('independent');
    expect(f.stopped()).toBe(true);
    expectLedgers(f);
  });

  it('runs an early premise alternative without waiting for its rival and discovers the later rival too', () => {
    const calls: string[] = [];
    const spec: RuleSpec = {
      ...graphRule(binding, [], [Y]),
      discovery: {
        kind: 'finite-demands',
        gated: true,
        demands: [
          { binding, shapes: [factShape(R)] },
          { binding, shapes: [factShape(X)] },
        ],
        *propose(view, actual) {
          for (const claim of [R, X])
            if (view.facts.some((entry) => entry.key === factKey(claim))) {
              calls.push(claim === R ? 'early' : 'late');
              yield { binding: actual, premises: [factKey(claim)] };
            }
        },
      },
      *deferredDiscovery(view) {
        calls.push('independent');
        while (view.spend()) {
          /* An unrelated continuation must not starve a ready alternative. */
        }
      },
    };
    const f = fixture([spec], 256, (selected) => {
      if (selected.includes('early')) f.set(X, ['late']);
    });
    f.set(R, ['early']);
    f.agenda.run();
    expect(f.visited.map((entry) => entry.selected)).toEqual([['early'], ['late']]);
    expect(calls.indexOf('late')).toBeLessThan(calls.indexOf('independent'));
    expectLedgers(f);
  });
  it('finishes available descriptor chains before an unrelated independent discovery can spend the budget', () => {
    const next = { ...binding, a: 'C', b: 'B' };
    const calls: string[] = [];
    const spec: RuleSpec = {
      ...graphRule(binding, [], [Y]),
      discovery: {
        kind: 'finite-demands',
        demands: [
          { binding, shapes: [factShape(R)] },
          { binding: next, shapes: [factShape(X)] },
        ],
        *propose(view, actual) {
          const first = stableKey(actual) === stableKey(binding);
          const key = factKey(first ? R : X);
          if (view.facts.some((fact) => fact.key === key)) {
            calls.push(first ? 'first' : 'second');
            yield { binding: actual, premises: [key] };
          }
        },
      },
      *deferredDiscovery(view) {
        calls.push('independent');
        while (view.spend()) {
          /* Charge rejected independent candidates. */
        }
      },
    };
    const f = fixture([spec], 100, (_selected, proposal) => {
      if (stableKey(proposal.binding) === stableKey(binding)) f.set(X, ['x']);
    });
    f.set(R, ['r']);
    f.agenda.run();
    expect(calls.slice(0, 2)).toEqual(['first', 'second']);
    expect(calls.indexOf('independent')).toBeGreaterThan(calls.indexOf('second'));
    expect(f.visited.map((entry) => entry.selected)).toEqual([['r'], ['x']]);
    expect(f.stopped()).toBe(true);
    expectLedgers(f);
  });

  it('rotates independent continuations at every yielded proposal while preserving their captured sessions', () => {
    const calls: string[] = [];
    const firstBinding = { kind: 'area.heron', triangle: ['A', 'B', 'C'] } as const;
    const first: RuleSpec = {
      ...graphRule(firstBinding, [], [Y]),
      discovery: { kind: 'finite-demands', demands: [], *propose() {} },
      *deferredDiscovery(view) {
        for (let at = 0; at < 3; at++) {
          if (!view.spend()) return;
          calls.push(`first-${at}`);
          yield { binding: { ...firstBinding, triangle: [String(at), 'B', 'C'] }, premises: [] };
        }
      },
    };
    const second: RuleSpec = {
      ...graphRule(binding, [], [X]),
      discovery: { kind: 'finite-demands', demands: [], *propose() {} },
      *deferredDiscovery(view) {
        if (!view.spend()) return;
        calls.push('second');
        yield { binding, premises: [] };
      },
    };
    const f = fixture([first, second]);
    f.agenda.run();
    expect(calls).toEqual(['first-0', 'second', 'first-1', 'first-2']);
    expect(f.visited).toHaveLength(4);
    expect(f.agenda.diagnostics().rules.map((rule) => rule.discoveryStarts)).toEqual([1, 1]);
    expectLedgers(f);
  });

  it('isolates finite generations and withdrawal while retaining every producer alternative', () => {
    const second = { ...binding, a: 'C', b: 'B' };
    const calls: string[] = [],
      captures: (readonly string[])[] = [];
    const finite: RuleSpec = {
      ...graphRule(binding, [], [Y]),
      discovery: {
        kind: 'finite-demands',
        demands: [
          { binding, shapes: [factShape(R), factShape(Y)] },
          { binding: second, shapes: [factShape(X)] },
        ],
        *propose(view, actual) {
          const first = stableKey(actual) === stableKey(binding);
          calls.push(first ? 'first' : 'second');
          captures.push(view.facts.map((f) => f.key));
          if (first && view.facts.some((f) => f.key === factKey(Y))) return;
          const key = first ? keys[0] : keys[1];
          if (view.facts.some((f) => f.key === key)) yield { binding: actual, premises: [key] };
        },
      },
      *propose() {
        throw Error('Finite descriptor must be paired with its own proposer');
      },
    };
    const f = fixture([finite]);
    f.set(R, ['r']);
    f.set(X, ['x']);
    f.agenda.run();
    expect(calls).toEqual(['first', 'second']);
    expect(captures).toEqual([[keys[0]], [keys[1]]]);
    f.set(R, ['r', 's']);
    f.set(X, ['x', 'z']);
    f.agenda.run();
    expect(calls).toHaveLength(2);
    f.set(Y, ['y']);
    f.set(R, ['r', 's', 't']);
    f.agenda.run();
    expect(calls).toEqual(['first', 'second', 'first']);
    expect(f.tuples()).not.toContain('t');
    f.set(X, ['x', 'z', 'w']);
    f.agenda.run();
    expect(f.tuples()).toEqual(['r', 'x', 's', 'z', 'w']);
    const diagnostics = f.agenda.diagnostics();
    expect(diagnostics.rules).toHaveLength(1);
    expect(Object.values(diagnostics.proposalWork).reduce((a, b) => a + b, 0)).toBe(f.counters.proposals);
  });

  it('starts a finite job only when all its demanded shapes are present, releasing it when nothing else can run', () => {
    const feeder = { ...binding, a: 'C', b: 'B' };
    const make = (feeds: boolean) => {
      const calls: string[] = [];
      const spec: RuleSpec = {
        ...graphRule(binding, [], [Y]),
        discovery: {
          kind: 'finite-demands',
          gated: true,
          demands: [
            { binding: feeder, shapes: [factShape(R)] },
            { binding, shapes: [factShape(R), factShape(X)] },
          ],
          *propose(view, actual) {
            const isFeeder = stableKey(actual) === stableKey(feeder);
            calls.push(`${isFeeder ? 'feeder' : 'both'}:${view.facts.length}`);
            if (isFeeder) yield { binding: actual, premises: [keys[0]] };
          },
        },
        *propose() {
          throw Error('Finite descriptor must be paired with its own proposer');
        },
      };
      const f = fixture([spec], 8192, () => {
        if (feeds) f.set(X, ['x']);
      });
      f.set(R, ['r']);
      return { f, calls };
    };
    // The conjunctive job starts only after the feeder's product completes its shapes.
    const fed = make(true);
    fed.f.agenda.run();
    expect(fed.calls).toEqual(['feeder:1', 'both:2']);
    // Nothing produces X: the job is released once the queue drains, with only what exists.
    const starved = make(false);
    starved.f.agenda.run();
    expect(starved.calls).toEqual(['feeder:1', 'both:1']);
  });

  it('charges the release of gated jobs and never releases them after the cap is reached', () => {
    const finite: RuleSpec = {
      ...graphRule(binding, [], [Y]),
      discovery: { kind: 'finite-demands', gated: true, demands: [{ binding, shapes: [factShape(R)] }], *propose() {} },
      *propose() {
        throw Error('Finite descriptor must be paired with its own proposer');
      },
    };
    const open = fixture([finite]);
    open.agenda.run();
    const needed = open.counters.proposals;
    expect(needed).toBeGreaterThan(1);
    const starved = fixture([finite], 1);
    starved.agenda.run();
    expect(starved.counters.proposals).toBe(1);
    expect(starved.stopped()).toBe(true);
    expect(starved.counters.expansions).toBe(0);
  });

  it('starts empty-shape finite jobs once and creates no job for no demands', () => {
    let calls = 0;
    const finite: RuleSpec = {
      ...source(),
      discovery: {
        kind: 'finite-demands',
        demands: [{ binding: { kind: 'source.admit', source: 'edge' }, shapes: [] }],
        *propose(view, actual) {
          calls++;
          expect(view.facts).toEqual([]);
          yield { binding: actual, premises: [] };
        },
      },
    };
    const omitted: RuleSpec = {
      ...graphRule(binding, [], [X]),
      discovery: {
        kind: 'finite-demands',
        demands: [],
        *propose() {
          throw Error('No demands');
        },
      },
    };
    const f = fixture([finite, omitted]);
    f.agenda.run();
    f.set(R, ['r']);
    f.agenda.run();
    f.set(R, ['r', 's']);
    f.agenda.run();
    expect(calls).toBe(1);
    expect(f.tuples()).toEqual(['']);
    expect(f.agenda.diagnostics().rules[1].discoveryStarts).toBe(0);
  });

  it('streams a zero-premise proposal before an exhausted iterator tail', () => {
    let tailReached = false;
    const f = fixture(
      [
        rule(function* (view) {
          yield { binding, premises: [] };
          tailReached = true;
          while (view.spend()) {
            /* Paid custom discovery tail. */
          }
        }),
      ],
      40,
    );
    f.agenda.run();
    expect(f.tuples()).toEqual(['']);
    expect(tailReached).toBe(true);
    expect(f.stopped()).toBe(true);
    expect(f.counters).toMatchObject({ proposals: 40, expansions: 1 });
    expect(f.agenda.diagnostics().combinationWork.leaf).toBe(1);
  });

  it('distinguishes initial empty vectors and combines each zero-premise proposal once across generations', () => {
    const f = fixture([
      rule(function* () {
        yield { binding, premises: [] };
      }, null),
    ]);
    f.agenda.run();
    f.set(R, ['r']);
    f.agenda.run();
    // A fresh fact, not a frontier change, restarts a proposer: it reads only its view.
    f.set(X, ['x']);
    f.agenda.run();
    expect(f.tuples()).toEqual(['']);
    expect(f.counters.expansions).toBe(3);
    expect(f.agenda.diagnostics().unchangedVectors).toBe(2);
  });

  describe('legacy rules without discovery metadata', () => {
    const wild = (id: RuleSpec['id'], propose: (view: RuleView) => Iterable<RuleProposal> = function* () {}): RuleSpec => ({
      ...rule(propose, null),
      id,
    });

    const IDS = ['distance.zero', 'incidence.affine', 'metric.pythagoras', 'square.centre', 'source.admit'] as const;
    const [A, B] = ['incidence.affine', 'metric.pythagoras'] as const;

    it('pays one unit for a fact notification whatever the number of rules', () => {
      const cost = (count: number) => {
        const f = fixture(IDS.slice(0, count).map((id) => wild(id)));
        f.agenda.run();
        const before = f.counters.proposals;
        f.set(R, ['r']);
        return f.counters.proposals - before;
      };
      expect(cost(5)).toBe(cost(1));
    });

    it('charges one queue unit per discovery turn, not a second one inside the turn', () => {
      const f = fixture([
        wild(A, function* () {
          for (let size = 1; size <= 3; size++) yield { binding, premises: Array<string>(size).fill(keys[0]) };
        }),
      ]);
      f.set(R, ['r']);
      f.agenda.run();
      const d = f.agenda.diagnostics();
      // Every turn that resumed the generator, including the one that found it done, was queued and charged once.
      expect(d.rules[0].discoveryResumes).toBe(4);
      expect(d.proposalWork.queue).toBe(d.rules[0].discoveryResumes);
    });

    it('starts no discovery for a frontier-only notification', () => {
      const f = fixture([wild(A), wild(B)]);
      f.set(R, ['r']);
      f.agenda.run();
      const starts = f.counters.expansions;
      f.agenda.notify([], keys);
      f.agenda.run();
      expect(f.counters.expansions).toBe(starts);
    });

    it('lets a rule see what an earlier rule admitted in the same pass', () => {
      const bSaw: boolean[] = [];
      const f = fixture(
        [
          // A needs several turns and admits the fact B reads only with its last proposal.
          wild(A, function* (view) {
            if (!view.facts.some((entry) => entry.key === keys[0])) return;
            for (let size = 1; size <= 3; size++) yield { binding, premises: Array<string>(size).fill(keys[0]) };
          }),
          wild(B, function* (view) {
            bSaw.push(view.facts.some((entry) => entry.key === factKey(Y)));
          }),
        ],
        8192,
        (selected) => {
          if (selected.length === 3) f.set(Y, ['y']);
        },
      );
      f.agenda.run();
      f.set(R, ['r']);
      f.agenda.run();
      // A's whole session runs before B's turn, so B starts once after R appeared and already sees A's fact.
      expect(bSaw).toEqual([false, true]);
    });

    it('returns only with every queue empty, and reports a budget stop inside the lane as a stop', () => {
      for (let cap = 0; cap <= 60; cap++) {
        const sawR = { [A]: false, [B]: false };
        const f = fixture(
          ([A, B] as const).map((id) =>
            wild(id, function* (view) {
              sawR[id] = view.facts.some((entry) => entry.key === keys[0]);
            }),
          ),
          cap,
        );
        f.set(R, ['r']);
        f.agenda.run();
        if (!f.stopped()) {
          expect(sawR).toEqual({ [A]: true, [B]: true });
          const spent = f.counters.proposals;
          f.agenda.run();
          expect(f.counters.proposals).toBe(spent);
        }
      }
    });

    it('charges a reconciliation that withdraws nothing one unit', () => {
      const run = (extra: boolean) => {
        const f = fixture([
          wild(A, function* () {
            yield { binding, premises: [keys[0]] };
            yield { binding, premises: [keys[1]] };
            yield { binding, premises: keys };
          }),
        ]);
        f.set(R, ['r']);
        f.agenda.run();
        const before = f.agenda.diagnostics().proposalWork.reconciliation;
        if (extra) f.set(X, ['x']);
        f.agenda.run();
        return f.agenda.diagnostics().proposalWork.reconciliation - before;
      };
      expect(run(true)).toBe(1);
    });
  });

  it('does not rediscover focused evidence-only changes or irrelevant facts', () => {
    const f = fixture([
      rule(
        function* (view) {
          if (keys.every((key) => view.facts.some((entry) => entry.key === key))) yield proposal;
        },
        [factShape(R), factShape(X)],
      ),
    ]);
    f.agenda.run();
    f.set(R, ['r']);
    f.agenda.run();
    f.set(X, ['x']);
    f.agenda.run();
    const count = f.counters.expansions;
    f.set(R, ['r', 'r2']);
    f.set(Y, ['y']);
    f.agenda.run();
    expect(f.counters.expansions).toBe(count);
    expect(f.tuples()).toEqual(['r/x', 'r2/x']);
    expectLedgers(f);
  });

  it('matches eager current-product differences for repeated slots, growth, removal, replacement and re-entry', () => {
    for (const repeated of [false, true]) {
      const p = { binding, premises: repeated ? [keys[0], keys[0]] : keys };
      const f = fixture([
        rule(function* () {
          yield p;
        }),
      ]);
      let previous = new Set<string>();
      const expected: string[] = [];
      for (const [left, right] of [
        [[], ['x']],
        [['r'], ['x']],
        [
          ['r', 's'],
          ['x', 'y'],
        ],
        [['s'], ['y']],
        [
          ['s', 't'],
          ['y', 'z'],
        ],
        [
          ['r', 's'],
          ['x', 'z'],
        ],
        [[], []],
        [['r'], ['x']],
      ]) {
        f.set(R, left);
        f.set(X, right);
        f.agenda.run();
        const current = new Set(left.flatMap((a) => (repeated ? left : right).map((b) => `${a}/${b}`)));
        expected.push(...[...current].filter((tuple) => !previous.has(tuple)));
        previous = current;
      }
      expect([...f.tuples()].sort()).toEqual(expected.sort());
      expect(f.agenda.diagnostics().combinationWork.leaf).toBe(expected.length);
    }
  });

  it('finishes a captured batch after eviction without inventing never-coexisting tuples', () => {
    let changed = false;
    const f = fixture(
      [
        rule(function* () {
          yield proposal;
        }),
      ],
      8192,
      () => {
        if (!changed) {
          changed = true;
          f.set(R, ['s']);
          f.set(X, ['y', 'z']);
        }
      },
    );
    f.set(R, ['r']);
    f.set(X, ['x', 'y']);
    f.agenda.run();
    expect(f.tuples()).toEqual(['r/x', 'r/y', 's/y', 's/z']);
    expect(f.tuples()).not.toContain('r/z');
    expect(f.tuples()).not.toContain('s/x');
  });

  it('withdraws a nonmonotone custom proposal before fresh stale combinations on a fixed event schedule', () => {
    const seen: boolean[] = [];
    const f = fixture([
      rule(function* (view) {
        const present = view.facts.some((entry) => entry.key === factKey(Y));
        seen.push(present);
        if (!present) yield { binding, premises: [keys[0]] };
      }, null),
    ]);
    f.set(R, ['r']);
    f.agenda.run();
    f.set(R, ['r', 's']);
    f.set(Y, ['y']);
    f.agenda.run();
    f.set(R, ['r', 's', 't']);
    f.set(X, ['x']);
    f.agenda.run();
    expect(seen).toEqual([false, true, true]);
    expect(f.tuples()).toEqual(['r']);
  });

  it('continues captured tuples across withdrawal but blocks a newly arrived alternative', () => {
    let first = true;
    const f = fixture(
      [
        rule(function* (view) {
          if (!view.facts.some((entry) => entry.key === factKey(Y))) yield { binding, premises: [keys[0]] };
        }, null),
      ],
      8192,
      () => {
        if (first) {
          first = false;
          f.set(Y, ['y']);
          f.set(R, ['s', 't']);
        }
      },
    );
    f.set(R, ['r', 's']);
    f.agenda.run();
    expect(f.tuples()).toEqual(['r', 's']);
  });

  it('preserves a streamed proposal when an incomplete refresh exhausts its paid tail', () => {
    let generation = 0;
    const f = fixture(
      [
        rule(function* (view) {
          generation++;
          yield { binding, premises: [keys[0]] };
          if (generation > 1)
            while (view.spend()) {
              /* Incomplete generation. */
            }
        }, null),
      ],
      100,
    );
    f.set(R, ['r']);
    f.agenda.run();
    f.set(R, ['r', 's']);
    f.set(X, ['x']);
    f.agenda.run();
    expect(f.tuples()).toEqual(['r', 's']);
    expect(f.stopped()).toBe(true);
  });

  it('does not let a long product monopolize a queued independent source', () => {
    const f = fixture([
      rule(function* () {
        yield proposal;
      }),
      { ...source(), discovery: { kind: 'fact-shapes', shapes: [] } },
    ]);
    f.set(R, ['a', 'b', 'c']);
    f.set(X, ['x', 'y', 'z']);
    f.agenda.run();
    expect(f.visited.findIndex((entry) => entry.proposal.binding.kind === 'source.admit')).toBe(1);
    expect(f.agenda.diagnostics().combinationWork.leaf).toBe(10);
  });

  it('records a trailing empty slot without walking its exponential prefix or starving a source', () => {
    const p = { binding, premises: [...Array<string>(9).fill(keys[0]), keys[1]] };
    const f = fixture(
      [
        rule(function* () {
          yield p;
        }),
        { ...source(), discovery: { kind: 'fact-shapes', shapes: [] } },
      ],
      200,
    );
    f.set(R, ['a', 'b', 'c']);
    f.agenda.run();
    expect(f.stopped()).toBe(false);
    expect(f.visited.map((entry) => entry.proposal.binding.kind)).toEqual(['source.admit']);
    expect(f.agenda.diagnostics().combinationWork.leaf).toBe(1);
  });

  it('skips a changed-vector subproduct with an empty retained prefix factor', () => {
    const run = (replaceLast: boolean) => {
      const p = { binding, premises: [keys[0], keys[0], keys[0], keys[1], factKey(Y)] };
      const f = fixture([
        rule(function* () {
          yield p;
        }),
      ]);
      f.set(R, ['a', 'b', 'c']);
      f.set(X, ['x']);
      f.set(Y, ['y']);
      f.agenda.run();
      const before = f.counters.combinations;
      f.set(X, ['new-x']);
      if (replaceLast) f.set(Y, ['new-y']);
      f.agenda.run();
      expect(f.stopped()).toBe(false);
      expect(f.agenda.diagnostics().combinationWork.leaf).toBe(54);
      expect(f.visited.slice(27).every(({ selected }) => selected[3] === 'new-x' && selected[4] === (replaceLast ? 'new-y' : 'y'))).toBe(
        true,
      );
      return f.counters.combinations - before;
    };
    // Replacing the last factor adds a linear factor check, not another 3^3 prefix walk.
    expect(run(true) - run(false)).toBeLessThan(20);
  });

  it('charges every executed operation without exceeding a cap at any interruption boundary', () => {
    for (let cap = 0; cap <= 70; cap++) {
      const f = fixture(
        [
          rule(function* () {
            yield proposal;
          }),
        ],
        cap,
      );
      f.set(R, ['a', 'b']);
      f.set(X, ['x', 'y']);
      f.agenda.run();
      expect(f.counters.proposals).toBeLessThanOrEqual(cap);
      expect(f.counters.combinations).toBeLessThanOrEqual(cap);
      expect(f.agenda.diagnostics().combinationWork.leaf).toBe(f.visited.length);
      expectLedgers(f);
      if (!f.stopped()) expect(f.tuples()).toEqual(['a/x', 'a/y', 'b/x', 'b/y']);
    }
  });
});

it('preserves all producer identities and replacement tuples across independent jobs', () => {
  const other = { ...binding, a: 'C', b: 'B' };
  const spec = rule(
    function* () {
      yield { binding, premises: [keys[0]] };
      yield { binding: other, premises: [keys[0]] };
    },
    [factShape(R)],
  );
  const f = fixture([spec]);
  f.set(R, ['producer-a', 'producer-b']);
  f.agenda.run();
  expect(f.tuples().sort()).toEqual(['producer-a', 'producer-a', 'producer-b', 'producer-b']);
  for (let revision = 0; revision < 4; revision++) {
    f.set(R, ['producer-a', `replacement-${revision}`]);
    f.agenda.run();
  }
  expect(f.tuples().filter((tuple) => tuple === 'producer-a')).toHaveLength(2);
  for (let revision = 0; revision < 4; revision++)
    expect(f.tuples().filter((tuple) => tuple === `replacement-${revision}`)).toHaveLength(2);
  expect(f.tuples()).toHaveLength(12);
  expectLedgers(f);
});

describe('independent lanes that declare their reads', () => {
  const perpendicular: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
  const lane = (reads: RuleSpec['deferredReads'], seen: string[][]): RuleSpec => ({
    ...graphRule(binding, [], [Y]),
    discovery: { kind: 'finite-demands', demands: [], *propose() {} },
    deferredReads: reads,
    *deferredDiscovery(view) {
      if (!view.spend()) return;
      seen.push(view.facts.map((entry) => entry.claim.kind));
      yield { binding, premises: [] };
    },
  });
  const starts = (f: ReturnType<typeof fixture>) => f.agenda.diagnostics().rules[0].discoveryStarts;

  it('restarts only for a new fact of a declared kind, handing the lane just those kinds', () => {
    const seen: string[][] = [];
    const f = fixture([lane({ kinds: ['orthogonal-directions'] }, seen)]);
    f.agenda.run();
    expect(starts(f)).toBe(1);
    f.set(R, ['r']);
    f.agenda.run();
    expect(starts(f)).toBe(1);
    f.set(perpendicular, ['p']);
    f.agenda.run();
    expect(starts(f)).toBe(2);
    expect(seen).toEqual([[], ['orthogonal-directions']]);
    f.set(X, ['x']);
    f.agenda.run();
    expect(starts(f)).toBe(2);
    expectLedgers(f);
  });

  it('runs a snapshot-only lane once and ignores a fact its acceptance test refuses', () => {
    const none = fixture([lane({ kinds: [] }, [])]);
    none.agenda.run();
    none.set(R, ['r']);
    none.set(perpendicular, ['p']);
    none.agenda.run();
    expect(starts(none)).toBe(1);
    const refusing = fixture([
      lane({ kinds: ['length-sq'], accepts: (claim) => claim.kind === 'length-sq' && claim.segment[1] === 'C' }, []),
    ]);
    refusing.agenda.run();
    refusing.set(R, ['r']);
    refusing.agenda.run();
    expect(starts(refusing)).toBe(1);
    refusing.set(X, ['x']);
    refusing.agenda.run();
    expect(starts(refusing)).toBe(2);
  });

  it('serves a lane that found nothing after the lanes that yield, once both are woken again', () => {
    const order: string[] = [];
    const named = (id: RuleSpec['id'], yields: boolean): RuleSpec => ({
      ...graphRule(binding, [], [Y]),
      id,
      discovery: { kind: 'finite-demands', demands: [], *propose() {} },
      deferredReads: { kinds: ['length-sq'] },
      *deferredDiscovery(view) {
        if (!view.spend()) return;
        order.push(id);
        if (yields) yield { binding: { ...binding, at: id }, premises: [] };
      },
    });
    const f = fixture([named('angle.cosine', false), named('metric.pythagoras', true)]);
    f.agenda.run();
    order.length = 0;
    f.set(R, ['r']);
    f.agenda.run();
    expect(order).toEqual(['metric.pythagoras', 'angle.cosine']);
  });
});
