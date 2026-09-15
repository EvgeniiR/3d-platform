import { describe, expect, it } from 'vitest';
import { radEq, type Rad } from '../math/rad';
import { vEq, vLenSq, vSub } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { addPoint, resolveScene, sceneFromTemplate } from '../model/scene';
import type { Scene } from '../model/types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { SchoolProof } from './schoolProof';
import { solve, type SolveInput } from './solvers';
import { getTaskSpec, type Cue, type Pt, type SolutionMethod, type SolutionStep, type TaskKind } from './types';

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
  /*
   * Which pair of lines is chosen is the parameter that carries the defect, so the check
   * sweeps every pair of a figure instead of the handful the task book happens to ask
   * about. The three-perpendiculars branch used to answer 90° for any second line meeting
   * the projection at a right angle, the lateral edge AA₁ against the face diagonal AB₁
   * included — the theorem holds for a line of the base plane, and that angle is 45°.
   */
  it('answers every pair of lines of a figure the way the coordinate argument does',()=>{
    const figures:[string,Record<string,string>][]=[['cube',{a:'4'}],['box',{a:'3',b:'4',c:'12'}],
      ['prism',{n:'3',a:'6',h:'8',origin:'vertex'}],['prism',{n:'6',a:'2',h:'3',origin:'vertex'}],
      ['pyramid',{n:'4',a:'6',h:'4',origin:'center'}],['tetrahedron',{a:'6'}]];
    for(const [template,params] of figures) {
      const built=sceneFromTemplate(template,params);if(!built.ok)throw new Error(built.error);
      const names=built.scene.points.filter(point=>point.role==='vertex').map(point=>point.name).slice(0,8);
      const lines=names.flatMap((a,index)=>names.slice(index+1).map(b=>[a,b]));
      for(let first=0;first<lines.length;first++)for(let second=first+1;second<lines.length;second++) {
        const input=sceneInput(built.scene,{l1:lines[first],l2:lines[second]});
        const reference=solve('angle-lines',{...input,method:'coordinate'});
        const actual=solve('angle-lines',{...input,method:'synthetic'});
        if(!reference.ok||!actual.ok)continue;
        const label=`${template}: ${lines[first].join('')} / ${lines[second].join('')}`;
        expect(actual.solution.answerTex,label).toBe(reference.solution.answerTex);
      }
    }
  },30000);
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
  /*
   * In the counter of the presentation mode the title is all the class has to tell step 4
   * from step 7, and a dimension of the figure is exactly what used to repeat there: the
   * lengths a proof rests on enter it lazily, each where the reasoning first needs it, so
   * the base sides, the lateral edges and the height of one pyramid arrive at four
   * different points of the same argument. Stating each of them once, under a name that
   * says what it measures, is a property of every solution over every figure — one worked
   * example only ever shows the order that example happened to ask for.
   */
  it('states each dimension of the figure once, under a name that says what it measures',()=>{
    const figures:[string,Record<string,string>][]=[['cube',{a:'2'}],['box',{a:'2',b:'3',c:'4'}],['tetrahedron',{a:'3'}],
      ...['3','4','6','8','12'].flatMap((n):[string,Record<string,string>][]=>[['prism',{n,a:'2',h:'5'}],['pyramid',{n,a:'2',h:'5'}]])];
    for(const [template,params] of figures) {
      const built=sceneFromTemplate(template,params);if(!built.ok)throw new Error(built.error);
      const apex=template==='prism'?'A1':template==='pyramid'?'S':'D';
      const cases:[TaskKind,Record<string,string[]>][]=[
        ['solid-volume',{body:[]}],['solid-surface-area',{body:[]}],
        ['angle-line-plane',{line:[apex,'A'],plane:['A','B','C']}],
        ['triangle-area',{tri:[apex,'A','C']}],
        ['distance-point-line',{point:[apex],line:['A','B']}],
      ];
      for(const [kind,slots] of cases) {
        const label=`${template} ${JSON.stringify(params)} ${kind}`;
        const result=solve(kind,{...sceneInput(built.scene,slots),method:'synthetic'});
        expect(result.ok,result.ok?'':`${label}: ${result.error}`).toBe(true);if(!result.ok)continue;
        const titles=result.solution.steps.map(step=>step.title);
        expect(titles.filter((title,index)=>titles.indexOf(title)!==index),label).toEqual([]);
        const named=result.solution.steps.filter(step=>step.group);
        // Every one of these proofs rests on lengths the figure gives; none of them is a
        // solution whose steps simply carry no dimension at all.
        expect(named.length,label).toBeGreaterThan(0);
        expect(new Set(named.map(step=>step.group!.code)).size,label).toBe(named.length);
        expect(new Set(named.map(step=>step.title)).size,label).toBe(named.length);
        // A perpendicular the figure's own definition gives states its own length, so the
        // dimension behind it is not a second step: «Высота пирамиды: OS=4» in front of
        // «Высота к основанию: SO⊥(ABCD), h=4» is one claim read out twice.
        const height=result.solution.steps.filter(step=>step.group?.code==='apex-height'||step.title==='Высота к основанию');
        expect(height.length,`${label}: ${height.map(step=>step.title).join(', ')}`).toBeLessThanOrEqual(1);
        for(const step of named) {
          expect(step.title,label).not.toBe('Размеры фигуры');
          expect(step.lines.join(' '),`${label}: ${step.title}`).not.toMatch(/[А-Яа-яЁё]/);
        }
      }
    }
  },20000);
  it('retains zero distances and rejects undefined angles',()=>{
    const built=sceneFromTemplate('cube',{a:'4'});if(!built.ok)throw new Error(built.error);
    expectSame('distance-point-plane',sceneInput(built.scene,{point:['A'],plane:['A','B','C']}));
    expectSame('distance-point-line',sceneInput(built.scene,{point:['A'],line:['A','B']}));
    const input=sceneInput(built.scene,{l1:['A','A'],l2:['B','C']});
    expect(solve('angle-lines',{...input,method:'synthetic'}).ok).toBe(false);
  });
});

