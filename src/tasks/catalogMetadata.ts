import { tr } from '../i18n/messages';
import { getSolutionMethodSpec } from '../solve/methods';
import { taskTarget, usesBodyFormulas } from '../solve/types';
import type { SolutionMethod, TaskKind } from '../solve/types';
import type { LibraryTask } from './library';

export type LibraryMethodFilter = SolutionMethod | 'formula';
export type LibraryLevel = NonNullable<LibraryTask['level']>;
export type LibraryFigure =
  | 'cube'
  | 'box'
  | 'parallelepiped'
  | 'triangular-prism'
  | 'polygonal-prism'
  | 'general-prism'
  | 'trapezoid-prism'
  | 'triangular-pyramid'
  | 'polygonal-pyramid'
  | 'parallelogram-pyramid'
  | 'tetrahedron'
  | 'general-tetrahedron'
  | 'octahedron'
  | 'coordinates'
  | 'round';
export type LibraryCollection = NonNullable<LibraryTask['collection']>;
export const LIBRARY_LEVELS: { id: LibraryLevel; label: string }[] = [
  { id: 'foundation', label: tr('Основы') },
  { id: 'standard', label: tr('Практика') },
  { id: 'exam', label: tr('Повышенный уровень') },
];
/**
 * The taskbook's collections, in the order the collection filter shows them. A task without a stored
 * `collection` belongs to `core` (D-021: the document holds a code, not a language-bound
 * label — the label is chosen here, at display time).
 */
export const LIBRARY_COLLECTIONS: { id: LibraryCollection; label: string; subtitle?: string; isNew?: boolean }[] = [
  { id: 'core', label: tr('Основной сборник') },
  { id: 'supplement-1', label: tr('Дополнение 1'), subtitle: tr('Параллельность в пространстве'), isNew: true },
];
export const LIBRARY_METHODS: { id: LibraryMethodFilter; label: string }[] = [
  ...(['synthetic', 'traces', 'volume', 'coordinate'] as const).map((id) => ({ id, label: getSolutionMethodSpec(id).label })),
  { id: 'formula', label: getSolutionMethodSpec('coordinate', 'solid-volume', true).label },
];
export const LIBRARY_FIGURES: { id: LibraryFigure; label: string }[] = [
  { id: 'cube', label: tr('Куб') },
  { id: 'box', label: tr('Прямоугольный параллелепипед') },
  { id: 'parallelepiped', label: tr('Параллелепипед') },
  { id: 'triangular-prism', label: tr('Правильная треугольная призма') },
  { id: 'polygonal-prism', label: tr('Другие правильные призмы') },
  { id: 'general-prism', label: tr('Произвольная треугольная призма') },
  { id: 'trapezoid-prism', label: tr('Прямая призма с равнобедренной трапецией в основании') },
  { id: 'triangular-pyramid', label: tr('Правильная треугольная пирамида') },
  { id: 'polygonal-pyramid', label: tr('Другие правильные пирамиды') },
  { id: 'parallelogram-pyramid', label: tr('Пирамида с параллелограммом в основании') },
  { id: 'tetrahedron', label: tr('Правильный тетраэдр') },
  { id: 'general-tetrahedron', label: tr('Произвольный тетраэдр') },
  { id: 'octahedron', label: tr('Октаэдр') },
  { id: 'coordinates', label: tr('Многогранник по координатам') },
  { id: 'round', label: tr('Круглые тела') },
];
/**
 * The filter family a task belongs to. Every template is listed on purpose: an id this
 * switch does not know must fail to compile or be caught by the test that enumerates
 * `TEMPLATES`, never be filed silently as a round body.
 */
export function libraryFigure(task: LibraryTask): LibraryFigure {
  if (task.vertices) return 'coordinates';
  switch (task.template.id) {
    case 'cube':
    case 'box':
    case 'tetrahedron':
    case 'octahedron':
    case 'parallelepiped':
    case 'general-prism':
    case 'trapezoid-prism':
    case 'parallelogram-pyramid':
      return task.template.id;
    case 'general-triangular-pyramid':
    case 'general-tetrahedron':
      return 'general-tetrahedron';
    case 'prism':
      return task.template.params.n === '3' ? 'triangular-prism' : 'polygonal-prism';
    case 'pyramid':
      return task.template.params.n === '3' ? 'triangular-pyramid' : 'polygonal-pyramid';
    case 'frustum-pyramid':
      return 'polygonal-pyramid';
    case 'empty':
    case 'coordinate-system':
      return 'coordinates';
    case 'cylinder':
    case 'cone':
    case 'frustum-cone':
    case 'sphere':
      return 'round';
    default:
      throw new Error(`Unknown template «${task.template.id}» has no task-book figure family`);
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
function libraryUsesBodyFormulas(task: LibraryTask): boolean {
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
export function libraryCollection(task: LibraryTask): LibraryCollection {
  return task.collection ?? 'core';
}
export function libraryCollectionLabel(task: LibraryTask): string {
  return LIBRARY_COLLECTIONS.find((collection) => collection.id === libraryCollection(task))!.label;
}
/**
 * Collections that actually hold one of the given tasks, in table order. A collection
 * with nothing in it is not a destination — `supplement-1` stays off the rail until its
 * first task lands, and this is why the check is against the tasks themselves rather than
 * a hand-kept flag: the two cannot drift apart.
 *
 * Takes the task list as a parameter, rather than reading the global `LIBRARY`, so a test
 * can ask the question against a synthetic list — the only way to exercise the non-empty
 * case for a collection the shipped catalogue does not yet fill.
 */
export function libraryCollectionsPresent(tasks: readonly LibraryTask[]): typeof LIBRARY_COLLECTIONS {
  const present = new Set(tasks.map(libraryCollection));
  return LIBRARY_COLLECTIONS.filter((collection) => present.has(collection.id));
}
export interface LibraryFilters {
  kind?: TaskKind | '';
  figure?: LibraryFigure | '';
  method?: LibraryMethodFilter | '';
  level?: LibraryLevel | '';
  collection?: LibraryCollection | '';
}
export function matchesLibraryFilters(task: LibraryTask, filters: LibraryFilters): boolean {
  return (
    (!filters.kind || task.kind === filters.kind) &&
    (!filters.figure || libraryFigure(task) === filters.figure) &&
    (!filters.method || libraryMatchesMethod(task, filters.method)) &&
    (!filters.level || libraryLevel(task) === filters.level) &&
    (!filters.collection || libraryCollection(task) === filters.collection)
  );
}
