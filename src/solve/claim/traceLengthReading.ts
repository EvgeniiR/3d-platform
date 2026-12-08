import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radAdd, radAsRat, radDiv, radEq, radMul, radSign, radSub, type Rad } from '../../math/rad';
import { colonDivisorTex } from '../helpers';
import { directedScaleValue } from '../rules/sectionRatios';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, LineRef } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
};
type Division = Extract<Claim, { kind: 'division' }>;
type Goal = Extract<SemanticInference['binding'], { kind: 'measure.trace-meeting' }>;
const sameEnds = (line: LineRef, a: string, b: string) => line.includes(a) && line.includes(b);
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
const fraction = (of: string, whole: string) => `\\dfrac{${of}}{${whole}}`;
const quotient = (a: Rad, b: Rad) => `${radToTex(a)}:${colonDivisorTex(radToTex(b))}`;

function share(facts: readonly Claim[], point: string, a: string, b: string): Rad | undefined {
  const claim = facts.find((c): c is Division => c.kind === 'division' && c.point === point && sameEnds([c.a, c.b], a, b));
  return claim && (claim.a === a ? claim.t : radSub(RAD_ONE, claim.t));
}

export function thalesLengthReading(node: SemanticExplanationNode, target: Goal, names: Names) {
  if (node.introductions.length) return;
  const thales = node.inferences.find(({ binding }) => binding.kind === 'section.thales');
  if (thales?.binding.kind !== 'section.thales') return;
  const {
    apex,
    first: [c, d],
    second: [p, q],
  } = thales.binding;
  const facts = node.inferences.flatMap(({ premises }) => premises.map(({ claim }) => claim));
  const outputs = node.assertions.map(({ claim }) => claim);
  const small = share(facts, p, apex, c),
    large = share(outputs, q, apex, d);
  if (!small || !large || !interior(small) || !radEq(small, large)) return;
  const { polygon, plain } = names;
  const ratio = (a: string, b: string, c: string) => fraction(polygon([a, b]), polygon([a, c]));
  const similar = `\\triangle ${polygon([apex, p, q])}\\sim\\triangle ${polygon([apex, c, d])}`;
  const title = tr('Подобие треугольников {{0}} и {{1}}', [plain([apex, p, q]), plain([apex, c, d])]);
  const note = tr('Отрезки {{0}} и {{1}} параллельны, поэтому треугольники подобны по двум углам.', [plain([p, q]), plain([c, d])]);
  if (node.inferences.some(({ binding }) => binding.kind === 'section.scale-compose')) {
    const division = facts.find(
      (value): value is Division =>
        value.kind === 'division' && value.point === p && [value.a, value.b].includes(apex) && ![value.a, value.b].includes(c),
    );
    if (!division) return;
    const end = division.a === apex ? division.b : division.a;
    const left = share(facts, p, apex, end),
      right = share(facts, c, apex, end);
    if (!left || !right || !interior(left) || !interior(right) || !radEq(radMul(large, right), left)) return;
    return {
      title,
      note:
        tr('Из положения точек {{0}} и {{1}} на отрезке {{2}} получаем указанные доли. ', [plain([p]), plain([c]), plain([apex, end])]) +
        note,
      lines: [
        `${ratio(apex, p, end)}=${radToTex(left)},\\quad ${ratio(apex, c, end)}=1-${radToTex(radSub(RAD_ONE, right))}=${radToTex(right)}`,
        similar,
        `${ratio(apex, q, d)}=${ratio(apex, p, c)}=${quotient(left, right)}=${radToTex(large)}`,
      ],
    };
  }
  if (q !== target.point || !sameEnds([apex, d], target.a, target.b)) return;
  const earlier = facts.find(
    (claim): claim is Division => claim.kind === 'division' && claim.point === p && claim.a === c && claim.b === apex,
  );
  const reversed = earlier ? `1-${radToTex(earlier.t)}=` : '';
  return { title, note, lines: [similar, `${ratio(apex, q, d)}=${ratio(apex, p, c)}=${reversed}${radToTex(large)}`] };
}

