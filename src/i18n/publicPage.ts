import type { AppLocale } from './locale';

export const BASE = 'https://mathplatform.app/stereometry/';

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Only explicit language URLs have a stable rendering across devices. */
export function pagePath(locale: AppLocale, path = ''): string {
  if (!path) return '?lang=' + locale;
  if (locale === 'ru') return path;
  // Both community lists stay under the live API prefix and its sitemap.
  return path.startsWith('community/') ? path.replace('community/', 'community/en/') : 'en/' + path;
}

export function alternates(path = '') {
  const ru = BASE + pagePath('ru', path);
  return { ru, en: BASE + pagePath('en', path), 'x-default': ru };
}

export function pageHead(
  locale: AppLocale,
  page: { title: string; description: string; imageAlt: string; url: string; alternates?: Record<string, string> },
  schema: Record<string, unknown>,
): string {
  const e = escapeHtml;
  const { title, description, url } = page;
  const image = BASE + (locale === 'ru' ? 'og-image.png' : 'og-image.en.png');
  const locales = { ru: 'ru_RU', en: 'en_US' };
  const data = { '@context': 'https://schema.org', url, inLanguage: locale, description, image, ...schema };
  return [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(description)}" />`,
    `<link rel="canonical" href="${e(url)}" />`,
    ...Object.entries(page.alternates ?? {}).map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${e(href)}" />`),
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Math Platform" />',
    `<meta property="og:title" content="${e(title)}" />`,
    `<meta property="og:description" content="${e(description)}" />`,
    `<meta property="og:url" content="${e(url)}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${e(page.imageAlt)}" />`,
    `<meta property="og:locale" content="${locales[locale]}" />`,
    ...(page.alternates ? [`<meta property="og:locale:alternate" content="${locales[locale === 'ru' ? 'en' : 'ru']}" />`] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${e(title)}" />`,
    `<meta name="twitter:description" content="${e(description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<meta name="twitter:image:alt" content="${e(page.imageAlt)}" />`,
    '<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" type="image/vnd.microsoft.icon" />',
    '<link rel="icon" href="/favicon.svg" sizes="any" type="image/svg+xml" />',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
    // Escape the HTML parser's script terminator even in text supplied by a teacher.
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
}
