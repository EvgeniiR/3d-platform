import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { rootValue } from '../../math/format';
import type { Rad } from '../../math/rad';
import { withCompetitionScope } from '../claim/competitionScope';
import type { Claim } from '../claim/types';
import { solve } from '../solvers';
import { schoolProofProviderOf } from './schoolProofProvider';
import { answerKey } from '../types';
import { adoptSchoolProofs, createSolutionExploration, probeSchoolProofExploration, schoolProofSearchJob } from './index';
import {
  expectOk,
  libraryRequest,
  openSession,
  searchUntil,
  walkToCompletion,
  type SchoolView,
} from './schoolProofExploration.testSupport';

/** One task of each family the synthetic method answers: distances, angles, volumes, areas, sections, proofs. */
const TASKS = [
  'cube-distance-point-plane',
  'cube-line-plane',
  'cube-tetra-volume',
  'triangle-area-section',
  'supplement1-cube-kind-a1bc1',
  'school-pyramid4-diagonals-perpendicular',
  'pyramid4-volume',
] as const;
const ordinary = (taskId: string) => {
  const request = libraryRequest(taskId);
  const outcome = solve(request.kind, request.input);
  if (!outcome.ok) throw Error(`${taskId} is not solved`);
  return outcome;
};

/** No exact value may remain anywhere in what a goal or an unperformed choice shows. */
function assertNoValue(value: unknown, where: string, allow: (key: string) => boolean = () => false): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) return value.forEach((item) => assertNoValue(item, where, allow));
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.terms)) expect(record.terms, `${where}: a nonzero exact value`).toEqual([]);
  for (const [key, child] of Object.entries(record)) if (!allow(key)) assertNoValue(child, `${where}.${key}`, allow);
}
function assertViewValueFree(view: SchoolView) {
  for (const goal of view.openGoals) {
    assertNoValue(goal.quantity, 'open goal');
    if (goal.committed) assertNoValue({ ...goal.committed, binding: undefined }, 'committed action');
  }
  for (const choice of view.choices) {
    assertNoValue(choice.produces, 'produces');
    assertNoValue(choice.requires, 'requires');
    assertNoValue(choice.action.target, 'target');
    // A construction states a division given in the problem; no other binding carries a rational or radical.
    if (choice.action.rule !== 'construction.division') assertNoValue(choice.action.binding, 'binding');
  }
}

