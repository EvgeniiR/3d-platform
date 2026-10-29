/** Chained and forced moves on real generic sessions through the worker's executor, and the step back that undoes a chain. */
import { describe, expect, it } from 'vitest';
import { libraryRequest, searchUntil } from '../solve/exploration/schoolProofExploration.testSupport';
import type { ExplorationRequest } from '../solve/exploration/types';
import { stepBackTarget } from './explorationChain';
import { createExplorationExecutor } from './explorationExecution';
import type { SchoolProofSearchJob } from '../solve/exploration/schoolProofSearchTypes';
import type { ExplorationClientRequest, ExplorationResponse, SchoolProofExplorationView } from './explorationProtocol';

const client = (request: ExplorationRequest): ExplorationClientRequest => ({ ...request, key: 'task', locale: 'en' });

function driver(request: ExplorationRequest) {
  const execute = createExplorationExecutor();
  let sequence = 1;
  let view: SchoolProofExplorationView;
  let job: SchoolProofSearchJob | null | undefined;
  const take = (response: ExplorationResponse): SchoolProofExplorationView => {
    if (response.type === 'view') job = response.search;
    if (response.type !== 'view' && response.type !== 'completed')
      throw Error(`Unexpected response ${response.type}${response.type === 'rejected' ? ` (${response.reason})` : ''}`);
    return (view = response.view);
  };
  take(execute({ key: 'task', epoch: 1, sequence, type: 'create', request: client(request) }));
  for (let turn = 0; turn < 8 && view!.status === 'pending'; turn++)
    take(execute({ key: 'task', epoch: 1, sequence: ++sequence, session: view!.binding.session, type: 'advance' }));
  const send = (command: Record<string, unknown>) =>
    execute({ key: 'task', epoch: 1, sequence: ++sequence, session: view!.binding.session, ...command } as never);
  return {
    get job() {
      return job;
    },
    get view() {
      return view!;
    },
    choose: (choiceId: string, through?: 'perform') => take(send({ type: 'choose', state: view!.state.id, choice: choiceId, through })),
    forced: () => take(send({ type: 'forced', state: view!.state.id })),
    backtrack: (ancestor: string) => take(send({ type: 'backtrack', state: view!.state.id, ancestor })),
    send,
  };
}

describe('a chained press', () => {
  it('chooses a construction and performs it in one command, as the two ordinary events', () => {
    const run = driver(libraryRequest('cube-section-hexagon'));
    let pressed = false;
    for (let turn = 0; turn < 120 && !pressed && run.view.status !== 'complete'; turn++) {
      const choice = run.view.choices.find(
        (candidate) =>
          candidate.kind === 'choose-method' && candidate.presentation?.operation === 'construct' && candidate.requiresKnown.every(Boolean),
      );
      if (!choice) {
        run.choose(run.view.choices[0].ref.id);
        continue;
      }
      const before = run.view.history.length;
      const after = run.choose(choice.ref.id, 'perform');
      expect(after.history.slice(before).map((event) => event.kind)).toEqual(['choose-method', 'perform']);
      expect(after.history.slice(before).every((event) => !event.automatic)).toBe(true);
      expect(JSON.stringify(after.history[before].target)).toBe(JSON.stringify(after.history[before + 1].target));
      // One step back undoes the whole press.
      expect(stepBackTarget(after.history, 'root')).toBe(before === 0 ? 'root' : after.history[before - 1].state.id);
      pressed = true;
    }
    expect(pressed).toBe(true);
  }, 120_000);

  it('only chooses a method whose requirements are still open', () => {
    const run = driver(libraryRequest('prism6-diagonals'));
    const before = run.view.history.length;
    const after = run.choose(run.view.choices[0].ref.id, 'perform');
    expect(after.history.slice(before).map((event) => event.kind)).toEqual(['choose-method']);
  }, 120_000);
});

