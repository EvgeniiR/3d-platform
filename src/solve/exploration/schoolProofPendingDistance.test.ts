/** Real source preparation and prolonged search after an ordinary execution allowance yields no witness. */
import { afterEach, expect, it, vi } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { RAD_ZERO } from '../../math/rad';
import { activeCompetitionScope, withCompetitionScope } from '../claim/competitionScope';
import type { TaskKind } from '../types';
import type { ExplorationRequest } from './types';
import { adoptSchoolProofs, createSolutionExploration, schoolProofSearchJob } from './index';
import { searchStateOf, searchWave } from './schoolProofSearch';
import { expectOk, walkToCompletion } from './schoolProofExploration.testSupport';

const control = vi.hoisted(() => ({ quickPaused: false }));
vi.mock('../solvers', async (original) => {
  const actual = await original<typeof import('../solvers')>();
  return {
    ...actual,
    solve: (...args: Parameters<typeof actual.solve>) =>
      control.quickPaused
        ? withCompetitionScope({ ...activeCompetitionScope()!, id: 'paused-quick', scale: 0 }, () => actual.solve(...args))
        : actual.solve(...args),
  };
});
afterEach(() => {
  control.quickPaused = false;
});

const cases: readonly { readonly kind: TaskKind; readonly slots: Record<string, string[]> }[] = [
  { kind: 'distance-point-line', slots: { point: ['A'], line: ['B', 'D'] } },
  { kind: 'distance-point-plane', slots: { point: ['C1'], plane: ['A', 'B', 'C'] } },
  { kind: 'distance-skew-lines', slots: { l1: ['A', 'B'], l2: ['C', 'C1'] } },
];

it.each(cases)('opens the unanswered $kind target and adopts only a freshly checked later witness', async ({ kind, slots }) => {
  const request: ExplorationRequest = {
    kind,
    input: { ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots }), method: 'synthetic' },
    constraints: { method: 'synthetic' },
  };
  control.quickPaused = true;
  const admission = createSolutionExploration(request);
  control.quickPaused = false;
  expect(admission.status).toBe('ready');
  if (admission.status !== 'ready') throw Error('Source-supported pending target was refused');
  const { session } = admission;
  const view = expectOk(session.view());
  expect(view.status).toBe('inconclusive');
  expect(view.continuation.witnesses).toBe(0);
  expect(view.givens).toEqual([]);
  expect(view.choices).toEqual([]);
  expect(view.openGoals).toHaveLength(1);
  expect(view.openGoals[0].quantity.claim).toHaveProperty('value', RAD_ZERO);
  const job = expectOk(schoolProofSearchJob(session, view.state));
  expect(job.known).toEqual([]);
  expect(job.performed).toEqual([]);
  const state = searchStateOf(job);
  let found = false;
  for (let slice = 1; slice <= 20_000; slice++) {
    const result = searchWave(request, job, state, slice);
    if (slice % 16 === 0) await yieldSweep();
    if (result.found.length) {
      if (process.env.SOLVER_RESEARCH_DIAGNOSTICS === '1')
        console.log(
          JSON.stringify({
            kind,
            firstPublication: result.diagnostics,
            found: result.found.length,
            newChoices: result.newChoices,
            alternatives: result.alternativeWitnesses ?? 0,
            ranks: [...state.incumbents.values()].map(({ objective, cost }) => ({ objective, cost })),
          }),
        );
      const forged = expectOk(adoptSchoolProofs(session, view.state, [{ ...result.found[0], store: {} }]));
      expect(forged.adoption.adopted).toBe(0);
      expect(forged.view.continuation.witnesses).toBe(0);
      expect(forged.view.choices).toEqual([]);
      const adopted = expectOk(adoptSchoolProofs(session, view.state, structuredClone([...result.found])));
      expect(adopted.adoption.adopted).toBeGreaterThan(0);
      expect(adopted.adoption.refused).toEqual([]);
      const done = walkToCompletion(session, adopted.view);
      expect(expectOk(session.complete(done.state)).evidence.kind).toBe('semantic-proof');
      found = true;
      break;
    }
    if (result.end) break;
  }
  expect(
    found,
    stableKey({
      primary: job.primary,
      root: job.root,
      pending: state.session.pending,
      capacity: state.session.capacityReached,
      outcomes: state.session.outcomes.map((outcome) => {
        const result = outcome as { status: string; search?: string };
        return { status: result.status, search: result.search };
      }),
    }),
  ).toBe(true);
});

it('refuses a source mismatch instead of admitting its unanswered target', () => {
  const scene = templateScene('cube', { a: '4' });
  const assembled = assembleSolveInput({ scene, slots: { point: ['A'], line: ['B', 'D'] } });
  const request: ExplorationRequest = {
    kind: 'distance-point-line',
    input: {
      ...assembled,
      method: 'synthetic',
      slots: {
        ...assembled.slots,
        point: [{ ...assembled.slots.point![0], position: assembled.slots.line![0].position }],
      },
    },
    constraints: { method: 'synthetic' },
  };
  control.quickPaused = true;
  expect(createSolutionExploration(request)).toEqual({ status: 'unsupported', reason: 'input' });
});

it('retains source-admitted target metadata before a generation cursor emits its first plan', async () => {
  const { createGenerationSession } = await import('../planning/generationSession');
  const { preparePointLine } = await import('../pointLine/prepare');
  const generation = createGenerationSession();
  generation.beginSlice(1);
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['A'], line: ['B', 'D'] } }),
    method: 'synthetic' as const,
  };
  const prepared = withCompetitionScope({ id: 'pending-generation-source', generation }, () => preparePointLine(input));
  expect(prepared.status).toBe('outside-framework');
  if (prepared.status !== 'outside-framework') throw Error('Expected a not-yet-emitted generation prefix');
  expect(prepared.pending?.question).toEqual({ kind: 'distance-point-line', point: 'A', line: ['B', 'D'] });
  expect(prepared.pending?.snapshot.points.A.origin).toBe('given');
});
