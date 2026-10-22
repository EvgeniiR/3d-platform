import { expect, it } from 'vitest';
import { q, world } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { fixtureAuthority } from '../claim/core.testSupport';
import type { PointRecord } from '../claim/types';
import { freezeConstructorCatalogue } from './constructorCatalogue';
const record = (a: string, b: string, t = '1/2'): PointRecord => ({ origin: 'auxiliary', definition: { kind: 'division', a, b, t: q(t) } });
it('seals a finite exact catalogue; equal coordinates do not merge definitions or constructor contexts', () => {
  const first = freezeConstructorCatalogue(world(), { P: record('A', 'B') }, []);
  const second = freezeConstructorCatalogue(world(), { P: record('A', 'B', '1/3') }, []);
  expect(first.ok && second.ok).toBe(true);
  if (!first.ok || !second.ok) return;
  expect(Object.isFrozen(first.catalogue.entries)).toBe(true);
  const a = freezeSnapshot({ ...world(), points: { ...world().points, P: record('A', 'B') }, constructors: first.catalogue });
  const b = freezeSnapshot({ ...a, constructors: { ...first.catalogue, limits: { ...first.catalogue.limits, depth: 7 } } });
  expect(a.id).not.toBe(b.id);
  const workspace = createInferenceWorkspace(a, PILOT_PROOF_CONTEXT, [], fixtureAuthority);
  expect(workspace.matches(b, PILOT_PROOF_CONTEXT, [], fixtureAuthority)).toBe(false);
});
it('bounds auxiliary count, ancestry depth and examined definitions independently across a range', () => {
  for (let count = 1; count <= 12; count++) {
    const entries: Record<string, PointRecord> = {};
    for (let at = 0; at < count; at++) entries['P' + at] = record(at ? 'P' + (at - 1) : 'A', 'B');
    for (const bound of [0, 1, 3, 8, 12]) {
      const countLimited = freezeConstructorCatalogue(world(), entries, [], { auxiliaries: bound, depth: 20, enumeration: 20 });
      expect(countLimited.ok).toBe(count <= bound);
      const depthLimited = freezeConstructorCatalogue(world(), entries, [], { auxiliaries: 20, depth: bound, enumeration: 20 });
      expect(depthLimited.ok).toBe(count <= bound);
      const workLimited = freezeConstructorCatalogue(world(), entries, [], { auxiliaries: 20, depth: 20, enumeration: bound });
      expect(workLimited.ok).toBe(count <= bound);
      expect(workLimited.examined).toBeLessThanOrEqual(bound);
    }
  }
});
it('keeps corner admission separate from the auxiliary allowance and rejects unaudited definitions', () => {
  expect(
    freezeConstructorCatalogue(world(), { P: record('A', 'B') }, [{ point: 'P', edge: ['A', 'B'] }], {
      auxiliaries: 0,
      depth: 1,
      enumeration: 1,
    }).ok,
  ).toBe(true);
  for (const [entries, reason] of [
    [{ P: record('missing', 'A') }, 'missing-parent'],
    [{ P: record('Q', 'A'), Q: record('P', 'B') }, 'cycle'],
    [{ P: record('A', 'B', 'sqrt(2)') }, 'unsupported-definition'],
    [{ P: { ...world().points.A, origin: 'auxiliary' } }, 'unsupported-definition'],
  ] as const)
    expect(freezeConstructorCatalogue(world(), entries, [])).toMatchObject({ ok: false, reason });
});
