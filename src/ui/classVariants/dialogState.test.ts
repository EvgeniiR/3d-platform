import { describe, expect, it } from 'vitest';
import type { ClassVariantsSet } from '../../app/document';
import type { ClassVariant, ClassVariantsResult, ClassVariantsTask } from '../../tasks/classVariants';
import {
  adoptsCount,
  dialogReducer,
  hasSearched,
  initialDialogState,
  isExternalStoredChange,
  isLiveRun,
  parseCount,
  settleSearch,
  type DialogAction,
  type DialogState,
  type Search,
} from './dialogState';

const task = { id: 'task' } as unknown as ClassVariantsTask;
const otherTask = { id: 'other' } as unknown as ClassVariantsTask;
const variant = (number: number) => ({ number }) as unknown as ClassVariant;
const set = (count: number) => ({ count }) as unknown as ClassVariantsSet;
const NO_STATS = { rejectedByStepGate: 0, stepValuesCompared: 0, stepValuesSkipped: 0, secondSweepTried: 0 };

function run(actions: DialogAction[], from: DialogState = initialDialogState(null)): DialogState {
  return actions.reduce(dialogReducer, from);
}

describe('settleSearch', () => {
  const ok = (n: number): ClassVariantsResult => ({
    ok: true,
    variants: Array.from({ length: n }, (_, i) => variant(i + 1)),
    requested: 4,
    tried: 9,
    stats: NO_STATS,
  });
  const failed = (code: 'aborted' | 'too-few' | 'no-template', n = 0): ClassVariantsResult => ({
    ok: false,
    code,
    found: n,
    tried: 5,
    stats: NO_STATS,
    variants: Array.from({ length: n }, (_, i) => variant(i + 1)),
  });

  it('shows a finished search, a short one and a refusal', () => {
    expect(settleSearch(ok(4), false, 4, task)).toMatchObject({ phase: 'done', count: 4 });
    expect(settleSearch(failed('too-few', 1), false, 4, task)).toMatchObject({ phase: 'few' });
    expect(settleSearch(failed('no-template'), false, 4, task)).toEqual({ phase: 'refused', code: 'no-template' });
  });

  it('takes what was found when the teacher stopped the search, and shows nothing for any other abort', () => {
    expect(settleSearch(failed('aborted', 3), false, 4, task)).toBeNull();
    expect(settleSearch(failed('aborted', 3), true, 4, task)).toMatchObject({ phase: 'done' });
    expect(settleSearch(failed('aborted', 1), true, 4, task)).toMatchObject({ phase: 'few' });
  });
});

describe('the opening search', () => {
  it('moves from running to a result of the live run', () => {
    const started = run([{ type: 'search-started', count: 4 }]);
    expect(started.search).toEqual({ phase: 'running', accepted: 0, target: 4 });
    const progressed = run([{ type: 'search-progress', run: started.run!, accepted: 2, target: 4 }], started);
    expect(progressed.search).toEqual({ phase: 'running', accepted: 2, target: 4 });
    const outcome: Search = { phase: 'done', variants: [variant(1)], count: 4, task };
    const finished = run([{ type: 'search-finished', run: started.run!, outcome, task, count: 4 }], progressed);
    expect(finished.search).toBe(outcome);
    expect(hasSearched(finished, task, 4)).toBe(true);
    expect(hasSearched(finished, task, 5)).toBe(false);
    expect(hasSearched(finished, otherTask, 4)).toBe(false);
  });

  it('rejects the progress and the result of a run that is no longer live', () => {
    const first = run([{ type: 'search-started', count: 4 }]);
    const second = run([{ type: 'search-started', count: 5 }], first);
    expect(isLiveRun(second, first.run!)).toBe(false);
    const outcome: Search = { phase: 'done', variants: [], count: 4, task };
    expect(dialogReducer(second, { type: 'search-progress', run: first.run!, accepted: 3, target: 4 })).toBe(second);
    expect(dialogReducer(second, { type: 'search-finished', run: first.run!, outcome, task, count: 4 })).toBe(second);

    const dropped = dialogReducer(second, { type: 'search-dropped' });
    expect(dropped.run).toBeNull();
    const late: DialogAction = { type: 'search-finished', run: second.run!, outcome, task, count: 5 };
    expect(dialogReducer(dropped, late)).toBe(dropped);
    expect(dialogReducer(dropped, { type: 'search-progress', run: second.run!, accepted: 1, target: 5 })).toBe(dropped);
  });

  it('ignores progress that arrives after the result', () => {
    const started = run([{ type: 'search-started', count: 4 }]);
    const outcome: Search = { phase: 'refused', code: 'no-template' };
    const finished = dialogReducer(started, { type: 'search-finished', run: started.run!, outcome, task, count: 4 });
    expect(dialogReducer(finished, { type: 'search-progress', run: started.run!, accepted: 1, target: 4 })).toBe(finished);
  });

  it('remembers a stop request for the live run only, and a new run forgets it', () => {
    expect(dialogReducer(initialDialogState(null), { type: 'search-stop' }).stopping).toBe(false);
    const stopping = run([{ type: 'search-started', count: 4 }, { type: 'search-stop' }]);
    expect(stopping.stopping).toBe(true);
    expect(dialogReducer(stopping, { type: 'search-started', count: 4 }).stopping).toBe(false);
    expect(dialogReducer(stopping, { type: 'search-dropped' }).stopping).toBe(false);
  });
});

