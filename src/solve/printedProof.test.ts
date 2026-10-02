/** Check the meaning of emitted arithmetic, independently of a solution's final answer. */
import {givenPlanes} from '../tasks/libraryCorpus.testSupport';
import {expect,it} from 'vitest';
import katex from 'katex';
import {printedArithmetic} from '../math/printedArithmetic.testSupport';
import {resolveScene} from '../model/scene';
import {computeFigure,slotsToPoints,toSolvePoints} from '../model/figure';
import {resolveBodies} from '../model/bodies';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import {LIBRARY,loadLibraryTask} from '../tasks/library';
import type {LibraryTask} from '../tasks/library';
import {solve} from './solvers';
import {getTaskSpec,type SolutionMethod} from './types';
import { slotIds } from './types';
function solution(task:LibraryTask,method:SolutionMethod){
  const loaded=loadLibraryTask(task);if(!loaded.ok)throw Error(loaded.error);
  const scene=loaded.loaded.scene,resolved=resolveScene(scene),figure=computeFigure(scene,resolved),points=toSolvePoints(figure),planes=slotsToPoints(loaded.loaded.slots,points),slots=planes.slots,targets:Record<string,string>={};
  for(const slot of getTaskSpec(task.kind).slots)if(slot.target&&slotIds(loaded.loaded.slots[slot.key])[0])targets[task.kind]=slotIds(loaded.loaded.slots[slot.key])[0];
  const result=solve(task.kind,{slots,planes:givenPlanes(planes.planes),allPoints:points,scene,method,targets,faces:figure.faces.map(f=>f.positions),bodies:resolveBodies(scene,resolved).flatMap(b=>b.geometry?[{id:b.id,label:b.kind,geometry:b.geometry}]:[]),polyhedra:polyhedronSolveInputs(scene,resolvePolyhedra(scene,resolved))});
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
/*
 * In presentation mode the title is the class's only navigation: the counter says «шаг 10
 * из 14» and the title says what that step is. Two steps of one solution under one title
 * leave the counter as the only difference between them, and a solution states a claim
 * once — a second step repeating an earlier one word for word is not a step to read.
 */
it('gives every step of a solution its own identity and title',()=>{
  for(const task of LIBRARY)for(const method of task.methods??['coordinate']){
    const steps=solution(task,method).steps;
    expect(new Set(steps.map(step=>step.id)).size,`${task.id}/${method}: step identities`).toBe(steps.length);
    const titles=steps.map(step=>step.title);
    const repeated=titles.filter((title,index)=>titles.indexOf(title)!==index);
    expect(repeated,`${task.id}/${method}`).toEqual([]);
  }
},20000);
/*
 * A TeX command that lost its backslash is not an error anywhere downstream. `\\dfrac` typed
 * into a template string as `\dfrac` is the escape sequence for `d`, so the formula carries
 * the word `dfrac`, KaTeX renders it as five upright letters inside the fraction's place,
 * and every width, arithmetic and rendering check still passes. What catches it is the
 * corpus's own vocabulary: a word used as a command anywhere must not appear bare anywhere.
 */
const TEX_COMMANDS=['dfrac','frac','sqrt','cdot','ldots','dots','qquad','quad','left','right','angle','perp','parallel','circ','varphi','approx','notin','subset','times','overrightarrow','vec','begin','end','text','sin','cos','tan','operatorname','mathrm','overline','widehat','triangle'];
it('writes every TeX command of the advertised corpus as a command',()=>{
  const printed:[string,string][]=[];
  for(const task of LIBRARY)for(const method of task.methods??['coordinate']){
    const result=solution(task,method);
    for(const line of [...result.steps.flatMap(step=>step.lines),result.answerTex])printed.push([`${task.id}/${method}`,line]);
  }
  // The advertised answer is read from the task book before any solution is opened.
  for(const task of LIBRARY)if(task.expected)printed.push([`${task.id}/expected`,task.expected]);
  const vocabulary=new Set(TEX_COMMANDS);
  for(const [,line] of printed)for(const [,name] of line.matchAll(/\\([A-Za-z]{3,})/g))vocabulary.add(name);
  // A letter or a backslash before the word means a longer command, not a lost one.
  const bare=new RegExp(`(?<![\\\\A-Za-z])(${[...vocabulary].join('|')})(?![A-Za-z])`);
  for(const [label,line] of printed)expect(bare.exec(line)?.[1]??null,`${label}: ${line}`).toBe(null);
  expect(vocabulary.size,'the corpus uses commands beyond the listed ones').toBeGreaterThan(TEX_COMMANDS.length);
},20000);
it('renders every emitted formula of the advertised corpus without TeX parse errors',()=>{
  const errors:string[]=[];
  for(const task of LIBRARY)for(const method of task.methods??['coordinate']){
    const result=solution(task,method);
    for(const line of [...result.steps.flatMap(step=>step.lines),result.answerTex]){
      try{katex.renderToString(line,{throwOnError:true,strict:'ignore'});}catch(error){errors.push(`${task.id}/${method}: ${line}: ${String(error)}`);}
    }
  }
  expect(errors).toEqual([]);
},30000);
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