/*
 * Every school proof the product shows, from both sources at once.
 *
 * The task book is what a teacher opens, but a board carries a bare template far more
 * often than a library entry, and the two measurement tasks over a plain cube or prism are
 * exactly where a rediscovered premise multiplies. A property about what a proof may not
 * say has to hold over both, so it is checked over both.
 */
interface Proved { label:string; scene:Scene; points:Pt[]; steps:readonly SolutionStep[] }
function schoolCorpus():Proved[] {
  const proved:Proved[]=[];
  for(const task of LIBRARY) {
    const loaded=loadLibraryTask(task);if(!loaded.ok)throw new Error(loaded.error);
    const scene=loaded.loaded.scene,resolved=resolveScene(scene),figure=computeFigure(scene,resolved);
    const points=toSolvePoints(figure),targets:Record<string,string>={};
    for(const slot of getTaskSpec(task.kind).slots)if(slot.target&&loaded.loaded.slots[slot.key]?.[0])targets[task.kind]=loaded.loaded.slots[slot.key][0];
    const input:SolveInput={scene,allPoints:points,targets,slots:slotsToPoints(loaded.loaded.slots,points).slots,
      faces:figure.faces.map(face=>face.positions),
      bodies:resolveBodies(scene,resolved).flatMap(body=>body.geometry?[{id:body.id,label:body.kind,geometry:body.geometry}]:[])};
    for(const method of task.methods??['coordinate']) {
      const result=solve(task.kind,{...input,method});
      expect(result.ok,`${task.id}/${method}: ${result.ok?'':result.error}`).toBe(true);
      if(result.ok)proved.push({label:`${task.id}/${method}`,scene,points,steps:result.solution.steps});
    }
  }
  const figures:[string,Record<string,string>][]=[['cube',{a:'2'}],['box',{a:'2',b:'3',c:'4'}],['tetrahedron',{a:'3'}],
    ...['3','4','6','8','12'].flatMap((n):[string,Record<string,string>][]=>[['prism',{n,a:'2',h:'5'}],['pyramid',{n,a:'2',h:'5'}]])];
  for(const [template,params] of figures) {
    const built=sceneFromTemplate(template,params);if(!built.ok)throw new Error(built.error);
    const scene=built.scene,figure=computeFigure(scene,resolveScene(scene)),points=toSolvePoints(figure);
    const apex=template==='prism'?'A1':template==='pyramid'?'S':'D';
    const cases:[TaskKind,Record<string,string[]>][]=[['solid-volume',{body:[]}],['solid-surface-area',{body:[]}],
      ['angle-line-plane',{line:[apex,'A'],plane:['A','B','C']}],['triangle-area',{tri:[apex,'A','C']}],
      ['distance-point-line',{point:[apex],line:['A','B']}],['distance-point-plane',{point:[apex],plane:['A','B','C']}]];
    for(const [kind,slots] of cases)for(const method of ['synthetic','volume'] as SolutionMethod[]) {
      const result=solve(kind,{...sceneInput(scene,slots),method});
      if(result.ok)proved.push({label:`${template}${params.n??''}/${kind}/${method}`,scene,points,steps:result.solution.steps});
    }
  }
  return proved;
}
/** The corners a step's drawing points at: an angle's own vertex, and two segments meeting. */
function corners(cues:readonly Cue[]):[Pt['position'],Pt['position'],Pt['position']][] {
  const found:[Pt['position'],Pt['position'],Pt['position']][]=[];
  for(const cue of cues)if(cue.kind==='angle')found.push([cue.at,cue.toward1,cue.toward2]);
  const segments=cues.filter((cue):cue is Extract<Cue,{kind:'segment'}>=>cue.kind==='segment');
  for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++)
    for(const [at,away] of [[segments[i].from,segments[i].to],[segments[i].to,segments[i].from]] as const)
      for(const [other,far] of [[segments[j].from,segments[j].to],[segments[j].to,segments[j].from]] as const)
        if(vEq(at,other))found.push([at,away,far]);
  return found;
}
/** The closed polygon a step measures, as the side lengths its drawing shows. */
function sideSquares(step:SolutionStep):Rad[]|null {
  const polygon=step.cues.find((cue):cue is Extract<Cue,{kind:'polygon'}>=>cue.kind==='polygon');
  return polygon?polygon.points.map((point,index)=>vLenSq(vSub(point,polygon.points[(index+1)%polygon.points.length]))):null;
}

