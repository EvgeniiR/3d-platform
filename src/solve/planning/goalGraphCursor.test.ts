import { expect, it } from 'vitest';
import { graphRule, R, world, X } from '../claim/core.testSupport';
import { drainInspectionCursor, INSPECTED, inspectionCursor } from '../claim/inspectionCursor';
import type { BackwardObligation, RuleSpec } from '../claim/types';
import { backwardGoalFactories, registerBackwardGoalCursor } from './goalGraphCursor';

const obligation: BackwardObligation = { binding: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, premises: [], conditions: [] };
const view = { snapshot: world(), goal: { kind: 'length-sq' as const, segment: ['A', 'C'] as const }, points: ['A', 'B', 'C', 'D'] };

it('retains exact original callback metadata, wildcard kinds and ordered explicit steps', () => {
  const open = () =>
    inspectionCursor(
      (function* () {
        yield INSPECTED;
        yield { kind: 'value' as const, value: obligation };
      })(),
    );
  const callback = registerBackwardGoalCursor(
    function* (view) {
      yield* drainInspectionCursor(open(), view.spend);
    },
    open,
    'test-cursor-v1',
  );
  const rule = { ...graphRule(obligation.binding, [R], [X]), backward: callback };
  const factory = backwardGoalFactories([rule])[0];
  expect(factory.source).toEqual({ kind: 'backward', rule: rule.id, callback });
  expect(factory.kinds).toBeUndefined();
  expect(factory.version).toBe('test-cursor-v1');
  const cursor = factory.open(view);
  expect(cursor.step()).toEqual({ kind: 'inspected' });
  expect(cursor.step()).toEqual({ kind: 'obligation', value: obligation });
  expect(cursor.step()).toEqual({ kind: 'done' });
  expect(cursor.step()).toEqual({ kind: 'done' });
  expect(() => registerBackwardGoalCursor(callback, open, 'again')).toThrow('Duplicate');
});

it('does not turn an unregistered ordinary callback into an arbitrarily long next call', () => {
  const callback: NonNullable<RuleSpec['backward']> = function* () {
    yield obligation;
  };
  const rule = { ...graphRule(obligation.binding, [R], [X]), backward: callback };
  expect(() => backwardGoalFactories([rule])).toThrow('No explicit goal cursor');
  expect([...callback({ ...view, spend: () => true })]).toEqual([obligation]);
});

it('stops a legacy drain before inspecting after a false spend and preserves the successful trace', () => {
  const trace: string[] = [];
  const open = () =>
    inspectionCursor(
      (function* () {
        yield INSPECTED;
        trace.push('inspect-first');
        yield { kind: 'value' as const, value: 1 };
        yield INSPECTED;
        trace.push('inspect-second');
        yield { kind: 'value' as const, value: 2 };
      })(),
    );
  expect([
    ...drainInspectionCursor(open(), () => {
      trace.push('spend-false');
      return false;
    }),
  ]).toEqual([]);
  expect(trace).toEqual(['spend-false']);
  trace.length = 0;
  const values = [];
  for (const value of drainInspectionCursor(open(), () => {
    trace.push('spend');
    return true;
  })) {
    values.push(value);
    trace.push(`value-${value}`);
  }
  expect(values).toEqual([1, 2]);
  expect(trace).toEqual(['spend', 'inspect-first', 'value-1', 'spend', 'inspect-second', 'value-2']);
});
