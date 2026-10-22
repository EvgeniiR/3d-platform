import { expect, it } from 'vitest';
import { freezeSnapshot } from '../claim/identity';
import { fixed, graphRule } from '../claim/core.testSupport';
import type { Claim, RuleBinding } from '../claim/types';
import { fragmentFixture } from './dihedralRealization.testSupport';

it('draws both segments consumed by qualitative comparison and angle-exclusion conclusions', () => {
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 1, 0), D: fixed(2, 2, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding: RuleBinding = { kind: 'relation.scaled-lengths-unequal', first: ['A', 'B'], second: ['C', 'D'], reference: ['A', 'B'] };
  for (const kind of ['unequal-length', 'length-less', 'not-orthogonal-directions'] as const) {
    const claim: Claim = { kind, first: ['A', 'B'], second: ['C', 'D'] };
    // Truthful test-only output isolates cue ownership from theorem search; the rule
    // hypotheses themselves have independent kernel tests.
    const fixture = fragmentFixture(snapshot, [], binding, graphRule(binding, [], [claim], 0, 'step'));
    const cues = fixture.math.semanticCues(fixture.root, fixture.context.block);
    expect(cues.segments).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ]);
  }
});
