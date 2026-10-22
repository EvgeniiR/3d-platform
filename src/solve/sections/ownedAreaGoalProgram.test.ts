import { afterEach, expect, it, vi } from 'vitest';
import * as competition from '../claim/competition';
import type { SearchStats } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solvePreparedSection } from './solve';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import type { SolveInput } from '../types';
import { prepareSectionAreaGoalGraph, type OwnedSectionAreaGoalGraphOptions } from './areaGoalGraphSolve';
import { ownedSectionAreaConsumer, ownedSectionAreaDiagnostics } from './ownedAreaGoalProgram';
import { createGoalGraphSession } from '../planning/goalGraphSession';
import { SECTION_RULES } from './registry';

afterEach(() => vi.restoreAllMocks());
const mode = { programMode: 'owned-complete-v1' as const, expansionDepth: 0 };
it('rejects every legacy option before any source preparation', () => {
  for (const key of [
    'rules',
    'goalGraph',
    'teachingWeights',
    'admits',
    'observeCandidates',
    'limits',
    'graphLimits',
    'candidateBudget',
    'goalPolicy',
    'renderPolicy',
    'readValue',
    'finalize',
    'workspace',
    'futureCallback',
    'factories',
  ]) {
    expect(() => prepareSectionAreaGoalGraph({} as SolveInput, { ...mode, [key]: null } as OwnedSectionAreaGoalGraphOptions)).toThrow(
      'refuses option overrides',
    );
  }
});
it('mints a closed canonical source owner for a non-original radius-zero construction only', () => {
  const input = {
    ...assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '12' }),
      taskKind: 'section',
      slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
    }),
    method: 'synthetic' as const,
  };
  // Legacy prototype properties are never read by owned mode.
  const options = Object.assign(Object.create({ rules: [], teachingWeights: null, admits: () => false }), mode);
  const prepared = prepareSectionAreaGoalGraph(input, options);
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const { compiled, task } = prepared;
  expect(compiled.graph.enumeration).toBe('complete');
  expect(compiled.registry.every((rule) => SECTION_RULES.some((r) => r.id === rule.id && r.check === rule.check))).toBe(true);
  expect(ownedSectionAreaDiagnostics(compiled)?.state).toBe('ready');
  expect(() => ownedSectionAreaConsumer({ ...compiled }, task)).toThrow('compiled-lease');
  expect(() => ownedSectionAreaConsumer(undefined, task)).toThrow('compiled-lease');
  expect(() => ownedSectionAreaConsumer(compiled, { ...task })).toThrow('consumer-lease');
  const consumer = ownedSectionAreaConsumer(compiled, task)!;
  expect(consumer.goalPolicy.id).toBe(compiled.graph.publisher.goalPolicy);
  expect(consumer.policy.id).toBe(compiled.graph.publisher.presentation);
  const foreign = createGoalGraphSession({
    snapshot: compiled.snapshot,
    context: compiled.graph.context,
    registry: [],
    publisher: compiled.graph.publisher,
    domain: { ...compiled.graph.domain, ruleIds: [] },
    roots: [],
    seeds: [],
    factories: [],
    limits: compiled.graph.limits,
  });
  while (foreign.advance().kind === 'advanced') {
    /* Tiny foreign real origin, no search. */
  }
  const counterfeit = foreign.freeze('grounding-terminal');
  expect(counterfeit.graph.enumeration).toBe('complete');
  expect(() => ownedSectionAreaConsumer(counterfeit, task)).toThrow('compiled-lease');
  const intercepted = vi.spyOn(competition, 'compete').mockImplementation((request) => {
    expect(request.readValue).toBe(consumer.readValue);
    expect(request.renderPolicy).toBe(consumer.policy);
    expect(request.plans[0].goalPolicy).toBe(consumer.goalPolicy);
    expect(request.finalize).toBe(consumer.finalize);
    expect(request.authority).toBe(SECTION_AUTHORITY);
    expect(request.registry).toBe(SECTION_RULES);
    // Intercept only: this sentinel starts no search and supplies no certificate/evidence.
    return { status: 'not-found', reason: 'closure-exhausted', attempts: [], stats: {} as SearchStats };
  });
  for (const options of [{}, { goalGraph: { ...compiled } }, { goalGraph: counterfeit }])
    expect(() => solvePreparedSection(task, options)).toThrow('compiled-lease');
  expect(intercepted).not.toHaveBeenCalled();
  expect(solvePreparedSection(task, { goalGraph: compiled }).status).toBe('not-found');
  expect(intercepted).toHaveBeenCalledTimes(1);
  expect(ownedSectionAreaDiagnostics(compiled)?.state).toBe('finished');
  expect(() => consumer.acquire()).toThrow('consumer-lease');
  expect(ownedSectionAreaDiagnostics(compiled)?.lowering?.counters.goalGraphRulesCalls).toBe(1);
});
