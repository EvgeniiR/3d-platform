import { tr } from '../../i18n/messages';
import { rootValue, valueInContextTex } from '../../math/format';
import type { OctahedralTetrahedronVolume } from './octahedralTetrahedron';
import type { LineRef } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
};

export function octahedralTetrahedronParagraph(frame: OctahedralTetrahedronVolume, owners: readonly string[], names: Names) {
  const area = `S_{${names.polygon(frame.base)}}`;
  if (owners.includes(frame.area.owner) && !owners.includes(frame.owner)) {
    const [first, second] = frame.legs;
    return {
      title: tr('Основание тетраэдра'),
      note: tr('Треугольник {{0}} — половина квадрата {{1}}. Угол при {{2}} — прямой угол этого квадрата.', [
        names.plain(frame.base),
        names.plain(frame.square),
        names.plain([frame.rightVertex]),
      ]),
      lines: [
        `${area}=\\dfrac{${names.line(first.segment)}\\cdot ${names.line(second.segment)}}{2}=\\dfrac{${valueInContextTex(rootValue(first.value), 'factor')}\\cdot ${valueInContextTex(rootValue(second.value), 'factor')}}{2}=${rootValue(frame.area.value).tex}`,
      ],
    };
  }
  if (
    !owners.includes(frame.owner) ||
    owners.includes(frame.area.owner) ||
    !owners.includes(frame.height.owner) ||
    !owners.includes(frame.normal)
  )
    return;
  const heightLine: LineRef = [frame.apex, frame.foot];
  const height = names.line(heightLine),
    axis = names.line(frame.axis),
    side = names.line(frame.height.side.segment);
  const volume = `V_{${names.polygon(frame.tetra)}}`;
  return {
    title: tr('Высота и объём тетраэдра'),
    note: frame.bisectorWitnesses
      ? tr(
          'Вершины {{0}} квадрата {{1}} равноудалены от {{2}} и {{3}}, поскольку все эти расстояния равны ребру октаэдра. Они задают серединную плоскость отрезка {{4}}. Основание {{5}} лежит в том же квадрате. Пусть {{8}} — середина {{4}}. Тогда {{6}} — высота, равная половине диагонали квадрата {{7}}.',
          [
            frame.bisectorWitnesses.map((point) => names.plain([point])).join(', '),
            names.plain(frame.square),
            names.plain([frame.axis[0]]),
            names.plain([frame.axis[1]]),
            names.plain(frame.axis),
            names.plain(frame.base),
            names.plain(heightLine),
            names.plain(frame.height.square),
            names.plain([frame.foot]),
          ],
        )
      : tr(
          'Главные диагонали октаэдра попарно перпендикулярны и пересекаются в общей середине {{0}}. Диагонали {{1}} и {{2}} лежат в плоскости основания тетраэдра, поэтому диагональ {{3}} перпендикулярна этой плоскости. Высота {{4}} равна половине диагонали квадрата {{5}}.',
          [
            names.plain([frame.foot]),
            ...frame.across.map(names.plain),
            names.plain(frame.axis),
            names.plain(heightLine),
            names.plain(frame.height.square),
          ],
        ),
    lines: [
      `${height}\\perp (${names.polygon(frame.base)})`,
      `${height}=\\dfrac{${axis}}{2}=\\dfrac{${side}\\sqrt{2}}{2}=${rootValue(frame.height.value).tex}`,
      `${volume}=\\dfrac{${area}\\cdot ${height}}{3}=\\dfrac{${rootValue(frame.area.value).tex}\\cdot ${valueInContextTex(rootValue(frame.height.value), 'factor')}}{3}=${rootValue(frame.volume).tex}`,
    ],
  };
}
