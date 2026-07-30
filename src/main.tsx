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
