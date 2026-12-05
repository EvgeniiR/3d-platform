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
import { planeOfSlot } from './givenPlane';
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

/** The scene names written in TeX, such as `D_{1}Q_{5}`. */
const namesIn = (tex: string): string[] => [...tex.matchAll(/([A-Z])(?:_\{(\d+)\})?/g)].map(([, letter, index]) => letter + (index ?? ''));
/** The coefficients of `\overrightarrow{X}=α\cdot\overrightarrow{U}±β\cdot\overrightarrow{V}`. */
const combination = (line: string): [number, number] => {
  const terms = [
    ...line
      .split('=')
      .slice(1)
      .join('=')
      .matchAll(/(^|[+-])\s*(.*?)\\cdot\s*\\overrightarrow\{/g),
  ];
  if (terms.length !== 2) throw new Error(`no two terms in ${line}`);
  return terms.map(([, sign, coefficient]) => printedArithmetic(coefficient || '1') * (sign === '-' ? -1 : 1)) as [number, number];
};
/**
 * The affine frame a proof announces (`e₁ = AB`, ...): printed components are checked against the world vector
 * that the named points span, so a wrong coefficient or a wrong name cannot pass.
 */
function affineFrame(solution: Solution, input: Parameters<typeof solve>[1]) {
  const point = (name: string): Vec => {
    const found = input.allPoints!.find((candidate) => candidate.name === name);
    if (!found) throw new Error(`no point ${name}`);
    return at(found);
  };
  const edge = (tex: string): Vec => {
    const [from, to] = namesIn(/\\overrightarrow\{(.*)\}$/.exec(tex.trim())![1]);
    return sub(point(to), point(from));
  };
  const frame = step(solution, 'affine-basis').lines;
  const [origin] = namesIn(frame[0].split('=')[0]);
  const basis = [1, 2, 3].map((i) => {
    const definitions = frame.filter((line) => line.startsWith(`\\vec{e}_{${i}}=`));
    expect(definitions).toHaveLength(1);
    return edge(definitions[0].split('=')[1]);
  });
  const volume = dot(basis[0], cross(basis[1], basis[2]));
  /** The world vector that a printed line `\overrightarrow{XY}=...` names. */
  const world = (line: string): Vec => edge(line.split('=')[0]);
  return {
    volume,
    world,
    coefficient(worldVector: Vec, i: number): number {
      return dot(worldVector, cross(basis[(i + 1) % 3], basis[(i + 2) % 3])) / volume;
    },
    origin: point(origin),
    /** The printed components of a line, after checking that they are those of its world vector. */
    printed(line: string): Vec {
      const components = vectorIn(line.split('=').slice(1).join('='));
      const spanned = basis.reduce((sum, e, i) => sum.map((c, j) => c + components[i] * e[j]) as Vec, [0, 0, 0] as Vec);
      expect(nearVec(spanned, world(line)), `${line}: components`).toBe(true);
      return components;
    },
  };
}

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
      const frame = affineFrame(solution, input);
      const lines = step(solution, 'affine-parallel-lines').lines;
      const [a, b] = lines.slice(0, 2).map((line) => frame.printed(line));
      const k = printedArithmetic(lines[2].split('=')[1].split('\\,')[0]);
      expect(nearVec(b, a.map((c) => k * c) as Vec), `${where}: k`).toBe(true);
      frame.printed(lines[3]);
      // The joining vector is not proportional to the direction: AC × AB, recomputed in the world, is not zero.
      expect(len(cross(frame.world(lines[3]), frame.world(lines[0]))), where).toBeGreaterThan(1e-6);
      expect(solution.answerText, where).toMatch(/параллельны$/);
    }
  });

  it('line and plane: the printed combination lies in the plane and a point on the line lies outside', () => {
    for (const { where, input } of trueClaims('prove-line-plane-parallel')) {
      const solution = solved('prove-line-plane-parallel', input);
      const frame = affineFrame(solution, input);
      const inPlane = step(solution, 'affine-direction-in-plane').lines;
      const [u, v] = inPlane.slice(0, 2).map((line) => frame.printed(line));
      const direction = frame.printed(inPlane[2]);
      const [first, second] = combination(inPlane[3]);
      expect(nearVec(direction, u.map((c, i) => first * c + second * v[i]) as Vec), `${where}: combination`).toBe(true);
      const off = step(solution, 'affine-point-off-plane').lines;
      const level = /^([xyz])=(.*)$/.exec(off[0]);
      if (level) {
        const [, axis, value] = level;
        const index = 'xyz'.indexOf(axis);
        const different = /^([xyz])\(([^)]+)\)=(.*)\\ne(.*)$/.exec(off[1]);
        if (!different) throw Error('Expected a different coordinate on the line');
        const [, readAxis, name, printedPoint, printedLevel] = different;
        const given = planeOfSlot(input, 'plane');
        if (typeof given === 'string') throw Error(given);
        expect(readAxis, where).toBe(axis);
        expect(namesIn(name), where).toEqual([input.slots.line[0].name]);
        expect(near(u[index], 0) && near(v[index], 0), where).toBe(true);
        const planeCoordinate = frame.coefficient(sub(at(given.through[0]), frame.origin), index);
        const lineCoordinate = frame.coefficient(sub(at(input.slots.line[0]), frame.origin), index);
        expect(near(printedArithmetic(value), planeCoordinate), where).toBe(true);
        expect(near(printedArithmetic(printedLevel), planeCoordinate), where).toBe(true);
        expect(near(printedArithmetic(printedPoint), lineCoordinate), where).toBe(true);
        expect(near(lineCoordinate, planeCoordinate), where).toBe(false);
        continue;
      }
      const join = frame.printed(off[0]);
      const printed = lastValue(off[2]);
      expect(near(printed, dot(u, cross(v, join))), `${where}: determinant`).toBe(true);
      expect(
        near(printed, dot(frame.world(inPlane[0]), cross(frame.world(inPlane[1]), frame.world(off[0]))) / frame.volume),
        `${where}: world`,
      ).toBe(true);
      expect(Math.abs(printed), where).toBeGreaterThan(1e-6);
    }
  });

  it('planes: the printed coefficients give both direction vectors, and the second plane misses the first', () => {
    for (const { where, input } of trueClaims('prove-planes-parallel')) {
      const solution = solved('prove-planes-parallel', input);
      const frame = affineFrame(solution, input);
      const levels = solution.steps.find((stage) => stage.id === 'affine-parallel-levels');
      if (levels) {
        const values = levels.lines.map((line, index) => {
          const given = input.planes![index === 0 ? 'plane1' : 'plane2'];
          if (typeof given === 'string' || !given) throw new Error('Expected an admitted plane');
          const [name, equation] = line.split(':\\quad ');
          const axis = 'xyz'.indexOf(equation[0]);
          const value = lastValue(equation);
          expect(name, where).toBe(given.name.tex);
          expect(axis, where).toBeGreaterThanOrEqual(0);
          for (const p of given.through) expect(near(frame.coefficient(sub(at(p), frame.origin), axis), value), where).toBe(true);
          for (const [a, b] of given.lines) expect(near(frame.coefficient(sub(at(b), at(a)), axis), 0), where).toBe(true);
          if (given.parallelTo) {
            const [a, ...other] = given.parallelTo;
            for (const p of other) expect(near(frame.coefficient(sub(at(p), at(a)), axis), 0), where).toBe(true);
          }
          return { axis, value };
        });
        expect(values).toHaveLength(2);
        expect(values[0].axis).toBe(values[1].axis);
        expect(near(values[0].value, values[1].value), where).toBe(false);
        continue;
      }
      const lines = step(solution, 'affine-parallel-planes').lines;
      const [u, v, first, second] = [0, 1, 2, 4].map((index) => frame.printed(lines[index]));
      for (const [vector, relation] of [
        [first, lines[3]],
        [second, lines[5]],
      ] as const) {
        const [alpha, beta] = combination(relation);
        expect(nearVec(vector, u.map((c, i) => alpha * c + beta * v[i]) as Vec), `${where}: ${relation}`).toBe(true);
      }
      const off = step(solution, 'affine-point-off-plane').lines;
      const printed = lastValue(off[2]);
      expect(near(printed, dot(u, cross(v, frame.printed(off[0])))), `${where}: determinant`).toBe(true);
      expect(
        near(printed, dot(frame.world(lines[0]), cross(frame.world(lines[1]), frame.world(off[0]))) / frame.volume),
        `${where}: world`,
      ).toBe(true);
      expect(Math.abs(printed), where).toBeGreaterThan(1e-6);
    }
  });

  it('skew lines: the printed plane intersection or mixed product proves noncoplanarity', () => {
    for (const { where, input } of trueClaims('prove-lines-skew')) {
      const solution = solved('prove-lines-skew', input);
      const [a, b] = step(solution, 'direction-vectors').lines.map(vectorIn);
      const coordinatePlane = solution.steps.find(({ id }) => id === 'skew-axis-plane');
      if (coordinatePlane) {
        const [, axis, coordinate] = /\\\{([xyz])=(.*)\\\}/.exec(coordinatePlane.lines[0])!;
        const fixed = ['x', 'y', 'z'].indexOf(axis);
        const [p, q] = [0, 1, 2].filter((i) => i !== fixed);
        const [origin] = input.slots.l1.map(at);
        const [other] = input.slots.l2.map(at);
        expect(near(printedArithmetic(coordinate), origin[fixed]), where).toBe(true);
        expect(near(a[fixed], 0) && !near(b[fixed], 0) && near(b[p], 0) && near(b[q], 0), where).toBe(true);
        const projected = vectorIn(coordinatePlane.lines[1].split('\\bigl\\{')[1].replace(/\\bigr\\}$/, ''));
        expect(near(projected[fixed], origin[fixed]) && near(projected[p], other[p]) && near(projected[q], other[q]), where).toBe(true);
        const delta = sub(projected, origin);
        const printed = lastValue(coordinatePlane.lines[3]);
        expect(near(printed, delta[p] * a[q] - delta[q] * a[p]), where).toBe(true);
        expect(Math.abs(printed), where).toBeGreaterThan(1e-6);
        expect(solution.answerTex, where).toContain('\\varnothing');
        expect(solution.answerTex, where).toContain('\\nparallel');
        continue;
      }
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
      const ratios = step(solution, 'affine-concurrent-ratios')
        .lines.filter((line) => line.includes(':'))
        .map(lastValue);
      expect(ratios.length, where).toBe(3);
      const k = solution.cues.find((cue) => cue.kind === 'point');
      if (k?.kind !== 'point') throw new Error(`${where}: no point`);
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
