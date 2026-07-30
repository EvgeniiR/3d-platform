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
          <b>Добавьте точки и отрезки.</b> Середины рёбер, точки деления в отношении и центры граней задаются в разделе
          «Дополнительные точки». Чтобы соединить вершины отрезком, включите над сценой режим «Строить отрезки» и
          щёлкните по двум вершинам.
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
        Мышь: левая кнопка — поворот, колесо — масштаб, правая кнопка или две пальца — перенос. Кнопки «сверху»,
        «спереди», «сбоку» ставят камеру вдоль осей.
      </p>
      <div className="modal__footer">
        <Button variant="primary" onClick={onClose}>
          Понятно
        </Button>
      </div>
    </Modal>
  );
}
