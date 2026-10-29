/** Migrated quick, worksheet and selected-history restoration share the ordinary acyclic language. */
import { expect, it, vi } from 'vitest';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { INCREMENTAL_ANGLE_PLAN } from '../angles/incrementalCapability';
import { withCompetitionScope } from '../claim/competitionScope';
import type { CompetitionPool } from '../claim/competition';
import { solve } from '../solvers';
import { answerKey } from '../types';
import { adoptSchoolProofs, schoolProofSearchJob } from './index';
import { expectOk, openSession, walkToCompletion } from './schoolProofExploration.testSupport';
import { searchStateOf, searchWave } from './schoolProofSearch';
import { transferOf } from './schoolProofTransfer';
import { captureExplorationProgress } from '../../app/solutionProgressIntent';
import { createExplorationExecutor } from '../../app/explorationExecution';
import type { ExplorationResponse } from '../../app/explorationProtocol';
import { proofSemanticSignature } from '../claim/proofQuality';
import * as searchFactory from '../planning/incrementalSearch';
import { parseArgumentIntent } from '../argumentSelection/codec';

it.each(incrementalGeometryFixtures)(
  'selects and freshly reopens the incremental $id witness through the real worksheet worker',
  (fixture) => {
    const request = { kind: 'angle-planes' as const, input: fixture.input(), constraints: { method: 'synthetic' as const } };
    const pools: { competition: string; pool: CompetitionPool }[] = [];
    const ordinary = withCompetitionScope(
      { id: 'incremental-worksheet-probe', collect: (pool, competition) => pools.push({ pool, competition }) },
      () => solve(request.kind, request.input),
    );
    expect(ordinary.ok).toBe(true);
    expect(ordinary.search?.status === 'searched' && ordinary.search.winner).toBe(INCREMENTAL_ANGLE_PLAN);
    if (!ordinary.ok) throw Error(ordinary.error);
    const { session, view } = openSession(request);
    expect(view.status).toBe('ready');
    expect(view.argument).toBeDefined();
    const job = expectOk(schoolProofSearchJob(session, view.state));
    expect(job.proofLanguage).toBe('acyclic-program-v1');
    expect(pools.some(({ competition }) => competition === job.primary)).toBe(true);
    const state = searchStateOf(job);
    searchWave(request, job, state, 1);
    const firstDispatches = state.session.dispatches,
      firstJobs = state.session.jobs;
    expect(firstJobs).toBeGreaterThan(0);
    searchWave(request, job, state, 2);
    expect(state.session.dispatches).toBeGreaterThan(firstDispatches);
    expect(state.session.jobs).toBe(firstJobs);
    const transfers = pools
      .filter(({ competition }) => competition === job.primary)
      .flatMap(({ competition, pool }) => pool.candidates.map((entry) => transferOf(competition, entry)));
    const adopted = expectOk(adoptSchoolProofs(session, view.state, structuredClone(transfers)));
    expect(adopted.adoption.refused).toEqual([]);
    const done = walkToCompletion(session, adopted.view);
    expect(done.status).toBe('complete');
    const completed = expectOk(session.complete(done.state));
    expect(answerKey(completed.solution)).toBe(answerKey(ordinary.solution));
    expect(completed.evidence.derivation?.gaps).toEqual([]);
    const stored = JSON.parse(JSON.stringify(captureExplorationProgress(done)));
    expect(parseArgumentIntent(stored.argument).status).toBe('ready');
    // A selected argument is reconstructed before the current automatic competition can choose another winner.
    const prepare = vi.spyOn(searchFactory, 'createIncrementalSearch').mockImplementation(() => {
      throw Error('Selected migrated witness must not rediscover its optimizer winner');
    });
    try {
      const execute = createExplorationExecutor();
      const binding = { key: `incremental-${fixture.id}`, epoch: 1 };
      let response: ExplorationResponse = execute({
        type: 'create',
        ...binding,
        sequence: 1,
        request: { ...request, key: binding.key, locale: 'ru' },
        selected: stored,
        resume: stored.history,
      });
      for (let slice = 0; slice < 8 && response.type === 'view' && response.view.status === 'pending'; slice++)
        response = execute({ type: 'advance', ...binding, sequence: slice + 2, session: response.view.binding.session });
      expect(response.type).toBe('view');
      if (response.type !== 'view') throw Error(JSON.stringify(response));
      expect(response.restoring).toBe(false);
      expect(response.view.status).toBe('complete');
      expect(response.restoredSelection).toBeDefined();
      expect(proofSemanticSignature(response.restoredSelection!.evidence.proof)).toBe(proofSemanticSignature(completed.evidence.proof));
      expect(response.restoredSelection!.solution).toEqual(completed.solution);
    } finally {
      prepare.mockRestore();
    }
  },
);

