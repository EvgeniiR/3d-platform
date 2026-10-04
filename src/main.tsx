import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { notePageStart, sessionStore } from './app/crashRecovery';
import { startAuthCheck } from './auth/authRequest';
import { localeReady } from './i18n/locale';
// KaTeX fonts are inlined as data URIs for offline formulas.
import './vendor/katex-inlined.css';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Application root element is missing');

const ANALYTICS_HASH = '#analytics';

function Root({ App, AnalyticsPage }: {
  App: typeof import('./app/App')['App'];
  AnalyticsPage: typeof import('./admin/AnalyticsPage')['AnalyticsPage'];
}) {
  const [analytics, setAnalytics] = useState(() => location.hash === ANALYTICS_HASH);
  useEffect(() => {
    const update = () => setAnalytics(location.hash === ANALYTICS_HASH);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return analytics ? <AnalyticsPage /> : <App />;
}

// Before anything renders: a crash on this page is measured from here (`crashRecovery.ts`).
notePageStart(sessionStore(), Date.now());

// The question of who is signed in goes out now, beside the language lookup that
// `localeReady` has just started, instead of after the interface has mounted: the two round
// trips overlap, and `useAuth` finds the answer waiting (`authRequest.ts`).
startAuthCheck();

async function start() {
  await localeReady;
  const [{ App }, { AnalyticsPage }, { CrashBoundary }] = await Promise.all([
    import('./app/App'), import('./admin/AnalyticsPage'), import('./ui/CrashScreen'),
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
void start();

/*
 * Keeping the page openable without the network (`public/sw.js`).
 *
 * The scope asked for is the whole origin, not the folder the worker lies in: the bare
 * domain answers with a redirect to the application path, and offline the browser cannot
 * follow it. The wide scope needs `Service-Worker-Allowed` from the host
 * (`infra/Caddyfile`); where that header is absent the registration is retried for the
 * worker's own folder, which is where `npm run dev` and `npm run preview` serve the
 * application from anyway. On `file://` there is no `serviceWorker` at all — nor any need
 * for one: the packed page carries everything inside it.
 */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: '/' })
      .catch(() => navigator.serviceWorker.register('./sw.js'))
      .catch(() => {});
  });
}
