import { tr } from '../i18n/messages';
/** The mathematical question is independent of the chosen proof method. */
import { displayName } from '../math/format';
import { planeOfSlot } from './givenPlane';

import type { TaskKind, SolveInput } from './types';

export function solutionQuestion(kind: TaskKind, input: SolveInput, fallback: string): string {
  const name = (key: string) => (input.slots[key] ?? []).map((p) => displayName(p.name)).join('');
  // A plane is named as its field names it: «MNK», or the construction «(K, L ∥ SC)».
  const plane = (key: string) => {
    const given = planeOfSlot(input, key);
    return typeof given === 'string' ? name(key) : given.name.display;
  };
  switch (kind) {
    case 'angle-lines':
      return tr('Угол между прямыми {{0}} и {{1}}', [name('l1'), name('l2')]);
    case 'angle-line-plane':
      return tr('Угол между прямой {{0}} и плоскостью {{1}}', [name('line'), plane('plane')]);
    case 'angle-planes':
      return tr('Угол между плоскостями {{0}} и {{1}}', [plane('plane1'), plane('plane2')]);
    case 'dihedral-edge':
      return tr('Двугранный угол при ребре {{0}} между гранями с точками {{1}} и {{2}}', [name('edge'), name('p1'), name('p2')]);
    case 'distance-point-plane':
      return tr('Расстояние от точки {{0}} до плоскости {{1}}', [name('point'), plane('plane')]);
    case 'distance-point-line':
      return tr('Расстояние от точки {{0}} до прямой {{1}}', [name('point'), name('line')]);
    case 'distance-skew-lines':
      return tr('Расстояние между прямыми {{0}} и {{1}}', [name('l1'), name('l2')]);
    case 'segment-length':
      return tr('Длина отрезка {{0}}', [name('segment')]);
    case 'segment-ratio':
      return tr('Отношение длин отрезков {{0}} и {{1}}', [name('s1'), name('s2')]);
    case 'lines-position':
      return tr('Взаимное расположение прямых {{0}} и {{1}} и их точка пересечения, если она единственная', [name('l1'), name('l2')]);
    case 'prove-lines-perpendicular':
      return tr('Доказательство: прямые {{0}} и {{1}} перпендикулярны', [name('l1'), name('l2')]);
    case 'prove-line-plane-perpendicular':
      return tr('Доказательство: прямая {{0}} перпендикулярна плоскости {{1}}', [name('line'), plane('plane')]);
    case 'prove-planes-perpendicular':
      return tr('Доказательство: плоскости {{0}} и {{1}} перпендикулярны', [plane('plane1'), plane('plane2')]);
    case 'prove-lines-parallel':
      return tr('Доказательство: прямые {{0}} и {{1}} параллельны', [name('l1'), name('l2')]);
    case 'prove-line-plane-parallel':
      return tr('Доказательство: прямая {{0}} параллельна плоскости {{1}}', [name('line'), plane('plane')]);
    case 'prove-planes-parallel':
      return tr('Доказательство: плоскости {{0}} и {{1}} параллельны', [plane('plane1'), plane('plane2')]);
    case 'prove-lines-skew':
      return tr('Доказательство: прямые {{0}} и {{1}} скрещиваются', [name('l1'), name('l2')]);
    case 'prove-segments-concurrent':
      return tr('Доказательство: отрезки {{0}}, {{1}} и {{2}} пересекаются в одной точке', [name('s1'), name('s2'), name('s3')]);
    case 'segment-plane-ratio':
      return tr('Отношение, в котором плоскость {{0}} делит отрезок {{1}}{{2}}, считая от {{3}}', [
        plane('plane'),
        name('from'),
        name('to'),
        name('from'),
      ]);
    case 'segment-plane-length':
      return tr('Длина отрезка от {{0}} до точки пересечения прямой {{1}}{{2}} с плоскостью {{3}}', [
        name('from'),
        name('from'),
        name('to'),
        plane('plane'),
      ]);
    case 'plane-equation':
      return tr('Уравнение плоскости {{0}}', [plane('plane')]);
    case 'triangle-area':
      return tr('Площадь треугольника {{0}}', [name('tri')]);
    case 'tetrahedron-volume':
      return tr('Объём тетраэдра {{0}}', [name('tetra')]);
    case 'volume-ratio': {
      const targetName = (key: string) => {
        const id = input.targetSlots?.[key];
        return id === 'figure' ? tr('основной многогранник') : (input.polyhedra?.find((body) => body.id === id)?.label ?? '');
      };
      return tr('Отношение объёмов: {{0}} / {{1}}', [targetName('numerator'), targetName('denominator')]);
    }
    case 'construct-section':
      return tr('Сечение плоскостью {{0}}: построение', [plane('plane')]);
    case 'construct-parallel-line':
      return tr('Прямая через точку {{0}} параллельно {{1}}: построение', [name('point'), name('line')]);
    case 'construct-projection':
      return tr('Проекция точки {{0}} на плоскость {{1}} вдоль {{2}}: построение', [name('point'), plane('plane'), name('direction')]);
    case 'construct-parallel-sections':
      return tr('Параллельные сечения через прямые {{0}} и {{1}}: построение', [name('l1'), name('l2')]);
    case 'section-kind':
      return tr('Вид сечения плоскостью {{0}}', [plane('plane')]);
    case 'section':
      return !input.targets?.section || input.targets.section === 'figure' ? tr('Сечение плоскостью {{0}}', [plane('plane')]) : fallback;
    default:
      return fallback;
  }
}
