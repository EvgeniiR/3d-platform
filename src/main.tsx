import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { notePageStart, sessionStore } from './app/crashRecovery';
import { startAuthCheck } from './auth/authRequest';
import { localeReady } from './i18n/locale';
// KaTeX fonts are inlined as data URIs, so formulas need no request of their own.
import './vendor/katex-inlined.css';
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

function Root({
  App,
  AnalyticsPage,
}: {
  App: (typeof import('./app/App'))['App'];
  AnalyticsPage: (typeof import('./admin/AnalyticsPage'))['AnalyticsPage'];
}) {
  const [analytics, setAnalytics] = useState(() => location.hash === ANALYTICS_HASH);
  useEffect(() => {
    const update = () => setAnalytics(location.hash === ANALYTICS_HASH);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return analytics ? <AnalyticsPage /> : <App />;
}

async function start() {
  await localeReady;
  const [{ App }, { AnalyticsPage }, { CrashBoundary }] = await Promise.all([
    import('./app/App'),
    import('./admin/AnalyticsPage'),
    import('./ui/CrashScreen'),
  ]);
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

if (presentation !== null) void startPresentation(presentation).catch(reportStartupFailure);
else {
  // Before anything renders: a crash on this page is measured from here (`crashRecovery.ts`).
  notePageStart(sessionStore(), Date.now());

  // The question of who is signed in goes out now, beside the language lookup that
  // `localeReady` has just started, instead of after the interface has mounted: the two round
  // trips overlap, and `useAuth` finds the answer waiting (`authRequest.ts`).
  startAuthCheck();

  void start().catch(reportStartupFailure);
}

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
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: '/' })
      .catch(() => navigator.serviceWorker.register('./sw.js'))
      .catch(() => {});
  });
}
