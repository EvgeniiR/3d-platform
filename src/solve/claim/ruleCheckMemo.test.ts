import { describe, expect, it, vi } from 'vitest';
import { q, R, source, world } from './core.testSupport';
import { freezeSnapshot, immutable } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { createRuleCheckMemo } from './ruleCheckMemo';
import type { RuleBinding } from './types';

const binding: RuleBinding = { kind: 'source.admit', source: 'edge' };
describe('bounded pure rule-check memo', () => {
  it('reuses exact checks across equivalent snapshots and stores rejected hypotheses too', () => {
    const rule = { ...source(), check: vi.fn(source().check) };
    const memo = createRuleCheckMemo([rule], context);
    const accepted = memo.check(world(), context, rule, binding, []);
    expect(memo.check(world(), context, rule, binding, [])).toBe(accepted);
    expect(Object.isFrozen(accepted)).toBe(true);
    expect(memo.check(world(), context, rule, binding, [R])).toBeNull();
    expect(memo.check(world(), context, rule, binding, [R])).toBeNull();
    expect(rule.check).toHaveBeenCalledTimes(2);
    expect(memo.statistics()).toMatchObject({ hits: 2, misses: 2 });
  });

  it('invalidates source, context, registry checks and revisions instead of trusting snapshot IDs or rule names', () => {
    const rule = { ...source(), check: vi.fn(source().check) };
    const memo = createRuleCheckMemo([rule], context);
    const snapshot = world();
    memo.check(snapshot, context, rule, binding, []);
    // Deliberately retain the old id: complete source content must still distinguish the key.
    const changed = immutable({
      ...snapshot,
      sources: {
        ...snapshot.sources,
        edge: { ...snapshot.sources.edge, claim: { kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: q('2') } },
      },
    });
    memo.check(changed, context, rule, binding, []);
    memo.check(snapshot, { ...context, method: 'traces' }, rule, binding, []);
    memo.check(snapshot, { ...context, curriculum: { provenance: 'explicit', chapters: ['foundations'] } }, rule, binding, []);
    const replacement = { ...rule, check: vi.fn(() => null) };
    expect(memo.check(snapshot, context, replacement, binding, [])).toBeNull();
    expect(replacement.check).toHaveBeenCalledOnce();
    memo.check(snapshot, context, { ...rule, revision: 2 as 1 }, binding, []);
    memo.check(snapshot, context, rule, { kind: 'source.admit', source: 'missing' }, []);
    expect(rule.check).toHaveBeenCalledTimes(6);
    expect(memo.statistics().hits).toBe(0);
  });

  it('bounds entries and retained bytes over source and binding ranges; eviction changes only recomputation', () => {
    const rule = { ...source(), check: vi.fn(source().check) };
    const memo = createRuleCheckMemo([rule], context, 2, 8192);
    for (let i = 0; i < 80; i++) {
      const snapshot = freezeSnapshot({ ...world(), reservedNames: [String(i)] });
      const b: RuleBinding = { kind: 'source.admit', source: String(i) };
      expect(memo.check(snapshot, context, rule, b, [])).toEqual(rule.check(snapshot, b, []));
      expect(memo.statistics().retained).toBeLessThanOrEqual(2);
      expect(memo.statistics().retainedBytes).toBeLessThanOrEqual(8192);
    }
    expect(memo.statistics().evictions).toBeGreaterThan(0);
    const disabled = createRuleCheckMemo([rule], context, 0);
    disabled.check(world(), context, rule, binding, []);
    disabled.check(world(), context, rule, binding, []);
    expect(disabled.statistics()).toMatchObject({ hits: 0, misses: 2, retained: 0, retainedBytes: 0 });
  });
});
