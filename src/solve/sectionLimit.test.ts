/**
 * The 1.5 printed-step limit compares geometric sections only with legacy coordinate solutions.
 * A checked coordinate proof has a separate presentation partition and must not remove an
 * independently supported geometric method (`limitGeometricSection` in `solvers.ts`).
 */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solveSchool } from './school';
import { solve } from './solvers';
import type { TaskKind } from './types';

const SECTIONS = LIBRARY.filter((task) => task.kind === 'section' || task.kind === 'section-kind');

function lengths(task: (typeof SECTIONS)[number]) {
  const input = libraryInput(task).input;
  const kind = task.kind as TaskKind;
  const geometric = solve(kind, { ...input, method: 'synthetic' });
  const coordinate = solve(kind, { ...input, method: 'coordinate' });
  const unlimited = solveSchool(kind, input, 'synthetic');
  return { geometric, coordinate, unlimited };
}

describe('the length limit of the geometric section', () => {
  const rows = SECTIONS.map((task) => ({ id: task.id, ...lengths(task) }));

  it('limits legacy comparisons while preserving school support beside checked coordinate proofs', () => {
    for (const { id, geometric, coordinate, unlimited } of rows) {
      if (coordinate.ok && coordinate.diagnostics?.kind === 'coordinate-proof') {
        if (unlimited.ok) expect(geometric.ok, id).toBe(true);
        continue;
      }
      if (!geometric.ok || !coordinate.ok) continue;
      expect(geometric.solution.steps.length * 2, id).toBeLessThanOrEqual(coordinate.solution.steps.length * 3);
    }
  });

  it('refuses a longer one by its length, not by a claim that the method cannot do the section', () => {
    const refused = rows.filter(({ geometric, unlimited }) => !geometric.ok && unlimited.ok).map(({ id }) => id);
    for (const { id, geometric, coordinate, unlimited } of rows) {
      if (geometric.ok || !unlimited.ok || !coordinate.ok) continue;
      expect(unlimited.solution.steps.length * 2, id).toBeGreaterThan(coordinate.solution.steps.length * 3);
      expect(geometric.error, id).toContain('намного длиннее координатно-векторного');
      expect(geometric.error, id).toContain('Выберите метод следов или координатно-векторный.');
      expect(geometric.error, id).not.toMatch(/не может|не умеет|не строит/);
    }
    // Pinned: these long geometric solutions are not shown.
    expect(refused.sort()).toEqual(['supplement1-cube-parallel-aa1c1c', 'supplement1-pyramid-mc-parallel-bd']);
  });

  it('keeps every section that was solved geometrically before the limit existed', () => {
    for (const id of ['supplement1-hexprism-a1b1d', 'supplement1-cube-klm', 'supplement1-tetrahedron-parallel-ac-bk']) {
      const row = rows.find((candidate) => candidate.id === id)!;
      expect(row.geometric.ok, id).toBe(true);
    }
  });
});
