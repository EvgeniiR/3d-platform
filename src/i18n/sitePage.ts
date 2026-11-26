/**
 * What a crawler and a link preview see before any script runs.
 *
 * The application is a single page that draws everything in the browser, so without this
 * module the served document is an empty `#root` under an English title. The texts, the
 * head metadata and the crawlable introduction live here, once, and three consumers read
 * them: `vite.config.ts` writes them into the built pages, `initializeLocale`
 * (`locale.ts`) sets the tab title after start-up, and the unit tests check them.
 *
 * This module must stay free of imports from `messages.ts`: that module awaits at the top
 * level and cannot be loaded by the Vite configuration, which runs in Node before the
 * application exists. Texts are plain data for the same reason.
 *
 * Language addresses. Googlebot renders scripts from an English-speaking connection, so the
 * bare address would be read as English for it; each language therefore has an explicit
 * address (`?lang=`, which the application already honours) and the bare address is the
 * automatically detecting `x-default`. The bare page is served in Russian — the product's
 * first audience — and is replaced by the application in the visitor's language once it
 * starts.
 */
import type { AppLocale } from './locale';

/** The public origin; it is already printed in the README. */
const SITE_ORIGIN = 'https://mathplatform.app';
/** The application path, the same as `infra/Caddyfile` and `server/appPath.ts`. */
const APP_PATH = '/stereometry/';
const SITE_NAME = 'mathplatform.app';
const IMAGE_URL = `${SITE_ORIGIN}${APP_PATH}og-image.png`;
const IMAGE_WIDTH = 1200;
const IMAGE_HEIGHT = 630;

/**
 * The three served documents: the bare address (`index.html`, Russian, language detected by
 * the application) and the two explicit-language addresses (`index.ru.html`, `index.en.html`).
 */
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
    title: 'Стереометрия: чертёж и решение задач для учителя',
    description:
      'Площадка для учителя математики: 3D-чертежи многогранников, сечения, развёртки и точные пошаговые решения задач по стереометрии для 10–11 класса и ЕГЭ.',
    heading: 'Стереометрия: чертёж и решение задач',
    lead: 'Онлайн-площадка для учителя математики: подготовить к уроку задачу по стереометрии 10–11 класса или ЕГЭ и разобрать её с классом — на компьютере или на интерактивной доске.',
    features: [
      'Пространственные чертежи многогранников и тел вращения: сечения, проекции, развёртки.',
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
    title: 'Solid geometry for teachers: drawings and step-by-step solutions',
    description:
      'A platform for mathematics teachers: 3D drawings of polyhedra, sections, nets, and exact step-by-step solutions of grade 10–11 solid geometry problems.',
    heading: 'Solid geometry: drawings and solutions',
    lead: 'An online platform for mathematics teachers: prepare a grade 10–11 solid geometry problem for a lesson and work through it with the class — at a computer or on an interactive whiteboard.',
    features: [
      'Spatial drawings of polyhedra and round solids: sections, projections, nets.',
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
    imageAlt: 'A drawing of a polyhedron with a section and the step-by-step solution of a solid geometry problem',
  },
};

const VARIANT_LOCALE: Record<SiteVariant, AppLocale> = { bare: 'ru', ru: 'ru', en: 'en' };
const VARIANT_QUERY: Record<SiteVariant, string> = { bare: '', ru: '?lang=ru', en: '?lang=en' };
const OPEN_GRAPH_LOCALE: Record<AppLocale, string> = { ru: 'ru_RU', en: 'en_US' };

export function siteVariantLocale(variant: SiteVariant): AppLocale {
  return VARIANT_LOCALE[variant];
}
/** The address a variant is served at: its canonical URL and its `og:url`. */
export function siteVariantUrl(variant: SiteVariant): string {
  return `${SITE_ORIGIN}${APP_PATH}${VARIANT_QUERY[variant]}`;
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

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** JSON inside a `<script>` ends at the first `</script`; `<` is escaped so that no text can. */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, '\\u003c');
}

/**
 * The introduction is a crawler's text and a fallback, not a loading screen. It stays in the
 * document, as ordinary text a crawler reads in full, but it is transparent for the first
 * three seconds: a visitor whose browser runs the application replaces it within a fraction
 * of that, and a page flashing a brochure for a few frames before the board is worse than
 * nothing. When the application has failed to start — no JavaScript, a crashed bundle, a
 * script that never arrives — the animation reveals the text after those three seconds, so
 * that person still gets a page that explains what this is. When scripts do run, the inline
 * startup handler can also offer a reload. The same introduction is available to visitors
 * and crawlers. A crawler that renders scripts, such as Google's,
 * reads the application; the raw text is for those that do not, such as Yandex's indexer.
 *
 * It follows the theme tokens of the application stylesheet, which is linked from the same
 * head, so that a revealed introduction is legible on the stored dark background too; the
 * fallbacks are the light values for the case that stylesheet is the very thing that failed.
 */
