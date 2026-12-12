import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import type { AppLocale } from '../src/i18n/locale';
import { BASE, escapeHtml as e, pagePath } from '../src/i18n/publicPage';
import { links, readingPage, sitemap } from '../src/i18n/readingPage';

import { isPublicationId } from '../src/app/catalog';
import { parseDocument } from '../src/app/persist';
import { documentStatement } from '../src/app/documentStatement';
import type { Queryable } from './db/database';
import { countListed, listedIds, listedSummaries, findPublication } from './catalog/store';

async function publication(db: Queryable, id: string) {
  if (!isPublicationId(id)) return;
  const item = await findPublication(db, id, 'listed');
  if (!item) return;
  const parsed = parseDocument(item.payload);
  if (!parsed.ok) throw new Error('Unsupported published document');
  return {
    title: item.title,
    author: item.authorName,
    date: item.publishedAt,
    description: item.description,
    statement: documentStatement(parsed.document),
    target: '#p=' + id,
  };
}

const community = 'community/';
const indexPath = (page: number) => community + (page === 1 ? '' : `page/${page}/`);
const pageSize = 36;
// Keep each library page and all its entries in the same sitemap.
const mapSize = 250 * pageSize;
const missing = (reply: FastifyReply) => reply.status(404).header('X-Robots-Tag', 'noindex').type('text/plain').send('404');

// Only reads that enforce public listing are eligible. No sessions or view receipts.
export const communityPages: FastifyPluginAsync<{ db: Queryable }> = async (app, { db }) => {
  app.addHook('onRoute', (route) => {
    route.config = { ...route.config, rateLimit: { max: 300, timeWindow: '5 minutes' } };
  });
  app.addHook('onRequest', async (_, reply) => {
    reply
      .header('Cache-Control', 'no-store')
      .header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'")
      .header('X-Content-Type-Options', 'nosniff');
  });
  async function showList(locale: AppLocale, page: number, reply: FastifyReply) {
    const items = await listedSummaries(db, pageSize + 1, (page - 1) * pageSize);
    if (page > 1 && !items.length) return missing(reply);
    const ru = locale === 'ru';
    const heading =
      (ru ? 'Задачи учителей по стереометрии' : 'Solid geometry problems shared by teachers') + (page === 1 ? '' : ' · ' + page);
    const intro = ru
      ? 'Откройте задачу по стереометрии из общего задачника. Изучите условие, поверните фигуру на доске и сохраните копию для урока.'
      : 'Explore solid geometry problems shared by teachers. Read the question, turn the figure on the board and save your own copy for class.';
    const description = page === 1 ? intro : (ru ? `Страница ${page}. ` : `Page ${page}. `) + intro;
    const root = '../'.repeat(pagePath(locale, indexPath(page)).split('/').length - 1);
    const summaries = items
      .slice(0, pageSize)
      .map((row) => ({ href: root + community + row.id + '/', label: row.title + (row.author ? ' · ' + row.author : '') }));
    const pages = [];
    if (page > 1) pages.push({ href: root + pagePath(locale, indexPath(page - 1)), label: ru ? 'Предыдущая страница' : 'Previous page' });
    if (items.length > pageSize)
      pages.push({ href: root + pagePath(locale, indexPath(page + 1)), label: ru ? 'Следующая страница' : 'Next page' });
    return reply.type('text/html').send(
      readingPage(locale, {
        path: indexPath(page),
        title: heading + ' | Math Platform',
        heading,
        label: ru ? 'Задачник' : 'Problem bank',
        description,
        content:
          `<p>${description}</p>` +
          (items.length ? '' : `<p>${ru ? 'Пока нет опубликованных задач.' : 'No problems published yet.'}</p>`) +
          `<a href="${root}${pagePath(locale, 'library/')}">${ru ? 'Перейти к готовым задачам' : 'Browse built-in problems'}</a>`,
        related: links(ru ? 'Условия задач' : 'Practice problems', summaries) + links(ru ? 'Страницы' : 'Pages', pages),
      }),
    );
  }
  for (const locale of ['ru', 'en'] as const) {
    const prefix = locale === 'ru' ? '/' : '/en/';
    app.get(prefix, (_, reply) => showList(locale, 1, reply));
    app.get<{ Params: { page: string } }>(prefix + 'page/:page/', (request, reply) => {
      const page = request.params.page;
      return /^[1-9][0-9]{0,7}$/.test(page) && Number(page) > 1 ? showList(locale, Number(page), reply) : missing(reply);
    });
  }
  app.get<{ Params: { id: string } }>('/:id/', async (request, reply) => {
    const id = request.params.id;
    const item = await publication(db, id);
    if (!item) return missing(reply);
    // The original has one address, including when its surrounding navigation is in English.
    const locale = /[а-яё]/i.test(item.statement || item.title) ? 'ru' : 'en';
    const ru = locale === 'ru';
    const label = ru ? 'Задачи учителей' : 'Teachers’ problems';
    const description = Array.from((item.description || item.statement || item.title).replace(/\s+/g, ' '))
      .slice(0, 165)
      .join('');
    return reply.type('text/html').send(
      readingPage(
        locale,
        {
          path: community + id + '/',
          title: item.title + ' | Math Platform',
          heading: item.title,
          label,
          description,
          author: item.author,
          date: item.date,
          problem: true,
          content:
            (item.description ? `<p>${e(item.description)}</p>` : '') +
            `<p class="statement">${e(item.statement)}</p><a class="action" href="../../${pagePath(locale)}${e(item.target)}">${ru ? 'Посмотреть на доске' : 'Preview on the board'}</a>`,
          related: links(label, [{ href: '../../' + pagePath(locale, community), label: ru ? 'Все публикации' : 'All publications' }]),
        },
        false,
      ),
    );
  });
  app.get('/sitemap.xml', async (_, reply) => {
    const count = Math.max(1, Math.ceil((await countListed(db)) / mapSize));
    const entries = Array.from({ length: count }, (_, i) => `<sitemap><loc>${BASE}${community}map-${i + 1}.xml</loc></sitemap>`);
    return reply
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join('')}</sitemapindex>`,
      );
  });
  app.get<{ Params: { page: string } }>('/map-:page.xml', async (request, reply) => {
    const page = request.params.page;
    if (!/^[1-9][0-9]{0,4}$/.test(page)) return missing(reply);
    const offset = (Number(page) - 1) * mapSize;
    const ids = await listedIds(db, mapSize, offset);
    if (offset && !ids.length) return missing(reply);
    const urls = ids.map((id) => BASE + community + id + '/');
    for (let start = 0; start < Math.max(1, ids.length); start += pageSize) {
      const path = indexPath(1 + (offset + start) / pageSize);
      urls.push(BASE + pagePath('ru', path), BASE + pagePath('en', path));
    }
    return reply.type('application/xml').send(sitemap(urls));
  });
};
