import type { AppLocale } from './locale';
import { BASE, alternates, escapeHtml, pageHead, pagePath } from './publicPage';

export type SiteVariant = 'bare' | 'ru' | 'en';
export const SITE_VARIANTS: readonly SiteVariant[] = ['bare', 'ru', 'en'];

export interface SitePageTexts {
  /** The browser tab and the search result title. */
  title: string;
  /** The search snippet, the link preview and the structured data. */
  description: string;
  /** The visible `h1` of the introduction. */
  heading: string;
  lead: string;
  features: readonly string[];
  loading: string;
  startFailed: string;
  reload: string;
  noscript: string;
  /** The preview picture's text alternative. */
  imageAlt: string;
}

export const SITE_PAGE: Record<AppLocale, SitePageTexts> = {
  ru: {
    title: 'Стереометрия онлайн — построение фигур и решение задач',
    description:
      'Постройте сечение куба, разверните призму и разберите с классом задачу на угол, расстояние или объём. Интерактивные 3D-чертежи и пошаговые решения в браузере.',
    heading: 'Стереометрия онлайн для 10–11 классов и ЕГЭ',
    lead: 'Выберите шаблон фигуры, задайте размеры и постройте 3D-чертёж. Задачу можно подготовить на компьютере и разобрать с классом на интерактивной доске.',
    features: [
      'Поверните фигуру, проведите плоскость через три точки и сравните сечение с его проекцией.',
      'Точные ответы: дроби, корни и π без округления.',
      'Пошаговые решения школьными методами, методом следов, через объёмы или координаты и векторы.',
      'Разбор решения у доски: ответ и каждый шаг открываются по одному, а чертёж можно дополнять по ходу.',
      'Встроенный задачник и ссылки, по которым задачу открывают ученики.',
      'Работает в браузере без установки; интерфейс на русском и английском.',
    ],
    loading: 'Загрузка площадки…',
    startFailed: 'Не удалось открыть площадку.',
    reload: 'Обновить страницу',
    noscript: 'Для работы площадки нужен JavaScript.',
    imageAlt: 'Чертёж многогранника с сечением и пошаговое решение задачи по стереометрии',
  },
  en: {
    title: 'Solid Geometry Drawing Tool – 3D Shapes and Cross Sections',
    description:
      'A 3D drawing tool for mathematics teachers. Draw cross sections and explore angles, distances and volumes with step-by-step solid geometry solutions.',
    heading: 'Draw 3D shapes and solve solid geometry problems',
    lead: 'Choose a solid, set its dimensions and draw a cross section. Prepare a high school geometry problem on your computer and work through it with your class on an interactive whiteboard.',
    features: [
      'Rotate a solid, pass a plane through three points and compare the cross section with its projection.',
      'Exact answers: fractions, radicals, and π without rounding.',
      'Step-by-step solutions by school geometry, the trace method, volumes, or coordinates and vectors.',
      'Solution walkthrough at the board: the answer and each step open one at a time, and the drawing stays editable.',
      'A built-in problem bank and links that open a problem for students.',
      'Runs in the browser with nothing to install; Russian and English interface.',
    ],
    loading: 'Loading the platform…',
    startFailed: 'The platform couldn’t open.',
    reload: 'Reload page',
    noscript: 'The platform needs JavaScript.',
    imageAlt: 'Interactive cube with labelled vertices and construction tools',
  },
};

const VARIANT_LOCALE: Record<SiteVariant, AppLocale> = { bare: 'ru', ru: 'ru', en: 'en' };
export function siteVariantLocale(variant: SiteVariant): AppLocale {
  return VARIANT_LOCALE[variant];
}
/** The address a variant is served at: its canonical URL and its `og:url`. */
export function siteVariantUrl(variant: SiteVariant): string {
  return BASE + pagePath(siteVariantLocale(variant));
}

/*
 * The rendered blocks are fenced by comments. The build finds the fences to swap one
 * variant's blocks for another's (`vite.config.ts`). The placeholders are what `index.html`
 * holds in the source.
 */
export const HEAD_PLACEHOLDER = '<!--site-head-->';
export const INTRO_PLACEHOLDER = '<!--site-intro-->';
export const HEAD_FENCE = { open: '<!--site-head:begin-->', close: '<!--site-head:end-->' } as const;
export const INTRO_FENCE = { open: '<!--site-intro:begin-->', close: '<!--site-intro:end-->' } as const;

