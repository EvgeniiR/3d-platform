/** Actual ordinary section paths must retain their long construction references through durable intent. */
import { expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { stableKey } from '../solve/claim/identity';
import { createSolutionExploration } from '../solve/exploration';
import { schoolProofProviderOf } from '../solve/exploration/schoolProofProvider';
import type { ExplorationResult } from '../solve/exploration';
import { answerKey } from '../solve/types';
import { captureExplorationProgress } from './solutionProgressIntent';
import { captureCompletedExplorationIntent } from './explorationIntent';
import { decodeSolutionProgress } from './solutionProgressCodec';
import { encodeSolutionProgress } from './solutionProgressWire';
import { SOLUTION_PROGRESS_LIMITS } from './solutionProgressTypes';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  restoreWalkthroughProgress,
  resolveExplorationChoice,
  solutionSourceFingerprint,
} from './solutionProgress';
import { createInitialState, type AppState } from './store';
import type { StoredSolutionProgress } from './solutionProgressTypes';

function value<T>(result: ExplorationResult<T>): T {
  if (!result.ok) throw Error(result.reason);
  return result.value;
}
function open(state: AppState) {
  const admission = createSolutionExploration({
    kind: 'section',
    input: { ...assembleSolveInput(state), method: 'synthetic' },
    constraints: { method: 'synthetic' },
  });
  if (admission.status !== 'ready') throw Error(admission.reason);
  const session = admission.session;
  return { session, view: value(session.advance(4)) };
}
for (const name of ['rv08', 'ho10'] as const) {
  it(`freshly resolves the durable ${name} semantic path with long canonical references`, ({ task }) => {
    const started = performance.now();
    let scene = templateScene('cube', { a: '6' });
    const definitions =
      name === 'rv08'
        ? [
            ['K', 'A', 'B'],
            ['L', 'A', 'D'],
            ['P', 'C', 'C1'],
          ]
        : [
            ['M', 'A', 'B'],
            ['N', 'B', 'C'],
          ];
    for (const [point, a, b] of definitions) scene = addPoint(scene, { name: point, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
    const state: AppState = {
      ...createInitialState(),
      scene,
      templateId: 'cube',
      templateParams: { a: '6' },
      taskKind: 'section',
      solutionMethod: 'synthetic',
      slots: { plane: name === 'rv08' ? ['K', 'L', 'P'] : ['M', 'N', 'D1'] },
    };
    const first = open(state);
    const admittedAt = performance.now();
    try {
      const completion = first.session.complete(first.view.state);
      if (!completion.ok) {
        const provider = schoolProofProviderOf(first.session)!;
        throw Error(
          JSON.stringify({
            reason: completion.reason,
            limits: provider.limits,
            macros: provider.witnesses.map((witness) => witness.projection.macros.length),
            history: first.view.history.length,
            accounting: first.view.accounting,
          }),
        );
      }
      const completed = completion.value;
      const completedAt = performance.now();
      const original = value(first.session.view(completed.state));
      const captured = captureExplorationProgress(original);
      const strings: string[] = [],
        longFields = new Map<string, number>();
      const collect = (item: unknown, path = 'history'): void => {
        if (typeof item === 'string') {
          strings.push(item);
          if (item.length > 256) longFields.set(path, Math.max(longFields.get(path) ?? 0, item.length));
        } else if (Array.isArray(item)) item.forEach((child) => collect(child, `${path}[]`));
        else if (item && typeof item === 'object') Object.entries(item).forEach(([key, child]) => collect(child, `${path}.${key}`));
      };
      collect(captured.history);
      expect(Math.max(...strings.map((text) => text.length))).toBeGreaterThan(256);
      const progress: StoredSolutionProgress = {
        version: 1,
        basis: solutionSourceFingerprint(state),
        source: captureSolutionSource(state),
        surface: 'exploration',
        exploration: captured,
      };
      const wire = encodeSolutionProgress(progress);
      const wireBytes = new TextEncoder().encode(JSON.stringify(wire)).length;
      expect(wireBytes).toBeLessThanOrEqual(SOLUTION_PROGRESS_LIMITS.bytes);
      const decoded = decodeSolutionProgress(JSON.parse(JSON.stringify(wire)), new Set(scene.points.map(({ id }) => id)));
      const provider = schoolProofProviderOf(first.session)!;
      expect(
        decoded.status,
        JSON.stringify({
          decoded,
          bytes: new TextEncoder().encode(JSON.stringify(progress)).length,
          history: captured.history.length,
          macros: provider.witnesses.map((witness) => witness.projection.macros.length),
          bundles: provider.witnesses.map(
            (witness) => new Set(witness.projection.macros.map((macro) => stableKey(macro.applications))).size,
          ),
          longFields: [...longFields],
        }),
      ).toBe('ready');
      if (decoded.status !== 'ready' || !decoded.progress.exploration) throw Error('Expected durable section intent');
      expect(decoded.progress).toEqual(progress);
      const selected = captureCompletedExplorationIntent(first.view, completed);
      if (!selected) throw Error('Expected the actual completed walkthrough selection');
      expect(selected.history).toEqual(captured.history);
      const shown = { ...state, solved: true, walkthrough: 'card' as const, revealed: completed.solution.steps.length, hideAnswer: false };
      const presented: StoredSolutionProgress = {
        ...progress,
        surface: 'walkthrough',
        walkthrough: captureWalkthroughProgress(
          shown,
          completed.solution,
          { kind: 'exploration', exploration: selected },
          completed.evidence,
        ),
      };
      const compoundWire = encodeSolutionProgress(presented);
      const presentedBytes = new TextEncoder().encode(JSON.stringify(compoundWire)).length;
      expect(presentedBytes).toBeLessThanOrEqual(SOLUTION_PROGRESS_LIMITS.bytes);
      expect(encodeSolutionProgress(compoundWire)).toEqual(compoundWire);
      const compound = decodeSolutionProgress(JSON.parse(JSON.stringify(compoundWire)), new Set(scene.points.map(({ id }) => id)));
      expect(compound).toEqual({ status: 'ready', progress: presented });
      if (compound.status !== 'ready' || !compound.progress.walkthrough) throw Error('Expected a presented section intent');
      const fresh = open(state);
      const freshAt = performance.now();
      try {
        let current = fresh.view;
        for (const event of decoded.progress.exploration.history) {
          const goals = current.openGoals.filter((goal) => stableKey(goal.quantity) === stableKey(event.target));
          expect(goals).toHaveLength(1);
          current = value(fresh.session.view(current.state, goals[0].ref));
          const resolved = resolveExplorationChoice(current, event);
          if (resolved.status !== 'ready') throw Error(resolved.status);
          current = value(fresh.session.choose(current.state, resolved.choice.ref));
        }
        expect(current.status).toBe('complete');
        const replayedAt = performance.now();
        const restored = value(fresh.session.complete(current.state));
        expect(answerKey(restored.solution)).toBe(answerKey(completed.solution));
        expect(restored.evidence.derivation?.gaps).toEqual([]);
        expect(restoreWalkthroughProgress(compound.progress.walkthrough, restored.solution, restored.evidence).status).toBe('ready');
        // Manual re-execution changes the automatic marker; the wire round-trip above retains it exactly.
        const selectors = (history: typeof captured.history) => history.map(({ kind, target, action }) => ({ kind, target, action }));
        expect(selectors(captureExplorationProgress(current).history)).toEqual(selectors(captured.history));
        Object.assign(task.meta, {
          semanticIntent: {
            name,
            rawBytes: new TextEncoder().encode(JSON.stringify(progress)).length,
            wireBytes,
            presentedBytes,
            events: captured.history.length,
            macros: provider.witnesses.map((witness) => witness.projection.macros.length),
            bundles: provider.witnesses.map(
              (witness) => new Set(witness.projection.macros.map((macro) => stableKey(macro.applications))).size,
            ),
            elapsedMs: {
              admission: admittedAt - started,
              completion: completedAt - admittedAt,
              freshAdmission: freshAt - completedAt,
              replay: replayedAt - freshAt,
              publication: performance.now() - replayedAt,
            },
          },
        });
      } finally {
        fresh.session.cancel();
      }
    } finally {
      first.session.cancel();
    }
  });
}
