import { describe, expect, it } from 'vitest';
import { withCompetitionScope } from '../claim/competitionScope';
import { solve } from '../solvers';
import { answerKey } from '../types';
import {
  adoptSchoolProofs,
  createSolutionExploration,
  schoolProofSearchJob,
  type SchoolProofSearchJob,
  type SchoolProofTransfer,
} from './index';
import { searchStateOf, searchWave } from './schoolProofSearch';
import { expectOk, libraryRequest, walkToCompletion, type SchoolSession, type SchoolView } from './schoolProofExploration.testSupport';

const TASK = 'cube-line-plane';

function open() {
  const request = libraryRequest(TASK);
  const admitted = createSolutionExploration(request);
  if (admitted.status !== 'ready') throw Error('not admitted');
  const view = expectOk(admitted.session.view());
  return { request, session: admitted.session, view };
}
const jobFor = (session: SchoolSession, view: SchoolView): SchoolProofSearchJob => expectOk(schoolProofSearchJob(session, view.state));
/** Collect the first publication batch across real slices, transferring plain data as between workers. */
function found(request = libraryRequest(TASK), job: SchoolProofSearchJob): SchoolProofTransfer[] {
  const state = searchStateOf(job);
  const transfers: SchoolProofTransfer[] = [];
  for (let slice = 1; slice <= 20_000; slice++) {
    const outcome = searchWave(request, job, state, slice);
    transfers.push(...structuredClone([...outcome.found]));
    if (transfers.length >= 2 || outcome.end) return transfers;
  }
  throw Error('Search session did not yield its bounded completion');
}
const titles = (view: SchoolView) => view.choices.map((choice) => choice.presentation?.title);

describe('the search for further ways', () => {
  it('finds complete proofs the session does not retain, each with a method choice not yet offered', () => {
    const { request, session, view } = open();
    const job = jobFor(session, view);
    const transfers = found(request, job);
    expect(transfers.length).toBeGreaterThanOrEqual(1);
    expect(transfers.every((transfer) => !job.known.includes(transfer.signature))).toBe(true);
    expect(new Set(transfers.map((transfer) => transfer.signature)).size).toBe(transfers.length);
    // Plain data: nothing but records, arrays and scalars.
    expect(JSON.stringify(transfers, (_, value) => (typeof value === 'bigint' ? `${value}` : value))).toBeTruthy();
  });

  it('adopts them only through the ordinary solve, adds their choices after the ones already shown and keeps issued handles valid', () => {
    const { request, session, view } = open();
    const shown = titles(view);
    const before = view.continuation.witnesses;
    const transfers = found(request, jobFor(session, view));
    const adopted = expectOk(adoptSchoolProofs(session, view.state, transfers));
    expect(adopted.adoption.adopted).toBe(transfers.length);
    expect(adopted.adoption.refused).toEqual([]);
    expect(adopted.view.continuation.witnesses).toBe(before + transfers.length);
    // Append-only: whatever was shown stays first and in order; new ways follow.
    expect(titles(adopted.view).slice(0, shown.length)).toEqual(shown);
    expect(adopted.view.choices.length).toBeGreaterThanOrEqual(view.choices.length);
    // A tap on a choice shown before the adoption still lands.
    const chosen = expectOk(session.choose(view.state, view.choices[0].ref));
    expect(chosen.history).toHaveLength(1);
    // Every adopted proof ends in the ordinary answer.
    const ordinary = solve(request.kind, request.input);
    if (!ordinary.ok) throw Error('not solved');
    const done = walkToCompletion(session, chosen);
    expect(answerKey(expectOk(session.complete(done.state)).solution)).toBe(answerKey(ordinary.solution));
  });

  it('adopts a proof once: the same transfer again joins nothing', () => {
    const { request, session, view } = open();
    const transfers = found(request, jobFor(session, view));
    const first = expectOk(adoptSchoolProofs(session, view.state, transfers));
    const again = expectOk(adoptSchoolProofs(session, view.state, structuredClone(transfers)));
    expect(again.adoption).toEqual({ adopted: 0, refused: [], saturated: false });
    expect(again.view.continuation.witnesses).toBe(first.view.continuation.witnesses);
  });

  describe('a transferred proof carries no authority', () => {
    const tampered: [string, (transfer: SchoolProofTransfer) => SchoolProofTransfer][] = [
      [
        'a missing application',
        (transfer) => ({ ...transfer, candidate: { ...transfer.candidate, applications: transfer.candidate.applications.slice(1) } }),
      ],
      [
        'another root output',
        (transfer) => ({ ...transfer, candidate: { ...transfer.candidate, root: { ...transfer.candidate.root, output: 99 } } }),
      ],
      [
        'a substituted fact',
        (transfer) => ({ ...transfer, candidate: { ...transfer.candidate, root: { ...transfer.candidate.root, fact: 'forged' } } }),
      ],
      ['an empty store', (transfer) => ({ ...transfer, store: {} })],
      ['a plan nobody searched', (transfer) => ({ ...transfer, plan: 'no-such-plan' })],
      ['a competition the question does not have', (transfer) => ({ ...transfer, competition: 'no-such-competition' })],
      ['an invalid budget', (transfer) => ({ ...transfer, limits: { ...transfer.limits, replayOperations: -1 } })],
      [
        'a rewritten application',
        (transfer) => {
          const store = structuredClone(transfer.store);
          const [first] = Object.values(store);
          // The same application claiming a rule it was not derived by.
          (first as { rule: string }).rule = 'definition.forged';
          return { ...transfer, store };
        },
      ],
    ];
    it.each(tampered)('refuses %s and leaves the session as it was', (_, forge) => {
      const { request, session, view } = open();
      const transfers = found(request, jobFor(session, view)).slice(0, 2);
      const adopted = expectOk(adoptSchoolProofs(session, view.state, transfers.map(forge)));
      expect(adopted.adoption.adopted).toBe(0);
      expect(adopted.adoption.refused).toHaveLength(transfers.length);
      expect(adopted.view.continuation.witnesses).toBe(view.continuation.witnesses);
      expect(titles(adopted.view)).toEqual(titles(view));
    });

    it('adopts by its own replay, never by the signature the sender claims', () => {
      const { request, session, view } = open();
      const [real] = found(request, jobFor(session, view));
      // A claim of being a proof the session retains only skips the proof; it never lets an unchecked one in.
      const known = jobFor(session, view).known[0];
      expect(expectOk(adoptSchoolProofs(session, view.state, [{ ...real, signature: known }])).adoption.adopted).toBe(0);
      expect(expectOk(adoptSchoolProofs(session, view.state, [{ ...real, store: {}, signature: 'unseen' }])).adoption.adopted).toBe(0);
      // The real data is adopted under whatever signature it carries, because the receiver recomputes it from its replay.
      expect(expectOk(adoptSchoolProofs(session, view.state, [{ ...real, signature: 'sender-label' }])).adoption.adopted).toBe(1);
    });
  });

  it('discards what a search found for a state that is no longer the active one', () => {
    const { request, session, view } = open();
    const transfers = found(request, jobFor(session, view));
    const moved = expectOk(session.choose(view.state, view.choices[0].ref));
    expect(adoptSchoolProofs(session, view.state, transfers)).toEqual({ ok: false, reason: 'stale-choice' });
    // The same proofs are valid for the state that is active now, when they are compatible with its path.
    const job = jobFor(session, moved);
    expect(job.required.length).toBeGreaterThanOrEqual(1);
    const result = adoptSchoolProofs(session, moved.state, found(request, job));
    expect(result.ok).toBe(true);
    // A forged or foreign state handle is refused too.
    expect(adoptSchoolProofs(session, JSON.parse(JSON.stringify(view.state)), transfers)).toEqual({ ok: false, reason: 'foreign-handle' });
  });

  it('looks only for proofs compatible with the performed path and its unperformed choices', () => {
    const { request, session, view } = open();
    const chosen = expectOk(session.choose(view.state, view.choices[0].ref));
    const job = jobFor(session, chosen);
    expect(job.required.length).toBeGreaterThanOrEqual(1);
    const state = searchStateOf(job);
    const wave = searchWave(request, job, state, 1);
    const adopted = expectOk(adoptSchoolProofs(session, chosen.state, structuredClone([...wave.found])));
    // Every proof the compatible search found joins the pool of this very path.
    expect(adopted.view.continuation.witnesses).toBeGreaterThanOrEqual(chosen.continuation.witnesses);
    const done = walkToCompletion(session, adopted.view);
    expect(expectOk(session.complete(done.state)).evidence.kind).toBe('semantic-proof');
  });
});

