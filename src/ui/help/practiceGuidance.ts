import { displayName } from '../../math/format';
import { pointName } from '../../model/scene';
import { edgeLine, lineNaming } from '../../app/segmentNames';
import { practiceEndpoints, PRACTICE_SOLVE, PRACTICE_TASKBOOK, type PracticeNames, type PracticeWait } from '../../app/practice';
import type { AppState } from '../../app/store';

/** Teacher-facing copy for the fixed lesson; progress comes from real workspace actions. */
export interface GuidanceCopy {
  title: string; instruction: string; purpose: string; tip?: string;
}
/**
 * What the lesson's own constructions are called on the drawing.
 *
 * They are read from the document rather than written into the sentences: the platform
 * names an auxiliary point itself and renames a line it continues, and a lesson that
 * promised «M» or «отрезок AM» while the drawing said something else would be teaching
 * the teacher to distrust the drawing.
 */
export type GuidanceNames = PracticeNames;
const NAMES: GuidanceNames = { midpoint: 'M', trace: 'N', cut: 'отрезок AM', face: 'AA₁B₁B' };

/** The vertex that completes the cutting plane, spelled as the drawing spells it. */
const SECTION_VERTEX = 'D₁';

export function guidanceCopy(step: number, target: string, first: string | null, names: GuidanceNames = NAMES): GuidanceCopy {
  const cut = `A${names.midpoint}`;
  if (step === 0) return target === 'template'
    ? { title: 'Выберите параллелепипед', instruction: 'В списке «Заготовка» выберите «Прямоугольный параллелепипед».', purpose: 'Проведём диагональ его боковой грани и рассмотрим её с разных сторон.' }
    : { title: 'Начните с фигуры', instruction: 'Нажмите «Изменить» в панели «Построение».', purpose: 'Здесь можно выбрать многогранник для своей задачи.' };
  if (step === 1 && target !== 'endpoint') return { title: 'Проведите диагональ грани', instruction: 'Включите «Построить отрезок» слева от чертежа.', purpose: 'Затем укажем две вершины прямо на фигуре.' };
  if (step === 1) return first
    ? { title: 'Соедините две вершины', instruction: `Теперь нажмите ${first === 'A' ? 'B₁' : 'A'}.`, purpose: 'Первый конец отмечен. Получится диагональ AB₁ боковой грани.', tip: 'Выбрать начало заново — «Отменить отрезок» под чертежом.' }
    : { title: 'Отметьте начало отрезка', instruction: 'Нажмите выделенную вершину A.', purpose: 'Короткое нажатие выбирает точку. Чтобы повернуть фигуру, потяните её мышью или одним пальцем.' };
  if (step === 2) return { title: 'Диагональ AB₁ проведена', instruction: 'Нажмите «Выбрать», чтобы закончить построение.', purpose: 'Оранжевый отрезок соединяет противоположные вершины одной грани.' };

  /*
   * The chapter that builds a section. Four milestones and one school construction: the
   * midpoint of an edge, the cut through it, the trace of the cutting plane on the plane
   * of the top face, and the section itself. Each of the last two is an action over two
   * objects, and both are offered on the object they start from — which is the one thing
   * about this platform a teacher is least likely to discover alone.
   */
  if (step === 3) return target === 'midpoint'
    ? { title: 'Ребро BB₁ выбрано', instruction: 'Нажмите «Добавить середину».', purpose: `Точка ${names.midpoint} останется серединой ребра, даже если изменить размеры фигуры.` }
    : { title: 'Отметьте середину ребра', instruction: 'Нажмите выделенное ребро BB₁ на чертеже.', purpose: 'Через эту точку пройдёт секущая плоскость. Слева откроются свойства выбранного объекта.' };
  if (step === 4 && target !== 'endpoint') return { title: `Проведите ${names.cut}`, instruction: 'Снова включите «Построить отрезок».', purpose: 'Это будет первая сторона будущего сечения.' };
  if (step === 4) return first
    ? { title: 'Второй конец отрезка', instruction: `Теперь нажмите ${first === 'A' ? names.midpoint : 'A'}.`, purpose: `Этот отрезок задаст секущую плоскость вместе с вершиной ${SECTION_VERTEX}.`, tip: 'Выбрать начало заново — «Отменить отрезок» под чертежом.' }
    : { title: 'Отметьте начало отрезка', instruction: 'Нажмите вершину A.', purpose: `Отрезок пойдёт из A в середину ${names.midpoint}.` };
  if (step === 5) {
    if (target === 'select-tool') return { title: 'Вернитесь к выбору', instruction: 'Нажмите «Выбрать» слева от чертежа.', purpose: 'Дальше объекты нужно выбирать, а не строить.' };
    if (target === 'object') return { title: `Выберите ${names.cut}`, instruction: `Нажмите ${names.cut} на чертеже.`, purpose: 'В свойствах объекта есть раздел «С другими объектами»: это действия, которым нужен второй объект.' };
    if (target === 'intersect-lines') return { title: 'Где прямая встречает ребро', instruction: 'Нажмите «Построить точку пересечения с другой прямой…».', purpose: 'Целиться пальцем в само пересечение не нужно — достаточно назвать вторую прямую.' };
    return { title: 'Укажите ребро A₁B₁', instruction: 'Нажмите ребро A₁B₁ на чертеже.', purpose: `Прямые ${cut} и A₁B₁ встречаются за фигурой: одно нажатие продолжит обе пунктиром и поставит точку ${names.trace}.`, tip: 'Прервать — «Остановить выбор» под чертежом.' };
  }
  /*
   * The trace line, drawn rather than asserted. The platform builds a section from three
   * points in one press, and a lesson that only said «верхняя сторона лежит на D₁N» would
   * be naming a line the drawing does not have. Here the teacher draws it, sees it cross
   * the edge B₁C₁, and the section then lands on it — which is the move they make at the
   * board and the reason the trace was built at all.
   */
  if (step === 6 && target !== 'endpoint') return { title: 'Проведите след на верхней грани', instruction: 'Снова включите «Построить отрезок».', purpose: `Точка ${names.trace} и вершина ${SECTION_VERTEX} лежат и в секущей плоскости, и в плоскости верхней грани. Прямая через них — след: по нему плоскость пересекает верхнюю грань.` };
  if (step === 6) return first
    // `first` is the id of the end already marked, and the vertex's id carries no subscript.
    ? { title: 'Проведите след', instruction: `Теперь нажмите ${first === 'D1' ? names.trace : SECTION_VERTEX}.`, purpose: 'Там, где след пересечёт ребро B₁C₁, и будет вершина сечения.', tip: 'Выбрать начало заново — «Отменить отрезок» под чертежом.' }
    : { title: 'Отметьте начало следа', instruction: `Нажмите вершину ${SECTION_VERTEX}.`, purpose: `След пойдёт из ${SECTION_VERTEX} в точку ${names.trace}.`, tip: `Координаты ${names.trace} площадка знает точно — они в свойствах слева.` };
  if (step === 7) {
    if (target === 'select-tool') return { title: 'Вернитесь к выбору', instruction: 'Нажмите «Выбрать» слева от чертежа.', purpose: 'Сечение строится над выбранным объектом.' };
    if (target === 'object') return { title: 'Теперь само сечение', instruction: `Снова нажмите ${names.cut}.`, purpose: 'Одна сторона сечения уже проведена, вторая лежит на следе. Площадке хватит прямой и точки, чтобы достроить остальное.' };
    if (target === 'section-pair') return { title: 'Сечение через прямую и точку', instruction: 'Нажмите «Построить сечение через эту прямую и точку…».', purpose: 'Прямая и точка вне её задают плоскость — этого хватает для сечения.' };
    return { title: `Укажите вершину ${SECTION_VERTEX}`, instruction: `Нажмите вершину ${SECTION_VERTEX}.`, purpose: `Секущая плоскость пройдёт через A, ${names.midpoint} и ${SECTION_VERTEX}.` };
  }
  if (step === 8) return { title: `Сечение ${cut}${SECTION_VERTEX} построено`, instruction: 'Нажмите «Разложить» слева от чертежа.', purpose: `Верхняя сторона сечения легла на проведённый след — от ${SECTION_VERTEX} до ребра B₁C₁, которое он пересекает. А теперь посмотрим на ту же фигуру иначе.` };
  if (step === 9) return { title: 'Фигура раскладывается', instruction: 'Та же кнопка собирает её обратно — нажмите «Сложить».', purpose: 'Грани разошлись на плоскость вместе со сторонами сечения: видно, по каким из них прошёл разрез.' };
  if (step === 10) return { title: 'Фигура снова собрана', instruction: 'Откройте «Развёртка» над чертежом.', purpose: 'То же самое, но неподвижным чертежом, который можно показать классу.' };
  if (step === 11) return { title: 'Разрез на развёртке', instruction: 'Откройте «Проекция» над чертежом.', purpose: 'На развёрнутых гранях видны стороны сечения — по каким граням прошла секущая плоскость.', tip: 'Увеличить чертёж — кнопка «+» над ним.' };
  if (step === 12) return { title: 'Выберите направление взгляда', instruction: 'В списке «относительно» выберите A в группе «Вершины».', purpose: 'Проекция покажет фигуру со стороны этой вершины.' };
  if (step === 13) return { title: 'Проекции A и C₁ совпали', instruction: `Теперь выберите в том же списке грань ${names.face} — она в группе «Грани».`, purpose: 'Обе вершины на линии взгляда — на чертеже это отмечено A(C₁).' };
  if (step === 14) return { title: 'Плоский чертёж', instruction: 'Рассмотрите чертёж, затем — «Фигура».', purpose: 'Дальние вершины совпали с ближними — A(D), B₁(C₁), диагональ AB₁ стала диагональю прямоугольника. Такой чертёж рисуют в тетради.' };
  if (step === 15) return target === 'appearance'
    ? { title: 'Подготовьте вид для объяснения', instruction: 'Откройте «Оформление» под чертежом.', purpose: 'Здесь можно убрать заливку и сосредоточить внимание на рёбрах.' }
    : { title: 'Покажите только линии', instruction: 'В разделе «Быстрый вид» нажмите «Каркас».', purpose: 'Рёбра и ваши построения будут видны без заливки граней.' };
  if (step < PRACTICE_TASKBOOK) return target === 'appearance'
    ? { title: 'Верните заливку граней', instruction: 'Откройте «Оформление» и нажмите «По умолчанию».', purpose: 'Фигура и построения сохраняются при смене оформления.' }
    : { title: 'Каркас включён', instruction: 'Рассмотрите чертёж, затем нажмите «По умолчанию».', purpose: 'Вернётся обычный вид с заливкой граней, осями и сеткой.' };
  /*
   * The closing chapter, in the task's own column. The exercise arrived from the taskbook
   * with its data filled, so the platform can be asked for the exact solution at once —
   * and the answer stays hidden until the teacher opens it, which is the promise the
   * previous chapter made out loud.
   */
  if (step === PRACTICE_SOLVE) return { title: 'Задача на доске', instruction: 'Нажмите «Решить» в колонке «Задача и решение».', purpose: 'Площадка посчитает точно, по данным задачи. Ответ появится скрытым — пока вы не откроете его сами.' };
  if (step === PRACTICE_SOLVE + 1) return { title: 'Решение готово', instruction: 'Нажмите «Показать первый шаг».', purpose: 'Шаги открываются по одному: класс идёт по решению вместе с вами, а не читает его целиком.' };
  if (step === PRACTICE_SOLVE + 2) return { title: 'Первый шаг открыт', instruction: 'Нажмите «Показать ответ».', purpose: 'До этого ответ был скрыт. Остальные шаги открывает кнопка «Следующий шаг».' };
  if (target === 'library') return { title: 'Откройте задачник', instruction: 'Нажмите «Библиотека» вверху.', purpose: 'Она откроется на «Задачнике»: по готовой задаче площадки можно вести урок, не строя чертёж заново.' };
  if (target === 'library-open') return { title: 'Перенесите задачу на доску', instruction: 'Нажмите «Открыть задачу».', purpose: 'На доску ляжет ваша независимая копия: фигура, условие и данные задачи. Ответ останется скрытым, пока вы не раскроете его сами.', tip: 'Если на доске уже есть ваша работа, площадка спросит перед заменой: прежняя останется в разделе «Восстановление».' };
  return { title: 'Выберите готовую задачу', instruction: 'Нажмите любую карточку в списке «Готовые задачи».', purpose: 'Откроется условие — по нему видно, подходит ли задача для урока.', tip: 'Сузить список помогают поиск и отбор по типу задачи, фигуре, способу решения и уровню.' };
}

