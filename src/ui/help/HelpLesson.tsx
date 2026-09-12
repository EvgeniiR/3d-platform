import { type ReactNode, useEffect, useState } from 'react';
import figureImage from './assets/figure.webp';
import midpointImage from './assets/midpoint.webp';
import taskImage from './assets/task-picker.webp';
import solutionImage from './assets/solution.webp';
import presentationImage from './assets/presentation.webp';
import saveImage from './assets/save.webp';
import resultImage from './assets/result.webp';
import midpointResultImage from './assets/midpoint-result.webp';

const LESSON_IMAGES = [
  { src: figureImage, alt: 'Редактор куба: заготовка «Куб», длина ребра 4', caption: 'Размер меняется прямо в поле «Длина ребра».' },
  { src: midpointImage, alt: 'Свойства ребра AB с кнопкой «Добавить середину»', caption: 'Выбрано ребро AB. Одно действие создаст его середину M.' },
  { src: taskImage, alt: 'Выбор точки задачи: список «+ точка» в поле «Точка», ниже поле «Прямая»', caption: 'Пример: для расстояния от M до CC₁ поле «Точка» заполняют точкой M, а поле «Прямая» — точками C и C₁.' },
  { src: solutionImage, alt: 'Готовое решение со скрытым ответом: «Показать ответ» и «Показать первый шаг»', caption: 'Расчёт готов. Ответ и шаги открываются отдельно.' },
  { src: presentationImage, alt: 'В режиме показа над чертежом видны кнопки «Задача и решение» и «Завершить показ»', caption: '«Задача и решение» открывает условие и шаги. «Завершить показ» возвращает редактирование.' },
];
export function LessonVisual({ step }: { step: number }): ReactNode {
  const [showDrawing, setShowDrawing] = useState(false);
  useEffect(() => setShowDrawing(false), [step]);
  const item = step === 4 && !showDrawing
    ? { src: saveImage, alt: 'Окно сохранения: название сцены и кнопка «Сохранить»', caption: 'Сохраните урок под понятным названием, чтобы найти его в библиотеке.' }
    : LESSON_IMAGES[step];
  const drawing = (step === 1 || step === 3) && showDrawing;
  return <figure className="help-lesson-visual">
    {step === 1 || step === 3 || step === 4 ? <div className="help-media-switch" role="group" aria-label="Иллюстрации шага">
      <button type="button" aria-pressed={!showDrawing} onClick={() => setShowDrawing(false)}>{step === 1 ? 'Что нажать' : step === 4 ? 'Сохранение' : 'Кнопки решения'}</button>
      <button type="button" aria-pressed={showDrawing} onClick={() => setShowDrawing(true)}>{step === 4 ? 'Показ классу' : 'На чертеже'}</button>
    </div> : null}
    <img src={drawing ? (step === 1 ? midpointResultImage : resultImage) : item.src} alt={drawing && step === 1 ? 'Куб с построенной точкой M в середине ребра AB' : drawing ? 'Куб: M — середина AB; прямая CC₁ выделена синим, перпендикуляр MC — красным' : item.alt} />
    <figcaption>{drawing && step === 1 ? 'Точка M построена точно посередине AB и останется серединой при изменении ребра.' : drawing ? 'На шаге решения подсвечены прямая CC₁ и перпендикуляр MC — искомое расстояние.' : item.caption}</figcaption>
  </figure>;
}
