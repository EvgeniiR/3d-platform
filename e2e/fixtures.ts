import { test as base } from '@playwright/test';
import { useCoarsePointer } from './helpers';

/**
 * Тест, который сам приводит страницу в состояние своего проекта.
 *
 * В проекте `board` указатель обязан быть грубым не только по событиям, но и по
 * медиазапросам: иначе проверка целей и жестов идёт по десктопным правилам и
 * ничего не доказывает. Делать это в каждом спеке руками — значит однажды забыть.
 */
export const test = base.extend<{ pointerMedia: void }>({
  pointerMedia: [
    async ({ page }, use, testInfo) => {
      if (testInfo.project.name === 'board') await useCoarsePointer(page);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
