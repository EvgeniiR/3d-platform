/** Задачник и краткая справка. */

import { type ReactNode, useEffect } from 'react';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { TASK_GROUPS, getTaskSpec } from '../solve/types';
import { Button } from './atoms';

function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}): ReactNode {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className={`modal${wide ? ' modal--wide' : ''}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal__header">
          <h2>{title}</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>
  );
}

export function LibraryModal({
  onClose,
  onPick,
  currentId,
}: {
  onClose: () => void;
  onPick: (task: LibraryTask) => void;
  currentId: string | null;
}): ReactNode {
  return (
    <Modal title="Задачник" onClose={onClose} wide>
      <p className="modal__lead">
        Готовые задачи в стиле задания №14. Щелчок по задаче строит фигуру, расставляет точки и заполняет условие —
        остаётся нажать «Решить».
      </p>
      {TASK_GROUPS.map((group) => {
        const tasks = LIBRARY.filter((task) => getTaskSpec(task.kind).group === group.id);
        if (tasks.length === 0) return null;
        return (
          <div key={group.id} className="library-group">
            <h3>{group.title}</h3>
            <ul className="library-list">
              {tasks.map((task) => (
                <li key={task.id} className={task.id === currentId ? 'is-current' : undefined}>
                  <button
                    type="button"
                    className="library-item"
                    onClick={() => {
                      onPick(task);
                      onClose();
                    }}
                  >
                    <span className="library-item__title">{task.title}</span>
                    <span className="library-item__statement">{task.statement}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Modal>
  );
}

export function HelpModal({ onClose }: { onClose: () => void }): ReactNode {
  return (
    <Modal title="Как работать с площадкой" onClose={onClose}>
      <ol className="help-list">
        <li>
          <b>Постройте фигуру.</b> Выберите заготовку в левой колонке (куб, призма, пирамида, тетраэдр, октаэдр),
          задайте размеры и нажмите «Построить». Любую координату можно затем поправить прямо в таблице — фигура
          перестроится сразу. Для произвольного многогранника возьмите «Пустую сцену» и добавляйте вершины.
        </li>
        <li>
          <b>Пишите точные значения.</b> В полях понимаются дроби и корни: <code>5/2</code>, <code>√3</code>,{' '}
          <code>2√3</code>, <code>(1+√5)/2</code>, <code>4cos(30)</code>. Ответ тоже получится точным: не «0,4714», а
          arccos(√2⁄3).
        </li>
        <li>
          <b>Добавьте точки.</b> В разделе «Дополнительные точки» задаются середины рёбер, точки деления в отношении,
          центры граней и точка по координатам. Точку можно и поставить прямо в сцене: включите над сценой режим
          «Ставить точки» и щёлкните по грани. Пока вы ведёте курсор, кружок показывает, где именно окажется точка:
          щелчок притягивается к вершине, середине ребра, центру грани и к сетке четвертей, поэтому получаются точные
          значения вроде <code>u = 1/4</code>. Переключатель «привязка» под сценой это отключает.
        </li>
        <li>
          <b>Постройте отрезки.</b> В режиме «Строить отрезки» щёлкните по двум точкам. Начать отрезок можно и щелчком
          по грани — точка появится сама. После первого щелчка за курсором тянется пунктир: видно, куда ляжет отрезок,
          ещё до того, как вы его проведёте. Если второго конца в сцене ещё нет, задайте его координатами в строке под
          сценой: так строится отрезок от точки на грани до произвольной точки пространства.
        </li>
        <li>
          <b>Двигайте точки мышью или пальцем.</b> В режиме «Двигать точки» те точки, которые можно взять, обведены
          голубым кружком. Точка на грани едет по своей грани, точка на отрезке — вдоль него, а свободная точка и
          вершина ходят туда, куда указано переключателем «Переносить точку»: по горизонтали или вверх и вниз. Тем,
          кто работает с клавиатурой, то же самое даёт <kbd>Shift</kbd>, пока он зажат. Значения ложатся на узлы
          сетки — половинки у координат и четверти у параметров грани, — так что фигура остаётся точной. Середину и
          центр перетащить нельзя: их место задают другие точки.
        </li>
        <li>
          <b>Смотрите координаты.</b> Переключатель «координаты» под сценой подписывает каждую точку её координатами.
          Координаты одной точки видно и без него: наведите на неё курсор или коснитесь её — они появятся в углу
          сцены и будут меняться прямо во время переноса.
        </li>
        <li>
          <b>Отменяйте смело.</b> Кнопки «↶ Отменить» и «↷ Вернуть» над сценой возвращают фигуру на шаг назад и
          вперёд; то же делают <kbd>Ctrl</kbd>+<kbd>Z</kbd> и <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>. Целое
          перетаскивание отменяется одним нажатием.
        </li>
        <li>
          <b>Задайте условие.</b> Справа выберите, что найти. Затем щёлкните по строке условия и указывайте точки в
          сцене: по ребру задаётся сразу прямая, по грани — плоскость.
        </li>
        <li>
          <b>Разбирайте решение по шагам.</b> Кнопка «Следующий шаг» открывает выкладки по одной; щелчок по шагу
          подсвечивает в сцене именно то, о чём идёт речь — векторы, нормаль, дугу угла, перпендикуляр, сечение.
          Кнопка «скрыть» рядом с ответом пригодится для самостоятельной работы.
        </li>
        <li>
          <b>Сохраняйте и делитесь.</b> «Сохранить» выгружает задачу в файл, «Ссылка» кладёт её в адрес страницы —
          можно отправить классу. Последняя работа восстанавливается автоматически.
        </li>
      </ol>
      <p className="modal__lead">
        Мышь: левая кнопка — поворот, колесо — масштаб, правая кнопка или два пальца — перенос. На интерактивной доске
        всё то же делается пальцами, а клавиатура нигде не обязательна. Кнопки «сверху», «спереди», «сбоку» ставят
        камеру вдоль осей.
      </p>
      <div className="modal__footer">
        <Button variant="primary" onClick={onClose}>
          Понятно
        </Button>
      </div>
    </Modal>
  );
}
