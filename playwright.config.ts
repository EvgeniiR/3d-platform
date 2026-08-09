import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));

/**
 * Браузерные проверки того, что нельзя проверить модулем: попадание луча по грани,
 * отрисовка сцены и полный круг «построил — сохранил — открыл по ссылке».
 *
 * Скриншоты и трассы сохраняются только при падении: на зелёном прогоне вывод —
 * несколько строк, и разбирать картинки не приходится.
 */
export default defineConfig({
  testDir: 'e2e',
  // Cloud UI проверяется отдельной сборкой `playwright.cloud.config.ts`.
  // В обычной offline-сборке Firebase намеренно отсутствует, поэтому этот spec
  // не должен случайно превращать полный штатный regression в ложное падение.
  testIgnore: 'cloud.spec.ts',
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  use: {
    // Явный IPv4 loopback работает и в изолированном окружении; `localhost`
    // мог разрешиться в ::1 и заставлял каждый прогон запрашивать эскалацию.
    baseURL: 'http://127.0.0.1:4173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Рабочее место учителя за ПК: центру хватает ширины на фигуру и плоский
        // чертёж рядом. Поведение на узких экранах проверяет e2e/layout.spec.ts,
        // который сам задаёт нужный размер окна.
        viewport: { width: 1680, height: 1000 },
        // В песочнице Chromium уже лежит рядом; в CI подхватится штатный.
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || systemChromium },
      },
    },
    {
      /*
       * Интерактивная доска и планшет: грубый указатель, касание и узкий кадр —
       * ровно та комбинация, в которой ломались цели, жесты и раскладка.
       *
       * hasTouch сам по себе не делает `(pointer: coarse)` совпадающим, поэтому
       * медиа эмулируется через CDP в `useCoarsePointer` (см. e2e/helpers.ts).
       * isMobile для этого не годится: он меняет layout viewport и искажает
       * проверки раскладки.
       */
      name: 'board',
      testMatch: /(board|targets|layout|net|projection|drag)\.spec\.ts$/,
      // У доски нет hover; мышиные preview/drag проверки остаются в desktop,
      // а здесь проверяются coarse-pointer и touch сценарии.
      grepInvert: /@mouse/,
      use: {
        ...devices['Desktop Chrome'],
        // Окно то же, что и у десктопного проекта: разница между ними — только
        // касание и грубый указатель, и падение здесь означает именно это, а не
        // сместившуюся геометрию сцены. Узкие раскладки задаёт сам layout.spec.ts.
        viewport: { width: 1680, height: 1000 },
        hasTouch: true,
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || systemChromium },
      },
    },
  ],
  // Проверяется собранный бандл, а не dev-сервер: встраивание всего в один файл
  // само по себе способно что-нибудь сломать, и ловить это надо здесь.
  webServer: {
    /*
     * Сборка для проверок делается без ключей Firebase — независимо от того, лежит ли
     * у разработчика .env.local. Иначе один и тот же прогон означал бы разное на разных
     * машинах: с ключами появляется вход и строка синхронизации, без них — нет.
     * Здесь проверяется поведение по умолчанию: самодостаточная офлайновая площадка.
     * Облачный слой проверяется модульно, поддельным бэкендом (src/app/cloud.test.ts).
     */
    command: 'VITE_FIREBASE_API_KEY= npm run build && npm run preview -- --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    // Нельзя переиспользовать preview, собранный с `.env.local`: тогда offline-suite
    // незаметно начинает проверять другой продуктовый режим.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
