import { tr } from '../i18n/messages';
import { piAnswer, piValueTex, type PiValue } from '../math/format';
import type { SolidMeasureOptions } from './solidMeasureOptions';

export function roundMeasureResult(
  requested: 'volume' | 'surface',
  target: string,
  symbol: string,
  value: PiValue,
  options?: SolidMeasureOptions,
) {
  const lateral = options?.surface === 'lateral';
  const title = requested === 'volume' ? tr('Объём') : lateral ? tr('Площадь боковой поверхности') : tr('Площадь полной поверхности');
  const quantity =
    requested === 'volume'
      ? tr('Объём {{0}}', [target])
      : lateral
        ? tr('Площадь боковой поверхности {{0}}', [target])
        : tr('Площадь полной поверхности {{0}}', [target]);
  const quotient = '\\dfrac{' + symbol + '}{\\pi}';
  return {
    title,
    question: options?.divideByPi ? tr(requested === 'volume' ? '{{0}}, делённый на π' : '{{0}}, делённая на π', [quantity]) : quantity,
    answerTex: options?.divideByPi ? quotient + ' = ' + piAnswer({ ...value, pi: false }) : symbol + ' = ' + piAnswer(value),
    quotientLines: options?.divideByPi ? [quotient + '=\\dfrac{' + piValueTex(value) + '}{\\pi}=' + value.factor.tex] : [],
  };
}
