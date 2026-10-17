import { stepDefinedLabels } from './solutionLabels';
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

describe('an angle is named before it is measured', () => {
  /**
   * The angle of the triangle the argument reads is written as `φ = ∠XYZ` (or `θ = ∠XYZ` where φ is its complement); an
   * angle read from a distance to the plane, with no foot named, is written as `φ = ∠(ℓ, (α))`.
   */
  const namesAngle = (solution: Solution): boolean =>
    solution.steps.some((step) => step.lines.some((line) => /\\(?:varphi|theta)=\\angle[ (]/.test(line)));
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
    expect(lastLines.lines.some((line) => /\\perp ?\(/.test(line))).toBe(true);
    expect(lastLines.lines.some((line) => /\\varphi=\\angle /.test(line))).toBe(true);
    expect(lastLines.note).toMatch(/проекци[юя] прямой/);
  });

  it('a line that replaces a given one is tied to it in the note of the angle', () => {
    const last = solutionOf('cube-midpoint-angle', 'synthetic').steps.at(-1)!;
    // The angle of the triangle is θ = ∠AMC; the step that concludes takes φ = |θ| for the lines.
    expect(solutionOf('cube-midpoint-angle', 'synthetic').steps.some((step) => step.lines.includes('\\theta=\\angle AMC'))).toBe(true);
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
        expect(
          restated && !last && !stepDefinedLabels(step).length,
          `${id}, step ${index + 1} «${step.title}» only repeats earlier formulas`,
        ).toBe(false);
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

  it('two segments of one plane that are said to meet are not parallel, and the step says why they cross', () => {
    for (const id of [
      'supplement1-tetrahedron-proof-face-centre-cevians',
      'supplement1-tetrahedron-proof-cevian-bimedians',
      'supplement1-tetrahedron-proof-bimedians',
    ]) {
      const meeting = solutionOf(id, 'synthetic').steps.filter((step) => /^Точка пересечения /.test(step.title));
      expect(meeting.length, id).toBeGreaterThan(0);
      for (const step of meeting)
        expect(step.note, `${id}: ${step.title}`).toMatch(
          /противоположных сторон, поэтому они пересекаются|по разные стороны от прямой другого|диагонали параллелограмма/,
        );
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

  it('a segment named in a formula whose next line substitutes numbers is written with its length at or before that step', () => {
    // A point, with the index a name of the book may carry: `A`, `C_{1}`.
    const point = '[A-Z](?:_\\{\\d+\\})?';
    const segment = new RegExp(`(?<![A-Za-z\\\\])(${point})(${point})(?![A-Za-z_])`, 'g');
    const canonical = (tex: string): string => (tex.replace(/\^\{2\}$/, '').match(new RegExp(point, 'g')) ?? []).sort().join('');
    /** The elements of an equality chain that ends in a number or a root: each of them has that value. */
    const valued = (clause: string): string[] => {
      const parts = clause.split('=');
      const value = parts.at(-1)!;
      if (parts.length < 2 || /[A-Za-z]/.test(value.replace(/\\(?:sqrt|dfrac|frac|cdot|pi|approx|circ)/g, ''))) return [];
      return parts.slice(0, -1).map(canonical);
    };
    let swept = 0;
    const offenders: string[] = [];
    for (const [id, solution] of solved) {
      if (!id.endsWith('/synthetic') && !id.endsWith('/volume')) continue;
      const task = LIBRARY.find((candidate) => candidate.id === id.slice(0, id.lastIndexOf('/')))!;
      if (!['distance-point-plane', 'distance-point-line', 'distance-skew-lines'].includes(task.kind)) continue;
      // Only the checked proofs: the id of a step of a hand-built school argument is a serial number.
      if (!solution.steps.every((step) => /^proof-|^volume-idea$/.test(step.id))) continue;
      const known = new Set<string>();
      solution.steps.forEach((step) => {
        step.lines.forEach((line, at) => {
          const next = step.lines[at + 1];
          const [head, ...rest] = line.split('=');
          // A formula in letters (`BD^{2}=AB^{2}+AD^{2}`) followed by the same formula in numbers.
          if (rest.length && next && /^[A-Z]/.test(head) && /\d/.test(next) && next.startsWith(head.replace(/\^\{2\}$/, '') + '=')) {
            // The points in the index of a symbol (`S_{ABC}`) are not segments.
            const named = [
              ...rest
                .join('=')
                .replace(/[SV]_\{(?:[^{}]|\{[^{}]*\})*\}/g, '')
                .matchAll(segment),
            ].map((match) => canonical(match[0]));
            if (named.length && !named.some((name) => next.includes(name))) {
              swept += 1;
              for (const name of named) if (!known.has(name)) offenders.push(`${id} / ${step.title}: ${line}  (${name})`);
            }
          }
          for (const clause of line.split(/,\\q?quad/)) for (const name of valued(clause)) known.add(name);
        });
      });
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
    expect(swept).toBeGreaterThan(20);
  });

  it('the perpendicular to the base is written before the length of the slanted edge that is read from its right triangle', () => {
    const steps = solutionOf('pyramid-lateral-edge-angle', 'synthetic').steps;
    const perpendicular = steps.findIndex((step) => step.lines.some((line) => /\\perp ?\(/.test(line))),
      triangle = steps.findIndex((step) => step.lines.some((line) => /^\\cos\\theta=\\dfrac\{[A-Z]{2}\}\{\\sqrt\{/.test(line)));
    expect(perpendicular).toBeGreaterThanOrEqual(0);
    expect(triangle).toBeGreaterThan(perpendicular);
  });

  it('the trace of a plane parallel to a diagonal locates its meeting point by the equal triangles it makes with the figure', () => {
    const steps = solutionOf('supplement1-cube-parallel-bc1', 'traces').steps;
    const located = steps.findIndex((step) => step.lines.includes('\\triangle D_{1}A_{1}X=\\triangle CBC_{1}'));
    const introduced = steps.findIndex((step) => step.lines.some((line) => line.startsWith('X\\in\\overleftrightarrow{DD_{1}}')));
    expect(located, steps.map((step) => step.lines.join(' | ')).join('\n')).toBeGreaterThanOrEqual(0);
    // The point X is introduced by the step that draws the trace, before the lemma that places it.
    expect(introduced).toBeGreaterThanOrEqual(0);
    expect(introduced).toBeLessThan(located);
    expect(steps[located].lines).toContain('D_{1}X=CC_{1}=DD_{1}');
  });
});
