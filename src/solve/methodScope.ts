import { tr } from '../i18n/messages';
import { KIND_METHODS, otherMethodsTail, retargetable, whenOffered } from './methodSupport';
import { isPolyhedronId, usesBodyFormulas, FIGURE_TARGET, type SolveInput, type TaskKind } from './types';

/**
 * The one gate of what a method can answer at all, asked in `solve` before any method runs.
 *
 * `KIND_METHODS` says which arguments a kind has; a method outside it, and a round body wearing a
 * task of polyhedra, are refused here, each method in its own sentence that names what it does and
 * where the teacher goes instead (D-069). Whether a configuration inside the scope is answerable
 * stays with the method.
 */

/** The kinds whose answer is a volume or an area, which the volume method does not find: it finds distances. */
const VOLUME_OR_AREA_KINDS: ReadonlySet<TaskKind> = new Set<TaskKind>([
  'solid-volume',
  'tetrahedron-volume',
  'solid-surface-area',
  'triangle-area',
  'polyhedron-kind',
]);

const isConstruction = (kind: TaskKind): boolean =>
  kind === 'construct-section' ||
  kind === 'construct-parallel-sections' ||
  kind === 'construct-parallel-line' ||
  kind === 'construct-projection';

/** The refusal of the geometric or the volume argument, or `null` when the kind and the body are in its scope. */
function schoolScope(kind: TaskKind, input: SolveInput, method: 'synthetic' | 'volume'): string | null {
  const inScope = KIND_METHODS[kind].includes(method);
  if (!inScope && kind === 'plane-equation')
    return tr('Уравнение плоскости записывается в системе координат.') + ' ' + otherMethodsTail(kind, method);
  if (!inScope && isConstruction(kind))
    return (
      whenOffered(
        kind,
        'traces',
        tr('Эту задачу на построение решает метод следов: он проводит след плоскости на каждой грани по шагам. '),
      ) + otherMethodsTail(kind, 'synthetic')
    );
  // The volume argument answers two kinds of distance only; a polyhedron on points is argued on its figure.
  if (!inScope && method === 'volume') {
    const target = input.targets?.[kind];
    if (kind === 'polyhedron-kind') return tr('Вид многогранника метод объёмов не определяет. ') + otherMethodsTail(kind, method);
    if ((kind === 'solid-volume' || kind === 'solid-surface-area') && target !== undefined && isPolyhedronId(target))
      return (
        tr('Объём и площадь поверхности многогранника на выбранных точках метод объёмов не находит. ') + otherMethodsTail(kind, method)
      );
  }
  /*
   * A round body wears the same task kind and is answered by its own formula: there is nothing for a
   * school proof to add, and saying so is not the polyhedron's limit. The gate covers every kind
   * `usesBodyFormulas` names, section included, and stands before proof preparation, which would
   * otherwise refuse a cylinder for having no cube, box or prism in it.
   */
  if (usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET))
    return kind === 'section'
      ? tr(
          'Площадь сечения круглого тела находится по формулам самого тела, и это решение показывает способ «По формулам тела». Построение сечения по шагам геометрический метод ведёт только для многогранников.',
        )
      : tr(
          'Для круглого тела школьный путь — формула его объёма или площади поверхности через размеры тела. Она показана в способе «По формулам тела».',
        );
  if (kind === 'solid-surface-area' && input.solidMeasure?.surface === 'lateral')
    return (
      tr('Площадь боковой поверхности этого многогранника вычисляется по площадям его боковых граней. ') + otherMethodsTail(kind, method)
    );
  if (!inScope && method === 'volume')
    return (
      (VOLUME_OR_AREA_KINDS.has(kind)
        ? tr('Метод объёмов находит расстояние, приравнивая два выражения одного объёма; сам объём или площадь здесь находят по формуле. ')
        : tr(
            'Метод объёмов находит расстояние до плоскости, расстояние между скрещивающимися прямыми и угол прямой с плоскостью: одно значение объёма записывают через две разные высоты. ',
          )) + otherMethodsTail(kind, 'volume')
    );
  return null;
}

/** The refusal of the trace method, or `null`. */
function tracesScope(kind: TaskKind, input: SolveInput): string | null {
  if (!KIND_METHODS[kind].includes('traces'))
    // The tail names only the methods that answer these data (`otherMethodsTail`), so the refusal never sends the teacher to a dead end.
    return tr('Метод следов строит сечение многогранника плоскостью. {{0}}', [otherMethodsTail(kind, 'traces')]);
  if (usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET))
    return tr(
      'Метод следов строит сечение многогранника по его граням, а у круглого тела граней нет: его сечение находится по формулам самого тела. Выберите доступный метод в списке.',
    );
  return null;
}

/** Why the method of `input` cannot answer this task at all, in the words the reader sees; `null` when it can be asked. */
export function scopeRefusal(kind: TaskKind, input: SolveInput): string | null {
  const method = input.method ?? 'coordinate';
  const plane = input.planes?.plane;
  if (method !== 'coordinate' && plane && typeof plane !== 'string' && plane.form === 'perpendicular-line')
    return tr('Для плоскости, заданной точкой и нормалью, выберите координатно-векторный метод.');
  if (method === 'traces') return tracesScope(kind, input);
  if (method === 'coordinate')
    return KIND_METHODS[kind].includes(method)
      ? null
      : tr('Для доказательств перпендикулярности координатно-векторный метод пока недоступен.') + ' ' + otherMethodsTail(kind, method);
  const refusal = schoolScope(kind, input, method);
  return refusal === null ? null : retargetable(refusal, kind, method);
}
