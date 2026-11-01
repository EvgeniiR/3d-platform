import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import { nextFrames, useCoarsePointer, viewMenuButton, waitForScene } from './helpers';

const evidence = '.runs/walkthrough/2026-09-13-school-methods-ui/popover-keyboard';
for (const profile of [
  { name: 'desktop-1920', width: 1920, height: 1080, touch: false },
  { name: 'coarse-900', width: 900, height: 900, touch: true },
  { name: 'mobile-390', width: 390, height: 844, touch: true },
])
  test.describe(profile.name, () => {
    test.use({ hasTouch: profile.touch });
    test('keyboard entry, native exit and pointer actions retain the logical appearance route', async ({ page }) => {
      await page.setViewportSize(profile);
      if (profile.touch) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      const actualProfile = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        coarse: matchMedia('(pointer: coarse)').matches,
        noHover: matchMedia('(hover: none)').matches,
        touchPoints: navigator.maxTouchPoints,
        dpr: devicePixelRatio,
      }));
      expect(actualProfile.coarse).toBe(profile.touch);
      expect(actualProfile.noHover).toBe(profile.touch);
      expect(actualProfile.touchPoints > 0).toBe(profile.touch);
      // Construction is the initial panel; compact screens leave it folded so the drawing
      // header and its appearance control remain reachable through the native focus route.
      await expect(page.locator('#work-tab-construction')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#work-problem')).toBeHidden();
      if (profile.width >= 900) await expect(page.locator('#work-construction')).toBeVisible();
      else await expect(page.locator('#work-construction')).toBeHidden();
      await nextFrames(page);
      const trigger = viewMenuButton(page);
      const menu = page.locator('.popover__panel');
      // Capture the browser's own successor before opening the portal. Exiting must
      // continue at that same control, regardless of columns or compact drawers.
      await trigger.focus();
      await page.keyboard.press('Tab');
      const nativeSuccessor = await page.locator(':focus').elementHandle();
      expect(nativeSuccessor).not.toBeNull();
      await trigger.focus();
      await page.keyboard.press('Enter');
      const first = menu.getByRole('button', { name: 'изометрия', exact: true });
      await expect(first).toBeFocused();
      expect(await menu.getAttribute('aria-labelledby')).toBe(await trigger.getAttribute('id'));
      mkdirSync(evidence, { recursive: true });
      await page.waitForSelector('.viewport canvas');
      await nextFrames(page);
      await page.screenshot({ path: `${evidence}/${profile.name}-keyboard-open.png` });
      await page.keyboard.press('Shift+Tab');
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      await page.keyboard.press('Space');
      await expect(first).toBeFocused();
      // A real setting makes its dependent controls disabled. Traverse to it and
      // activate it with the keyboard before checking the remaining tab sequence.
      const labels = menu.locator('label.switch').filter({ hasText: 'Названия вершин' }).locator('input');
      for (let count = 0; count < 30 && !(await labels.evaluate((node) => node === document.activeElement)); count += 1)
        await page.keyboard.press('Tab');
      await expect(labels).toBeFocused();
      await page.keyboard.press('Space');
      await expect(labels).not.toBeChecked();
      await expect(menu.locator('label.switch').filter({ hasText: 'Координаты' }).locator('input')).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(first).toBeFocused();
      const sequence: string[] = [];
      for (let count = 0; count < 40 && (await menu.isVisible()); count += 1) {
        sequence.push(
          await page
            .locator(':focus')
            .evaluate((node) => node.closest('label')?.textContent?.trim() || node.textContent?.trim() || node.tagName),
        );
        await page.keyboard.press('Tab');
      }
      await expect(menu).toBeHidden();
      expect(await page.evaluate((node) => node === document.activeElement, nativeSuccessor)).toBe(true);
      expect(sequence).not.toContain('Координаты');
      expect(sequence).not.toContain('Длины и площади');
      expect(sequence).toContain('Названия вершин');
      // The rarely changed switches wait behind «Другие настройки»: its button is in the route, they are not.
      expect(sequence.some((item) => item.includes('Другие настройки'))).toBe(true);
      expect(sequence).not.toContain('Сетка');
      // Pointer/touch opening does not redirect focus to a setting; controls still
      // apply and outside activation dismisses the disclosure.
      await trigger.focus();
      if (profile.touch) await trigger.tap();
      else await trigger.click();
      await expect(menu).toBeVisible();
      await expect(trigger).toBeFocused();
      const wireframe = menu.getByRole('button', { name: 'Каркас', exact: true });
      if (profile.touch) await wireframe.tap();
      else await wireframe.click();
      await expect(wireframe).toHaveAttribute('aria-pressed', 'true');
      await expect(menu).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      if (profile.touch) await trigger.tap();
      else await trigger.click();
      await page.keyboard.press('Tab');
      await expect(first).toBeFocused();
      // The list hangs below the header, so the header's own corner is the outside place on every profile.
      if (profile.touch) await page.locator('.center-tabs').tap({ position: { x: 3, y: 3 } });
      else await page.locator('.center-tabs').click({ position: { x: 3, y: 3 } });
      await expect(menu).toBeHidden();
      await trigger.focus();
      await page.keyboard.press('Space');
      await expect(first).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await nextFrames(page);
      await page.screenshot({ path: `${evidence}/${profile.name}-returned.png` });
      writeFileSync(
        `${evidence}/${profile.name}.json`,
        JSON.stringify(
          {
            actualProfile,
            sequence,
            firstEntry: 'изометрия',
            shiftTabReturn: true,
            escapeReturn: true,
            nativeForwardExit: true,
            pointerAction: true,
            outsideDismissal: true,
          },
          null,
          2,
        ),
      );
    });
  });
