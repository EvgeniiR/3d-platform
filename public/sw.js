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
 * path, and a redirect is exactly what a browser with no network cannot follow.
 */
const CACHE_NAME = 'stereometry-app-v2';
const APP_SHELL_URL = new URL('./', self.location).href;
const APP_SHELL_PATH = new URL(APP_SHELL_URL).pathname;
const ASSET_PREFIX = new URL('./assets/', self.location).pathname;
const MANIFEST_URL = new URL('./precache.json', self.location).href;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.add(APP_SHELL_URL);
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
  const wanted = new Set(assets.filter((name) => typeof name === 'string' && name.startsWith('assets/'))
    .map((name) => new URL(name, self.location).href));
  const stored = new Set((await cache.keys()).map((request) => request.url));
  await Promise.all([...stored]
    .filter((url) => new URL(url).pathname.startsWith(ASSET_PREFIX) && !wanted.has(url))
    .map((url) => cache.delete(url)));
  await Promise.all([...wanted].filter((url) => !stored.has(url)).map(async (url) => {
    const asset = await fetch(url);
    if (isStorableAsset(asset)) await cache.put(url, asset);
  }));
}

/** A file, not the page a host answers with for an address it does not know. */
function isStorableAsset(response) {
  return response.ok && !(response.headers.get('content-type') || '').includes('text/html');
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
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
  // The scope is the whole origin, so the privacy policy and the terms pass through here
  // too, and storing them would make the offline application open as a policy. The final
  // address decides: it also admits the bare domain, which the host redirected to the
  // application, and the `?lang=` addresses, whose path is the same. A 502 from a deploy in
  // progress, or the opaque answer of a redirect, must not replace the copy that still works
  // offline either.
  return response.ok && new URL(response.url).pathname === APP_SHELL_PATH;
}

async function answer(event) {
  const { request } = event;
  // The stored copy is looked up beside the request, not after it fails. Keys are written and
  // read as the same bare URL, but the stored answer carries `Vary: Accept-Encoding` from the
  // compressing host: matching on it would turn a present copy into a browser error, which is
  // the very failure this file removes.
  const stored = caches.match(APP_SHELL_URL, { ignoreVary: true }).catch(() => undefined);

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
  return fromStore(request, await stored);
}

/** The stored page, at its own address even when the request was for another one. */
function fromStore(request, cached) {
  if (new URL(request.url).pathname === APP_SHELL_PATH) return cached;
  // The bare domain, and any other address the host would have redirected: the application
  // answers, but at its own address. A share link is built from `location.pathname`
  // (`src/app/share.ts`), so the address has to stay canonical.
  return Response.redirect(APP_SHELL_URL, 302);
}

/** A stored hashed file as is; anything else, and anything missing, from the network. */
async function assetAnswer(request) {
  // `ignoreVary` for the reason given in `answer`: the stored file carries `Vary: Accept-Encoding`.
  const stored = await caches.match(request, { ignoreVary: true }).catch(() => undefined);
  return stored || fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const { pathname } = new URL(request.url);
  // The server speaks for itself. A request to the API that fails has to fail as a
  // request, not quietly turn into the page.
  if (pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(answer(event));
  else if (pathname.startsWith(ASSET_PREFIX)) event.respondWith(assetAnswer(request));
});
