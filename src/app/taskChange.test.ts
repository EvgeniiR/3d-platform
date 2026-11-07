import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from './store';
import { taskReplacementConfirmation } from './taskChange';

describe('task replacement confirmation', () => {
  it('does not interrupt a clean generated task', () => {
    expect(taskReplacementConfirmation(createInitialState(), 'distance-point-plane')).toBeNull();
  });

  it('uses the same wording for filled data and edited statements', () => {
    const start = createInitialState();
    const filled = reducer(start, { type: 'slot-add-point', key: 'l1', id: start.scene.points[0].id });
    const plain = reducer(start, { type: 'set-statement-mode', mode: 'plain' });
    const edited = reducer(plain, { type: 'set-plain-statement', text: 'Авторское условие' });
    const expected = {
      title: 'Изменить тип задачи?',
      consequence:
        'Условие и заполненные данные будут заменены заготовкой «Расстояние от точки до плоскости». Фигура и построения останутся без изменений.',
      confirmLabel: 'Заменить условие и данные',
    };
    expect(taskReplacementConfirmation(filled, 'distance-point-plane')).toEqual(expected);
    expect(taskReplacementConfirmation(edited, 'distance-point-plane')).toEqual(expected);
  });
});
