/**
 * A semantic proof names a face or a plane by the cycle its claims carry, so the same triangle may
 * read «AGS» where the task writes «SAG». The task's order is the only one a solution may use
 * (`planeNames.ts`), and every cyclic order of the letters denotes the same polygon, so the
 * proof's text is rewritten at the boundary instead of in each of its templates.
 *
 * A name is a run of adjacent point names. Only a run that holds exactly the letters of a named
 * face or plane, in another rotation or reflection of it, is rewritten; a name that goes round
 * the figure in neither order, a longer run and an angle (`\angle A₁AD` names its vertex first)
 * are left as written.
 */
import { vEq } from '../math/vec3';
import { namedPlane } from './planeNames';
import type { Cue, Solution, SolveInput, SolutionStep } from './types';

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';
const POINT = /(?<![a-z\\])[A-Z](?:[₀-₉]|_\{\d\})*(?![a-z])/y;
const ANGLE = /(?:\\angle\s*|∠)(?:[A-Z](?:[₀-₉]|_\{\d\})*){3}/gu;

interface Named {
  /** The letters of the name, one per corner, in the plain spelling with a Unicode index. */
  readonly letters: readonly string[];
  readonly variants: ReadonlySet<string>;
}

const plainLetter = (token: string): string => token.replace(/_\{(\d)\}/g, (_m, digit: string) => SUBSCRIPT[Number(digit)]);

function cyclicVariants(letters: readonly string[]): string[] {
  const n = letters.length;
  const all: string[] = [];
  for (let start = 0; start < n; start += 1) {
    all.push(Array.from({ length: n }, (_, i) => letters[(start + i) % n]).join(''));
    all.push(Array.from({ length: n }, (_, i) => letters[(start - i + n) % n]).join(''));
  }
  return all;
}

/** The names of the task that can be written in another cyclic order, one per set of letters, by the precedence of `planeNames`. */
function namesOf(input: Pick<SolveInput, 'planeNames' | 'faces'>): Map<string, Named> {
  const result = new Map<string, Named>();
  for (const source of input.planeNames ?? []) {
    const letters = source.map((point) => point.name.replace(/(\d)$/, (_m, digit: string) => SUBSCRIPT[Number(digit)]));
    const key = [...letters].sort().join(',');
    if (result.has(key)) continue; // a weaker source of a name the task already gives
    // A source that does not go round the face it spells names no face: the proof keeps its own name.
    const face = (input.faces ?? []).find(
      (corners) => corners.length === source.length && source.every((point) => corners.some((corner) => vEq(corner, point.position))),
    );
    if (face && !namedPlane(face, [source])) continue;
    const variants = new Set(cyclicVariants(letters));
    variants.delete(letters.join(''));
    result.set(key, { letters, variants });
  }
  return result;
}

function respell(piece: string, names: ReadonlyMap<string, Named>): string {
  const runs: { from: number; to: number; tokens: string[] }[] = [];
  let run: { from: number; to: number; tokens: string[] } | null = null;
  const kept = piece.replace(ANGLE, (angle) => '\u0000'.repeat(angle.length));
  for (let at = 0; at < kept.length;) {
    POINT.lastIndex = at;
    const token = POINT.exec(kept);
    if (token) {
      if (!run) run = { from: at, to: at, tokens: [] };
      run.tokens.push(token[0]);
      run.to = at + token[0].length;
      at = run.to;
      continue;
    }
    if (run) runs.push(run);
    run = null;
    at += 1;
  }
  if (run) runs.push(run);
  let result = piece,
    shift = 0;
  for (const found of runs) {
    const letters = found.tokens.map(plainLetter);
    const named = names.get([...letters].sort().join(','));
    if (!named || named.letters.length !== letters.length || !named.variants.has(letters.join(''))) continue;
    const tex = found.tokens.some((token) => token.includes('_{'));
    const written = named.letters
      .map((letter) => (tex ? letter.replace(/([₀-₉])$/, (_m, sub: string) => `_{${SUBSCRIPT.indexOf(sub)}}`) : letter))
      .join('');
    result = result.slice(0, found.from + shift) + written + result.slice(found.to + shift);
    shift += written.length - (found.to - found.from);
  }
  return result;
}

/** The solution with every face and plane named in the order the task writes it. */
export function inTaskPlaneOrder(solution: Solution, input: Pick<SolveInput, 'planeNames' | 'faces'>): Solution {
  const names = namesOf(input);
  if (names.size === 0) return solution;
  const cue = (c: Cue): Cue => ('label' in c && typeof c.label === 'string' ? { ...c, label: respell(c.label, names) } : c);
  const step = (s: SolutionStep): SolutionStep => ({
    ...s,
    title: respell(s.title, names),
    lines: s.lines.map((line) => respell(line, names)),
    ...(s.note === undefined ? {} : { note: respell(s.note, names) }),
    cues: s.cues.map(cue),
  });
  return { ...solution, steps: solution.steps.map(step) };
}
