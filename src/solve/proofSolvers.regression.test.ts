/**
 * The certificate of a proof is a set of printed facts — the factor k, the vanishing scalar product,
 * the mixed product, the division ratios — and each is checked against a recomputation from the
 * coordinates that reads the printed formulas back through KaTeX (`printedArithmetic`), over the
 * true claims of the sweep in `claims.testSupport.ts`.
 */
import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { type ClaimKind } from './claims';
import { claimCases } from './claims.testSupport';
import { solve } from './solvers';
import { NOTE_BUDGET, type Solution, type SolutionStep } from './types';
import { at, cross, dot, len, sub, type Vec } from './worlds.testSupport';

const CAP = 50;
const EPS = 1e-8;

/** The value written after the last `=` of a printed line, with a trailing `\ne 0` dropped. */
const lastValue = (line: string): number =>
  printedArithmetic(
    line
      .split('=')
      .pop()!
      .replace(/\\ne\s*0\s*$/, '')
      .replace(/\\ne\\vec\{0\}$/, '')
      .trim(),
  );
const vectorIn = (line: string): Vec => {
  const inside = /\\left\((.*)\\right\)\s*(?:\\ne\\vec\{0\})?\s*$/.exec(line.trim());
  if (!inside) throw new Error(`no vector in ${line}`);
  return inside[1].split(';').map((part) => printedArithmetic(part.replace(/\\ /g, '').trim())) as Vec;
};
const step = (solution: Solution, id: string): SolutionStep => {
  const found = solution.steps.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no step ${id}`);
  return found;
};
const near = (a: number, b: number): boolean => Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));
const nearVec = (a: Vec, b: Vec): boolean => a.every((component, i) => near(component, b[i]));
/** The last printed normal of a plane step. */
const normalOf = (planeStep: SolutionStep): Vec => vectorIn(planeStep.lines.filter((line) => /^\\vec\{n\} = \\left\(/.test(line)).pop()!);

function trueClaims(kind: ClaimKind) {
  return claimCases(kind)
    .filter((c) => c.holds)
    .slice(0, CAP);
}

function solved(kind: ClaimKind, input: Parameters<typeof solve>[1]): Solution {
  const outcome = solve(kind, input);
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}

describe('every proof states its conclusions in steps, with cues and a bounded note', () => {
  for (const kind of [
    'prove-lines-parallel',
    'prove-line-plane-parallel',
    'prove-planes-parallel',
    'prove-lines-skew',
    'prove-segments-concurrent',
  ] as const) {
    it(kind, () => {
      for (const { where, input } of trueClaims(kind)) {
        const solution = solved(kind, input);
        expect(solution.warnings, where).toEqual([]);
        expect(solution.answerText, where).toBeTruthy();
        expect(solution.answerTex, where).not.toMatch(/[\u0400-\u04FF]/);
        const ids = solution.steps.map((s) => s.id);
        expect(new Set(ids).size, where).toBe(ids.length);
        for (const s of solution.steps) {
          expect(s.cues.length, `${where}: ${s.id} cues`).toBeGreaterThan(0);
          expect((s.note ?? '').length, `${where}: ${s.id} note`).toBeGreaterThan(0);
          expect((s.note ?? '').length, `${where}: ${s.id} note`).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of s.lines) expect(line, `${where}: ${s.id}`).not.toMatch(/[\u0400-\u04FF]/);
        }
      }
    });
  }
});

describe('the printed facts equal the recomputation', () => {
  it('lines: the printed k gives v = k·u, and C is off the line AB', () => {
    for (const { where, input } of trueClaims('prove-lines-parallel')) {
      const solution = solved('prove-lines-parallel', input);
      const [a, b] = step(solution, 'direction-vectors').lines.map(vectorIn);
      const k = lastValue(step(solution, 'collinear-directions').lines[1]);
      expect(nearVec(b, a.map((c) => k * c) as Vec), `${where}: k`).toBe(true);
      const [ac, product] = step(solution, 'not-coincident').lines.map(vectorIn);
      expect(nearVec(ac, sub(at(input.slots.l2[0]), at(input.slots.l1[0]))), `${where}: AC`).toBe(true);
      expect(nearVec(product, cross(ac, a)), `${where}: AC × AB`).toBe(true);
      expect(len(product), where).toBeGreaterThan(1e-6);
      expect(solution.answerText, where).toMatch(/параллельны$/);
    }
  });

  it('line and plane: n·a = 0 and n·PM ≠ 0 for the printed normal', () => {
    for (const { where, input } of trueClaims('prove-line-plane-parallel')) {
      const solution = solved('prove-line-plane-parallel', input);
      const n = normalOf(step(solution, 'claim-plane'));
      const a = vectorIn(step(solution, 'direction-vector').lines[0]);
      const dotLines = step(solution, 'normal-dot').lines;
      expect(near(dot(n, a), 0), `${where}: n·a`).toBe(true);
      expect(near(lastValue(dotLines[dotLines.length - 1]), 0), `${where}: printed n·a`).toBe(true);
      const off = step(solution, 'point-off-plane').lines;
      const shift = vectorIn(off[0]);
      const printed = lastValue(off[off.length - 1]);
      expect(near(printed, dot(n, shift)), `${where}: n·PM`).toBe(true);
      expect(Math.abs(printed), where).toBeGreaterThan(1e-6);
    }
  });

  it('planes: the printed k gives n₂ = k·n₁, and the second plane misses the first', () => {
    for (const { where, input } of trueClaims('prove-planes-parallel')) {
      const solution = solved('prove-planes-parallel', input);
      const n1 = normalOf(step(solution, 'plane-one'));
      const n2 = normalOf(step(solution, 'plane-two'));
      const collinear = step(solution, 'normals-collinear').lines;
      const k = printedArithmetic(collinear[1].split('k=').pop()!);
      expect(nearVec(n2, n1.map((c) => k * c) as Vec), `${where}: k`).toBe(true);
      const off = step(solution, 'point-off-plane').lines;
      const printed = lastValue(off[off.length - 1]);
      expect(near(printed, dot(n1, vectorIn(off[0]))), `${where}: n₁·PQ`).toBe(true);
      expect(Math.abs(printed), where).toBeGreaterThan(1e-6);
    }
  });

  it('skew lines: the printed mixed product is the determinant and is not zero', () => {
    for (const { where, input } of trueClaims('prove-lines-skew')) {
      const solution = solved('prove-lines-skew', input);
      const [a, b] = step(solution, 'direction-vectors').lines.map(vectorIn);
      const ac = vectorIn(step(solution, 'joining-vector').lines[0]);
      const printed = lastValue(step(solution, 'mixed-product').lines.at(-1)!);
      expect(near(printed, dot(ac, cross(a, b))), `${where}: (AC, a, b)`).toBe(true);
      expect(Math.abs(printed), where).toBeGreaterThan(1e-6);
    }
  });

  it('three segments: the printed ratios are t : (1 − t) of the recomputed parameters', () => {
    const seen = { shared: 0, different: 0 };
    for (const { where, input } of trueClaims('prove-segments-concurrent')) {
      const solution = solved('prove-segments-concurrent', input);
      const ratios = step(solution, 'division-ratios').lines.map(lastValue);
      const third = step(solution, 'third-through').lines;
      const k = solution.cues.find((cue) => cue.kind === 'point');
      if (k?.kind !== 'point') throw new Error(`${where}: no point`);
      expect(third.length, where).toBe(3);
      ['s1', 's2', 's3'].forEach((key, i) => {
        const [p, q] = input.slots[key].map(at);
        const u = sub(q, p);
        const kf: Vec = [radToNumber(k.at.x), radToNumber(k.at.y), radToNumber(k.at.z)];
        const t = dot(sub(kf, p), u) / dot(u, u);
        expect(near(ratios[i], t / (1 - t)), `${where}: segment ${i + 1}`).toBe(true);
      });
      expect(solution.answerTex, where).toContain('\\cap');
      // The words say «в отношении» for one shared ratio and «в отношениях» for several, and name the ratios as printed.
      const shared = ratios.every((ratio) => near(ratio, ratios[0]));
      expect(solution.answerText, where).toContain(shared ? 'делятся ею в отношении ' : 'делятся ею в отношениях ');
      seen[shared ? 'shared' : 'different'] += 1;
    }
    expect(seen.shared).toBeGreaterThan(3);
    expect(seen.different).toBeGreaterThan(3);
  });
});
