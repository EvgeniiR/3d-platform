/*
 * Service worker: the platform opens even when the network does not answer.
 *
 * The build is a single self-contained `index.html` (`vite.config.ts`), so exactly one
 * document has to be kept: the code, the styles and the KaTeX fonts already live inside it.
 * There is no asset manifest to go stale, and nothing to precache besides the page.
 *
 * Network first, cache as the fallback. While there is a connection the teacher always
 * gets the freshly deployed build and the stored copy is refreshed behind it; the moment
 * the network is gone, the last known good copy is served instead of the browser's error
 * page. A network that is up but does not answer is treated the same way once it has had
 * three seconds (D-089): the request is not abandoned, and if it completes it refreshes the
 * copy for the next open.
 *
 * The worker is served next to the page — `/stereometry/sw.js` in production, `/sw.js`
 * under `npm run dev` and `npm run preview` — so `./` is the application root in every
 * environment. Its scope is widened to the whole origin by `Service-Worker-Allowed`
 * (`infra/Caddyfile`), because the bare domain answers with a redirect to the application
 * path, and a redirect is exactly what a browser with no network cannot follow.
 */
const CACHE_NAME = 'stereometry-shell-v1';
const APP_SHELL_URL = new URL('./', self.location).href;
const APP_SHELL_PATH = new URL(APP_SHELL_URL).pathname;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(APP_SHELL_URL)));
});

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
      if (copy) await (await caches.open(CACHE_NAME)).put(APP_SHELL_URL, copy);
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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Only page openings. The application is one file: there are no separate scripts or
  // styles that would be worth storing on their own.
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  // The server speaks for itself. A request to the API that fails has to fail as a
  // request, not quietly turn into the page.
  if (new URL(request.url).pathname.startsWith('/api/')) return;
  event.respondWith(answer(event));
});
