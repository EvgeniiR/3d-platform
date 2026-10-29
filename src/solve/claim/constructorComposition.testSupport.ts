/** Original-rule programs over an admitted native cube; no test checker supplies constructor authority. */
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { application } from './core.testSupport';
import { freezeConstructorCatalogue } from './constructorCatalogue';
import { auxiliaryId, factKey, freezeSnapshot } from './identity';
import type { Application, Claim, EvidenceRef, PointDefinition, PointRecord, ProofSnapshot, RuleBinding, RuleRegistry } from './types';

export function constructorSnapshot(
  definitions: readonly PointDefinition[],
  records: Readonly<Record<string, PointRecord>> = {},
): ProofSnapshot {
  const base = createFigureSnapshot(templateScene('cube', { a: '3/2' }), [], { base: { triple: ['A', 'B', 'C'] } }, {});
  if (!base) throw Error('Native cube source refused');
  const auxiliaries = Object.fromEntries(
    definitions.map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }]),
  );
  Object.assign(auxiliaries, records);
  const catalogue = freezeConstructorCatalogue(base, auxiliaries, []);
  if (!catalogue.ok) throw Error(`Constructor catalogue refused: ${catalogue.reason}`);
  const { id: _id, ...source } = base;
  return freezeSnapshot({ ...source, points: { ...base.points, ...auxiliaries }, constructors: catalogue.catalogue });
}

export function checkedConstructorProgram(snapshot: ProofSnapshot, rules: RuleRegistry) {
  const applications: Application[] = [];
  const add = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const rule = rules.find((rule) => rule.id === binding.kind);
    const claims = premises.map((ref) => {
      const claim = applications.find((app) => app.id === ref.app)?.outputs[ref.output];
      if (!claim || factKey(claim) !== ref.fact) throw Error('Missing concrete fixture premise');
      return claim;
    });
    const checked = rule?.check(snapshot, binding, claims);
    if (!checked) throw Error(`Original checker refused ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    applications.push(app);
    return app;
  };
  const port = (app: Application, claim: Claim): EvidenceRef => {
    const output = app.outputs.findIndex((actual) => factKey(actual) === factKey(claim));
    if (output < 0) throw Error('Original output bundle lacks requested fact');
    return { app: app.id, output, fact: factKey(app.outputs[output]) };
  };
  return { applications, add, port };
}
