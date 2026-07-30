import { defineConfig, devices } from '@playwright/test';

/**
 * Браузерные проверки того, что нельзя проверить модулем: попадание луча по грани,
 * отрисовка сцены и полный круг «построил — сохранил — открыл по ссылке».
 *
 * Скриншоты и трассы сохраняются только при падении: на зелёном прогоне вывод —
 * несколько строк, и разбирать картинки не приходится.
 */
export default defineConfig({
  testDir: 'e2e',
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1400, height: 900 },
        // В песочнице Chromium уже лежит рядом; в CI подхватится штатный.
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined },
      },
    },
  ],
  // Проверяется собранный бандл, а не dev-сервер: встраивание всего в один файл
  // само по себе способно что-нибудь сломать, и ловить это надо здесь.
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
