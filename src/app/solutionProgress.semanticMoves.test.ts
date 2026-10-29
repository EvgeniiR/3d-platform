/** Durable intent shapes authorize no mathematical step; restoration remains a fresh provider operation. */
import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { auxiliaryId } from '../solve/claim/identity';
import { DOCUMENT_VERSION } from './document';
import { parseDocument } from './persist';
import { captureExplorationIntent, explorationResume } from './explorationIntent';
import { captureExplorationProgress, captureNativeExplorationProgress } from './solutionProgressIntent';
import { decodeSolutionProgress } from './solutionProgressCodec';
import { encodeSolutionProgress } from './solutionProgressWire';
import { resolveExplorationChoice } from './solutionProgress';
import { SOLUTION_PROGRESS_LIMITS, type StoredSchoolProofExplorationProgress } from './solutionProgressTypes';
import { toDocumentState } from './store';
import { areaGoal, heronAction, schoolIntent, schoolView } from './explorationSchoolProof.testSupport';
import { nativeMatchingView, nativeProgress, nativeProgressState } from './solutionProgress.native.testSupport';

const state = nativeProgressState();
const points = new Set(state.scene.points.map(({ id }) => id));
const move = { ...heronAction, kind: 'school-move' as const };
function intent(): StoredSchoolProofExplorationProgress {
  return {
    ...schoolIntent(),
    actions: 'school-proof-moves-v2',
    history: [
      { kind: 'perform', target: areaGoal, action: move, automatic: false },
      { kind: 'replace', target: areaGoal, action: move, automatic: false },
    ],
  };
}
const progress = () => ({ ...nativeProgress(state), exploration: intent() });
const document = () => toDocumentState({ ...state, solutionProgress: progress() });

