import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { incidenceDefinition, makeRule } from '../rules/pilotIncidence';
import { applicationId } from './identity';
import { candidate } from './core.testSupport';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replayOrdinaryAcyclicProgram } from './replay';
import { MAX_RULE_REVISION } from './ruleRevision';

const versioned = (revision?: number) =>
  makeRule({
    id: 'incidence.definition',
    revision,
    cost: incidenceDefinition.cost,
    family: incidenceDefinition.family,
    chapter: incidenceDefinition.chapter,
    *bindings() {},
    hypotheses: () => [],
    conclude: (snapshot, binding) => incidenceDefinition.check(snapshot, binding, []),
  });
it('replays only the registered positive original rule revision', () => {
  const rule = versioned(2),
    snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), ['C', 'D'], {}, {})!;
  const binding = { kind: 'incidence.definition' as const, point: 'C', carrier: { kind: 'line' as const, line: ['C', 'D'] as const } };
  const checked = rule.check(snapshot, binding, [])!;
  const payload = { snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises: [], ...checked };
  const app = { ...payload, id: applicationId(payload) },
    proof = candidate([app]);
  expect(
    replayOrdinaryAcyclicProgram(snapshot, proof.candidate, proof.store, [rule], undefined, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
    }).ok,
  ).toBe(true);
  expect(
    replayOrdinaryAcyclicProgram(snapshot, proof.candidate, proof.store, [versioned(1)], undefined, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
    }).ok,
  ).toBe(false);
  expect(versioned().revision).toBe(1);
  expect(versioned(MAX_RULE_REVISION).revision).toBe(MAX_RULE_REVISION);
  for (const invalid of [0, -1, 1.5, Number.NaN, Infinity, MAX_RULE_REVISION + 1])
    expect(() => versioned(invalid)).toThrow('Invalid original rule revision');
});
