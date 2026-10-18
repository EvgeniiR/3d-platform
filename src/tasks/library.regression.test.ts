import { describe, expect, it } from 'vitest';
import { PREFERENCES } from '../solve/bench/preferences';
import { slotsToPoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { isClaimKind } from '../solve/claims';
import { solve } from '../solve/solvers';
import { getTaskSpec } from '../solve/types';
import { LIBRARY, loadLibraryTask } from './library';
import { isPlaneSlotValue } from '../solve/types';
import { armsAlike, libraryInput, retiredLibraryMethod } from './libraryCorpus.testSupport';

describe('authored task collection', () => {
  it.each(
    LIBRARY.flatMap((task) =>
      (task.methods ?? (['coordinate'] as const)).map((method) => [`${task.id} / ${method}`, task, method] as const),
    ),
  )('solves the independent fixture: %s', (_id, task, method) => {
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
    expect(result.solution.steps.length).toBeGreaterThanOrEqual(bodyFormula || oneStep || isClaimKind(task.kind) ? 1 : 2);
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeGreaterThan(0);
      // Formulas must contain no Cyrillic: the KaTeX fonts do not have it.
      for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(result.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);

    if (task.expected) {
      // A proof's formula is the certificate of the argument that printed it — the vector
      // relation of the coordinate proof, the premises of the criterion of the school one — so
      // `expected` pins the formula of the task's own method, and every method the words.
      // A proof's certificate is its own method's, and so is the certificate of skew lines: the coordinate argument prints the mixed product, the geometric one the criterion it applied.
      if ((!isClaimKind(task.kind) && task.kind !== 'lines-position') || method === (task.method ?? 'coordinate'))
        expect(armsAlike(result.solution.answerTex)).toBe(armsAlike(task.expected));
      expect(result.solution.answerText ?? null).toBe(task.expectedText ?? null);
    }
  });
});
