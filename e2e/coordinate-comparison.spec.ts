import {mkdirSync} from 'node:fs';
import type {Page} from '@playwright/test';
import {test,expect} from './fixtures';
import {addPointByCoords,nextFrames,useCoarsePointer,waitForScene,waitForStoredWork} from './helpers';
const evidence='walkthrough/2026-09-13-school-kernel6';
async function openTask(page:Page,title:string,figure:string){
  await page.getByRole('button',{name:'Библиотека',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Библиотека',exact:true});
  await modal.getByRole('tab',{name:'Задачник',exact:true}).click();await modal.getByRole('button',{name:'Готовые задачи',exact:true}).click();
  await modal.getByLabel('Фигура в задачнике',{exact:true}).selectOption(figure==='prism'?'triangular-prism':figure);
  await modal.locator('.library-item').filter({hasText:title}).click();await modal.getByRole('button',{name:'Открыть задачу',exact:true}).click();
  const replacement=page.getByRole('dialog',{name:'Открыть другую сцену?',exact:true});
  if(await replacement.isVisible())await replacement.getByRole('button',{name:'Открыть сцену',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Название задачи',exact:true})).toHaveValue(title);
}
async function snapshot(page:Page,file:string){
  await expect(page.locator('.katex-error')).toHaveCount(0);
  await expect.poll(()=>page.locator('.step .formula--block').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
  await page.waitForSelector('.viewport canvas');await nextFrames(page);mkdirSync(evidence,{recursive:true});await page.screenshot({path:`${evidence}/${file}.png`});
}
for(const profile of ['desktop','touch-board'] as const)test.describe(profile,()=>{
  test.setTimeout(90000);
  test.use({viewport:{width:1920,height:1080},hasTouch:profile==='touch-board',deviceScaleFactor:profile==='touch-board'?2:1});
  for(const [title,figure,stepTitle,label,file] of [
      ['Треугольная призма: диагональ грани и противоположное ребро','prism','Косинус угла','CB','line-angle'],
      ['Параллелепипед: наклон плоскости через ребро','box','Косинус угла между плоскостями','−n₂','plane-angle'],
    ])test(`coordinate ${file} comparison draws the correct rays and resets disclosure`,async({page})=>{
      if(profile==='touch-board')await useCoarsePointer(page);await page.goto('/');await waitForScene(page);
      await openTask(page,title,figure);await page.getByLabel('Метод решения',{exact:true}).selectOption('coordinate');await page.getByRole('button',{name:'Решить',exact:true}).click();
      await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();const step=page.locator('.step').filter({has:page.locator('.step__title').filter({hasText:new RegExp(`^${stepTitle}$`)})});await step.click();
      await expect(step).toContainText('противоположн');await expect(page.locator('.scene-label--cue').filter({hasText:new RegExp(`^${label}$`)})).toBeVisible();
      await expect(page.locator('.scene-label--cue').filter({hasText:'φ'})).toBeVisible();await expect(page.locator('.answer__value')).toHaveCount(0);
      await snapshot(page,`${profile}-coordinate-${file}`);
      await page.getByRole('button',{name:'Показать ответ',exact:true}).click();const answer=await page.locator('.answer__value').textContent();
      await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');await expect(page.locator('.answer__value')).toHaveCount(0);await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.getByRole('button',{name:'Показать ответ',exact:true}).click();expect(await page.locator('.answer__value').textContent()).toBe(answer);
      await page.getByLabel('Метод решения',{exact:true}).selectOption('coordinate');await waitForStoredWork(page);await page.reload();await page.waitForSelector('.viewport canvas');
      await expect(page.getByLabel('Метод решения',{exact:true})).toHaveValue('coordinate');await expect(page.locator('.answer__value')).toHaveCount(0);await expect(page.locator('.scene-label--cue')).toHaveCount(0);
  });
  /*
   * A step is addressed by its base title, with the distinguishing suffix optional.
   *
   * When one solution states the same theorem about two objects, `distinguishRepeatedTitles`
   * appends the object each step produces — «Высота равнобедренного треугольника — C₁H₁» beside
   * «— AH₁» — so an anchored match on the bare title finds nothing the moment a second step
   * joins it. Matching `base` or `base — object` holds either way, and every step under one base
   * title is checked instead of whichever happens to come first.
   */
  for(const [title,figure,names,frames,file] of [
      ['Куб: расстояние от A до плоскости BDC₁','cube',['H'],[['Высота равнобедренного треугольника',['H₁']],['Положение основания высоты',['H₁','H₂']]],'cube-namespace'],
      ['Тетраэдр: высота правильного тетраэдра','tetrahedron',['O','M'],[['Радиус основания по медиане',['O₁','M₁']]],'tetrahedron-namespace'],
    ] as const)test(`school ${file} keeps user names distinct on the shared drawing`,async({page})=>{
      if(profile==='touch-board')await useCoarsePointer(page);await page.goto('/');await waitForScene(page);
      await openTask(page,title,figure);
      for(const name of names){await addPointByCoords(page,String([...names].indexOf(name)+1),'1','1');await page.getByTestId('point-row').last().click();const field=page.getByRole('textbox',{name:/^Имя точки /});await field.fill(name);await field.blur();}
      await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');await page.getByRole('button',{name:'Решить',exact:true}).click();await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
      const cue=(name:string)=>page.locator('.scene-label--cue').filter({hasText:new RegExp(`^${name}$`)});
      const titled=(base:string)=>page.locator('.step').filter({has:page.locator('.step__title').filter({hasText:new RegExp(`^${base}(?: — .+)?$`)})});
      for(const [stepTitle,generated] of frames){
        const step=titled(stepTitle);await expect(step.first()).toBeVisible();
        for(let index=0;index<await step.count();index++){
          await step.nth(index).click();
          // The teacher's own names stay on the drawing, and no cue of the proof wears one of them.
          for(const name of names){await expect(page.locator('.viewport-labels .scene-label__name').getByText(name,{exact:true})).toBeVisible();await expect(cue(name)).toHaveCount(0);}
          for(const name of generated)await expect(cue(name)).toBeVisible();
        }
      }
      await titled(frames[0][0]).first().click();for(const name of frames[0][1])await expect(cue(name)).toBeVisible();
      await expect(page.locator('.answer__value')).toHaveCount(0);await snapshot(page,`${profile}-${file}`);
      await page.getByRole('button',{name:'Свернуть шаги',exact:true}).click();await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      for(const name of names)await expect(page.locator('.viewport-labels .scene-label__name').getByText(name,{exact:true})).toBeVisible();
  });
});
