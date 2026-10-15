/**
 * Comparing the answer of a construction across scenes that differ only in unused points or in the storage
 * order of the points. The letters the solver gives the points it constructs (a meeting point, a corner of a
 * section) are the first free ones, so they legitimately change with the scene; the verdict and the structure
 * of the answer must not. Test support only.
 */
import { plainName } from '../math/format';

const CYCLIC_KINDS = new Set(['construct-section', 'construct-parallel-sections']);
const CONSTRUCTIONS = new Set([
  'construct-section',
  'construct-parallel-sections',
  'construct-parallel-line',
  'construct-projection',
  'lines-position',
]);

/**
 * The answer with the letters of constructed points (those not among `own`, the names of the task's own scene)
 * replaced by placeholders numbered in order of appearance. A section or a pair of sections names its corners
 * round a polygon starting from a corner that follows the point storage, so for them the tokens are compared
 * by their number (a corner may equally carry the name of a coincident point of the scene), with the words that follow the dash and no letters in them.
 */
export function normalizedAnswer(kind: string, solution: { answerTex: string; answerText?: string }, own: ReadonlySet<string>): string {
  if (!CONSTRUCTIONS.has(kind)) return solution.answerTex;
  const seen = new Map<string, string>();
  const cyclic = CYCLIC_KINDS.has(kind);
  const tokens: string[] = [];
  const tex = solution.answerTex.replace(/(?<![\\a-z])[A-Z](?:_\{\d+\})?/g, (token) => {
    const name = plainName(token.replace(/_\{(\d+)\}/, '$1'));
    if (cyclic) {
      tokens.push('#');
      return '#';
    }
    if (own.has(name)) {
      tokens.push(name);
      return token;
    }
    if (!seen.has(name)) seen.set(name, `#${seen.size + 1}`);
    tokens.push(seen.get(name)!);
    return seen.get(name)!;
  });
  if (!cyclic)
    return `${tex}|${(solution.answerText ?? '').replace(/(?<![А-Яа-я])[A-Z][₀-₉]*/g, (t) => (own.has(plainName(t)) ? t : '#'))}`;
  return `${tokens.length}|${(solution.answerText ?? '')
    .split('— ')
    .pop()!
    .replace(/[A-Za-z][A-Za-z₀-₉]*/g, '')}`;
}
