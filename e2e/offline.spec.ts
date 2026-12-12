import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { waitForScene } from './helpers';

/**
 * The platform opens when the network does not answer.
 *
 * The preview server the rest of the suite runs against serves the application at the
 * root, and that is the one layout in which the interesting case cannot happen. In
 * production the page lives under `/stereometry/` and the bare domain answers with a
 * redirect to it (`infra/Caddyfile`) — a redirect an offline browser cannot follow, so a
 * worker registered only for its own folder still leaves a teacher at the error page.
 * That is why this spec brings up the production layout itself instead of reusing the
 * preview: the host is half of the behaviour under test.
 */

// The same folder the run built and is serving: with E2E_BUILD_DIR set — two runs sharing
// one working tree — plain `dist` is either absent, and the whole spec quietly skips, or it
// belongs to the other run, and this one checks a bundle it did not build.
const DIST = resolve(process.env.E2E_BUILD_DIR || 'dist');
/** Same path as `infra/Caddyfile` and `server/appPath.ts`; publications pin it forever. */
const APP_PATH = '/stereometry/';

/** The worker's store; the same name as in `public/sw.js`. */
const CACHE_NAME = 'stereometry-app-v2';
const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.html': 'text/html',
};

/** Answers as the deployed host does, and can start failing on demand. */
let server: Server;
let base: string;
let servedDirectory = DIST;
let failing = false;
/** The host accepts the page request and then says nothing: a network that is up but leads nowhere. */
let hanging = false;
/** Simulate a neighbor whose first byte takes longer than the stereometry worker's fallback. */
let slowMotion = false;
/** Marks the copy of the build the host serves, so that the test can tell a refreshed copy from the old one. */
let build = 'one';
/** Answers the host is still holding back; they are let go when the test is over. */
let held: Array<() => void> = [];

function releaseHeld(): void {
  const release = held;
  held = [];
  for (const answer of release) answer();
}

test.skip(!existsSync(resolve(DIST, 'index.html')), `no ${DIST}/index.html — build the project`);

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
    // A static page of the platform at the domain root, outside the application.
    if (pathname === '/privacy') {
      response.writeHead(200, { 'Content-Type': 'text/html' });
      response.end('<!doctype html><title>Privacy</title><p>the privacy policy</p>');
      return;
    }
    if (pathname === '/motion') {
      response.writeHead(308, { Location: '/motion/' });
      response.end();
      return;
    }
    if (pathname === '/motion/assets/entry.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
      response.end('document.body.dataset.product = "motion";');
      return;
    }
    if (pathname === '/motion/api/health') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end('{"ok":true}');
      return;
    }
    if (pathname === '/motion/' || pathname === '/motion/lesson') {
      const serve = () => {
        if (response.destroyed) return;
        response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
        response.end('<!doctype html><body><h1>Motion</h1><script src="/motion/assets/entry.js"></script>');
      };
      if (slowMotion) setTimeout(serve, 3500);
      else serve();
      return;
    }
    if (!pathname.startsWith(APP_PATH)) {
      response.writeHead(308, { Location: APP_PATH });
      response.end();
      return;
    }
    const file = pathname.slice(APP_PATH.length) || 'index.html';
    if (failing && file === 'index.html') {
      response.writeHead(502, { 'Content-Type': 'text/html' });
      response.end('<!doctype html><title>Bad gateway</title>the deploy is broken');
      return;
    }
    const servedFile = resolve(servedDirectory, file);
    if (!existsSync(servedFile)) {
      response.writeHead(404, { 'Content-Type': 'text/plain' });
      response.end('not found');
      return;
    }
    const serve = () => {
      response.writeHead(200, {
        'Content-Type': CONTENT_TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream',
        // The production host lets a browser keep the hashed files for a year, and a browser
        // that does so could open them offline without the worker. Here nothing may be kept
        // by the browser, so that the worker's store is the only thing the offline opens below can use.
        ...(file.startsWith('assets/') ? { 'Cache-Control': 'no-store' } : {}),
        // The worker lies in the application folder and serves the whole domain.
        ...(file === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
      });
      response.end(file === 'index.html' ? `${readFileSync(servedFile, 'utf8')}<!--build:${build}-->` : readFileSync(servedFile));
    };
    if (hanging && file === 'index.html') {
      held.push(() => {
        if (!response.destroyed) serve();
      });
      return;
    }
    serve();
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The host did not start');
  base = `http://127.0.0.1:${address.port}`;
});

