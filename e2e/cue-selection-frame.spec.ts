import {mkdirSync} from 'node:fs';
import type {Page} from '@playwright/test';
import {test,expect} from './fixtures';
import {chooseCameraView,nextFrames,useCoarsePointer,waitForScene} from './helpers';
async function openTask(page:Page,title:string,figure:string){
  await page.getByRole('button',{name:'Библиотека',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Библиотека',exact:true});
  await modal.getByRole('tab',{name:'Задачник',exact:true}).click();await modal.getByRole('button',{name:'Готовые задачи',exact:true}).click();
  await modal.getByLabel('Фигура в задачнике',{exact:true}).selectOption(figure==='prism'?'triangular-prism':figure);
  await modal.locator('.library-item').filter({hasText:title}).click();await modal.getByRole('button',{name:'Открыть задачу',exact:true}).click();
  const replacement=page.getByRole('dialog',{name:'Открыть другую сцену?',exact:true});
  if(await replacement.isVisible())await replacement.getByRole('button',{name:'Открыть сцену',exact:true}).click();
  await expect(modal).toBeHidden();
  await expect(page.getByRole('textbox',{name:'Название задачи',exact:true})).toHaveValue(title);
  await expect(page.getByRole('button',{name:'Решить',exact:true})).toBeVisible();
}


for(const profile of ['desktop','touch-board'] as const)test.describe(profile,()=>{
  test.use({viewport:{width:1920,height:1080},hasTouch:profile==='touch-board',deviceScaleFactor:profile==='touch-board'?2:1});
  test('selecting a real vertex without orbit still prepares the first solution frame',async({page})=>{
    if(profile==='touch-board')await useCoarsePointer(page);await page.goto('/');await waitForScene(page);
    await openTask(page,'Треугольная призма: диагональ грани и противоположное ребро','prism');
    await page.getByLabel('Метод решения',{exact:true}).selectOption('synthetic');
    const canvas=page.locator('.viewport canvas'),box=await canvas.boundingBox(),label=await page.locator('[data-point-label="A1"]').boundingBox();
    if(!box||!label)throw new Error('Missing vertex anchor');
    const x=label.x+label.width/2,y=label.y+label.height/2,dx=box.x+box.width/2-x,dy=box.y+box.height/2-y,length=Math.hypot(dx,dy);
    let selected=false;
    for(let shift=0;shift<=48;shift+=4){
      const px=x+dx/length*shift,py=y+dy/length*shift;await page.mouse.move(px,py);await nextFrames(page);
      const readout=page.locator('.scene-readout__name');
      if(await readout.count()&&await readout.first().textContent()==='A₁'){
        if(profile==='touch-board')await page.touchscreen.tap(px,py);else await page.mouse.click(px,py);
        selected=true;break;
      }
    }
    expect(selected).toBe(true);await nextFrames(page,30);
    const before=await page.locator('[data-point-label="A1"]').evaluate(node=>(node as HTMLElement).style.transform);
    await page.getByRole('button',{name:'Решить',exact:true}).click();await nextFrames(page,30);
    const after=await page.locator('[data-point-label="A1"]').evaluate(node=>(node as HTMLElement).style.transform);
    expect(after).not.toBe(before);await expect(page.locator('.scene-label--cue')).toHaveCount(0);await expect(page.locator('.answer__value')).toHaveCount(0);
    await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();await page.locator('.step').last().click();
    const evidence='walkthrough/2026-09-13-school-notation-framing';mkdirSync(evidence,{recursive:true});
    await page.waitForSelector('.viewport canvas');await nextFrames(page,30);await expect(page.locator('.katex-error')).toHaveCount(0);
    await expect.poll(()=>page.locator('.step .formula--block').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
    await page.screenshot({path:`${evidence}/${profile}-synthetic-default.png`});
    await chooseCameraView(page,'вписать');await nextFrames(page,30);await page.screenshot({path:`${evidence}/${profile}-synthetic-fit.png`});
  });
  test('the grouped coordinate norm is readable as complete squared-component lines',async({page})=>{
    if(profile==='touch-board')await useCoarsePointer(page);await page.goto('/');await waitForScene(page);
    await openTask(page,'Треугольная призма: диагональ грани и противоположное ребро','prism');
    await page.getByLabel('Метод решения',{exact:true}).selectOption('coordinate');
    await page.getByRole('button',{name:'Решить',exact:true}).click();await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
    const step=page.locator('.step').filter({has:page.locator('.step__title').filter({hasText:/^Длины векторов$/})});
    await step.click();await expect.poll(async()=>(await step.locator('annotation').allTextContents()).join(' ')).toContain('\\left(3\\sqrt{3}\\right)^2');
    await expect.poll(()=>step.locator('.formula--block').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
    await page.waitForSelector('.viewport canvas');await nextFrames(page,30);await expect(page.locator('.katex-error')).toHaveCount(0);
    const evidence='walkthrough/2026-09-13-school-notation-framing';mkdirSync(evidence,{recursive:true});
    await page.screenshot({path:`${evidence}/${profile}-grouped-norm.png`});await step.screenshot({path:`${evidence}/${profile}-grouped-norm-detail.png`});
  });
  test('the Heron formula and evaluated result remain entirely readable',async({page})=>{
    if(profile==='touch-board')await useCoarsePointer(page);await page.goto('/');await waitForScene(page);
    await openTask(page,'Параллелепипед: плоскость через концы трёх рёбер','box');
    await page.getByLabel('Метод решения',{exact:true}).selectOption('volume');
    await page.getByRole('button',{name:'Решить',exact:true}).click();await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
    const step=page.locator('.step').filter({has:page.locator('.step__title').filter({hasText:/^Площадь треугольника \S+ по формуле Герона$/})}).last();
    await step.click();await expect.poll(async()=>(await step.locator('annotation').allTextContents()).join(' ')).toContain('6\\sqrt{26}');
    await expect.poll(()=>page.locator('.step .formula--block').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
    await page.waitForSelector('.viewport canvas');await nextFrames(page,30);await expect(page.locator('.katex-error')).toHaveCount(0);await expect(page.locator('.answer__value')).toHaveCount(0);
    const evidence='walkthrough/2026-09-13-school-notation-framing';mkdirSync(evidence,{recursive:true});
    await page.screenshot({path:`${evidence}/${profile}-heron.png`});await step.screenshot({path:`${evidence}/${profile}-heron-detail.png`});
  });

});
