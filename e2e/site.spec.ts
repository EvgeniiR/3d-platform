import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';
import { nextFrames, waitForScene } from './helpers';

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
    expect(html).toContain('<title>Solid geometry for teachers: drawings and step-by-step solutions</title>');
    expect(html).toContain('<h1>Solid geometry: drawings and solutions</h1>');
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

test.describe('what a crawler reads of the build', () => {
  // Googlebot reads only the first 2 MB of an HTML document and of each script or stylesheet
  // it loads; what lies beyond is not indexed. 1.9 MB leaves room for the file growing.
  const LIMIT = 1_900_000;

  test('the heading and the title come early in each document, and no file is past the limit', () => {
    test.skip(!existsSync(resolve(BUILD_DIR, 'index.html')), `no ${BUILD_DIR}/index.html — build the project`);
    for (const name of ['index.html', 'index.ru.html', 'index.en.html']) {
      const html = readFileSync(resolve(BUILD_DIR, name), 'utf8');
      expect(Buffer.byteLength(html), name).toBeLessThan(LIMIT);
      expect(Buffer.byteLength(html.slice(0, html.indexOf('<h1>'))), `${name} <h1>`).toBeLessThan(20_000);
      expect(Buffer.byteLength(html.slice(0, html.indexOf('<title>'))), `${name} <title>`).toBeLessThan(20_000);
    }
    const assets = resolve(BUILD_DIR, 'assets');
    for (const name of readdirSync(assets).filter((file) => /\.(js|css)$/.test(file))) {
      expect(statSync(resolve(assets, name)).size, name).toBeLessThan(LIMIT);
    }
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
    await expect(intro.getByText('Загрузка площадки…')).toBeHidden();
  });
});

test.describe('startup recovery', () => {
  test.use({ serviceWorkers: 'block' });

  for (const script of ['index', 'App']) {
    test(`a missing ${script} script offers a reload that opens the workspace`, async ({ page }) => {
      await page.route(`**/assets/${script}-*.js`, (route) => route.fulfill({ status: 404 }), { times: 1 });
      const address = '/?lang=ru#workspace';
      await page.goto(address);

      await expect(page.getByRole('alert')).toHaveText('Не удалось открыть площадку.');
      await expect(page.getByText('Загрузка площадки…')).toBeHidden();
      await page.getByRole('button', { name: 'Обновить страницу' }).click();

      await waitForScene(page);
      await expect(page).toHaveURL(address);
      await expect(page.locator('.site-intro')).toHaveCount(0);
    });
  }

  test('a pending entry script stops showing the loading message', async ({ page }) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    await page.clock.install();
    await page.route('**/assets/index-*.js', async (route) => {
      await pending;
      await route.continue();
    });
    try {
      await page.goto('/', { waitUntil: 'commit' });
      await expect(page.getByRole('status')).toHaveText('Загрузка площадки…');
      await page.clock.fastForward(12_000);
      await expect(page.getByRole('button', { name: 'Обновить страницу' })).toBeVisible();
      await expect(page.getByText('Загрузка площадки…')).toBeHidden();
    } finally {
      finish();
    }
    await waitForScene(page);
    await expect(page.locator('.site-intro')).toHaveCount(0);
  });

  test('an older page whose entry has expired opens the deployed build automatically', async ({ page }) => {
    const html = readFileSync(resolve(BUILD_DIR, 'index.html'), 'utf8');
    const old = html
      .replace(/(<meta name="site-build" content=")[^"]+/, '$1previous-build')
      .replace(/(src="\.\/assets\/)index-[^"]+/, '$1expired-entry.js');
    expect(old).toContain('content="previous-build"');
    expect(old).toContain('src="./assets/expired-entry.js"');
    const address = '/?lang=ru#workspace';
    await page.route('**/?lang=ru', (route) => route.fulfill({ contentType: 'text/html', body: old }), { times: 1 });
    await page.route('**/assets/expired-entry.js', (route) => route.fulfill({ status: 404 }));

    await page.goto(address);
    await waitForScene(page);
    await expect(page).toHaveURL(address);
    await expect(page.locator('.site-intro')).toHaveCount(0);
  });

  test('the same stale HTML can only trigger one automatic reload', async ({ page }) => {
    const html = readFileSync(resolve(BUILD_DIR, 'index.html'), 'utf8');
    const old = html.replace(/(<meta name="site-build" content=")[^"]+/, '$1previous-build');
    let navigations = 0;
    await page.route('**/?lang=ru', (route) => {
      navigations += 1;
      return route.fulfill({ contentType: 'text/html', body: old });
    });
    await page.route('**/assets/index-*.js', (route) => route.fulfill({ status: 404 }));

    const secondCheck = page.waitForResponse((response) => response.url().endsWith('/version.json') && navigations === 2);
    await page.goto('/?lang=ru');
    await (await secondCheck).finished();
    await expect(page.getByRole('button', { name: 'Обновить страницу' })).toBeVisible();
    await nextFrames(page);
    expect(navigations).toBe(2);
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
