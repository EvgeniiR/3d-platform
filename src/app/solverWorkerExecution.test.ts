import { describe, expect, it, vi } from 'vitest';
import type { SolveOutcome } from '../solve/types';
import type { SolverExecutionSlice } from './solverExecution';
import type { SolverCommand, SolverResponse } from './solverProtocol';
import { createSolverWorkerExecution } from './solverWorkerExecution';

const command = (key = 'A'): SolverCommand => ({ id: key === 'A' ? 1 : 2,
  request: { key, locale: 'ru', kind: 'segment-length', input: { slots: {}, faces: [], method: 'synthetic' } } });
const failed = (turn: number, owner = 'same-source'): SolveOutcome => ({ ok: false, error: 'No checked proof yet', search: {
  status: 'searched', family: 'fixture', outcome: 'not-found', completion: 'bounded', stats: {} as never, attempts: [],
  lifecycle: { id: owner, turns: turn, revision: turn, cancelled: false, checked: turn, sourceWork: turn, extractionWork: turn },
} });
const proved: SolveOutcome = { ok: true, solution: { question: 'Checked result', answerTex: '1', steps: [], cues: [], warnings: [] } };

function harness(outcomes: SolveOutcome[]) {
  const pending = new Map<number, () => void>();
  const posts: SolverResponse[] = [];
  const calls: { command: SolverCommand; slice?: SolverExecutionSlice }[] = [];
  let timer = 0;
  const cancel = vi.fn((id: unknown) => { pending.delete(id as number); });
  const owner = createSolverWorkerExecution({
    execute(asked, publish, slice) {
      calls.push({ command: asked, slice });
      const outcome = outcomes.shift() ?? failed(calls.length);
      const binding = { id: asked.id, key: asked.request.key };
      publish({ ...binding, type: 'selected', outcome });
      publish({ ...binding, type: 'methods', methods: [] });
    },
    post: (response) => posts.push(response),
    schedule(callback) { const id = ++timer; pending.set(id, callback); return id; },
    cancel,
  });
  const next = () => {
    const [id, callback] = pending.entries().next().value!;
    pending.delete(id);
    callback();
  };
  return { owner, pending, posts, calls, cancel, next };
}

describe('ordinary worker continuation', () => {
  it('continues one failed source with short slices and publishes the first complete proof once', () => {
    const h = harness([failed(1), failed(2), proved]);
    const asked = command();
    h.owner.handle(asked);
    expect(h.posts.at(-1)).toMatchObject({ type: 'methods', continuing: true });
    h.next();
    expect(h.posts.at(-1)).toMatchObject({ type: 'continued', outcome: { ok: false }, continuing: true });
    h.next();
    expect(h.posts.at(-1)).toMatchObject({ id: 1, key: 'A', type: 'continued', outcome: proved, continuing: false });
    expect(h.pending.size).toBe(0);
    expect(h.calls.every((call) => call.command === asked)).toBe(true);
    expect(h.calls.slice(1).every((call) => call.slice?.resume === true && call.slice.milliseconds! > 0 && call.slice.milliseconds! < 2500)).toBe(true);
  });

  it('never searches after a successful or deliberately selected argument', () => {
    for (const selection of [undefined, { kind: 'ordinary' as const }, { kind: 'argument' as const, argument: {} as never, check: 'restore' as const }]) {
      const h = harness([selection?.kind === 'argument' ? failed(1) : proved]);
      const asked = command();
      asked.request.selection = selection;
      h.owner.handle(asked);
      expect(h.pending.size).toBe(0);
      expect(h.calls).toHaveLength(1);
      expect(h.posts.at(-1)).toMatchObject({ type: 'methods', continuing: false });
    }
  });

  it('cancels old scheduled work on a new source or locale and suppresses a queued old callback', () => {
    for (const locale of ['ru', 'en'] as const) {
      const h = harness([failed(1), proved]);
      h.owner.handle(command());
      const stale = h.pending.values().next().value!;
      const next = command('B'); next.request.locale = locale;
      h.owner.handle(next);
      expect(h.cancel).toHaveBeenCalledOnce();
      const published = h.posts.length;
      stale();
      expect(h.posts).toHaveLength(published);
      expect(h.calls).toHaveLength(2);
      expect(h.posts.at(-1)).toMatchObject({ id: 2, key: 'B', type: 'methods', continuing: false });
    }
  });

  it('stops on exhausted discovery, a changed source owner, or no mathematical progress', () => {
    const exhausted = failed(1);
    if (exhausted.search?.status !== 'searched') throw Error('Expected searched fixture');
    const h0 = harness([{ ...exhausted, search: { ...exhausted.search, completion: 'exhausted' } }]);
    h0.owner.handle(command());
    expect(h0.pending.size).toBe(0);
    for (const outcome of [failed(1), failed(2, 'another-owner')]) {
      const h = harness([failed(1), outcome]);
      h.owner.handle(command()); h.next();
      expect(h.posts.at(-1)).toMatchObject({ type: 'continued', continuing: false });
      expect(h.pending.size).toBe(0);
    }
  });

  it('bounds continuing work even when every slice reports progress', () => {
    const h = harness([]);
    h.owner.handle(command());
    for (let turn = 0; h.pending.size && turn < 20; turn++) h.next();
    expect(h.pending.size).toBe(0);
    expect(h.calls.length).toBeGreaterThan(1);
    expect(h.calls.length).toBeLessThanOrEqual(20);
    expect(h.posts.at(-1)).toMatchObject({ type: 'continued', continuing: false });
  });

  it('disposes scheduled work without admitting later commands', () => {
    const h = harness([failed(1)]);
    h.owner.handle(command());
    const stale = h.pending.values().next().value!;
    h.owner.dispose(); stale(); h.owner.handle(command('B'));
    expect(h.calls).toHaveLength(1);
    expect(h.pending.size).toBe(0);
  });
});