export function trapezoidConstructionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  target: Goal,
  names: Names,
) {
  if (node.introductions.length !== 1) return;
  const drawing = inferences.get(node.introductions[0].owner)?.binding;
  if (drawing?.kind !== 'construction.line-intersection') return;
  const [base] = node.inferences.filter(({ binding }) => binding.kind === 'section.native-face');
  if (base?.binding.kind !== 'section.native-face' || base.binding.cycle.length !== 4) return;
  const cycle = base.binding.cycle;
  const d = node.inferences.find(({ binding }) => binding.kind === 'section.division-scale')?.binding;
  if (d?.kind !== 'section.division-scale') return;
  const { point: m, a: first, b: second } = d.division;
  const [throughM, diagonal] = drawing.first.includes(m) ? [drawing.first, drawing.second] : [drawing.second, drawing.first];
  if (!throughM.includes(m)) return;
  const c = throughM.find((id) => id !== m)!;
  const dVertex = diagonal.find((id) => id === first || id === second);
  if (!dVertex) return;
  const a = diagonal.find((id) => id !== dVertex)!;
  const opposite = dVertex === first ? second : first;
  if ([a, c, dVertex, opposite].some((id) => !cycle.includes(id)) || new Set([a, c, dVertex, opposite]).size !== 4) return;
  if ((cycle.indexOf(a) - cycle.indexOf(dVertex)) % 2 !== 0) return;
  const facts = node.inferences.flatMap(({ premises }) => premises.map(({ claim }) => claim));
  const equal = facts.some((claim) => {
    if (claim.kind !== 'equal-directed-segments') return false;
    const k = directedScaleValue(claim, [a, c], [dVertex, opposite]);
    return k && radEq(radAbs(k), RAD_ONE);
  });
  const portion = share(facts, m, dVertex, opposite);
  if (!equal || !portion || !interior(portion)) return;
  const owner = [...inferences.values()].find(
    ({ binding }) =>
      binding.kind === 'incidence.point-on-contained-line' &&
      binding.point === drawing.point &&
      binding.plane === target.plane &&
      sameEnds(binding.line, c, m),
  );
  if (!owner) return;
  const { plain, polygon } = names;
  return {
    title: tr('Диагонали трапеции {{0}}', [plain([a, c, dVertex, m])]),
    note: tr(
      'В грани {{0}} противоположные стороны {{1}} и {{2}} равны и параллельны. Точка {{3}} лежит на {{2}}, поэтому {{4}} — трапеция. Обозначим через {{5}} точку пересечения диагоналей {{6}} и {{7}}. Она лежит внутри трапеции, а поскольку {{7}} лежит в секущей плоскости, то и {{5}} лежит в ней.',
      [
        plain(cycle),
        plain([a, c]),
        plain([dVertex, opposite]),
        plain([m]),
        plain([a, c, dVertex, m]),
        plain([drawing.point]),
        plain([a, dVertex]),
        plain([c, m]),
      ],
    ),
    lines: [
      `${polygon([a, c])}\\parallel ${polygon([dVertex, m])},\\quad ${polygon([a, c])}=${polygon([dVertex, opposite])}`,
      `${fraction(polygon([dVertex, m]), polygon([dVertex, opposite]))}=${radToTex(portion)}`,
      `${polygon([drawing.point])}=${polygon([a, dVertex])}\\cap ${polygon([c, m])}`,
      `${polygon([drawing.point])}\\in ${names.plane(target.plane, true)}`,
    ],
  };
}

