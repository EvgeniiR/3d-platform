/** Adversarial proof-domain checks, independent of the authored catalogue. */
import { describe, expect, it } from 'vitest';
import { addPoint, resolveScene, sceneFromTemplate } from '../model/scene';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import type { Scene } from '../model/types';
import { getMethodOptions } from './methods';
import { solve, type SolveInput } from './solvers';
import type { Solution, TaskKind } from './types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';

function input(scene:Scene,slots:Record<string,string[]>):SolveInput {
  const figure=computeFigure(scene,resolveScene(scene)),points=toSolvePoints(figure);
  return {scene,slots:slotsToPoints(slots,points).slots,allPoints:points,faces:figure.faces.map(face=>face.positions)};
}
function template(id:string,params:Record<string,string>):Scene {
  const built=sceneFromTemplate(id,params);if(!built.ok)throw new Error(built.error);return built.scene;
}
function school(kind:TaskKind,data:SolveInput,method:'synthetic'|'volume'='synthetic'):Solution {
  const result=solve(kind,{...data,method});expect(result.ok,result.ok?'':result.error).toBe(true);
  if(!result.ok)throw new Error(result.error);return result.solution;
}
function text(solution:Solution):string{return solution.steps.flatMap(step=>[...step.lines,step.note??'']).join('\n');}

describe('nondegenerate premises and signed divisions',()=>{
  it.each(['1/3','4','√2'])('refuses collapsed lines and collinear planes before every method (%s)',a=>{
    const cube=template('cube',{a});
    const coincident=addPoint(cube,{name:'M',role:'aux',def:{kind:'on-line',a:'A',b:'B',t:'0'}}).scene;
    const line=input(coincident,{line:['A','M'],plane:['A','B','C']});
    expect(()=>getMethodOptions('angle-line-plane',line)).not.toThrow();
    expect(getMethodOptions('angle-line-plane',line).every(option=>!option.available)).toBe(true);
    const midpoint=addPoint(cube,{name:'M',role:'aux',def:{kind:'midpoint',a:'A',b:'B'}}).scene;
    const plane=input(midpoint,{point:['A1'],plane:['A','B','M']});
    expect(()=>getMethodOptions('distance-point-plane',plane)).not.toThrow();
    expect(getMethodOptions('distance-point-plane',plane).every(option=>!option.available)).toBe(true);
  });
  it.each(['-2','-1/2','0','1/2','1','2'])('proves membership without a zero-height similarity ratio at t=%s',t=>{
    const scene=addPoint(template('cube',{a:'4'}),{name:'M',role:'aux',def:{kind:'on-line',a:'A',b:'B',t}}).scene;
    for(const method of ['synthetic','volume'] as const){
      const result=school('distance-point-plane',input(scene,{point:['M'],plane:['A','B','C']}),method);
      expect(result.answerTex).toBe('d = 0');
      expect(text(result)).not.toMatch(/\\dfrac\{MM\}|\\dfrac\{[^}]*\}\{BB\}/);
      expect(result.steps.map(step=>step.title)).not.toContain('Высоты в подобных треугольниках');
    }
  });
  it.each(['-2','-1/2','0','1/2','1','2'])('keeps length ratios nonnegative and separates collapsed figures at t=%s',t=>{
    let scene=template('tetrahedron',{a:'6'});
    for(const [name,end] of [['M','B'],['N','C'],['K','D']])scene=addPoint(scene,{name,role:'aux',def:{kind:'on-line',a:'A',b:end,t}}).scene;
    for(const [kind,slots] of [['triangle-area',{tri:['M','N','K']}],['tetrahedron-volume',{tetra:['A','M','N','K']}]] as [TaskKind,Record<string,string[]>][]){
      const data=input(scene,slots),result=school(kind,data),reference=solve(kind,{...data,method:'coordinate'});
      expect(reference.ok).toBe(true);if(reference.ok)expect(result.answerTex).toBe(reference.solution.answerTex);
      expect(text(result)).not.toMatch(/\\dfrac\{A[MKN]\}\{[ABCD]+\}[^\n]*=-/);
      if(t==='0')expect(result.steps.map(step=>step.title).join(' ')).not.toMatch(/подоб|Подоб/);
    }
  });
  it.each(['-2','1/2','2'])('does not apply solid similarity to coplanar rays at t=%s',t=>{
    let scene=template('cube',{a:'4'});
    for(const [name,end] of [['M','B'],['N','C'],['K','D']])scene=addPoint(scene,{name,role:'aux',def:{kind:'on-line',a:'A',b:end,t}}).scene;
    const result=school('tetrahedron-volume',input(scene,{tetra:['A','M','N','K']}));
    expect(result.answerTex).toBe('V = 0');
    expect(result.steps.map(step=>step.title)).not.toContain('Объёмы подобных пирамид');
  });
  it('treats coplanar nonparallel lines as intersecting in both methods',()=>{
    const data=input(template('cube',{a:'4'}),{l1:['A','C'],l2:['B','D']});
    for(const method of ['synthetic','volume'] as const){const result=school('distance-skew-lines',data,method);expect(result.answerTex).toBe('d = 0');expect(text(result)).not.toMatch(/BD\\parallel \(|параллелепипед с третьим ребром/);}
  });
});