// The failing-host test leaves the switch on; every test starts with a healthy host.
test.beforeEach(() => {
  failing = false;
  hanging = false;
  slowMotion = false;
  build = 'one';
  servedDirectory = DIST;
});

test.afterEach(() => {
  hanging = false;
  releaseHeld();
});

test.afterAll(async () => {
  failing = false;
  hanging = false;
  releaseHeld();
  server.closeAllConnections();
  await new Promise<void>((closed) => server.close(() => closed()));
});

/** A controlled client proves that activation and its cache cleanup finished. */
async function waitForWorker(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

/** Opens the platform once, so that the worker is active and the page is stored. */
async function visitAndStore(page: Page): Promise<void> {
  await page.goto(`${base}${APP_PATH}`);
  await waitForScene(page);
  await waitForWorker(page);
}

test('the stored page opens after the network is gone', async ({ page }) => {
  await visitAndStore(page);

  await page.context().setOffline(true);
  await page.goto(`${base}${APP_PATH}`);

  // The scene is drawn by the scripts and the stylesheet under `assets/`, which the host
  // above allows nobody but the worker to keep: this fails when they were not stored.
  await waitForScene(page);
});

test('a restored page still opens from the outgoing assets after a deploy', async ({ page }, testInfo) => {
  const previous = testInfo.outputPath('outgoing-build');
  servedDirectory = testInfo.outputPath('published');
  cpSync(DIST, previous, { recursive: true });
  const index = readFileSync(resolve(previous, 'index.html'), 'utf8');
  const entry = index.match(/src="\.\/(assets\/index-[^"]+)"/)?.[1];
  if (!entry) throw new Error('The built page must reference its entry module');
  const outgoingEntry = 'assets/previous-entry.js';
  renameSync(resolve(previous, entry), resolve(previous, outgoingEntry));
  const manifest = resolve(previous, 'precache.json');
  writeFileSync(manifest, readFileSync(manifest, 'utf8').replace(entry, outgoingEntry));
  const previousPage = index.replace(entry, outgoingEntry);
  for (const html of ['index.html', 'index.ru.html', 'index.en.html']) {
    const file = resolve(previous, html);
    writeFileSync(file, readFileSync(file, 'utf8').replace(entry, outgoingEntry));
  }

  for (const release of [previous, DIST]) {
    execFileSync(process.execPath, ['infra/publish-static.mjs', release, servedDirectory]);
  }
  // The browser restores HTML from before the deploy, while every file request goes to the now-current host.
  const address = `${base}${APP_PATH}`;
  await page.route(address, (route) => route.fulfill({ contentType: 'text/html', body: previousPage }), { times: 1 });
  const restoredEntry = page.waitForResponse(`${address}${outgoingEntry}`);
  await page.goto(address);
  expect((await restoredEntry).status()).toBe(200);
  await waitForScene(page);
});

/**
 * The page names only its entry script; the application itself, the solver, the 3D library and
 * the pictures are reached by dynamic imports and from scripts. The build's own list is what
 * says what an offline open needs, and the worker must hold all of it after one visit.
 */
