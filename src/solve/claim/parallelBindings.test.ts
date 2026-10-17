import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, graphRule, R, world } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import type { RuleBinding } from './types';

type ParallelBinding = Extract<RuleBinding, { kind: 'regular.parallel-chords' | 'parallel.transitive' }>;
const bindings: readonly ParallelBinding[] = [
  { kind: 'regular.parallel-chords', cycle: ['A', 'B', 'C', 'D'], first: ['B', 'A'], second: ['C', 'D'] },
  { kind: 'parallel.transitive', first: ['B', 'A'], via: ['A', 'C'], second: ['D', 'C'] },
];
const original = world();
const snapshot = freezeSnapshot({
  ...original,
  points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
});
function check(binding: ParallelBinding) {
  // Injected rules isolate core ancestry checks; these are not mathematical theorem fixtures.
  const app = application(snapshot, binding, [], [R]);
  const graph = candidate([app]);
  return replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [R])], {}, fixtureAuthority, {
    context: PILOT_PROOF_CONTEXT,
  });
}

describe('parallel property binding contracts', () => {
  it('requires ancestry for every cycle vertex and every carrier endpoint, including the intermediate carrier', () => {
    for (const binding of bindings) {
      expect(check(binding).ok).toBe(true);
      for (const [key, value] of Object.entries(binding)) {
        if (key === 'kind') continue;
        const points = value as readonly string[];
        for (let i = 0; i < points.length; i++) {
          const changed = points.map((point, j) => (i === j ? 'H' : point));
          expect(check({ ...binding, [key]: changed } as ParallelBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
        }
      }
    }
  });

  it('retains raw endpoint, cycle and intermediate carrier roles in application identity', () => {
    for (const binding of bindings) {
      const variants: ParallelBinding[] = [
        { ...binding, first: [binding.first[1], binding.first[0]] },
        { ...binding, first: binding.second, second: binding.first },
        binding.kind === 'regular.parallel-chords'
          ? { ...binding, cycle: ['B', 'C', 'D', 'A'] }
          : { ...binding, first: binding.via, via: binding.first },
      ];
      for (const changed of variants)
        expect(application(snapshot, binding, [], [R]).id).not.toBe(application(snapshot, changed, [], [R]).id);
    }
  });
});
