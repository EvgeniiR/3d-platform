import { describe, expect, it } from 'vitest';
import { slotsToPoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { isClaimKind } from '../solve/claims';
import { solve } from '../solve/solvers';
import { getTaskSpec } from '../solve/types';
import { LIBRARY, libraryStatementText, loadLibraryTask, type LibraryTask } from './library';
import { isPlaneSlotValue } from '../solve/types';
import { libraryInput } from './libraryCorpus.testSupport';

/** An angle is the same written from either arm: `\\angle ABC` and `\\angle CBA` are one claim, and the methods differ in which they print. */
function armsAlike(tex: string): string {
  return tex.replace(/\\angle ((?:[A-Z](?:_\{\d+\})?){3})/g, (_whole, points: string) => {
    const [first, vertex, last] = points.match(/[A-Z](?:_\{\d+\})?/g)!;
    return `\\angle ${[first, last].sort().join('')}|${vertex}`;
  });
}

describe('authored task collection', () => {
  it('keeps stable unique identifiers', () => {
    const ids = LIBRARY.map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(15);
  });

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
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    // A round body's formula whose dimensions are all given is one step — rule, substitution, result —
    // because a given dimension is substituted, never restated in a step of its own.
    const bodyFormula = result.solution.steps.some((step) => step.id.startsWith('solid-'));
    // A proof of a parallelism the figure itself gives is one step too: the step states the claim with its reason, and a second one saying «shown above» would add nothing.
    expect(result.solution.steps.length).toBeGreaterThanOrEqual(bodyFormula || isClaimKind(task.kind) ? 1 : 2);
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

describe('a task-book record with a plane given by parallelism', () => {
  const record = (patch: Partial<LibraryTask> = {}): LibraryTask => ({
    id: 'test-parallel-plane',
    title: 'Пирамида: сечение через K и L параллельно SC',
    statement: 'В пирамиде {figure} постройте сечение плоскостью {field:plane}.',
    template: { id: 'pyramid', params: { n: '3', a: '6', h: '4' } },
    extras: [
      { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'S' } },
      { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'S' } },
    ],
    kind: 'section',
    slots: { plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
    ...patch,
  });

  it('loads the field by point ids and keeps the form', () => {
    const loaded = loadLibraryTask(record());
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const idOf = (name: string) => loaded.loaded.scene.points.find((point) => point.name === name)?.id;
    expect(loaded.loaded.slots.plane).toEqual({ refs: ['K', 'L', 'S', 'C'].map(idOf), form: 'parallel-line' });
  });

  it('previews the field in its field style', () => {
    expect(libraryStatementText(record())).toContain('плоскостью (K, L ∥ SC)');
  });

  it('refuses a record no document could hold', () => {
    // Structure first: a parallel-line plane is four points.
    expect(loadLibraryTask(record({ slots: { plane: { refs: ['K', 'L', 'S'], form: 'parallel-line' } } })).ok).toBe(false);
    // Only a field that accepts the form may hold it.
    expect(
      loadLibraryTask(
        record({
          kind: 'angle-line-plane',
          statement: 'Найдите угол между {field:line} и {field:plane}.',
          slots: { line: ['A', 'B'], plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
        }),
      ).ok,
    ).toBe(false);
    // Names are resolved as in every other field.
    expect(loadLibraryTask(record({ slots: { plane: { refs: ['K', 'L', 'S', 'Z'], form: 'parallel-line' } } })).ok).toBe(false);
  });
});
