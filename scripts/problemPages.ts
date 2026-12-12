import { BASE, escapeHtml as e, pagePath } from '../src/i18n/publicPage';
import { links, readingPage } from '../src/i18n/readingPage';
import type { AppLocale } from '../src/i18n/locale';

export interface Exercise {
  id: string;
  title: string;
  statement: string;
  detail: string;
  figure: string;
  topics: string[];
}

export interface Topic {
  slug: string;
  name: string;
  description: string;
  steps: string[];
  gallery?: { title: string; svg: string }[];
}

export function problemPages(locale: AppLocale, problems: Exercise[], topics: Topic[], cloud: boolean) {
  const files = new Map<string, string>();
  const ru = locale === 'ru';
  const book = ru ? 'Задачи по стереометрии для 10–11 классов и ЕГЭ' : 'High school solid geometry problems';
  const intro = ru
    ? 'Выберите фигуру или тип задачи. Условие и чертёж можно изучить здесь. На доске можно изменить размеры фигуры и показать решение по шагам.'
    : 'Browse by solid or question. Read the problem and inspect the diagram here, then open the board to change dimensions or reveal the solution step by step.';
  const subject = ru ? 'Стереометрия' : 'Solid geometry';
  const topicPath = (slug: string) => 'topics/' + slug + '/';
  const problemPath = (id: string) => 'problems/' + id + '/';
  const href = (path: string, destination: string) =>
    '../'.repeat(pagePath(locale, path).split('/').length - 1) + pagePath(locale, destination);
  const topicLinks = (from: string, list: Topic[]) =>
    links(
      ru ? 'Темы и построения' : 'Topics and constructions',
      list.map((topic) => ({ href: href(from, topicPath(topic.slug)), label: topic.name })),
    );
  const problemLinks = (from: string, list: Exercise[]) =>
    links(
      ru ? 'Условия задач' : 'Practice problems',
      list.map((problem) => ({ href: href(from, problemPath(problem.id)), label: problem.title })),
    );
  const action = (target: string, label: string) => `<a class="action" href="${e(target)}">${e(label)}</a>`;
  function add(page: Parameters<typeof readingPage>[1]) {
    const name = pagePath(locale, page.path) + 'index.html';
    if (files.has(name) || !/^([\w.-]+\/)+index\.html$/.test(name) || name.includes('..'))
      throw new Error('Invalid or duplicate public page ' + name);
    files.set(name, readingPage(locale, page));
  }
  const library = 'library/';
  add({
    path: library,
    title: book + ' | Math Platform',
    heading: book,
    label: ru ? 'Задачник' : 'Problem bank',
    description: intro,
    content: `<p>${e(intro)}</p>` + action(href(library, ''), ru ? 'Открыть доску' : 'Open the board'),
    related:
      topicLinks(library, topics) +
      (cloud
        ? links(ru ? 'Сообщество' : 'Community', [
            { href: href(library, 'community/'), label: ru ? 'Задачи учителей' : 'Teachers’ problems' },
          ])
        : ''),
  });
  for (const topic of topics) {
    const path = topicPath(topic.slug);
    const group = problems.filter((problem) => problem.topics.includes(topic.slug));
    if (!group.length) throw new Error('No examples for ' + topic.slug);
    const examples = topic.gallery
      ? `<div class="gallery">${topic.gallery.map(({ title, svg }) => `<figure>${svg}<figcaption>${e(title)}</figcaption></figure>`).join('')}</div>`
      : '';
    add({
      path,
      title: topic.name + ' | Math Platform',
      heading: topic.name,
      label: subject,
      description: topic.description,
      content:
        `<p>${e(topic.description)}</p><h2>${ru ? 'Разбор на уроке' : 'In the classroom'}</h2><ol>${topic.steps.map((step) => `<li>${e(step)}</li>`).join('')}</ol>` +
        (topic.gallery
          ? action(href(path, ''), ru ? 'Открыть доску' : 'Open the board') + examples
          : action(href(path, problemPath(group[0].id)), ru ? 'Посмотреть пример' : 'See an example')),
      related:
        problemLinks(path, group) +
        topicLinks(
          path,
          topics.filter((other) => other !== topic && group.some((problem) => problem.topics.includes(other.slug))).slice(0, 4),
        ),
    });
  }
  for (const problem of problems) {
    const path = problemPath(problem.id);
    const groups = topics.filter((topic) => problem.topics.includes(topic.slug));
    if (!groups.length || !problem.statement.trim()) throw new Error('Incomplete public problem ' + problem.id);
    const related = problems
      .filter((item) => item !== problem && item.topics.some((slug) => problem.topics.includes(slug)))
      .sort((a, b) => b.topics.filter((t) => problem.topics.includes(t)).length - a.topics.filter((t) => problem.topics.includes(t)).length)
      .slice(0, 4);
    const text = problem.statement.replace(/\s+/g, ' ').trim();
    // Several exercises share all their givens and differ only in the question.
    const summary = problem.title.replace(/[.?!]$/, '') + '. ' + text;
    const description = text.length <= 165 ? text : summary.slice(0, 164).replace(/\s+\S*$/, '') + '…';
    add({
      path,
      title: problem.title + ' | ' + subject,
      heading: problem.title,
      label: subject,
      description,
      problem: true,
      content:
        `${problem.figure}<p class="statement">${e(problem.statement)}</p><p>${e(problem.detail)}</p>` +
        action(href(path, '') + '#problem=' + problem.id, ru ? 'Посмотреть задачу на доске' : 'Preview on the board'),
      related: topicLinks(path, groups) + problemLinks(path, related),
    });
  }
  return files;
}

export function pageUrls(files: Map<string, string>, locale: AppLocale) {
  return [BASE + pagePath(locale), ...Array.from(files.keys(), (name) => BASE + name.slice(0, -'index.html'.length))];
}
