/** The coordinate method for the volume and the surface of a frustum of a cone: the school formulas over the exact radii and height. */
import { tr } from '../i18n/messages';
import { displayName, piValue, piValueTex, radToTex, rootSumValue, rootValue, valueInContextTex } from '../math/format';
import { radAdd, radAsRat, radFromInt, radMul, radMulRat, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { vSub } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import { givenRoundBodyHeight } from '../model/roundBodyGivens';
import { measuresOfSolid } from '../model/solidMeasures';
import { bodyGenitiveName } from '../tasks/bodyStatement';
import { productSubstitutionTex } from './helpers';
import { roundMeasureResult } from './roundMeasureResult';
import { axialSectionDrawing } from './roundAxialDrawing';
import type { Cue, SolutionStep, SolveInput, SolveOutcome } from './types';

function frustumSlantDrawing(geometry: Extract<BodyGeometry, { kind: 'frustum' }>) {
  const axis = vSub(geometry.top, geometry.base);
  const section = axialSectionDrawing(geometry);
  if (!section) return null;
  const { polygon } = section;
  const [left, right, upper] = polygon;
  const foot = vSub(upper, axis);
  const cues: Cue[] = [
    { kind: 'polygon', points: polygon, color: 'aux', filled: false },
    { kind: 'segment', from: geometry.base, to: left, label: 'r', color: 'a' },
    { kind: 'segment', from: geometry.top, to: upper, label: 'r₂', color: 'a' },
    { kind: 'segment', from: foot, to: upper, label: 'h', color: 'b' },
    { kind: 'segment', from: foot, to: right, label: 'r − r₂', color: 'b' },
    { kind: 'segment', from: right, to: upper, label: 'l', color: 'result' },
    { kind: 'angle', at: foot, toward1: right, toward2: upper, color: 'b' },
  ];
  return { cues, view: section.view, note: section.note };
}

/**
 * V = ⅓πh(r² + rr₂ + r₂²) and S = π(r² + r₂² + (r + r₂)l). The products `r·r₂` and the slant `l` are written
 * under one root of the exact squares held by the model (D-003); a slant outside the radical field is refused,
 * not rounded (D-069).
 */
export function solveFrustumMeasure(
  input: SolveInput,
  body: { id: string; label: string; geometry: Extract<BodyGeometry, { kind: 'frustum' }> },
  requested: 'volume' | 'surface',
): SolveOutcome {
  const { geometry } = body;
  const options = input.solidMeasure;
  const lateral = options?.surface === 'lateral';
  const measures = measuresOfSolid(geometry, options?.surface);
  const topSq = geometry.topRadiusSq;
  const heightSq = measures.heightSq!;
  if (requested === 'surface' && measures.slantSq === null)
    return { ok: false, error: tr('Образующая усечённого конуса не выражается точно: площадь поверхности не найдена.') };

  const radius = rootValue(measures.radiusSq);
  const topRadius = rootValue(topSq);
  const height = rootValue(heightSq);
  const slant = measures.slantSq ? rootValue(measures.slantSq) : null;
  const definition = input.scene?.bodies.find((candidate) => candidate.id === body.id);

  const stated =
    input.scene &&
    definition?.kind === 'frustum' &&
    definition.radius.kind === 'expr' &&
    definition.topRadius.kind === 'expr' &&
    givenRoundBodyHeight(input.scene, definition) !== null;
  const dimensionLines = stated
    ? [`r=${radius.tex},\\quad r_2=${topRadius.tex},\\quad h=${height.tex}`]
    : [
        `r^2=${radToTex(measures.radiusSq)},\\qquad r=${radius.tex}`,
        `r_2^2=${radToTex(topSq)},\\qquad r_2=${topRadius.tex}`,
        `h^2=${radToTex(heightSq)},\\qquad h=${height.tex}`,
      ];
  if (requested === 'surface' && slant && measures.radiusGapSq) {
    const substitution = stated
      ? `${valueInContextTex(height, 'power-base')}^2+\\left(${radius.tex}-${valueInContextTex(topRadius, 'subtrahend')}\\right)^2`
      : `${radToTex(heightSq)}+${radToTex(measures.radiusGapSq)}`;
    dimensionLines.push(`l^2=h^2+(r-r_2)^2=${substitution}=${radToTex(measures.slantSq!)},\\qquad l=${slant.tex}`);
  }
  const cues = (color: 'aux' | 'result'): Cue[] => [{ kind: 'body', id: body.id, color }];
  const drawing = requested === 'surface' ? frustumSlantDrawing(geometry) : null;
  const section = requested === 'volume' ? axialSectionDrawing(geometry) : null;
  const centers = definition?.kind === 'frustum' ? [definition.base, definition.top] : [];
  const centerCues = centers.flatMap((id, index): Cue[] => {
    const point = input.scene?.points.find((candidate) => candidate.id === id);
    if (!point) return [];
    return [{ kind: 'point', at: index === 0 ? geometry.base : geometry.top, label: displayName(point.name), color: 'b' }];
  });
  const volumeDimensions: Cue[] = section
    ? [
        ...centerCues,
        { kind: 'segment', from: geometry.base, to: section.polygon[0], label: 'r', color: 'a' },
        { kind: 'segment', from: geometry.top, to: section.polygon[3], label: 'r₂', color: 'a' },
        { kind: 'segment', from: geometry.base, to: geometry.top, label: 'h', color: 'b' },
      ]
    : centerCues;
  const dimensions: SolutionStep = {
    id: 'solid-dimensions-frustum',
    title: requested === 'surface' ? tr('Радиусы, высота и образующая') : tr('Радиусы и высота'),
    lines: dimensionLines,
    note:
      requested === 'surface'
        ? [
            drawing?.note,
            tr(
              'В осевом сечении опустим перпендикуляр из конца меньшего основания на большее. Катеты полученного треугольника равны h и r − r₂, а его гипотенуза — образующая l.',
            ),
          ]
            .filter(Boolean)
            .join(' ')
        : stated
          ? tr('Радиусы оснований и высота даны в условии.')
          : tr('Размеры вычислены из точного определения тела.'),
    cues: [...cues('aux'), ...(drawing?.cues ?? volumeDimensions)],
    ...(drawing ? { view: drawing.view } : {}),
  };

  const product = rootValue(radMul(measures.radiusSq, topSq));
  // Conjugate radii u ± v cancel their irrational cross terms in the volume factor.
  // Keep the ordinary substitution when the squares of the individual radii are simpler.
  const conjugate = (() => {
    if (requested !== 'volume' || !radius.exact || !topRadius.exact || radAsRat(measures.radiusSq) || radAsRat(topSq)) return null;
    const half = rat(1, 2);
    const u = radMulRat(radAdd(radius.exact, topRadius.exact), half);
    const v = radMulRat(radSub(radius.exact, topRadius.exact), half);
    const uSq = radMul(u, u);
    const vSq = radMul(v, v);
    if (!radAsRat(uSq) || !radAsRat(vSq)) return null;
    const factor = radAdd(radMul(radFromInt(3), uSq), vSq);
    return { u, v, uSq, vSq, factor };
  })();
  const value = piValue(rootSumValue(requested === 'volume' ? measures.volumeFactor : measures.surfaceFactor));
  const symbol = requested === 'volume' ? 'V' : lateral ? 'S_{\\mathrm{lat}}' : 'S';
  const targetName = input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label;
  const result = roundMeasureResult(requested, targetName, symbol, value, options);
  const rule =
    requested === 'volume'
      ? '\\dfrac{1}{3}\\pi h\\left(r^2+rr_2+r_2^2\\right)'
      : lateral
        ? '\\pi(r+r_2)l'
        : '\\pi\\left(r^2+r_2^2+(r+r_2)l\\right)';
  const substituted =
    requested === 'volume'
      ? productSubstitutionTex([
          '\\dfrac{1}{3}',
          '\\pi',
          height,
          conjugate?.factor ?? `\\left(${radToTex(measures.radiusSq)}+${product.tex}+${radToTex(topSq)}\\right)`,
        ])
      : productSubstitutionTex([
          '\\pi',
          lateral
            ? `\\left(\\left(${radius.tex}+${topRadius.tex}\\right)\\cdot ${slant!.tex}\\right)`
            : `\\left(${radToTex(measures.radiusSq)}+${radToTex(topSq)}+\\left(${radius.tex}+${topRadius.tex}\\right)\\cdot ${slant!.tex}\\right)`,
        ]);
  const calculation: SolutionStep = {
    id: 'solid-' + requested + '-frustum',
    title: result.title,
    lines: [
      `${symbol}=${rule}`,
      ...(conjugate
        ? [
            `r=u+v,\\quad r_2=u-v,\\qquad u=${radToTex(conjugate.u)},\\quad v=${radToTex(conjugate.v)}`,
            `r^2+rr_2+r_2^2=3u^2+v^2`,
            `3u^2+v^2=3\\cdot ${radToTex(conjugate.uSq)}+${radToTex(conjugate.vSq)}=${radToTex(conjugate.factor)}`,
          ]
        : []),
      `${symbol}=${substituted}=${piValueTex(value)}`,
      ...result.quotientLines,
    ],
    note: [
      requested === 'volume'
        ? conjugate
          ? tr(
              'Подставим радиусы как сумму и разность одних и тех же величин. При раскрытии скобок противоположные слагаемые сокращаются, и в формуле объёма остаётся множитель 3u² + v².',
            )
          : tr(
              'Объём усечённого конуса — треть произведения высоты на сумму площадей оснований и среднего геометрического этих площадей. Подставляем размеры.',
            )
        : lateral
          ? tr('Площадь боковой поверхности усечённого конуса равна π, умноженному на сумму радиусов оснований и на образующую.')
          : tr('Складываем площади оснований πr² и πr₂² и площадь боковой поверхности π(r + r₂)l.'),
      ...(options?.divideByPi ? [tr('Делим найденную величину на π.')] : []),
    ].join(' '),
    cues: [...cues('result'), ...volumeDimensions],
  };
  return {
    ok: true,
    solution: {
      question: result.question,
      steps: [dimensions, calculation],
      answerTex: result.answerTex,
      cues: calculation.cues,
      warnings: [],
    },
  };
}