/** The signed internal proof of the diagonal intercept is read as two ordinary lengths. */
export function trapezoidDiagonalReading(node: SemanticExplanationNode, inferences: ReadonlyMap<string, SemanticInference>, names: Names) {
  if (node.introductions.length) return;
  const { polygon, plain } = names;
  const similarity = node.inferences.find(
    ({ binding }) => binding.kind === 'section.triangle-scale' && binding.first[0] === binding.second[0],
  );
  const b = similarity?.binding;
  if (!similarity || b?.kind !== 'section.triangle-scale') return;
  const [x, a, c] = b.first,
    [, d, m] = b.second;
  if (new Set([x, a, c, d, m]).size !== 5 || !sameEnds(b.knownFirst, a, c) || !sameEnds(b.knownSecond, d, m)) return;
  const drawing = [...inferences.values()].find(
    ({ binding }) =>
      binding.kind === 'construction.line-intersection' &&
      binding.point === x &&
      [binding.first, binding.second].some((line) => sameEnds(line, a, d)) &&
      [binding.first, binding.second].some((line) => sameEnds(line, c, m)),
  );
  const at = share(
    node.assertions.map(({ claim }) => claim),
    x,
    a,
    d,
  );
  const scale = similarity.premises
    .map(({ claim }) =>
      claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments' ? directedScaleValue(claim, [a, c], [d, m]) : null,
    )
    .find((value): value is Rad => value !== null);
  // With the common vertex, a negative scale places both pairs of ends on opposite rays.
  // Equal bases give a parallelogram, for which this trapezoid reading does not apply.
  if (!drawing || !at || !interior(at) || !scale || radSign(scale) >= 0) return;
  const k = radAbs(scale);
  if (radEq(k, RAD_ONE)) return;
  if (!radEq(at, radDiv(k, radAdd(RAD_ONE, k))!)) return;
  const ratio = (p: LineRef, q: LineRef) => fraction(polygon(p), polygon(q));
  const q = radAsRat(k);
  const part = q ? fraction(`${q.n}`, `${q.n}+${q.d}`) : fraction(radToTex(k), `${radToTex(k)}+1`);
  return {
    title: tr('Подобие по параллельным основаниям трапеции'),
    note: tr(
      'Треугольники {{0}} и {{1}} подобны по вертикальным углам и углам при параллельных основаниях. Точка {{2}} лежит между {{3}} и {{4}}, поэтому длины частей диагонали складываются.',
      [plain(b.first), plain(b.second), plain([x]), plain([a]), plain([d])],
    ),
    lines: [
      `\\triangle ${polygon(b.first)}\\sim\\triangle ${polygon(b.second)}`,
      `${ratio([a, x], [x, d])}=${ratio([a, c], [d, m])}=${radToTex(k)}`,
      `${ratio([a, x], [a, d])}=${part}=${radToTex(at)}`,
    ],
  };
}

export function traceMeasureResultReading(node: SemanticExplanationNode, inference: SemanticInference, names: Names) {
  const b = inference.binding;
  if (b.kind !== 'measure.trace-meeting' || node.inferences.some(({ source, binding }) => !source && binding.kind !== b.kind)) return;
  const facts = inference.premises.map(({ claim }) => claim);
  const t = share(facts, b.point, b.a, b.b);
  if (!t || !interior(t)) return;
  const { polygon, plain } = names;
  const first = polygon([b.a, b.point]),
    second = polygon([b.point, b.b]),
    whole = polygon([b.a, b.b]);
  if (b.measure === 'ratio') {
    const rest = radSub(RAD_ONE, t);
    const ratio = radDiv(t, rest)!;
    return {
      title: tr('Отношение частей отрезка {{0}}', [plain([b.a, b.b])]),
      note: tr('Из целого отрезка вычитаем первую часть и сравниваем длины двух частей.'),
      lines: [
        `${fraction(second, whole)}=1-${radToTex(t)}=${radToTex(rest)}`,
        `${fraction(first, second)}=${quotient(t, rest)}=${radToTex(ratio)}`,
      ],
    };
  }
  const length = facts.find((fact) => fact.kind === 'length-sq' && sameEnds(fact.segment, b.a, b.b));
  const answer = node.assertions.find(({ claim }) => claim.kind === 'length-sq' && sameEnds(claim.segment, b.a, b.point))?.claim;
  if (length?.kind !== 'length-sq' || answer?.kind !== 'length-sq') return;
  return {
    title: tr('Длина {{0}}', [plain([b.a, b.point])]),
    note: tr('Умножаем долю отрезка на его полную длину.'),
    lines: [
      `${first}=${valueInContextTex(radAbs(t), 'factor')}\\cdot ${whole}=${valueInContextTex(radAbs(t), 'factor')}\\cdot ${rootValue(length.value).tex}=${rootValue(answer.value).tex}`,
    ],
  };
}