const INTRO_CSS = `
.site-intro { box-sizing: border-box; max-width: 40rem; margin: 0 auto; padding: 40px 16px; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text, #0f172a); opacity: 0; animation: site-intro-reveal 0s 3s forwards; }
@keyframes site-intro-reveal { to { opacity: 1; } }
.site-intro h1 { margin: 0 0 16px; font-size: 1.75rem; line-height: 1.2; }
.site-intro p { margin: 0 0 16px; }
.site-intro ul { margin: 0 0 24px; padding-left: 1.25rem; }
.site-intro li { margin-bottom: 8px; }
.site-intro .site-intro__loading { margin: 0; color: var(--text-secondary, #475569); font-size: 0.9rem; }
html:not(.site-starting) .site-intro__loading { display: none; }
.site-intro button { min-height: 40px; padding: 0 14px; border: 1px solid currentColor; border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
html[data-theme="dark"] body { background: var(--bg, #0b1220); }
html[data-theme="dark"] .site-intro { color: var(--text, #e6ebf5); }
html[data-theme="dark"] .site-intro__loading { color: var(--text-secondary, #a9b6c9); }`;

/** The head block of one variant: title, description, canonical, alternates, previews, data. */
/** `pages` is a parameter only so that a test can feed hostile text through the escaping. */
export function renderSiteHead(variant: SiteVariant, pages: Record<AppLocale, SitePageTexts> = SITE_PAGE): string {
  const locale = VARIANT_LOCALE[variant];
  const text = pages[locale];
  const url = siteVariantUrl(variant);
  const other: AppLocale = locale === 'ru' ? 'en' : 'ru';
  const e = escapeHtml;
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: text.heading,
    url,
    description: text.description,
    inLanguage: locale,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' },
  };
  return [
    HEAD_FENCE.open,
    `<title>${e(text.title)}</title>`,
    `<meta name="description" content="${e(text.description)}" />`,
    `<link rel="canonical" href="${e(url)}" />`,
    `<link rel="alternate" hreflang="ru" href="${e(siteVariantUrl('ru'))}" />`,
    `<link rel="alternate" hreflang="en" href="${e(siteVariantUrl('en'))}" />`,
    `<link rel="alternate" hreflang="x-default" href="${e(siteVariantUrl('bare'))}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${e(SITE_NAME)}" />`,
    `<meta property="og:title" content="${e(text.title)}" />`,
    `<meta property="og:description" content="${e(text.description)}" />`,
    `<meta property="og:url" content="${e(url)}" />`,
    `<meta property="og:image" content="${e(IMAGE_URL)}" />`,
    `<meta property="og:image:width" content="${IMAGE_WIDTH}" />`,
    `<meta property="og:image:height" content="${IMAGE_HEIGHT}" />`,
    `<meta property="og:image:alt" content="${e(text.imageAlt)}" />`,
    `<meta property="og:locale" content="${OPEN_GRAPH_LOCALE[locale]}" />`,
    `<meta property="og:locale:alternate" content="${OPEN_GRAPH_LOCALE[other]}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<link rel="icon" href="favicon.svg" type="image/svg+xml" />`,
    `<link rel="icon" href="favicon.ico" sizes="48x48" />`,
    `<link rel="apple-touch-icon" href="apple-touch-icon.png" />`,
    `<script type="application/ld+json">`,
    jsonForScript(structured),
    `</script>`,
    `<style>${INTRO_CSS}</style>`,
    HEAD_FENCE.close,
  ].join('\n');
}

/** The crawlable introduction placed inside `#root`; React replaces it when the application mounts. */
export function renderSiteIntro(locale: AppLocale, pages: Record<AppLocale, SitePageTexts> = SITE_PAGE): string {
  const text = pages[locale];
  const e = escapeHtml;
  return [
    INTRO_FENCE.open,
    `<main class="site-intro">`,
    `<h1>${e(text.heading)}</h1>`,
    `<p>${e(text.lead)}</p>`,
    `<ul>`,
    ...text.features.map((feature) => `<li>${e(feature)}</li>`),
    `</ul>`,
    `<p id="site-loading" class="site-intro__loading" role="status">${e(text.loading)}</p>`,
    `<div id="site-retry" hidden><p role="alert">${e(text.startFailed)}</p><button id="site-reload" type="button">${e(text.reload)}</button></div>`,
    `<noscript><p>${e(text.noscript)}</p></noscript>`,
    `</main>`,
    INTRO_FENCE.close,
  ].join('\n');
}

/** The opening `<html>` tag of a variant; the build swaps it together with the two blocks. */
export function renderHtmlOpen(variant: SiteVariant): string {
  return `<html lang="${VARIANT_LOCALE[variant]}">`;
}
