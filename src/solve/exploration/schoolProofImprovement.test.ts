/** A controlled registered DAG exercises the real competition, worker transfer and provider adoption. */
import { afterEach, expect, it, vi } from 'vitest';
import { fixtureAuthority, graphRule, GOAL, q, R, source, world, Y } from '../claim/core.testSupport';
import { compete, type CompetitionPlan } from '../claim/competition';
import { factKey } from '../claim/identity';
import { valueFreeClaim } from '../claim/valueFree';
import { PILOT_PROOF_CONTEXT as context } from '../claim/policy';
import { radEq } from '../../math/rad';
import type { Claim, ReplayedProof, RuleBinding } from '../claim/types';
import { solve } from '../solvers';
import type { Solution, SolveOutcome } from '../types';
import { createSchoolProofProvider, registerSchoolProofSession } from './schoolProofProvider';
import { createGuidedSession } from './session';
import { adoptSchoolProofs, schoolProofSearchJob } from './index';
import { searchStateOf, searchWave } from './schoolProofSearch';
import { schoolChoiceKey } from './schoolProofProjection';
import { expectOk, libraryRequest, walkToCompletion } from './schoolProofExploration.testSupport';

// Only the domain adapter is supplied by the fixture. All proof search, checking, ranking and adoption remain production code.
vi.mock('../solvers', () => ({ solve: vi.fn() }));
afterEach(() => vi.mocked(solve).mockReset());

function controlledAdapter() {
  const reordered = new Map<string, number>();
  const snapshot = world();
  const first: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'D'] };
  const second: RuleBinding = { kind: 'metric.equal-segment', first: ['B', 'A'], second: ['D', 'A'] };
  const final: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const variants = [graphRule(first, [R], [Y], 1), graphRule(second, [R], [Y], 1)];
  const equal = {
    ...variants[0],
    *propose(view: Parameters<(typeof variants)[0]['propose']>[0]) {
      for (const rule of variants) yield* rule.propose(view);
    },
    check: (...args: Parameters<(typeof variants)[0]['check']>) => variants[0].check(...args) ?? variants[1].check(...args),
  };
  const rules = [source(), equal, graphRule(final, [Y, Y], [GOAL], 1)];
  const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
  const make = (id: string, distinct: boolean): CompetitionPlan => ({
    id,
    snapshot,
    rules,
    goal,
    producers: 'all',
    goalPolicy: {
      id,
      accept: (_snapshot, proof) => {
        const root = proof.applications.find((app) => app.id === proof.root.app)!;
        return !distinct || new Set(root.premises.map((ref) => ref.app)).size === 2;
      },
    },
  });
  const finalize = (_plan: Pick<CompetitionPlan, 'id'>, proof: ReplayedProof) => {
    const steps = proof.applications.map((app) => ({
      id: app.id,
      title: app.rule,
      note: 'Checked fixture theorem.',
      lines: ['1=1'],
      cues: [],
    }));
    const solution: Solution = { method: 'synthetic', question: 'Distance', answerTex: '1', steps, cues: [], warnings: [] };
    return {
      solution,
      rendered: { names: { A: 'A', B: 'B', C: 'C', D: 'D' }, diagnostics: Object.fromEntries(steps.map((step) => [step.id, [step.id]])) },
    };
  };
  const run = (): SolveOutcome => {
    const result = compete({
      plans: [make('a-duplicated-support', true), make('b-shared-support', false)],
      candidateBudget: 1,
      context,
      registry: rules,
      authority: fixtureAuthority,
      renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
      readValue: (_plan, claim) => (goal(claim) ? q('1') : null),
      equalValues: radEq,
      finalize,
      observeCandidates: (pool) => {
        for (const entry of pool.candidates)
          if (entry.plan.id === 'a-duplicated-support') reordered.set(entry.proof.root.app, entry.proof.quality!.cost);
      },
    });
    if (result.status !== 'proved') throw Error(result.status);
    const publication = finalize({ id: result.planId }, result.proof);
    return {
      ok: true,
      solution: publication.solution,
      diagnostics: {
        kind: 'semantic-proof',
        snapshot: result.snapshot,
        proof: result.proof,
        blocks: publication.rendered.diagnostics,
        names: publication.rendered.names,
      },
    };
  };
  return { run, reordered };
}

/** The registered fixture still uses the production plan/extraction cursors, so discovery may span several slices. */
function until(request: Parameters<typeof searchWave>[0], job: Parameters<typeof searchWave>[1]) {
  const state = searchStateOf(job);
  const found: Array<ReturnType<typeof searchWave>['found'][number]> = [];
  let newChoices = 0, improvedWitnesses = 0, alternativeWitnesses = 0;
  for (let slice = 1; slice <= 1000; slice++) {
    const result = searchWave(request, job, state, slice);
    found.push(...result.found);
    newChoices += result.newChoices;
    improvedWitnesses += result.improvedWitnesses;
    alternativeWitnesses += result.alternativeWitnesses ?? 0;
    if (result.end) return { ...result, found, newChoices, improvedWitnesses, alternativeWitnesses };
  }
  throw Error('Controlled finite proof graph did not finish');
}

