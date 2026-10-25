import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import type { NativeSectionAction, NativeSectionGoal } from '../solve/sections/nativeSectionExplorationVocabulary';
import { decodeSolutionProgress } from './solutionProgressCodec';
import {
  captureNativeExplorationProgress,
  nativeExplorationAreaIntent,
  resolveNativeExplorationChoice,
  solutionProgressCompatibility,
  solutionSourceFingerprint,
  solutionSourceScene,
  validateSolutionProgressCapture,
  SOLUTION_PROGRESS_LIMITS,
} from './solutionProgress';
import {
  nativeAreaAction,
  nativeIntent,
  nativeMatchingView,
  nativeProgress,
  nativeProgressState,
  nativeRoot,
} from './solutionProgress.native.testSupport';

const points = new Set(nativeProgressState().scene.points.map(({ id }) => id));
afterEach(() => setAppLocale('ru'));

describe('closed durable native mathematical intent', () => {
  it('retains root method and ordered geometric roles across both interface languages without persisting presentation', () => {
    const view = nativeMatchingView(),
      captured = captureNativeExplorationProgress(view);
    const expected = JSON.stringify(captured);
    const action = captured.history[0].action;
    expect(action.witnesses).toEqual(nativeAreaAction().witnesses);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const progress = { ...nativeProgress(), exploration: captured };
      const decoded = decodeSolutionProgress(JSON.parse(JSON.stringify(progress)), points);
      expect(decoded.status).toBe('ready');
      if (decoded.status === 'ready') expect(JSON.stringify(decoded.progress.exploration)).toBe(expected);
    }
    for (const forbidden of [
      'session',
      'world',
      'state',
      'receipt',
      'ticket',
      'atom',
      'port',
      'presentation',
      'explanation',
      'title',
      'value',
    ])
      expect(expected).not.toContain(`"${forbidden}"`);
  });

  it('preserves finite fan, partition, box and directed witnesses exactly rather than normalizing their roles', () => {
    const targets: NativeSectionGoal[] = [
      { kind: 'equal-directed-segments', first: ['C', 'A'], second: ['C1', 'A1'] },
      {
        kind: 'polygon-partition',
        cycle: ['A', 'C', 'C1', 'A1'],
        parts: [
          ['C1', 'A1', 'A'],
          ['C1', 'A', 'C'],
        ],
      },
      { kind: 'line-perpendicular-plane', line: ['A1', 'A'], plane: ['C', 'B', 'A'] },
      { kind: 'point-not-in-plane', point: 'C1', plane: ['C', 'B', 'A'] },
      { kind: 'polygon-shape', cycle: ['A1', 'C1', 'C', 'A'], property: 'rectangle' },
    ];
    const history = targets.map((target) => ({
      kind: 'perform' as const,
      target,
      automatic: false,
      action: {
        kind: 'school-theorem' as const,
        theorem: 'box-relations' as const,
        target,
        requires: [targets[3], targets[2], targets[3]],
        witnesses: [
          { kind: 'box' as const, bottom: ['A', 'B', 'C', 'D'] as const, top: ['A1', 'B1', 'C1', 'D1'] as const },
          { kind: 'edge-placement' as const, point: 'A', edge: ['B', 'A'] as const },
          {
            kind: 'partition' as const,
            cycle: ['A', 'C', 'C1', 'A1'],
            parts: [
              ['C1', 'A1', 'A'],
              ['C1', 'A', 'C'],
            ],
          },
        ],
      },
    }));
    const progress = { ...nativeProgress(), exploration: { ...nativeIntent(), history, activeGoal: targets[0] } };
    const decoded = decodeSolutionProgress(progress, points);
    expect(decoded.status).toBe('ready');
    if (decoded.status === 'ready') expect(decoded.progress).toEqual(progress);
    // Decoding this description has not established any theorem or restored a solved flag.
    expect(decoded).not.toHaveProperty('proof');
  });

  it('round-trips checked metric schema intent with ordered triangle and known-length roles in both languages', () => {
    const equality: NativeSectionGoal = { kind: 'equal-length', first: ['A', 'C'], second: ['A1', 'C1'] };
    const known: NativeSectionGoal = { kind: 'segment-length', segment: ['A', 'C'] };
    const target: NativeSectionGoal = { kind: 'segment-length', segment: ['A1', 'C1'] };
    const actions: NativeSectionAction[] = [
      {
        kind: 'school-theorem',
        theorem: 'congruent-right-triangles',
        target: equality,
        requires: [
          { kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'C'] },
          { kind: 'orthogonal-directions', first: ['B1', 'A1'], second: ['B1', 'C1'] },
          ...(
            [
              ['B', 'A'],
              ['B', 'C'],
              ['B1', 'A1'],
              ['B1', 'C1'],
            ] as const
          ).map((segment): NativeSectionGoal => ({ kind: 'segment-length', segment })),
        ],
        witnesses: [
          { kind: 'triangle', triangle: ['B', 'A', 'C'] },
          { kind: 'triangle', triangle: ['B1', 'A1', 'C1'] },
          { kind: 'point', point: 'B' },
          { kind: 'point', point: 'B1' },
        ],
      },
      {
        kind: 'school-theorem',
        theorem: 'equal-segment-length',
        target,
        requires: [equality, known],
        witnesses: [
          { kind: 'line', line: ['A', 'C'] },
          { kind: 'line', line: ['A1', 'C1'] },
        ],
      },
    ];
    const history = actions.map((action) => ({ kind: 'perform' as const, target: action.target, action, automatic: false }));
    const progress = { ...nativeProgress(), exploration: { ...nativeIntent(), history, activeGoal: target } };
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const decoded = decodeSolutionProgress(JSON.parse(JSON.stringify(progress)), points);
      expect(decoded.status).toBe('ready');
      if (decoded.status === 'ready') expect(decoded.progress).toEqual(progress);
    }
    expect(JSON.stringify(progress.exploration)).not.toMatch(/"value"|receipt|presentation/);
  });

  it('refuses unknown language versions, mixed vocabularies, foreign refs and unrecognized authority fields', () => {
    const base = nativeProgress(),
      intent = nativeIntent(),
      event = intent.history[0];
    const malformed = [
      { ...intent, profile: 'future-native-profile' },
      { ...intent, actions: 'school-proof-steps-v1' },
      { ...intent, version: 'future-version' },
      { ...intent, queryTicket: 'live-ticket' },
      { ...intent, history: [{ ...event, target: { ...nativeRoot, plane: ['A', 'C', 'foreign'] } }] },
      { ...intent, history: [{ ...event, action: { ...event.action, value: 'hidden-result' } }] },
      { ...intent, history: [{ ...event, action: { ...event.action, receipt: 'forged-receipt' } }] },
      { ...intent, history: [{ ...event, action: { ...event.action, presentation: { title: 'Localized theorem' } } }] },
      { ...intent, history: [{ ...event, action: { ...event.action, method: 'synthetic' } }] },
      { ...intent, history: [{ ...event, action: { ...event.action, target: { kind: 'segment-length', segment: ['A', 'B'] } } }] },
      { ...intent, history: [{ ...event, action: { ...event.action, witnesses: [{ kind: 'proof-port', app: 17, output: 0 }] } }] },
      {
        ...intent,
        history: [
          { ...event, action: { kind: 'school-theorem', theorem: 'arbitrary-proof', target: nativeRoot, requires: [], witnesses: [] } },
        ],
      },
    ];
    for (const exploration of malformed) expect(decodeSolutionProgress({ ...base, exploration }, points).status).toBe('refused');
    for (const exploration of malformed.slice(0, 3))
      expect(decodeSolutionProgress({ ...base, exploration }, points)).toEqual({ status: 'refused', reason: 'unsupported' });
  });

  it('refuses an oversized reference before hashing or looking it up in the source', () => {
    const guarded = new Set(points),
      lookup = vi.spyOn(guarded, 'has');
    const target = { kind: 'segment-length' as const, segment: ['x'.repeat(SOLUTION_PROGRESS_LIMITS.idLength + 1), 'B'] };
    const event = {
      kind: 'perform',
      target,
      automatic: false,
      action: { kind: 'school-theorem', theorem: 'given-edge-length', target, requires: [], witnesses: [] },
    };
    const progress = { ...nativeProgress(), exploration: { ...nativeIntent(), history: [event] } };
    expect(decodeSolutionProgress(progress, guarded)).toEqual({ status: 'refused', reason: 'capacity' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('bounds recognized nested allocations and enforces the exact shared UTF8 budget', () => {
    const intent = nativeIntent(),
      event = intent.history[0];
    const huge = {
      ...nativeProgress(),
      exploration: {
        ...intent,
        history: [
          {
            ...event,
            action: { ...event.action, witnesses: Array(SOLUTION_PROGRESS_LIMITS.sourceObjects + 1).fill({ kind: 'point', point: 'A' }) },
          },
        ],
      },
    };
    expect(decodeSolutionProgress(huge, points)).toEqual({ status: 'refused', reason: 'capacity' });
    const longId = 'Θ'.repeat(240),
      source = nativeProgress();
    const template = JSON.parse(JSON.stringify(source).replaceAll('"A"', JSON.stringify(longId)));
    const utfPoints = new Set([...points, longId]);
    let overflow: unknown;
    for (let count = 1; count <= SOLUTION_PROGRESS_LIMITS.history; count++) {
      const candidate = {
        ...template,
        exploration: { ...template.exploration, history: Array(count).fill(template.exploration.history[0]) },
      };
      const text = JSON.stringify(candidate);
      if (text.length < SOLUTION_PROGRESS_LIMITS.bytes && new TextEncoder().encode(text).length > SOLUTION_PROGRESS_LIMITS.bytes) {
        overflow = candidate;
        break;
      }
    }
    expect(overflow).toBeDefined();
    expect(decodeSolutionProgress(overflow, utfPoints)).toEqual({ status: 'refused', reason: 'capacity' });
    const state = nativeProgressState();
    expect(validateSolutionProgressCapture(huge, state)).toEqual({ status: 'refused', reason: 'capacity' });
  });
});

describe('native replay selection and source boundary', () => {
  it('matches exactly one current goal/action and preserves witness distinctions under the same theorem label', () => {
    const view = nativeMatchingView(),
      intent = nativeIntent().history[0];
    expect(resolveNativeExplorationChoice(view, intent).status).toBe('ready');
    expect(resolveNativeExplorationChoice({ ...view, openGoals: [] }, intent).status).toBe('missing-goal');
    expect(resolveNativeExplorationChoice({ ...view, openGoals: [...view.openGoals, view.openGoals[0]] }, intent).status).toBe(
      'ambiguous-goal',
    );
    expect(resolveNativeExplorationChoice({ ...view, choices: [...view.choices, view.choices[0]] }, intent).status).toBe(
      'ambiguous-choice',
    );
    const changed: NativeSectionAction = { ...intent.action, witnesses: [...intent.action.witnesses].reverse() };
    expect(resolveNativeExplorationChoice(view, { ...intent, action: changed }).status).toBe('missing-choice');
    const differentRoot = { ...nativeRoot, plane: ['A', 'B', 'C'] as const };
    expect(resolveNativeExplorationChoice(view, { ...intent, target: differentRoot }).status).toBe('missing-goal');
  });

  it('derives only a unique current-root method hint and never substitutes it for local history', () => {
    const intent = nativeIntent('fan');
    expect(nativeExplorationAreaIntent(intent, nativeRoot)).toEqual({
      status: 'ready',
      intent: { kind: 'section-area', areaMethod: 'fan' },
    });
    expect(nativeExplorationAreaIntent({ ...intent, history: [] }, nativeRoot)).toEqual({ status: 'absent' });
    expect(nativeExplorationAreaIntent({ ...intent, history: [...intent.history, intent.history[0]] }, nativeRoot)).toEqual({
      status: 'refused',
      reason: 'ambiguous-root-method',
    });
    expect(nativeExplorationAreaIntent(intent, { kind: 'segment-length', segment: ['A', 'C'] })).toEqual({
      status: 'refused',
      reason: 'incompatible-root-method',
    });
    expect(nativeExplorationAreaIntent(intent, { ...nativeRoot, plane: ['A', 'B', 'C'] })).toEqual({ status: 'absent' });
    expect(intent.history).toHaveLength(1);
  });

  it('reuses the original question projection and invalidates edits to the current mathematical source', () => {
    const state = nativeProgressState(),
      progress = nativeProgress(state);
    expect(solutionProgressCompatibility(progress, state)).toBe('ready');
    const annotation = { id: 'M', name: 'M', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'A', b: 'B' } };
    const drawn = { ...state, scene: { ...state.scene, points: [...state.scene.points, annotation] } };
    expect(solutionProgressCompatibility(progress, drawn)).toBe('ready');
    expect(solutionSourceFingerprint(drawn, solutionSourceScene(drawn, progress.source))).toBe(progress.basis);
    expect(solutionProgressCompatibility(progress, { ...drawn, slots: { ...drawn.slots, plane: ['A', 'C', 'M'] } })).toBe('stale');
    const changed = nativeProgressState();
    changed.scene = {
      ...changed.scene,
      points: changed.scene.points.map((point) =>
        point.id === 'A' ? { ...point, def: { kind: 'midpoint' as const, a: 'B', b: 'D' } } : point,
      ),
    };
    expect(solutionProgressCompatibility(progress, changed)).toBe('stale');
  });
});
