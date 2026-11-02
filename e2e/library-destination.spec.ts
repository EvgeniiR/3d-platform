import { expect, test } from './fixtures';
import { steadyReading, libraryButton, libraryDialog, pointLabelAnchors, useCoarsePointer, waitForScene } from './helpers';

for (const profile of [
  { name: 'desktop', width: 1920, height: 1080, coarse: false, english: false },
  { name: 'laptop', width: 1366, height: 768, coarse: false, english: false },
  { name: 'narrow-short', width: 1200, height: 650, coarse: false, english: false },
  { name: 'board', width: 1920, height: 1080, coarse: true, english: false },
  { name: 'english-dark', width: 1200, height: 800, coarse: false, english: true },
]) {
  test.describe(`Library destination on ${profile.name}`, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.coarse,
      deviceScaleFactor: profile.coarse ? 2 : 1,
    });
    test('preserves drawing and results through preview and exposes explicit storage destinations', async ({ page }, info) => {
      test.skip(
        test.info().project.name === 'board' ? !profile.coarse : profile.coarse,
        'Each input profile belongs to one browser project.',
      );
      test.setTimeout(Math.max(info.timeout, 120_000));
      if (profile.coarse) await useCoarsePointer(page);
      if (profile.english)
        await page.addInitScript(() => {
          localStorage.setItem('stereometry.locale', 'en');
          localStorage.setItem('theme', 'dark');
        });
      await page.goto('/');
      await waitForScene(page);
      const inputProfile = await page.evaluate(() => ({
        coarse: matchMedia('(pointer: coarse)').matches,
        noHover: matchMedia('(hover: none)').matches,
        maxTouchPoints: navigator.maxTouchPoints,
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
      }));
      expect(inputProfile.coarse).toBe(profile.coarse);
      expect(inputProfile.noHover).toBe(profile.coarse);
      if (profile.coarse) expect(inputProfile.maxTouchPoints).toBeGreaterThan(0);
      await test.info().attach('input-profile', { body: JSON.stringify(inputProfile), contentType: 'application/json' });
      const press = async (locator: ReturnType<typeof page.locator>) => (profile.coarse ? locator.tap() : locator.click());
      const capture = async (name: string) => {
        const path = info.outputPath(`${profile.name}-${name}.png`);
        await page.screenshot({ path });
        await info.attach(`${profile.name}-${name}`, { path, contentType: 'image/png' });
      };
      const anchors = await steadyReading(page, () => pointLabelAnchors(page));
      expect(anchors.length).toBeGreaterThan(0);
      await press(profile.english ? page.getByRole('button', { name: 'Library', exact: true }) : libraryButton(page));
      const dialog = profile.english ? page.getByRole('dialog', { name: 'Library', exact: true }) : libraryDialog(page);
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('.tasks-detail')).toHaveCount(0);
      const bounds = await dialog.boundingBox();
      expect(bounds?.width).toBe(profile.width);
      await expect.poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await expect(dialog.locator('.tasks-results > li').first()).toBeVisible();
      await capture('results');
      // Page through the actual sentinel, then retain the precise result and both possible scroll owners.
      const list = dialog.locator('.tasks-browser__list');
      await expect
        .poll(async () => {
          await list.evaluate((element) => {
            element.scrollTop = element.scrollHeight;
          });
          return dialog.locator('.library-item').count();
        })
        .toBeGreaterThan(24);
      const result = dialog.locator('.library-item').nth(30);
      await result.scrollIntoViewIfNeeded();
      const key = await result.getAttribute('data-task-key');
      const scrollBefore = await list.evaluate((element) => element.scrollTop);
      const surface = dialog.locator('.tasks-workspace > [role="tabpanel"]');
      const surfaceBefore = await surface.evaluate((element) => element.scrollTop);
      await press(result);
      const detail = dialog.getByRole('complementary');
      await expect(detail).toBeVisible();
      await expect(detail).toBeFocused();
      await expect(detail.locator('.answer__value')).toHaveCount(0);
      const open = detail.getByRole('button', { name: profile.english ? 'Open a copy' : 'Открыть копию', exact: true });
      await expect(open).toBeInViewport({ ratio: 1 });
      if (profile.width >= 1300) await expect(list).toBeVisible();
      else await expect(list).toBeHidden();
      await capture('preview');
      await press(
        detail.getByRole('button', {
          name: profile.width >= 1300 ? 'Закрыть просмотр' : profile.english ? 'Back to results' : 'Назад к результатам',
          exact: true,
        }),
      );
      await expect(dialog.locator(`[data-task-key="${key}"]`)).toBeFocused();
      expect(await list.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollBefore, 0);
      expect(await surface.evaluate((element) => element.scrollTop)).toBeCloseTo(surfaceBefore, 0);
      await expect(dialog.locator('.library-item')).not.toHaveCount(24);
      const search = dialog.getByRole('textbox', { name: profile.english ? 'Search problem library' : 'Поиск по задачнику', exact: true });
      await search.fill('no matching exercise 999');
      await expect(dialog.locator('.library-item')).toHaveCount(0);
      await capture('empty');
      await press(dialog.getByRole('tab', { name: profile.english ? 'My problems' : 'Мои задачи', exact: true }));
      await capture('my-problems');
      if (profile.name === 'desktop') {
        await press(dialog.locator('.tasks-current').getByRole('button', { name: 'Сохранить', exact: true }));
        const save = page.getByRole('dialog', { name: 'Сохранить задачу', exact: true });
        await save
          .getByRole('textbox', { name: 'Название задачи', exact: true })
          .fill('Урок о взаимном расположении прямых и плоскостей — подготовка к занятию с длинным авторским названием');
        await press(save.getByRole('button', { name: 'Сохранить', exact: true }));
        await expect(save).toHaveCount(0);
        await press(libraryButton(page));
        await expect(dialog.locator('.tasks-scene-card')).toHaveCount(1);
        await expect(dialog.locator('.tasks-scene-card')).toContainText('Открыта сейчас');
        await capture('saved-long-title');
      }

      await press(dialog.getByRole('tab', { name: new RegExp(profile.english ? '^Files needing recovery' : '^Файлы для восстановления') }));
      await capture('recovery');
      await press(dialog.getByRole('tab', { name: profile.english ? 'My publications' : 'Мои публикации', exact: true }));
      await capture('publications-unavailable');
      const short = await dialog
        .locator('button:visible, input:visible, select:visible')
        .evaluateAll((elements) =>
          elements
            .map((element) => ({ label: element.textContent?.trim(), height: element.getBoundingClientRect().height }))
            .filter((item) => item.height < (matchMedia('(pointer: coarse)').matches ? 48 : 40)),
        );
      expect(short).toEqual([]);
      await press(dialog.getByRole('button', { name: profile.english ? 'Back to drawing' : 'К чертежу', exact: true }));
      await expect(dialog).toHaveCount(0);
      await expect(profile.english ? page.getByRole('button', { name: 'Library', exact: true }) : libraryButton(page)).toBeFocused();
      expect(await steadyReading(page, () => pointLabelAnchors(page))).toEqual(anchors);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.locator('.capture-bar')).toHaveCount(0);
    });
  });
}
