/** The stated volume determines the positive missing length before coordinate placement. */
import type { MeasureScale } from '../math/dimension';
import { tr } from '../i18n/messages';
import { radToTex, valueInContextTex } from '../math/format';
import { parseExact } from '../math/parse';
import { radAdd, radFromInt, radMul, radSquare, type Rad } from '../math/rad';
import { templateVolumeCoefficient, volumeDimensionKeys } from '../model/templateVolume';
import type { Scene } from '../model/types';
import type { Cue, SolutionStep } from './types';
import { quotientSubstitutionTex } from './helpers';

export function inverseVolumeDimensionStep(
  state: NonNullable<Scene['template']>,
  dimensions: Record<string, Rad>,
  cues: Cue[],
  scale?: MeasureScale | null,
  presentation?: { readonly lengthNames?: Readonly<Record<string, string>> },
): SolutionStep | null {
  const unknown = state.params.volumeUnknown;
  if (!unknown || unknown === 'none') return null;
  const volume = parseExact(state.params.volume),
    shownVolume = radToTex(volume),
    symbols: Readonly<Record<string, string>> = { a: '\\ell', b: 'b', c: 'c', h: 'h', k: 't' },
    symbol = symbols[unknown],
    volumeSymbol = scale?.kind === 'symbol' ? 'V_0' : 'V',
    edge = symbols.a,
    value = radToTex(dimensions[unknown]),
    lines: string[] = scale?.kind === 'symbol' ? [`V_0=\\dfrac{V}{${scale.symbol}^3}=${shownVolume}`] : [];
  for (const [key, name] of Object.entries(presentation?.lengthNames ?? {})) {
    if (volumeDimensionKeys(state.id).includes(key)) lines.push(`${symbols[key]}=${name}`);
  }
  let note: string;
  if (state.id === 'trapezoid-prism') {
    const sum = radAdd(dimensions.a, dimensions.b),
      double = radMul(radFromInt(2), volume),
      sumSymbol = `(${edge}+b)`;
    lines.push(`${volumeSymbol}=\\dfrac{1}{2}\\cdot ${sumSymbol}\\cdot t\\cdot h`);
    if (unknown === 'a' || unknown === 'b') {
      const other = unknown === 'a' ? 'b' : 'a';
      lines.push(
        `${sumSymbol}=\\dfrac{2\\cdot ${volumeSymbol}}{t\\cdot h}`,
        `${sumSymbol}=${quotientSubstitutionTex([{ tex: radToTex(double) }], [radToTex(dimensions.k), radToTex(dimensions.h)])}=${radToTex(sum)}`,
        `${symbol}=${sumSymbol}-${symbols[other]}`,
        `${symbol}=${valueInContextTex(sum, 'subtrahend')}-${valueInContextTex(dimensions[other], 'subtrahend')}=${value}`,
      );
    } else {
      const other = unknown === 'k' ? 'h' : 'k';
      lines.push(
        `${symbol}=\\dfrac{2\\cdot ${volumeSymbol}}{${sumSymbol}\\cdot ${symbols[other]}}`,
        `${symbol}=${quotientSubstitutionTex([{ tex: radToTex(double) }], [radToTex(sum), radToTex(dimensions[other])])}=${value}`,
      );
    }
    note = tr(
      'Площадь трапеции равна произведению полусуммы оснований на её высоту t. Умножаем её на высоту призмы h и выражаем искомый положительный размер из заданного объёма.',
    );
  } else if (volumeDimensionKeys(state.id).includes('b')) {
    const coefficient = templateVolumeCoefficient(state.id, 4, state.params.angle ?? '60'),
      known = volumeDimensionKeys(state.id).filter((key) => key !== unknown),
      factors = known.map((key) => dimensions[key]),
      triangle = ['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'].includes(state.id),
      pyramid = !['parallelepiped', 'general-prism'].includes(state.id),
      divisor = (triangle ? 2 : 1) * (pyramid ? 3 : 1),
      angle = state.params.angle ?? '60';
    lines.push(
      `${volumeSymbol}=${state.id === 'box' ? `${edge}\\cdot b\\cdot c` : `k\\cdot ${edge}\\cdot b\\cdot h`}`,
      ...(state.id === 'box'
        ? []
        : [`k=${divisor === 1 ? `\\sin ${angle}^\\circ` : `\\dfrac{\\sin ${angle}^\\circ}{${divisor}}`}=${radToTex(coefficient)}`]),
      `${symbol}=\\dfrac{${volumeSymbol}}{${state.id === 'box' ? '' : 'k\\cdot '}${known.map((key) => symbols[key]).join('\\cdot ')}}`,
      `${symbol}=${quotientSubstitutionTex(
        [{ tex: shownVolume }],
        [...(state.id === 'box' ? [] : [radToTex(coefficient)]), ...factors.map((factor) => radToTex(factor))],
      )}=${value}`,
    );
    note =
      state.id === 'box'
        ? tr(
            'Объём прямоугольного параллелепипеда равен произведению трёх измерений. Делим заданный объём на произведение двух известных рёбер.',
          )
        : tr(
            'Площадь основания находим по двум сторонам и углу между ними. Объём призмы равен произведению площади основания на высоту, объём пирамиды — трети этого произведения. Выражаем единственный положительный искомый размер.',
          );
  } else {
    const coefficient = templateVolumeCoefficient(state.id, Number(state.params.n ?? '4'));
    if (state.id === 'cube' || state.id === 'tetrahedron' || state.id === 'octahedron') {
      const cube = radMul(radSquare(dimensions.a), dimensions.a);
      lines.push(
        `${volumeSymbol}=k\\cdot ${edge}^3,\\quad k=${radToTex(coefficient)}`,
        `${edge}^3=${quotientSubstitutionTex([{ tex: shownVolume }], [radToTex(coefficient)])}=${radToTex(cube)}`,
        `${edge}=\\sqrt[3]{${radToTex(cube)}}=${value}`,
      );
      note = tr(
        'По формуле объёма выражаем куб ребра. Длина ребра положительна, поэтому выбираем единственный положительный кубический корень.',
      );
    } else {
      const n = Number(state.params.n ?? '4');
      lines.push(
        `${volumeSymbol}=k\\cdot ${edge}^2\\cdot h`,
        `k=\\dfrac{${n}}{${state.id === 'pyramid' ? 12 : 4}\\cdot \\operatorname{tg}(${180 / n}^\\circ)}=${radToTex(coefficient)}`,
      );
      if (unknown === 'h') {
        lines.push(
          `h=\\dfrac{${volumeSymbol}}{k\\cdot ${edge}^2}`,
          `h=${quotientSubstitutionTex([{ tex: shownVolume }], [radToTex(coefficient), radToTex(radSquare(dimensions.a))])}=${value}`,
        );
      } else {
        const square = radSquare(dimensions.a);
        lines.push(
          `${edge}^2=\\dfrac{${volumeSymbol}}{k\\cdot h}`,
          `${edge}^2=${quotientSubstitutionTex([{ tex: shownVolume }], [radToTex(coefficient), radToTex(dimensions.h)])}=${radToTex(square)}`,
          `${edge}=\\sqrt{${radToTex(square)}}=${value}`,
        );
      }
      note =
        state.id === 'pyramid'
          ? tr(
              'Площадь правильного основания пропорциональна квадрату его стороны, а объём пирамиды равен трети произведения площади основания на высоту. Выражаем единственный положительный искомый размер.',
            )
          : tr(
              'Площадь правильного основания пропорциональна квадрату его стороны, а объём призмы равен произведению площади основания на высоту. Выражаем единственный положительный искомый размер.',
            );
    }
  }
  return { id: 'template-inverse-volume', title: tr('Размер по заданному объёму'), lines, note, cues };
}
