import {mkdirSync} from 'node:fs';
import {test,expect} from './fixtures';
import {nextFrames,useCoarsePointer,waitForScene,waitForStoredWork} from './helpers';

const evidence='walkthrough/2026-09-13-school-kernel3';
for(const profile of ['desktop','touch-board'] as const){
  test.describe(profile,()=>{
    test.use({viewport:{width:1920,height:1080},deviceScaleFactor:profile==='touch-board'?2:1,hasTouch:profile==='touch-board'});
    for(const [label,title] of [
      ['acute-planes','Куб: угол между плоскостями ABC и BDC₁'],
      ['obtuse-dihedral','Октаэдр: тупой внутренний двугранный угол'],
    ])test(`the displayed ${label} agrees with the school angle and survives lesson reload`,async({page})=>{
      if(profile==='touch-board')await useCoarsePointer(page);
      const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
      await page.goto('/');await waitForScene(page);
      await page.getByRole('button',{name:'Библиотека',exact:true}).click();
      const library=page.getByRole('dialog',{name:'Библиотека',exact:true});
      await library.getByRole('tab',{name:'Задачник',exact:true}).click();
      await library.getByRole('button',{name:'Готовые задачи',exact:true}).click();
      if(label==='obtuse-dihedral')await library.getByLabel('Фигура в задачнике',{exact:true}).selectOption('octahedron');
      await library.locator('.library-item').filter({hasText:title}).click();
      await library.getByRole('button',{name:'Открыть задачу',exact:true}).click();
      // The task arrives after its own writes to the store, and it brings a solution method
      // with it: a method chosen before it lands is overwritten by the one the task carries,
      // and the steps that follow are then the other method's. The name is the task saying
      // it is on the board.
      await expect(page.getByRole('textbox',{name:'Название задачи',exact:true})).toHaveValue(title);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');
      await page.getByRole('button',{name:'Решить',exact:true}).click();
      await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
      // The step that answers the angle, by either route: where the figure itself gives a
      // right angle at another vertex of the triangle, the cosine rule over three sides is
      // written as the ratio of two of them instead.
      const angleStep=page.locator('.step').filter({has:page.locator('.step__title',{hasText:/Теорема косинусов|Косинус угла в прямоугольном треугольнике/})}).last();
      await angleStep.click();
      await expect(angleStep).toHaveAttribute('aria-pressed','true');
      await expect.poll(()=>angleStep.locator('.formula--block').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
      await expect(angleStep.locator('.katex-error')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue').filter({hasText:'φ'})).toBeVisible();
      await page.waitForSelector('.viewport canvas');await nextFrames(page);
      mkdirSync(evidence,{recursive:true});
      await page.screenshot({path:`${evidence}/${profile}-${label}-hidden-answer.png`});
      await page.getByRole('button',{name:'Показать ответ',exact:true}).click();
      await expect(page.locator('.answer__value')).toBeVisible();
      await nextFrames(page);await page.screenshot({path:`${evidence}/${profile}-${label}-answer.png`});
      await page.getByRole('button',{name:'Свернуть шаги',exact:true}).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('coordinate');
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await waitForStoredWork(page);await page.reload();
      await page.waitForSelector('.viewport canvas');
      await expect.poll(()=>page.locator('.viewport-labels .scene-label__name').count()).toBeGreaterThanOrEqual(label==='obtuse-dihedral'?6:8);
      await expect(page.getByLabel('Метод решения',{exact:true})).toHaveValue('synthetic');
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await expect(page.getByRole('button',{name:'Решить',exact:true})).toBeEnabled();
      expect(errors).toEqual([]);
    });
  });
}
