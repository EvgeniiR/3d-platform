import { describe, expect, it } from 'vitest';
import {
  SITE_PAGE,
  SITE_VARIANTS,
  renderHtmlOpen,
  renderSiteHead,
  renderSiteIntro,
  siteVariantLocale,
  siteVariantUrl,
  type SiteVariant,
} from './sitePage';

const ORIGIN = 'https://mathplatform.app';

function metaContent(head: string, attribute: 'name' | 'property', key: string): string[] {
  return [...head.matchAll(new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`, 'g'))].map((match) => match[1]);
}
function jsonLd(head: string): Record<string, unknown> {
  const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(head);
  if (!match) throw new Error('no JSON-LD');
  return JSON.parse(match[1]);
}

describe('the texts a crawler reads', () => {
  it('have the same structure in both languages', () => {
    expect(Object.keys(SITE_PAGE.ru)).toEqual(Object.keys(SITE_PAGE.en));
    expect(SITE_PAGE.ru.features).toHaveLength(SITE_PAGE.en.features.length);
    for (const locale of ['ru', 'en'] as const) {
      for (const [field, value] of Object.entries(SITE_PAGE[locale])) {
        for (const text of Array.isArray(value) ? value : [value]) expect(text.trim(), `${locale}.${field}`).not.toBe('');
      }
    }
  });

  it('keep the English texts free of Cyrillic and the Russian ones free of a Latin sentence', () => {
    expect(JSON.stringify(SITE_PAGE.en)).not.toMatch(/[А-Яа-яЁё]/);
    expect(SITE_PAGE.ru.title).toMatch(/[А-Яа-яЁё]/);
  });
});

describe('the head of each served variant', () => {
  const expectedUrl: Record<SiteVariant, string> = {
    bare: `${ORIGIN}/stereometry/`,
    ru: `${ORIGIN}/stereometry/?lang=ru`,
    en: `${ORIGIN}/stereometry/?lang=en`,
  };

  for (const variant of SITE_VARIANTS) {
    it(`names the ${variant} address as canonical and lists the same three alternates`, () => {
      const head = renderSiteHead(variant);
      expect(siteVariantUrl(variant)).toBe(expectedUrl[variant]);
      expect(head).toContain(`<link rel="canonical" href="${expectedUrl[variant]}" />`);
      expect(metaContent(head, 'property', 'og:url')).toEqual([expectedUrl[variant]]);
      expect(head).toContain(`<link rel="alternate" hreflang="ru" href="${expectedUrl.ru}" />`);
      expect(head).toContain(`<link rel="alternate" hreflang="en" href="${expectedUrl.en}" />`);
      expect(head).toContain(`<link rel="alternate" hreflang="x-default" href="${expectedUrl.bare}" />`);
      expect(head.match(/rel="alternate"/g)).toHaveLength(3);
    });

    it(`carries the ${variant} language's title, description and preview`, () => {
      const locale = siteVariantLocale(variant);
      const head = renderSiteHead(variant);
      const text = SITE_PAGE[locale];
      expect(head).toContain(`<title>${text.title}</title>`);
      expect(metaContent(head, 'name', 'description')).toEqual([text.description]);
      expect(metaContent(head, 'property', 'og:title')).toEqual([text.title]);
      expect(metaContent(head, 'property', 'og:description')).toEqual([text.description]);
      expect(metaContent(head, 'property', 'og:image')).toEqual([`${ORIGIN}/stereometry/og-image.png`]);
      expect(metaContent(head, 'property', 'og:image:width')).toEqual(['1200']);
      expect(metaContent(head, 'property', 'og:image:height')).toEqual(['630']);
      expect(metaContent(head, 'property', 'og:image:alt')).toEqual([text.imageAlt]);
      expect(metaContent(head, 'property', 'og:locale')).toEqual([locale === 'ru' ? 'ru_RU' : 'en_US']);
      expect(metaContent(head, 'property', 'og:locale:alternate')).toEqual([locale === 'ru' ? 'en_US' : 'ru_RU']);
      expect(metaContent(head, 'name', 'twitter:card')).toEqual(['summary_large_image']);
      expect(renderHtmlOpen(variant)).toBe(`<html lang="${locale}">`);
    });

    it(`describes the ${variant} page with parseable structured data`, () => {
      const locale = siteVariantLocale(variant);
      const data = jsonLd(renderSiteHead(variant));
      expect(data).toMatchObject({
        '@type': 'WebApplication',
        url: expectedUrl[variant],
        description: SITE_PAGE[locale].description,
        inLanguage: locale,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        offers: { price: '0' },
        audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' },
      });
    });

    it(`links the icons relatively in the ${variant} head, so that any host path serves them`, () => {
      const head = renderSiteHead(variant);
      expect(head).toContain('href="favicon.svg"');
      expect(head).toContain('href="favicon.ico"');
      expect(head).toContain('href="apple-touch-icon.png"');
    });
  }
});

describe('the crawlable introduction', () => {
  for (const locale of ['ru', 'en'] as const) {
    it(`holds the ${locale} heading, lead and every feature as visible text`, () => {
      const intro = renderSiteIntro(locale);
      const text = SITE_PAGE[locale];
      expect(intro).toContain(`<h1>${text.heading}</h1>`);
      expect(intro).toContain(`<p>${text.lead}</p>`);
      for (const feature of text.features) expect(intro).toContain(`<li>${feature}</li>`);
      expect(intro).toContain(text.loading);
      expect(intro).toContain(`<noscript><p>${text.noscript}</p></noscript>`);
      // Text withheld from visitors for good and shown to a crawler only is cloaking.
      expect(intro.split('</ul>')[0]).not.toMatch(/hidden|display:\s*none|aria-hidden/i);
    });
  }

  it('is transparent at first and revealed after three seconds, never removed from the page', () => {
    // A visitor whose application starts never sees it; one whose application has failed does.
    const css = /<style>([\s\S]*?)<\/style>/.exec(renderSiteHead('bare'))![1];
    const rule = /\.site-intro \{([^}]*)\}/.exec(css)![1];
    expect(rule).toMatch(/opacity:\s*0;/);
    expect(rule).toMatch(/animation:\s*site-intro-reveal 0s 3s forwards/);
    expect(css).toMatch(/@keyframes site-intro-reveal \{ to \{ opacity: 1; \} \}/);
    expect(rule).not.toMatch(/display:\s*none|visibility:\s*hidden/i);
  });
});

describe('escaping', () => {
  it('escapes markup in every interpolated text and keeps the JSON-LD from ending its script', () => {
    const hostile = {
      ...SITE_PAGE,
      ru: {
        ...SITE_PAGE.ru,
        title: 'A <b>"quoted"</b> & \'odd\' title',
        description: 'closes </script><script>alert(1)</script>',
        features: ['<img src=x onerror=alert(1)>', ...SITE_PAGE.ru.features.slice(1)],
      },
    };
    const head = renderSiteHead('ru', hostile);
    const intro = renderSiteIntro('ru', hostile);
    expect(head).toContain('<title>A &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; &amp; &#39;odd&#39; title</title>');
    expect(head).not.toContain('<script>alert(1)');
    expect(head.match(/<\/script>/g)).toHaveLength(1);
    expect(jsonLd(head).description).toBe('closes </script><script>alert(1)</script>');
    expect(intro).not.toContain('<img');
    expect(intro).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});
