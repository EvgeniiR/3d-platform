import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { pointName } from '../../model/sceneNames';
import { edgeLine, lineNaming } from '../../app/segmentNames';
import {
  practiceEndpoints,
  PRACTICE_FIRST_STEP_REVEALED,
  PRACTICE_SECTION_BUILT,
  PRACTICE_SOLVE,
  PRACTICE_TASKBOOK,
  type PracticeNames,
  type PracticeWait,
} from '../../app/practice';
import type { AppState } from '../../app/store';

/** Teacher-facing copy for the fixed lesson; progress comes from real workspace actions. */
export interface GuidanceCopy {
  title: string;
  instruction: string;
  purpose: string;
  tip?: string;
}
/**
 * What the lesson's own constructions are called on the drawing.
 *
 * They are read from the document rather than written into the sentences: the platform
 * names an auxiliary point itself and renames a line it continues, and a lesson that
 * promised «M» or “segment AM” while the drawing said something else would be teaching
 * the teacher to distrust the drawing.
 */
export type GuidanceNames = PracticeNames;
const NAMES: GuidanceNames = { midpoint: 'M', trace: 'N', cut: tr('отрезок AM'), face: 'AA₁B₁B' };

/** The vertex that completes the cutting plane, spelled as the drawing spells it. */
const SECTION_VERTEX = 'D₁';