test('every file the build lists is stored, and a file it no longer lists is dropped', async ({ page }) => {
  await visitAndStore(page);
  const listed = (JSON.parse(readFileSync(resolve(DIST, 'precache.json'), 'utf8')) as { assets: string[] }).assets;
  expect(listed.length).toBeGreaterThan(10);
  const storedAssets = () =>
    page.evaluate(async (name) => {
      const keys = await (await caches.open(name)).keys();
      return keys
        .map((request) => new URL(request.url).pathname)
        .filter((path) => path.includes('/assets/'))
        .sort();
    }, CACHE_NAME);
  expect(await storedAssets()).toEqual(listed.map((name) => `${APP_PATH}${name}`).sort());

  const stale = `${APP_PATH}assets/old-0123abcd.js`;
  await page.evaluate(
    async ([name, url]) => {
      await (await caches.open(name)).put(url, new Response('stale', { headers: { 'Content-Type': 'text/javascript' } }));
    },
    [CACHE_NAME, stale],
  );
  expect(await storedAssets()).toContain(stale);
  // A page refresh from the network is when the worker reconciles its store with the list.
  await page.reload();
  await waitForScene(page);
  await expect.poll(storedAssets).not.toContain(stale);
});

/**
 * The address a teacher types. Without the widened scope the browser never reaches the
 * worker here: it is still trying to follow the redirect the domain root answers with.
 */
test('the bare domain opens the stored page', async ({ page }) => {
  await visitAndStore(page);

  await page.context().setOffline(true);
  await page.goto(base);

  await waitForScene(page);
  // The application answers at its own address: a share link is built from the path.
  expect(new URL(page.url()).pathname).toBe(APP_PATH);
});

/**
 * The way everyone arrives. With the worker in charge of the whole domain, the redirect
 * the root answers with now passes through it, and the worker must let it through
 * untouched: an opaque redirect is not a page and cannot be stored as one.
 */
test('the bare domain still redirects to the platform while online', async ({ page }) => {
  await visitAndStore(page);

  await page.goto(base);

  await waitForScene(page);
  expect(new URL(page.url()).pathname).toBe(APP_PATH);
});

test('offline stereometry entry addresses preserve the presentation and language', async ({ page }) => {
  await visitAndStore(page);
  await page.context().setOffline(true);

  const deepLink = '?lang=en#presentation=projection';
  for (const entry of ['/', APP_PATH.slice(0, -1), `${APP_PATH}index.en.html`, APP_PATH]) {
    await page.goto(`${base}${entry}${deepLink}`);
    await expect(page).toHaveURL(`${base}${APP_PATH}${deepLink}`);
    await expect(page.locator('.present__title')).toHaveAttribute('data-step', 'open');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  }
});

test('the root-based preview also opens an offline presentation', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await waitForWorker(page);
  await page.context().setOffline(true);

  await page.goto('/?lang=en#presentation=projection');
  await expect(page.locator('.present__title')).toHaveAttribute('data-step', 'open');
});

test('motion and legal pages follow the network beside an installed stereometry worker', async ({ page }) => {
  await visitAndStore(page);

  await page.goto(`${base}/motion`);
  await expect(page).toHaveURL(`${base}/motion/`);
  await expect(page.locator('body')).toHaveAttribute('data-product', 'motion');
  expect(await page.evaluate(async () => (await fetch('/motion/api/health')).json())).toEqual({ ok: true });

  slowMotion = true;
  await page.goto(`${base}/motion/lesson`);
  await expect(page).toHaveURL(`${base}/motion/lesson`);
  await expect(page.getByRole('heading', { name: 'Motion' })).toBeVisible();

  await page.context().setOffline(true);
  for (const path of ['/motion', '/motion/', '/motion/lesson', '/motion/api/health', '/privacy']) {
    await expect(page.goto(`${base}${path}`)).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/);
  }
});

