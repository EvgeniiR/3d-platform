/** Independent integration checks distinguish stated volume from recovered metric data. */
import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq } from '../math/rad';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { freezeSnapshot } from './claim/identity';
import type { ProofSnapshot } from './claim/types';
import { replay } from './claim/replay';
import { INVERSE_VOLUME_RULES } from './inverseVolume/rules';
import { INVERSE_VOLUME_AUTHORITY } from './inverseVolume/source';
import { inverseVolumeGoalPolicy, solveInverseVolume } from './inverseVolume/solve';

const refreeze = (snapshot: ProofSnapshot) => {
  const { id, ...content } = snapshot;
  expect(id).toBeTruthy();
  return freezeSnapshot(content);
};

describe('independent inverse-volume provenance boundary', () => {
  it('requires the original volume producer and rejects injecting the recovered edge as a source', () => {
    const scene = templateScene('cube', { volumeUnknown: 'a', volume: '27' });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'B'] } }),
      method: 'synthetic' as const,
    };
    const out = solveInverseVolume(input);
    expect(out.status).toBe('proved');
    if (out.status !== 'proved') throw Error(out.status);
    expect(INVERSE_VOLUME_AUTHORITY.validate(refreeze(structuredClone(out.snapshot)))).toBe(true);
    const given = out.snapshot.sources.volume.claim;
    expect(given.kind).toBe('polyhedron-volume-sq');
    if (given.kind !== 'polyhedron-volume-sq') throw Error('Missing literal volume');
    expect(radEq(given.value, parseExact('729'))).toBe(true);
    expect(Object.values(out.snapshot.sources).some((source) => source.claim.kind === 'length-sq')).toBe(false);
    expect(radEq(out.value, parseExact('9'))).toBe(true);
    const policy = inverseVolumeGoalPolicy(out.snapshot),
      options = { context: out.proof.context, goalPolicy: policy },
      volumeProducer = out.proof.applications.find(
        (app) => app.binding.kind === 'inverse.volume-source' && app.binding.source === 'volume',
      )!;
    expect(volumeProducer).toBeTruthy();
    const withoutVolume = { ...out.store };
    delete withoutVolume[volumeProducer.id];
    expect(replay(out.snapshot, out.candidate, withoutVolume, INVERSE_VOLUME_RULES, undefined, INVERSE_VOLUME_AUTHORITY, options).ok).toBe(
      false,
    );
    const injected = {
      ...structuredClone(out.snapshot),
      sources: {
        ...out.snapshot.sources,
        recovered: {
          claim: { kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: parseExact('9') },
          origin: { kind: 'template' as const, clause: 'forged recovered dimension' },
        },
      },
    };
    expect(INVERSE_VOLUME_AUTHORITY.validate(refreeze(injected))).toBe(false);
    const changedGiven = {
      ...structuredClone(out.snapshot),
      sources: { ...out.snapshot.sources, volume: { ...out.snapshot.sources.volume, claim: { ...given, value: parseExact('1') } } },
    };
    expect(INVERSE_VOLUME_AUTHORITY.validate(refreeze(changedGiven))).toBe(false);
    const root = out.proof.applications.find((app) => app.id === out.proof.root.app)!;
    expect(root.rule).toBe('inverse.volume-length');
    const forgedRoot = {
      ...out.proof,
      applications: out.proof.applications.map((app) => (app.id === root.id ? { ...app, rule: 'inverse.volume-source' as const } : app)),
    };
    expect(policy.accept(out.snapshot, forgedRoot)).toBe(false);
  });
});