describe('semantic constructions and elementary strategies',()=>{
  it('recognizes the same base center from the face-center tool and opposite-vertex midpoint',()=>{
    const base=template('pyramid',{n:'4',a:'6',h:'4',origin:'center'});
    const scenes=[addPoint(base,{name:'O',role:'aux',def:{kind:'face-center',refs:['A','B','C','D'],definition:'parallelogram-diagonals'}}).scene,addPoint(base,{name:'O',role:'aux',def:{kind:'midpoint',a:'A',b:'C'}}).scene];
    const results=scenes.map(scene=>school('distance-point-plane',input(scene,{point:['O'],plane:['S','A','B']})));
    expect(results.map(result=>result.answerTex)).toEqual(['d = \\dfrac{12}{5} \\approx 2,4','d = \\dfrac{12}{5} \\approx 2,4']);
    for(const result of results){expect(result.steps.length).toBeLessThanOrEqual(15);expect(result.steps.map(step=>step.title)).toContain('Перпендикулярное сечение');}
  });
  it('resolves a construction DAG independently of storage order and irrelevant free points',()=>{
    const cube=template('cube',{a:'4'});
    let defined=addPoint(cube,{name:'M',role:'aux',def:{kind:'midpoint',a:'A',b:'B'}}).scene;
    defined=addPoint(defined,{name:'H',role:'aux',def:{kind:'foot-line',point:'M',a:'B',b:'C1'}}).scene;
    defined=addPoint(defined,{name:'N',role:'aux',def:{kind:'midpoint',a:'M',b:'H'}}).scene;
    const counts=defined.points.length;
    for(let offset=0;offset<counts;offset++)for(const reverse of [false,true]) {
      const rotated=[...defined.points.slice(offset),...defined.points.slice(0,offset)];
      const scene={...defined,points:reverse?rotated.reverse():rotated};
      expect(resolveScene(scene).errors).toEqual([]);
      expect(school('triangle-area',input(scene,{tri:['A','B','C']})).answerTex).toBe('S = 8');
      const selected=input(scene,{point:['N'],line:['B','C1']});
      const actual=school('distance-point-line',selected),reference=solve('distance-point-line',selected);
      expect(reference.ok).toBe(true);if(reference.ok)expect(actual.answerTex).toBe(reference.solution.answerTex);
    }
    let unrelated=addPoint(cube,{name:'F',role:'aux',def:{kind:'coords',x:'1',y:'1',z:'1'}}).scene;
    unrelated=addPoint(unrelated,{name:'H',role:'aux',def:{kind:'foot-line',point:'F',a:'B',b:'C1'}}).scene;
    expect(resolveScene(unrelated).errors).toEqual([]);
    expect(school('triangle-area',input(unrelated,{tri:['A','B','C']})).answerTex).toBe('S = 8');
    const unavailable=solve('triangle-area',{...input(unrelated,{tri:['A','H','C']}),method:'synthetic'});
    expect(unavailable.ok).toBe(false);
    if(!unavailable.ok)expect(unavailable.error).not.toMatch(/K|P|H/);
  });
  it.each(['-1','0','1/3','1','2'])('preserves a coincident foot when its defining line is reversed at t=%s',t=>{
    let scene=addPoint(template('cube',{a:'4'}),{name:'M',role:'aux',def:{kind:'on-line',a:'B',b:'C1',t}}).scene;
    scene=addPoint(scene,{name:'H',role:'aux',def:{kind:'foot-line',point:'M',a:'C1',b:'B'}}).scene;
    for(const slots of [{point:['H'],line:['A','D']},{point:['H'],line:['C1','B']}]) {
      const data=input(scene,slots),reference=solve('distance-point-line',data),actual=school('distance-point-line',data);
      expect(reference.ok).toBe(true);if(reference.ok)expect(actual.answerTex).toBe(reference.solution.answerTex);
    }
  });
  it('does not bind the proof to vertex ids, source order, or original names',()=>{
    const original=template('cube',{a:'4'}),map=new Map(original.points.map((p,i)=>[p.id,{id:`vertex-${i}`,name:`Q${i}`} ]));
    const scene={...original,points:original.points.map(p=>({...p,...map.get(p.id)!})).reverse()};
    const ids=(names:string[])=>names.map(name=>map.get(name)!.id);
    const result=school('distance-skew-lines',input(scene,{l1:ids(['A','B1']),l2:ids(['B','C1'])}),'volume');
    expect(text(result)).not.toMatch(/основанию ABC|AB·CD/);
    expect(result.question).toContain('Q');
  });
  it.each(['school-tetrahedron-skew-distance','school-pyramid3-skew-opposite-edges','cube-section-hexagon'])('uses an elementary spatial strategy for %s',id=>{
    const task=LIBRARY.find(task=>task.id===id)!;const loaded=loadLibraryTask(task);if(!loaded.ok)throw new Error(loaded.error);
    const result=school(task.kind,input(loaded.loaded.scene,loaded.loaded.slots));
    expect(result.steps.length).toBeLessThanOrEqual(id==='cube-section-hexagon'?20:12);
    expect(result.steps.map(step=>step.title).join(' ')).toMatch(id==='cube-section-hexagon'?/Центр фигуры лежит в сечении/:/Общий перпендикуляр в плоском сечении/);
  });
});
