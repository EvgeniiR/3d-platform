/** The mathematical question is independent of the chosen proof method. */
import { displayName } from '../math/format';
import { planeOfSlot } from './givenPlane';
import type { SolveInput } from './solvers';
import type { TaskKind } from './types';

export function solutionQuestion(kind: TaskKind, input: SolveInput, fallback: string): string {
  const name=(key:string)=>(input.slots[key]??[]).map(p=>displayName(p.name)).join('');
  // A plane is named as its field names it: «MNK», or the construction «(K, L ∥ SC)».
  const plane=(key:string)=>{const given=planeOfSlot(input,key);return typeof given==='string'?name(key):given.name.display;};
  switch(kind) {
    case 'angle-lines': return `Угол между прямыми ${name('l1')} и ${name('l2')}`;
    case 'angle-line-plane': return `Угол между прямой ${name('line')} и плоскостью ${plane('plane')}`;
    case 'angle-planes': return `Угол между плоскостями ${plane('plane1')} и ${plane('plane2')}`;
    case 'dihedral-edge': return `Двугранный угол при ребре ${name('edge')} между гранями с точками ${name('p1')} и ${name('p2')}`;
    case 'distance-point-plane': return `Расстояние от точки ${name('point')} до плоскости ${plane('plane')}`;
    case 'distance-point-line': return `Расстояние от точки ${name('point')} до прямой ${name('line')}`;
    case 'distance-skew-lines': return `Расстояние между прямыми ${name('l1')} и ${name('l2')}`;
    case 'segment-length': return `Длина отрезка ${name('segment')}`;
    case 'segment-ratio': return `Отношение длин отрезков ${name('s1')} и ${name('s2')}`;
    case 'lines-position': return `Взаимное расположение прямых ${name('l1')} и ${name('l2')}`;
    case 'prove-lines-parallel': return `Доказательство: прямые ${name('l1')} и ${name('l2')} параллельны`;
    case 'prove-line-plane-parallel': return `Доказательство: прямая ${name('line')} параллельна плоскости ${plane('plane')}`;
    case 'prove-planes-parallel': return `Доказательство: плоскости ${plane('plane1')} и ${plane('plane2')} параллельны`;
    case 'prove-lines-skew': return `Доказательство: прямые ${name('l1')} и ${name('l2')} скрещиваются`;
    case 'prove-segments-concurrent': return `Доказательство: отрезки ${name('s1')}, ${name('s2')} и ${name('s3')} пересекаются в одной точке`;
    case 'segment-plane-ratio': return `Отношение, в котором плоскость ${plane('plane')} делит отрезок ${name('from')}${name('to')}, считая от ${name('from')}`;
    case 'segment-plane-length': return `Длина отрезка от ${name('from')} до точки пересечения прямой ${name('from')}${name('to')} с плоскостью ${plane('plane')}`;
    case 'plane-equation': return `Уравнение плоскости ${plane('plane')}`;
    case 'triangle-area': return `Площадь треугольника ${name('tri')}`;
    case 'tetrahedron-volume': return `Объём тетраэдра ${name('tetra')}`;
    case 'construct-section': return `Сечение плоскостью ${plane('plane')}: построение`;
    case 'construct-parallel-line': return `Прямая через точку ${name('point')} параллельно ${name('line')}: построение`;
    case 'construct-projection': return `Проекция точки ${name('point')} на плоскость ${plane('plane')} вдоль ${name('direction')}: построение`;
    case 'construct-parallel-sections': return `Параллельные сечения через прямые ${name('l1')} и ${name('l2')}: построение`;
    case 'section-kind': return `Вид сечения плоскостью ${plane('plane')}`;
    case 'section': return !input.targets?.section||input.targets.section==='figure'?`Сечение плоскостью ${plane('plane')}`:fallback;
    default:return fallback;
  }
}
