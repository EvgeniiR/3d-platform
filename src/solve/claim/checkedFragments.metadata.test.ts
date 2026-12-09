/** Display hints do not change a checked construction's identity or override an authored label. */
import { describe, expect, it } from 'vitest';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { compatibleFragmentSnapshot, createCheckedFragmentScope } from './checkedFragments.testSupport';
import { application, fixtureAuthority, ref, world } from './core.testSupport';
import { auxiliaryId, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import type { PointRecord, ProofSnapshot } from './types';

const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' },
  point = auxiliaryId(definition);
const binding = { kind: 'construction.midpoint' as const, point, a: 'A', b: 'C' };
function fixture(preferredName: string, displayOrder?: readonly [string, string, string]): ProofSnapshot {
  const { id: _id, ...source } = world();
  return freezeSnapshot({
    ...source,
    points: { ...source.points, [point]: { origin: 'auxiliary', definition, preferredName } },
    planes: { base: { triple: ['A', 'B', 'C'], ...(displayOrder ? { displayOrder } : {}) } },
  });
}
function data(snapshot: ProofSnapshot) {
  const checked = constructionMidpoint.check(snapshot, binding, []);
  if (!checked) throw Error('Original midpoint checker refused');
  const app = application(snapshot, binding, [], checked.outputs, checked.introduces);
  return { snapshot, context, outputs: [ref(app)], applications: [app] };
}
function changed(snapshot: ProofSnapshot, points: ProofSnapshot['points'], planes = snapshot.planes) {
  const { id: _id, ...source } = snapshot;
  return freezeSnapshot({ ...source, points, planes });
}

describe('checked fragment mathematical and presentation metadata', () => {
  it('unifies identical auxiliary definitions with different hints and plane spelling orders, retaining recipient metadata', () => {
    const recipient = fixture('O', ['A', 'B', 'C']),
      donor = fixture('M', ['C', 'A', 'B']);
    expect(recipient.id).not.toBe(donor.id);
    expect(compatibleFragmentSnapshot(recipient, donor)).toBe(true);
    const scope = createCheckedFragmentScope({ snapshot: recipient, context, rules: [constructionMidpoint], authority: fixtureAuthority });
    const accepted = scope.check(data(donor));
    expect(accepted.ok, accepted.ok ? '' : accepted.error).toBe(true);
    if (!accepted.ok) return;
    const view = scope.inspect(accepted.fragment);
    expect(view.snapshot).toBe(recipient);
    expect(view.snapshot.points[point].preferredName).toBe('O');
    expect(view.snapshot.planes.base).toEqual(recipient.planes.base);
    expect(view.outputs[0].ref.app).not.toBe(data(donor).outputs[0].app);
    expect(view.constructions).toMatchObject([{ point, definition }]);
  });

  it('keeps exact definitions, origins, authored labels and plane definitions strict', () => {
    const recipient = fixture('O'),
      scope = createCheckedFragmentScope({ snapshot: recipient, context, rules: [constructionMidpoint], authority: fixtureAuthority });
    const changedDefinition = changed(recipient, {
      ...recipient.points,
      [point]: { ...recipient.points[point], definition: { kind: 'midpoint', a: 'A', b: 'B' } },
    });
    const changedOrigin = changed(recipient, { ...recipient.points, [point]: { ...recipient.points[point], origin: 'given' } });
    const changedGivenName = changed(recipient, { ...recipient.points, A: { ...recipient.points.A, name: 'Renamed A' } });
    for (const other of [changedDefinition, changedOrigin, changedGivenName]) {
      expect(compatibleFragmentSnapshot(recipient, other)).toBe(false);
      expect(scope.check({ ...data(recipient), snapshot: other }).ok).toBe(false);
    }
    const named = changed(recipient, { ...recipient.points, [point]: { ...recipient.points[point], name: 'Authored O' } });
    const renamed = changed(named, { ...named.points, [point]: { ...named.points[point], name: 'Authored M' } });
    expect(compatibleFragmentSnapshot(named, renamed)).toBe(false);
    const namedScope = createCheckedFragmentScope({ snapshot: named, context, rules: [constructionMidpoint], authority: fixtureAuthority });
    expect(namedScope.check(data(renamed))).toMatchObject({ ok: false, error: 'Conflicting fragment point definition' });
    const reorderedTriple = changed(recipient, recipient.points, { base: { triple: ['A', 'C', 'B'] } });
    const equivalentCarrier = changed(recipient, recipient.points, { base: { triple: ['A', 'B', point] } });
    const invalidDisplay = changed(recipient, recipient.points, { base: { triple: ['A', 'B', 'C'], displayOrder: ['A', 'B', 'D'] } });
    for (const other of [reorderedTriple, equivalentCarrier, invalidDisplay]) {
      expect(compatibleFragmentSnapshot(recipient, other)).toBe(false);
      expect(scope.check(data(other))).toMatchObject({ ok: false, error: 'Conflicting fragment plane definition' });
    }
    const malformedHint = changed(recipient, {
      ...recipient.points,
      [point]: { ...recipient.points[point], preferredName: 42 } as unknown as PointRecord,
    });
    expect(compatibleFragmentSnapshot(recipient, malformedHint)).toBe(false);
  });
});
