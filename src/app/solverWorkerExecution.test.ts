import { describe, expect, it, vi } from 'vitest';
import type { SolveOutcome } from '../solve/types';
import type { SolverExecutionOptions } from './solverExecution';
import type { SolverCommand, SolverResponse } from './solverProtocol';
import { createSolverWorkerExecution } from './solverWorkerExecution';

const command = (key = 'A'): SolverCommand => ({
  id: key === 'A' ? 1 : 2,
  request: { key, locale: 'ru', kind: 'segment-length', input: { slots: {}, faces: [], method: 'synthetic' } },
});
const searching: SolveOutcome = { ok: false, error: 'Still searching' };
const proved: SolveOutcome = { ok: true, solution: { question: 'Checked result', answerTex: '1', steps: [], cues: [], warnings: [] } };

/** The host answers each command with the next outcome; `searching` stands for a solve its clock handed back. */
function harness(outcomes: SolveOutcome[]) {
  const pending = new Map<number, () => void>();
  const posts: SolverResponse[] = [];
  const calls: { command: SolverCommand; options?: SolverExecutionOptions }[] = [];
  let timer = 0;
  const cancel = vi.fn((id: unknown) => {
    pending.delete(id as number);
  });
  const owner = createSolverWorkerExecution({
    execute(asked, publish, options) {
      calls.push({ command: asked, options });
      const outcome = outcomes.shift() ?? proved;
      const binding = { id: asked.id, key: asked.request.key };
      publish({ ...binding, type: 'selected', outcome });
      publish({ ...binding, type: 'methods', methods: [], ...(outcome === searching ? { continuing: true } : {}) });
    },
    post: (response) => posts.push(response),
    schedule(callback) {
      const id = ++timer;
      pending.set(id, callback);
      return id;
    },
    cancel,
  });
  const next = () => {
    const [id, callback] = pending.entries().next().value!;
    pending.delete(id);
    callback();
  };
  return { owner, pending, posts, calls, cancel, next };
}

describe('worker continuation', () => {
  it('finishes a handed-back solve by one resume and publishes its proof before availability', () => {
    const h = harness([searching, proved]);
    const asked = command();
    h.owner.handle(asked);
    expect(h.posts.at(-1)).toMatchObject({ type: 'methods', continuing: true });
    h.next();
    expect(h.posts.slice(-2)).toMatchObject([
      { id: 1, key: 'A', type: 'continued', outcome: proved },
      { type: 'methods', methods: [] },
    ]);
    expect(h.pending.size).toBe(0);
    expect(h.calls).toEqual([
      { command: asked, options: undefined },
      { command: asked, options: { resume: true } },
    ]);
  });

  it('resumes nothing after a finished solve, a refusal included', () => {
    for (const outcome of [proved, { ok: false as const, error: 'Refused' }]) {
      const h = harness([outcome]);
      h.owner.handle(command());
      expect(h.pending.size).toBe(0);
      expect(h.calls).toHaveLength(1);
    }
  });

  it('cancels old scheduled work on a new source or locale and suppresses a queued old callback', () => {
    for (const locale of ['ru', 'en'] as const) {
      const h = harness([searching, proved]);
      h.owner.handle(command());
      const stale = h.pending.values().next().value!;
      const next = command('B');
      next.request.locale = locale;
      h.owner.handle(next);
      expect(h.cancel).toHaveBeenCalledOnce();
      const published = h.posts.length;
      stale();
      expect(h.posts).toHaveLength(published);
      expect(h.calls).toHaveLength(2);
      expect(h.posts.at(-1)).toMatchObject({ id: 2, key: 'B', type: 'methods' });
    }
  });

  it('disposes scheduled work without admitting later commands', () => {
    const h = harness([searching]);
    h.owner.handle(command());
    const stale = h.pending.values().next().value!;
    h.owner.dispose();
    stale();
    h.owner.handle(command('B'));
    expect(h.calls).toHaveLength(1);
    expect(h.pending.size).toBe(0);
  });
});