describe('on to the next choice', () => {
  it('takes every move that needs no decision and stops at a choice between ways or at the end', () => {
    const run = driver(libraryRequest('cube-section-hexagon'));
    let rounds = 0;
    for (; run.view.status !== 'complete' && rounds < 12; rounds++) {
      const before = run.view.history.length;
      const after = run.forced();
      expect(after.history.length - before).toBeLessThanOrEqual(24);
      expect(after.history.slice(before).every((event) => !event.automatic)).toBe(true);
      if (after.history.length === before) {
        // Refused to move: the active goal offers a decision.
        expect(after.choices.length).toBeGreaterThanOrEqual(2);
        run.choose(after.choices[0].ref.id);
      } else if (after.status !== 'complete') {
        // Stopped by the limit or at a decision.
        expect(after.history.length - before === 24 || after.choices.length !== 1).toBe(true);
      }
    }
    expect(run.view.status).toBe('complete');
    expect(run.view.outline!.nodes.every((node) => node.status === 'proved' || node.status === 'given')).toBe(true);
    const completed = run.send({ type: 'complete', state: run.view.state.id });
    expect(completed.type).toBe('completed');
  }, 240_000);

  it('does not move at a goal with several ways', async () => {
    const request = libraryRequest('prism6-diagonals');
    const run = driver(request);
    const job = run.job!;
    let diagnostics: unknown;
    const found = await searchUntil(request, job, (batch, outcome) => {
      diagnostics = { end: outcome.end, work: outcome.diagnostics };
      return batch.length > 0;
    });
    expect(found.length, JSON.stringify(diagnostics)).toBeGreaterThan(0);
    const adopted = run.send({ type: 'adopt', state: run.view.state.id, job: 1, proofs: structuredClone([...found]) });
    expect(adopted).toMatchObject({ type: 'adopted', stale: false });
    expect((adopted as Extract<ExplorationResponse, { type: 'adopted' }>).adopted).toBeGreaterThan(0);
    let before = (adopted as Extract<ExplorationResponse, { type: 'adopted' }>).view!;
    // Common final definitions precede the meaningful choice between prerequisite arguments.
    for (let turn = 0; before.choices.length === 1 && before.status !== 'complete' && turn < 12; turn++) before = run.forced();
    const ways = before.choices.length;
    expect(ways).toBeGreaterThanOrEqual(2);
    const after = run.forced();
    expect(after.history).toHaveLength(before.history.length);
    expect(after.choices).toHaveLength(ways);
    // Once a way is chosen, its single-way requirements are taken without another press.
    const chosen = run.choose(after.choices[0].ref.id);
    const moved = run.forced();
    expect(moved.history.length).toBeGreaterThan(chosen.history.length);
    expect(moved.status === 'complete' || moved.choices.length !== 1).toBe(true);
  }, 120_000);

  it('rejects a state the session never issued', () => {
    const run = driver(libraryRequest('prism6-diagonals'));
    expect(run.send({ type: 'forced', state: 'nope' })).toMatchObject({ type: 'rejected', reason: 'foreign-handle' });
  }, 120_000);
});

describe('step back', () => {
  const event = (kind: 'choose-method' | 'perform', target: string, id: string) =>
    ({ kind, target, state: { kind: 'state', id } }) as never;
  it('undoes the last event, or the pair of events one press made at one goal', () => {
    expect(stepBackTarget([], 'root')).toBeNull();
    expect(stepBackTarget([event('choose-method', 'g', 's1')], 'root')).toBe('root');
    expect(stepBackTarget([event('choose-method', 'g', 's1'), event('perform', 'g', 's2')], 'root')).toBe('root');
    expect(stepBackTarget([event('choose-method', 'g', 's1'), event('choose-method', 'h', 's2')], 'root')).toBe('s1');
    expect(
      stepBackTarget([event('choose-method', 'g', 's1'), event('choose-method', 'h', 's2'), event('perform', 'h', 's3')], 'root'),
    ).toBe('s1');
    expect(
      stepBackTarget([event('choose-method', 'g', 's1'), event('choose-method', 'h', 's2'), event('perform', 'g', 's3')], 'root'),
    ).toBe('s2');
  });
});
