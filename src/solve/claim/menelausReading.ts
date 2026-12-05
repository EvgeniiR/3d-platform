import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radAdd, radAsRat, radDiv, radEq, radMul, radSign, radSub } from '../../math/rad';
import { colonDivisorTex } from '../helpers';
import { interiorCevians } from './interiorCevians';
import type { Claim, RuleBinding } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
type Names = { plain(ids: readonly string[]): string; polygon(ids: readonly string[]): string };

function sideRatio(start: string, point: string, end: string, premises: readonly Claim[], names: Names) {
  const d = premises.find(
    (claim): claim is Division =>
      claim.kind === 'division' &&
      claim.point === point &&
      ((claim.a === start && claim.b === end) || (claim.a === end && claim.b === start)),
  );
  if (!d) return;
  const share = d.a === start ? d.t : radSub(RAD_ONE, d.t);
  const remainder = radSub(RAD_ONE, share);
  const left = radAbs(share);
  const right = radAbs(remainder);
  const ratio = radDiv(left, right);
  if (!ratio || radSign(ratio) <= 0) return;
  const symbol = `\\dfrac{${names.polygon([start, point])}}{${names.polygon([point, end])}}`;
  const substitution = radEq(left, right) ? '' : `=${valueInContextTex(left, 'factor')}:${colonDivisorTex(radToTex(right))}`;
  return {
    symbol,
    ratio,
    row: `${symbol}${substitution}=${radToTex(ratio)}`,
    inside: radSign(share) > 0 && radSign(remainder) > 0,
  };
}

/** When both known meetings are inside sides, Menelaus puts the third one on an extension.
 * The two ordinary length ratios also tell which endpoint of the third side comes first. */
export function exteriorMenelausReading(binding: RuleBinding, premises: readonly Claim[], division: Division, names: Names) {
  if (binding.kind !== 'section.menelaus' || division.point !== binding.target) return;
  const [start, middle, end] = binding.triangle;
  if (![division.a, division.b].includes(start) || ![division.a, division.b].includes(end)) return;
  const reversed = division.a === end;
  const fromStart = reversed ? radSub(RAD_ONE, division.t) : division.t;
  const beyondStart = radSign(fromStart) < 0;
  if (!beyondStart && radSign(radSub(fromStart, RAD_ONE)) <= 0) return;
  const [near, far, first, second] = beyondStart
    ? [start, end, binding.first, binding.second]
    : [end, start, binding.second, binding.first];
  const nearRatio = sideRatio(near, first, middle, premises, names);
  const farRatio = sideRatio(middle, second, far, premises, names);
  if (!nearRatio?.inside || !farRatio?.inside) return;
  const k = radMul(nearRatio.ratio, farRatio.ratio);
  const outside = radAbs(beyondStart ? fromStart : radSub(RAD_ONE, fromStart));
  const point = division.point;
  const { plain, polygon } = names;
  const nearPart = polygon([near, point]);
  const farPart = polygon([point, far]);
  const share = radDiv(outside, radAdd(RAD_ONE, outside));
  if (!share || !radEq(share, k) || radSign(radSub(RAD_ONE, k)) <= 0) return;
  const rows = [
    `\\dfrac{${nearPart}}{${farPart}}=${nearRatio.symbol}\\cdot ${farRatio.symbol}=${radToTex(nearRatio.ratio)}\\cdot ${radToTex(farRatio.ratio)}=${radToTex(k)}`,
    `${polygon([near])}\\in [${polygon([far, point])}]`,
  ];
  if (radEq(k, radSub(RAD_ONE, k))) rows[1] += `,\\quad ${nearPart}=${polygon([near, far])}`;
  const whole = radAdd(RAD_ONE, outside);
  rows.push(
    `\\dfrac{\\overline{${polygon([far, point])}}}{\\overline{${polygon([far, near])}}}=\\dfrac{1}{1-${radToTex(k)}}=${radToTex(whole)}`,
  );
  return {
    rows,
    note: tr(
      'Применяем теорему Менелая в треугольнике {{0}}. Точка {{1}} лежит вне стороны {{2}} и ближе к {{3}}, поэтому {{3}} находится между {{4}} и {{1}}.',
      [plain(binding.triangle), plain([point]), plain([near, far]), plain([near]), plain([far])],
    ),
  };
}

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
  const first = sideRatio(a, x, b, premises, names),
    second = sideRatio(b, n, c, premises, names);
  if (!first || !second || first.inside === second.inside) return;
  const k = radMul(first.ratio, second.ratio),
    expected = radDiv(t, radSub(RAD_ONE, t));
  if (!expected || !radEq(expected, k)) return;
  const { plain } = names;
  const cevians = interiorCevians(binding, premises, division);
  const note = cevians
    ? tr(
        'В треугольнике {{0}} точки {{1}} и {{2}} лежат внутри сторон {{3}} и {{4}}. Поэтому отрезки {{5}} и {{6}} пересекаются внутри обоих в точке {{7}}. В треугольнике {{8}} применяем теорему Менелая.',
        [
          plain([cevians.end, cevians.vertex, cevians.outer]),
          plain([cevians.inner]),
          plain([cevians.middle]),
          plain([cevians.end, cevians.vertex]),
          plain([cevians.vertex, cevians.outer]),
          plain([cevians.inner, cevians.outer]),
          plain([cevians.end, cevians.middle]),
          plain([l]),
          plain(binding.triangle),
        ],
      )
    : tr(
        'Точка {{0}} лежит на продолжении {{1}}, а {{2}} — внутри {{3}}. Возьмём внутри {{4}} точку, для которой произведение трёх отношений равно 1. По обратной теореме Менелая она лежит на прямой {{5}}, значит, это {{6}}.',
        [
          plain([first.inside ? n : x]),
          plain(first.inside ? [b, c] : [a, b]),
          plain([first.inside ? x : n]),
          plain(first.inside ? [a, b] : [b, c]),
          plain([a, c]),
          plain([x, n]),
          plain([l]),
        ],
      );
  const al = names.polygon([a, l]),
    lc = names.polygon([l, c]),
    ac = names.polygon([a, c]);
  const rational = radAsRat(k);
  const whole = rational ? `\\dfrac{${rational.n}}{${rational.n}+${rational.d}}` : `\\dfrac{${radToTex(k)}}{${radToTex(k)}+1}`;
  const ratioRows = [
    `${names.polygon([l])}\\in[${ac}]`,
    first.row,
    second.row,
    `\\dfrac{${al}}{${lc}}=${first.symbol}\\cdot${second.symbol}=${valueInContextTex(first.ratio, 'factor')}\\cdot${valueInContextTex(second.ratio, 'factor')}=${radToTex(k)}`,
  ];
  return {
    ratio: k,
    ratioRows,
    note,
    rows: [...ratioRows, `\\dfrac{\\overline{${al}}}{\\overline{${ac}}}=${whole}=${radToTex(t)}`],
  };
}
