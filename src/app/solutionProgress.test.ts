import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { stableKey } from '../solve/claim/identity';
import { solve } from '../solve/solvers';
import { buildSolveInput } from './solveInput';
import { parseDocument } from './persist';
import { applyDocumentState, createInitialState, toDocumentState } from './store';
import { questionView } from './lessonAdditions';
import {
  captureExplorationProgress,
  captureSolutionSource,
  resolveExplorationChoice,
  restoreWalkthroughProgress,
  solutionProofFingerprint,
  solutionProgressCompatibility,
  solutionSourceFingerprint,
  solutionSourceScene,
} from './solutionProgress';
import { completedProgress, initialProgress, progressTask, readyExploration, replayIntent, value } from './solutionProgress.testSupport';

afterEach(() => setAppLocale('ru'));

describe('durable solution intent identity', () => {
  it('keeps the same canonical exact question across expression spelling, locale and drawing preparation', () => {
    for (const edge of ['2,5', '5 / 2', '6']) {
      const state = progressTask(edge);
      const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const restored = applyDocumentState(createInitialState(), parsed.document);
      expect(solutionSourceFingerprint(restored)).toBe(solutionSourceFingerprint(state));
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const styled = {
          ...restored,
          scene: {
            ...restored.scene,
            title: 'Teacher name',
            points: restored.scene.points.map((point) => ({ ...point, hidden: true as const })),
          },
          presentation: { ...restored.presentation, projection: 'parallel' as const },
          statement: { mode: 'plain' as const, text: 'Another authored sentence', edited: true },
        };
        expect(solutionSourceFingerprint(styled)).toBe(solutionSourceFingerprint(state));
      }
    }
  });

  it('invalidates changed exact values, point definitions, goal, structured target, scale and mathematical naming', () => {
    const state = progressTask(),
      progress = initialProgress(state);
    const changes = [
      progressTask('7'),
      {
        ...state,
        scene: {
          ...state.scene,
          points: state.scene.points.map((point) =>
            point.id === 'P' ? { ...point, def: { kind: 'on-line' as const, a: 'A', b: 'B', t: '1/2' } } : point,
          ),
        },
      },
      { ...state, taskKind: 'segment-length' as const, slots: { seg: ['P', 'Q'] } },
      { ...state, slots: { tri: ['A', 'B', 'Q'] } },
      { ...state, scale: { kind: 'unit' as const, unit: 'cm' as const } },
      {
        ...state,
        statement: {
          mode: 'scene' as const,
          edited: true,
          nodes: [{ id: 'face-reference', kind: 'reference' as const, reference: { kind: 'face' as const, refs: ['B', 'A', 'C'] } }],
        },
      },
    ];
    for (const changed of changes) expect(solutionProgressCompatibility(progress, changed)).toBe('stale');
  });

  it('recovers original source membership through the existing dependency closure without hiding task objects or vertices', () => {
    const state = progressTask(),
      source = captureSolutionSource(state);
    const annotation = { id: 'M', name: 'M', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'A', b: 'B' } };
    const drawn = { ...state, scene: { ...state.scene, points: [...state.scene.points, annotation] } };
    const projected = solutionSourceScene(drawn, source);
    expect(projected.points.map(({ id }) => id)).not.toContain('M');
    expect(solutionSourceFingerprint(drawn, projected)).toBe(solutionSourceFingerprint(state));
    const named = { ...drawn, slots: { tri: ['A', 'M', 'Q'] } };
    expect(solutionSourceScene(named, source).points.some(({ id }) => id === 'M')).toBe(true);
    expect(solutionSourceScene(drawn, { ...source, points: [] }).points.filter(({ role }) => role === 'vertex')).toHaveLength(4);
    const reached = {
      ...drawn,
      scene: {
        ...drawn.scene,
        points: drawn.scene.points.map((point) =>
          point.id === 'P' ? { ...point, def: { kind: 'midpoint' as const, a: 'M', b: 'B' } } : point,
        ),
      },
    };
    expect(solutionSourceScene(reached, source).points.some(({ id }) => id === 'M')).toBe(true);
  });
});

