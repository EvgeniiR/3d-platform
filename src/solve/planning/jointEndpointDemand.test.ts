/** Joint routine demands stay within one original carrier or a shared defining intersection. */
import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { proofContext } from '../claim/policy';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import type { Claim, RuleRegistry } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { incidenceAffine, incidenceDefinition } from '../rules/pilotIncidence';
import { sourceAdmit } from '../rules/pilotSources';
import { sectionDivisionSolve } from '../rules/sectionRatios';
import { positionNativeOutside } from '../rules/positions';
import { createIncrementalSearch } from './incrementalSearch';

const context = proofContext({ chapter: 'parallelism', method: 'synthetic', allowBeyondSyllabus: false });
it.each([
  ['K', 'A1'],
  ['A1', 'K'],
] as const)('closes the actual source endpoint A on carrier %s/%s with original evidence', (a, b) => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } });
  const snapshot = createFigureSnapshot(scene, ['A', 'K', 'A1'], {}, {}, 'definition-arena-v1')!;
  const goal: Claim = { kind: 'on-line', point: 'A', line: [a, b] };
  const rules = [sourceAdmit, incidenceDefinition, incidenceAffine, sectionDivisionSolve, positionNativeOutside];
  const found = solveOrdinaryFixture({
    snapshot,
    rules,
    authority: FIGURE_AUTHORITY,
    context,
    root: goal,
    goal: (claim) => factKey(claim) === factKey(goal),
  });
  expect(found.status).toBe('proved');
  if (found.status !== 'proved') throw Error(found.reason);
  expect(found.value).toEqual(goal);
  const expectedDivision: Claim = { kind: 'division', point: 'A', a, b, t: parseExact(a === 'K' ? '-1/2' : '3/2') };
  expect(found.proof.applications.flatMap((app) => app.outputs).some((claim) => factKey(claim) === factKey(expectedDivision))).toBe(true);
  const affine = found.proof.applications.find((app) => app.rule === 'incidence.affine' && factKey(app.outputs[0]) === factKey(goal))!;
  expect(affine.premises).toHaveLength(3);
  expect(
    replayOrdinaryAcyclicProgram(found.snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok,
  ).toBe(true);
  for (const port of affine.premises) {
    const missing = { ...found.store };
    delete missing[port.app];
    expect(replayOrdinaryAcyclicProgram(found.snapshot, found.candidate, missing, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(
      false,
    );
  }
});

it('does not open unrelated defining carriers from an untrusted mixed-carrier tuple', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '4' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const snapshot = createFigureSnapshot(scene, ['O', 'B', 'D'], {}, {}, 'definition-arena-v1')!;
  const birth: Claim = { kind: 'division', point: 'O', a: 'A', b: 'C', t: parseExact('1/2') };
  const unrelated: Claim[] = [
    { kind: 'on-line', point: 'A', line: ['A', 'C1'] },
    { kind: 'on-line', point: 'D', line: ['D', 'B1'] },
  ];
  const goal: Claim = { kind: 'on-line', point: 'O', line: ['B', 'D'] };
  const binding = { kind: 'incidence.affine', point: 'O', carrier: { kind: 'line', line: ['B', 'D'] } } as const;
  // Proposal rows are untrusted: these true memberships are not the original affine hypothesis roles.
  expect(incidenceAffine.check(snapshot, binding, [birth, ...unrelated])).toBeNull();
  const rules: RuleRegistry = [
    sourceAdmit,
    { ...incidenceDefinition, theorem: { ...incidenceDefinition.theorem!, forwardFacts: undefined } },
    { ...incidenceAffine, theorem: { ...incidenceAffine.theorem!, forwardFacts: undefined } },
  ];
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, rules, FIGURE_AUTHORITY);
  const agenda = createIncrementalSearch({
    workspace,
    context,
    registry: rules,
    authority: FIGURE_AUTHORITY,
    roots: [goal],
    *discover(view) {
      if (factKey(view.goal as Claim) === factKey(goal))
        yield { kind: 'row', obligation: { binding, premises: [birth, ...unrelated], conditions: [] } };
    },
  });
  while (agenda.state() === 'running') agenda.resume(16);
  expect(agenda.state()).toBe('closed');
  expect(agenda.roots()).toEqual([]);
  for (const membership of unrelated) expect(workspace.facts.some((claim) => factKey(claim) === factKey(membership))).toBe(false);
});
