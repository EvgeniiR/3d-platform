import { expect, it } from 'vitest';
import { createGenerationSession } from './generationSession';

it('resumes declaration producers without redoing work and appends completed plans', () => {
  const session = createGenerationSession();
  let calls = 0;
  const make = function* () {
    calls++;
    for (let at = 0; at < 3; at++) {
      yield { kind: 'work' as const, used: 1 };
      yield { kind: 'plan' as const, plan: at };
    }
  };
  const retained: number[] = [];
  while (retained.length < 3) {
    session.beginSlice(1);
    const progress = session.advance('test', 'source', make);
    retained.splice(0, retained.length, ...progress.plans);
  }
  expect(retained).toEqual([0, 1, 2]);
  expect(session.work).toBe(3);
  expect(calls).toBe(1);
  session.beginSlice(1);
  expect(session.advance('test', 'source', make).pending).toBe(false);
  expect(session.pending).toBe(false);
});

it('resource-pauses with the pending declaration retained instead of claiming generation exhaustion', () => {
  const session = createGenerationSession(1);
  let produced = 0;
  const make = function* () {
    for (let at = 0; at < 3; at++) {
      produced++;
      yield { kind: 'plan' as const, plan: at };
    }
  };
  const first = session.advance('test', 'source', make);
  expect(first.plans).toEqual([0]);
  expect(first.pending).toBe(true);
  expect(first.resourcePause).toBe('generation-plans');
  session.beginSlice();
  expect(session.advance('test', 'source', make)).toEqual(first);
  expect(produced).toBe(2);
  expect(session.pending).toBe(true);
});

it('keeps another producer runnable after one source or world reaches its local capacity', () => {
  const session = createGenerationSession();
  session.advance('blocked', 'source', function* () {
    yield { kind: 'resource-pause', reason: 'world-frontiers:alternatives' };
  });
  expect(session.capacityReached).toBe(false);
  session.advance('ready', 'source', function* () {
    yield { kind: 'work', used: 129 };
    yield { kind: 'plan', plan: 'later' };
  });
  expect(session.runnable).toBe(true);
  session.beginSlice();
  expect(
    session.advance('ready', 'source', function* () {
      throw Error('Cursor restarted');
    }).plans,
  ).toEqual(['later']);
  expect(session.runnable).toBe(false);
  expect(session.pending).toBe(true);
  expect(session.capacityReached).toBe(false);
});
