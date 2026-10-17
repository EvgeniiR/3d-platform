import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import type { SolutionStep } from '../types';
import { angleKey, auxiliaryAngleSymbol, renameAuxiliaryAngles } from './auxiliaryAngleSymbols';

const step = (lines: string[], note = ''): SolutionStep => ({ id: 's', title: 't', lines, note, cues: [] }) as unknown as SolutionStep;

describe('one symbol names one angle in a proof', () => {
  it('keeps the same angle under reversed rays and gives a second angle the next symbol', () => {
    expect(angleKey('C_{1}BC')).toBe(angleKey('CBC_{1}'));
    expect(angleKey('AOC')).not.toBe(angleKey('ASC'));
    const renamed = renameAuxiliaryAngles([
      step(['\\theta=\\angle AOC=\\dfrac{2\\cdot 360^\\circ}{4}']),
      step(['\\theta=\\angle ASC', '\\cos\\theta=-\\dfrac{1}{17}'], 'Угол θ тупой.'),
      step(['\\cos\\varphi=|\\cos\\theta|'], 'Берём модуль косинуса θ.'),
      step(['\\theta=\\angle CSA', '\\varphi=\\theta']),
    ]);
    expect(renamed.map((s) => s.lines)).toEqual([
      ['\\theta=\\angle AOC=\\dfrac{2\\cdot 360^\\circ}{4}'],
      ['\\alpha=\\angle ASC', '\\cos\\alpha=-\\dfrac{1}{17}'],
      ['\\cos\\varphi=|\\cos\\alpha|'],
      ['\\alpha=\\angle CSA', '\\varphi=\\alpha'],
    ]);
    expect(renamed.map((s) => s.note)).toEqual(['', 'Угол α тупой.', 'Берём модуль косинуса α.', '']);
  });
  it('allocates distinct symbols, never φ, and fails loudly when the pool is exhausted', () => {
    const pool: string[] = [];
    for (let i = 0; i < 8; i++) pool.push(auxiliaryAngleSymbol(i).tex);
    expect(new Set(pool).size).toBe(8);
    expect(pool).not.toContain('\\varphi');
    expect(() => auxiliaryAngleSymbol(8)).toThrow(/exhausted/);
    const nine = Array.from({ length: 9 }, (_, i) => step([`\\theta=\\angle A${'B'.repeat(i + 1)}C`]));
    expect(() => renameAuxiliaryAngles(nine)).toThrow(/exhausted/);
    expect(() => renameAuxiliaryAngles(nine.slice(0, 8))).not.toThrow();
  });
  const kinds = ['angle-lines', 'angle-planes', 'angle-line-plane', 'dihedral-edge'];
  const tasks = LIBRARY.filter((task) => kinds.includes(task.kind));
  it.each(tasks.map((task) => task.id))('binds no auxiliary angle symbol to two angles in %s', (id) => {
    const task = tasks.find((candidate) => candidate.id === id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({
      ...loaded.loaded,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    });
    for (const method of ['synthetic', 'coordinate'] as const) {
      const result = solve(task.kind, { ...input, method, scale: null });
      if (!result.ok) continue;
      const bound = new Map<string, Set<string>>();
      for (const line of result.solution.steps.flatMap((s) => s.lines)) {
        const binding = /^(\\[a-z]+)=\\angle ((?:[^\\=\s_]|_\{[^}]*\})+)/.exec(line);
        if (binding) bound.set(binding[1], (bound.get(binding[1]) ?? new Set()).add(angleKey(binding[2])));
      }
      for (const [symbol, angles] of bound) expect(angles.size, `${id} (${method}): ${symbol} names ${[...angles].join(' and ')}`).toBe(1);
    }
  });
});
