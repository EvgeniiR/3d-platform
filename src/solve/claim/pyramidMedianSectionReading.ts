import { tr } from '../../i18n/messages';
import { rootValue, valueInContextTex } from '../../math/format';
import type { PyramidMedianSection } from './pyramidMedianSection';
import type { LineRef } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
};

export function pyramidMedianSectionParagraph(
  frame: PyramidMedianSection,
  owners: readonly string[],
  introductions: readonly string[],
  names: Names,
) {
  const stage = frame.stages.findIndex((group) => group.length === owners.length && owners.every((owner) => group.includes(owner)));
  if (stage < 0 || introductions.some((point) => point !== [frame.midpoint, frame.foot, frame.centre][stage])) return;
  const { point, midpoint, apex, centre, foot, side } = frame;
  const pointName = (id: string) => names.plain([id]);
  if (stage === 0) {
    const edge = names.line(side),
      median = names.line([point, midpoint]),
      slant = names.line([apex, midpoint]),
      section = names.polygon([point, apex, midpoint]),
      face = names.polygon([apex, ...side]);
    return {
      title: tr('Плоскость двух медиан'),
      note: tr(
        'Пусть {{0}} — середина {{1}}. В равнобедренных треугольниках {{2}} и {{3}} медианы {{4}} и {{5}} перпендикулярны {{1}}. Они пересекаются в {{0}}, поэтому {{1}} перпендикулярна плоскости ({{6}}). Прямая {{1}} лежит в боковой грани, поэтому её плоскость перпендикулярна ({{6}}).',
        [
          pointName(midpoint),
          names.plain(side),
          names.plain([point, ...side]),
          names.plain([apex, ...side]),
          names.plain([point, midpoint]),
          names.plain([apex, midpoint]),
          names.plain([point, apex, midpoint]),
        ],
      ),
      lines: [`${median}\\perp ${edge},\\quad ${slant}\\perp ${edge}`, `${edge}\\perp (${section}),\\quad (${section})\\perp (${face})`],
    };
  }
  if (stage === 1) {
    const normal = names.line([point, foot]);
    return {
      title: tr('Перпендикуляр к боковой грани'),
      note: tr(
        'Опустим из {{0}} перпендикуляр {{1}} на {{2}}, линию пересечения двух плоскостей. Так как {{1}} лежит в плоскости ({{3}}), он перпендикулярен плоскости ({{4}}). Искомое расстояние равно {{1}}.',
        [
          pointName(point),
          names.plain([point, foot]),
          names.plain([apex, midpoint]),
          names.plain([point, apex, midpoint]),
          names.plain([apex, ...side]),
        ],
      ),
      lines: [`${normal}\\perp ${names.line([apex, midpoint])},\\quad ${normal}\\perp (${names.polygon([apex, ...side])})`],
    };
  }
  const median = names.line([point, midpoint]),
    height = names.line([apex, centre]),
    slant = names.line([apex, midpoint]);
  const medianValue = rootValue(frame.medianSquared);
  const heightValue = rootValue(frame.heightSquared);
  const slantValue = rootValue(frame.slantSquared);
  if (stage === 2) {
    const edge = names.line(side),
      radius = names.line([centre, midpoint]),
      radiusValue = rootValue(frame.radiusSquared);
    return {
      title: tr('Длины в осевом сечении'),
      note: tr(
        'В равностороннем треугольнике {{0}} центр {{1}} делит медиану {{2}} в отношении 2 : 1 от вершины. Высота пирамиды {{3}} перпендикулярна основанию. Находим {{4}} по теореме Пифагора.',
        [
          names.plain([point, ...side]),
          pointName(centre),
          names.plain([point, midpoint]),
          names.plain([apex, centre]),
          names.plain([apex, midpoint]),
        ],
      ),
      lines: [
        `${median}=\\dfrac{${edge}\\sqrt{3}}{2}=\\dfrac{${valueInContextTex(rootValue(frame.sideSquared), 'factor')}\\sqrt{3}}{2}=${medianValue.tex}`,
        `${radius}=\\dfrac{${median}}{3}=${radiusValue.tex},\\quad ${height}=${heightValue.tex}`,
        `${slant}=\\sqrt{${height}^{2}+${radius}^{2}}=${slantValue.tex}`,
      ],
    };
  }
  const normal = names.line([point, foot]);
  const face = names.polygon([apex, ...side]);
  return {
    title: tr('Расстояние через площадь треугольника'),
    note: tr('Выражаем площадь треугольника {{0}} через сторону {{1}} и высоту {{2}}, затем через сторону {{3}} и высоту {{4}}.', [
      names.plain([point, apex, midpoint]),
      names.plain([point, midpoint]),
      names.plain([apex, centre]),
      names.plain([apex, midpoint]),
      names.plain([point, foot]),
    ]),
    lines: [
      `${normal}\\cdot ${slant}=${median}\\cdot ${height}`,
      `d(${names.polygon([point])},(${face}))=${normal}=\\dfrac{${valueInContextTex(medianValue, 'factor')}\\cdot ${valueInContextTex(heightValue, 'factor')}}{${slantValue.tex}}=${rootValue(frame.distanceSquared).tex}`,
    ],
  };
}