it('resumes the same source-owned ordinary search across publication slices', () => {
  const { request, session, view } = open();
  const job = jobFor(session, view);
  const state = searchStateOf(job);
  for (let slice = 1; slice <= 16; slice++) searchWave(request, job, state, slice);
  expect(state.session.dispatches).toBeGreaterThan(0);
  expect(state.pools.has(job.primary)).toBe(true);
});

describe('the competition scope seam', () => {
  it('scales the search of every competition and leaves an unscoped solve alone', () => {
    const request = libraryRequest(TASK);
    const sizes = (scale?: number) => {
      const seen: number[] = [];
      withCompetitionScope(
        { id: `scale-${scale}`, ...(scale ? { scale } : {}), collect: (pool) => seen.push(pool.candidates.length) },
        () => solve(request.kind, request.input),
      );
      return seen.reduce((sum, count) => sum + count, 0);
    };
    const ordinary = sizes();
    expect(sizes(1)).toBe(ordinary);
    // A larger budget does not guarantee a larger pool: the rival joins only when it is strictly cheaper than the first proof.
    expect(sizes(4)).toBeGreaterThan(0);
  });

  it('publishes an injected proof as the ordinary solve does and searches no other competition', () => {
    const request = libraryRequest(TASK);
    const ordinary = solve(request.kind, request.input);
    if (!ordinary.ok || ordinary.diagnostics?.kind !== 'semantic-proof') throw Error('not a school proof');
    const pools: { competition: string; entry: Parameters<typeof import('./schoolProofTransfer').transferOf>[1] }[] = [];
    withCompetitionScope(
      { id: 'collect', collect: (pool, competition) => pools.push(...pool.candidates.map((entry) => ({ competition, entry }))) },
      () => solve(request.kind, request.input),
    );
    const { competition, entry } = pools[0];
    return import('./schoolProofTransfer').then(({ transferOf }) => {
      const transfer = structuredClone(transferOf(competition, entry));
      const published = withCompetitionScope({ id: 'inject', inject: (name) => (name === competition ? transfer : undefined) }, () =>
        solve(request.kind, request.input),
      );
      expect(published.ok).toBe(true);
      if (published.ok) expect(answerKey(published.solution)).toBe(answerKey(ordinary.solution));
      // A scope that injects into no competition of the question publishes nothing and searches nothing.
      expect(withCompetitionScope({ id: 'none', inject: () => undefined }, () => solve(request.kind, request.input)).ok).toBe(false);
    });
  });
});
