import type { StatementReference } from '../app/document';
import { tr } from '../i18n/messages';
import type { SolidMeasureOptions } from '../solve/solidMeasureOptions';

export function solidMeasureQuestionChunks(
  kind: 'solid-volume' | 'solid-surface-area',
  options?: SolidMeasureOptions,
  namedField?: StatementReference,
): (string | StatementReference)[] {
  const volume = kind === 'solid-volume';
  const lateral = options?.surface === 'lateral';
  if (namedField) {
    const lead = volume
      ? tr('Найдите объём ')
      : lateral
        ? tr('Найдите площадь боковой поверхности ')
        : tr('Найдите площадь полной поверхности ');
    const finish = options?.divideByPi ? (volume ? tr(', делённый на π.') : tr(' и разделите её на π.')) : '.';
    return [lead, namedField, finish];
  }
  if (options?.divideByPi) {
    return [
      volume
        ? tr('Найдите объём, делённый на π.')
        : lateral
          ? tr('Найдите площадь боковой поверхности и разделите её на π.')
          : tr('Найдите площадь поверхности и разделите её на π.'),
    ];
  }
  return [
    volume
      ? tr('Найдите его объём.')
      : lateral
        ? tr('Найдите площадь его боковой поверхности.')
        : tr('Найдите площадь его полной поверхности.'),
  ];
}
