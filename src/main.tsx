import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
// Шрифты KaTeX встроены в этот файл как data:-URI, чтобы формулы работали офлайн.
import './vendor/katex-inlined.css';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Не найден контейнер приложения');

createRoot(container).render(
  <StrictMode>
    <App />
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
