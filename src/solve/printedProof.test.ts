/** Check the meaning of emitted arithmetic, independently of a solution's final answer. */
import {expect,it} from 'vitest';
import {printedArithmetic} from '../math/printedArithmetic.testSupport';
import {resolveScene} from '../model/scene';
import {computeFigure,slotsToPoints,toSolvePoints} from '../model/figure';
import {resolveBodies} from '../model/bodies';
import {LIBRARY,loadLibraryTask} from '../tasks/library';
import type {LibraryTask} from '../tasks/library';
import {solve} from './solvers';
import {getTaskSpec,type SolutionMethod} from './types';
function solution(task:LibraryTask,method:SolutionMethod){
  const loaded=loadLibraryTask(task);if(!loaded.ok)throw Error(loaded.error);
  const scene=loaded.loaded.scene,resolved=resolveScene(scene),figure=computeFigure(scene,resolved),points=toSolvePoints(figure),slots=slotsToPoints(loaded.loaded.slots,points).slots,targets:Record<string,string>={};
  for(const slot of getTaskSpec(task.kind).slots)if(slot.target&&loaded.loaded.slots[slot.key]?.[0])targets[task.kind]=loaded.loaded.slots[slot.key][0];
  const result=solve(task.kind,{slots,allPoints:points,scene,method,targets,faces:figure.faces.map(f=>f.positions),bodies:resolveBodies(scene,resolved).flatMap(b=>b.geometry?[{id:b.id,label:b.kind,geometry:b.geometry}]:[])});
  expect(result.ok,`${task.id}/${method}: ${result.ok?'':result.error}`).toBe(true);if(!result.ok)throw Error(result.error);return result.solution;
}
function checkArithmetic(label:string,lines:string[]):number{
  let checked=0;
  for(const line of lines){
    const arithmetic=line.replace(/\\(?:begin|end)\{aligned\}|\\\\|&|\{\}/g,'');
    const clauses=arithmetic.split(/,?\\(?:qquad|quad)/);
    for(const clause of clauses){const values=clause.split('=').map(part=>{try{return printedArithmetic(part.trim());}catch{return null;}});
      for(let i=1;i<values.length;i++){const a=values[i-1],b=values[i];if(a===null||b===null)continue;
        expect(Number.isFinite(a)&&Number.isFinite(b),`${label}: ${line}`).toBe(true);
        expect(Math.abs(a-b),`${label}: ${line}`).toBeLessThan(1e-8*Math.max(1,Math.abs(a),Math.abs(b)));checked++;
      }
    }
  }
  return checked;
}
it('every purely arithmetic adjacent equality in the advertised corpus denotes the same value',()=>{
  let checked=0;
  for(const task of LIBRARY)for(const method of task.methods??['coordinate']){const result=solution(task,method);checked+=checkArithmetic(`${task.id}/${method}`,result.steps.flatMap(step=>step.lines));}
  expect(checked).toBeGreaterThan(200);
},20000);
it('coordinate norms and school substitutions remain true for additive and coefficient-radical dimensions',()=>{
  let checked=0;
  const ids=['school-prism3-diagonal-base-edge','school-box-oblique-triangle-area','school-box-corner-tetrahedron','school-tetrahedron-height','school-pyramid4-centre-face-distance','school-tetrahedron-face-median'];
  for(const id of ids)for(const a of ['3√3','1+√2','(1+√2)/3','3-√2']){
    const original=LIBRARY.find(task=>task.id===id)!;expect(original).toBeDefined();
    const task={...original,template:{...original.template,params:{...original.template.params,a}}};
    for(const method of task.methods??['coordinate'])checked+=checkArithmetic(`${id}/${a}/${method}`,solution(task,method).steps.flatMap(step=>step.lines));
  }
  expect(checked).toBeGreaterThan(100);
},20000);
