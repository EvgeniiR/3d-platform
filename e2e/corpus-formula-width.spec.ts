import {writeFileSync} from 'node:fs';
import katex from 'katex';
import {test,expect} from './fixtures';
import {useCoarsePointer,waitForScene} from './helpers';
import {LIBRARY,loadLibraryTask} from '../src/tasks/library';
import {resolveScene} from '../src/model/scene';
import {computeFigure,slotsToPoints,toSolvePoints} from '../src/model/figure';
import {givenPlanes} from '../src/tasks/libraryCorpus.testSupport';
import {resolveBodies} from '../src/model/bodies';
import {resolvePolyhedra} from '../src/model/polyhedra';
import {polyhedronSolveInputs} from '../src/model/polyhedronInputs';
import {solve} from '../src/solve/solvers';
import {getTaskSpec,slotIds} from '../src/solve/types';

const formulas=LIBRARY.flatMap(task=>{
  const loaded=loadLibraryTask(task);if(!loaded.ok)throw new Error(task.id);
  const scene=loaded.loaded.scene,resolved=resolveScene(scene),geometry=computeFigure(scene,resolved),points=toSolvePoints(geometry),{slots,planes}=slotsToPoints(loaded.loaded.slots,points);
  const targets:Record<string,string>={};for(const slot of getTaskSpec(task.kind).slots)if(slot.target)targets[task.kind]=slotIds(loaded.loaded.slots[slot.key])[0]??'figure';
  return (task.methods??['coordinate'] as const).flatMap(method=>{
    const outcome=solve(task.kind,{scene,slots,planes:givenPlanes(planes),targets,allPoints:points,method,faces:geometry.faces.map(face=>face.positions),bodies:resolveBodies(scene,resolved).flatMap(body=>body.geometry?[{id:body.id,label:body.kind,geometry:body.geometry}]:[]),polyhedra:polyhedronSolveInputs(scene,resolvePolyhedra(scene,resolved))});
    if(!outcome.ok)throw new Error(`${task.id}/${method}: ${outcome.error}`);
    return outcome.solution.steps.flatMap(step=>step.lines.map(tex=>({id:task.id,method,step:step.title,tex,html:katex.renderToString(tex,{displayMode:true,throwOnError:false,strict:false})})));
  });
});
for(const profile of [{id:'desktop',width:1920,height:1080,coarse:false,dpr:1,content:380},{id:'board',width:1920,height:1080,coarse:true,dpr:2,content:380},{id:'compact-board',width:900,height:900,coarse:true,dpr:1,content:410},{id:'mobile',width:390,height:844,coarse:true,dpr:1,content:309}])test.describe(profile.id,()=>{
  test.use({viewport:{width:profile.width,height:profile.height},hasTouch:profile.coarse,deviceScaleFactor:profile.dpr});
  test('catalogue formulas fit the desktop and board explanation column at readable type size',async({page})=>{
  expect(formulas.filter(formula=>formula.html.includes('katex-error')).map(formula=>({id:formula.id,step:formula.step,tex:formula.tex}))).toEqual([]);
  if(profile.coarse)await useCoarsePointer(page);
  await page.goto('/');await waitForScene(page);
  const runtime=await page.evaluate(()=>({coarse:matchMedia('(pointer:coarse)').matches,noHover:matchMedia('(hover:none)').matches,maxTouchPoints:navigator.maxTouchPoints,dpr:devicePixelRatio,viewport:{width:innerWidth,height:innerHeight}}));
  expect(runtime.coarse).toBe(profile.coarse);expect(runtime.noHover).toBe(profile.coarse);expect(runtime.maxTouchPoints>0).toBe(profile.coarse);expect(runtime.dpr).toBe(profile.dpr);
  const failures=await page.evaluate(async ({formulas,width})=>{
    const host=document.createElement('div');host.className='formula formula--block';host.style.cssText='position:fixed;left:-10000px;visibility:hidden';document.body.append(host);
    // Load the actual KaTeX font variants used by this complete corpus before measuring.
    host.style.width='309px';host.innerHTML=formulas.map(formula=>formula.html).join('');
    void host.offsetHeight;await document.fonts.ready;
    const failures: {id:string;method:string;step:string;tex:string;width:number;actual:number}[]=[];
    // Actual math content after padding: 390 coarse, desktop/coarse, and 900 coarse.
    for(const formula of formulas){
      host.style.width=`${width}px`;host.innerHTML=formula.html;
      if(host.scrollWidth>width+1)failures.push({id:formula.id,method:formula.method,step:formula.step,tex:formula.tex,width,actual:host.scrollWidth});
    }
    host.remove();return failures;
  },{formulas,width:profile.content});
  writeFileSync(`/tmp/3d-platform-corpus-formula-${profile.id}.json`,JSON.stringify({runtime,contentWidth:profile.content,formulas:formulas.length,failures},null,2));
  expect(failures.map(({id,method,step,width,actual})=>({id,method,step,width,actual}))).toEqual([]);
});

});
