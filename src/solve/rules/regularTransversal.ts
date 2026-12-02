/** The sine rule and inscribed angles determine signed intersections of regular-polygon chords. */
import { RAD_ONE, RAD_ZERO, radDiv, radFromInt, radIsZero, radMul, radNeg, radSqrtRat, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Claim, Cycle, LineRef, RuleBinding } from '../claim/types';
import { boundPremises, makeRule, result } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'regular.transversal-direction' | 'regular.transversal-division' }>;
// cos(kπ/12). Every value belongs to the project's finite radical field.
const quarter = radDiv(RAD_ONE, radFromInt(4))!;
const half = radDiv(RAD_ONE, radFromInt(2))!;
const cosines = [
  RAD_ONE,
  radMul(quarter, radSub(radSqrtRat(rat(6)), radNeg(radSqrtRat(rat(2))))),
  radMul(half, radSqrtRat(rat(3))),
  radMul(half, radSqrtRat(rat(2))),
  half,
  radMul(quarter, radSub(radSqrtRat(rat(6)), radSqrtRat(rat(2)))),
  RAD_ZERO,
];
function cosine(step: number): Rad {
  step = ((step % 24) + 24) % 24;
  if (step > 12) step = 24 - step;
  return step > 6 ? radNeg(cosines[12 - step]) : cosines[step];
}
/** The four directed inscribed angles used by the sine-law proof. */
export function regularTransversalFactors(
  cycle: Cycle,
  first: LineRef,
  second: LineRef,
): {
  degrees: readonly [number, number, number, number];
  sines: readonly [Rad, Rad, Rad, Rad];
  numerator: Rad;
  denominator: Rad;
  t: Rad;
} | null {
  const n = cycle.length;
  if (![3, 4, 6, 12].includes(n) || new Set(cycle).size !== n || first[0] === first[1] || second[0] === second[1]) return null;
  const [i, j, k, l] = [...first, ...second].map((p) => cycle.indexOf(p));
  if ([i, j, k, l].some((at) => at < 0)) return null;
  const angles = [i - k, j - k, l - k, i + j - k - l] as const;
  const degrees = angles.map((angle) => (angle * 180) / n) as unknown as readonly [number, number, number, number];
  const sines = angles.map((angle) => cosine(6 - (angle * 12) / n)) as unknown as readonly [Rad, Rad, Rad, Rad];
  const numerator = radMul(sines[0], sines[1]),
    denominator = radMul(sines[2], sines[3]);
  if (radIsZero(denominator)) return null;
  const t = radDiv(numerator, denominator);
  return t ? { degrees, sines, numerator, denominator, t } : null;
}
/** Coordinates never enter this coefficient: chord length ratios and inscribed angles suffice. */
export function regularTransversalShare(cycle: Cycle, first: LineRef, second: LineRef): Rad | null {
  const adjacent = hexagonSideExtensions(cycle, first, second);
  if (adjacent) return radFromInt(adjacent.forward ? 2 : -1);
  return regularTransversalFactors(cycle, first, second)?.t ?? null;
}

/** Two sides separated by one side of a regular hexagon enclose an equilateral triangle on extension. */
export function hexagonSideExtensions(cycle: Cycle, first: LineRef, second: LineRef) {
  if (cycle.length !== 6 || new Set(cycle).size !== 6) return;
  const sideAt = (edge: LineRef) => cycle.findIndex((point, at) => edge.includes(point) && edge.includes(cycle[(at + 1) % 6]));
  const start = sideAt(first),
    end = sideAt(second);
  if (start < 0 || end < 0) return;
  const apart = (start + 6 - end) % 6;
  if (apart !== 2 && apart !== 4) return;
  const near = cycle[(end + (apart === 2 ? 1 : 0)) % 6];
  const other = cycle[(start + (apart === 2 ? 0 : 1)) % 6];
  return { near, other, forward: second[1] === near };
}
function premises(b: Binding): Claim[] | null {
  if (!regularTransversalShare(b.cycle, b.first, b.second)) return null;
  return [
    { kind: 'regular-polygon', cycle: b.cycle },
    ...(b.kind === 'regular.transversal-division'
      ? [
          { kind: 'on-line' as const, point: b.point, line: b.first },
          { kind: 'on-line' as const, point: b.point, line: b.second },
        ]
      : []),
  ];
}
function schema(id: Binding['kind']) {
  return makeRule({
    id,
    family: 'planimetry',
    chapter: 'planimetry',
    cost: id === 'regular.transversal-direction' ? 0 : 2,
    print: id === 'regular.transversal-direction' ? 'inline' : 'step',
    *bindings(view) {
      for (const binding of view.requestedBindings ?? []) {
        if (!view.spend()) return;
        if (binding.kind === id) yield binding as Binding;
      }
    },
    bound: {
      domain: (_v, b) => regularTransversalShare(b.cycle, b.first, b.second) !== null,
      *select(view, b) {
        const selected = premises(b);
        if (selected) {
          const actual = boundPremises(view, selected);
          if (actual) yield actual;
        }
      },
    },
    hypotheses: (_s, b) => premises(b),
    conclude(_s, b) {
      const t = regularTransversalShare(b.cycle, b.first, b.second);
      if (!t) return null;
      return b.kind === 'regular.transversal-direction'
        ? result({ kind: 'not-parallel-directions', first: b.first, second: b.second })
        : result({ kind: 'division', point: b.point, a: b.second[0], b: b.second[1], t });
    },
  });
}
export const regularTransversalDirection = schema('regular.transversal-direction');
export const regularTransversalDivision = schema('regular.transversal-division');
export const SECTION_REGULAR_TRANSVERSAL_RULES = [regularTransversalDirection, regularTransversalDivision] as const;
