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

// Регистрация не удастся на file:// (офлайн-версия для флешки) и в самом sw.js её нет —
// это ожидаемо: там страница и так открывается без сети, потому что она вся в одном файле.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
