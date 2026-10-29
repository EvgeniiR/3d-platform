import { createBatchedCongruenceTemplate, createSectionCongruenceTemplate } from './sectionCongruence';
/** Elementary school derivations from independently replayed metric applications. */
import { tr } from '../../i18n/messages';
import { radToPlain, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radAdd, radEq, radFromRat, radIsOne, radMul, radNeg, radSign, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import {
  type SignedTerm,
  equalityChainTex,
  quotientSubstitutionTex,
  segmentLengthsTitle,
  substitutedTerm,
  substitutionLines,
} from '../helpers';
import {
  consumedSlots,
  createMathNames,
  divisionPlace,
  partsRatio,
  type createMathTemplate,
  type MathApplicationContext,
  type MathFragment,
} from './math';

const HALF = radFromRat(rat(1n, 2n));
const sameSegment = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));
const factor = (value: Rad) => valueInContextTex(value, 'factor');
/** A coefficient inside a sentence: `½`, `3/2`, `(1+√2)/2`; a sum without a denominator is bracketed. */
const plainCoefficient = (value: Rad) => {
  if (radEq(value, HALF)) return '½';
  const text = radToPlain(value);
  return /[+-]/.test(text.replace(/^\(.*\)\/\d+$/, '')) ? `(${text})` : text;
};
/** The consumed hypotenuse producer supplies the right angle for an exact algebraic reduction. */
export function rightTriangleFootReduction(
  app: Application,
  proof: ReplayedProof,
  needed: ReadonlyMap<string, ReadonlySet<number>>,
): boolean {
  if (app.binding.kind !== 'metric.foot-line-lengths') return false;
  const outputs = app.outputs.filter((_, at) => needed.get(app.id)?.has(at));
  if (!outputs.some((claim) => claim.kind === 'length-sq') || outputs.some((claim) => claim.kind === 'division')) return false;
  const base = proof.applications.find(({ id }) => id === app.premises[1]?.app);
  return (
    base?.binding.kind === 'metric.pythagoras' &&
    base.binding.at === app.binding.point &&
    sameSegment([base.binding.a, base.binding.b], [app.binding.a, app.binding.b])
  );
}

/** Conservative physical-row envelopes for composition by the family render policy. */
export function elementaryMetricFormulaProfile(app: Application, needed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  const outputs = app.outputs.filter((_, at) => needed.get(app.id)?.has(at));
  switch (app.binding.kind) {
    case 'metric.congruent-right-triangles':
      return 3;
    case 'metric.division-length':
      return 2 * outputs.length;
    case 'metric.affine-length':
      return 7;
    case 'metric.pythagoras-converse':
      return 3;
    case 'metric.isosceles-altitude':
      return outputs.some((claim) => claim.kind === 'length-sq') ? 6 : 3;
    case 'metric.foot-line-lengths':
      return outputs.some((claim) => claim.kind === 'length-sq' || claim.kind === 'on-line') ? 8 : 5;
    default:
      return null;
  }
}

