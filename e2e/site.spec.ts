import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';
import { libraryButton, libraryDialog, nextFrames, waitForScene, waitForSavedDraft } from './helpers';

/**
 * What a search crawler, a link preview and a first-time visitor from a search result get.
 *
 * The crawler of a search engine that barely runs scripts reads the raw document, so these
 * checks fetch it without a browser page. The language addresses `?lang=ru|en` are routed
 * to their own files by the host (`infra/Caddyfile`) and the preview server.
 */

const BUILD_DIR = resolve(process.env.E2E_BUILD_DIR || 'dist');
const ORIGIN = 'https://mathplatform.app';

function jsonLd(html: string): Record<string, unknown> {
  const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  expect(match, 'the page carries structured data').not.toBeNull();
  return JSON.parse(match![1]);
}

test.describe('the raw document', () => {
  test('the startup recovery manifest identifies the deployed page', async ({ page }) => {
    const manifest = await page.request.get('/version.json');
    expect(manifest.ok()).toBe(true);
    const { buildId } = await manifest.json();
    expect(buildId).toMatch(/^[a-f0-9-]+$/);
    expect(await (await page.request.get('/')).text()).toContain(`<meta name="site-build" content="${buildId}"`);
  });

  test('the bare address is a Russian, indexable page with its own introduction inside #root', async ({ page }) => {
    const response = await page.request.get('/');
    expect(response.status()).toBe(200);
    const html = await response.text();

    expect(html).toContain('<html lang="ru">');
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/stereometry/?lang=ru" />`);
    expect(html).toContain(`<meta property="og:image" content="${ORIGIN}/stereometry/og-image.png" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="ru" href="${ORIGIN}/stereometry/?lang=ru" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${ORIGIN}/stereometry/?lang=en" />`);
    expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${ORIGIN}/stereometry/?lang=ru" />`);
    expect(jsonLd(html)).toMatchObject({ '@type': 'WebApplication', inLanguage: 'ru', url: `${ORIGIN}/stereometry/?lang=ru` });

    const root = /<div id="root">([\s\S]*?)<\/div>/.exec(html);
    expect(root, '#root holds the introduction').not.toBeNull();
    expect(root![1]).toContain('<h1>Стереометрия онлайн для 10–11 классов и ЕГЭ</h1>');
    expect(root![1]).toContain('Точные ответы: дроби, корни и π без округления.');
  });

  test('the English document of the build is English and canonical for its own address', () => {
    const file = resolve(BUILD_DIR, 'index.en.html');
    test.skip(!existsSync(file), `no ${file} — build the project`);
    const html = readFileSync(file, 'utf8');

    expect(html).toContain('<html lang="en">');
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/stereometry/?lang=en" />`);
    expect(html).toContain('<title>Solid Geometry Drawing Tool – 3D Shapes and Cross Sections</title>');
    expect(html).toContain('<h1>Draw 3D shapes and solve solid geometry problems</h1>');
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
    ['/og-image.en.png', /^image\/png/],
    ['/pages.xml', /xml/],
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
  test.use({ javaScriptEnabled: false, viewport: { width: 360, height: 800 } });

  test('shows a useful page and the complete path to an exercise before any scripts run', async ({ page }) => {
    await page.goto('/');
    const intro = page.locator('.site-intro');
    await expect(intro).toHaveCSS('opacity', '1');
    await expect(intro.getByRole('heading', { level: 1 })).toHaveText('Стереометрия онлайн для 10–11 классов и ЕГЭ');
    await expect(page.getByRole('status')).toHaveCount(0);
    await intro.getByRole('link', { name: 'Шаблоны фигур' }).click();
    await expect(page.locator('.gallery svg').first()).toBeVisible();
    await page.getByRole('link', { name: 'Задачник', exact: true }).click();
    await page.getByRole('link', { name: /^Куб в 3D/ }).click();
    await page.locator('a.action').click();
    await expect(page.locator('.statement')).toContainText('В кубе');
    await expect(page.getByRole('img')).toBeVisible();
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.statement')).toContainText('In cube');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.goto('/?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Draw 3D shapes and solve solid geometry problems');
    await expect(page.getByRole('link', { name: 'Problem bank' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    expect((await page.request.get('/problems/unknown-exercise/')).status()).toBe(404);
  });
});

test('a built-in exercise opens a preview without replacing the current draft', async ({ page }) => {
  await page.goto('/?lang=ru#workspace');
  await waitForScene(page);
  const title = page.getByLabel('Название задачи', { exact: true });
  await title.fill('Current lesson');
  await waitForSavedDraft(page, 'Current lesson');
  await page.goto('/problems/cube-diagonals-perpendicular/');
  const statement = await page.locator('.statement').innerText();
  await page.locator('a.action').click();
  await expect(page.locator('.catalog-statement')).toHaveText(statement);
  await expect(title).toHaveValue('Current lesson');
});

test.describe('startup recovery', () => {
  test.use({ serviceWorkers: 'block' });

  test('a reload keeps the fallback out of view and tab order until the English board is ready', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('stereometry.locale', 'en'));
    await page.goto('/#workspace');
    await expect(page.locator('.toolrail')).toBeVisible();
    let resume!: () => void;
    const pending = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route('**/assets/index-*.js', async (route) => {
      await pending;
      await route.continue();
    });
    try {
      await page.reload({ waitUntil: 'commit' });
      await expect(page.locator('#site-loading')).toBeAttached();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page).toHaveTitle(/Solid Geometry/);
      await expect(page.locator('.site-intro')).toBeHidden();
      await expect(page.getByRole('link')).toHaveCount(0);
      await expect(page.getByRole('status')).toHaveText('Loading the platform…', { useInnerText: true });
      await expect(page.getByRole('status')).toHaveCSS('opacity', '1');
      await expect(page.locator('.site-intro')).toBeHidden();
    } finally {
      resume();
    }
    await expect(page.locator('.toolrail')).toBeVisible();
    await expect(page.locator('.site-boot')).toHaveCount(0);
  });

  test('a missing script keeps the saved English choice for recovery on the bare address', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('stereometry.locale', 'en'));
    await page.route('**/assets/index-*.js', (route) => route.fulfill({ status: 404 }));
    await page.goto('/');
    await expect(page.getByRole('alert')).toHaveText('The platform couldn’t open.', { useInnerText: true });
    await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
    await expect(page.getByRole('link')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Problem bank' })).toHaveAttribute('href', './en/library/');
    await expect(page.locator('.site-intro')).toBeHidden();
  });

  for (const script of ['index', 'App']) {
    test(`a missing ${script} script offers a reload that opens the workspace`, async ({ page }) => {
      await page.route(`**/assets/${script}-*.js`, (route) => route.fulfill({ status: 404 }), { times: 1 });
      const address = '/?lang=ru#workspace';
      await page.goto(address);

      await expect(page.getByRole('alert')).toHaveText('Не удалось открыть площадку.', { useInnerText: true });
      await expect(page.getByRole('link')).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Задачник' })).toHaveAttribute('href', './library/');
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
      await expect(page.getByRole('status')).toHaveText('Загрузка площадки…', { useInnerText: true });
      await expect(page.locator('.site-intro')).toBeHidden();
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
  test('an open lesson stays on its build through reconnect and continued use', async ({ page }) => {
    await page.clock.install();
    let checks = 0;
    await page.route('**/version.json', (route) => {
      checks++;
      return route.fulfill({ json: { buildId: 'next-build' } });
    });
    await page.goto('/');
    await waitForScene(page);
    await page.clock.fastForward(5 * 60_000);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('focus'));
    });
    await libraryButton(page).click();
    await expect(libraryDialog(page)).toBeVisible();
    expect(checks).toBe(0);
  });

  test('the application opens with a link to the public problem bank', async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await expect(page.locator('.site-intro')).toHaveCount(0);
    await expect(page.locator('.toolrail')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Обзор фигуры', level: 2 })).toHaveCount(1);
    const link = page.getByRole('link', { name: 'Задачник по стереометрии' });
    await expect(link).toBeVisible();
    const opened = page.waitForEvent('popup');
    await link.click();
    const book = await opened;
    await expect(book).toHaveURL(/\/library\/$/);
    await expect(book.locator('h1')).toContainText('Задачи по стереометрии');
    await book.close();
    await expect(page.locator('.viewport canvas').first()).toBeVisible();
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

test('the generated site links every canonical address in the sitemap, with matching metadata and translations', () => {
  const root = BUILD_DIR;
  const base = ORIGIN + '/stereometry/';
  const xml = readFileSync(resolve(root, 'pages.xml'), 'utf8');
  const urls = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1]);
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  const links = new Map<string, string[]>();
  const start = base + '?lang=ru';
  const pages = new Set(urls);
  expect(pages.size).toEqual(urls.length);
  expect(pages.has(start)).toBe(true);
  for (const url of urls) {
    const path = url.slice(base.length);
    const file = path === '?lang=en' ? 'index.en.html' : path === '?lang=ru' ? 'index.html' : path + 'index.html';
    const html = readFileSync(resolve(root, file), 'utf8');
    const title = html.match(/<title>(.*?)<\/title>/)?.[1];
    const description = html.match(/name="description" content="([^"]+)"/)?.[1];
    if (!title || !description || titles.has(title) || descriptions.has(description))
      throw new Error('Missing or repeated metadata on ' + url);
    titles.add(title);
    descriptions.add(description);
    const data = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)![1]);
    const lang = path.startsWith('en/') || path === '?lang=en' ? 'en' : 'ru';
    expect([data.url, data.inLanguage], url).toEqual([url, lang]);
    expect(html.match(/<h1>/g), url).toHaveLength(1);
    expect(html, url).toContain(`rel="canonical" href="${url}"`);
    expect(html, url).toContain(`property="og:url" content="${url}"`);
    for (const code of ['ru', 'en', 'x-default']) {
      const to = path.startsWith('?') ? '?lang=' + (code === 'en' ? 'en' : 'ru') : (code === 'en' ? 'en/' : '') + path.replace(/^en\//, '');
      expect(html, url).toContain(`hreflang="${code}" href="${base + to}"`);
      expect(pages.has(base + to), url).toBe(true);
    }
    links.set(
      url,
      Array.from(html.matchAll(/<a [^>]*href="([^"]+)"/g), (m) => new URL(m[1].replace(/&amp;/g, '&'), url).href).filter(
        (target) => target.startsWith(base) && !target.includes('community/') && !target.includes('#') && !target.includes('&lesson='),
      ),
    );
  }
  const reached = new Set([start]);
  for (const from of reached) for (const to of links.get(from) ?? []) reached.add(to);
  expect([...reached].sort()).toEqual([...pages].sort());
  for (const image of ['og-image.png', 'og-image.en.png']) {
    const png = readFileSync(resolve(root, image));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  }
});