it('adopts and reopens a complete repeated-cooutput angle through the acyclic worksheet and serialized worker boundary', async () => {
  const { repeatedCooutputAngle } = await import('../argumentSelection/repeatedCooutputAngle.testSupport');
  const { captureArgument, createArgumentOperation } = await import('../argumentSelection');
  const { input, published } = repeatedCooutputAngle();
  const automatic = solve('angle-planes', input);
  expect(automatic.ok).toBe(true);
  if (!automatic.ok || automatic.diagnostics?.kind !== 'semantic-proof') throw Error('Missing current automatic angle proof');
  expect(proofSemanticSignature(automatic.diagnostics.proof)).not.toBe(proofSemanticSignature(published.diagnostics.proof));
  const captured = captureArgument('angle-planes', input, published, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.reason);
  const stored = {
    version: 'guided-solution-exploration-v1' as const,
    profile: 'checked-school-proof-v1' as const,
    actions: 'school-proof-moves-v2' as const,
    method: 'synthetic' as const,
    history: [],
    argument: captured.intent,
  };
  const execute = createExplorationExecutor();
  const request = {
    kind: 'angle-planes' as const,
    input,
    constraints: { method: 'synthetic' as const },
    key: 'repeated-cooutput',
    locale: 'ru' as const,
  };
  let response = execute({ type: 'create', key: request.key, epoch: 1, sequence: 1, request, argument: stored.argument });
  expect(response.type).toBe('view');
  if (response.type !== 'view') throw Error(JSON.stringify(response));
  const created = response.view;
  expect(created.argument).toEqual(captured.intent);
  response = execute({
    type: 'complete',
    key: request.key,
    epoch: 1,
    sequence: 2,
    session: created.binding.session,
    state: created.state.id,
  });
  expect(response.type).toBe('completed');
  if (response.type !== 'completed') throw Error(JSON.stringify(response));
  expect(proofSemanticSignature(response.completion.evidence.proof)).toBe(proofSemanticSignature(published.diagnostics!.proof));
  const completion = captureExplorationProgress(response.view);
  completion.argument = response.completion.argument;
  const reopen = createExplorationExecutor();
  const restored = reopen({
    type: 'create',
    key: request.key,
    epoch: 2,
    sequence: 1,
    request,
    selected: JSON.parse(JSON.stringify(completion)),
    resume: [],
  });
  expect(restored.type).toBe('view');
  if (restored.type !== 'view') throw Error(JSON.stringify(restored));
  expect(restored.restoredSelection?.solution).toEqual(response.completion.solution);
  expect(
    restored.restoredSelection?.evidence.proof.applications.find((app) => app.rule === 'metric.foot-line-lengths')?.outputs,
  ).toHaveLength(2);
  const malformed = JSON.parse(JSON.stringify(completion));
  malformed.argument.nodes[0].revision = 2;
  expect(createExplorationExecutor()({ type: 'create', key: request.key, epoch: 3, sequence: 1, request, selected: malformed }).type).toBe(
    'unsupported',
  );
});
