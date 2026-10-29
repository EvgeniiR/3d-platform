/** Shared original application checks. These pure checks issue no proof, source or ownership capability. */
import { applicationId, auxiliaryId, canonicalLine, factKey, stableKey } from './identity';
import type { Application, Claim, ProofSnapshot, RuleSpec } from './types';

export function checkApplicationHeader(snapshot: ProofSnapshot, app: Application, rule: RuleSpec | undefined): asserts rule is RuleSpec {
  if (!rule || app.binding.kind !== rule.id || app.revision !== rule.revision) throw new Error('Unknown or mismatched rule');
  if (app.snapshot !== snapshot.id) throw new Error('Stale application snapshot');
}

export function checkApplicationIdentity(app: Application): void {
  const { id: appId, ...payload } = app;
  if (applicationId(payload) !== appId) throw new Error('Tampered application identity');
}

export function checkOriginalRuleBundle(snapshot: ProofSnapshot, app: Application, rule: RuleSpec, premises: readonly Claim[]): void {
  const checked = rule.check(snapshot, app.binding, premises);
  if (!checked || stableKey(checked) !== stableKey({ outputs: app.outputs, introduces: app.introduces }))
    throw new Error('Rule hypotheses or outputs do not replay');
}

export function checkSourceApplication(snapshot: ProofSnapshot, app: Application): void {
  if (app.rule === 'source.admit') {
    const binding = app.binding;
    if (
      binding.kind !== 'source.admit' ||
      app.premises.length ||
      app.introduces.length ||
      app.outputs.length !== 1 ||
      factKey(snapshot.sources[binding.source].claim) !== factKey(app.outputs[0])
    )
      throw new Error('Invalid source admission');
  }
}

export function checkedConclusionKeys(app: Application): readonly string[] {
  const ownKeys = app.outputs.map(factKey);
  if (!ownKeys.length || new Set(ownKeys).size !== ownKeys.length) throw new Error('Empty or duplicate rule outputs');
  return ownKeys;
}

export function introductionMatches(snapshot: ProofSnapshot, app: Application, point: string): boolean {
  const record = snapshot.points[point];
  if (!record || record.origin !== 'auxiliary') return false;
  const definition = record.definition,
    binding = app.binding;
  if (binding.kind === 'construction.foot-plane' && binding.foot === point && definition.kind === 'foot-plane') {
    const carrier = snapshot.planes[binding.plane];
    return (
      !!carrier &&
      'triple' in carrier &&
      auxiliaryId(definition) === auxiliaryId({ kind: 'foot-plane', point: binding.point, plane: carrier.triple })
    );
  }
  if (binding.kind === 'angle.line-plane-distance' && binding.foot === point && definition.kind === 'foot-plane') {
    const carrier = snapshot.planes[binding.plane];
    return (
      !!carrier &&
      'triple' in carrier &&
      definition.point === binding.far &&
      auxiliaryId(definition) === auxiliaryId({ kind: 'foot-plane', point: binding.far, plane: carrier.triple })
    );
  }
  if (
    binding.kind === 'construction.parallel-plane-intersection' &&
    binding.point === point &&
    definition.kind === 'parallel-plane-intersection'
  ) {
    const record = snapshot.planes[binding.plane];
    return (
      !!record &&
      'triple' in record &&
      auxiliaryId(definition) ===
        auxiliaryId({ kind: 'parallel-plane-intersection', through: binding.through, direction: binding.direction, plane: record.triple })
    );
  }
  if (binding.kind === 'construction.line-intersection' && binding.point === point && definition.kind === 'line-intersection')
    return auxiliaryId(definition) === auxiliaryId({ kind: 'line-intersection', first: binding.first, second: binding.second });
  if (binding.kind === 'construction.parallel-intersection' && binding.point === point && definition.kind === 'parallel-intersection')
    return (
      auxiliaryId(definition) ===
      auxiliaryId({ kind: 'parallel-intersection', through: binding.through, direction: binding.direction, carrier: binding.carrier })
    );
  if (binding.kind === 'construction.translation' && binding.point === point && definition.kind === 'translation')
    return definition.origin === binding.origin && definition.from === binding.from && definition.to === binding.to;
  if (binding.kind === 'construction.division' && binding.point === point && definition.kind === 'division')
    return factKey({ ...definition, point }) === factKey({ ...binding, kind: 'division' });
  if (binding.kind === 'construction.midpoint' && binding.point === point && definition.kind === 'midpoint')
    return stableKey(canonicalLine([definition.a, definition.b])) === stableKey(canonicalLine([binding.a, binding.b]));
  return (
    binding.kind === 'construction.foot-line' &&
    binding.foot === point &&
    definition.kind === 'foot-line' &&
    definition.point === binding.point &&
    stableKey(canonicalLine(definition.line)) === stableKey(canonicalLine(binding.line))
  );
}
