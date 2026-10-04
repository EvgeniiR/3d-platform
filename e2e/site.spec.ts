import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';
import { waitForScene } from './helpers';

/**
 * What a search crawler, a link preview and a first-time visitor from a search result get.
 *
 * The crawler of a search engine that barely runs scripts reads the raw document, so these
 * checks fetch it without a browser page. The language addresses `?lang=ru|en` are routed
 * to their own files by the host (`infra/Caddyfile`), which the preview server does not
 * do; the English document is therefore read from the build directory instead.
 */

const BUILD_DIR = resolve(process.env.E2E_BUILD_DIR || 'dist');
const ORIGIN = 'https://mathplatform.app';

function jsonLd(html: string): Record<string, unknown> {
  const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  expect(match, 'the page carries structured data').not.toBeNull();
  return JSON.parse(match![1]);
}

test.describe('the raw document', () => {
  test('the bare address is a Russian, indexable page with its own introduction inside #root', async ({ page }) => {
    const response = await page.request.get('/');
    expect(response.status()).toBe(200);
    const html = await response.text();

    expect(html).toContain('<html lang="ru">');
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/stereometry/" />`);
    expect(html).toContain(`<meta property="og:image" content="${ORIGIN}/stereometry/og-image.png" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="ru" href="${ORIGIN}/stereometry/?lang=ru" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${ORIGIN}/stereometry/?lang=en" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${ORIGIN}/stereometry/" />`);
    expect(jsonLd(html)).toMatchObject({ '@type': 'WebApplication', inLanguage: 'ru', url: `${ORIGIN}/stereometry/` });

    const root = /<div id="root">([\s\S]*?)<\/div>/.exec(html);
    expect(root, '#root holds the introduction').not.toBeNull();
    expect(root![1]).toContain('<h1>Стереометрия: чертёж и решение задач</h1>');
    expect(root![1]).toContain('Точные ответы: дроби, корни и π без округления.');
  });

  test('the English document of the build is English and canonical for its own address', () => {
    const file = resolve(BUILD_DIR, 'index.en.html');
    test.skip(!existsSync(file), `no ${file} — build the project`);
    const html = readFileSync(file, 'utf8');

    expect(html).toContain('<html lang="en">');
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/stereometry/?lang=en" />`);
    expect(html).toContain('<title>Solid geometry: drawing and solution for teachers</title>');
    expect(html).toContain('<h1>Solid geometry: drawing and solution</h1>');
    expect(html).not.toContain('<html lang="ru">');
    expect(html).not.toContain('<h1>Стереометрия');
    expect(jsonLd(html)).toMatchObject({ inLanguage: 'en', url: `${ORIGIN}/stereometry/?lang=en` });
  });

  test('the explicit Russian document is canonical for its own address', () => {
    const file = resolve(BUILD_DIR, 'index.ru.html');
    test.skip(!existsSync(file), `no ${file} — build the project`);
    const html = readFileSync(file, 'utf8');

    expect(html).toContain('<html lang="ru">');
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/stereometry/?lang=ru" />`);
    expect(html).toContain(`<meta property="og:url" content="${ORIGIN}/stereometry/?lang=ru" />`);
  });
});

test.describe('the files crawlers ask for', () => {
  const files: [string, RegExp][] = [
    ['/robots.txt', /^text\/plain/],
    ['/sitemap.xml', /xml/],
    ['/favicon.svg', /^image\/svg\+xml/],
    ['/favicon.ico', /^image\/(x-icon|vnd\.microsoft\.icon)/],
    ['/apple-touch-icon.png', /^image\/png/],
    ['/og-image.png', /^image\/png/],
  ];
  for (const [path, type] of files) {
    test(`${path} is served with its own content type, not the application page`, async ({ page }) => {
      const response = await page.request.get(path);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toMatch(type);
    });
  }

  test('robots.txt keeps the API out and names the sitemap', async ({ page }) => {
    const text = await (await page.request.get('/robots.txt')).text();
    expect(text).toContain('Disallow: /api/');
    expect(text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });
});

test.describe('the introduction without an application', () => {
  // A visitor with no JavaScript, or one whose bundle never arrives, is the person the
  // introduction is for: it is hidden at first and revealed once the application has had its
  // three seconds. Everybody else is gone from it before it appears.
  test.use({ javaScriptEnabled: false });

  test('stays transparent at first and is shown after three seconds', async ({ page }) => {
    await page.goto('/', { waitUntil: 'commit' });
    const intro = page.locator('.site-intro');
    await expect(intro).toHaveCount(1);
    await expect(intro).toHaveCSS('opacity', '0');
    // Playwright retries until the animation has run its three-second delay.
    await expect(intro).toHaveCSS('opacity', '1', { timeout: 15_000 });
    await expect(intro.getByRole('heading', { level: 1 })).toHaveText('Стереометрия: чертёж и решение задач');
  });
});

test.describe('the page in a browser', () => {
  test('the introduction gives way to the application', async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await expect(page.locator('.site-intro')).toHaveCount(0);
    await expect(page.locator('.toolrail')).toBeVisible();
  });

  test('a visitor arriving by the language address gets the first-visit welcome', async ({ page }) => {
    await page.goto('/?lang=ru');
    await waitForScene(page, false);
    await expect(page.getByRole('dialog', { name: 'Знакомство с площадкой' })).toBeVisible();
  });

  test('any other parameter still keeps the welcome away', async ({ page }) => {
    await page.goto('/?lang=ru&auth=verified');
    await waitForScene(page, false);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
