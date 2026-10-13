/** School measurements of the template's right prism, without regular-polygon premises. */
import { tr } from '../i18n/messages';
import { displayName, exactValue, lengthAnswer, radToPlain, radToTex, rootSumValue, rootValue, valueInContextTex, type DisplayValue, type RootSumTerm, type RootValue } from '../math/format';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ZERO, radAdd, radEq, radMul, radMulRat, radSub, radToNumber, type Rad } from '../math/rad';
import { rat, ratAdd, ratCmp } from '../math/rational';
import { v3, vDot, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { polygonArea } from '../geometry/section';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { figureFollowsTemplate, resolveScene } from '../model/scene';
import { divideOrRefuse } from '../model/templateGeometry';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate, resolveTemplateDimensions, templateBuildContext } from '../model/templates';
import { ratioSubstitutionTex } from './helpers';
import { SchoolProofError, segmentCue, texPoint, texSegment } from './schoolProof';
import { FIGURE_TARGET, type Cue, type Pt, type Solution, type SolutionStep } from './types';
import type { SolveInput } from './solvers';

const square = (value: Rad): Rad => radMul(value, value);
const half = rat(1n, 2n);
const polygon = (points: readonly Pt[], color: Cue['color'], filled = false): Cue => ({ kind: 'polygon', points: points.map(point => point.position), color, filled });
const scalarSegment = (from: V3, to: V3, label: string, color: Cue['color'] = 'aux'): Cue => ({ kind: 'segment', from, to, label, color });
const rightAngle = (at: V3, toward1: V3, toward2: V3): Cue => ({ kind: 'angle', at, toward1, toward2, color: 'aux' });
const texPolygon = (points: readonly Pt[]): string => points.map(texPoint).join('');
const plainPolygon = (points: readonly Pt[]): string => points.map(point => displayName(point.name)).join('');
const refuse = (): never => { throw new SchoolProofError(tr('Для школьного вывода нужна исходная прямая призма с равнобедренной трапецией в основании. Восстановите фигуру или выберите координатно-векторный метод.')); };

function collectTerms(terms: readonly RootSumTerm[]): RootSumTerm[] {
  const result: RootSumTerm[] = [];
  for (const term of terms) {
    const same = result.find(candidate => radEq(candidate.radicand, term.radicand));
    if (same) same.coefficient = ratAdd(same.coefficient, term.coefficient);
    else result.push({ ...term });
  }
  return result;
}