describe('the number-of-variants field', () => {
  it('parses a whole number in range only', () => {
    expect(parseCount('4')).toBe(4);
    expect(parseCount(' 4 ')).toBe(4);
    expect(parseCount('0')).toBeNull();
    expect(parseCount('4.5')).toBeNull();
    expect(parseCount('')).toBeNull();
    expect(parseCount('99999')).toBeNull();
  });

  it('drops a request made for an older revision, and a typed change withdraws the pending one', () => {
    const typed = run([{ type: 'count-typed', text: '5' }]);
    expect(typed.count.revision).toBe(1);
    const requested = dialogReducer(typed, { type: 'count-requested', value: 5, revision: 1 });
    expect(requested.count.request).toEqual({ value: 5, revision: 1 });
    expect(dialogReducer(typed, { type: 'count-requested', value: 4, revision: 0 })).toBe(typed);
    expect(dialogReducer(requested, { type: 'count-typed', text: '6' }).count.request).toBeNull();
  });

  it('forgets an attempt when the field is reset to a number', () => {
    const attempted = run([
      { type: 'count-typed', text: '9' },
      { type: 'count-attempted', revision: 1 },
    ]);
    expect(attempted.count.attempted).toBe(1);
    const reset = dialogReducer(attempted, { type: 'count-reset', value: 4 });
    expect(reset.count).toEqual({ text: '4', revision: 2, request: null, attempted: null });
  });

  it('puts a written number into the field only if the field is still where the work began', () => {
    const state = run([{ type: 'count-typed', text: '5' }]);
    expect(adoptsCount(state, 6, 4, { revision: 1, count: 5 })).toBe(true);
    expect(adoptsCount(state, 4, 4, { revision: 1, count: 5 })).toBe(false);
    expect(adoptsCount(state, 6, 4, { revision: 0, count: 5 })).toBe(false);
    expect(adoptsCount(state, 6, 4, { revision: 1, count: 4 })).toBe(false);
  });
});

describe('the stored set coming back', () => {
  const mine = set(4);
  const theirs = set(4);

  it('tells the dialog its own write from a change made elsewhere', () => {
    const waiting = run([{ type: 'store-expected', set: mine }]);
    expect(isExternalStoredChange(waiting, mine)).toBe(false);
    expect(isExternalStoredChange(waiting, theirs)).toBe(true);
    expect(isExternalStoredChange(waiting, null)).toBe(false); // still the set the dialog last saw (none)
    // The same set seen again is no change at all.
    expect(isExternalStoredChange(initialDialogState(theirs), theirs)).toBe(false);
  });

  it('keeps the work and the field on its own write, and cancels both on an outside change', () => {
    const busy = run([
      { type: 'count-typed', text: '9' },
      { type: 'operation-started', operation: { kind: 'fill' } },
      { type: 'store-expected', set: mine },
    ]);
    const own = dialogReducer(busy, { type: 'stored-changed', stored: mine, settingsCount: 4 });
    expect(own.operation).toEqual({ kind: 'fill' });
    expect(own.count.text).toBe('9');
    expect(own.expectedStored).toBeUndefined();
    expect(own.seenStored).toBe(mine);

    const outside = dialogReducer(busy, { type: 'stored-changed', stored: theirs, settingsCount: 6 });
    expect(outside.operation).toBeNull();
    expect(outside.count).toMatchObject({ text: '6', request: null, attempted: null });
  });

  it('does nothing when the set has not changed', () => {
    const state = initialDialogState(set(4));
    expect(dialogReducer(state, { type: 'stored-changed', stored: state.seenStored, settingsCount: 4 })).toBe(state);
  });
});

describe('edits of a stored set', () => {
  it('runs one operation at a time, tracks progress of a new search only, and clears the notice when it starts', () => {
    const noticed = run([{ type: 'notice', notice: { tone: 'info', lines: ['x'] } }]);
    expect(dialogReducer(noticed, { type: 'operation-progress', accepted: 1, target: 4 })).toBe(noticed);
    const replacing = dialogReducer(noticed, { type: 'operation-started', operation: { kind: 'replace' } });
    expect(replacing.notice).toBeNull();
    expect(dialogReducer(replacing, { type: 'operation-progress', accepted: 1, target: 4 })).toBe(replacing);
    const again = dialogReducer(replacing, { type: 'operation-started', operation: { kind: 'again', accepted: 0, target: 4 } });
    expect(dialogReducer(again, { type: 'operation-progress', accepted: 2, target: 4 }).operation).toEqual({
      kind: 'again',
      accepted: 2,
      target: 4,
    });
    expect(dialogReducer(again, { type: 'operation-ended' }).operation).toBeNull();
  });

  it('cancels what is under way, offered or said when the task changes, and keeps the state when there is none', () => {
    const idle = initialDialogState(null);
    expect(dialogReducer(idle, { type: 'task-changed' })).toBe(idle);
    const busy = run([
      { type: 'operation-started', operation: { kind: 'fill' } },
      { type: 'adding', open: true },
      { type: 'edited', edit: { previous: null, result: set(4) } },
      { type: 'notice', notice: { tone: 'warning', lines: ['x'] } },
    ]);
    expect(dialogReducer(busy, { type: 'task-changed' })).toMatchObject({ operation: null, adding: false, notice: null, lastEdit: null });
  });

  it('forgets the edit that was undone and what was said about it', () => {
    const edited = run([
      { type: 'edited', edit: { previous: null, result: set(4) } },
      { type: 'notice', notice: { tone: 'info', lines: ['x'] } },
    ]);
    expect(dialogReducer(edited, { type: 'undone' })).toMatchObject({ lastEdit: null, notice: null });
  });
});