export function guidanceCopy(step: number, target: string, first: string | null, names: GuidanceNames = NAMES): GuidanceCopy {
  const cut = `A${names.midpoint}`;
  if (step === 0)
    return target === 'template'
      ? {
          title: tr('Выберите параллелепипед'),
          instruction: tr('В списке «Заготовка» выберите «Прямоугольный параллелепипед».'),
          purpose: tr('Проведём диагональ его боковой грани и рассмотрим её с разных сторон.'),
        }
      : {
          title: tr('Начните с фигуры'),
          instruction: tr('Нажмите «Изменить фигуру» в панели «Построение».'),
          purpose: tr('Здесь можно выбрать многогранник для своей задачи.'),
        };
  if (step === 1 && target !== 'endpoint')
    return {
      title: tr('Проведите диагональ грани'),
      instruction: tr('Включите «Построить отрезок» на панели инструментов слева.'),
      purpose: tr('Затем укажем две вершины прямо на фигуре.'),
    };
  if (step === 1)
    return first
      ? {
          title: tr('Соедините две вершины'),
          instruction: tr('Теперь нажмите {{0}}.', [first === 'A' ? 'B₁' : 'A']),
          purpose: tr('Первый конец отмечен. Получится диагональ AB₁ боковой грани.'),
          tip: tr('Выбрать начало заново — «Отменить отрезок» под чертежом.'),
        }
      : {
          title: tr('Отметьте начало отрезка'),
          instruction: tr('Нажмите выделенную вершину A.'),
          purpose: tr('Короткое нажатие выбирает точку. Чтобы повернуть фигуру, потяните её мышью или одним пальцем.'),
        };
  if (step === 2)
    return {
      title: tr('Диагональ AB₁ проведена'),
      instruction: tr('Нажмите «Выбрать», чтобы закончить построение.'),
      purpose: tr('Оранжевый отрезок соединяет противоположные вершины одной грани.'),
    };

  /*
   * The chapters that build a section. The midpoint of an edge and the cut through it come
   * first; the figure is then laid out flat and folded back with both segments on it; and
   * the construction goes on with the trace of the cutting plane on the plane of the top
   * face and the section itself. Each of the last two is an action over two objects, and
   * both are offered on the object they start from — which is the one thing about this
   * platform a teacher is least likely to discover alone.
   */
  if (step === 3)
    return target === 'midpoint'
      ? {
          title: tr('Ребро BB₁ выбрано'),
          instruction: tr('Нажмите «Добавить середину».'),
          purpose: tr('Точка {{0}} останется серединой ребра, даже если изменить размеры фигуры.', [names.midpoint]),
        }
      : {
          title: tr('Отметьте середину ребра'),
          instruction: tr('Выберите BB₁ на чертеже или по имени.'),
          purpose: tr('Через эту точку пройдёт секущая плоскость. Справа откроются свойства выбранного объекта.'),
        };
  if (step === 4 && target !== 'endpoint')
    return {
      title: tr('Проведите {{0}}', [names.cut]),
      instruction: tr('Снова включите «Построить отрезок».'),
      purpose: tr('Это будет первая сторона будущего сечения.'),
    };
  if (step === 4)
    return first
      ? {
          title: tr('Второй конец отрезка'),
          instruction: tr('Теперь нажмите {{0}}.', [first === 'A' ? names.midpoint : 'A']),
          purpose: tr('Этот отрезок задаст секущую плоскость вместе с вершиной {{0}}.', [SECTION_VERTEX]),
          tip: tr('Выбрать начало заново — «Отменить отрезок» под чертежом.'),
        }
      : {
          title: tr('Отметьте начало отрезка'),
          instruction: tr('Нажмите вершину A.'),
          purpose: tr('Отрезок пойдёт из A в середину {{0}}.', [names.midpoint]),
        };
  if (step === 5)
    return {
      title: tr('Два отрезка проведены'),
      instruction: tr('Нажмите «Разложить» на панели инструментов слева.'),
      purpose: tr('Оба отрезка лежат на гранях и поедут вместе с ними: при развёртывании грани движутся как твёрдые пластинки.'),
    };
  if (step === 6)
    return {
      title: tr('Грани лежат в одной плоскости'),
      instruction: tr('Та же кнопка собирает фигуру обратно — нажмите «Сложить».'),
      purpose: tr('Оба отрезка остались на своих гранях. Сложим коробку и продолжим построение.'),
    };
  if (step === 7) {
    if (target === 'select-tool')
      return {
        title: tr('Вернитесь к выбору'),
        instruction: tr('Нажмите «Выбрать» на панели инструментов слева.'),
        purpose: tr('Дальше объекты нужно выбирать, а не строить.'),
      };
    if (target === 'object')
      return {
        title: tr('Выберите {{0}}', [names.cut]),
        instruction: tr('Выберите {{0}} на чертеже или по имени.', [names.cut]),
        purpose: tr('В свойствах объекта откроется раздел «Точки и проекции». Выберите построение, затем укажите вторую прямую.'),
      };
    if (target === 'intersect-lines')
      return {
        title: tr('Где прямая встречает прямую A₁B₁'),
        instruction: tr('Нажмите «Построить точку пересечения с другой прямой…».'),
        purpose: tr('Целиться пальцем в само пересечение не нужно — достаточно назвать вторую прямую.'),
      };
    return {
      title: tr('Укажите ребро A₁B₁'),
      instruction: tr('Нажмите ребро A₁B₁ на чертеже.'),
      purpose: tr('Прямые {{0}} и A₁B₁ встречаются за фигурой: одно нажатие продолжит обе штриховыми линиями и поставит точку {{1}}.', [
        cut,
        names.trace,
      ]),
      tip: tr('Прервать — «Остановить выбор» под чертежом.'),
    };
  }
  /*
   * The trace line, drawn rather than asserted. The platform builds a section from three
   * points in one press, and a lesson that only said «верхняя сторона лежит на D₁N» would
   * be naming a line the drawing does not have. Here the teacher draws it, sees it cross
   * the edge B₁C₁, and the section then lands on it — which is the move they make at the
   * board and the reason the trace was built at all.
   */
  if (step === 8 && target !== 'endpoint')
    return {
      title: tr('Проведите след на верхней грани'),
      instruction: tr('Снова включите «Построить отрезок».'),
      purpose: tr(
        'Точка {{0}} и вершина {{1}} лежат и в секущей плоскости, и в плоскости верхней грани. Прямая через них — след: по ней секущая плоскость пересекает плоскость верхней грани.',
        [names.trace, SECTION_VERTEX],
      ),
    };
  if (step === 8)
    return first
      ? // `first` is the id of the end already marked, and the vertex's id carries no subscript.
        {
          title: tr('Проведите след'),
          instruction: tr('Теперь нажмите {{0}}.', [first === 'D1' ? names.trace : SECTION_VERTEX]),
          purpose: tr('Там, где след пересечёт ребро B₁C₁, и будет вершина сечения.'),
          tip: tr('Выбрать начало заново — «Отменить отрезок» под чертежом.'),
        }
      : {
          title: tr('Отметьте начало следа'),
          instruction: tr('Нажмите вершину {{0}}.', [SECTION_VERTEX]),
          purpose: tr('След пойдёт из {{0}} в точку {{1}}.', [SECTION_VERTEX, names.trace]),
          tip: tr('Координаты {{0}} площадка знает точно — они в свойствах справа.', [names.trace]),
        };
  if (step === 9) {
    if (target === 'select-tool')
      return {
        title: tr('Вернитесь к выбору'),
        instruction: tr('Нажмите «Выбрать» на панели инструментов слева.'),
        purpose: tr('Сечение строится из свойств выбранного объекта.'),
      };
    if (target === 'object')
      return {
        title: tr('Теперь само сечение'),
        instruction: tr('Выберите {{0}} на чертеже или по имени.', [names.cut]),
        purpose: tr(
          'Одна сторона сечения уже проведена, вторая лежит на следе. Площадке хватит прямой и точки, чтобы достроить остальное.',
        ),
      };
    if (target === 'section-pair')
      return {
        title: tr('Сечение через прямую и точку'),
        instruction: tr('Нажмите «Построить сечение через эту прямую и точку…».'),
        purpose: tr('Прямая и точка вне её задают плоскость — этого хватает для сечения.'),
      };
    return {
      title: tr('Укажите вершину {{0}}', [SECTION_VERTEX]),
      instruction: tr('Нажмите вершину {{0}}.', [SECTION_VERTEX]),
      purpose: tr('Секущая плоскость пройдёт через A, {{0}} и {{1}}.', [names.midpoint, SECTION_VERTEX]),
    };
  }
  if (step === PRACTICE_SECTION_BUILT)
    return {
      title: tr('Сечение {{0}}{{1}} построено', [cut, SECTION_VERTEX]),
      instruction: tr('Откройте «Развёртка» над чертежом.'),
      purpose: tr(
        'Верхняя сторона сечения легла на след — от {{0}} до ребра B₁C₁. На развёрнутых гранях видно, по каким из них прошла секущая плоскость.',
        [SECTION_VERTEX],
      ),
    };
  if (step === 11)
    return {
      title: tr('Сечение на развёртке'),
      instruction: tr('Откройте «Проекция» над чертежом.'),
      purpose: tr('Проекция покажет ту же фигуру на плоскости, перпендикулярной направлению взгляда.'),
      tip: tr('Увеличить чертёж — кнопка «+» над ним.'),
    };
  if (step === 12)
    return {
      title: tr('Выберите направление взгляда'),
      instruction: tr('В списке «относительно» выберите A в группе «Вершины».'),
      purpose: tr('Проекция покажет фигуру со стороны этой вершины.'),
    };
  if (step === 13)
    return {
      title: tr('Проекции A и C₁ совпали'),
      instruction: tr('Теперь выберите в том же списке грань {{0}} — она в группе «Грани».', [names.face]),
      purpose: tr('Обе вершины на линии взгляда — на чертеже это отмечено A(C₁).'),
    };
  if (step === 14)
    return {
      title: tr('Плоский чертёж'),
      instruction: tr('Рассмотрите чертёж, затем — «Фигура».'),
      purpose: tr(
        'Дальние вершины совпали с ближними — A(D), B₁(C₁), диагональ AB₁ стала диагональю прямоугольника. Такой чертёж рисуют в тетради.',
      ),
    };
  if (step === 15)
    return target === 'appearance'
      ? {
          title: tr('Подготовьте вид для объяснения'),
          instruction: tr('Откройте «Вид» над чертежом.'),
          purpose: tr('Здесь можно убрать заливку и сосредоточить внимание на рёбрах.'),
        }
      : {
          title: tr('Покажите только линии'),
          instruction: tr('В разделе «Оформление» нажмите «Каркас».'),
          purpose: tr('Рёбра и ваши построения будут видны без заливки граней.'),
        };
  if (step < PRACTICE_TASKBOOK)
    return target === 'appearance'
      ? {
          title: tr('Верните заливку граней'),
          instruction: tr('Откройте «Вид» и нажмите «По умолчанию».'),
          purpose: tr('Фигура и построения сохраняются при смене оформления.'),
        }
      : {
          title: tr('Каркас включён'),
          instruction: tr('Рассмотрите чертёж, затем нажмите «По умолчанию».'),
          purpose: tr('Вернётся обычный вид с заливкой граней, осями и сеткой.'),
        };
  /*
   * The closing chapter: the problem column's «Разбор решения» opens the walkthrough card, and
   * the steps and the answer are opened there. The exercise arrived from the taskbook with
   * its data filled, so the platform can be asked for the exact solution at once — and the
   * answer stays hidden until the teacher opens it, which is the promise the previous
   * chapter made out loud.
   */
  if (step === PRACTICE_SOLVE)
    return {
      title: tr('Задача на доске'),
      instruction: tr('На вкладке «Задача» нажмите «Разбор решения».'),
      purpose: tr('Площадка посчитает точно, по данным задачи. Ответ скрыт — пока вы не откроете его сами.'),
    };
  if (step === PRACTICE_SOLVE + 1)
    return {
      title: tr('Решение готово'),
      instruction: tr('Нажмите «Показать первый шаг» в карточке разбора.'),
      purpose: tr('Шаги открываются по одному: класс идёт по решению вместе с вами, а не читает его целиком.'),
    };
  if (step === PRACTICE_FIRST_STEP_REVEALED)
    return {
      title: tr('Первый шаг открыт'),
      instruction: tr('Нажмите «Показать ответ».'),
      purpose: tr('До этого ответ был скрыт. Остальные шаги — «Следующий шаг», ответ — «Показать ответ»: порядок выбираете вы.'),
    };
  if (target === 'library')
    return {
      title: tr('Откройте задачник'),
      instruction: tr('Нажмите «Библиотека» вверху.'),
      purpose: tr('Она откроется на «Задачнике»: по готовой задаче площадки можно вести урок, не строя чертёж заново.'),
    };
  if (target === 'library-open')
    return {
      title: tr('Перенесите задачу на доску'),
      instruction: tr('Нажмите «Открыть копию».'),
      purpose: tr(
        'На доску ляжет ваша независимая копия: фигура, условие и данные задачи. Ответ останется скрытым, пока вы не раскроете его сами.',
      ),
      tip: tr('Если на доске уже есть ваша работа, площадка спросит перед заменой: прежняя останется в разделе «Недавние замены».'),
    };
  return {
    title: tr('Выберите готовую задачу'),
    instruction: tr('Нажмите любую карточку в списке «Готовые задачи».'),
    purpose: tr('Откроется условие — по нему видно, подходит ли задача для урока.'),
    tip: tr('Сузить список помогают поиск и отбор по типу задачи, фигуре, способу решения и уровню.'),
  };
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
    return tr('Сейчас нужна выделенная кнопка: нажатия по чертежу ничего не строят.');
  }
  const name = (id: string) => displayName(pointName(state.scene, id));
  if (wait.kind === 'line') {
    // The object is called what the rest of the interface calls it: a drawn line is an
    // «отрезок», a line of the polyhedron is a «ребро», and the lesson may not invent a
    // third word for the thing it is pointing at.
    const drawn = state.scene.segments.find(
      (segment) => (segment.a === wait.a && segment.b === wait.b) || (segment.a === wait.b && segment.b === wait.a),
    );
    const { noun, name } = lineNaming(state.scene, drawn ?? edgeLine([wait.a, wait.b]));
    return tr('Это другой объект. Нажмите {{0}} {{1}} на чертеже.', [noun.it, name]);
  }
  if (wait.role !== 'endpoint') {
    const point = state.scene.points.find((candidate) => candidate.id === wait.id);
    return tr('Это другой объект. Нажмите {{0}} {{1}} на чертеже.', [
      point?.role === 'vertex' ? tr('вершину') : tr('точку'),
      name(wait.id),
    ]);
  }
  if (state.pendingSegmentStart) {
    return tr('Нажмите {{0}} — второй конец отрезка. Начало можно сбросить кнопкой «Отменить отрезок».', [name(wait.id)]);
  }
  const ends = practiceEndpoints(state, step);
  return ends
    ? tr('Для этого отрезка выберите {{0}} или {{1}}. Другие нажатия не создают построений.', [name(ends[0]), name(ends[1])])
    : null;
}
