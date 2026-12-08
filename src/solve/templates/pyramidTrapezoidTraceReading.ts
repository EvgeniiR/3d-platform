import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import type { Rad } from '../../math/rad';
import type { PolygonLabel } from '../helpers';

/** Read the closed contour after the checked matching shares on the two lateral edges. */
export function pyramidTrapezoidTraceReading(
  [a, b, k, p]: readonly [PolygonLabel, PolygonLabel, PolygonLabel, PolygonLabel],
  [s, c, d]: readonly [PolygonLabel, PolygonLabel, PolygonLabel],
  share: Rad,
) {
  const contour = [a, b, k, p];
  const sides = contour.map((point, at) => point.display + contour[(at + 1) % contour.length].display);
  return {
    title: tr('Параллельный след через {{0}}', [k.display]),
    note: tr(
      'В грани {{0}} проводим через {{1}} прямую, параллельную {{2}}, до пересечения с {{3}} в точке {{4}}. Так как {{2}} параллельна {{5}}, эта прямая лежит в секущей плоскости. Подобие треугольников даёт долю {{4}} на ребре. Следы {{6}} замыкают контур сечения.',
      [
        s.display + c.display + d.display,
        k.display,
        c.display + d.display,
        s.display + d.display,
        p.display,
        a.display + b.display,
        sides.join(', '),
      ],
    ),
    lines: [
      `${k.tex}${p.tex}\\parallel ${c.tex}${d.tex}\\parallel ${a.tex}${b.tex}`,
      `\\triangle ${s.tex}${k.tex}${p.tex}\\sim\\triangle ${s.tex}${c.tex}${d.tex}`,
      `\\dfrac{${s.tex}${p.tex}}{${s.tex}${d.tex}}=\\dfrac{${s.tex}${k.tex}}{${s.tex}${c.tex}}=${radToTex(share)},\\quad ${p.tex}\\in[${s.tex}${d.tex}]`,
      `\\text{${tr('многогранник')}}\\cap (${a.tex}${b.tex}${k.tex})=${contour.map(({ tex }) => tex).join('')}`,
    ],
  };
}
