import { tr } from '../i18n/messages';
import type { Solution, SolutionMethod, TaskKind } from './types';

export interface SolutionMethodSpec {
  method: SolutionMethod;
  label: string;
  description: string;
}

export const SOLUTION_METHODS: readonly SolutionMethodSpec[] = [
  {
    method: 'synthetic',
    label: tr('Геометрический'),
    description: tr('Школьная стереометрия: планиметрия, подобие, перпендикуляры, параллельное проектирование и аргументы через объёмы.'),
  },
  {
    method: 'traces',
    label: tr('Метод следов'),
    description: tr('Строим сечение по следам — прямым пересечения секущей плоскости с плоскостями граней.'),
  },
  {
    method: 'volume',
    label: tr('Метод объёмов'),
    description: tr('Вычисляем объём с помощью известного основания и высоты, затем меняем основание.'),
  },
  {
    method: 'coordinate',
    label: tr('Координатно-векторный'),
    description: tr('Координаты точек, направляющие векторы и нормали плоскостей.'),
  },
];

/**
 * The name and explanation of a method, for this task.
 *
 * `bodyFormulas` says the task's chosen object is a round body, which is a property of
 * the filled field and not of the task kind: “Volume of a solid” over a pyramid is an ordinary
 * coordinate argument, over a cone it is the cone's own formula. The caller resolves the
 * field (`usesBodyFormulas`) and passes the answer.
 */
export function getSolutionMethodSpec(method: SolutionMethod, kind?: TaskKind, bodyFormulas = false): SolutionMethodSpec {
  // The legacy coordinate code also owns exact round-solid formula solvers. Its stored
  // identity stays compatible, while a teacher sees the argument that is actually used.
  if (method === 'coordinate' && kind !== undefined && bodyFormulas) {
    return {
      method,
      label: tr('По формулам тела'),
      description: tr('Используем размеры тела и школьные формулы объёма, площади поверхности или сечения.'),
    };
  }
  const spec =
    SOLUTION_METHODS.find((candidate) => candidate.method === method) ??
    SOLUTION_METHODS.find((candidate) => candidate.method === 'coordinate')!;
  if (method === 'traces' && kind === 'section') {
    return {
      ...spec,
      description: tr(
        'Сечение строим по следам — прямым пересечения секущей плоскости с плоскостями граней. Положение вершин на рёбрах находим подобием, площадь — по формулам планиметрии или, если их нет, по координатам найденных вершин.',
      ),
    };
  }
  if (method === 'traces' && kind === 'section-kind') {
    return {
      ...spec,
      description: tr(
        'Сечение строим по следам и находим подобием положение его вершин на рёбрах. Вид сечения доказываем или, если доказательства нет, определяем по координатам найденных вершин: длины, параллельность и перпендикулярность сторон.',
      ),
    };
  }
  return spec;
}

/** Describe the completed trace argument separately from the stable method name. */
export function traceContinuationDescription(argument: Solution['argument']): string | null {
  if (argument === 'traces-coordinate') return tr('После построения: вычисления по координатам вершин сечения.');
  if (argument === 'school') return tr('После построения: школьные теоремы и формулы.');
  return null;
}
