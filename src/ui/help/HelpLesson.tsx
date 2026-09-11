import { type ReactNode, useEffect, useState } from 'react';
import { Formula } from '../atoms';
import { Note, Steps } from './HelpPrimitives';
import type { HelpTopicId, HelpSession } from './useHelpSession';
import figureImage from './assets/figure.webp';
import midpointImage from './assets/midpoint.webp';
import taskImage from './assets/task-picker.webp';
import solutionImage from './assets/solution.webp';
import presentationImage from './assets/presentation.webp';
import saveImage from './assets/save.webp';
import resultImage from './assets/result.webp';
import midpointResultImage from './assets/midpoint-result.webp';

export const STEPS = [
  { title: 'Выберите фигуру', short: 'Фигура' },
  { title: 'Постройте середину', short: 'Построение' },
  { title: 'Задайте вопрос', short: 'Задача' },
  { title: 'Разберите решение', short: 'Решение' },
  { title: 'Сохраните и покажите', short: 'Урок' },
] as const;

const LESSON_IMAGES = [
  { src: figureImage, alt: 'Редактор куба: заготовка «Куб», длина ребра 4', caption: 'Размер меняется прямо в поле «Длина ребра».' },
  { src: midpointImage, alt: 'Свойства ребра AB с кнопкой «Добавить середину»', caption: 'Выбрано ребро AB. Одно действие создаст его середину M.' },
  { src: taskImage, alt: 'Выбор точки задачи: список «+ точка» в поле «Точка», ниже поле «Прямая»', caption: 'В поле «Точка» выберите M. В поле «Прямая» добавьте C и C₁ отдельно.' },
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


/** Both reading and doing use the same instructions; advancing never marks completion. */
const ACTIONS: ReactNode[][] = [
  [<>Слева в «Построении» нажмите <strong>«Изменить»</strong>.</>,
    <>Выберите заготовку <strong>«Куб»</strong>. Введите длину ребра: <code>4</code>.</>,
    <>Нажмите <strong>«К обзору»</strong>. Размер меняется сразу.</>],
  [<>Включите <strong>«Выбрать»</strong> и нажмите на ребро <strong>AB</strong>.</>,
    <>Слева в свойствах ребра нажмите <strong>«Добавить середину»</strong>.</>,
    <>На ребре появится <strong>M</strong>. Если имя другое, используйте его дальше.</>],
  [<>В панели <strong>«Задача и решение»</strong>, в <strong>«Что найти»</strong> выберите <strong>«Расстояние от точки до прямой»</strong>.</>,
    <>Нажмите <strong>«Показать поля»</strong>. В поле «Точка» выберите <strong>M</strong>.</>,
    <>В поле «Прямая» выберите <strong>C</strong>, затем <strong>C₁</strong> — отдельно.</>],
  [<>Нажмите <strong>«Решить»</strong>. Шаги решения и ответ сначала скрыты.</>,
    <>Нажмите <strong>«Показать первый шаг»</strong>, затем открывайте следующие.</>,
    <>Нажмите <strong>«Показать ответ»</strong>. При размерах без единицы: <Formula tex={'d=2\\sqrt{5}'} />.</>],
  [<>Вверху нажмите <strong>«Сохранить»</strong> и задайте название урока.</>,
    <>Нажмите <strong>«Режим показа»</strong> — чертёж получит больше места.</>,
    <><strong>«Задача и решение»</strong> открывает шаги. <strong>«Завершить показ»</strong> вернёт редактирование.</>],
];
const NOTES = [
  'На узком экране сначала откройте панель «Построение». Изменение заготовки может удалить построения: площадка перечислит их перед заменой.',
  'Если трудно попасть в ребро, найдите AB через «Все объекты». Середина останется серединой при изменении размера.',
  'Не вводите CC₁ целиком: прямую задают две разные точки из списка. На узком экране откройте панель «Задача и решение».',
  'Нажатие на открытый шаг подсвечивает его построения. После изменения данных нажмите «Решить» заново.',
  'После перезагрузки построение останется. Нажмите «Решить» заново: ответ и шаги сначала будут скрыты.',
];
export function LessonActions({ step }: { step: number }): ReactNode {
  return <Steps>{ACTIONS[step].map((action, index) => <li key={index}>{action}</li>)}</Steps>;
}
export function GuideStep({ step, reference }: { step: number; reference: (id: HelpTopicId) => void }): ReactNode {
  return <div className="help-lesson-grid">
    <div className="help-lesson-copy">
      <LessonActions step={step} />
      {step === 0 ? <button type="button" className="help-link" onClick={() => reference('input')}>Как вводить корни, дроби и размеры →</button> : null}
      {step === 4 ? <button type="button" className="help-link" onClick={() => reference('save')}>Как перенести урок на другой компьютер →</button> : null}
      <Note>{NOTES[step]}</Note>
    </div>
    <LessonVisual step={step} />
  </div>;
}

export function HelpCompanion({ session, onOpen, onHide }: {
  session: HelpSession; onOpen: () => void; onHide: () => void;
}): ReactNode {
  return <section tabIndex={-1} className="help-companion" aria-label="Подсказка первого урока">
    <div className="help-companion__heading">
      <span>Первый урок · шаг {session.step + 1} из {STEPS.length}</span>
      <h2>{STEPS[session.step].title}</h2>
      <button className="help-link" type="button" onClick={onOpen}>Открыть справку</button>
    </div>
    <div className="help-companion__instructions"><LessonActions step={session.step} /></div>
    <div className="help-companion__controls">
      <div><button className="help-button" type="button" disabled={session.step === 0} onClick={() => session.moveStep(session.step - 1)}>Назад</button>
        <button className="help-button help-button--primary" type="button" onClick={() => session.step === 4 ? onHide() : session.moveStep(session.step + 1)}>{session.step === 4 ? 'Закончить знакомство' : 'Далее →'}</button></div>
      <button className="help-link" type="button" onClick={onHide}>Скрыть подсказку</button>
    </div>
  </section>;
}