describe('durable semantic moves and proof replacement', () => {
  it('round-trips only stable goals and actions, while preserving the legacy vocabulary exactly', () => {
    for (const stored of [intent(), schoolIntent()]) {
      const encoded = { ...progress(), exploration: stored };
      const decoded = decodeSolutionProgress(JSON.parse(JSON.stringify(encoded)), points);
      expect(decoded).toEqual({ status: 'ready', progress: encoded });
      expect(explorationResume(encoded)).toEqual({ status: 'ready', intent: stored });
    }
    const raw = intent(),
      event = raw.history[1];
    for (const malformed of [
      { ...raw, history: [{ ...event, kind: 'replace-method' }] },
      { ...raw, history: [{ ...event, action: heronAction }] },
      { ...raw, history: [{ ...event, replaces: 0 }] },
      { ...raw, history: [{ ...event, worksheet: [0] }] },
      { ...raw, proofOrder: [1, 0] },
      { ...raw, actions: 'school-proof-steps-v1' },
      { ...schoolIntent(), history: [{ ...schoolIntent().history[0], action: move }] },
    ])
      expect(decodeSolutionProgress({ ...progress(), exploration: malformed }, points).status).toBe('refused');
  });

  it('captures a proved focus and replacement without persisting event indices, wording or checked results', () => {
    const original = schoolView(),
      goal = original.openGoals[0].ref;
    const view = {
      ...original,
      capabilities: { ...original.capabilities, actions: 'school-proof-moves-v2' as const },
      openGoals: [],
      activeGoal: structuredClone(goal),
      outline: { root: goal, nodes: [{ goal, quantity: areaGoal, status: 'proved' as const, children: [], replaceable: true }] },
      history: [
        {
          kind: 'replace' as const,
          state: original.state,
          target: areaGoal,
          action: move,
          automatic: false,
          replaces: 0,
          retained: [1],
          worksheet: [2],
          explanation: { note: 'Localized explanation', premises: [], lines: ['S=8'] },
        },
      ],
      worksheet: [2],
      superseded: [0],
      proofOrder: [1],
    };
    const captured = captureExplorationProgress(view);
    expect(captured).toEqual({ ...intent(), history: [intent().history[1]], activeGoal: areaGoal });
    expect(captureExplorationIntent(view)).toEqual(captured);
    for (const field of ['replaces', 'retained', 'worksheet', 'superseded', 'proofOrder', 'explanation', 'state', 'session'])
      expect(JSON.stringify(captured)).not.toContain(`"${field}"`);
    const choice = { ...original.choices[0], kind: 'replace-method' as const, targetGoal: structuredClone(goal), action: move };
    expect(resolveExplorationChoice({ ...view, choices: [choice] }, captured.history[0])).toEqual({ status: 'ready', choice });
    expect(resolveExplorationChoice({ ...view, choices: [choice, choice] }, captured.history[0]).status).toBe('ambiguous-choice');
  });

  it('bounds long canonical references to geometric v2 fields and the aggregate budget', () => {
    const midpoint = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
    const first = auxiliaryId({ kind: 'parallel-intersection', through: midpoint, direction: ['A', 'C'], carrier: ['B', 'C'] });
    const point = auxiliaryId({ kind: 'parallel-intersection', through: first, direction: [midpoint, 'D'], carrier: [first, 'C'] });
    expect(point.length).toBeGreaterThan(256);
    const divided = auxiliaryId({ kind: 'division', a: point, b: 'A', t: parseExact('1/3') });
    const target = { claim: { kind: 'length-sq', segment: [point, 'A'] } };
    const event = {
      ...intent().history[0],
      target,
      action: { ...move, rule: 'metric.pythagoras', target, binding: { kind: 'metric.pythagoras', at: 'C', a: point, b: 'A' } },
    };
    const stored = { ...progress(), exploration: { ...intent(), history: [event] } };
    expect(decodeSolutionProgress(stored, points)).toEqual({ status: 'ready', progress: stored });
    expect(
      decodeSolutionProgress(
        { ...stored, exploration: { ...stored.exploration, activeGoal: { claim: { kind: 'length-sq', segment: [divided, 'A'] } } } },
        points,
      ).status,
    ).toBe('ready');
    for (const binding of [
      { ...event.action.binding, a: 'Unbounded prose '.repeat(30) },
      { ...event.action.binding, description: point },
    ])
      expect(
        decodeSolutionProgress(
          {
            ...stored,
            exploration: {
              ...stored.exploration,
              history: [{ ...event, action: { ...event.action, binding } }],
            },
          },
          points,
        ).status,
      ).toBe('refused');
    const heavy = {
      ...stored,
      exploration: {
        ...stored.exploration,
        history: Array.from({ length: SOLUTION_PROGRESS_LIMITS.history }, () => event),
      },
    };
    expect(decodeSolutionProgress(heavy, points)).toMatchObject({ status: 'refused', reason: 'capacity' });
    let deep: unknown = { kind: 'length-sq', segment: [point, 'A'] };
    for (let level = 0; level < 8; level++) deep = { nested: deep };
    expect(
      decodeSolutionProgress(
        {
          ...stored,
          exploration: {
            ...stored.exploration,
            history: [{ ...event, target: { claim: deep } }],
          },
        },
        points,
      ),
    ).toMatchObject({ status: 'refused', reason: 'invalid' });
  });

  it('losslessly packs only adjacent exact v2 choices and enforces expanded wire bounds', () => {
    const first = { ...intent().history[0], kind: 'choose-method' as const, automatic: false };
    const second = { ...first, kind: 'perform' as const, automatic: true };
    const pending = { ...first, target: { claim: { ...areaGoal.claim } } };
    const expanded = { ...progress(), exploration: { ...intent(), history: [first, second, pending] } };
    const wire = encodeSolutionProgress(expanded);
    expect(wire.exploration?.history).toHaveLength(2);
    expect(wire.exploration?.history[0]).toMatchObject({ kind: 'choose-perform', automatic: [false, true] });
    expect(wire.exploration?.history[0].action).not.toHaveProperty('target');
    expect(wire.exploration?.history[1].kind).toBe('choose-method');
    expect(decodeSolutionProgress(JSON.parse(JSON.stringify(wire)), points)).toEqual({ status: 'ready', progress: expanded });
    const legacy = { ...progress(), exploration: schoolIntent() };
    expect(encodeSolutionProgress(legacy)).toEqual(legacy);
    const packed = wire.exploration!.history[0];
    for (const malformed of [
      { ...packed, automatic: [false] },
      { ...packed, automatic: [false, 1] },
      { ...packed, extra: 'hidden' },
    ])
      expect(decodeSolutionProgress({ ...wire, exploration: { ...wire.exploration, history: [malformed] } }, points).status).toBe(
        'refused',
      );
    const over = {
      ...wire,
      exploration: { ...wire.exploration, history: Array.from({ length: SOLUTION_PROGRESS_LIMITS.history / 2 + 1 }, () => packed) },
    };
    expect(decodeSolutionProgress(over, points)).toMatchObject({ status: 'refused', reason: 'capacity' });
    const malformed = { ...expanded, exploration: { ...expanded.exploration, history: [{ ...first, hidden: true }, second] } };
    expect(decodeSolutionProgress(encodeSolutionProgress(malformed), points)).toMatchObject({ status: 'refused', reason: 'invalid' });
  });

  it('shares only an exact v2 live prefix with a selected walkthrough and restores independent intents', () => {
    const active = intent();
    const selected = { ...active, history: [...active.history, { ...active.history[0], automatic: true }] };
    const expanded = {
      ...progress(),
      exploration: active,
      surface: 'walkthrough' as const,
      walkthrough: {
        selection: { kind: 'exploration' as const, exploration: selected },
        proof: 'sp1:00000000000000000000000000000000',
        stepIds: [],
        revealed: 0,
        stage: 'full' as const,
        activeStepId: null,
        stepPlaneId: null,
        hideAnswer: true,
        view: 'card' as const,
      },
    };
    const wire = encodeSolutionProgress(expanded);
    expect(wire.walkthrough?.selection).toMatchObject({ exploration: { historyPrefix: 2, history: [{ automatic: true }] } });
    expect(encodeSolutionProgress(wire)).toEqual(wire);
    const decoded = decodeSolutionProgress(JSON.parse(JSON.stringify(wire)), points);
    expect(decoded).toEqual({ status: 'ready', progress: expanded });
    if (decoded.status !== 'ready' || decoded.progress.walkthrough?.selection.kind !== 'exploration')
      throw Error('Expected independent histories');
    decoded.progress.walkthrough.selection.exploration.history[0].automatic = true;
    expect(decoded.progress.exploration?.history[0].automatic).toBe(false);
    for (const prefix of [-1, 0, 0.5, 3, '2', { historyPrefix: 1 }]) {
      const malformed = structuredClone(wire);
      if (malformed.walkthrough?.selection.kind !== 'exploration') throw Error('Expected an exploration selection');
      const bad = { ...malformed.walkthrough.selection.exploration, historyPrefix: prefix };
      expect(
        decodeSolutionProgress(
          { ...malformed, walkthrough: { ...malformed.walkthrough, selection: { kind: 'exploration', exploration: bad } } },
          points,
        ).status,
      ).toBe('refused');
    }
    expect(decodeSolutionProgress({ ...wire, exploration: undefined }, points).status).toBe('refused');
    expect(decodeSolutionProgress({ ...wire, exploration: { ...active, historyPrefix: 1 } }, points).status).toBe('refused');
    expect(decodeSolutionProgress({ ...wire, exploration: { ...active, actions: 'school-proof-steps-v1' } }, points).status).toBe(
      'refused',
    );
    const overflow = structuredClone(wire);
    if (overflow.walkthrough?.selection.kind !== 'exploration') throw Error('Expected an exploration selection');
    overflow.walkthrough.selection.exploration.history = Array(SOLUTION_PROGRESS_LIMITS.history).fill(active.history[0]);
    expect(decodeSolutionProgress(overflow, points)).toMatchObject({ status: 'refused', reason: 'capacity' });
    const changed = { ...expanded, exploration: { ...active, history: [{ ...active.history[0], automatic: true }] } };
    const independent = encodeSolutionProgress(changed);
    expect(independent.walkthrough?.selection).not.toHaveProperty('exploration.historyPrefix');
    expect(decodeSolutionProgress(independent, points)).toEqual({ status: 'ready', progress: changed });
  });

  it('keeps the native and legacy grammars closed to replacement events', () => {
    const native = nativeMatchingView(),
      entry = native.history[0];
    expect(() =>
      captureNativeExplorationProgress({
        ...native,
        history: [
          { ...entry, kind: 'replace', replaces: 0, retained: [], worksheet: [], explanation: { note: '', premises: [], lines: [] } },
        ],
      }),
    ).toThrow('Replacement intent requires');
    const old = schoolIntent();
    expect(
      decodeSolutionProgress(
        {
          ...progress(),
          exploration: {
            ...old,
            history: [{ ...old.history[1], kind: 'replace' }],
          },
        },
        points,
      ).status,
    ).toBe('refused');
    const nativeStored = nativeProgress(state);
    expect(
      decodeSolutionProgress(
        {
          ...nativeStored,
          exploration: {
            ...nativeStored.exploration!,
            history: [{ ...nativeStored.exploration!.history[0], kind: 'replace' }],
          },
        },
        points,
      ).status,
    ).toBe('refused');
  });

  it('protects semantic intent with the current document gate and migrates old vocabulary without rewriting it', () => {
    expect(DOCUMENT_VERSION).toBe(34);
    const saved = document(),
      parsed = parseDocument(JSON.parse(JSON.stringify(saved)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw Error('Expected semantic move document');
    expect(parsed.document.solutionProgress).toEqual(saved.solutionProgress);
    const legacy = { ...saved, version: 30, solutionProgress: { ...progress(), exploration: schoolIntent() } };
    const migrated = parseDocument(legacy);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) throw Error('Expected legacy document migration');
    expect(migrated.document.version).toBe(DOCUMENT_VERSION);
    expect(migrated.document.scene).toEqual(saved.scene);
    expect(migrated.document.solutionProgress).toEqual(legacy.solutionProgress);
    const future = parseDocument({ ...saved, version: DOCUMENT_VERSION + 1 });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.errors.map(({ path }) => path)).toEqual(['version']);
  });

  it('preserves recovery for malformed semantic replacement intent instead of opening without it', () => {
    const saved = document(),
      semantic = intent();
    for (const invalid of [
      { ...semantic, actions: 'school-proof-moves-v3' },
      { ...semantic, history: [{ ...semantic.history[1], replaces: 0 }] },
    ]) {
      const parsed = parseDocument({ ...saved, solutionProgress: { ...progress(), exploration: invalid } });
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.errors.map(({ path }) => path)).toEqual(['solutionProgress']);
    }
  });
});