describe('fresh selected argument restoration', () => {
  it('replays the saved selected argument separately from the earlier interactive prefix in both languages', () => {
    const state = progressTask();
    setAppLocale('ru');
    const saved = completedProgress(state);
    const selected = saved.progress.walkthrough!.selection;
    if (selected.kind !== 'exploration') throw new Error('Expected selected exploration intent');
    expect(saved.progress.exploration!.history.length).toBeLessThan(selected.exploration.history.length);
    expect(selected.exploration.history.some(({ automatic }) => automatic)).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fresh = replayIntent(state, selected.exploration);
      const completed = value(fresh.session.complete(fresh.view.state));
      const restored = restoreWalkthroughProgress(saved.progress.walkthrough!, completed.solution, completed.evidence);
      expect(restored.status).toBe('ready');
      if (restored.status === 'ready') expect(restored.reveal).toMatchObject({ revealed: 2, hideAnswer: false });
      const oldPrefix = replayIntent(state, saved.progress.exploration!);
      expect(oldPrefix.view.proven).toEqual([]);
      expect(oldPrefix.view.history).toHaveLength(saved.progress.exploration!.history.length);
      expect(saved.progress.walkthrough!.selection).toEqual(selected);
      fresh.session.cancel();
      oldPrefix.session.cancel();
    }
  });

  it('uses namespace-free actual checked proof structure across a canonical JSON source round trip', () => {
    for (const edge of ['2,5', '5 / 2']) {
      const state = progressTask(edge),
        saved = completedProgress(state);
      const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState({ ...state, solutionProgress: saved.progress }))));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const restored = applyDocumentState(createInitialState(), parsed.document);
      const selected = saved.progress.walkthrough!.selection;
      if (selected.kind !== 'exploration') throw new Error('Expected selected exploration');
      const fresh = replayIntent(restored, selected.exploration);
      const completed = value(fresh.session.complete(fresh.view.state));
      expect(restoreWalkthroughProgress(saved.progress.walkthrough!, completed.solution, completed.evidence).status).toBe('ready');
      fresh.session.cancel();
    }
  });

  it('matches ordinary walkthrough proof and geometry, and refuses a different actual proof with the same step count', () => {
    const state = progressTask('2,5');
    const raw = solve(state.taskKind, { ...buildSolveInput(state), method: 'synthetic' });
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
    if (!raw.ok || !parsed.ok) throw new Error('The ordinary source must solve and parse');
    const restored = applyDocumentState(createInitialState(), parsed.document);
    const fresh = solve(restored.taskKind, { ...buildSolveInput(restored), method: 'synthetic' });
    if (!fresh.ok) throw new Error(fresh.error);
    expect(solutionProofFingerprint(raw.solution, raw.diagnostics)).toBe(solutionProofFingerprint(fresh.solution, fresh.diagnostics));
    const altered = {
      ...fresh.solution,
      steps: fresh.solution.steps.map((step, index) => (index === 0 ? { ...step, dependsOn: ['another-argument-stage'] } : step)),
    };
    expect(solutionProofFingerprint(raw.solution, raw.diagnostics)).not.toBe(solutionProofFingerprint(altered, fresh.diagnostics));
    const translated = {
      ...fresh.solution,
      question: 'Localized question',
      answerText: 'Localized answer',
      steps: fresh.solution.steps.map((step) => ({
        ...step,
        title: 'Localized title',
        note: 'Localized reason',
        lines: ['localized-display'],
      })),
    };
    expect(solutionProofFingerprint(fresh.solution, fresh.diagnostics)).toBe(solutionProofFingerprint(translated, fresh.diagnostics));
  });

  it('requires exactly one current goal and choice instead of accepting persisted handles or a first match', () => {
    const { session, view } = readyExploration();
    const first = view.choices[0],
      goal = view.openGoals.find((candidate) => candidate.ref === first.targetGoal)!;
    const intent = {
      kind: first.kind === 'replace-method' ? ('replace' as const) : first.kind,
      target: goal.quantity,
      action: first.action,
      automatic: false,
    };
    expect(resolveExplorationChoice(view, intent).status).toBe('ready');
    expect(resolveExplorationChoice({ ...view, choices: [...view.choices, first] }, intent).status).toBe('ambiguous-choice');
    expect(resolveExplorationChoice({ ...view, openGoals: [...view.openGoals, goal] }, intent).status).toBe('ambiguous-goal');
    expect(resolveExplorationChoice({ ...view, openGoals: [] }, intent).status).toBe('missing-goal');
    const serialized = stableKey(captureExplorationProgress(view));
    for (const forbidden of ['session', 'world', 'proven', 'givens', 'tex', 'snapshot', 'state'])
      expect(serialized).not.toContain(`"${forbidden}"`);
    expect(questionView(progressTask()).points).toHaveLength(6);
    session.cancel();
  });
});