const INTRO_CSS = `
body { margin: 0; background: var(--bg, #eef1f6); }
.site-intro { box-sizing: border-box; max-width: 40rem; margin: 0 auto; padding: 40px 16px; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text, #0f172a); overflow: auto; height: 100dvh; }
.site-intro nav { display:flex; flex-wrap:wrap; gap: 0 20px; margin-bottom: 1rem; }
.site-intro a { display:inline-flex; align-items:center; min-height:44px; color:inherit; text-underline-offset:4px; }
.site-intro nav a:first-child { font-weight:700; }
.site-intro h1 { margin: 0 0 16px; font-size: 1.75rem; line-height: 1.2; }
.site-intro p { margin: 0 0 16px; }
.site-intro ul { margin: 0 0 24px; padding-left: 1.25rem; }
.site-intro li { margin-bottom: 8px; }
@media (pointer: coarse) { .site-intro { padding-block: 28px; font-size: 18px; } }
.site-boot { display: grid; place-items: center; height: 100dvh; text-align: center; font: 16px/1.5 system-ui, sans-serif; color: var(--text-secondary, #5b6b80); }
html.site-starting .site-intro, html:not(.site-starting) .site-boot,
html[lang="ru"] .site-boot [lang="en"], html[lang="en"] .site-boot [lang="ru"] { display: none; }
#site-loading { margin: 0; animation: site-status 150ms 500ms backwards; }
@keyframes site-status { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { #site-loading { animation-duration: 0s; } }
.site-boot button, .site-boot a { display: inline-flex; align-items: center; min-height: 48px; padding: 0 14px; color: inherit; font: inherit; }
.site-boot button { border: 1px solid currentColor; border-radius: 6px; background: transparent; cursor: pointer; }
html[data-theme="dark"] body { background: var(--bg, #0b1220); }
html[data-theme="dark"] .site-intro { color: var(--text, #e6ebf5); }
html[data-theme="dark"] .site-boot { color: var(--text-secondary, #a9b6c9); }`;

/** The head block of one variant: title, description, canonical, alternates, previews, data. */
/** `pages` is a parameter only so that a test can feed hostile text through the escaping. */
export function renderSiteHead(variant: SiteVariant, pages: Record<AppLocale, SitePageTexts> = SITE_PAGE): string {
  const locale = VARIANT_LOCALE[variant];
  const text = pages[locale];
  const url = siteVariantUrl(variant);
  const structured = {
    '@type': 'WebApplication',
    name: text.heading,
    featureList: text.features,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' },
  };
  return [
    HEAD_FENCE.open,
    pageHead(locale, { ...text, url, alternates: alternates() }, structured),
    `<style>${INTRO_CSS}</style>`,
    HEAD_FENCE.close,
  ].join('\n');
}

/** The crawlable introduction placed inside `#root`; React replaces it when the application mounts. */
export function renderSiteIntro(locale: AppLocale, pages: Record<AppLocale, SitePageTexts> = SITE_PAGE): string {
  const text = pages[locale];
  const e = escapeHtml;
  const message = (key: 'loading' | 'startFailed' | 'reload') =>
    `<span lang="ru">${e(pages.ru[key])}</span><span lang="en">${e(pages.en[key])}</span>`;
  return [
    INTRO_FENCE.open,
    `<main class="site-intro">`,
    `<h1>${e(text.heading)}</h1>`,
    `<p>${e(text.lead)}</p>`,
    `<nav aria-label="${locale === 'ru' ? 'Материалы' : 'Resources'}">`,
    ...[
      ['library/', 'Задачник', 'Problem bank'],
      ['topics/templates/', 'Шаблоны фигур', 'Drawing templates'],
      ['topics/sections/', 'Сечения', 'Cross sections'],
      ['topics/nets/', 'Развёртки', 'Nets'],
    ].map(([path, ru, en]) => `<a href="./${pagePath(locale, path)}">${locale === 'ru' ? ru : en}</a>`),
    locale === 'ru' ? '<a lang="en" href="?lang=en">English</a>' : '<a lang="ru" href="?lang=ru">Русский</a>',
    '</nav>',
    `<ul>`,
    ...text.features.map((feature) => `<li>${e(feature)}</li>`),
    `</ul>`,
    `<noscript><p>${e(text.noscript)}</p></noscript>`,
    `</main>`,
    `<div class="site-boot">`,
    `<p id="site-loading" role="status">${message('loading')}</p>`,
    `<div id="site-retry" hidden><p role="alert">${message('startFailed')}</p>`,
    `<button type="button">${message('reload')}</button>`,
    `<a lang="ru" href="./${pagePath('ru', 'library/')}">Задачник</a>`,
    `<a lang="en" href="./${pagePath('en', 'library/')}">Problem bank</a></div></div>`,
    INTRO_FENCE.close,
  ].join('\n');
}

/** The opening `<html>` tag of a variant; the build swaps it together with the two blocks. */
export function renderHtmlOpen(variant: SiteVariant): string {
  return `<html lang="${VARIANT_LOCALE[variant]}">`;
}