describe('generic school-proof exploration', () => {
  for (const taskId of TASKS) {
    describe(taskId, () => {
      it('opens with a value-free root goal and at least one method choice', () => {
        const { view } = openSession(libraryRequest(taskId));
        expect(view.status).toBe('ready');
        expect(view.binding.profile).toBe('checked-school-proof-v1');
        expect(view.openGoals.length).toBeGreaterThanOrEqual(1);
        expect(view.choices.length).toBeGreaterThanOrEqual(1);
        expect(view.continuation.witnesses).toBeGreaterThanOrEqual(1);
        expect(view.openGoals[0].presentation?.title).toBeTruthy();
        assertViewValueFree(view);
      });

      it('follows its choices to the answer of the ordinary solve and keeps every performed fact in the proof', () => {
        const expected = ordinary(taskId);
        const { session, view } = openSession(libraryRequest(taskId));
        const shown: string[] = [];
        const done = walkToCompletion(
          session,
          view,
          () => 0,
          (seen) => {
            assertViewValueFree(seen);
            shown.push(
              ...seen.openGoals.flatMap((goal) => (goal.presentation ? [goal.presentation.title] : [])),
              ...seen.choices.flatMap((choice) => (choice.presentation ? [choice.presentation.title] : [])),
            );
          },
        );
        expect(done.status).toBe('complete');
        const completion = expectOk(session.complete(done.state));
        expect(answerKey(completion.solution)).toBe(answerKey(expected.solution));
        expect(completion.evidence.kind).toBe('semantic-proof');
        const performed = done.history.filter((event) => event.kind === 'perform');
        expect(performed.length).toBeGreaterThanOrEqual(1);
        for (const event of performed) {
          expect(event.kind === 'perform' && event.explanation.lines.length).toBeGreaterThan(0);
        }
        expect(done.proven.length).toBeGreaterThanOrEqual(1);
        const claims: Claim[] = completion.evidence.proof.applications.flatMap((app) => [...app.outputs]);
        for (const fact of done.proven) expect(fact.tex).toBeTruthy();
        // No open goal and no unperformed choice named a computed radical or fraction.
        const results = claims.flatMap((claim) => {
          const value = 'value' in claim ? (claim.value as Partial<Rad> | string) : undefined;
          return typeof value === 'object' && value.terms ? [rootValue(value as Rad).plain] : [];
        });
        for (const result of new Set(results)) if (/[√/]/.test(result)) for (const text of shown) expect(text).not.toContain(result);
      });
    });
  }

  it('lets a choice be taken back and another one be followed', async () => {
    const request = libraryRequest('cube-line-plane');
    const { session, view: root } = openSession(request);
    const job = expectOk(schoolProofSearchJob(session, root.state));
    let adopted = 0;
    await searchUntil(request, job, (batch) => {
      if (!batch.length) return false;
      adopted += expectOk(adoptSchoolProofs(session, root.state, structuredClone([...batch]))).adoption.adopted;
      const provider = schoolProofProviderOf(session)!;
      const ways = new Map<string, Set<string>>();
      for (const macro of provider.witnesses.flatMap((witness) => witness.projection.macros))
        ways.set(macro.target, (ways.get(macro.target) ?? new Set()).add(provider.choiceKey(macro)));
      return adopted > 0 && [...ways.values()].some((keys) => keys.size > 1);
    });
    expect(adopted).toBeGreaterThan(0);
    let view = expectOk(session.view(root.state));
    // Shared final definitions are performed once; the fork belongs to the first differing prerequisite.
    for (let move = 0; view.choices.length === 1 && view.status !== 'complete' && move < 120; move++)
      view = expectOk(session.choose(view.state, view.choices[0].ref));
    expect(view.choices.length).toBeGreaterThanOrEqual(2);
    const first = expectOk(session.choose(view.state, view.choices[0].ref));
    expect(first.state).not.toBe(view.state);
    const back = expectOk(session.backtrack(first.state, view.state));
    expect(back.choices.map((choice) => choice.kind)).toEqual(view.choices.map((choice) => choice.kind));
    const other = expectOk(session.choose(back.state, back.choices[1].ref));
    const done = walkToCompletion(session, other);
    expect(answerKey(expectOk(session.complete(done.state)).solution)).toBe(answerKey(ordinary('cube-line-plane').solution));
  });

  it('continues a partly performed path with a searched, re-checked witness or none', async () => {
    let discoveries = 0,
      adoptedProofs = 0;
    for (const taskId of ['cube-line-plane', 'cube-distance-point-plane']) {
      const request = libraryRequest(taskId);
      const { session, view } = openSession(request);
      const chosen = expectOk(session.choose(view.state, view.choices[0].ref));
      const before = chosen.continuation.witnesses;
      const job = expectOk(schoolProofSearchJob(session, chosen.state));
      const found = await searchUntil(request, job, (batch) => batch.length > 0);
      discoveries += found.length;
      const adopted = expectOk(adoptSchoolProofs(session, chosen.state, structuredClone([...found])));
      adoptedProofs += adopted.adoption.adopted;
      expect(adopted.view.continuation.witnesses).toBe(before + adopted.adoption.adopted);
      const now = expectOk(session.view(chosen.state));
      const done = walkToCompletion(session, now);
      // Completion succeeds only with a proof that still consumes every conclusion performed on the path.
      const completion = expectOk(session.complete(done.state));
      expect(answerKey(completion.solution)).toBe(answerKey(ordinary(taskId).solution));
      expect(completion.evidence.kind).toBe('semantic-proof');
    }
    expect(discoveries).toBeGreaterThan(0);
    expect(adoptedProofs).toBeGreaterThan(0);
  }, 120_000);

  it('never searches for or adopts into a session this provider did not create', () => {
    const { session, view } = openSession(libraryRequest('cube-tetra-volume'));
    const foreign = Object.freeze({ ...session });
    expect(schoolProofSearchJob(foreign, view.state)).toEqual({ ok: false, reason: 'unsupported-operation' });
    expect(adoptSchoolProofs(foreign, view.state, [])).toEqual({ ok: false, reason: 'unsupported-operation' });
  });

  it('leaves ordinary solving unchanged and unmemoized-by-scope while its seam is inactive or active', () => {
    const task = LIBRARY.find((entry) => entry.id === 'cube-tetra-volume')!;
    const input = { ...libraryInput(task).input, method: 'synthetic' as const };
    // The outcome is worded afresh on each call; the memoized part is its solution.
    const kept = (outcome: ReturnType<typeof solve>) => (outcome.ok ? outcome.solution : outcome);
    const first = solve(task.kind, input);
    expect(kept(solve(task.kind, input))).toBe(kept(first));
    const seen: number[] = [];
    const scoped = withCompetitionScope({ id: 'test', collect: (pool) => seen.push(pool.candidates.length) }, () =>
      solve(task.kind, input),
    );
    expect(seen.length).toBeGreaterThanOrEqual(1);
    expect(kept(scoped)).not.toBe(kept(first));
    expect(scoped).toEqual(first);
    // The ordinary answer kept before is the one given after.
    expect(kept(solve(task.kind, input))).toBe(kept(first));
    // A scope that rejects every proof leaves no solution, and no refusal leaks into the ordinary memo.
    const refused = withCompetitionScope({ id: 'reject', accept: () => false }, () => solve(task.kind, input));
    expect(refused.ok).toBe(false);
    // So does a scope that lets no plan be searched.
    expect(withCompetitionScope({ id: 'no-plans', plans: () => false }, () => solve(task.kind, input)).ok).toBe(false);
    expect(kept(solve(task.kind, input))).toBe(kept(first));
  });

  describe('admission', () => {
    const base = () => libraryRequest('cube-tetra-volume');
    it('answers a shape probe without solving and admits only after a witness exists', () => {
      expect(probeSchoolProofExploration(base())).toEqual({ supported: true });
      expect(probeSchoolProofExploration({ ...base(), constraints: { method: 'coordinate' } })).toEqual({
        supported: false,
        reason: 'method',
      });
      expect(probeSchoolProofExploration({ ...base(), input: { ...base().input, route: { kind: 'unknown' } as never } })).toEqual({
        supported: false,
        reason: 'route',
      });
      expect(probeSchoolProofExploration({ ...base(), kind: 'volume-ratio', input: { ...base().input } }).supported).toBe(true);
    });
    it('declines a question outside the synthetic method, a method change and a question the pool does not retain', () => {
      expect(createSolutionExploration({ ...base(), constraints: { method: 'coordinate' } })).toEqual({
        status: 'unsupported',
        reason: 'method',
      });
      const classification = libraryRequest('supplement1-cube-polyhedron-kind-face-centres');
      expect(probeSchoolProofExploration(classification).supported).toBe(true);
      expect(createSolutionExploration(classification)).toEqual({ status: 'unsupported', reason: 'input' });
    });
    it('also admits a cube or box section question, which the app offers to the native entry first', () => {
      const section = libraryRequest('cube-section-triangle');
      expect(probeSchoolProofExploration(section)).toEqual({ supported: true });
      const admitted = createSolutionExploration(section);
      expect(admitted.status).toBe('ready');
      if (admitted.status === 'ready') expect(expectOk(admitted.session.advance(1)).status).toBe('ready');
    });
  });
});
