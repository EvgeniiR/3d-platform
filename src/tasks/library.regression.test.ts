import { describe, expect, it } from 'vitest';
import { PREFERENCES } from '../solve/bench/preferences';
import { slotsToPoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { isClaimKind } from '../solve/claims';
import { solve } from '../solve/solvers';
import { getTaskSpec } from '../solve/types';
import { loadLibraryTask } from './library';
import { isPlaneSlotValue } from '../solve/types';
import { armsAlike, libraryInput, retiredLibraryMethod, sampledLibraryPairs } from './libraryCorpus.testSupport';

// The default tier solves the first entry of every (kind, method, body) cell; `DEEP=1` solves every pair.
const PAIRS = sampledLibraryPairs().map(({ task, method }) => [`${task.id} / ${method}`, task, method] as const);

describe('authored task collection', () => {
  it.each(PAIRS)('solves the independent fixture: %s', (_id, task, method) => {
    const loaded = loadLibraryTask(task);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const resolved = resolveScene(loaded.loaded.scene);
    expect(resolved.errors).toEqual([]);

    const { input } = libraryInput(task);
    const { slots } = input;
    const bodyIds = new Set([...loaded.loaded.scene.bodies, ...loaded.loaded.scene.polyhedra].map((object) => object.id));
    expect(slotsToPoints(loaded.loaded.slots, input.allPoints!).missing.filter((id) => !bodyIds.has(id))).toEqual([]);

    for (const slot of getTaskSpec(task.kind).slots) {
      // There is nothing to fill a body-choice slot with: it stores no points, and without a value it means
      // the polyhedron itself — exactly what every taskbook task cuts.
      if (slot.target) continue;
      // A plane given by parallelism holds fewer or more points than three: the field reads its own form.
      if (isPlaneSlotValue(loaded.loaded.slots[slot.key])) continue;
      expect(slots[slot.key]?.length ?? 0).toBe(slot.count);
    }

    const result = solve(task.kind, { ...input, method });
    if (retiredLibraryMethod(task, method)) {
      expect(result.ok, 'The unsupported pair is explicitly declared after engine retirement').toBe(false);
      if (!result.ok) expect(result.error.trim()).not.toBe('');
      return;
    }
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    // A round body's formula whose dimensions are all given is one step — rule, substitution, result —
    // because a given dimension is substituted, never restated in a step of its own.
    const bodyFormula = result.solution.steps.some((step) => step.id.startsWith('solid-'));
    // A proof of a parallelism the figure itself gives is one step too: the step states the claim with its reason, and a second one saying «shown above» would add nothing.
    // The preference table names the solutions that are one step by design (`bench/preferences.ts`, which also pins them to exactly one).
    const oneStep = PREFERENCES.some((row) => row.task === task.id && row.method === method && 'oneStep' in row);
    expect(result.solution.steps.length).toBeGreaterThanOrEqual(
      bodyFormula || oneStep || isClaimKind(task.kind) || result.diagnostics?.kind === 'semantic-proof' ? 1 : 2,
    );
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeGreaterThan(0);
      // A formula contains no Cyrillic outside a \text group: the math fonts of KaTeX do not have it, its text font does.
      for (const line of step.lines) expect(line.replace(/\\text\{[^{}]*\}/g, '')).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(result.solution.answerTex.replace(/\\text\{[^{}]*\}/g, '')).not.toMatch(/[А-Яа-яЁё]/);

    if (task.expected) {
      // Qualitative decisions are independent of certificate notation and traversal order.
      if (!isClaimKind(task.kind) && !['lines-position', 'section-kind', 'polyhedron-kind'].includes(task.kind)) {
        const value = (tex: string) => (task.kind === 'solid-volume' ? tex.slice(tex.indexOf('=') + 1).trim() : tex);
        expect(armsAlike(value(result.solution.answerTex))).toBe(armsAlike(value(task.expected)));
      }
      expect(result.solution.answerText ?? null).toBe(task.expectedText ?? null);
    }
  });
});
