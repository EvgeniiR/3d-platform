/** The diagonal section gives a midpoint, its extension gives a reflected endpoint, and Menelaus gives the requested ratio. */
import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import { RAD_ONE, radAdd, radDiv, radEq, radNeg, radSign, radSub, type Rad } from '../../math/rad';
import { colonDivisorTex } from '../helpers';
import { directedScaleValue } from '../rules/sectionRatios';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, LineRef } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
  planeTriple(id: string): readonly string[] | undefined;
};
const HALF = radDiv(RAD_ONE, radAdd(RAD_ONE, RAD_ONE))!;

export function traceBoxRatioReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: Names,
) {
  const target = goal.binding;
  if (target.kind !== 'measure.trace-meeting' || target.measure !== 'ratio' || node.introductions.length !== 1) return;
  const all = [...inferences.values()];
  if (!all.some(({ binding }) => binding.kind === 'definition.box')) return;
  const measure = goal.premises.find(({ claim }) => claim.kind === 'division' && claim.point === target.point);
  const proves = measure && inferences.get(measure.evidence.app);
  if (measure?.claim.kind !== 'division' || proves?.binding.kind !== 'section.menelaus') return;
  const { triangle, first, second } = proves.binding;
  const [t0, d, t1] = triangle;
  const support = proves.premises.map(({ claim }) => claim);
  const findShare = (claims: readonly Claim[], point: string, ends: LineRef): Rad | undefined => {
    const c = claims.find((claim) => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], ends));
    return c?.kind === 'division' ? (c.a === ends[0] ? c.t : radSub(RAD_ONE, c.t)) : undefined;
  };
  const start = findShare(support, first, [d, t0]),
    end = findShare(support, second, [d, t1]);
  if (!start || !end) return;
  const [x, b, y, m, outside] =
    radEq(start, HALF) && radSign(end) < 0
      ? ([first, t0, second, t1, end] as const)
      : radEq(end, HALF) && radSign(start) < 0
        ? ([second, t1, first, t0, start] as const)
        : [];
  if (!x || !b || !y || !m || !outside || !sameLine([b, m], [target.a, target.b])) return;
  const drawn = all.flatMap(({ binding }) => (binding.kind === 'construction.line-intersection' ? [binding] : []));
  const meetX = drawn.find((binding) => binding.point === x);
  const meetY = drawn.find((binding) => binding.point === y);
  const meetK = drawn.find((binding) => binding.point === target.point);
  if (!meetX || !meetY || !meetK) return;
  const ac = sameLine(meetX.first, [d, b]) ? meetX.second : sameLine(meetX.second, [d, b]) ? meetX.first : undefined;
  if (!ac) return;
  const base = all.find(({ binding, premises }) => {
    if (binding.kind !== 'section.triangle-scale' || binding.first[0] !== x || binding.second[0] !== x) return false;
    const points = [...binding.first.slice(1), ...binding.second.slice(1)];
    if (points.length !== 4 || ![...ac, d, b].every((point) => points.includes(point))) return false;
    return premises.some(({ claim }) => {
      if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') return false;
      const factor = directedScaleValue(claim, [binding.first[1], binding.first[2]], [binding.second[1], binding.second[2]]);
      return factor && (radEq(factor, RAD_ONE) || radEq(factor, radNeg(RAD_ONE)));
    });
  });
  if (!base) return;
  const [through, lateral] = meetY.first.includes(x) ? [meetY.first, meetY.second] : [meetY.second, meetY.first];
  if (!through.includes(x) || !lateral.includes(d)) return;
  const top = through.find((point) => point !== x)!;
  const dTop = lateral.find((point) => point !== d)!;
  if (!sameLine(meetK.first, [x, y]) && !sameLine(meetK.second, [x, y])) return;
  const cutPlane = names.planeTriple(target.plane);
  if (cutPlane?.length !== 3 || !ac.every((point) => cutPlane.includes(point)) || !cutPlane.includes(top)) return;
  const facts = all.flatMap(({ premises }) => premises.map(({ claim }) => claim));
  const reflected = findShare(facts, y, [d, dTop]);
  const authored = findShare(facts, m, [d, dTop]);
  if (!reflected || !radEq(reflected, radNeg(RAD_ONE)) || !authored || radSign(authored) <= 0 || radSign(radSub(RAD_ONE, authored)) <= 0)
    return;
  const match = facts.some((claim) => {
    const equal = claim.kind === 'equal-directed-segments' && directedScaleValue(claim, [d, b], [dTop, top]);
    return equal && radEq(equal, RAD_ONE);
  });
  if (!match) return;
  const { plain, polygon } = names;
  const frac = (a: LineRef, c: LineRef) => `\\dfrac{${polygon(a)}}{${polygon(c)}}`;
  const point = node.introductions[0].point;
  const ownsDivision = (id: string) => node.assertions.some(({ claim }) => claim.kind === 'division' && claim.point === id);
  if (point === x && ownsDivision(x)) {
    return {
      title: tr('Пересечение диагоналей основания'),
      note: tr(
        'Диагонали основания {{0}} и {{1}} делятся пополам в точке {{2}}. Секущая плоскость содержит {{0}} и точку {{3}}. В диагональном сечении {{4}} её след — прямая {{5}}.',
        [plain(ac), plain([d, b]), plain([x]), plain([top]), plain([d, b, top, dTop]), plain([x, top])],
      ),
      lines: [`${polygon([x])}=${polygon(ac)}\\cap ${polygon([d, b])},\\qquad ${polygon([x, b])}=${polygon([x, d])}`],
    };
  }
  if (point === y && ownsDivision(y)) {
    return {
      title: tr('Продлим след на диагональном сечении'),
      note: tr(
        'Отразим {{0}} относительно {{1}} и получим {{2}}. В треугольнике {{3}} прямая через середину {{1}}, параллельная {{4}}, делит сторону {{5}} пополам. Эта середина и есть {{6}}, поскольку {{7}} — половина {{4}}.',
        [plain([dTop]), plain([d]), plain([y]), plain([y, dTop, top]), plain([dTop, top]), plain([y, top]), plain([x]), plain([d, x])],
      ),
      lines: [`${polygon([y, d])}=${polygon([d, dTop])},\\qquad ${polygon([x])}\\in \\overleftrightarrow{${polygon([y, top])}}`],
    };
  }
  if (point !== target.point || !node.owners.includes(proves.owner) || !node.owners.includes(goal.owner)) return;
  const sum = radAdd(RAD_ONE, authored);
  const ratio = radDiv(RAD_ONE, sum)!;
  const t = target.a === measure.claim.a ? measure.claim.t : radSub(RAD_ONE, measure.claim.t);
  const fromB = target.a === b;
  const actual = radDiv(t, radSub(RAD_ONE, t));
  if (!actual || !radEq(actual, fromB ? ratio : sum)) return;
  const k = target.point;
  const proportion = fromB ? frac([y, d], [y, m]) : frac([y, m], [y, d]);
  return {
    title: tr('Вычислим отношение по теореме Менелая'),
    note: tr(
      'Луч {{0}} входит в треугольник {{1}} через внутреннюю точку {{2}} стороны {{3}}. С прямой {{4}} он пересекается только вне треугольника, в {{5}}, поэтому выходит через {{6}} в {{7}}. Применим теорему Менелая, учитывая {{8}} = {{9}}.',
      [
        plain([y, x]),
        plain(triangle),
        plain([x]),
        plain([d, b]),
        plain([m, d]),
        plain([y]),
        plain([b, m]),
        plain([k]),
        plain([b, x]),
        plain([x, d]),
      ],
    ),
    lines: [
      `${polygon([k])}=\\overrightarrow{${polygon([y, x])}}\\cap [${polygon([b, m])}]`,
      `${frac([y, m], [y, d])}=1+${frac([d, m], [d, dTop])}=1+${radToTex(authored)}=${radToTex(sum)}`,
      `${frac([target.a, k], [k, target.b])}=${proportion}=${fromB ? `1:${colonDivisorTex(radToTex(sum))}=` : ''}${radToTex(actual)}`,
    ],
  };
}