test('activation retires only the old stereometry cache and offline lookups use the active cache', async ({ page }) => {
  const retired = 'stereometry-shell-v1';
  const neighboring = ['motion-app-v1', 'stereometry-app-preview'];
  const manifest = JSON.parse(readFileSync(resolve(DIST, 'precache.json'), 'utf8')) as { assets: string[] };
  const entry = manifest.assets.find((asset) => asset.startsWith('assets/index-') && asset.endsWith('.js'));
  if (!entry) throw new Error('The built page must have an entry module');

  await page.goto(`${base}/privacy`);
  await page.evaluate(
    async ({ neighboring, retired, appPath, entry }) => {
      for (const name of [retired, ...neighboring]) {
        const cache = await caches.open(name);
        await cache.put(appPath, new Response('<h1>Other cache</h1>', { headers: { 'Content-Type': 'text/html' } }));
        await cache.put(
          appPath + entry,
          new Response('throw Error("Other cache");', {
            headers: { 'Content-Type': 'text/javascript' },
          }),
        );
      }
    },
    { neighboring, retired, appPath: APP_PATH, entry },
  );

  await visitAndStore(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names).toEqual(expect.arrayContaining([...neighboring, CACHE_NAME]));
  expect(names).not.toContain(retired);
  for (const name of neighboring) {
    expect(
      await page.evaluate(
        async ({ name, appPath }) => {
          const stored = await (await caches.open(name)).match(appPath);
          return stored?.text();
        },
        { name, appPath: APP_PATH },
      ),
    ).toBe('<h1>Other cache</h1>');
  }

  await page.context().setOffline(true);
  await page.reload();
  await waitForScene(page);
});

/**
 * A deploy in progress answers 502, and that answer is a page too. Storing it would
 * replace the copy that still works with the failure the copy exists to survive.
 */
test('a failing host does not replace the stored page', async ({ page }) => {
  await visitAndStore(page);

  failing = true;
  await page.goto(`${base}${APP_PATH}`);
  await expect(page.locator('body')).toContainText('the deploy is broken');

  await page.context().setOffline(true);
  await page.goto(base);

  await waitForScene(page);
});

/**
 * A connection that is up and leads nowhere — a school Wi-Fi without internet, a captive
 * portal — neither answers nor fails, and a browser may wait on it for minutes. The stored
 * page must open anyway, within the worker's patience, and the request that is still
 * pending must refresh the copy once it completes.
 */
test('a host that does not answer opens the stored page, and the late answer refreshes it', async ({ page }) => {
  await visitAndStore(page);
  const storedBuild = () =>
    page.evaluate(async (name) => {
      const stored = await (await caches.open(name)).match(`${location.origin}/stereometry/`);
      const text = stored ? await stored.text() : '';
      return /<!--build:(\w+)-->/.exec(text)?.[1] ?? null;
    }, CACHE_NAME);
  expect(await storedBuild()).toBe('one');

  hanging = true;
  build = 'two';
  const started = Date.now();
  await page.goto(`${base}${APP_PATH}`, { waitUntil: 'domcontentloaded' });
  // The patience is three seconds; the rest is the page loading, with a wide margin for a slow machine.
  expect(Date.now() - started).toBeLessThan(15_000);
  await waitForScene(page);
  // What opened is the old copy: the host has still not answered.
  expect(await storedBuild()).toBe('one');

  // The host recovers: the request that was left running completes and refreshes the store
  // for the next open.
  releaseHeld();
  await expect.poll(storedBuild).toBe('two');
});

/**
 * The same, from the bare domain a teacher types: the root answers with its redirect at once,
 * and the application page the redirect leads to is what hangs.
 */
test('a host that does not answer the bare domain still opens the platform at its own address', async ({ page }) => {
  await visitAndStore(page);

  hanging = true;
  await page.goto(base, { waitUntil: 'domcontentloaded' });

  await waitForScene(page);
  expect(new URL(page.url()).pathname).toBe(APP_PATH);
});

/**
 * The worker's scope is the whole origin, so the privacy policy and the terms also pass
 * through it. Only the application page is the offline copy: a policy stored in its place
 * would open instead of the platform the next time the network is gone.
 */
test('another page of the domain does not replace the stored application', async ({ page }) => {
  await visitAndStore(page);

  await page.goto(`${base}/privacy`);
  await expect(page.locator('body')).toContainText('the privacy policy');

  await page.context().setOffline(true);
  await page.goto(base);

  await waitForScene(page);
  expect(new URL(page.url()).pathname).toBe(APP_PATH);
});
