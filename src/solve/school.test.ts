import { describe, expect, it } from 'vitest';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { solve, type SolveInput } from './solvers';
import type { SolutionMethod } from './types';

function inputFor(id: string): {kind:typeof LIBRARY[number]['kind'];input:SolveInput} {
  const task=LIBRARY.find(task=>task.id===id)!;
  const loaded=loadLibraryTask(task);
  if(!loaded.ok)throw new Error(loaded.error);
  const scene=loaded.loaded.scene,resolved=resolveScene(scene),figure=computeFigure(scene,resolved),points=toSolvePoints(figure);
  return {kind:task.kind,input:{scene,slots:slotsToPoints(loaded.loaded.slots,points).slots,allPoints:points,faces:figure.faces.map(face=>face.positions)}};
}

describe('independent school proofs',()=>{
  for(const id of ['cube-face-diagonals','cube-midpoint-angle','cube-line-plane','cube-planes-angle','cube-dihedral-abc1','cube-distance-point-plane','cube-distance-point-line','cube-distance-skew','cube-tetra-volume','cube-section-triangle','pyramid-dihedral-base','pyramid-lateral-edge-angle','tetrahedron-dihedral','triangle-area-section']) {
    it(`derives ${id} without vector formulas`,()=>{
      const {kind,input}=inputFor(id);
      const coordinate=solve(kind,{...input,method:'coordinate'});
      const result=solve(kind,{...input,method:'synthetic'});
      expect(result.ok,result.ok?'':result.error).toBe(true);
      if(!result.ok||!coordinate.ok)return;
      expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
      expect(result.solution.steps.every(step=>step.cues.length>0)).toBe(true);
      expect(result.solution.steps.flatMap(step=>step.lines).join(' ')).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
      expect(new Set(result.solution.steps.map(step=>step.id)).size).toBe(result.solution.steps.length);
    });
  }
  for(const id of ['cube-distance-point-plane','cube-distance-skew'])it(`changes the base independently for ${id}`,()=>{
    const {kind,input}=inputFor(id);
    const coordinate=solve(kind,input),result=solve(kind,{...input,method:'volume'});
    expect(result.ok,result.ok?'':result.error).toBe(true);
    if(result.ok&&coordinate.ok)expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
  });
  it('refuses a stale template instead of treating edited coordinates as givens',()=>{
    const {kind,input}=inputFor('cube-face-diagonals');
    input.scene={...input.scene!,points:input.scene!.points.map(point=>point.id==='A'?{...point,def:{kind:'coords',x:'1/10',y:'0',z:'0'}}:point)};
    const resolved=resolveScene(input.scene);input.allPoints=toSolvePoints(computeFigure(input.scene,resolved));
    for(const method of ['synthetic','volume'] as SolutionMethod[])expect(solve(kind,{...input,method}).ok).toBe(false);
  });
});

import { addPoint, sceneFromTemplate } from '../model/scene';
import type { Scene } from '../model/types';
import type { TaskKind } from './types';

function sceneInput(scene:Scene,slots:Record<string,string[]>):SolveInput {
  const figure=computeFigure(scene,resolveScene(scene)),points=toSolvePoints(figure);
  return {scene,allPoints:points,faces:figure.faces.map(face=>face.positions),slots:slotsToPoints(slots,points).slots};
}
function expectSame(kind:TaskKind,input:SolveInput,method:SolutionMethod='synthetic'):void {
  const reference=solve(kind,{...input,method:'coordinate'}),actual=solve(kind,{...input,method});
  expect(reference.ok).toBe(true);
  expect(actual.ok,actual.ok?'':actual.error).toBe(true);
  if(!reference.ok||!actual.ok)return;
  expect(actual.solution.answerTex).toBe(reference.solution.answerTex);
  expect(actual.solution.question).toBe(reference.solution.question);
  expect(actual.solution.steps.every(step=>step.cues.length>0&&step.lines.length>0)).toBe(true);
}

