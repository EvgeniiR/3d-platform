import { getSolutionMethodSpec } from '../solve/methods';
import { taskTarget, usesBodyFormulas } from '../solve/types';
import type { SolutionMethod, TaskKind } from '../solve/types';
import type { LibraryTask } from './library';

export type LibraryMethodFilter = SolutionMethod | 'formula';
export type LibraryLevel = NonNullable<LibraryTask['level']>;
export type LibraryFigure = 'cube' | 'box' | 'triangular-prism' | 'polygonal-prism' | 'triangular-pyramid' | 'polygonal-pyramid' | 'tetrahedron' | 'octahedron' | 'round';
export const LIBRARY_LEVELS: { id: LibraryLevel; label: string }[] = [
  { id: 'foundation', label: 'Основы' },
  { id: 'standard', label: 'Практика' },
  { id: 'exam', label: 'Повышенный уровень' },
];
export const LIBRARY_METHODS: { id: LibraryMethodFilter; label: string }[] = [
  ...(['synthetic', 'traces', 'volume', 'coordinate'] as const).map((id) => ({ id, label: getSolutionMethodSpec(id).label })),
  { id: 'formula', label: getSolutionMethodSpec('coordinate', 'solid-volume', true).label },
];
export const LIBRARY_FIGURES: { id: LibraryFigure; label: string }[] = [
  { id: 'cube', label: 'Куб' },
  { id: 'box', label: 'Прямоугольный параллелепипед' },
  { id: 'triangular-prism', label: 'Треугольная призма' },
  { id: 'polygonal-prism', label: 'Другие правильные призмы' },
  { id: 'triangular-pyramid', label: 'Треугольная пирамида' },
  { id: 'polygonal-pyramid', label: 'Другие правильные пирамиды' },
  { id: 'tetrahedron', label: 'Правильный тетраэдр' },
  { id: 'octahedron', label: 'Октаэдр' },
  { id: 'round', label: 'Круглые тела' },
];
export function libraryFigure(task: LibraryTask): LibraryFigure {
  switch (task.template.id) {
    case 'cube': case 'box': case 'tetrahedron': case 'octahedron': return task.template.id;
    case 'prism': return task.template.params.n === '3' ? 'triangular-prism' : 'polygonal-prism';
    case 'pyramid': return task.template.params.n === '3' ? 'triangular-pyramid' : 'polygonal-pyramid';
    default: return 'round';
  }
}
export function libraryMethods(task: LibraryTask): readonly SolutionMethod[] {
  return task.methods ?? ['coordinate'];
}
/**
 * The exercise is answered by a round body's own formula.
 *
 * Read from the task's own field rather than from its kind: «Объём тела» and «Площадь
 * полной поверхности» now also measure a polyhedron, and those exercises belong with the
 * coordinate arguments, not with the body formulas.
 */
export function libraryUsesBodyFormulas(task: LibraryTask): boolean {
  return usesBodyFormulas(task.kind, taskTarget(task.kind, task.slots));
}
export function libraryMethodLabel(task: LibraryTask, method: SolutionMethod): string {
  return getSolutionMethodSpec(method, task.kind, libraryUsesBodyFormulas(task)).label;
}
export function libraryMethodCode(filter: LibraryMethodFilter): SolutionMethod {
  return filter === 'formula' ? 'coordinate' : filter;
}
export function libraryMatchesMethod(task: LibraryTask, filter: LibraryMethodFilter): boolean {
  if (filter === 'formula') return libraryUsesBodyFormulas(task);
  if (filter === 'coordinate' && libraryUsesBodyFormulas(task)) return false;
  return libraryMethods(task).includes(filter);
}
export function libraryLevel(task: LibraryTask): LibraryLevel {
  return task.level ?? (libraryUsesBodyFormulas(task) ? 'foundation' : 'standard');
}
export function libraryLevelLabel(task: LibraryTask): string {
  return LIBRARY_LEVELS.find((level) => level.id === libraryLevel(task))!.label;
}
export interface LibraryFilters {
  kind?: TaskKind | '';
  figure?: LibraryFigure | '';
  method?: LibraryMethodFilter | '';
  level?: LibraryLevel | '';
}
export function matchesLibraryFilters(task: LibraryTask, filters: LibraryFilters): boolean {
  return (!filters.kind || task.kind === filters.kind)
    && (!filters.figure || libraryFigure(task) === filters.figure)
    && (!filters.method || libraryMatchesMethod(task, filters.method))
    && (!filters.level || libraryLevel(task) === filters.level);
}
