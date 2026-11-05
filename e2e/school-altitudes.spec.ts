import { displayName, plainName, escapeName } from '../src/math/format';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures';
import {
  chooseMethod,
  expectMethod,
  expectOpenedTask,
  libraryButton,
  libraryDialog,
  nextFrames,
  openWalkthrough,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
} from './helpers';

const evidence = '.runs/walkthrough/2026-09-13-school-kernel4';
for (const profile of ['desktop', 'touch-board'] as const) {
  test.describe(profile, () => {
    test.use({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
      hasTouch: profile === 'touch-board',
    });
    test('the plane-angle construction reveals its midpoint and retains its exact witnesses through the dependent computations', async ({
      page,
    }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/');
      await waitForScene(page);
      await libraryButton(page).click();
      const library = libraryDialog(page);
      await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
      await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
      await library.getByLabel('Фигура в задачнике', { exact: true }).selectOption('cube');
      await library.locator('.library-item').filter({ hasText: 'угол между плоскостями ABC и BDC₁' }).click();
      await library.getByRole('button', { name: 'Открыть копию', exact: true }).click();
      // The method the task carries lands with the task, and overwrites one chosen earlier
      // (see e2e/school-angles.spec.ts): wait for the name before answering the panel.
      await expectOpenedTask(page, /угол между плоскостями ABC и BDC₁/);
      await chooseMethod(page, 'synthetic');
      await openWalkthrough(page);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const rows = page.getByTestId('walkthrough').locator('.steps > li');
      let introducedAt = -1;
      let altitudeIndex = -1;
      let geometricIndex = -1;
      let perpendicularFromC = -1;
      let lengthIndex = -1;
      let halfDiagonalIndex = -1;
      let footName = '';
      let footTex = '';
      const records: { note: string; math: string; labels: string[] }[] = [];
      for (let index = 0; index < (await rows.count()); index++) {
        await rows.nth(index).locator('button.step').click();
        await nextFrames(page);
        const active = page.getByTestId('walkthrough-step');
        const note = await active.locator('.step__note').innerText();
        const math = (await active.locator('annotation[encoding="application/x-tex"]').allTextContents()).join(' ');
        const labels = await page.locator('.scene-label--cue').allTextContents();
        records.push({ note, math, labels });
        const definition = note.match(/Пусть ([A-Z][₀-₉]*) — середина отрезка AC/);
        if (definition) {
          introducedAt = index;
          footName = displayName(plainName(definition[1]));
          footTex = escapeName(plainName(definition[1]));
          // The midpoint of AC is the centre of the square.
          expect(note).toContain(`точка ${footName} — центр квадрата ABCD`);
        }
        // Hence it is the midpoint of the other diagonal BD: the row BH:BD = 1:2, at or after the point's definition.
        if (footTex && math.includes(`\\dfrac{\\overline{B${footTex}}}{\\overline{BD}}=\\dfrac{1}{2}`)) halfDiagonalIndex = index;
        // The foot is joined to the vertex B on the edge BD, and both C and C₁ stand perpendicular to it.
        if (footTex && math.includes(`C${footTex}\\perp B${footTex}`)) perpendicularFromC = index;
        if (footTex && perpendicularFromC >= 0 && math.includes(`C_{1}${footTex}\\perp B${footTex}`)) geometricIndex = index;
        if (footTex && math.includes(`C${footTex}=`) && math.includes('2\\sqrt{2}')) lengthIndex = index;
        if (footTex && math.includes(`\\cos\\angle C${footTex}C_{1}`)) altitudeIndex = index;
      }
      expect(introducedAt).toBeGreaterThanOrEqual(0);
      expect(halfDiagonalIndex).toBeGreaterThanOrEqual(introducedAt);
      expect(geometricIndex).toBeGreaterThanOrEqual(introducedAt);
      expect(lengthIndex).toBeGreaterThanOrEqual(geometricIndex);
      expect(altitudeIndex).toBeGreaterThanOrEqual(lengthIndex);
      for (const record of records.slice(0, introducedAt)) expect(record.labels).not.toContain(footName);
      for (const index of new Set([introducedAt, geometricIndex, lengthIndex, altitudeIndex])) {
        expect(records[index].labels).toContain(footName);
        expect(
          records[index].labels.some(
            (label) =>
              label === `C${footName}` ||
              label === `${footName}C` ||
              label.startsWith(`C${footName} =`) ||
              label.startsWith(`${footName}C =`),
          ),
        ).toBe(true);
      }
      const altitude = rows.nth(altitudeIndex);
      const lengths = rows.nth(lengthIndex);
      await altitude.locator('button.step').click();
      await expect(page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${footName}$`) })).toBeVisible();
      await expect(
        page
          .locator('.scene-label--cue')
          .filter({ hasText: new RegExp(`^(?:C${footName}|${footName}C)(?: =.*)?$`) })
          .first(),
      ).toBeVisible();
      await expect(altitude.locator('.katex-error')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.waitForSelector('.viewport canvas');
      await nextFrames(page);
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/${profile}-isosceles-altitude-hidden-answer.png` });
      await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
      await expect(page.locator('.answer__value')).toBeVisible();
      await nextFrames(page);
      await page.screenshot({ path: `${evidence}/${profile}-isosceles-altitude-answer.png` });
      await lengths.locator('button.step').click();
      await expect(page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${footName}$`) })).toBeVisible();
      await altitude.locator('button.step').click();
      await expect(page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${footName}$`) })).toBeVisible();
      await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await chooseMethod(page, 'coordinate');
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await chooseMethod(page, 'synthetic');
      await waitForStoredWork(page);
      await page.reload();
      await page.waitForSelector('.viewport canvas');
      await expect(page.getByTestId('walkthrough').getByRole('img', { name: /^Открыто шагов: 0 из \d+$/ })).toBeVisible();
      await expectMethod(page, 'synthetic');
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
}