/** The task must measure this whole verified template figure, never another selected body. */
export function trapezoidPrismSchoolSolution(kind: 'solid-volume' | 'solid-surface-area', input: SolveInput): Solution {
  const scene = input.scene;
  if (!scene?.template || scene.template.id !== 'trapezoid-prism'
    || (input.targets?.[kind] ?? FIGURE_TARGET) !== FIGURE_TARGET || !figureFollowsTemplate(scene)) return refuse();
  const template = getTemplate('trapezoid-prism')!;
  const native = templateNativeSlots(template, scene);
  if (!native?.complete || native.points.length !== 8) return refuse();
  const resolved = resolveScene(scene);
  const points: Pt[] = native.points.map((point, index) => {
    const actual = point && resolved.byId.get(point.id)?.position;
    const supplied = point && input.allPoints?.find(candidate => candidate.id === point.id);
    if (!point || !actual || !vEq(actual, native.built.points[index].position)
      || (supplied && !vEq(supplied.position, actual))) return refuse();
    return { id: point.id, name: point.name, position: actual };
  });
  const [A, B, C, D, A1] = points;
  const base = points.slice(0, 4), top = points.slice(4);
  const baseName = texPolygon(base), topName = texPolygon(top);
  const ab = texSegment(A, B), cd = texSegment(C, D), ad = texSegment(A, D), bc = texSegment(B, C), vertical = texSegment(A, A1);
  const ctx = templateBuildContext(template, scene.template.params);
  const { a, b, k, h } = resolveTemplateDimensions(template.id, scene.template.params);
  const mode = ctx.choice('baseGiven');
  const offset = radMulRat(radSub(a, b), half), offsetSq = square(offset), legSq = radAdd(offsetSq, square(k));
  const footD = v3(D.position.x, A.position.y, A.position.z);
  const footC = v3(C.position.x, B.position.y, B.position.z);
  const area = radMulRat(radMul(radAdd(a, b), k), half);
  const volume = radMul(area, h);
  const faces = [base, top, [A, B, points[5], A1], [B, C, points[6], points[5]], [C, D, points[7], points[6]], [D, A, A1, points[7]]];
  const hull = input.faces;
  if (!hull || hull.length !== 6 || !faces.every(face => hull.some(actual => actual.length === 4
    && face.every(point => actual.some(position => vEq(point.position, position)))))) return refuse();
  const measures = measuresOfPolyhedron(hull);
  if (!measures || !radEq(measures.volume, volume)
    || !radEq(polygonArea(base.map(point => point.position)).underRoot, square(area))
    || !radEq(vLenSq(vSub(D.position, A.position)), legSq)
    || !radEq(vLenSq(vSub(C.position, B.position)), legSq)
    || !radEq(vLenSq(vSub(footD, A.position)), offsetSq)
    || !radEq(vLenSq(vSub(B.position, footC)), offsetSq)
    || !radEq(vDot(vSub(D.position, footD), vSub(B.position, A.position)), RAD_ZERO)
    || !radEq(vLenSq(vSub(A1.position, A.position)), square(h))) return refuse();

  const steps: SolutionStep[] = [];
  const step = (id: string, title: string, lines: string[], note: string, cues: Cue[], dependsOn: readonly SolutionStep[] = []): SolutionStep => {
    const result: SolutionStep = { id, title, lines, note, cues, ...(dependsOn.length ? { dependsOn: dependsOn.map(item => item.id) } : {}) };
    steps.push(result);
    return result;
  };
  const heightPicture: Cue[] = [polygon(base, 'a'), scalarSegment(footD, D.position, 'k', 'result'), rightAngle(footD, A.position, D.position)];
  const definition = step('trapezoid-prism-definition', tr('Прямая призма и её высота'), [
    `${ab}\\parallel ${cd},\\quad ${ad}=${bc}`,
    `(${baseName})\\parallel (${topName})`,
    `${vertical}\\perp (${baseName}),\\quad h=${vertical}=${radToTex(h)}`,
  ], tr('Основания призмы — равные трапеции в параллельных плоскостях. Боковые рёбра прямой призмы перпендикулярны основанию, поэтому заданная высота равна боковому ребру.'),
  [polygon(base, 'a'), polygon(top, 'b'), ...base.map((point, index) => segmentCue(point, top[index]))]);
  let projection: SolutionStep | undefined;
  if (mode !== 'height' || kind === 'solid-surface-area') projection = step('trapezoid-base-projection', tr('Проекции боковых сторон трапеции'), [
    `${ab}=${radToTex(a)},\\quad ${cd}=${radToTex(b)}`,
    `2t=${ab}-${cd},\\quad t=\\dfrac{${ab}-${cd}}2=\\dfrac{${radToTex(a)}-${valueInContextTex(b, 'subtrahend')}}{2}=${radToTex(offset)}`,
  ], tr('Высоты из концов меньшего основания равнобедренной трапеции отсекают на большем основании равные отрезки. Их сумма равна разности оснований.'),
  [polygon(base, 'a'), scalarSegment(A.position, footD, 't', 'result'), scalarSegment(footC, B.position, 't', 'result'),
    scalarSegment(footD, D.position, 'k'), scalarSegment(footC, C.position, 'k'), rightAngle(footD, A.position, D.position), rightAngle(footC, B.position, C.position)], [definition]);
  let heightLines: string[];
  if (mode === 'height') heightLines = [`k=${radToTex(k)}`];
  else if (mode === 'leg') {
    const given = ctx.value('l');
    if (!radEq(square(given), legSq)) return refuse();
    heightLines = [`${ad}=${bc}=${radToTex(given)}`, `k^2=${ad}^2-t^2=${valueInContextTex(given, 'power-base')}^2-${valueInContextTex(offset, 'power-base')}^2=${radToTex(square(k))}`, `k=${radToTex(k)}>0`];
  } else {
    const degrees = ctx.choice('baseAngle'), angle = rat(BigInt(degrees));
    const tangent = divideOrRefuse(sinDeg(angle), cosDeg(angle), tr('Тангенс угла трапеции'));
    if (!radEq(k, radMul(offset, tangent))) return refuse();
    heightLines = [`\\alpha=\\angle ${texPolygon([B, A, D])}=${degrees}^\\circ`, `k=t\\tan\\alpha=${valueInContextTex(offset, 'factor')}\\cdot ${valueInContextTex(tangent, 'factor')}=${radToTex(k)}`];
    heightPicture.push({ kind: 'angle', at: A.position, toward1: B.position, toward2: D.position, color: 'result', label: 'α' });
  }
  const baseHeight = step('trapezoid-base-height', tr('Высота трапеции'), heightLines,
    mode === 'height' ? tr('Высота трапеции задана условием; это перпендикуляр между прямыми её оснований.')
      : mode === 'leg' ? tr('Боковая сторона, её проекция на большее основание и высота трапеции образуют прямоугольный треугольник. Применяем теорему Пифагора.')
        : tr('В прямоугольном треугольнике тангенс угла при большем основании равен отношению высоты трапеции к проекции боковой стороны.'), heightPicture, projection ? [projection] : [definition]);
  const baseArea = step('trapezoid-base-area', tr('Площадь основания призмы'), [
    `S_{${baseName}}=\\dfrac{${ab}+${cd}}2\\,k`,
    `S_{${baseName}}=\\dfrac{${radToTex(a)}+${radToTex(b)}}2\\cdot ${valueInContextTex(k, 'factor')}=${radToTex(area)}`,
  ], tr('Площадь трапеции равна произведению полусуммы её оснований на высоту.'), heightPicture, [baseHeight]);
  const resultCues: Cue[] = faces.map(face => polygon(face, 'result'));
  if (kind === 'solid-volume') {
    step('trapezoid-prism-volume', tr('Объём призмы'), [
      `V=S_{${baseName}}\\,h`, `V=${valueInContextTex(area, 'factor')}\\cdot ${valueInContextTex(h, 'factor')}=${radToTex(volume)}`,
    ], tr('Объём прямой призмы равен произведению площади основания на высоту призмы.'), [polygon(base, 'a'), segmentCue(A, A1, 'result')], [definition, baseArea]);
    return { question: tr('Объём многогранника {{0}}', [plainPolygon(points)]), steps, answerTex: `V = ${lengthAnswer(exactValue(volume))}`, cues: resultCues, warnings: [] };
  }

  let leg: RootValue;
  if (mode === 'leg') leg = exactValue(ctx.value('l'));
  else if (mode === 'angle') leg = exactValue(divideOrRefuse(offset, cosDeg(rat(BigInt(ctx.choice('baseAngle')))), tr('Боковая сторона трапеции')));
  else {
    // A normalized exact root preserves a wide common scale. Measurement roots that
    // cannot be unnested remain exact displayed roots, as in the shared surface model.
    let flattened: Rad | null = null;
    try { flattened = template.deriveInput?.('l', ctx) ?? null; } catch { /* Keep the certified nested measurement root. */ }
    leg = flattened ? exactValue(flattened) : rootValue(legSq);
  }
  if (leg.exact && !radEq(square(leg.exact), legSq)) return refuse();
  const legStep = step('trapezoid-base-leg', tr('Боковые стороны основания'), mode === 'leg'
    ? [`${ad}=${bc}=${leg.tex}`]
    : mode === 'angle' ? [`${ad}=\\dfrac{t}{\\cos\\alpha}=${ratioSubstitutionTex([offset], exactValue(cosDeg(rat(BigInt(ctx.choice('baseAngle'))))))}=${leg.tex},\\quad ${bc}=${ad}`]
      : [`${ad}^2=t^2+k^2=${valueInContextTex(offset, 'power-base')}^2+${valueInContextTex(k, 'power-base')}^2=${radToTex(legSq)}`, `${ad}=${bc}=${leg.tex}`],
  mode === 'leg' ? tr('Боковые стороны равнобедренной трапеции равны; их общая длина задана условием.')
    : mode === 'angle' ? tr('Косинус угла при большем основании равен отношению проекции боковой стороны к самой стороне. Боковые стороны равнобедренной трапеции равны.')
      : tr('По теореме Пифагора квадрат боковой стороны равен сумме квадратов её проекции и высоты трапеции. Если корень не упрощается, сохраняем его точную запись.'),
  [polygon(base, 'a'), segmentCue(A, D, 'result'), segmentCue(B, C, 'result'), ...heightPicture], [baseHeight, projection!]);
  const knownPart = radAdd(a, b);
  const perimeter: DisplayValue = leg.exact ? exactValue(radAdd(knownPart, radMulRat(leg.exact, rat(2n)))) : {
    exact: null, tex: `${radToTex(knownPart)}+2${leg.tex}`, plain: `${radToPlain(knownPart)}+2${leg.plain}`, approx: radToNumber(knownPart) + 2 * leg.approx, sum: true,
  };
  const perimeterStep = step('trapezoid-base-perimeter', tr('Периметр основания'), [
    `P=${ab}+${cd}+2${ad}=${radToTex(a)}+${radToTex(b)}+2\\cdot ${valueInContextTex(leg, 'factor')}=${perimeter.tex}`,
  ], tr('Периметр трапеции — сумма двух оснований и двух равных боковых сторон.'), base.map((point, index) => segmentCue(point, base[(index + 1) % 4], 'result')), [legStep]);
  const ownTerms = collectTerms([
    { coefficient: rat(2n), radicand: square(area) },
    { coefficient: rat(1n), radicand: square(radMul(a, h)) },
    { coefficient: rat(1n), radicand: square(radMul(b, h)) },
    { coefficient: rat(2n), radicand: radMul(square(h), legSq) },
  ]);
  if (ownTerms.length !== measures.surfaceTerms.length || ownTerms.some(term => !measures.surfaceTerms.some(other =>
    radEq(other.radicand, term.radicand) && ratCmp(other.coefficient, term.coefficient) === 0))) return refuse();
  // The hull orders already certified terms for a consistent answer format; it supplies
  // no school premise or area value.
  const total = rootSumValue(measures.surfaceTerms.map(other => ownTerms.find(term => radEq(term.radicand, other.radicand))!));
  step('trapezoid-prism-surface', tr('Полная поверхность призмы'), [
    `S_{\\mathrm{lat}}=P\\,h`, `S=2S_{${baseName}}+P\\,h`,
    `S=2\\cdot ${valueInContextTex(area, 'factor')}+${valueInContextTex(perimeter, 'factor')}\\cdot ${valueInContextTex(h, 'factor')}=${total.tex}`,
  ], tr('Боковые грани прямой призмы — прямоугольники с общей высотой h. Сумма их площадей равна произведению периметра основания на h. Добавляем площади двух равных оснований.'),
  [polygon(base, 'a'), polygon(top, 'a'), ...faces.slice(2).map(face => polygon(face, 'b'))], [definition, baseArea, perimeterStep]);
  return { question: tr('Площадь полной поверхности многогранника {{0}}', [plainPolygon(points)]), steps, answerTex: `S = ${lengthAnswer(total)}`, cues: resultCues, warnings: [] };
}