/**
 * What a press the step cannot take is answered with.
 *
 * A slip of the finger is the ordinary case at a board, so the answer names what is
 * wanted instead of scolding: nothing was built, nothing was lost, and the sentence says
 * which object the lesson is waiting for. It is said in the same card that carries the
 * instruction, and it goes away by itself as soon as the step moves on.
 */
export function guidanceMiss(state: AppState, step: number, wait: PracticeWait | null): string | null {
  if (!wait || wait.kind === 'tool' || wait.kind === 'action') {
    return 'Сейчас отвечает выделенная кнопка: нажатия по чертежу ничего не строят.';
  }
  const name = (id: string) => displayName(pointName(state.scene, id));
  if (wait.kind === 'line') {
    // The object is called what the rest of the interface calls it: a drawn line is an
    // «отрезок», a line of the polyhedron is a «ребро», and the lesson may not invent a
    // third word for the thing it is pointing at.
    const drawn = state.scene.segments.find((segment) =>
      (segment.a === wait.a && segment.b === wait.b) || (segment.a === wait.b && segment.b === wait.a));
    const { noun, name } = lineNaming(state.scene, drawn ?? edgeLine([wait.a, wait.b]));
    return `Это другой объект. Нажмите ${noun.it} ${name} на чертеже.`;
  }
  if (wait.role !== 'endpoint') {
    const point = state.scene.points.find((candidate) => candidate.id === wait.id);
    return `Это другой объект. Нажмите ${point?.role === 'vertex' ? 'вершину' : 'точку'} ${name(wait.id)} на чертеже.`;
  }
  if (state.pendingSegmentStart) {
    return `Нажмите ${name(wait.id)} — второй конец отрезка. Начало можно сбросить кнопкой «Отменить отрезок».`;
  }
  const ends = practiceEndpoints(state, step);
  return ends
    ? `Для этого отрезка выберите ${name(ends[0])} или ${name(ends[1])}. Другие нажатия не создают построений.`
    : null;
}