export function createElementaryMetricTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  if (proof.snapshot !== snapshot.id) throw new Error('Elementary template needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const consumed = consumedSlots(proof);
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    if (archive.get(app.id) !== app) throw new Error('Elementary template received an application outside its checked proof');
    if (app.binding.kind === 'metric.congruent-right-triangles')
      return (snapshot.section ? createSectionCongruenceTemplate() : createBatchedCongruenceTemplate())(app, context);
    const binding = app.binding;
    if (elementaryMetricFormulaProfile(app, new Map()) === null) return null;
    const names = createMathNames(context.naming, context.onUse),
      { tex, plain, line, plainLine } = names;
    const premises = math.premises(app),
      needed = math.neededOutputs(app);
    const lines: string[] = [],
      notes: string[] = [];
    const segments = new Map<string, LineRef>();
    const retain = (a: string, b: string) => {
      if (a !== b) segments.set([a, b].sort().join('\0'), [a, b]);
    };
    const measured = (a: string, b: string) => {
      const found = premises.find(
        (claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && sameSegment(claim.segment, [a, b]),
      );
      if (!found) throw new Error('Elementary template needs a measured side premise');
      return found.value;
    };
    const outputLength = (a: string, b: string) => {
      const found = app.outputs.find(
        (claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && sameSegment(claim.segment, [a, b]),
      );
      if (!found) throw new Error('Elementary template needs its checked length output');
      return found.value;
    };
    const share = (point: string, a: string) => {
      const found = premises.find(
        (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === point,
      );
      if (!found) throw new Error('Elementary template needs its division premise');
      return found.a === a ? found.t : radSub(RAD_ONE, found.t);
    };
    const triangleCues = (vertex: string, a: string, b: string) => {
      retain(vertex, a);
      retain(vertex, b);
      retain(a, b);
    };
    let title = context.title ?? '';
    switch (binding.kind) {
      case 'metric.division-length': {
        const { point, a, b } = binding,
          t = share(point, a),
          base = measured(a, b),
          ab = line([a, b]),
          whole = rootValue(base);
        const lengths = needed.filter((c) => c.kind === 'length-sq');
        title ||= lengths.length
          ? segmentLengthsTitle(lengths.map((c) => c.segment.map(plain).join('')))
          : tr('Точка {{0}} на прямой {{1}}', [plain(point), plainLine(a, b)]);
        retain(a, b);
        const conclusions: string[] = [];
        for (const output of needed) {
          if (output.kind === 'length-sq') {
            const first = a !== point && sameSegment(output.segment, [a, point]),
              end = first ? a : b,
              part = line([end, point]),
              coefficient = radAbs(first ? t : radSub(RAD_ONE, t));
            if (radIsOne(coefficient)) lines.push(equalityChainTex([part, ab, whole.tex]));
            else
              lines.push(
                `${part}=${factor(coefficient)}\\,${ab}`,
                equalityChainTex([part, `${factor(coefficient)}\\cdot ${valueInContextTex(whole, 'factor')}`, rootValue(output.value).tex]),
              );
            conclusions.push(
              `${plainLine(end, point)} = ${radIsOne(coefficient) ? '' : `${plainCoefficient(coefficient)}·`}${plainLine(a, b)}`,
            );
            retain(end, point);
          } else if (output.kind === 'on-line')
            lines.push(`${line([a, point])} : ${ab}=${radToTex(t)}`, `${tex(point)}=${tex(radSign(t) === 0 ? a : b)}`);
        }
        // The step that also states the given division only needs the conclusion; any other restates the premise.
        const stated = context.block.applications.some((entry) =>
          entry.outputs.some((claim) => claim.kind === 'division' && claim.point === point && claim.a === a && claim.b === b),
        );
        const end = plain(radSign(t) === 0 ? a : b);
        if (!lengths.length)
          notes.push(
            stated
              ? tr('Поэтому точка {{0}} совпадает с концом {{1}}.', [plain(point), end])
              : tr('{{0}} : {{1}} = {{2}}, поэтому точка {{3}} совпадает с концом {{4}}.', [
                  plainLine(a, point),
                  plainLine(a, b),
                  radToPlain(t),
                  plain(point),
                  end,
                ]),
          );
        else if (stated) notes.push(tr('Поэтому {{0}}.', [conclusions.join(', ')]));
        else if (radSign(t) === 0 || radEq(t, RAD_ONE))
          notes.push(tr('Точка {{0}} совпадает с концом {{1}}, поэтому {{2}}.', [plain(point), end, conclusions.join(', ')]));
        else if (radEq(t, HALF))
          notes.push(tr('{{0}} — середина {{1}}, поэтому {{2}}.', [plain(point), plainLine(a, b), conclusions.join(', ')]));
        else if (partsRatio(t))
          notes.push(
            tr('{{0}} делит {{1}} в отношении {{2}} : {{3}} = {{4}}, поэтому {{5}}.', [
              plain(point),
              plainLine(a, b),
              plainLine(a, point),
              plainLine(point, b),
              partsRatio(t)!,
              conclusions.join(', '),
            ]),
          );
        else
          notes.push(
            tr('Точка {{0}} лежит на прямой {{1}} {{2}}, поэтому {{3}}.', [
              plain(point),
              plainLine(a, b),
              divisionPlace(t, plain(a), plain(b)),
              conclusions.join(', '),
            ]),
          );
        break;
      }
      case 'metric.affine-length': {
        const { point, vertex, a, b } = binding,
          t = share(point, a),
          other = radSub(RAD_ONE, t);
        const va = line([vertex, a]),
          vb = line([vertex, b]),
          vp = line([vertex, point]),
          ab = line([a, b]);
        const aa = measured(vertex, a),
          bb = measured(vertex, b),
          base = measured(a, b);
        triangleCues(vertex, a, b);
        retain(vertex, point);
        if (radSign(t) === 0 || radEq(t, RAD_ONE)) {
          const end = radSign(t) === 0 ? a : b;
          title ||= segmentLengthsTitle([plainLine(vertex, point)]);
          lines.push(`${vp}=${line([vertex, end])}=${rootValue(outputLength(vertex, point)).tex}`);
          notes.push(
            tr('Точка {{0}} совпадает с {{1}}; используем уже найденную длину {{2}}.', [plain(point), plain(end), plainLine(vertex, end)]),
          );
        } else if (radEq(t, HALF)) {
          title ||= tr('Длина медианы {{0}}', [plainLine(vertex, point)]);
          lines.push(
            `${vp}^{2}=\\dfrac{${va}^{2}+${vb}^{2}}2-\\dfrac{${ab}^{2}}4`,
            equalityChainTex([
              `${vp}^{2}`,
              `${quotientSubstitutionTex([substitutedTerm(aa), substitutedTerm(bb)], ['2'])}-${quotientSubstitutionTex([substitutedTerm(base)], ['4'])}`,
              radToTex(outputLength(vertex, point)),
            ]),
            `${vp}=${rootValue(outputLength(vertex, point)).tex}`,
          );
          notes.push(
            tr(
              '{{0}} — середина {{1}}, поэтому {{2}} — медиана. Формула медианы следует из теоремы косинусов: косинусы смежных углов при середине противоположны.',
              [plain(point), plainLine(a, b), plainLine(vertex, point)],
            ),
          );
        } else {
          title ||= tr('Теорема косинусов в треугольнике {{0}}', [[vertex, a, point].map(plain).join('')]);
          // The note gives cosine elimination; the identity keeps the coefficients as the numbers they are.
          const weighted = (coefficient: Rad, letters: string): SignedTerm => ({
            tex: radIsOne(radAbs(coefficient)) ? letters : `${factor(radAbs(coefficient))}\\,${letters}`,
            negative: radSign(coefficient) < 0,
          });
          const [identity] = substitutionLines(
            `${vp}^{2}`,
            [weighted(other, `${va}^{2}`), weighted(t, `${vb}^{2}`), weighted(radNeg(radMul(t, other)), `${ab}^{2}`)],
            '',
          );
          lines.push(
            identity,
            ...substitutionLines(
              `${vp}^{2}`,
              [substitutedTerm(aa, other), substitutedTerm(bb, t), substitutedTerm(base, radNeg(radMul(t, other)))],
              radToTex(outputLength(vertex, point)),
            ),
            `${vp}=${rootValue(outputLength(vertex, point)).tex}`,
          );
          const triangles = [[vertex, a, b].map(plain).join(''), [vertex, a, point].map(plain).join('')];
          notes.push(
            radSign(t) < 0
              ? tr(
                  'Применяем теорему косинусов в треугольниках {{0}} и {{1}}, затем исключаем общий косинус. Точка {{3}} лежит на продолжении {{4}} за точкой {{2}}, поэтому углы при {{2}} смежные, а их косинусы противоположны.',
                  [...triangles, plain(a), plain(point), plainLine(a, b)],
                )
              : tr('Применяем теорему косинусов в треугольниках {{0}} и {{1}}, затем исключаем общий косинус.', triangles),
          );
        }
        if (radSign(t) !== 0) retain(a, point);
        if (!radEq(t, RAD_ONE)) retain(b, point);
        break;
      }
      case 'metric.pythagoras-converse': {
        const { at, a, b } = binding,
          first = line([at, a]),
          second = line([at, b]),
          base = line([a, b]);
        title ||= tr('Обратная теорема Пифагора');
        lines.push(
          `${first}^{2}+${second}^{2}=${radToTex(measured(at, a))}+${factor(measured(at, b))}`,
          `${first}^{2}+${second}^{2}=${radToTex(measured(a, b))}=${base}^{2}`,
          `${first}\\perp ${second}`,
        );
        notes.push(tr('Сумма квадратов двух сторон равна квадрату третьей, поэтому по обратной теореме Пифагора угол между ними прямой.'));
        triangleCues(at, a, b);
        break;
      }
      case 'metric.isosceles-altitude': {
        const { vertex, a, b, midpoint } = binding,
          va = line([vertex, a]),
          vb = line([vertex, b]),
          ab = line([a, b]),
          vm = line([vertex, midpoint]);
        title ||= tr('Высота равнобедренного треугольника {{0}}', [[vertex, a, b].map(plain).join('')]);
        if (!context.presentation?.establishedEqualSides) lines.push(`${va}^{2}=${radToTex(measured(vertex, a))}=${vb}^{2}`);
        lines.push(`${line([a, midpoint])}=${line([midpoint, b])}=\\dfrac{${ab}}2`, `${vm}\\perp ${ab}`);
        if (needed.some((c) => c.kind === 'length-sq'))
          lines.push(
            `${vm}^{2}=${va}^{2}-\\dfrac{${ab}^{2}}4`,
            equalityChainTex([
              `${vm}^{2}`,
              `${radToTex(measured(vertex, a))}-${quotientSubstitutionTex([substitutedTerm(measured(a, b))], ['4'])}`,
              radToTex(outputLength(vertex, midpoint)),
            ]) + (context.presentation?.compactCalculations ? `,\\quad ${vm}=${rootValue(outputLength(vertex, midpoint)).tex}` : ''),
            ...(!context.presentation?.compactCalculations ? [`${vm}=${rootValue(outputLength(vertex, midpoint)).tex}`] : []),
          );
        notes.push(tr('Треугольник равнобедренный, поэтому медиана к основанию является высотой.'));
        if (needed.some((c) => c.kind === 'length-sq')) notes.push(tr('Треугольник прямоугольный; по теореме Пифагора.'));
        triangleCues(vertex, a, b);
        retain(vertex, midpoint);
        retain(a, midpoint);
        retain(b, midpoint);
        break;
      }
      case 'metric.foot-line-lengths': {
        const { point, foot, a, b } = binding,
          pa = line([point, a]),
          pb = line([point, b]),
          ab = line([a, b]),
          ph = line([point, foot]);
        const division = app.outputs.find((c): c is Extract<Claim, { kind: 'division' }> => c.kind === 'division')!;
        const t = division.t,
          first = measured(point, a),
          second = measured(point, b),
          base = measured(a, b);
        const height = needed.find((c): c is Extract<Claim, { kind: 'length-sq' }> => c.kind === 'length-sq');
        if (height && rightTriangleFootReduction(app, proof, consumed)) {
          title = tr('Высота прямоугольного треугольника {{0}}', [[a, point, b].map(plain).join('')]);
          lines.push(
            `${ph}^{2}=\\dfrac{${pa}^{2}\\cdot ${pb}^{2}}{${ab}^{2}}`,
            `${ph}^{2}=\\dfrac{${factor(first)}\\cdot ${factor(second)}}{${radToTex(base)}}=${radToTex(height.value)}`,
            `${ph}=${rootValue(height.value).tex}`,
          );
          notes.push(
            tr(
              'Подставляем равенство Пифагора в формулы проекции и длины перпендикуляра; получаем произведение квадратов катетов, делённое на квадрат гипотенузы.',
            ),
          );
          triangleCues(point, a, b);
          retain(point, foot);
          break;
        }
        const zero = app.outputs.some((c) => c.kind === 'on-line');
        const incidence = needed.some((c) => c.kind === 'on-line');
        const showHeight = !!height || incidence;
        title ||= showHeight
          ? incidence
            ? tr('Точка {{0}} на прямой {{1}}', [plain(point), plainLine(a, b)])
            : tr('Основание и длина перпендикуляра')
          : tr('Проекция {{0}} на прямую {{1}}', [plainLine(point, a), plainLine(a, b)]);
        // The original rule establishes the directed division and the altitude,
        // not the projection length (which belongs to metric.division-length).
        const numerator = radSub(radAdd(first, base), second),
          projection = line([a, foot]);
        const terms = [{ tex: `${pa}^{2}` }, { tex: `${ab}^{2}` }, { tex: `${pb}^{2}`, negative: true }];
        const substituted = [substitutedTerm(first), substitutedTerm(base), { ...substitutedTerm(second), negative: true }];
        const ratio = `\\dfrac{\\overline{${projection}}}{${ab}}`,
          left = `2\\,${ab}\\cdot \\overline{${projection}}`,
          [identity] = substitutionLines(left, terms, '');
        const substitution = substitutionLines(left, substituted, radToTex(numerator));
        // The sum that stands in two rows closes on the second one, so the value costs no row of its own.
        const closed =
          substitution.length === 2
            ? [substitution[0].replace(/\\end\{aligned\}$/, `=${radToTex(numerator)}\\end{aligned}`)]
            : substitution;
        lines.push(
          identity,
          ...closed,
          `${ratio}=${quotientSubstitutionTex([substitutedTerm(numerator)], ['2', factor(base)])}=${radToTex(t)}`,
        );
        if (showHeight) {
          lines.push(
            `${ph}^{2}=${pa}^{2}-\\left(${ratio}\\right)^{2}${ab}^{2}`,
            `${ph}^{2}=${radToTex(first)}-${valueInContextTex(t, 'power-base')}^{2}\\cdot ${factor(base)}=${height ? radToTex(height.value) : '0'}`,
            incidence ? `${tex(point)}\\in ${ab}` : `${ph}=${rootValue(height!.value).tex}`,
          );
        }
        const side =
          radSign(t) < 0
            ? tr('Угол при {{0}} тупой, поэтому {{1}} лежит на продолжении {{2}} за точкой {{0}}.', [
                plain(a),
                plain(foot),
                plainLine(b, a),
              ])
            : radSign(radSub(RAD_ONE, t)) < 0
              ? tr('Проекция длиннее {{0}}, поэтому {{1}} лежит за точкой {{2}}.', [plainLine(a, b), plain(foot), plain(b)])
              : '';
        notes.push(
          incidence
            ? tr(
                'По теореме косинусов находим отношение направленной проекции стороны к основанию. Нулевая высота означает, что точка лежит на прямой основания.',
              )
            : height
              ? tr(
                  'По теореме косинусов находим отношение направленной проекции стороны к основанию, затем длину перпендикуляра — по теореме Пифагора.',
                )
              : tr('По теореме косинусов находим отношение направленной проекции стороны к основанию.'),
        );
        if (side) notes[notes.length - 1] += ` ${side}`;
        triangleCues(point, a, b);
        if (radSign(t) !== 0) retain(a, foot);
        if (!radEq(t, RAD_ONE)) retain(b, foot);
        if (!zero) retain(point, foot);
        break;
      }
      default:
        return null;
    }
    for (const segment of math.semanticCues(app, context.block).segments) retain(...segment);
    return { title, lines, notes, segments: [...segments.values()], planes: [], uses: names.uses() };
  };
}
