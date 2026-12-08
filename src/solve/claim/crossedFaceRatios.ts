/** Present two retained intercept similarities as ordinary lengths and locate each crossing before using it. */
import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radDiv, radEq, radMul, radNeg, radSign, radSub, type Rad } from '../../math/rad';
import { colonDivisorTex } from '../helpers';
import { directedScaleValue } from '../rules/sectionRatios';
import { fitsNote } from '../types';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, LineRef } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plainPlane(id: string): string;
  plane(id: string, withBrackets?: boolean): string;
};
const sameLine = (first: LineRef, second: LineRef) => first.every((id) => second.includes(id));
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;

export function crossedFaceRatios(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: Names,
) {
  const target = goal.binding;
  if (target.kind !== 'measure.trace-meeting' || target.measure !== 'ratio') return;
  const all = [...inferences.values()];
  const l = target.point;
  const carrier: LineRef = [target.a, target.b];
  const join = all.find(({ binding }) => binding.kind === 'construction.line-intersection' && binding.point === l)?.binding;
  if (join?.kind !== 'construction.line-intersection') return;
  const transversal = sameLine(join.first, carrier) ? join.second : sameLine(join.second, carrier) ? join.first : undefined;
  if (!transversal) return;
  const draw = all.find(
    ({ binding }) => binding.kind === 'construction.parallel-intersection' && transversal.includes(binding.point),
  )?.binding;
  if (draw?.kind !== 'construction.parallel-intersection') return;
  const x = draw.point;
  const m = transversal.find((point) => point !== x)!;
  const b = draw.through;
  const first = all.find(({ binding }) => {
    if (binding.kind !== 'section.triangle-scale') return false;
    const [start, opposite, intersection] = binding.first;
    return (
      start === b &&
      intersection === x &&
      carrier.includes(opposite) &&
      draw.carrier.includes(opposite) &&
      sameLine(draw.direction, [binding.second[0], binding.second[2]]) &&
      binding.second[1] === b
    );
  });
  const firstTriangle = first?.binding;
  if (!first || firstTriangle?.kind !== 'section.triangle-scale') return;
  const c = firstTriangle.first[1];
  const [n, , k] = firstTriangle.second;
  const a = carrier.find((point) => point !== c)!;
  const cTop = draw.carrier.find((point) => point !== c)!;
  const second = all.find(({ binding }) => {
    if (binding.kind !== 'section.triangle-scale' || binding.first[0] !== l || binding.second[0] !== l) return false;
    const from: LineRef = [binding.first[1], binding.first[2]];
    const to: LineRef = [binding.second[1], binding.second[2]];
    return (sameLine(from, [a, m]) && sameLine(to, [c, x])) || (sameLine(from, [c, x]) && sameLine(to, [a, m]));
  });
  if (!second) return;
  const contains = all.find(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' &&
      binding.point === x &&
      binding.through === b &&
      sameLine(binding.direction, draw.direction) &&
      binding.plane === target.plane,
  );
  const member = goal.premises.some(({ claim }) => claim.kind === 'in-plane' && claim.point === l && claim.plane === target.plane);
  if (!contains || !member) return;
  const facts = all.flatMap(({ premises }) => premises.map(({ claim }) => claim));
  const share = (point: string, start: string, end: string) => {
    const d = facts.find(
      (claim): claim is Division => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], [start, end]),
    );
    return d && (d.a === start ? d.t : radSub(RAD_ONE, d.t));
  };
  const nShare = share(n, b, c);
  const xShare = share(x, c, cTop);
  const kDef = facts.find((claim): claim is Division => claim.kind === 'division' && claim.point === k && [claim.a, claim.b].includes(b));
  const mDef = facts.find((claim): claim is Division => claim.kind === 'division' && claim.point === m && [claim.a, claim.b].includes(a));
  if (!nShare || !interior(nShare) || !xShare || radSign(xShare) >= 0 || !mDef || !kDef) return;
  const bTop = kDef.a === b ? kDef.b : kDef.a;
  const aTop = mDef.a === a ? mDef.b : mDef.a;
  const kShare = share(k, b, bTop);
  const mShare = share(m, a, aTop);
  const t = share(l, target.a, target.b);
  if (!kShare || !interior(kShare) || !mShare || !interior(mShare) || !t || !interior(t)) return;
  const lateral = radDiv(kShare, nShare);
  if (!lateral || !radEq(xShare, radNeg(lateral))) return;
  const sourceEqual = (from: LineRef, to: LineRef) =>
    facts.some((claim) => {
      const scale = claim.kind === 'equal-directed-segments' && directedScaleValue(claim, from, to);
      return scale && radEq(scale, RAD_ONE);
    });
  if (!sourceEqual([a, aTop], [c, cTop]) || !sourceEqual([b, bTop], [c, cTop])) return;
  const ratio = radDiv(t, radSub(RAD_ONE, t))!;
  const ordered = target.a === a;
  const numerator = ordered ? mShare : lateral;
  const denominator = ordered ? lateral : mShare;
  if (!radEq(radMul(ratio, denominator), numerator)) return;

  const { plain, polygon } = names;
  const frac = (num: LineRef, den: LineRef) => `\\dfrac{${polygon(num)}}{${polygon(den)}}`;
  const vector = (line: LineRef) => `\\overrightarrow{${polygon(line)}}`;
  const introduces = (id: string) => node.introductions.some(({ point }) => point === id);
  const ownsFirst = node.owners.includes(first.owner);
  const ownsSecond = node.owners.includes(second.owner);
  const closes = node.owners.includes(goal.owner);
  // Name lookup records paragraph uses. Only read names of the selected teaching stage.
  const plane = () => names.plane(target.plane, true);
  const drawingLines = () => [
    `${polygon([b, x])}\\parallel ${polygon([n, k])},\\quad ${polygon([x])}\\in\\overleftrightarrow{${polygon(draw.carrier)}}`,
    `${polygon([b, x])}\\subset ${plane()}`,
  ];
  const similarityLines = () => [
    `\\triangle ${polygon(firstTriangle.first)}\\sim\\triangle ${polygon(firstTriangle.second)}`,
    `${vector([c, x])}=-${frac([b, c], [b, n])}\\cdot ${vector([b, k])}`,
    `${frac([c, x], [c, cTop])}=${frac([b, k], [b, bTop])}:${frac([b, n], [b, c])}=${valueInContextTex(kShare, 'factor')}:${colonDivisorTex(radToTex(nShare))}=${radToTex(lateral)}`,
  ];
  const ratioLines = () => [
    `${frac([target.a, l], [l, target.b])}=${ordered ? frac([a, m], [c, x]) : frac([c, x], [a, m])}`,
    `${frac([target.a, l], [l, target.b])}=${radToTex(numerator)}:${colonDivisorTex(radToTex(denominator))}=${radToTex(ratio)}`,
  ];
  const closingNote = () =>
    tr(
      'Подобие даёт отношение длин. Боковые рёбра равны, поэтому их длины сокращаются. Если бы секущая плоскость содержала и {{0}}, то через {{1}}, {{2}}, {{3}} она совпала бы с основанием. Но {{4}} лежит вне основания.',
      [plain(carrier), plain([a]), plain([b]), plain([c]), plain([m])],
    );
  let reading: { title: string; note: string; lines: string[] } | undefined;
  if ((ownsFirst || introduces(x)) && !ownsSecond && !closes && node.introductions.every(({ point }) => point === x)) {
    const place = tr(
      'В грани {{0}} прямые {{1}} и {{2}} пересекаются, а {{2}} ∥ {{3}}. Поэтому параллель к {{1}} через {{4}} пересекает {{3}} в {{5}}. Эта параллель лежит в секущей плоскости.',
      [names.plainPlane(draw.plane), plain([n, k]), plain([b, k]), plain(draw.carrier), plain([b]), plain([x])],
    );
    const compare = tr(
      'Треугольники подобны по параллельным сторонам. Векторы {{0}} и {{1}} противоположно направлены, поэтому так же направлены {{2}} и {{3}}.',
      [plain([n, b]), plain([b, c]), plain([c, x]), plain([b, k])],
    );
    reading = {
      title: introduces(x)
        ? tr('Параллель через {{0}} и положение {{1}}', [plain([b]), plain([x])])
        : tr('Подобие треугольников {{0}} и {{1}}', [plain(firstTriangle.first), plain(firstTriangle.second)]),
      note: [...(introduces(x) ? [place] : []), ...(ownsFirst ? [compare] : [])].join(' '),
      lines: [...(introduces(x) ? drawingLines() : []), ...(ownsFirst ? similarityLines() : [])],
    };
  } else if ((ownsSecond || introduces(l)) && !ownsFirst && node.introductions.every(({ point }) => point === l)) {
    reading = {
      title: tr('Пересечение секущей плоскости с отрезком {{0}}', [plain(carrier)]),
      note:
        tr(
          'Точки {{0}}, {{1}} принадлежат секущей плоскости и лежат по разные стороны от {{2}} на параллельных прямых через его концы. Поэтому {{3}} пересекает отрезок {{2}} в {{4}}. По двум углам получаем подобие.',
          [plain([m]), plain([x]), plain(carrier), plain(transversal), plain([l])],
        ) + (closes ? ' ' + closingNote() : ''),
      lines: [
        `${polygon([l])}=${polygon(transversal)}\\cap ${polygon(carrier)},\\quad ${polygon([l])}\\in ${plane()}`,
        `\\triangle ${polygon([l, a, m])}\\sim\\triangle ${polygon([l, c, x])}`,
        ...(closes ? ratioLines() : ratioLines().slice(0, 1)),
      ],
    };
  } else if (closes && !node.introductions.length && !ownsFirst) {
    reading = {
      title: tr('Отношение частей отрезка {{0}}', [plain(carrier)]),
      note: closingNote(),
      lines: [
        `${polygon([b, x])}\\subset ${plane()},\\quad ${polygon(transversal)}\\subset ${plane()}`,
        `${plane()}\\cap \\overleftrightarrow{${polygon(carrier)}}=\\{${polygon([l])}\\}`,
        ...ratioLines(),
      ],
    };
  }
  return reading && fitsNote(reading.note) ? reading : undefined;
}
