/** The coordinate method for the volume and the surface of a frustum of a cone: the school formulas over the exact radii and height. */
import { tr } from '../i18n/messages';
import { piAnswer, piValue, piValueTex, radToTex, rootSumValue, rootValue } from '../math/format';
import { radMul } from '../math/rad';
import type { BodyGeometry } from '../model/bodies';
import { measuresOfSolid } from '../model/solidMeasures';
import { bodyGenitiveName } from '../tasks/bodyStatement';
import { productSubstitutionTex } from './helpers';
import type { Cue, SolutionStep, SolveInput, SolveOutcome } from './types';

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
  const measures = measuresOfSolid(geometry);
  const topSq = geometry.topRadiusSq;
  const heightSq = measures.heightSq!;
  if (requested === 'surface' && measures.slantSq === null)
    return { ok: false, error: tr('Образующая усечённого конуса не выражается точно: площадь поверхности не найдена.') };

  const radius = rootValue(measures.radiusSq);
  const topRadius = rootValue(topSq);
  const height = rootValue(heightSq);
  const slant = measures.slantSq ? rootValue(measures.slantSq) : null;
  const definition = input.scene?.bodies.find((candidate) => candidate.id === body.id);

  const dimensionLines = [
    `r^2=${radToTex(measures.radiusSq)},\\qquad r=${radius.tex}`,
    `r_2^2=${radToTex(topSq)},\\qquad r_2=${topRadius.tex}`,
    `h^2=${radToTex(heightSq)},\\qquad h=${height.tex}`,
    ...(requested === 'surface' && slant && measures.radiusGapSq
      ? [`l^2=h^2+(r-r_2)^2=${radToTex(heightSq)}+${radToTex(measures.radiusGapSq)}=${radToTex(measures.slantSq!)},\\qquad l=${slant.tex}`]
      : []),
  ];
  const cues = (color: 'aux' | 'result'): Cue[] => [{ kind: 'body', id: body.id, color }];
  const dimensions: SolutionStep = {
    id: 'solid-dimensions-frustum',
    title: requested === 'surface' ? tr('Радиусы, высота и образующая') : tr('Радиусы и высота'),
    lines: dimensionLines,
    note:
      requested === 'surface'
        ? tr('Образующая усечённого конуса — гипотенуза прямоугольного треугольника с катетами h и r − r₂: l² = h² + (r − r₂)².')
        : tr('Размеры вычислены из точного определения тела.'),
    cues: cues('aux'),
  };

  const product = rootValue(radMul(measures.radiusSq, topSq));
  const value = piValue(rootSumValue(requested === 'volume' ? measures.volumeFactor : measures.surfaceFactor));
  const symbol = requested === 'volume' ? 'V' : 'S';
  const rule = requested === 'volume' ? '\\dfrac{1}{3}\\pi h\\left(r^2+rr_2+r_2^2\\right)' : '\\pi\\left(r^2+r_2^2+(r+r_2)l\\right)';
  const substituted =
    requested === 'volume'
      ? productSubstitutionTex([
          '\\dfrac{1}{3}',
          '\\pi',
          height,
          `\\left(${radToTex(measures.radiusSq)}+${product.tex}+${radToTex(topSq)}\\right)`,
        ])
      : productSubstitutionTex([
          '\\pi',
          `\\left(${radToTex(measures.radiusSq)}+${radToTex(topSq)}+\\left(${radius.tex}+${topRadius.tex}\\right)\\cdot ${slant!.tex}\\right)`,
        ]);
  const calculation: SolutionStep = {
    id: 'solid-' + requested + '-frustum',
    title: requested === 'volume' ? tr('Объём') : tr('Площадь полной поверхности'),
    lines: [`${symbol}=${rule}`, `${symbol}=${substituted}=${piValueTex(value)}`],
    note:
      requested === 'volume'
        ? tr(
            'Объём усечённого конуса — треть произведения высоты на сумму площадей оснований и среднего геометрического этих площадей. Подставляем размеры; π остаётся в ответе.',
          )
        : tr(
            'Площадь полной поверхности усечённого конуса — сумма площадей оснований πr² и πr₂² и площади боковой поверхности π(r + r₂)l. Подставляем размеры; π остаётся в ответе.',
          ),
    cues: cues('result'),
  };
  return {
    ok: true,
    solution: {
      question: tr(requested === 'volume' ? 'Объём {{0}}' : 'Площадь полной поверхности {{0}}', [
        input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label,
      ]),
      steps: [dimensions, calculation],
      answerTex: `${symbol} = ${piAnswer(value)}`,
      cues: cues('result'),
      warnings: [],
    },
  };
}
