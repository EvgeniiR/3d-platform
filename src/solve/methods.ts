/** One registry serves authoring, presentation, and the task book. */
import { solve, type SolveInput } from './solvers';
import type { SolutionMethod, TaskKind } from './types';

export interface SolutionMethodSpec {
  method: SolutionMethod;
  label: string;
  description: string;
}

const METHODS: SolutionMethodSpec[] = [
  { method: 'synthetic', label: 'Геометрический', description: 'Планиметрия: теоремы Пифагора, косинусов и Герона, подобие и перпендикуляры.' },
  { method: 'volume', label: 'Метод объёмов', description: 'Вычисляем объём с помощью известного основания и высоты, затем меняем основание.' },
  { method: 'coordinate', label: 'Координатно-векторный', description: 'Координаты точек, направляющие векторы и нормали плоскостей.' },
];

export function getSolutionMethodSpec(method: SolutionMethod, kind?: TaskKind, roundSection = false): SolutionMethodSpec {
  // The legacy coordinate code also owns exact round-solid formula solvers. Its stored
  // identity stays compatible, while a teacher sees the argument that is actually used.
  if (method === 'coordinate' && (kind === 'solid-volume' || kind === 'solid-surface-area' || (kind === 'section' && roundSection))) {
    return { method, label: 'По формулам тела', description: 'Используем размеры тела и школьные формулы объёма, площади поверхности или сечения.' };
  }
  return METHODS.find((candidate) => candidate.method === method) ?? METHODS[2];
}

export interface SolutionMethodOption extends SolutionMethodSpec {
  available: boolean;
  reason?: string;
}

export function getMethodOptions(kind: TaskKind, input: SolveInput): SolutionMethodOption[] {
  const roundSection = kind === 'section' && input.targets?.section !== undefined && input.targets.section !== 'figure';
  return METHODS.map(({ method }) => {
    const spec = getSolutionMethodSpec(method, kind, roundSection);
    const result = solve(kind, { ...input, method, scale: null });
    return { ...spec, available: result.ok, ...(!result.ok ? { reason: result.error } : {}) };
  });
}
