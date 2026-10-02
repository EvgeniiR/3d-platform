import { tr } from '../i18n/messages';
/** One registry serves authoring, presentation, and the task book. */
import { solve, type SolveInput } from './solvers';
import { FIGURE_TARGET, usesBodyFormulas } from './types';
import type { SolutionMethod, TaskKind } from './types';

export interface SolutionMethodSpec {
  method: SolutionMethod;
  label: string;
  description: string;
}

const METHODS: SolutionMethodSpec[] = [
  { method: 'synthetic', label: tr("Геометрический"), description: tr("Планиметрия: теоремы Пифагора, косинусов и Герона, подобие, перпендикуляры и параллельное проектирование.") },
  { method: 'traces', label: tr("Метод следов"), description: tr("Строим сечение по следам — прямым пересечения секущей плоскости с плоскостями граней.") },
  { method: 'volume', label: tr("Метод объёмов"), description: tr("Вычисляем объём с помощью известного основания и высоты, затем меняем основание.") },
  { method: 'coordinate', label: tr("Координатно-векторный"), description: tr("Координаты точек, направляющие векторы и нормали плоскостей.") },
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
    return { method, label: tr("По формулам тела"), description: tr("Используем размеры тела и школьные формулы объёма, площади поверхности или сечения.") };
  }
  const spec = METHODS.find((candidate) => candidate.method === method) ?? METHODS.find((candidate) => candidate.method === 'coordinate')!;
  if (method === 'traces' && kind === 'section') {
    return { ...spec, description: tr("Площадь сечения вычисляем по координатам с помощью векторного произведения. Сечение строим по следам — прямым пересечения секущей плоскости с плоскостями граней. Для решения только средствами планиметрии выберите «Геометрический», если он доступен.") };
  }
  if (method === 'traces' && kind === 'section-kind') {
    return { ...spec, description: tr("Сечение строим по следам, затем определяем его вид по координатам вершин: проверяем длины, параллельность и перпендикулярность сторон. Для доказательства средствами планиметрии выберите «Геометрический», если он доступен.") };
  }
  return spec;
}

export interface SolutionMethodOption extends SolutionMethodSpec {
  available: boolean;
  reason?: string;
}

export function getMethodOptions(kind: TaskKind, input: SolveInput): SolutionMethodOption[] {
  const bodyFormulas = usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET);
  return METHODS.map(({ method }) => {
    const spec = getSolutionMethodSpec(method, kind, bodyFormulas);
    const result = solve(kind, { ...input, method, scale: null });
    return { ...spec, available: result.ok, ...(!result.ok ? { reason: result.error } : {}) };
  });
}