describe('a premise the figure gives is not rediscovered',()=>{
  const corpus=schoolCorpus();
  /*
   * A right angle the figure's own definition gives is never proved again from lengths.
   *
   * The cosine rule and the converse Pythagorean theorem both need a third side, and that
   * side is a face or space diagonal derived for no other purpose — so a proof that takes
   * this route states the diagonal, applies the theorem, and arrives at a fact it had
   * already written down in words two steps earlier. One example never shows this: the
   * defect lives in which pair of segments a solution happens to ask about, and a board
   * asks about every pair a cube, a box and a regular prism or pyramid have.
   */
  it('never proves from lengths a right angle the template already gives',()=>{
    let checked=0;
    for(const {label,scene,points,steps} of corpus) {
      const metric=steps.filter(step=>step.title==='Обратная теорема Пифагора'||step.title.startsWith('Прямой угол')||step.title.startsWith('Теорема косинусов'));
      if(!metric.length)continue;
      let proof:SchoolProof;
      try{proof=new SchoolProof(scene,points);}catch{continue;}
      const at=(position:Pt['position'])=>points.find(point=>vEq(point.position,position));
      for(const step of metric) {
        checked++;
        for(const [origin,first,second] of corners(step.cues)) {
          const corner=at(origin),a=at(first),b=at(second);
          if(!corner||!a||!b)continue;
          expect(proof.isTemplateRight(corner,a,b),`${label}: «${step.title}» на угле ${corner.name} между ${a.name} и ${b.name}`).toBe(false);
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  },40000);
  /*
   * A quadrilateral with four equal sides and a right angle is a square, and the step that
   * measures it says so. «Площадь прямоугольника ABCD» over a square of side 4 is a name
   * the class then has to unlearn; the figure is checked from the step's own drawing, so
   * the name and the object cannot drift apart.
   */
  it('calls a square a square and a rectangle a rectangle',()=>{
    let squares=0,rectangles=0;
    for(const {label,steps} of corpus)for(const step of steps) {
      const equal=(sides:Rad[])=>sides.every(side=>radEq(side,sides[0]));
      if(step.title.startsWith('Площадь квадрата ')) {
        const sides=sideSquares(step);
        expect(sides?.length,`${label}: ${step.title}`).toBe(4);
        expect(equal(sides!),`${label}: ${step.title}`).toBe(true);squares++;
      }
      if(step.title.startsWith('Площадь прямоугольника ')) {
        const sides=sideSquares(step);
        expect(sides?.length,`${label}: ${step.title}`).toBe(4);
        expect(equal(sides!),`${label}: ${step.title} измеряет квадрат`).toBe(false);rectangles++;
      }
    }
    expect(squares).toBeGreaterThan(0);
    expect(rectangles).toBeGreaterThan(0);
  },40000);
  /*
   * A face the figure's own definition hands over is stated once, not assembled.
   *
   * Its sides may be measured — a proof has to know how long they are — and the step that
   * reads the whole solid names them all at once, which is where the declaration gets its
   * premise from. What may not happen is a step relating two of those sides to each
   * other: proving the opposite pair parallel, or the second pair equal, is the premise
   * being rediscovered, in the order we keep removing — derivation first, premise after.
   * Which steps those are is not listed here. A step is one of them when it carries two
   * sides of the face as segments, measures neither (no dimension group) and is about no
   * polygon of its own.
   */
  it('assembles no face the figure already gives as a rectangle',()=>{
    let declared=0;
    for(const {label,scene,points,steps} of corpus) {
      let proof:SchoolProof;
      try{proof=new SchoolProof(scene,points);}catch{continue;}
      const at=(position:Pt['position'])=>points.find(point=>vEq(point.position,position));
      for(const declaration of steps) {
        const outline=declaration.cues.find((cue):cue is Extract<Cue,{kind:'polygon'}>=>cue.kind==='polygon');
        if(!outline||outline.points.length!==4)continue;
        const corners=outline.points.map(at);
        if(corners.some(corner=>!corner)||!proof.templateRectangleNote(corners as Pt[]))continue;
        if(!declaration.title.endsWith('по определению фигуры'))continue;
        declared++;
        const sides=outline.points.map((point,index)=>[point,outline.points[(index+1)%4]] as const);
        const onFace=(cue:Cue)=>cue.kind==='segment'&&sides.some(([p,q])=>(vEq(cue.from,p)&&vEq(cue.to,q))||(vEq(cue.from,q)&&vEq(cue.to,p)));
        for(const step of steps) {
          if(step.id===declaration.id||step.group||step.cues.some(cue=>cue.kind==='polygon'))continue;
          expect(step.cues.filter(onFace).length<2,`${label}: «${step.title}» связывает стороны грани, которую даёт определение фигуры («${declaration.title}»)`).toBe(true);
        }
      }
    }
    expect(declared).toBeGreaterThan(0);
  },40000);
  /*
   * Heron's formula is what is left when nothing shorter applies. A lateral face of a
   * regular pyramid is isosceles always, and there the school move is the median to the
   * base: it is the altitude, so h²=a²−b²/4 and S=bh/2 — two lines instead of a
   * semiperimeter of three radicals. A triangle with two equal sides therefore never
   * reaches Heron.
   */
  it('keeps Heron for a triangle with no two equal sides',()=>{
    let scalene=0;
    for(const {label,steps} of corpus)for(const step of steps) {
      if(!step.title.includes('по формуле Герона'))continue;
      const sides=sideSquares(step);
      expect(sides?.length,`${label}: ${step.title}`).toBe(3);
      for(let i=0;i<3;i++)expect(radEq(sides![i],sides![(i+1)%3]),`${label}: ${step.title} — равнобедренный треугольник`).toBe(false);
      scalene++;
    }
    expect(scalene).toBeGreaterThan(0);
  },40000);
});
