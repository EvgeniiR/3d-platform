import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

/** Answers as the deployed host does, and can start failing on demand. */
let server: Server;
let base: string;
let failing = false;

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
    response.writeHead(200, {
      'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html',
      // The worker lies in the application folder and serves the whole domain.
      ...(file === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
    });
    response.end(readFileSync(resolve(DIST, file)));
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The host did not start');
  base = `http://127.0.0.1:${address.port}`;
});

// The failing-host test leaves the switch on; every test starts with a healthy host.
test.beforeEach(() => {
  failing = false;
});

test.afterAll(async () => {
  failing = false;
  await new Promise<void>((closed) => server.close(() => closed()));
});

/** Opens the platform once, so that the worker is active and the page is stored. */
async function visitAndStore(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(`${base}${APP_PATH}`);
  await waitForScene(page);
  // Active, not merely registered: the page is stored by the worker's install step.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
}

test('the stored page opens after the network is gone', async ({ page }) => {
  await visitAndStore(page);

  await page.context().setOffline(true);
  await page.goto(`${base}${APP_PATH}`);

  await waitForScene(page);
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
