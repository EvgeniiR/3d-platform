import { tr } from '../i18n/messages';
/** One registry serves authoring, presentation, and the task book. */
import { KIND_METHODS } from './methodSupport';
import { solve, solveAmong } from './solvers';
import { canonicalFaces } from './solveInputFaces';
import { FIGURE_TARGET, usesBodyFormulas, type SolveInput } from './types';
import type { SolutionMethod, TaskKind } from './types';

export interface SolutionMethodSpec {
  method: SolutionMethod;
  label: string;
  description: string;
}

const METHODS: SolutionMethodSpec[] = [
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
 * the filled field and not of the task kind: “Solid volume” over a pyramid is an ordinary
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
  const spec = METHODS.find((candidate) => candidate.method === method) ?? METHODS.find((candidate) => candidate.method === 'coordinate')!;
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

export interface SolutionMethodOption extends SolutionMethodSpec {
  available: boolean;
  reason?: string;
}

export function getMethodOptions(kind: TaskKind, rawInput: SolveInput): SolutionMethodOption[] {
  const input = canonicalFaces(rawInput);
  const bodyFormulas = usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET);
  const results = METHODS.map(({ method }) => ({ method, result: solve(kind, { ...input, method, scale: null }) }));
  // A refusal ends by sending the teacher to another method; it may only send them to one that
  // answers these data, since the list shows the others as unavailable. The unavailable ones are
  // worded again knowing which methods those are.
  const answering = results.filter(({ result }) => result.ok).map(({ method }) => method);
  return results.map(({ method, result }) => {
    const spec = getSolutionMethodSpec(method, kind, bodyFormulas);
    if (result.ok) return { ...spec, available: true };
    const named = KIND_METHODS[kind].some((other) => other !== method && !answering.includes(other));
    const refusal = named ? solveAmong(kind, { ...input, method, scale: null }, answering) : result;
    return { ...spec, available: false, reason: refusal.ok ? result.error : refusal.error };
  });
}
