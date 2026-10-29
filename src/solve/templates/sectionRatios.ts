/** Signed school arithmetic from retained theorem premises; no inferred coordinate shares. */
import { lengthAnswer, radToTex, rootValue } from '../../math/format';
import { tr } from '../../i18n/messages';
import { RAD_ONE, RAD_ZERO, radDiv, radEq, radIsZero, radMul, radNeg, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import type { Application, Claim, DivisionRef, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { signedSumTex } from '../helpers';
import { directedScaleValue } from '../rules/sectionRatios';
import { shortLengthTransfer } from './lengthTransfer';
import { createSectionGeometry } from './sectionIncidence';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

const NOTES = {
  'measure.trace-meeting':
    'Построенная точка лежит в секущей плоскости и на прямой заданного отрезка. Направленную долю читаем как отношение частей или длину отрезка.',
  'section.transversal-nonparallel':
    'Если соединяющие прямые параллельны, направленные параллельные основания равны. Их коэффициент отличается от единицы, поэтому прямые пересекаются.',
  'section.triangle-scale': 'Соответствующие стороны параллельны. Их направленные отношения равны; порядок вершин сохраняет соответствие.',
  'section.menelaus':
    'По теореме Менелая произведение трёх направленных отношений на прямых сторон равно −1. Внешние точки учитываем со знаком.',
  'section.thales': 'Параллельный отрезок отсекает на двух сторонах треугольника одинаковые направленные доли.',
  'section.thales-converse': 'Равные направленные доли на двух сторонах треугольника задают параллельный отрезок с тем же коэффициентом.',
  'section.thales-nonparallel': 'Различные направленные доли исключают параллельность отсекаемого отрезка и противоположной стороны.',
  'section.midline-median':
    'В соответствующих треугольниках точки делят параллельные стороны в одинаковой доле; отрезки из общей вершины имеют коэффициент подобия.',
  'section.division-scale': 'Направленная доля задаёт вектор до точки; оставшаяся доля равна единице минус эта доля.',
  'section.scale-as-division':
    'Отношение сонаправленных или противоположно направленных векторов с общим началом является направленной долей точки.',
  'section.scale-compose': 'Коэффициенты последовательных направленных отношений перемножаются с учётом ориентации отрезков.',
  'section.division-solve': 'x и y обозначают направленные доли относительно одного отрезка. Из равенств выражаем искомую долю.',
  'section.parallel-division-transfer':
    'Равные доли равных сонаправленных отрезков дают равные векторы до точек; при их вычитании остаётся вектор переноса.',
  'section.parallel-intercept':
    'Параллельные прямые пересекают противоположные стороны параллелограмма в одинаковых направленных долях; это следует из теоремы Фалеса.',
  'section.scale-length': 'Длины изменяются в отношении абсолютных значений коэффициента, а квадраты длин — в отношении его квадрата.',
} as const;
const NOTE_BASES: Readonly<Record<keyof typeof NOTES, number>> = {
  'measure.trace-meeting': 160,
  'section.transversal-nonparallel': 160,
  'section.triangle-scale': 109,
  'section.menelaus': 124,
  'section.thales': 89,
  'section.thales-converse': 106,
  'section.thales-nonparallel': 99,
  'section.midline-median': 145,
  'section.division-scale': 94,
  'section.scale-as-division': 116,
  'section.scale-compose': 97,
  'section.division-solve': 110,
  'section.parallel-division-transfer': 130,
  'section.parallel-intercept': 147,
  'section.scale-length': 106,
};
/** Prose contains no point/plane labels or metric values; these appear in the exact formula rows. */
export function sectionRatiosNoteProfile(app: Application, _snapshot: ProofSnapshot): number | null {
  return NOTE_BASES[app.binding.kind as keyof typeof NOTES] ?? null;
}
export function sectionRatiosProfile(
  app: Application,
  _consumed: ReadonlyMap<string, ReadonlySet<number>>,
  snapshot?: ProofSnapshot,
  proof?: ReplayedProof,
): number | null {
  if (snapshot && proof && app.binding.kind === 'section.scale-length') {
    const archive = new Map(proof.applications.map((parent) => [parent.id, parent]));
    const short = shortLengthTransfer(
      snapshot,
      app,
      app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
    );
    if (short) return short.rows + 1; // The retained directed relation occupies at most one further row.
  }
  // The converse prints two equal shares, triangle similarity and their directed
  // side relation. A short monomial coefficient needs no auxiliary scalar rows.
  if (app.binding.kind === 'section.thales-converse') {
    const scale = app.outputs.find((claim) => claim.kind === 'directed-scale');
    if (scale?.kind === 'directed-scale' && scale.scale.terms.length <= 1 && radToTex(scale.scale).length <= 32) return 4;
  }
  switch (app.binding.kind) {
    case 'measure.trace-meeting':
    case 'section.transversal-nonparallel':
    case 'section.menelaus':
    case 'section.triangle-scale':
    case 'section.scale-compose':
    case 'section.division-solve':
    case 'section.scale-length':
      return 9;
    case 'section.thales':
    case 'section.thales-converse':
    case 'section.thales-nonparallel':
    case 'section.midline-median':
    case 'section.division-scale':
    case 'section.scale-as-division':
    case 'section.parallel-intercept':
    case 'section.parallel-division-transfer':
      // Exact retained values can need scalar definitions and continuation rows.
      return 9;
    default:
      return null;
  }
}
type Division = Extract<Claim, { kind: 'division' }>;
function division(inputs: readonly Claim[], ref: DivisionRef): Division {
  const found = inputs.find(
    (claim): claim is Division =>
      claim.kind === 'division' &&
      claim.point === ref.point &&
      ((claim.a === ref.a && claim.b === ref.b) || (claim.a === ref.b && claim.b === ref.a)),
  );
  if (!found) throw Error('Missing retained division premise');
  return { ...ref, kind: 'division', t: found.a === ref.a ? found.t : radSub(RAD_ONE, found.t) };
}
function scale(inputs: readonly Claim[], first: LineRef, second: LineRef): Rad {
  for (const claim of inputs)
    if (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') {
      const value = directedScaleValue(claim, first, second);
      if (value) return value;
    }
  throw Error('Missing retained directed scale premise');
}
function scalarEquations(equations: readonly Division[], target: DivisionRef) {
  const other = [...new Set(equations.flatMap((claim) => [claim.point, claim.a, claim.b]))].find(
    (point) => ![target.point, target.a, target.b].includes(point),
  );
  const variable = (id: string): readonly [Rad, Rad, Rad] =>
    id === target.point
      ? [RAD_ONE, RAD_ZERO, RAD_ZERO]
      : id === other
        ? [RAD_ZERO, RAD_ONE, RAD_ZERO]
        : [RAD_ZERO, RAD_ZERO, id === target.b ? RAD_ONE : RAD_ZERO];
  const rows = equations.map((claim) => {
    const p = variable(claim.point),
      a = variable(claim.a),
      b = variable(claim.b);
    return p.map((value, i) => radSub(radSub(value, radMul(radSub(RAD_ONE, claim.t), a[i])), radMul(claim.t, b[i])));
  });
  const reduced =
    rows.length === 1 ? rows[0] : rows[0].map((value, i) => radSub(radMul(value, rows[1][1]), radMul(rows[1][i], rows[0][1])));
  if (radIsZero(reduced[0])) throw Error('Retained divisions do not determine the displayed share');
  return { other, rows, reduced };
}
export function createSectionRatiosTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: MathRuntime,
  options: { readonly squaredScale?: true } = {},
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionRatiosProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Section ratios are outside their checked proof');
    const g = createSectionGeometry(context),
      b = app.binding,
      inputs = math.premises(app);
    let title = tr('Направленные отношения');
    switch (b.kind) {
      case 'measure.trace-meeting': {
        title = tr('Ответ');
        const d = division(inputs, { point: b.point, a: b.a, b: b.b });
        g.claim(d);
        const first = g.segment([b.a, b.point]),
          second = g.segment([b.point, b.b]);
        if (b.measure === 'ratio') {
          const rest = radSub(RAD_ONE, d.t),
            ratio = radDiv(d.t, rest)!;
          g.add(`\\dfrac{${first}}{${second}}=\\dfrac{${g.coefficient(d.t)}}{${g.coefficient(rest)}}=${g.coefficient(ratio)}`);
        } else {
          const length = inputs.find((c) => c.kind === 'length-sq');
          const answer = app.outputs[0];
          if (length?.kind !== 'length-sq' || answer.kind !== 'length-sq') throw Error('Missing checked trace length');
          const coefficient = g.coefficient(d.t);
          g.add(`${first}=\\left|${coefficient}\\right|\\cdot ${g.segment([b.a, b.b])}`);
          g.add(
            `${first}=\\left|${coefficient}\\right|\\cdot ${lengthAnswer(rootValue(length.value))}=${lengthAnswer(rootValue(answer.value))}`,
          );
        }
        break;
      }
      case 'section.transversal-nonparallel':
        title = tr('Пересечение прямых');
        inputs.filter((c) => c.kind !== 'noncollinear').forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'section.triangle-scale':
        title = tr('Соответствующие стороны треугольников');
        inputs.forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'section.menelaus': {
        title = tr('Теорема Менелая');
        const [a, c, d] = b.triangle,
          first = division(inputs, { point: b.first, a, b: c }),
          second = division(inputs, { point: b.second, a: c, b: d }),
          output = app.outputs[0];
        if (output.kind !== 'division') throw Error('Missing checked Menelaus intercept');
        const quotient = (from: string, point: string, to: string) =>
          `\\dfrac{\\overline{${g.segment([from, point])}}}{\\overline{${g.segment([from, to])}}}`;
        g.add(`u=${quotient(a, b.first, c)}=${g.coefficient(first.t)}`);
        g.add(`v=${quotient(c, b.second, d)}=${g.coefficient(second.t)}`);
        g.add(`w=${quotient(d, b.target, a)}`);
        g.add('\\dfrac{u}{1-u}\\cdot\\dfrac{v}{1-v}=-\\dfrac{1-w}{w}');
        const r = radMul(radSub(RAD_ONE, first.t), radSub(RAD_ONE, second.t)),
          s = radMul(first.t, second.t);
        g.add(`r=(1-u)(1-v)=${g.coefficient(r)}`);
        g.add(`s=u\\cdot v=${g.coefficient(s)}`);
        g.add(`w=r:(r-s)=${g.coefficient(output.t)}`);
        g.claim(output);
        break;
      }
      case 'section.thales': {
        title = tr('Теорема Фалеса');
        g.claim(division(inputs, { point: b.second[0], a: b.apex, b: b.first[0] }));
        inputs.filter((claim) => claim.kind === 'parallel-directions').forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      }
      case 'section.thales-converse': {
        title = tr('Обратная теорема Фалеса');
        g.claim(division(inputs, { point: b.second[0], a: b.apex, b: b.first[0] }));
        g.claim(division(inputs, { point: b.second[1], a: b.apex, b: b.first[1] }));
        app.outputs.filter((claim) => claim.kind === 'directed-scale' || claim.kind === 'parallel-triangles').forEach(g.claim);
        break;
      }
      case 'section.thales-nonparallel': {
        title = tr('Неравные направленные доли');
        const p = division(inputs, { point: b.second[0], a: b.apex, b: b.first[0] }),
          q = division(inputs, { point: b.second[1], a: b.apex, b: b.first[1] });
        g.claim(p);
        g.claim(q);
        g.add(`${g.coefficient(p.t)}\\ne ${g.coefficient(q.t)}`);
        app.outputs.forEach(g.claim);
        break;
      }
      case 'section.midline-median': {
        title = tr('Соответствующие точки параллельных сторон');
        const correspondence = inputs[0];
        if (correspondence.kind !== 'parallel-triangles') throw Error('Missing retained triangle correspondence');
        g.claim(correspondence);
        g.value('k', correspondence.scale);
        g.claim(division(inputs, { point: b.outerPoint, a: b.outer[0], b: b.outer[1] }));
        g.claim(division(inputs, { point: b.innerPoint, a: b.inner[0], b: b.inner[1] }));
        app.outputs.forEach(g.claim);
        break;
      }
      case 'section.division-scale':
        title = tr('Доля и направленный отрезок');
        g.claim(division(inputs, b.division));
        app.outputs.forEach(g.claim);
        break;
      case 'section.scale-as-division':
        title = tr('Направленная доля точки');
        inputs.forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'section.scale-compose': {
        title = tr('Произведение направленных отношений');
        const first = scale(inputs, b.first, b.via),
          second = scale(inputs, b.via, b.second);
        inputs.forEach(g.claim);
        g.claim({ kind: 'directed-scale', first: b.first, second: b.via, scale: first });
        g.claim({ kind: 'directed-scale', first: b.via, second: b.second, scale: second });
        g.add(
          `\\overrightarrow{${g.segment(b.first)}}=${g.coefficient(first)}\\cdot ${g.coefficient(second)}\\,\\overrightarrow{${g.segment(b.second)}}`,
        );
        app.outputs.forEach(g.claim);
        break;
      }
      case 'section.division-solve': {
        title = tr('Направленная доля {{0}} на прямой {{1}}', [
          g.names.plain(b.target.point),
          [b.target.a, b.target.b].map(g.names.plain).join(''),
        ]);
        const equations = b.equations.map((ref) => division(inputs, ref)),
          { other, rows, reduced } = scalarEquations(equations, b.target);
        equations.forEach(g.claim);
        g.add(`x=\\dfrac{\\overline{${g.segment([b.target.a, b.target.point])}}}{\\overline{${g.segment([b.target.a, b.target.b])}}}`);
        if (other) g.add(`y=\\dfrac{\\overline{${g.segment([b.target.a, other])}}}{\\overline{${g.segment([b.target.a, b.target.b])}}}`);
        const linear = (row: readonly Rad[]) => {
          const terms = row.slice(0, 2).flatMap((value, i) =>
            radIsZero(value)
              ? []
              : [
                  {
                    tex: radEq(radAbsValue(value), RAD_ONE)
                      ? i === 0
                        ? 'x'
                        : 'y'
                      : `${g.coefficient(radAbsValue(value))}\\cdot ${i === 0 ? 'x' : 'y'}`,
                    negative: radSign(value) < 0,
                  },
                ],
          );
          g.add(`${signedSumTex(terms)}=${g.coefficient(radNeg(row[2]))}`);
        };
        rows.forEach(linear);
        const normalized = radSign(reduced[0]) < 0 ? reduced.map(radNeg) : reduced;
        linear(normalized);
        const answer = app.outputs[0];
        if (answer.kind !== 'division') throw Error('Missing checked division result');
        const recomputed = radDiv(radNeg(reduced[2]), reduced[0]);
        if (!recomputed || !radEq(recomputed, answer.t)) throw Error('Displayed scalar elimination disagrees with checked result');
        g.value('x', answer.t);
        g.claim(answer);
        break;
      }
      case 'section.parallel-intercept': {
        title = tr('Доли на противоположных сторонах параллелограмма');
        inputs.forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      }
      case 'section.parallel-division-transfer': {
        title = tr('Перенос равных направленных долей');
        inputs.forEach(g.claim);
        g.claim({ kind: 'equal-directed-segments', first: [b.p, b.m], second: [b.a, b.h] });
        app.outputs.forEach(g.claim);
        break;
      }
      case 'section.scale-length': {
        title = tr('Длина при подобии');
        const short = shortLengthTransfer(snapshot, app, inputs);
        if (short && !options.squaredScale) {
          g.claim(short.relation);
          short.emit(g.segment).forEach(g.add);
          break;
        }
        inputs.forEach(g.claim);
        const k = scale(inputs, b.first, b.second),
          measured = inputs[1];
        if (measured.kind !== 'length-sq') throw Error('Missing retained measured side');
        const lhs = `${g.segment(b.first)}^2`;
        g.add(`${lhs}=k^2\\cdot ${g.segment(b.second)}^2`);
        g.value('k', k);
        g.add(`${lhs}=${g.coefficient(radSquare(k))}\\cdot ${g.coefficient(measured.value)}`);
        app.outputs.forEach(g.claim);
        break;
      }
    }
    g.notes.push(tr(NOTES[b.kind as keyof typeof NOTES]));
    return g.finish(title);
  };
}
const radAbsValue = (value: Rad) => (radSign(value) < 0 ? radNeg(value) : value);
