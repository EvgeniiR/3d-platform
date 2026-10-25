import { describe, expect, it } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { stableKey } from '../claim/identity';
import { preparePosition } from './prepare';
import type { PositionKind } from './types';

const input = (slots: Record<string, string[]>, dimensions = { a: '3', b: '4', c: '5' }) => ({
  ...assembleSolveInput({ scene: templateScene('box', dimensions), slots }),
  method: 'synthetic' as const,
});

describe('native strict-position preparation', () => {
  it('declares role-based parallel partitions for independent dimensions and every native face spelling', () => {
    for (const dimensions of [
      { a: '2/3', b: '7', c: 'sqrt(2)' },
      { a: '5', b: '1/3', c: '2' },
    ]) {
      for (const omitted of ['D', 'C', 'C1', 'D1']) {
        const plane = ['D', 'C', 'C1', 'D1'].filter((p) => p !== omitted);
        for (const spelling of [plane, [...plane].reverse()]) {
          const prepared = preparePosition('prove-line-plane-parallel', input({ line: ['A1', 'A'], plane: spelling }, dimensions));
          expect(prepared.status).toBe('ready');
          if (prepared.status !== 'ready') throw new Error(prepared.status);
          expect(prepared.question).toMatchObject({ line: ['A1', 'A'] });
          expect(prepared.plans.length).toBeGreaterThan(0);
          expect(prepared.plans.length).toBeLessThanOrEqual(8);
          expect(new Set(prepared.plans.map((plan) => plan.recipe.id)).size).toBe(prepared.plans.length);
          expect(prepared.plans[0].recipe.auxiliaries).toEqual({});
          expect(prepared.plans[0].recipe.ruleIds).toContain('position.native-outside');
        }
      }
      expect(
        preparePosition('prove-planes-parallel', input({ plane1: ['A', 'D', 'D1'], plane2: ['B1', 'C1', 'B'] }, dimensions)).status,
      ).toBe('ready');
      expect(preparePosition('lines-position', input({ l1: ['A', 'A1'], l2: ['C1', 'C'] }, dimensions)).status).toBe('ready');
    }
  });

  it('preserves unsupported and false classifications outside before search', () => {
    const cases: [PositionKind, Record<string, string[]>][] = [
      ['prove-line-plane-parallel', { line: ['A', 'B'], plane: ['A', 'B', 'C'] }],
      ['prove-line-plane-parallel', { line: ['A', 'A1'], plane: ['A', 'B', 'C'] }],
      ['prove-planes-parallel', { plane1: ['A', 'B', 'C'], plane2: ['D', 'B', 'A'] }],
      ['prove-planes-parallel', { plane1: ['A', 'B1', 'D1'], plane2: ['C', 'B', 'D'] }],
      ['lines-position', { l1: ['A', 'B'], l2: ['B', 'A'] }],
    ];
    for (const [kind, slots] of cases)
      expect(preparePosition(kind, input(slots))).toEqual({ status: 'outside-framework', reason: 'configuration' });
    for (const kind of ['lines-position', 'prove-lines-skew'] as const)
      expect(preparePosition(kind, input({ l1: ['A', 'B'], l2: ['C', 'C1'] })).status).toBe('ready');
    // Lines through a common vertex and parallel planes through diagonal sections are supported.
    expect(preparePosition('lines-position', input({ l1: ['A', 'B'], l2: ['A', 'D'] })).status).toBe('ready');
    expect(preparePosition('prove-planes-parallel', input({ plane1: ['A', 'B1', 'D1'], plane2: ['C1', 'B', 'D'] })).status).toBe('ready');
    const authored = input({ l1: ['A', 'A1'], l2: ['B', 'B1'] });
    authored.scene!.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } });
    expect(
      preparePosition('prove-lines-parallel', {
        ...assembleSolveInput({ scene: authored.scene!, slots: { l1: ['A', 'A1'], l2: ['B', 'M'] } }),
      }),
    ).toEqual({ status: 'outside-framework', reason: 'configuration' });
  });

  it('rejects malformed geometry, stale sources, explicit routes and methods without changing the input', () => {
    const value = input({ line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] });
    const before = stableKey(value),
      prepared = preparePosition('prove-line-plane-parallel', value);
    expect(prepared.status).toBe('ready');
    expect(stableKey(value)).toBe(before);
    if (prepared.status !== 'ready') throw new Error(prepared.status);
    expect(Object.isFrozen(prepared.plans[0].snapshot.admission!.scene)).toBe(true);
    const frozen = stableKey(prepared);
    value.scene!.template!.params.a = '9';
    expect(stableKey(prepared)).toBe(frozen);
    expect(preparePosition('prove-line-plane-parallel', value).status).not.toBe('ready');
    const original = input({ line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] });
    expect(preparePosition('prove-line-plane-parallel', { ...original, method: 'volume' })).toEqual({
      status: 'outside-framework',
      reason: 'method',
    });
    expect(preparePosition('prove-line-plane-parallel', { ...original, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
    expect(preparePosition('prove-lines-parallel', input({ l1: ['A', 'A'], l2: ['B', 'B1'] }))).toEqual({
      status: 'invalid-input',
      reason: 'geometry',
    });
    const stale = structuredClone(original);
    stale.slots.line[0].position = original.slots.line[1].position;
    expect(preparePosition('prove-line-plane-parallel', stale)).toEqual({ status: 'invalid-input', reason: 'geometry' });
  });
});
