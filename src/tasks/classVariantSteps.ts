/**
 * The difficulty of the solution itself, not only of its answer: a variant whose intermediate values are
 * harder than the original's is not an equal task, though the answer has the same shape. A box 3 × 4 × 12 has
 * the diagonal `AC₁ = 13` and a box 3 × 4 × 10 has `AC₁ = 5√5`: both answers may be «a multiple of a root», but
 * the second one works with roots from the first line.
 *
 * The solutions of the original and of a candidate are compared step by step. The steps of one method of one
 * task kind carry stable ids (`SolutionStep.id`), so they are matched by id; the formula lines of a step are
 * matched by position. Within a line, the text is cut at `\qquad` (a line may state two facts) and then at
 * every top-level `=`; each piece that our value grammar reads (`readValue`: a whole number, a fraction, a root,
 * a multiple of π, a sum of these) is compared with the piece at the same place of the original:
 *  - a value that is rational in the original must stay rational: `13` may not become `5√5`;
 *  - the numbers of a value may be at most one digit longer than at the same place of the original.
 * A whole number that becomes a fraction (`a/2` for an odd `a`) and `k√m` that becomes `p√m/q` are odd-number
 * effects, not difficulty, and are allowed.
 *
 * A chain of equalities that is longer on one side, from the same left side, is compared by the value it arrives at.
 * A line that cannot be aligned (another number of lines or of facts, another left side with another number of equals signs) or a piece that one of the
 * two sides does not read is not a reason to reject; it is counted, so that a test can show how much of the
 * solutions the gate really looks at.
 */
import { readValue } from '../solve/answerShape';

/** The part of a solution step the comparison reads. */
export interface StepLines {
  id: string;
  lines: readonly string[];
}

export interface StepComparison {
  /** A value of the candidate is harder than the one at the same place of the original. */
  heavier: boolean;
  /** Which rule fired, for the first value found. */
  reason?: 'rational-became-irrational' | 'longer-number';
  /**
   * The first value that made the candidate heavier, as the two formula lines write it: `fact` is the candidate's
   * equality up to that value («AC_1 = 5\sqrt{5}»), `original` the original's value at the same place («13»).
   * Both are TeX.
   */
  first?: { fact: string; original: string };
  /** Values read on both sides and compared. */
  compared: number;
  /** Pieces read by one side only, lines of several rows, and lines that could not be aligned: not looked at. */
  skipped: number;
}

/** Cuts the text at every top-level occurrence of one of the separators; the separators are dropped. */
function splitTopLevel(text: string, separators: readonly string[]): string[] {
  const pieces: string[] = [];
  let depth = 0;
  let start = 0;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    if (depth === 0) {
      const separator = separators.find((candidate) => text.startsWith(candidate, index));
      if (separator) {
        pieces.push(text.slice(start, index));
        index += separator.length;
        start = index;
        continue;
      }
    }
    index += 1;
  }
  pieces.push(text.slice(start));
  return pieces;
}

/** The facts of a line, each as the pieces between its equals signs. */
function factsOf(line: string): string[][] {
  return splitTopLevel(line, ['\\qquad', '\\quad'])
    .map((fact) => fact.trim().replace(/[,;.]+$/, ''))
    .filter((fact) => fact !== '')
    .map((fact) => splitTopLevel(fact, ['=']));
}

/** A line that spreads over several rows, or holds a system, is not read. */
function isMultiRow(line: string): boolean {
  return line.includes('\\begin{') || line.includes('\\\\');
}

/**
 * Compares the solution of a candidate with the solution of the original by the rules in the module
 * description. The result says whether the candidate is harder, and how much was looked at.
 */
export function compareSolutionSteps(original: readonly StepLines[], candidate: readonly StepLines[]): StepComparison {
  const result: StepComparison = { heavier: false, compared: 0, skipped: 0 };
  const candidateById = new Map(candidate.map((step) => [step.id, step]));
  for (const step of original) {
    const other = candidateById.get(step.id);
    if (!other || other.lines.length !== step.lines.length) {
      result.skipped += step.lines.length;
      continue;
    }
    step.lines.forEach((line, index) => {
      const counterpart = other.lines[index];
      if (isMultiRow(line) || isMultiRow(counterpart)) {
        result.skipped += 1;
        return;
      }
      const left = factsOf(line);
      const right = factsOf(counterpart);
      // A chain that stops earlier on the other side (`|AB|=\sqrt{100}=10` against `|AB|=\sqrt{85}`, where a root
      // simplifies on one side only) is compared by the value it arrives at, when both start from the same left side.
      const arrival = (fact: string[], other: string[]) =>
        fact.length !== other.length && fact.length > 1 && other.length > 1 && fact[0].trim() === other[0].trim();
      if (left.length !== right.length || left.some((fact, at) => fact.length !== right[at].length && !arrival(fact, right[at]))) {
        result.skipped += 1;
        return;
      }
      left.forEach((fact, at) =>
        fact.forEach((piece, position) => {
          const other = right[at];
          if (arrival(fact, other) && position !== fact.length - 1) return;
          const counterpartPiece = arrival(fact, other) ? other[other.length - 1] : other[position];
          const before = readValue(piece);
          const after = readValue(counterpartPiece);
          if (!before || !after) {
            // Letters on both sides are the left of an equation, not a value; only a value read by one side is a gap.
            if (before || after) result.skipped += 1;
            return;
          }
          result.compared += 1;
          if (result.heavier) return;
          const reason =
            before.rational && !after.rational ? 'rational-became-irrational' : after.height > before.height + 1 ? 'longer-number' : null;
          if (reason) {
            result.heavier = true;
            result.reason = reason;
            result.first = {
              fact: right[at]
                .slice(0, arrival(fact, other) ? other.length : position + 1)
                .map((part) => part.trim())
                .join(' = '),
              original: piece.trim(),
            };
          }
        }),
      );
    });
  }
  return result;
}