it('streams and freshly adopts a cheaper shared witness when every method was already offered', () => {
  const adapter = controlledAdapter();
  vi.mocked(solve).mockImplementation(() => adapter.run());
  const request = libraryRequest('cube-line-plane');
  const provider = createSchoolProofProvider(request);
  provider.advance();
  expect(provider.witnesses).toHaveLength(1);
  const session = createGuidedSession(provider);
  registerSchoolProofSession(session, provider);
  const initial = expectOk(session.view()),
    issued = initial.choices[0].ref;
  const job = expectOk(schoolProofSearchJob(session, initial.state));
  const before = provider.witnesses.flatMap((witness) => witness.projection.macros.map((macro) => schoolChoiceKey(macro.action)));
  const baseline = Math.min(...job.incumbents!.map((rank) => rank.cost));
  expect(adapter.reordered.size).toBeGreaterThanOrEqual(2);
  expect([...adapter.reordered.values()].every((cost) => cost === baseline)).toBe(true);
  const wave = until(request, job);
  expect(wave.newChoices).toBe(0);
  expect(wave.improvedWitnesses).toBe(1);
  expect(wave.alternativeWitnesses).toBe(1);
  expect(wave.found).toHaveLength(2);
  const delivered = structuredClone(wave.found.map((transfer) => ({ ...transfer, signature: 'untrusted-wire-signature' })));
  const installed = expectOk(adoptSchoolProofs(session, initial.state, delivered));
  expect(installed.adoption).toMatchObject({ adopted: 2, refused: [] });
  expect(provider.witnesses.map((witness) => witness.id)).not.toContain('untrusted-wire-signature');
  const after = provider.searchJob({ prefix: provider.prefix.initial, commitments: [] });
  expect(Math.min(...after!.incumbents!.map((rank) => rank.cost))).toBeLessThan(baseline);
  expect(provider.witnesses.flatMap((witness) => witness.projection.macros.map((macro) => schoolChoiceKey(macro.action)))).toEqual([
    ...before,
    ...before,
    ...before,
  ]);
  // A previously issued semantic choice now uses the better compatible proof, without changing its handle or order.
  const chosen = expectOk(session.choose(installed.view.state, issued));
  const finished = expectOk(session.complete(walkToCompletion(session, chosen).state));
  if (finished.evidence.kind !== 'semantic-proof') throw Error('No checked public completion');
  expect(finished.evidence.proof.quality!.cost).toBeLessThan(baseline);
  // Equal-cost reordered alternatives remain distinct evidence but never count as a quality improvement.
  expect(until(request, after!).improvedWitnesses).toBe(0);

  const protectedProvider = createSchoolProofProvider(request);
  protectedProvider.advance();
  const protectedSession = createGuidedSession(protectedProvider);
  registerSchoolProofSession(protectedSession, protectedProvider);
  const done = walkToCompletion(protectedSession, expectOk(protectedSession.view()));
  const previous = expectOk(protectedSession.complete(done.state));
  if (previous.evidence.kind !== 'semantic-proof') throw Error('No original completion');
  expect(previous.evidence.proof.quality!.cost).toBe(baseline);
  const protectedInstall = expectOk(adoptSchoolProofs(protectedSession, done.state, delivered));
  const retained = expectOk(protectedSession.complete(protectedInstall.view.state));
  if (retained.evidence.kind !== 'semantic-proof') throw Error('No retained completion');
  expect(retained.evidence.proof.root).toEqual(previous.evidence.proof.root);
  expect(retained.evidence.proof.quality!.cost).toBe(baseline);
});

it('limits replacement discovery to an actual semantic move at the requested goal', () => {
  const adapter = controlledAdapter();
  vi.mocked(solve).mockImplementation(() => adapter.run());
  const request = libraryRequest('cube-line-plane'),
    provider = createSchoolProofProvider(request);
  provider.advance();
  const job = provider.searchJob({ prefix: provider.prefix.initial, commitments: [] });
  if (!job) throw Error('No initial job');
  const root = provider.witnesses[0].projection.valuefreegoals[job.root];
  const focused = { ...job, replacement: root };
  expect(until(request, focused).improvedWitnesses).toBe(1);
  // Y occurs in the checked root proof, but only inside definition support, not as an offered semantic theorem move.
  const unsupported = { ...job, replacement: { claim: valueFreeClaim(Y) } };
  const result = until(request, unsupported);
  expect(result.found).toEqual([]);
  expect(result.newChoices).toBe(0);
  expect(result.improvedWitnesses).toBe(0);
});
