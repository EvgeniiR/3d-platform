/**
 * The difficulty of the solution itself, not only of its answer: a variant whose intermediate values are
 * harder than the original's is not an equal task, though the answer has the same shape. A box 3 × 4 × 12 has
 * the diagonal `AC₁ = 13` and a box 3 × 4 × 10 has `AC₁ = 5√5`: both answers may be «a multiple of a root», but
 * the second one works with roots from the first line.
 *
 * The solutions of the original and of a candidate are compared step by step. The steps of one method of one
 * task kind carry stable ids (`SolutionStep.id`), so steps with the same id and the same number of lines are matched
 * by id and their formula lines by position. The numbers of a variant may change how much fits in a step, so any
 * other row is paired with the row of the candidate that states the same quantity (the left sides of its facts), in
 * whichever step it stands, in order of appearance, and only where both sides write it in the same shape. Within a line, the text is cut at `\qquad` (a line may state two facts) and then at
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
 * solutions the gate really looks at. A row that states no value is not a gap, aligned or not.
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
  /** Pieces read by one side only, lines of several rows, and lines with a value that could not be aligned: not looked at. */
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
 * The identity of a row across partitions: the left sides of its facts («AC», `\left(AH\right)^2`). A solution may write
 * the same row in another step when the numbers change how much fits on a board, so rows that are not paired by their
 * step are paired by what they state. A row without an equals sign states no value and has no identity worth pairing.
 */
function rowIdentity(line: string): string | null {
  const facts = factsOf(line);
  return facts.length && facts.every((fact) => fact.length > 1) ? facts.map((fact) => fact[0].trim()).join('\u0000') : null;
}

/** A relation («AM ⊥ BM») has nothing to read, wherever it stands; only a row with a value or an unread layout is a gap of the gate. */
function statesValue(line: string): boolean {
  return isMultiRow(line) || factsOf(line).some((fact) => fact.length > 1);
}

/**
 * Compares the solution of a candidate with the solution of the original by the rules in the module
 * description. The result says whether the candidate is harder, and how much was looked at.
 */
export function compareSolutionSteps(original: readonly StepLines[], candidate: readonly StepLines[]): StepComparison {
  const result: StepComparison = { heavier: false, compared: 0, skipped: 0 };
  const compareRows = (line: string, counterpart: string, byQuantity = false) => {
    if (isMultiRow(line) || isMultiRow(counterpart)) {
      result.skipped += 1;
      return;
    }
    const left = factsOf(line);
    const right = factsOf(counterpart);
    // A chain that stops earlier on the other side (`|AB|=\sqrt{100}=10` against `|AB|=\sqrt{85}`, where a root
    // simplifies on one side only) is compared by the value it arrives at, when both start from the same left side.
    // A row paired by what it states, not by its place, is compared only when both sides write it in the same shape: a chain
    // that is longer on one side may be another derivation of the quantity.
    const arrival = (fact: string[], other: string[]) =>
      !byQuantity && fact.length !== other.length && fact.length > 1 && other.length > 1 && fact[0].trim() === other[0].trim();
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
  };
  // Steps with the same id and the same number of lines are compared row by row. Every other row is paired with the row of
  // the candidate that states the same quantity, in whichever step the candidate writes it, in order of appearance.
  const candidateById = new Map(candidate.map((step) => [step.id, step]));
  const aligned = (step: StepLines) => candidateById.get(step.id)?.lines.length === step.lines.length;
  const alignedIds = new Set(original.filter(aligned).map((step) => step.id));
  const unpaired = new Map<string, string[]>();
  for (const step of candidate)
    if (!alignedIds.has(step.id))
      for (const line of step.lines) {
        const identity = isMultiRow(line) ? null : rowIdentity(line);
        if (identity !== null) unpaired.set(identity, [...(unpaired.get(identity) ?? []), line]);
      }
  for (const step of original) {
    if (aligned(step)) {
      const other = candidateById.get(step.id)!;
      step.lines.forEach((line, index) => compareRows(line, other.lines[index]));
      continue;
    }
    for (const line of step.lines) {
      const identity = isMultiRow(line) ? null : rowIdentity(line);
      const counterpart = identity === null ? undefined : unpaired.get(identity)?.shift();
      if (counterpart !== undefined) compareRows(line, counterpart, true);
      else if (statesValue(line)) result.skipped += 1;
    }
  }
  return result;
}
