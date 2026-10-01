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
  { method: 'synthetic', label: 'Геометрический', description: 'Планиметрия: теоремы Пифагора, косинусов и Герона, подобие, перпендикуляры и параллельное проектирование.' },
  { method: 'traces', label: 'Метод следов', description: 'Строим сечение: след секущей плоскости на грани, продолжение ребра до следа или след, параллельный известной прямой, — и так до замыкания.' },
  { method: 'volume', label: 'Метод объёмов', description: 'Вычисляем объём с помощью известного основания и высоты, затем меняем основание.' },
  { method: 'coordinate', label: 'Координатно-векторный', description: 'Координаты точек, направляющие векторы и нормали плоскостей.' },
];

/**
 * The name and explanation of a method, for this task.
 *
 * `bodyFormulas` says the task's chosen object is a round body, which is a property of
 * the filled field and not of the task kind: «Объём тела» over a pyramid is an ordinary
 * coordinate argument, over a cone it is the cone's own formula. The caller resolves the
 * field (`usesBodyFormulas`) and passes the answer.
 */
export function getSolutionMethodSpec(method: SolutionMethod, kind?: TaskKind, bodyFormulas = false): SolutionMethodSpec {
  // The legacy coordinate code also owns exact round-solid formula solvers. Its stored
  // identity stays compatible, while a teacher sees the argument that is actually used.
  if (method === 'coordinate' && kind !== undefined && bodyFormulas) {
    return { method, label: 'По формулам тела', description: 'Используем размеры тела и школьные формулы объёма, площади поверхности или сечения.' };
  }
  return METHODS.find((candidate) => candidate.method === method) ?? METHODS.find((candidate) => candidate.method === 'coordinate')!;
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
