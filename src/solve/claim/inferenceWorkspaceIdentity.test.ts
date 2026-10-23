import { describe, expect, it } from 'vitest';
import { fixtureAuthority, source, world } from './core.testSupport';
import { createInferenceWorkspace, isOwnedInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT } from './policy';

describe('canonical inference producer identity', () => {
  it('authenticates genuine factory forks and rejects own descriptors/prototype impostors without calling getters', () => {
    const workspace = createInferenceWorkspace(world(), PILOT_PROOF_CONTEXT, [source()], fixtureAuthority);
    expect(isOwnedInferenceWorkspace(workspace)).toBe(true);
    expect(isOwnedInferenceWorkspace(workspace.fork())).toBe(true);
    expect(isOwnedInferenceWorkspace({ ...workspace, matches: () => true })).toBe(false);
    let reads = 0;
    Object.defineProperty(workspace, 'authorized', {
      get: () => {
        reads++;
        return true;
      },
    });
    expect(isOwnedInferenceWorkspace(workspace)).toBe(false);
    expect(reads).toBe(0);
    const foreign = createInferenceWorkspace(world(), PILOT_PROOF_CONTEXT, [source()], fixtureAuthority);
    Object.setPrototypeOf(foreign, {});
    expect(isOwnedInferenceWorkspace(foreign)).toBe(false);
  });

  it('retains issuance-time nested metadata even when the shallow frozen rule shares a mutable nested object', () => {
    const shapes = ['length-sq'];
    const rule = Object.freeze({ ...source(), discovery: { kind: 'fact-shapes' as const, shapes } });
    const workspace = createInferenceWorkspace(world(), PILOT_PROOF_CONTEXT, [rule], fixtureAuthority);
    expect(isOwnedInferenceWorkspace(workspace)).toBe(true);
    shapes.push('distance-sq');
    expect(isOwnedInferenceWorkspace(workspace)).toBe(false);
    expect(isOwnedInferenceWorkspace(workspace.fork())).toBe(false);
  });
});
