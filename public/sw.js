/*
 * Service worker: the platform opens even when the network does not answer.
 *
 * The build is the page plus hashed files under `assets/` (`vite.config.ts`): the scripts, the
 * stylesheet and the help pictures. Two things are kept. The page document is fetched network
 * first (below). The hashed files are kept from `precache.json`, the build's own list of
 * them: the page names only its entry, and the rest are reached by dynamic imports and from
 * scripts, so nothing but the list can say what an offline open needs. The files are stored
 * on install and after every page refresh, those no longer listed are dropped, and the
 * stored ones are served cache first — a hashed name never changes its content, and a missing
 * one falls through to the network.
 *
 * Network first for the page, cache as the fallback. While there is a connection the teacher
 * always gets the freshly deployed build and the stored copy is refreshed behind it; the
 * moment the network is gone, the last known good copy is served instead of the browser's
 * error page. A network that is up but does not answer is treated the same way once it has had
 * three seconds (D-089): the request is not abandoned, and if it completes it refreshes the
 * copy for the next open.
 *
 * The worker is served next to the page — `/stereometry/sw.js` in production, `/sw.js`
 * under `npm run dev` and `npm run preview` — so `./` is the application root in every
 * environment. Its scope is widened to the whole origin by `Service-Worker-Allowed`
 * (`infra/Caddyfile`), because the bare domain answers with a redirect to the application
 * path, and a redirect is exactly what a browser with no network cannot follow. The worker
 * answers only the application entry addresses and assets within that scope.
 */
const CACHE_NAME = 'stereometry-app-v2';
const CACHE_MATCH = { cacheName: CACHE_NAME, ignoreVary: true };
const APP_SHELL_URL = new URL('./', self.location).href;
const { origin: APP_ORIGIN, pathname: APP_SHELL_PATH } = new URL(APP_SHELL_URL);
const ENTRY_PATHS = new Set([
  '/',
  APP_SHELL_PATH,
  APP_SHELL_PATH.slice(0, -1),
  ...['index.html', 'index.ru.html', 'index.en.html'].map((file) => APP_SHELL_PATH + file),
]);
const ASSET_PREFIX = new URL('./assets/', self.location).pathname;
const MANIFEST_URL = new URL('./precache.json', self.location).href;

function isAppAsset(url) {
  return url.origin === APP_ORIGIN && url.pathname.startsWith(ASSET_PREFIX);
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const page = await fetch(APP_SHELL_URL);
      if (!worthStoring(page)) throw new Error('The stereometry page is unavailable');
      await cache.put(APP_SHELL_URL, page);
      // The files are fetched on the next refresh if this attempt fails, so the page itself
      // is what the installation depends on.
      await keepAssets(cache).catch(() => {});
    }),
  );
});

/**
 * Stores the files the build lists that are not stored yet and drops the stored ones it no
 * longer lists. Without a readable list nothing is dropped: the development server answers
 * the same address with the page, and an outage must not empty the store.
 */
async function keepAssets(cache) {
  const response = await fetch(MANIFEST_URL, { cache: 'no-store' });
  if (!response.ok) return;
  const { assets } = await response.json();
  if (!Array.isArray(assets)) return;
  const wanted = new Set(assets
    .filter((name) => typeof name === 'string' && name.startsWith('assets/'))
    .map((name) => new URL(name, self.location))
    .filter(isAppAsset)
    .map((url) => url.href));
  const stored = new Set((await cache.keys()).map((request) => request.url));
  await Promise.all([...stored]
    .filter((url) => isAppAsset(new URL(url)) && !wanted.has(url))
    .map((url) => cache.delete(url)));
  await Promise.all([...wanted].filter((url) => !stored.has(url)).map(async (url) => {
    const asset = await fetch(url, { priority: 'low' });
    if (asset.ok && isAppAsset(new URL(asset.url))
      && !(asset.headers.get('content-type') || '').includes('text/html')) {
      await cache.put(url, asset);
    }
  }));
}

self.addEventListener('activate', (event) => {
  // The old single-file build used this cache. All other cache names may belong to other apps.
  event.waitUntil(
    caches.delete('stereometry-shell-v1').then(() => self.clients.claim()),
  );
});

/**
 * How long the network gets before a stored copy is served instead. Three seconds is longer
 * than a slow but working connection needs to start the answer and far shorter than the
 * minutes a browser may wait on a connection that is up but leads nowhere (a school Wi-Fi
 * without internet, a captive portal).
 */
const NETWORK_PATIENCE_MS = 3000;
const PATIENCE_OVER = Symbol('patience over');

/** Only the application page is kept, and only when it is a page worth returning to. */
function worthStoring(response) {
  if (!response.ok) return false;
  const url = new URL(response.url);
  return url.origin === APP_ORIGIN && url.pathname === APP_SHELL_PATH;
}

async function answer(event, url) {
  const { request } = event;
  // The stored copy is looked up beside the request, not after it fails. Keys are written and
  // read as the same bare URL, but the stored answer carries `Vary: Accept-Encoding` from the
  // compressing host: matching on it would turn a present copy into a browser error, which is
  // the very failure this file removes.
  const stored = caches.match(APP_SHELL_URL, CACHE_MATCH).catch(() => undefined);

  // The request is never abandoned: it outlives the answer given to the page and, if it
  // completes, refreshes the copy for the next open. The copy is taken before the response is
  // handed on, so that reading one body cannot lock the other.
  const network = fetch(request).then((response) => ({
    response,
    copy: worthStoring(response) ? response.clone() : null,
  }));
  event.waitUntil(network.then(
    async ({ copy }) => {
      if (!copy) return;
      const cache = await caches.open(CACHE_NAME);
      await cache.put(APP_SHELL_URL, copy);
      await keepAssets(cache);
    },
    () => {},
  ).catch(() => {}));

  // A network that neither answers nor fails counts as no network, but only when there is
  // something to open instead: without a stored copy the page waits for the network, as the
  // browser would without a worker. A timer that wins cannot be taken back, so it starts only
  // once the lookup has said there is a copy.
  let timer;
  const patience = stored.then((cached) => (cached
    ? new Promise((resolve) => { timer = setTimeout(resolve, NETWORK_PATIENCE_MS, PATIENCE_OVER); })
    : new Promise(() => {})));
  try {
    const first = await Promise.race([network, patience]);
    clearTimeout(timer);
    if (first !== PATIENCE_OVER) return first.response;
  } catch (offline) {
    clearTimeout(timer);
    if (!(await stored)) throw offline;
  }
  return fromStore(url, await stored);
}

/** A share link uses the page path (`src/app/share.ts`), so open the stored copy at its canonical address. */
function fromStore(url, cached) {
  if (url.pathname === APP_SHELL_PATH) return cached;
  const canonical = new URL(APP_SHELL_URL);
  canonical.search = url.search;
  return Response.redirect(canonical, 302);
}

/** A stored hashed file as is; anything else, and anything missing, from the network. */
async function assetAnswer(request) {
  // `ignoreVary` for the reason given in `answer`: the stored file carries `Vary: Accept-Encoding`.
  const stored = await caches.match(request, CACHE_MATCH).catch(() => undefined);
  return stored || fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== APP_ORIGIN) return;
  if (request.mode === 'navigate') {
    if (ENTRY_PATHS.has(url.pathname)) event.respondWith(answer(event, url));
  } else if (isAppAsset(url)) {
    event.respondWith(assetAnswer(request));
  }
});
