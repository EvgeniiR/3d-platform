import { helpImages } from './helpImages';
import { tr } from '../../i18n/messages';
import { type ReactNode, useEffect, useState } from 'react';

const { figureImage, midpointImage, taskImage, solutionImage, walkthroughImage, saveImage, resultImage, midpointResultImage } =
  helpImages();

const LESSON_IMAGES = [
  {
    src: figureImage,
    alt: tr('Редактор куба: заготовка «Куб», длина ребра 4'),
    caption: tr('Размер меняется прямо в поле «Длина ребра».'),
  },
  {
    src: midpointImage,
    alt: tr('Свойства ребра AB с кнопкой «Добавить середину»'),
    caption: tr('Выбрано ребро AB. Одно действие создаст его середину M.'),
  },
  {
    src: taskImage,
    alt: tr('Выбор точки задачи: список «+ точка» в поле «Точка», ниже поле «Прямая»'),
    caption: tr('Пример: для расстояния от M до CC₁ поле «Точка» заполняют точкой M, а поле «Прямая» — точками C и C₁.'),
  },
  {
    src: solutionImage,
    alt: tr('Карточка разбора решения со скрытым ответом: «Показать ответ» и «Показать первый шаг»'),
    caption: tr('Нажмите «Разбор решения»: рядом с чертежом откроется карточка. Ответ и шаги открываются отдельно.'),
  },
  {
    src: walkthroughImage,
    alt: tr('Карточка разбора решения рядом с чертежом: условие, текущий шаг и кнопки «Свернуть» и «Вернуться к задаче»'),
    caption: tr('Шаги ведут класс по решению, а чертёж остаётся доступным. «Вернуться к задаче» возвращает условие.'),
  },
];
export function LessonVisual({ step }: { step: number }): ReactNode {
  const [showDrawing, setShowDrawing] = useState(false);
  useEffect(() => setShowDrawing(false), [step]);
  const item =
    step === 4 && !showDrawing
      ? {
          src: saveImage,
          alt: tr('Окно сохранения: название задачи и кнопка «Сохранить»'),
          caption: tr('Сохраните урок под понятным названием, чтобы найти его в библиотеке.'),
        }
      : LESSON_IMAGES[step];
  const drawing = (step === 1 || step === 3) && showDrawing;
  return (
    <figure className="help-lesson-visual">
      {step === 1 || step === 3 || step === 4 ? (
        <div className="help-media-switch" role="group" aria-label={tr('Иллюстрации шага')}>
          <button type="button" aria-pressed={!showDrawing} onClick={() => setShowDrawing(false)}>
            {step === 1 ? tr('Что нажать') : step === 4 ? tr('Сохранение') : tr('Кнопки решения')}
          </button>
          <button type="button" aria-pressed={showDrawing} onClick={() => setShowDrawing(true)}>
            {step === 4 ? tr('Разбор с классом') : tr('На чертеже')}
          </button>
        </div>
      ) : null}
      <img
        src={drawing ? (step === 1 ? midpointResultImage : resultImage) : item.src}
        alt={
          drawing && step === 1
            ? tr('Куб с построенной точкой M в середине ребра AB')
            : drawing
              ? tr('Куб: M — середина AB; прямая CC₁ выделена синим, перпендикуляр MC — красным')
              : item.alt
        }
      />
      <figcaption>
        {drawing && step === 1
          ? tr('Точка M построена точно посередине AB и останется серединой при изменении ребра.')
          : drawing
            ? tr('На шаге решения подсвечены прямая CC₁ и перпендикуляр MC — искомое расстояние.')
            : item.caption}
      </figcaption>
    </figure>
  );
}
