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

/*
 * Where this run builds, serves and writes — so that two runs can share one working tree.
 *
 * A second run in the same checkout collides three times over: it cannot bind the preview
 * port, it overwrites the other run's `dist` while that run is still testing it, and both
 * write failure artifacts into the same folder. The build directory is the dangerous one:
 * a clobbered bundle fails nothing, it just means the suite checked something other than
 * what it built. E2E_PORT, E2E_BUILD_DIR and E2E_OUTPUT_DIR move all three at once.
 *
 * The defaults are what the suite used before these variables existed, so a plain
 * `npm exec playwright test` still builds `dist` and serves it on 4173. Parallel runs pass
 * all three, e.g. `E2E_PORT=4207 E2E_BUILD_DIR=dist-e2e-sketch E2E_OUTPUT_DIR=test-results-sketch`.
 */
const previewPort = process.env.E2E_PORT || '4173';
const buildDir = process.env.E2E_BUILD_DIR || 'dist';
const outputDir = process.env.E2E_OUTPUT_DIR || 'test-results';
// Явный IPv4 loopback работает и в изолированном окружении; `localhost`
// мог разрешиться в ::1 и заставлял каждый прогон запрашивать эскалацию.
const baseURL = `http://127.0.0.1:${previewPort}`;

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
  testIgnore: ['cloud.spec.ts', 'tasks.spec.ts'],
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
  /*
   * One browser at a time, everywhere.
   *
   * The suite drives a WebGL canvas, and several of them on one machine share whatever
   * draws it. Four at once used to run on a workstation for the wall time, and the wall
   * time it bought was not worth what it cost: on this machine the touch profile then
   * failed a dozen tests per run — camera and label checks timing out, once the browser
   * session dying outright — and every one of them passed when its spec was run alone. A
   * red test that means «the machine was busy» is worse than a slow run: it has to be
   * re-run and argued about before anyone can believe the suite at all.
   *
   * So the number is one, and it is one for the same reason on a runner: parallelism there
   * is the shards, and a second browser would take frames away from the first while the
   * budgets above were measured for one.
   */
  workers: 1,
  outputDir,
  use: {
    baseURL,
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
    command:
      `VITE_CLOUD_ENABLED= E2E_BUILD_DIR=${buildDir} npm run build` +
      ` && npm run preview -- --host 127.0.0.1 --port ${previewPort} --strictPort --outDir ${buildDir}`,
    url: baseURL,
    // Нельзя переиспользовать preview, собранный с `.env.local`: тогда offline-suite
    // незаметно начинает проверять другой продуктовый режим. По той же причине это
    // остаётся `false` и для параллельных прогонов: свой порт у каждого свой, а чужой
    // сервер раздаёт чужую сборку. `--strictPort` не даёт vite молча уехать на
    // соседний порт, оставив suite смотреть непонятно на что.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
