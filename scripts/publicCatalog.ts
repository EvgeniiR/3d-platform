import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { setAppLocale } from '../src/i18n/locale';
import { guides, lessons } from './geometryTopics';
import type { Exercise, Topic } from './problemPages';

// A fresh Vite module runner per language gives static labels the same initialization order as the board.
const locale = import.meta.env.PUBLIC_LOCALE === 'en' ? 'en' : 'ru';
setAppLocale(locale);
const { LIBRARY, libraryStatementText, loadLibraryTask } = await import('../src/tasks/library');
const { libraryMethods, libraryMethodLabel, libraryLevelLabel } = await import('../src/tasks/catalogMetadata');
const { FigureDrawing, sceneFigureProjection } = await import('../src/ui/TaskFigurePreview');
const { tr } = await import('../src/i18n/messages');
const { TEMPLATES, defaultParams } = await import('../src/model/templates');
const { sceneFromTemplate } = await import('../src/model/sceneTemplate');
const gallery = TEMPLATES.filter((template) => !template.figureless).map((template) => {
  const built = sceneFromTemplate(template.id, defaultParams(template));
  const drawing = built.ok && sceneFigureProjection(built.scene);
  if (!drawing) throw new Error('Missing template drawing for ' + template.id);
  return {
    title: template.title,
    svg: renderToStaticMarkup(
      createElement(FigureDrawing, { drawing, width: 290, height: 214, label: template.title, className: 'template-drawing' }),
    ),
  };
});
export const topics: Topic[] = guides(locale).map((topic) => (topic.slug === 'templates' ? { ...topic, gallery } : topic));
export const exercises: Exercise[] = LIBRARY.map((task) => {
  const title = tr(task.title);
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error('Cannot load ' + task.id);
  const drawing = sceneFigureProjection(loaded.loaded.scene);
  const figure = drawing
    ? renderToStaticMarkup(createElement(FigureDrawing, { drawing, width: 390, height: 286, label: tr('Чертёж фигуры: {{0}}', [title]) }))
    : '';
  const detail = [libraryLevelLabel(task), ...libraryMethods(task).map((method) => libraryMethodLabel(task, method))].join(' · ');
  return {
    id: task.id,
    title,
    statement: libraryStatementText(task),
    figure,
    detail: task.focus ? detail + '. ' + tr(task.focus) : detail,
    topics: lessons.filter((lesson) => lesson.matches(task)).map((lesson) => lesson.slug),
  };
});
