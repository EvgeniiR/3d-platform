import type { AppLocale } from './locale';
import { BASE, alternates, escapeHtml as e, pageHead, pagePath } from './publicPage';
import { SITE_PAGE } from './sitePage';

const css = `
:root{--accent:#184ab6;--teal:var(--accent);--rule:#d5dfea;--muted:#495d75;--paper:#f4f7fb;color:#152943;background:var(--paper);font:17px/1.6 system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0;overflow-wrap:anywhere}
header{background:white;border-bottom:1px solid var(--rule)}
nav,main,footer{max-width:64rem;margin:auto;padding:0 clamp(16px,4vw,48px)}
nav,footer{display:flex;align-items:center;gap:0 1.4rem;flex-wrap:wrap;padding-block:10px}
a{color:var(--accent);text-decoration-thickness:1px;text-underline-offset:4px;display:inline-flex;align-items:center;min-height:46px}
a:hover{text-decoration-thickness:2px}a:focus-visible{outline:3px solid currentColor;outline-offset:3px}
nav a:first-child{font-weight:750;text-decoration:none;margin-right:auto}
main{padding-block:clamp(24px,5vw,60px)}h1,h2{line-height:1.17;letter-spacing:-.025em;text-wrap:balance}
h1{font-size:clamp(1.7rem,4vw,2.65rem);margin:.35em 0 .6em}
h2{font-size:1.35rem;margin:1.6em 0 .6em}
p,ol{max-width:44rem;margin:0 0 1em}li+li{margin-top:.6em}
article{background:white;border:1px solid var(--rule);border-radius:16px;padding:clamp(16px,4vw,42px)}
.kicker,footer,small{color:var(--muted);font-size:.92rem}
.kicker{font-weight:650;margin:0}.statement{font-size:1.14rem;white-space:pre-line}
.action{background:var(--accent);color:white;font-weight:650;padding:10px 18px;border-radius:9px;text-decoration:none}
.action:focus-visible{outline-color:var(--accent)}.action:hover{text-decoration:underline}
ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr));list-style:none;gap:0 2rem;padding:0;margin:0 0 1.4em}
ul li{border-top:1px solid var(--rule);display:flex}ul li+li{margin:0}
li a{width:100%;padding:.6em 0;line-height:1.35;text-decoration:none}li a:hover{text-decoration:underline}
footer{border-top:1px solid var(--rule);padding-block:24px}
svg{display:block;margin:auto;width:100%;max-width:28rem;height:auto}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:2rem 1rem;margin-top:2rem}
.gallery figure{text-align:center;font-weight:600;margin:0;break-inside:avoid}
.gallery figcaption{margin-top:.4rem}
.task-figure-preview{float:right;width:42%;margin:0 0 1em 1em}
article:after{display:block;clear:both;content:""}
.task-figure-preview__edge{fill:none;stroke:var(--accent);stroke-width:2}
.task-figure-preview__edge--hidden{stroke-dasharray:5 5;stroke-width:1.3}
.task-figure-preview__label{paint-order:stroke;stroke:white;font-weight:600}
@media(max-width:700px){.task-figure-preview{float:none;width:100%;margin:1em auto}nav{gap:0 1em}}
@media print{nav,footer,.action,main>section{display:none}article{border:0}}
`;

export interface Reading {
  path: string;
  title: string;
  description: string;
  heading: string;
  label: string;
  content: string;
  related?: string;
  author?: string | null;
  date?: string;
  problem?: boolean;
}

export function links(title: string, items: { href: string; label: string }[]): string {
  return items.length
    ? `<section><h2>${e(title)}</h2><ul>${items.map(({ href, label }) => `<li><a href="${e(href)}">${e(label)}</a></li>`).join('')}</ul></section>`
    : '';
}

export function readingPage(locale: AppLocale, page: Reading, translated = true) {
  const ru = locale === 'ru';
  const path = translated ? pagePath(locale, page.path) : page.path;
  const root = '../'.repeat(path.split('/').length - 1);
  const other = ru ? 'en' : 'ru';
  const url = BASE + path;
  const library = pagePath(locale, 'library/');
  const home = pagePath(locale);
  const subject = ru ? 'Стереометрия' : 'Solid geometry';
  const book = ru ? 'Задачник' : 'Problem bank';
  const crumbs = [[subject, BASE + home], ...(page.path === 'library/' ? [] : [[book, BASE + library]]), [page.heading, url]];
  const schema = {
    '@type': page.problem ? ['WebPage', 'LearningResource'] : 'CollectionPage',
    name: page.heading,
    isAccessibleForFree: true,
    ...(page.problem ? { learningResourceType: ru ? 'Задача' : 'Practice problem' } : {}),
    ...(page.author ? { author: { '@type': 'Person', name: page.author } } : {}),
    ...(page.date ? { datePublished: page.date } : {}),
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
    },
  };
  const head = pageHead(
    locale,
    { ...page, url, imageAlt: SITE_PAGE[locale].imageAlt, alternates: translated ? alternates(page.path) : undefined },
    schema,
  );
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
${head}
<style>${css}</style></head>
<body><header><nav aria-label="${ru ? 'Навигация' : 'Navigation'}">
<a href="${root}${home}">Math Platform · ${subject}</a>
<a href="${root}${library}">${book}</a>
${translated ? `<a lang="${other}" href="${root}${pagePath(other, page.path)}">${ru ? 'English' : 'Русский'}</a>` : ''}
</nav></header><main><article><p class="kicker">${e(page.label)}</p><h1>${e(page.heading)}</h1>
${page.author ? `<p><bdi>${e(page.author)}</bdi></p>` : ''}
${page.content}</article>${page.related ?? ''}</main>
<footer><a href="/motion/?lang=${locale}">${ru ? 'Задачи на движение и работу' : 'Motion and work problems'}</a>
<a href="/privacy${ru ? '' : '/en'}">${ru ? 'Конфиденциальность' : 'Privacy'}</a>
<a href="/terms${ru ? '' : '/en'}">${ru ? 'Условия использования' : 'Terms of use'}</a></footer></body></html>`;
}

/** The caller supplies only public paths from the same collection that renders the HTML. */
export function sitemap(urls: string[]) {
  if (urls.length > 50000 || new Set(urls).size !== urls.length) throw new Error('Invalid sitemap size or duplicate address');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${e(url)}</loc></url>`).join('\n')}
</urlset>`;
}
