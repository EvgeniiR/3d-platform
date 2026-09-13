/** The mathematical question is independent of the chosen proof method. */
import { displayName } from '../math/format';
import type { SolveInput } from './solvers';
import type { TaskKind } from './types';

export function solutionQuestion(kind: TaskKind, input: SolveInput, fallback: string): string {
  const name=(key:string)=>(input.slots[key]??[]).map(p=>displayName(p.name)).join('');
  switch(kind) {
    case 'angle-lines': return `Угол между прямыми ${name('l1')} и ${name('l2')}`;
    case 'angle-line-plane': return `Угол между прямой ${name('line')} и плоскостью ${name('plane')}`;
    case 'angle-planes': return `Угол между плоскостями ${name('plane1')} и ${name('plane2')}`;
    case 'dihedral-edge': return `Двугранный угол при ребре ${name('edge')} между гранями с точками ${name('p1')} и ${name('p2')}`;
    case 'distance-point-plane': return `Расстояние от точки ${name('point')} до плоскости ${name('plane')}`;
    case 'distance-point-line': return `Расстояние от точки ${name('point')} до прямой ${name('line')}`;
    case 'distance-skew-lines': return `Расстояние между прямыми ${name('l1')} и ${name('l2')}`;
    case 'plane-equation': return `Уравнение плоскости ${name('plane')}`;
    case 'triangle-area': return `Площадь треугольника ${name('tri')}`;
    case 'tetrahedron-volume': return `Объём тетраэдра ${name('tetra')}`;
    case 'section': return !input.targets?.section||input.targets.section==='figure'?`Сечение плоскостью ${name('plane')}`:fallback;
    default:return fallback;
  }
}
