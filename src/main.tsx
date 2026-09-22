import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { AnalyticsPage } from './admin/AnalyticsPage';
import { notePageStart, sessionStore } from './app/crashRecovery';
import { CrashBoundary } from './ui/CrashScreen';
// Шрифты KaTeX встроены в этот файл как data:-URI, чтобы формулы работали офлайн.
import './vendor/katex-inlined.css';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Не найден контейнер приложения');

const ANALYTICS_HASH = '#analytics';

function Root() {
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

createRoot(container).render(
  <StrictMode>
    {/* Around the router too, so the analytics page fails onto the same screen. A clean
        board is offered only where a board was on screen. */}
    <CrashBoundary board={() => location.hash !== ANALYTICS_HASH}>
      <Root />
    </CrashBoundary>
  </StrictMode>,
);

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
