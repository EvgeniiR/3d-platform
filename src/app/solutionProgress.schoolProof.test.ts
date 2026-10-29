import { describe, expect, it } from 'vitest';
import { decodeSolutionProgress } from './solutionProgressCodec';
import { captureCompletedExplorationIntent, captureExplorationIntent, explorationResume } from './explorationIntent';
import { captureExplorationProgress, solutionProgressCompatibility, SOLUTION_PROGRESS_LIMITS } from './solutionProgress';
import { nativeProgress, nativeProgressState } from './solutionProgress.native.testSupport';
import { areaGoal, heronAction, schoolIntent, schoolView, lengthAction, lengthGoal } from './explorationSchoolProof.testSupport';
import type { StoredSolutionProgress } from './solutionProgressTypes';

const state = nativeProgressState();
const points = new Set(state.scene.points.map(({ id }) => id));
const progress = (exploration: unknown): unknown => ({ ...nativeProgress(state), exploration });
const decode = (exploration: unknown) => decodeSolutionProgress(JSON.parse(JSON.stringify(progress(exploration))), points);
const refusal = (exploration: unknown) => {
  const result = decode(exploration);
  return result.status === 'refused' ? result.reason : result.status;
};

describe('closed durable generic school-proof exploration intent', () => {
  it('round-trips language-independent claims and bindings exactly', () => {
    const intent = schoolIntent();
    const decoded = decode(intent);
    expect(decoded.status).toBe('ready');
    if (decoded.status !== 'ready') return;
    expect(decoded.progress.exploration).toEqual(intent);
    expect(JSON.stringify(decoded.progress.exploration)).toBe(JSON.stringify(intent));
    expect(solutionProgressCompatibility(decoded.progress, state)).toBe('ready');
    for (const forbidden of ['presentation', 'title', 'explanation', 'session', 'state', 'ref'])
      expect(JSON.stringify(intent)).not.toContain(`"${forbidden}"`);
  });

  it('captures only the codes of a view and restores them through the resume path', () => {
    const view = { ...schoolView(), history: [] };
    const captured = captureExplorationProgress(view);
    expect(captured).toMatchObject({
      profile: 'checked-school-proof-v1',
      actions: 'school-proof-steps-v1',
      history: [],
      activeGoal: areaGoal,
    });
    expect(captureExplorationIntent(view)).toEqual(captured);
    const resume = explorationResume({ ...nativeProgress(state), exploration: captured } as StoredSolutionProgress);
    expect(resume).toEqual({ status: 'ready', intent: captured });
  });

  it('routes selected and independently focused active school histories to one live recovery request', () => {
    const active = schoolIntent(1),
      selected = schoolIntent(2);
    delete selected.activeGoal;
    const progress = {
      ...nativeProgress(state),
      exploration: active,
      walkthrough: { selection: { kind: 'exploration', exploration: selected } },
    } as StoredSolutionProgress;
    expect(explorationResume(progress)).toEqual({ status: 'ready', intent: { ...active, selected } });
    expect(explorationResume({ ...progress, exploration: undefined })).toEqual({
      status: 'ready',
      intent: { profile: selected.profile, history: [], selected },
    });
  });

  it('keeps a completed suffix separate from the editable prefix and drops the focus', () => {
    const view = { ...schoolView(), history: [] };
    const completion = {
      binding: view.binding,
      state: view.state,
      solution: {} as never,
      evidence: {} as never,
      automatic: [
        {
          state: view.state,
          kind: 'perform' as const,
          target: lengthGoal,
          action: lengthAction,
          automatic: true,
          explanation: { note: '', premises: [], lines: [] },
        },
      ],
    };
    const intent = captureCompletedExplorationIntent(view, completion);
    expect(intent).toMatchObject({ profile: 'checked-school-proof-v1', history: [{ automatic: true, action: lengthAction }] });
    expect(intent).not.toHaveProperty('activeGoal');
  });

  it('refuses every malformed or open-ended shape instead of reading part of it', () => {
    const intent = schoolIntent();
    const step = intent.history[1];
    const cases: Record<string, unknown> = {
      'extra top-level key': { ...intent, extra: true },
      'missing history': { ...intent, history: undefined },
      'unknown event kind': { ...intent, history: [{ ...step, kind: 'guess' }] },
      'non-boolean automatic': { ...intent, history: [{ ...step, automatic: 'no' }] },
      'extra event key': { ...intent, history: [{ ...step, hidden: 1 }] },
      'target without a claim': { ...intent, history: [{ ...step, target: { kind: 'length-sq' } }] },
      'claim without a tag': { ...intent, history: [{ ...step, target: { claim: { segment: ['A', 'B'] } } }] },
      'claim with an invalid tag': { ...intent, history: [{ ...step, target: { claim: { kind: 'Length Sq' } } }] },
      'wrong action tag': { ...intent, history: [{ ...step, action: { ...step.action, kind: 'native' } }] },
      'rule differing from binding': { ...intent, history: [{ ...step, action: { ...step.action, rule: 'area.equilateral' } }] },
      'invalid rule text': { ...intent, history: [{ ...step, action: { ...step.action, rule: 'a b', binding: { kind: 'a b' } } }] },
      'action target missing': { ...intent, history: [{ ...step, action: { ...step.action, target: undefined } }] },
      'fractional number': { ...intent, history: [{ ...step, action: { ...step.action, binding: { kind: 'area.heron', axis: 0.5 } } }] },
      'negative number': { ...intent, history: [{ ...step, action: { ...step.action, binding: { kind: 'area.heron', axis: -1 } } }] },
      'null leaf': { ...intent, history: [{ ...step, action: { ...step.action, binding: { kind: 'area.heron', spare: null } } }] },
      'prototype key': {
        ...intent,
        history: [{ ...step, action: { ...step.action, binding: JSON.parse('{"kind":"area.heron","__proto__":{"x":"y"}}') } }],
      },
      'empty string leaf': { ...intent, history: [{ ...step, target: { claim: { kind: 'length-sq', segment: ['', 'B'] } } }] },
      'overlong string leaf': {
        ...intent,
        history: [{ ...step, target: { claim: { kind: 'length-sq', segment: ['A'.repeat(300), 'B'] } } }],
      },
      'active goal not a goal': { ...intent, activeGoal: { kind: 'length-sq' } },
    };
    for (const [name, value] of Object.entries(cases)) expect(refusal(value), name).toBe('invalid');
  });

  it('refuses unbounded depth and fan-out before allocating the structure', () => {
    const intent = schoolIntent();
    let deep: unknown = { kind: 'length-sq' };
    for (let level = 0; level < 20; level++) deep = { nested: deep };
    expect(refusal({ ...intent, history: [{ ...intent.history[0], target: { claim: deep } }] })).toBe('invalid');
    const wide = Array.from({ length: 5000 }, () => 'A');
    expect(refusal({ ...intent, history: [{ ...intent.history[0], target: { claim: { kind: 'polygon-partition', cycle: wide } } }] })).toBe(
      'invalid',
    );
  });

  it('refuses a history over the shared ceiling and a record over the whole-record byte limit', () => {
    const intent = schoolIntent();
    const event = intent.history[1];
    const over = Array.from({ length: SOLUTION_PROGRESS_LIMITS.history + 1 }, () => event);
    expect(refusal({ ...intent, history: over })).toBe('capacity');
    const long = {
      ...event,
      action: { ...event.action, binding: { kind: 'area.heron', triangle: ['A'.repeat(200), 'B'.repeat(200), 'C'.repeat(200)] } },
    };
    const heavy = Array.from({ length: SOLUTION_PROGRESS_LIMITS.history }, () => long);
    expect(refusal({ ...intent, history: heavy })).toBe('capacity');
    // The ceiling itself is accepted when the record fits.
    const exact = decode({
      ...intent,
      history: Array.from({ length: SOLUTION_PROGRESS_LIMITS.history }, () => ({ ...event, action: heronAction })),
    });
    expect(exact.status).toBe('ready');
  });

  it('marks a mismatching language pair unsupported and leaves native readable', () => {
    const intent = schoolIntent();
    expect(refusal({ ...intent, actions: 'native-section-school-actions-v1' })).toBe('unsupported');
    expect(refusal({ ...intent, version: 'guided-solution-exploration-v2' })).toBe('unsupported');
    expect(decodeSolutionProgress(JSON.parse(JSON.stringify(nativeProgress(state))), points).status).toBe('ready');
  });
});
