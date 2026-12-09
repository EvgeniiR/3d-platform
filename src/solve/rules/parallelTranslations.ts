/** The component translations of two segments may be established independently. */
import { factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, LineRef, ProofSnapshot, RuleBinding, Triple } from '../claim/types';
import { figureStructure } from '../planning/structure/figureStructure';
import type { FigureStructure } from '../planning/structure/types';
import { direction, makeRule, result, sameLine } from './pilotIncidence';

type OppositeSides = Extract<RuleBinding, { kind: 'regular.opposite-sides' }>;
type TranslationComposition = Extract<RuleBinding, { kind: 'parallel.translation-composition' }>;

const equal = (first: LineRef, second: LineRef): Claim => ({ kind: 'equal-directed-segments', first, second });
const parallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const ends = ([first, , last]: Triple): LineRef => [first, last];
const consecutive = (size: number, first: number, second: number): boolean =>
  first >= 0 && second >= 0 && [1, size - 1].includes(Math.abs(first - second));

function areOppositeSides({ cycle, first, second }: Pick<OppositeSides, 'cycle' | 'first' | 'second'>): boolean {
  const size = cycle.length;
  if (size < 4 || size % 2 !== 0 || new Set(cycle).size !== size) return false;
  const from = cycle.indexOf(first[0]),
    to = cycle.indexOf(first[1]);
  if (!consecutive(size, from, to)) return false;
  return second[0] === cycle[(to + size / 2) % size] && second[1] === cycle[(from + size / 2) % size];
}

