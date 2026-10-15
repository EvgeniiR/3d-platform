import { beforeAll, describe, expect, it } from 'vitest';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import type { Solution, SolutionMethod } from './types';

/**
 * A geometric solution names every fact it uses and introduces every quantity before it uses it.
 *
 * Each check sweeps the task book, not one task: a sentence that leaves the angle unnamed, a
 * given unsaid or a length before its dimension is written once in a generator and shows up in
 * dozens of solutions.
 */

const solved = new Map<string, Solution>();
const key = (task: LibraryTask, method: SolutionMethod): string => `${task.id}/${method}`;

beforeAll(() => {
  for (const task of LIBRARY) {
    const { input } = libraryInput(task);
    for (const option of getMethodOptions(task.kind, input)) {
      if (!option.available) continue;
      const result = solve(task.kind, { ...input, method: option.method, scale: null });
      if (result.ok) solved.set(key(task, option.method), result.solution);
    }
  }
}, 120_000);

const solutionOf = (id: string, method: SolutionMethod): Solution => {
  const solution = solved.get(`${id}/${method}`);
  if (!solution) throw new Error(`${id}/${method} is not solved`);
  return solution;
};
const titles = (solution: Solution): string[] => solution.steps.map((step) => step.title);

describe('an angle is named before it is measured', () => {
  /** The angle of the triangle the argument reads is written as `φ = ∠XYZ` (or `θ = ∠XYZ` where φ is its complement). */
  const namesAngle = (solution: Solution): boolean =>
    solution.steps.some((step) => step.lines.some((line) => /\\(?:varphi|theta)=\\angle /.test(line)));
  /** The answers that a perpendicular or a shared line gives without any triangle. */
  const withoutTriangle = (solution: Solution): boolean => /\\varphi = (?:90|0)\^\\circ/.test(solution.answerTex);

  for (const kind of ['angle-line-plane', 'angle-lines'] as const) {
    it(`every geometric ${kind} solution of the book writes the angle it reads`, () => {
      let swept = 0;
      for (const task of LIBRARY.filter((candidate) => candidate.kind === kind)) {
        const solution = solved.get(key(task, 'synthetic'));
        if (!solution) continue;
        swept += 1;
        expect(namesAngle(solution) || withoutTriangle(solution), `${task.id}: ${solution.steps.at(-1)?.lines.join(' | ')}`).toBe(true);
      }
      expect(swept).toBeGreaterThan(5);
    });
  }

  it('the line against a plane names the perpendicular and the projection in the step that measures it', () => {
    const lastLines = solutionOf('school-pyramid4-edge-base', 'synthetic').steps.at(-1)!;
    expect(lastLines.lines.some((line) => /\\perp \(/.test(line))).toBe(true);
    expect(lastLines.lines.some((line) => /\\varphi=\\angle /.test(line))).toBe(true);
    expect(lastLines.note).toMatch(/проекция прямой/);
  });

  it('a line that replaces a given one is tied to it in the note of the angle', () => {
    const last = solutionOf('cube-midpoint-angle', 'synthetic').steps.at(-1)!;
    expect(last.lines.some((line) => /\\varphi=\\angle AMC/.test(line))).toBe(true);
    expect(last.note).toMatch(/^MC ∥ BB₁, поэтому угол между прямыми AM и BB₁ равен углу между AM и MC\./);
  });
});

describe('no step only repeats what was written', () => {
  it('in every step of every geometric and volume solution of the book, at least one formula is new', () => {
    for (const [id, solution] of solved) {
      if (!/\/(?:synthetic|volume)$/.test(id)) continue;
      const written = new Set<string>();
      solution.steps.forEach((step, index) => {
        const last = index === solution.steps.length - 1;
        const restated = step.lines.length > 0 && step.lines.every((line) => written.has(line));
        expect(restated && !last && !step.defines, `${id}, step ${index + 1} «${step.title}» only repeats earlier formulas`).toBe(false);
        step.lines.forEach((line) => written.add(line));
      });
    }
  });
});

describe('a given is said where the argument uses it', () => {
  it('the point the statement puts on a segment is restated with «по условию» in the step that leans on it', () => {
    const prism = solutionOf('supplement1-prism-proof-a1l-abc', 'synthetic').steps.at(-1)!;
    expect(prism.lines).toContain('L\\in B_{1}C_{1}');
    expect(prism.note).toMatch(/^L лежит на B₁C₁ по условию\./);
    const tetrahedron = solutionOf('supplement1-tetrahedron-proof-mn-acd', 'synthetic').steps.at(-1)!;
    expect(tetrahedron.lines).toContain('K\\in CD');
    expect(tetrahedron.note).toMatch(/^K лежит на CD по условию\./);
  });

  it('two segments of one plane that are said to meet are not parallel, and the step says why', () => {
    for (const id of [
      'supplement1-tetrahedron-proof-face-centre-cevians',
      'supplement1-tetrahedron-proof-cevian-bimedians',
      'supplement1-tetrahedron-proof-bimedians',
    ]) {
      const meeting = solutionOf(id, 'synthetic').steps.filter((step) => /^Точка пересечения /.test(step.title));
      expect(meeting.length, id).toBeGreaterThan(0);
      for (const step of meeting)
        expect(step.note, `${id}: ${step.title}`).toMatch(/не параллельны, поэтому их прямые пересекаются|диагонали параллелограмма/);
    }
  });
});

describe('a quantity is introduced before it is used', () => {
  it('the centre of a face is named as the meeting of its diagonals before its halves are used', () => {
    for (const id of ['supplement1-prism-proof-planes-side-centres']) {
      const steps = solutionOf(id, 'synthetic').steps;
      const centres = steps.filter((step) => /^Центр грани/.test(step.title));
      expect(centres.length, id).toBeGreaterThan(0);
      for (const step of centres) {
        expect(step.lines[0], id).toMatch(/^O_\{?\d*\}?=[A-Za-z_{}0-9]+\\cap [A-Za-z_{}0-9]+/);
        expect(step.note, id).not.toMatch(/чётным числом сторон/);
      }
    }
  });

  it('a side of the base that the task gives is written before the radius computed from it', () => {
    let swept = 0;
    for (const [id, solution] of solved) {
      if (!id.endsWith('/synthetic')) continue;
      const all = titles(solution);
      const side = all.indexOf('Сторона основания'),
        radius = all.indexOf('Радиусы основания');
      if (side < 0 || radius < 0) continue;
      swept += 1;
      expect(side, `${id}: ${all.join(' > ')}`).toBeLessThan(radius);
    }
    expect(swept).toBeGreaterThan(3);
  });

  it('the perpendicular to the base is written before the length of the slanted edge that is read from its right triangle', () => {
    const all = titles(solutionOf('pyramid-lateral-edge-angle', 'synthetic'));
    expect(all.indexOf('Высота к основанию')).toBeGreaterThanOrEqual(0);
    expect(all.indexOf('Высота к основанию')).toBeLessThan(all.indexOf('Боковое ребро'));
  });

  it('the trace of a plane parallel to a diagonal locates its meeting point by the equal triangles it makes with the figure', () => {
    const steps = solutionOf('supplement1-cube-parallel-bc1', 'traces').steps;
    const located = steps.findIndex((step) => step.lines.includes('\\triangle D_{1}A_{1}X=\\triangle CBC_{1}'));
    const introduced = steps.findIndex((step) => step.lines.includes('D_{1}\\in DX'));
    expect(located, steps.map((step) => step.lines.join(' | ')).join('\n')).toBeGreaterThanOrEqual(0);
    // The point X is introduced by the step that draws the trace, before the lemma that places it.
    expect(introduced).toBeGreaterThanOrEqual(0);
    expect(introduced).toBeLessThan(located);
    expect(steps[located].lines).toContain('D_{1}X=CC_{1}=DD_{1}');
  });
});
