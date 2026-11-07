/** One height explains its construction, perpendicular criterion and distance reading without repeating their rows or notes. */
import { tr } from '../../i18n/messages';
import type { Application } from '../claim/types';
import { fitNote } from '../types';
import { medianPlaneDistance } from '../planning/techniques/medianPlaneDistance';
import type { createMathNames } from './math';

type Motif = NonNullable<ReturnType<typeof medianPlaneDistance>>;
type Names = ReturnType<typeof createMathNames>;

/** Every original application still renders; only rows restated by the same paragraph are folded. */
export function medianPlaneDistanceLines(motif: Motif, app: Application, lines: readonly string[], names: Names): readonly string[] {
  if (app === motif.midpoint) return [];
  if (motif.foot && app === motif.criterion) return [];
  if (app === motif.foot)
    return [
      `${names.line([motif.point, motif.footPoint])}\\perp (${names.plane(motif.plane)}),\\quad ${names.tex(motif.footPoint)}\\in (${names.plane(motif.plane)})`,
    ];
  return lines;
}

export function medianPlaneDistanceText(motif: Motif, names: Names) {
  const a = motif.altitude.binding,
    c = motif.criterion.binding,
    n = motif.normal.binding;
  return {
    title: tr('Перпендикуляр {{0}} к плоскости ({{1}})', [names.plainLine(a.vertex, a.midpoint), names.plainPlane(motif.plane)]),
    note: fitNote(
      tr(
        '{{0}} — середина {{1}}. Медиана {{2}} равнобедренного треугольника — высота; длина — по теореме Пифагора. {{3}} ⟂ ({{4}}), поэтому {{2}} ⟂ {{3}}. Прямые {{1}} и {{3}} пересекаются в точке {{5}} плоскости ({{6}}), поэтому {{2}} ⟂ ({{6}}). Основание высоты лежит в этой плоскости, и её длина — искомое расстояние.',
        [
          names.plain(a.midpoint),
          names.plainLine(a.a, a.b),
          names.plainLine(a.vertex, a.midpoint),
          names.plainLine(...n.normal),
          names.plainPlane(n.plane),
          names.plain(c.intersection),
          names.plainPlane(motif.plane),
        ],
      ),
      tr(
        'Медиана равнобедренного треугольника — высота; её длину находим по теореме Пифагора. Перпендикуляр к плоскости перпендикулярен лежащей в ней высоте. Две указанные прямые лежат и пересекаются в заданной плоскости, поэтому высота перпендикулярна ей. Её основание лежит в этой плоскости, и длина высоты — искомое расстояние.',
      ),
    ),
  };
}
