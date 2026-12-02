import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radAsRat, radDiv, radEq, radMul, radSign, radSub } from '../../math/rad';
import { colonDivisorTex } from '../helpers';
import type { Claim, RuleBinding } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
type Names = { plain(ids: readonly string[]): string; polygon(ids: readonly string[]): string };

/** For an interior meeting, ordinary length ratios state Menelaus directly.
 * The final signed whole-side share is the same quantity the checked proof passes on. */
export function menelausReading(binding: RuleBinding, premises: readonly Claim[], division: Division, names: Names) {
  if (binding.kind !== 'section.menelaus' || division.point !== binding.target) return;
  const { a, b: c, point: l, t } = division;
  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return;
  const [start, b, end] = binding.triangle;
  const forward = a === start && c === end;
  if (!forward && (a !== end || c !== start)) return;
  const [x, n] = forward ? [binding.first, binding.second] : [binding.second, binding.first];
  const side = (start: string, point: string, end: string) => {
    const d = premises.find(
      (claim): claim is Division =>
        claim.kind === 'division' &&
        claim.point === point &&
        ((claim.a === start && claim.b === end) || (claim.a === end && claim.b === start)),
    );
    if (!d) return;
    const left = radAbs(d.a === start ? d.t : radSub(RAD_ONE, d.t));
    const right = radAbs(d.a === start ? radSub(RAD_ONE, d.t) : d.t);
    const ratio = radDiv(left, right);
    if (!ratio || radSign(ratio) <= 0) return;
    const symbol = `\\dfrac{${names.polygon([start, point])}}{${names.polygon([point, end])}}`;
    const substitution = radEq(left, right) ? '' : `=${valueInContextTex(left, 'factor')}:${colonDivisorTex(radToTex(right))}`;
    return { symbol, ratio, row: `${symbol}${substitution}=${radToTex(ratio)}` };
  };
  const first = side(a, x, b),
    second = side(b, n, c);
  if (!first || !second) return;
  const k = radMul(first.ratio, second.ratio),
    expected = radDiv(t, radSub(RAD_ONE, t));
  if (!expected || !radEq(expected, k)) return;
  const al = names.polygon([a, l]),
    lc = names.polygon([l, c]),
    ac = names.polygon([a, c]);
  const rational = radAsRat(k);
  const whole = rational ? `\\dfrac{${rational.n}}{${rational.n}+${rational.d}}` : `\\dfrac{${radToTex(k)}}{${radToTex(k)}+1}`;
  const ratioRows = [
    first.row,
    second.row,
    `\\dfrac{${al}}{${lc}}=${first.symbol}\\cdot${second.symbol}=${valueInContextTex(first.ratio, 'factor')}\\cdot${valueInContextTex(second.ratio, 'factor')}=${radToTex(k)}`,
  ];
  return {
    ratio: k,
    ratioRows,
    note: tr(
      'Прямая {{0}} пересекает стороны треугольника {{1}} или их продолжения в точках {{2}}. По теореме Менелая находим отношение частей стороны {{3}}.',
      [names.plain([x, n]), names.plain([a, b, c]), [x, n, l].map((id) => names.plain([id])).join(', '), names.plain([a, c])],
    ),
    rows: [...ratioRows, `\\dfrac{\\overline{${al}}}{\\overline{${ac}}}=${whole}=${radToTex(t)}`],
  };
}
