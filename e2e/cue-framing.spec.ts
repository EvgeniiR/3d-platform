import {mkdirSync,writeFileSync} from 'node:fs';
import type {Page} from '@playwright/test';
import {test,expect} from './fixtures';
import { chooseMethod, chooseCameraView, nextFrames, useCoarsePointer, waitForScene, waitForStoredWork, expectOpenedTask, expectMethod, openWalkthrough, walkthroughEntry, stepRows } from './helpers';
const evidence='walkthrough/2026-09-13-school-notation-framing';
async function openTask(page:Page,title:string,figure:string){
  await page.getByRole('button',{name:'Библиотека',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Библиотека',exact:true});
  await modal.getByRole('tab',{name:'Задачник',exact:true}).click();await modal.getByRole('button',{name:'Все задачи'}).click();
  await modal.getByLabel('Фигура в задачнике',{exact:true}).selectOption(figure==='prism'?'triangular-prism':figure);
  await modal.locator('.library-item').filter({hasText:title}).click();await modal.getByRole('button',{name:'Открыть задачу',exact:true}).click();
  const replacement=page.getByRole('dialog',{name:'Открыть другую задачу?',exact:true});
  if(await replacement.isVisible())await replacement.getByRole('button',{name:'Открыть задачу',exact:true}).click();
  await expect(modal).toBeHidden();
  await expectOpenedTask(page, title);
  await expect(walkthroughEntry(page)).toBeVisible();
}

const title='Треугольная призма: диагональ грани и противоположное ребро';
async function anchors(page:Page){
  await nextFrames(page, 30);
  return page.locator('[data-point-label]').evaluateAll(nodes=>nodes.map(node=>({id:(node as HTMLElement).dataset.pointLabel,transform:(node as HTMLElement).style.transform})));
}
function expectSameCamera(actual: Awaited<ReturnType<typeof anchors>>, expected: Awaited<ReturnType<typeof anchors>>, tolerance = .05) {
  expect(actual.map(point=>point.id)).toEqual(expected.map(point=>point.id));
  for(let i=0;i<actual.length;i++) {
    const coordinates=(text:string)=>[...text.matchAll(/(-?[\d.]+)px/g)].map(match=>Number(match[1]));
    const before=coordinates(expected[i].transform),after=coordinates(actual[i].transform);
    expect(after.length).toBe(before.length);
    // OrbitControls damping can finish by thousandths of a CSS pixel after a gesture.
    for(let j=0;j<after.length;j++)expect(Math.abs(after[j]-before[j])).toBeLessThan(tolerance);
  }
}
async function capture(page:Page,file:string){
  await page.waitForSelector('.viewport canvas');await nextFrames(page);
  await expect(page.locator('.katex-error')).toHaveCount(0);mkdirSync(evidence,{recursive:true});
  const runtime=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,coarse:matchMedia('(pointer: coarse)').matches,fine:matchMedia('(pointer: fine)').matches,anyCoarse:matchMedia('(any-pointer: coarse)').matches,maxTouchPoints:navigator.maxTouchPoints}));
  writeFileSync(`${evidence}/${file}-runtime.json`,JSON.stringify(runtime,null,2));
  await page.screenshot({path:`${evidence}/${file}.png`});
}
async function angleStep(page:Page){
  await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
  await stepRows(page, /^Косинус угла$/).locator('button.step').click();
  await expect(page.locator('.scene-label--cue').filter({hasText:/^CB$/})).toBeVisible();
}
for(const profile of ['desktop','touch-board'] as const)test.describe(profile,()=>{
  test.setTimeout(90000);
  test.use({viewport:{width:1920,height:1080},hasTouch:profile==='touch-board',deviceScaleFactor:profile==='touch-board'?2:1});
  test('prepared default and explicit fit show the full translated vector without reveal camera jumps',async({page,browser})=>{
    if(profile==='touch-board')await useCoarsePointer(page);await page.goto('/');await waitForScene(page);
    await openTask(page,title,'prism');await chooseMethod(page, 'coordinate');
    const untouched=await anchors(page);const initial=await page.locator('.viewport canvas').boundingBox();
    await page.mouse.click(initial!.x+initial!.width*.88,initial!.y+initial!.height*.18);
    await openWalkthrough(page);await expect(page.locator('.scene-label--cue')).toHaveCount(0);
    expect(await anchors(page)).not.toEqual(untouched);
    const prepared=await anchors(page);await angleStep(page);expectSameCamera(await anchors(page),prepared);
    await expect(page.locator('.answer__value')).toHaveCount(0);await capture(page,`${profile}-default-vector`);
    const canvas=page.locator('.viewport canvas'),box=await canvas.boundingBox();expect(box).not.toBeNull();
    for(const [dx,dy] of [[23,28],[35,40],[47,52]]){
      await chooseCameraView(page,'вписать');
      await page.mouse.move(box!.x+box!.width*.6,box!.y+box!.height*.5);await page.mouse.down();
      await page.mouse.move(box!.x+box!.width*.6+dx,box!.y+box!.height*.5+dy,{steps:8});await page.mouse.up();await nextFrames(page,40);
      await capture(page,`${profile}-adjacent-${dx}-${dy}`);
    }
    await chooseCameraView(page,'вписать');await capture(page,`${profile}-fit-vector`);
    const fit=await anchors(page);await page.getByRole('button',{name:'Свернуть шаги',exact:true}).click();expectSameCamera(await anchors(page),fit);
    await chooseMethod(page, 'synthetic');expectSameCamera(await anchors(page),fit);
    await chooseMethod(page, 'coordinate');expectSameCamera(await anchors(page),fit);
    await page.getByRole('button',{name:'Показать все шаги',exact:true}).click();
    const lengths=stepRows(page, /^Длины векторов$/);await lengths.locator('button.step').click();
    await expect.poll(async()=>(await lengths.locator('annotation').allTextContents()).join(' ')).toContain('\\left(3\\sqrt{3}\\right)^2');
    await capture(page,`${profile}-grouped-norm`);
    await waitForStoredWork(page);await page.reload();await page.waitForSelector('.viewport canvas');
    await expectMethod(page, 'coordinate');await expect(page.locator('.scene-label--cue')).toHaveCount(0);await expect(page.locator('.answer__value')).toHaveCount(0);
    if(profile==='desktop') {
      await page.getByRole('button',{name:'Библиотека',exact:true}).click();await page.getByRole('button',{name:'Скачать архив',exact:true}).click();
      const downloadEvent=page.waitForEvent('download');await page.getByRole('dialog',{name:'Экспорт файлом'}).getByRole('button',{name:'Текущая задача',exact:true}).click();
      const path=await(await downloadEvent).path();if(!path)throw new Error('Missing exported lesson');
      const context=await browser.newContext({viewport:{width:1920,height:1080}});const recipient=await context.newPage();await recipient.goto('/');await waitForScene(recipient);
      await recipient.getByRole('button',{name:'Библиотека',exact:true}).click();const chooser=recipient.waitForEvent('filechooser');await recipient.getByRole('button',{name:'Открыть файл',exact:true}).click();await(await chooser).setFiles(path);
      await expectOpenedTask(recipient, title);
      await expectMethod(recipient, 'coordinate');
      await expect(recipient.locator('.scene-label--cue')).toHaveCount(0);await expect(recipient.locator('.answer__value')).toHaveCount(0);await context.close();
    }

  });
  for (const action of ['preset', 'orbit', 'zoom', 'pan'] as const) {
    test(`explicit ${action} before solving preserves teacher camera intent`, async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, title, 'prism');
      await chooseMethod(page, 'coordinate');
      if (action === 'preset') {
        await chooseCameraView(page, 'спереди');
      } else {
        const box = (await page.locator('.viewport canvas').boundingBox())!;
        const x = box.x + box.width * .88, y = box.y + box.height * .18;
        await page.mouse.move(x, y);
        if (action === 'zoom') await page.mouse.wheel(0, 100);
        else {
          const button = action === 'pan' ? 'right' : 'left';
          await page.mouse.down({ button });
          await page.mouse.move(x + 38, y + 25, { steps: 8 });
          await page.mouse.up({ button });
        }
      }
      await nextFrames(page, 60);
      const chosen = await anchors(page);
      await openWalkthrough(page);
      // The card takes the right side and the canvas changes shape: the teacher's view keeps its
      // direction and its reach, and a label may stand a few pixels off where the new middle of
      // the canvas puts it. What follows is exact: no step moves the camera.
      const entered = await anchors(page);
      expectSameCamera(entered, chosen, 4);
      await angleStep(page);
      expectSameCamera(await anchors(page), entered);
    });
  }
});
