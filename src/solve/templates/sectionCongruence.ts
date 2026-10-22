/** Literal equality and the SSS/share/SAS reason for checked corresponding cevians. */
import { tr } from '../../i18n/messages';
import type { Application } from '../claim/types';
import { createMathNames } from './math';
import type { AngleFragmentRenderer } from './angleTypes';
const CONGRUENCE_NOTES = {
  'metric.congruent-right-triangles':
    'В двух прямоугольных треугольниках соответствующие катеты доказанно равны. Треугольники равны по двум сторонам и углу между ними, поэтому их гипотенузы равны.',
  'section.pyramid-lateral-congruence':
    'Все радиусы правильного основания равны. Прямоугольные треугольники с общей высотой имеют равные катеты, поэтому их гипотенузы равны; стороны основания также равны.',
  'section.congruent-cevians':
    'Треугольники равны по трём сторонам. Равные направленные доли дают равные отрезки из соответствующих вершин. Поэтому меньшие треугольники равны по двум сторонам и углу между ними; соответствующие стороны равны.',
} as const;
export const sectionCongruenceProfile = (app: Application) =>
  app.rule in CONGRUENCE_NOTES
    ? app.rule === 'metric.congruent-right-triangles'
      ? 3
      : app.rule === 'section.pyramid-lateral-congruence'
        ? app.binding.kind === 'section.pyramid-lateral-congruence' && app.binding.cycle.length === 3
          ? 2
          : app.outputs.length
        : 5
    : null;
export function createSectionCongruenceTemplate(): AngleFragmentRenderer {
  return (app, { naming, onUse }) => {
    const b = app.binding;
    if (b.kind === 'metric.congruent-right-triangles') {
      const n = createMathNames(naming, onUse),
        [r, a, c] = b.first,
        [s, u, v] = b.second;
      return {
        title: tr('Равенство прямоугольных треугольников'),
        lines: [
          `${n.line([r, a])}=${n.line([s, u])},\\quad ${n.line([r, c])}=${n.line([s, v])}`,
          `\\angle ${[a, r, c].map(n.tex).join('')}=\\angle ${[u, s, v].map(n.tex).join('')}=90^\\circ`,
          `${n.line([a, c])}=${n.line([u, v])}`,
        ],
        notes: [tr(CONGRUENCE_NOTES[b.kind])],
        segments: [
          [r, a],
          [r, c],
          [a, c],
          [s, u],
          [s, v],
          [u, v],
        ],
        planes: [],
        uses: n.uses(),
        angles: [
          { at: r, first: a, second: c },
          { at: s, first: u, second: v },
        ],
      };
    }
    if (b.kind !== 'section.pyramid-lateral-congruence' && b.kind !== 'section.congruent-cevians') return null;
    const n = createMathNames(naming, onUse),
      segments = app.outputs.flatMap((c) => (c.kind === 'equal-length' ? [c.first, c.second] : []));
    return {
      title: tr(b.kind === 'section.pyramid-lateral-congruence' ? 'Равенство боковых рёбер' : 'Равенство соответствующих отрезков'),
      lines:
        b.kind === 'section.pyramid-lateral-congruence' && b.cycle.length === 3
          ? [b.cycle.map((p) => n.line([b.apex, p])).join('='), b.cycle.map((p, i) => n.line([p, b.cycle[(i + 1) % 3]])).join('=')]
          : app.outputs.flatMap((c) => (c.kind === 'equal-length' ? [`${n.line(c.first)}=${n.line(c.second)}`] : [])),
      notes: [tr(CONGRUENCE_NOTES[b.kind])],
      segments,
      uses: segments.flat(),
      planes: [],
    };
  };
}
