import {mkdirSync} from 'node:fs';
import {test,expect} from './fixtures';
import {nextFrames,useCoarsePointer,waitForScene,waitForStoredWork} from './helpers';

const evidence='walkthrough/2026-09-13-school-kernel4';
for(const profile of ['desktop','touch-board'] as const){
  test.describe(profile,()=>{
    test.use({viewport:{width:1920,height:1080},deviceScaleFactor:profile==='touch-board'?2:1,hasTouch:profile==='touch-board'});
    test('the isosceles area argument displays its midpoint and auxiliary altitude only with the relevant step',async({page})=>{
      if(profile==='touch-board')await useCoarsePointer(page);
      const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
      await page.goto('/');await waitForScene(page);
      await page.getByRole('button',{name:'Библиотека',exact:true}).click();
      const library=page.getByRole('dialog',{name:'Библиотека',exact:true});
      await library.getByRole('tab',{name:'Задачник',exact:true}).click();
      await library.getByRole('button',{name:'Готовые задачи',exact:true}).click();
      await library.getByLabel('Фигура в задачнике',{exact:true}).selectOption('triangular-prism');
      await library.locator('.library-item').filter({hasText:'расстояние до диагонали боковой грани'}).click();
      await library.getByRole('button',{name:'Открыть задачу',exact:true}).click();
      // The method the task carries lands with the task, and overwrites one chosen earlier
      // (see e2e/school-angles.spec.ts): wait for the name before answering the panel.
      await expect(page.getByRole('textbox',{name:'Название задачи',exact:true})).toHaveValue(/расстояние до диагонали боковой грани/);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');
      await page.getByRole('button',{name:'Решить',exact:true}).click();
      await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
      const altitude=page.locator('.step').filter({has:page.locator('.step__title',{hasText:'Высота через площадь равнобедренного треугольника'})});
      await altitude.click();
      await expect(page.locator('.scene-label--cue').filter({hasText:/^M$/})).toBeVisible();
      await expect(page.locator('.scene-label--cue').filter({hasText:'C₁M'})).toBeVisible();
      await expect(altitude.locator('.katex-error')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.waitForSelector('.viewport canvas');await nextFrames(page);
      mkdirSync(evidence,{recursive:true});
      await page.screenshot({path:`${evidence}/${profile}-isosceles-altitude-hidden-answer.png`});
      await page.getByRole('button',{name:'Показать ответ',exact:true}).click();
      await expect(page.locator('.answer__value')).toBeVisible();
      await nextFrames(page);await page.screenshot({path:`${evidence}/${profile}-isosceles-altitude-answer.png`});
      await page.locator('.step').first().click();
      await expect(page.locator('.scene-label--cue').filter({hasText:/^M$/})).toHaveCount(0);
      await altitude.click();
      await expect(page.locator('.scene-label--cue').filter({hasText:/^M$/})).toBeVisible();
      await page.getByRole('button',{name:'Свернуть шаги',exact:true}).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('coordinate');
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');
      await waitForStoredWork(page);await page.reload();await page.waitForSelector('.viewport canvas');
      await expect(page.getByLabel('Метод решения',{exact:true})).toHaveValue('synthetic');
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
}
