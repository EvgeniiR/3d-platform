import { expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { CLASSIFICATION_REGISTRY, classificationAuthority, prepareClassificationSource, solveClassification } from './solve';
import { replay } from '../claim/replay';
import { solve } from '../solvers';

const input = () => ({
  ...libraryInput(findLibraryTask('supplement1-cube-polyhedron-kind-face-centres')!).input,
  method: 'synthetic' as const,
});

it('admits only source definitions and derives classification through registered open criteria without requested-binding proposers', () => {
  const prepared = prepareClassificationSource(input());
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(Object.values(prepared.source.points).every((record) => record.origin === 'given')).toBe(true);
  expect(prepared.configuration).not.toHaveProperty('centre');
  const rules = CLASSIFICATION_REGISTRY.map((rule) => ({ ...rule, *propose() {} }));
  const result = solveClassification(input(), { rules });
  expect(result.status, result.status === 'proved' ? '' : result.reason).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.ordinary.route).toBe('incremental-tabled-v1');
  expect(result.proof.applications.some((app) => app.rule === 'construction.midpoint')).toBe(true);
  expect(result.proof.applications.find((app) => app.rule === 'classification.cube-centre-edges')!.premises).toHaveLength(9);
  expect(result.derivation.semantics?.contract).toBe('semantic-explanation-v1');
  expect(result.derivation.gaps).toEqual([]);
  const publicResult = solve('polyhedron-kind', input());
  if (!publicResult.ok || publicResult.diagnostics?.kind !== 'semantic-proof') throw Error('Missing public checked classification');
  expect(publicResult.search?.status).toBe('searched');
  expect(publicResult.diagnostics.snapshot).toBeDefined();
  expect(publicResult.diagnostics.semanticExplanation).toBeDefined();
});

it.each(['classification.cube-centre-edges', 'classification.regular-octahedron'] as const)(
  'does not substitute discovery metadata or a finite script for the original %s checker',
  (id) => {
    const original = solveClassification(input());
    if (original.status !== 'proved') throw Error(original.status);
    const rules = CLASSIFICATION_REGISTRY.map((rule) => (rule.id === id ? { ...rule, check: () => null } : rule));
    expect(solveClassification(input(), { rules }).status).not.toBe('proved');
    expect(
      replay(original.snapshot, original.candidate, original.store, rules, { auxiliaries: 1 }, classificationAuthority(original.target), {
        context: original.proof.context,
      }).ok,
    ).toBe(false);
  },
);
