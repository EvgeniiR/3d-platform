/** The shared guided-session lifecycle, exercised through real generic sessions: handle authority, capacity, cancellation. */
import { describe, expect, it } from 'vitest';
import { createSolutionExploration } from './index';
import { expectOk, libraryRequest, openSearchedSession, openSession } from './schoolProofExploration.testSupport';

const TASK = 'cube-line-plane';

describe('guided school-proof session lifecycle', () => {
  it('rejects forged, cross-session and stale handles and forbids an unrelated backtrack', () => {
    const first = openSearchedSession(libraryRequest(TASK)),
      second = openSession(libraryRequest(TASK));
    const choice = first.view.choices[0];
    expect(first.session.choose(first.view.state, second.view.choices[0].ref)).toEqual({ ok: false, reason: 'foreign-handle' });
    expect(first.session.choose(first.view.state, JSON.parse(JSON.stringify(choice.ref)))).toEqual({ ok: false, reason: 'foreign-handle' });
    const next = expectOk(first.session.choose(first.view.state, choice.ref));
    expect(first.session.choose(next.state, choice.ref)).toEqual({ ok: false, reason: 'stale-choice' });
    const back = expectOk(first.session.backtrack(next.state, first.view.state));
    expect(first.session.choose(back.state, choice.ref)).toEqual({ ok: false, reason: 'stale-choice' });
    expect(back.choices.length).toBeGreaterThanOrEqual(2);
    const alternative = expectOk(first.session.choose(back.state, back.choices[1].ref));
    expect(first.session.backtrack(alternative.state, next.state)).toEqual({ ok: false, reason: 'not-an-ancestor' });
  });

  it('refuses a step beyond the lifetime state budget and leaves the session exactly as it was', () => {
    const { session, view } = openSession({ ...libraryRequest(TASK), options: { limits: { states: 1 } } });
    expect(session.choose(view.state, view.choices[0].ref)).toEqual({ ok: false, reason: 'capacity' });
    const after = expectOk(session.view());
    expect(after.state).toBe(view.state);
    expect(after.history).toEqual(view.history);
    expect(after.accounting.states).toBe(view.accounting.states);
  });

  it('declines a session without acquisition budget and makes cancellation terminal', () => {
    const limited = createSolutionExploration({ ...libraryRequest(TASK), options: { limits: { jobs: 0 } } });
    expect(limited).toEqual({ status: 'unsupported', reason: 'input' });
    const { session, view } = openSession(libraryRequest(TASK));
    session.cancel();
    expect(session.advance()).toEqual({ ok: false, reason: 'cancelled' });
    expect(session.choose(view.state, view.choices[0].ref)).toEqual({ ok: false, reason: 'cancelled' });
    expect(session.complete(view.state)).toEqual({ ok: false, reason: 'cancelled' });
  });

  it('declines other methods and refuses limits above the defaults', () => {
    expect(createSolutionExploration({ ...libraryRequest(TASK), constraints: { method: 'coordinate' } })).toEqual({
      status: 'unsupported',
      reason: 'method',
    });
    expect(createSolutionExploration({ ...libraryRequest(TASK), options: { limits: { macros: 129 } } })).toEqual({
      status: 'unsupported',
      reason: 'input',
    });
  });

  it('admits a proof of more than 64 macros within the default budget', () => {
    expect(openSession(libraryRequest('supplement1-cube-hexagon')).view.status).toBe('ready');
  }, 120_000);
});
