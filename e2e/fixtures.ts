import { test as base } from '@playwright/test';
import { useCoarsePointer } from './helpers';

/**
 * Тест, который сам приводит страницу в состояние своего проекта.
 *
 * В проекте `board` указатель обязан быть грубым не только по событиям, но и по
 * медиазапросам: иначе проверка целей и жестов идёт по десктопным правилам и
 * ничего не доказывает. Делать это в каждом спеке руками — значит однажды забыть.
 */
export const test = base.extend<{ pointerMedia: void; pageDiagnostics: void }>({
  pointerMedia: [
    async ({ page }, use, testInfo) => {
      if (testInfo.project.name === 'board') await useCoarsePointer(page);
      await use();
    },
    { auto: true },
  ],

  /**
   * What the page itself said, kept for the failures that need it.
   *
   * A browser test reports where the runner gave up — a click that never landed, an
   * element that never appeared. Why the page stopped answering is visible only from
   * inside it, and until now nothing carried that out: a failure on someone else's
   * machine arrived with no page-side evidence at all. Console errors and uncaught
   * exceptions are collected always and attached only to a test that failed, so a green
   * run stays quiet.
   */
  pageDiagnostics: [
    async ({ page }, use, testInfo) => {
      const lines: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning') {
          lines.push(`${message.type()}: ${message.text()}`);
        }
      });
      page.on('pageerror', (error) => lines.push(`pageerror: ${error.stack ?? error.message}`));

      await use();

      if (testInfo.status !== testInfo.expectedStatus && lines.length > 0) {
        await testInfo.attach('page-console', { body: lines.join('\n'), contentType: 'text/plain' });
      }
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
