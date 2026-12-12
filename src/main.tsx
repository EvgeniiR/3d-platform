import { type ComponentType, lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { notePageStart, sessionStore } from './app/crashRecovery';
import { startAuthCheck } from './auth/authRequest';
import { localeReady } from './i18n/locale';
import './vendor/katex-fonts.css';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Application root element is missing');

const ANALYTICS_HASH = '#analytics';

/** The presentation of an address, or `null` outside the route; an empty or unknown id is the page's to answer. */
function presentationOf(hash: string): string | null {
  return /^#presentation=(.*)$/.exec(hash)?.[1] ?? null;
}

// A presentation shares no state with the workspace, so nothing here switches between them in place.
const presentation = presentationOf(location.hash);
window.addEventListener('hashchange', () => {
  if (presentationOf(location.hash) !== presentation) location.reload();
});

function Root({ App, AnalyticsPage }: { App: ComponentType; AnalyticsPage: ComponentType }) {
  const [analytics, setAnalytics] = useState(() => location.hash === ANALYTICS_HASH);
  useEffect(() => {
    const update = () => setAnalytics(location.hash === ANALYTICS_HASH);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return <Suspense fallback={<main aria-busy="true" />}>{analytics ? <AnalyticsPage /> : <App />}</Suspense>;
}

async function start() {
  await localeReady;
  // Load only the current page on startup. A hash change can still switch pages in place.
  const workspace = async () => ({ default: (await import('./app/App')).App });
  const dashboard = async () => ({ default: (await import('./admin/AnalyticsPage')).AnalyticsPage });
  const analytics = location.hash === ANALYTICS_HASH;
  const [initial, { CrashBoundary }] = await Promise.all([analytics ? dashboard() : workspace(), import('./ui/CrashScreen')]);
  const App = analytics ? lazy(workspace) : initial.default;
  const AnalyticsPage = analytics ? initial.default : lazy(dashboard);
  createRoot(container!).render(
    <StrictMode>
      {/* Around the router too, so the analytics page fails onto the same screen. A clean
        board is offered only where a board was on screen. */}
      <CrashBoundary board={() => location.hash !== ANALYTICS_HASH}>
        <Root App={App} AnalyticsPage={AnalyticsPage} />
      </CrashBoundary>
    </StrictMode>,
  );
}

/** No account, no document, no crash count: the application's modules stay unloaded here (`docs/architecture/presentations.md`). */
async function startPresentation(id: string) {
  await localeReady;
  const { PresentationPage } = await import('./present/PresentationPage');
  createRoot(container!).render(
    <StrictMode>
      <PresentationPage id={id} />
    </StrictMode>,
  );
}

function reportStartupFailure(error: unknown): void {
  console.error('The platform failed to start', error);
  window.dispatchEvent(new Event('platform-start-failed'));
}

let startup: Promise<void>;
if (presentation !== null) startup = startPresentation(presentation);
else {
  // Before anything renders: a crash on this page is measured from here (`crashRecovery.ts`).
  notePageStart(sessionStore(), Date.now());

  // The workspace checks the session alongside the language lookup. Analytics has
  // its own authorized request, and a later workspace visit needs a fresh answer.
  if (location.hash !== ANALYTICS_HASH) startAuthCheck();

  startup = start();
}
const entryLoaded = startup.catch(reportStartupFailure);

/*
 * Keeping the page openable without the network (`public/sw.js`).
 *
 * The scope asked for is the whole origin, not the folder the worker lies in: the bare
 * domain answers with a redirect to the application path, and offline the browser cannot
 * follow it. The wide scope needs `Service-Worker-Allowed` from the host
 * (`infra/Caddyfile`); where that header is absent the registration is retried for the
 * worker's own folder, which is where `npm run dev` and `npm run preview` serve the
 * application from anyway.
 */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    // The load event can precede dynamic imports. Let the current view use the
    // connection before a new worker fetches the rest of the offline release.
    await entryLoaded;
    navigator.serviceWorker
      .register('./sw.js', { scope: '/' })
      .catch(() => navigator.serviceWorker.register('./sw.js'))
      .catch(() => {});
  });
}