describe('school proof parameter invariants',()=>{
  it('sweeps rectangular scales and shapes rather than relying on cubic symmetry',()=>{
    for(const a of ['1/10','3/2','√2','7'])for(const b of ['1/3','2','√3'])for(const c of ['1/100','5']) {
      const built=sceneFromTemplate('box',{a,b,c});if(!built.ok)throw new Error(built.error);
      for(const [kind,slots] of [
        ['angle-lines',{l1:['A','B1'],l2:['B','C1']}],
        ['angle-line-plane',{line:['A','C1'],plane:['A','B','C']}],
        ['distance-point-line',{point:['A1'],line:['B','D']}],
        ['distance-point-plane',{point:['A'],plane:['B','D','C1']}],
        ['tetrahedron-volume',{tetra:['A','B','D','C1']}],
      ] as [TaskKind,Record<string,string[]>][])expectSame(kind,sceneInput(built.scene,slots));
      expectSame('distance-point-plane',sceneInput(built.scene,{point:['A'],plane:['B','D','C1']}),'volume');
    }
  });
  it.each(['3','4','6','8','12'])('sweeps %s-sided bases across heights and both coordinate origins',(n)=>{
    for(const origin of ['center','vertex'])for(const h of ['1/3','√3','9'])for(const template of ['prism','pyramid']) {
      const built=sceneFromTemplate(template,{n,origin,a:'3/2',h});if(!built.ok)throw new Error(built.error);
      const apex=template==='prism'?'A1':'S';
      expectSame('angle-line-plane',sceneInput(built.scene,{line:[apex,'A'],plane:['A','B','C']}));
      expectSame('triangle-area',sceneInput(built.scene,{tri:[apex,'A','C']}));
      expectSame('tetrahedron-volume',sceneInput(built.scene,{tetra:[apex,'A','B','C']}));
    }
  },20000);
  it('sweeps rational divisions and extensions with similarity and volume ratios',()=>{
    const built=sceneFromTemplate('tetrahedron',{a:'6'});if(!built.ok)throw new Error(built.error);
    for(const t of ['-2','-1/10','1/1000000','1/3','1/2','2/3','11/10','3']) {
      const scene=addPoint(built.scene,{name:'M',role:'aux',def:{kind:'on-line',a:'A',b:'D',t}}).scene;
      expectSame('distance-point-plane',sceneInput(scene,{point:['M'],plane:['A','B','C']}));
      expectSame('distance-point-plane',sceneInput(scene,{point:['M'],plane:['A','B','C']}),'volume');
      expectSame('distance-point-line',sceneInput(scene,{point:['M'],line:['B','C']}));
    }
  });
  it('keeps school normalization free of coordinate assignments',()=>{
    const {kind,input}=inputFor('cube-distance-point-plane');
    for(const method of ['synthetic','volume'] as const) {
      const result=solve(kind,{...input,method,scale:{kind:'symbol',symbol:'a'}});
      expect(result.ok).toBe(true);if(!result.ok)continue;
      expect(result.solution.steps[0].lines.join(' ')).not.toMatch(/X=|Y=|Z=/);
      expect(result.solution.answerTex).toContain('a');
    }
  });
  it('uses existing names and a short elementary proof for equal face diagonals',()=>{
    const {kind,input}=inputFor('cube-face-diagonals');
    const result=solve(kind,{...input,method:'synthetic'});
    expect(result.ok).toBe(true);if(!result.ok)return;
    expect(result.solution.steps.length).toBeLessThanOrEqual(4);
    const text=result.solution.steps.map(step=>step.lines.join(' ')).join(' ');
    expect(text).toContain('AD_{1}');
    expect(text).not.toContain('BM');
    expect(result.solution.steps.map(step=>step.title)).not.toContain('Теорема Стюарта');
  });
  it('retains zero distances and rejects undefined angles',()=>{
    const built=sceneFromTemplate('cube',{a:'4'});if(!built.ok)throw new Error(built.error);
    expectSame('distance-point-plane',sceneInput(built.scene,{point:['A'],plane:['A','B','C']}));
    expectSame('distance-point-line',sceneInput(built.scene,{point:['A'],line:['A','B']}));
    const input=sceneInput(built.scene,{l1:['A','A'],l2:['B','C']});
    expect(solve('angle-lines',{...input,method:'synthetic'}).ok).toBe(false);
  });
});
