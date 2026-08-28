import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

/*
 * Which browser runs the suite.
 *
 * In CI the answer is Playwright's own Chromium — `undefined` executablePath — because
 * a browser that arrives with the runner image changes underneath the checks without
 * anyone deciding to change it, and the download the workflow already caches would then
 * never be used. On a developer machine that download is usually absent, and the system
 * Chrome standing next to the sandbox is what makes the suite runnable at all;
 * PLAYWRIGHT_CHROMIUM overrides both.
 */
const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));
const executablePath = process.env.PLAYWRIGHT_CHROMIUM || (process.env.CI ? undefined : systemChromium);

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
  // В обычной offline-сборке облака намеренно нет, поэтому этот spec
  // не должен случайно превращать полный штатный regression в ложное падение.
  testIgnore: 'cloud.spec.ts',
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A test rescued by a retry is a test nobody looked at. The suite is green or it is
  // not; a second attempt is there to name what was flaky, not to hide it.
  failOnFlakyTests: !!process.env.CI,
  /*
   * Бюджет теста — не свойство продукта, а мера машины.
   *
   * Тридцать секунд отмерены на рабочем ноутбуке; на runner'е тот же сценарий идёт
   * вчетверо дольше — программный WebGL, общий процессор, — и половина сценариев
   * упиралась в бюджет, сообщая об этом случайной строкой, на которой их прервали.
   * Здесь важно не то, за сколько прошёл сценарий, а прошёл ли он; за временем
   * прогона следят шарды и отсутствие фиксированных пауз в e2e/.
   */
  timeout: process.env.CI ? 90_000 : 30_000,
  // По той же причине шире и бюджет отдельного ожидания: запись на диск, за которой
  // следит `expect`, на runner'е успевает не уложиться в пять секунд.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  workers: 1,
  use: {
    // Явный IPv4 loopback работает и в изолированном окружении; `localhost`
    // мог разрешиться в ::1 и заставлял каждый прогон запрашивать эскалацию.
    baseURL: 'http://127.0.0.1:4173',
    screenshot: 'only-on-failure',
    // Трасса пишется на повторной попытке: у падения в CI повтор есть всегда, а на
    // первой попытке она удваивала выгружаемый архив — и он переставал скачиваться.
    trace: 'on-first-retry',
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
        launchOptions: { executablePath },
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
      testMatch: /(board|targets|layout|net|projection|sketch|drag)\.spec\.ts$/,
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
        launchOptions: { executablePath },
      },
    },
  ],
  // Проверяется собранный бандл, а не dev-сервер: встраивание всего в один файл
  // само по себе способно что-нибудь сломать, и ловить это надо здесь.
  webServer: {
    /*
     * Сборка для проверок делается с выключенным облаком — независимо от того, лежит ли
     * у разработчика .env.local. Иначе один и тот же прогон означал бы разное на разных
     * машинах: с флагом появляется вход и строка синхронизации, без него — нет.
     * Здесь проверяется поведение по умолчанию: самодостаточная офлайновая площадка.
     * Облачный слой проверяется модульно, поддельным бэкендом (src/app/cloud.test.ts).
     */
    command: 'VITE_CLOUD_ENABLED= npm run build && npm run preview -- --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    // Нельзя переиспользовать preview, собранный с `.env.local`: тогда offline-suite
    // незаметно начинает проверять другой продуктовый режим.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