/** A half-turn in an even regular polygon takes one side to the oppositely traversed side. */
const regularOppositeSides = makeRule({
  id: 'regular.opposite-sides',
  theorem: {
    backwardEarly: true,
    reads: ['regular-polygon', 'square'],
    outputKinds: ['equal-directed-segments', 'parallel-directions'],
    outputs: ({ first, second }) => [equal(first, second), parallel(first, second)],
    dependencies: ({ cycle }) => ({ points: cycle, planes: [] }),
  },
  backwardKinds: ['equal-directed-segments'],
  *backward({ snapshot, goal, early, spend }) {
    if (!early || goal.kind !== 'equal-directed-segments') return;
    for (const { cycle, stated } of figureStructure(snapshot.figure).rings) {
      if (!stated || ![...goal.first, ...goal.second].every((point) => cycle.includes(point))) continue;
      if (!spend()) return;
      const binding = { kind: 'regular.opposite-sides' as const, cycle, first: goal.first, second: goal.second };
      if (!areOppositeSides(binding)) continue;
      yield { binding, premises: [{ kind: 'regular-polygon', cycle }], conditions: [] };
    }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings() {},
  hypotheses(_snapshot, binding, facts) {
    if (!areOppositeSides(binding)) return null;
    const key = factKey({ kind: 'regular-polygon', cycle: binding.cycle });
    const premise = facts.find(
      (claim) =>
        (claim.kind === 'regular-polygon' || claim.kind === 'square') && factKey({ kind: 'regular-polygon', cycle: claim.cycle }) === key,
    );
    return premise ? [premise] : null;
  },
  conclude: (_snapshot, { first, second }) => result(equal(first, second), parallel(first, second)),
});

function componentEqualities({ first: [a, b, c], second: [p, q, r] }: TranslationComposition): readonly Claim[] {
  return [equal([a, b], [p, q]), equal([b, c], [q, r])];
}

const lifts = new WeakMap<
  FigureStructure,
  { readonly bottomOf: ReadonlyMap<string, string>; readonly bottomVertices: ReadonlySet<string> }
>();

/** The two consecutive segments of an oblique line between native vertices of different bases. */
function liftingPath(structure: FigureStructure, [a, b]: LineRef): Triple | null {
  if (!structure.laterals.length) return null;
  let mapped = lifts.get(structure);
  if (!mapped) {
    const bottomOf = new Map(structure.laterals.map(([bottom, top]) => [top, bottom] as const));
    mapped = { bottomOf, bottomVertices: new Set(bottomOf.values()) };
    lifts.set(structure, mapped);
  }
  const { bottomOf, bottomVertices } = mapped;
  const aFoot = bottomOf.get(a),
    bFoot = bottomOf.get(b);
  if (bFoot && bFoot !== a && bottomVertices.has(a)) return [a, bFoot, b];
  if (aFoot && aFoot !== b && bottomVertices.has(b)) return [b, aFoot, a];
  return null;
}

/** A line angle can move either diagonal to the opposite side of a stated ring. */
export function hasLiftedSideDiagonals(snapshot: ProofSnapshot, first: LineRef, second: LineRef): boolean {
  const structure = figureStructure(snapshot.figure);
  const rings = structure.rings.filter(({ cycle, stated }) => stated && cycle.length >= 4 && cycle.length % 2 === 0);
  return (
    rings.length > 0 &&
    [first, second].every((line) => {
      const path = liftingPath(structure, line);
      return path !== null && rings.some(({ cycle }) => consecutive(cycle.length, cycle.indexOf(path[0]), cycle.indexOf(path[1])));
    })
  );
}

/** Native lateral correspondences propose one decomposition, independently of labels and ring size. */
function liftingPaths(snapshot: ProofSnapshot, first: LineRef, second: LineRef): readonly [Triple, Triple] | null {
  const structure = figureStructure(snapshot.figure);
  const left = liftingPath(structure, first),
    right = liftingPath(structure, second);
  if (!left || !right) return null;
  const sharesParallelClass = (a: LineRef, b: LineRef) =>
    structure.parallelClasses.some((group) => group.some((line) => sameLine(line, a)) && group.some((line) => sameLine(line, b)));
  // A pair of declared equal sides already yields the shorter parallelogram proof.
  if (sharesParallelClass([left[0], right[0]], [left[2], right[2]])) return null;

  // Open the horizontal equality only for sides whose relation has a source or a regular polygon theorem.
  // Exact agreement alone would make unrelated chords compete for the same proof budget.
  const leftBase: LineRef = [left[0], left[1]],
    rightBase: LineRef = [right[0], right[1]];
  if (
    !sharesParallelClass(leftBase, rightBase) &&
    !structure.rings.some(({ cycle, stated }) => stated && areOppositeSides({ cycle, first: leftBase, second: rightBase }))
  )
    return null;
  return [left, right];
}

/** A direct parallelism question names both lifted diagonals of the same translation. */
export function supportsLiftedDiagonalParallelism(snapshot: ProofSnapshot, first: LineRef, second: LineRef): boolean {
  return liftingPaths(snapshot, first, second) !== null;
}

/** A single translation takes each pair of consecutive sides to its counterpart. */
const parallelTranslationComposition = makeRule({
  id: 'parallel.translation-composition',
  theorem: {
    backwardEarly: true,
    reads: ['equal-directed-segments'],
    outputKinds: ['equal-directed-segments', 'parallel-directions'],
    outputs: ({ first, second }) => [equal(ends(first), ends(second)), parallel(ends(first), ends(second))],
    dependencies: ({ first, second }) => ({ points: [...first, ...second], planes: [] }),
  },
  backwardKinds: ['parallel-directions', 'equal-directed-segments'],
  *backward({ snapshot, goal, early, spend }) {
    if (!early || (goal.kind !== 'parallel-directions' && goal.kind !== 'equal-directed-segments')) return;
    if (sameLine(goal.first, goal.second)) return;
    const paths = liftingPaths(snapshot, goal.first, goal.second);
    if (!paths || !spend()) return;
    const [first, second] = paths;
    if (goal.kind === 'equal-directed-segments' && factKey(equal(ends(first), ends(second))) !== factKey(goal)) return;
    const binding = { kind: 'parallel.translation-composition' as const, first, second };
    const premises = componentEqualities(binding);
    if (premises.every((premise) => holds(snapshot, premise))) yield { binding, premises, conditions: [] };
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings() {},
  hypotheses(snapshot, binding) {
    const [first, second] = [ends(binding.first), ends(binding.second)];
    if (sameLine(first, second) || !direction(snapshot, first) || !direction(snapshot, second)) return null;
    return componentEqualities(binding);
  },
  conclude: (_snapshot, { first, second }) => result(equal(ends(first), ends(second)), parallel(ends(first), ends(second))),
});

export const PARALLEL_TRANSLATION_RULES = [regularOppositeSides, parallelTranslationComposition] as const;
