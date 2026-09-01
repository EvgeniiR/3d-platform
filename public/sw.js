// Service worker площадки: делает так, что страница открывается и без интернета.
//
// Сборка — один самодостаточный index.html (см. vite.config.ts и scripts/pack.mjs), поэтому
// кэшировать нужно ровно один документ: весь код и стили уже внутри него. Стратегия —
// «сеть, а при неудаче — кэш»: пока интернет есть, пользователь всегда получает свежую
// сборку, а кэш при этом молча обновляется; как только сети нет, отдаётся последняя
// сохранённая копия вместо браузерной страницы ошибки.
const CACHE_NAME = 'stereometry-shell-v1';
const APP_SHELL_URL = './';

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

self.addEventListener('fetch', (event) => {
  // Только переходы по странице: приложение однофайловое, отдельных скриптов и стилей,
  // которые стоило бы кэшировать по отдельности, нет.
  if (event.request.method !== 'GET' || event.request.mode !== 'navigate') return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const responseCopy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(APP_SHELL_URL, responseCopy));
        return response;
      })
      .catch(() => caches.match(APP_SHELL_URL).then((cached) => cached ?? Response.error())),
  );
});
