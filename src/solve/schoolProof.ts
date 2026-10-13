import { tr } from '../i18n/messages';
/**
 * A small Euclidean proof graph. Coordinates certify candidates and place drawing cues;
 * a metric fact enters the graph only with a template premise or a school theorem.
 */
import { cosDeg, parseExact } from '../math/parse';
import { displayName, escapeName, plainName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { alignedSumTex, productSubstitutionTex, quotientSubstitutionTex, ratioSubstitutionTex, substitutedTerm, substitutionLines } from './helpers';
import { RAD_ZERO, type Rad, radAbs, radAdd, radDiv, radEq, radFromInt, radFromRat, radIsZero, radMul, radNeg, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vScale, vSub } from '../math/vec3';
import { definitionRefs, faceRefsForDisplay, resolveScene, sceneFromTemplate } from '../model/scene';
import type { Scene } from '../model/types';
import { resolveTemplateDimensions } from '../model/templates';
import { regularTemplateDimensionSteps } from './templateDimensionSteps';
import { namedPlane, type PlaneNaming } from './planeNames';
import type { Cue, Pt, SolutionStep } from './types';

/**
 * The templates whose definitions the geometric and volume arguments know: the general
 * bodies do not imply these regularity and perpendicularity premises; their general
 * metric questions are solved by coordinates instead (D-091).
 */
export const SCHOOL_PROOF_TEMPLATES = ['cube', 'box', 'prism', 'pyramid', 'tetrahedron', 'octahedron'] as const;
/**
 * The general bodies deliberately seed no metric facts here. Their supported similarity
 * arguments derive the required base area and height from the selected template givens
 * in `similarityBodySchool.ts` (`SchoolProof`'s `general` option).
 */
export const GENERAL_PROOF_TEMPLATES = ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'] as const;

export class SchoolProofError extends Error {}
/** What a seeded length measures: the merge identity and the title the class reads. */
interface Dimension { code: string; title: string; plural?: string }
export interface LengthFact { a: Pt; b: Pt; sq: Rad; steps: SolutionStep[] }
interface Division { a: Pt; b: Pt; t: Rad; steps: SolutionStep[] }
const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const ONE = radFromInt(1);
const TWO_LOCAL = radFromInt(2);
const ZERO_LOCAL = radFromInt(0);
const radMulRatLocal=(n:number,d:number):Rad=>radFromRat(rat(BigInt(n),BigInt(d)));
const QUARTER=radMulRatLocal(1,4);
const MINUS_ONE=radFromInt(-1);
export const texPoint = (p: Pt): string => escapeName(p.name);
export const texSegment = (a: Pt, b: Pt): string => texPoint(a) + texPoint(b);
/**
 * A segment's name inside a step title: plain letters, the way a formula names it.
 *
 * In the walkthrough the counter shows the title alone, so a step about one segment
 * pair says which pair in the title itself.
 */
export const segmentTitle = (a: Pt, b: Pt): string => displayName(a.name) + displayName(b.name);
/**
 * What kind of point a construction builds, said in the title the class reads.
 *
 * In the walkthrough the step counter is the class's only navigation, and “step 8 of 17: Auxiliary construction” says nothing about the step: three steps of one
 * construction read alike and only the last of them named what it was for. Everything the
 * title needs is already in the division — the segment and the directed share `t` — so the
 * rule is written once here instead of at each `divide`, where every caller would spell
 * its own variant of the same four cases.
 *
 * A point the task statement gives keeps that provenance: the class is not being asked to
 * build it, and the same sentence distinguishes “Midpoint of segment SC by the statement” from the
 * midpoint the argument adds on the neighbouring edge.
 */
function divisionTitle(a: Pt, b: Pt, t: Rad, given = false): string {
  const segment = segmentTitle(a, b), from = given ? tr(" по условию") : '';
  if (radEq(t, HALF)) return tr("Середина отрезка {{0}}{{1}}", [segment, from]);
  if (radSign(t) < 0) return tr("Точка на продолжении {{0}} за {{1}}{{2}}", [segment, displayName(a.name), from]);
  if (radSign(radSub(t, ONE)) > 0) return tr("Точка на продолжении {{0}} за {{1}}{{2}}", [segment, displayName(b.name), from]);
  return tr("Точка на отрезке {{0}}{{1}}", [segment, from]);
}
export const segmentCue = (a: Pt, b: Pt, color: Cue['color'] = 'aux'): Cue => ({ kind: 'segment', from: a.position, to: b.position, color, label: displayName(a.name) + displayName(b.name) });
export function combineSteps(...groups: readonly SolutionStep[][]): SolutionStep[] {
  const found = new Set<string>();
  return groups.flat().filter((step) => !found.has(step.id) && Boolean(found.add(step.id)));
}
function square(value: Rad): Rad { return radMul(value, value); }

export class SchoolProof {
  readonly points: Pt[];
  private readonly facts = new Map<string, LengthFact>();
  private readonly divisions = new Map<string, Division>();
  private readonly transferredLengths = new Map<string,{a:Pt;b:Pt;steps:SolutionStep[]}>();
  private readonly visiting = new Set<string>();
  private readonly aliases = new Map<string,{point:Pt;steps:SolutionStep[]}>();
  private readonly alternatives = new Map<string,Division[]>();
  /*
   * The bare step `divide` writes for a point it has just built, kept per point so that a
   * theorem landing on the same point can take its place. Only auxiliary points are here:
   * a point the statement gives keeps the step that says so.
   */
  private readonly construction=new Map<string,SolutionStep>();
  private nativeVertices:Pt[]=[];
  private readonly baseCenters=new Map<string,Pt[]>();
  private readonly centerDefinitions=new Map<string,SolutionStep[]>();
  private serial = 0;
  // Proof premises are local, but auxiliary identifiers belong to the whole drawing.
  private readonly reservedNames = new Set<string>();
  /** Names the scene itself owns: a renumbering of auxiliary points may not take one. */
  readonly sceneNames = new Set<string>();
  /** Auxiliary names handed out, in the order they were handed out (`closeNameGaps`). */
  readonly allocatedNames: string[] = [];
  private readonly reservedIds = new Set<string>();
  private readonly nativeIds = new Set<string>();
  private readonly source: Scene;
  /** The faces the task names, in the order it writes them (`SolveInput.planeNames`). */
  private readonly naming: PlaneNaming|undefined;

  constructor(scene: Scene | undefined, points: readonly Pt[] = [], requiredIds?:ReadonlySet<string>, naming?:PlaneNaming, general=false) {
    this.naming=naming;
    if (!scene?.template || !((general?GENERAL_PROOF_TEMPLATES:SCHOOL_PROOF_TEMPLATES) as readonly string[]).includes(scene.template.id)) {
      throw new SchoolProofError(tr("Геометрический метод не решает задачу на этой фигуре: он опирается на свойства, которые фигура имеет по определению, а знает их для куба, прямоугольного параллелепипеда, правильных призмы и пирамиды, правильных тетраэдра и октаэдра. Для этой фигуры выберите координатно-векторный метод, а сечение можно построить и методом следов."));
    }
    for (const point of [...scene.points, ...points]) {
      this.reservedNames.add(plainName(point.name));
      this.sceneNames.add(plainName(point.name));
      this.reservedIds.add(point.id);
    }
    const allowed=new Set(scene.points.filter(p=>p.role==='vertex').map(p=>p.id));
    if(requiredIds){const byId=new Map(scene.points.map(p=>[p.id,p]));const include=(id:string):void=>{if(allowed.has(id))return;allowed.add(id);const p=byId.get(id);if(p)definitionRefs(p.def).forEach(include);};requiredIds.forEach(include);}
    else scene.points.forEach(p=>allowed.add(p.id));
    this.source = {...scene,points:scene.points.filter(p=>allowed.has(p.id))};
    const resolved = resolveScene(scene);
    if(resolved.errors.length)throw new SchoolProofError(tr("Не все точки фигуры определены точно. Исправьте определения точек перед решением."));
    this.points = (points.length ? [...points] : resolved.points.filter((point) => point.position).map((point) => ({ id: point.id, name: point.name, position: point.position! }))).filter(p=>allowed.has(p.id));
    const built = sceneFromTemplate(scene.template.id, scene.template.params);
    if (!built.ok) throw new SchoolProofError(built.error);
    const reference = resolveScene(built.scene);
    if(scene.points.filter(point=>point.role==='vertex').length!==built.scene.points.filter(point=>point.role==='vertex').length)throw new SchoolProofError(tr("Состав вершин изменён: свойства исходного шаблона больше не описывают всю фигуру. Выберите координатно-векторный метод."));
    const vertices = built.scene.points.filter((point) => point.role === 'vertex').map((point) => {
      const expected = reference.byId.get(point.id)?.position;
      const nativeIds = new Set(scene.points.filter(p=>p.role==='vertex').map(p=>p.id));
      const actual = expected ? this.points.find(candidate=>nativeIds.has(candidate.id)&&vEq(candidate.position,expected)) : undefined;
      if (!actual || !expected || !vEq(actual.position, expected)) {
        throw new SchoolProofError(tr("Вершины изменены вручную: свойства исходного шаблона больше не подтверждены. Восстановите размеры фигуры или выберите координатно-векторный метод."));
      }
      return actual;
    });
    this.nativeVertices=vertices;
    vertices.forEach(point=>this.nativeIds.add(point.id));
    this.seed(vertices);
    const ordered:Scene['points']=[],visited=new Set<string>();
    const byId=new Map(scene.points.map(point=>[point.id,point]));
    const visit=(id:string):void=>{if(visited.has(id))return;visited.add(id);const point=byId.get(id);if(!point)return;for(const dependency of definitionRefs(point.def))visit(dependency);ordered.push(point);};
    this.source.points.forEach(point=>visit(point.id));
    for (const point of ordered) {
      const p = this.points.find((candidate) => candidate.id === point.id);
      if (!p || point.role === 'vertex') continue;
      const def = point.def;
      if (def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line') {
        const a = this.point(def.a), b = this.point(def.b);
        const t = def.kind === 'midpoint' ? HALF : def.kind === 'on-line' ? parseExact(def.t) : radDiv(parseExact(def.m), radAdd(parseExact(def.m), parseExact(def.n)));
        if (!t) throw new SchoolProofError(tr("Отношение отрезков не удаётся вычислить точно."));
        this.registerDivision(p, a, b, t, divisionTitle(a, b, t, true));
      } else if(def.kind==='face-center') {
        if(this.baseCenters.has(p.id))continue;
        const refs=def.refs.map(id=>this.point(id));
        if(refs.length===3) {
          const middle=this.divide(refs[0],refs[1],HALF,'M');
          this.registerDivision(p,refs[2],middle,radMulRatLocal(2,3),tr("Точка пересечения медиан"));
        } else if(refs.length%2===0) {
          const reason=this.step(tr("Центр грани"),[`${texPoint(p)}\\in (${this.written(refs).map(texPoint).join('')})`],tr("Центр параллелограмма — точка пересечения диагоналей. У правильного многоугольника с чётным числом сторон он является серединой каждой диагонали между противоположными вершинами."),[{kind:'point',at:p.position,label:displayName(p.name),color:'aux'}]);
          for(let index=0;index<refs.length/2;index++)this.registerDivision(p,refs[index],refs[index+refs.length/2],HALF,undefined,[reason]);
        }
      } else if(def.kind==='reflect-point') {
        {const original=this.point(def.point),center=this.point(def.center);
        this.registerDivision(p,original,center,TWO_LOCAL,tr("Точка, симметричная {{0}} относительно {{1}}", [displayName(original.name), displayName(center.name)]));}
      } else if(def.kind==='foot-line') {
        try {
        const original=this.point(def.point),a=this.point(def.a),b=this.point(def.b);
        const result=this.footLine(original,a,b);
        const division=this.divisionOf(result.foot);
        if(division&&division.a.id===a.id&&division.b.id===b.id)this.registerDivision(p,a,b,division.t,tr("Основание заданного перпендикуляра"),combineSteps(result.positionSteps??[],result.steps));
        else if(division&&division.a.id===b.id&&division.b.id===a.id)this.registerDivision(p,a,b,radSub(ONE,division.t),tr("Основание заданного перпендикуляра"),combineSteps(result.positionSteps??[],result.steps));
        else if(vEq(p.position,result.foot.position)) {
          const equality=this.step(tr("То же основание перпендикуляра"),[`${texPoint(p)}=${texPoint(result.foot)}`],tr("Заданное построение и найденный перпендикуляр имеют одно основание. Если исходная точка лежит на прямой, основание совпадает с ней."),[{kind:'point',at:p.position,label:displayName(p.name),color:'aux'}]);
          this.aliases.set(p.id,{point:result.foot,steps:combineSteps(result.steps,[equality])});
        }
        }catch(error){
          // A valid stored foot may use free coordinates with no school premise.
          // Leave that local metric unproved; unrelated template tasks stay valid.
          if(!(error instanceof SchoolProofError))throw error;
        }
      }
    }
  }

  point(id: string): Pt {
    const found = this.points.find((point) => point.id === id);
    if (!found) throw new SchoolProofError(tr("В геометрическом построении не найдена одна из точек."));
    return found;
  }
  get vertices():readonly Pt[]{return this.nativeVertices;}
  get templateId(): string { return this.source.template!.id; }
  octahedralBase(apex:Pt):{opposite:Pt;base:Pt[]}|null {
    const index=this.nativeVertices.findIndex(p=>p.id===apex.id);if(this.templateId!=='octahedron'||index<0)return null;
    const opposites=[2,3,0,1,5,4],squares=[[1,4,3,5],[0,4,2,5],[1,4,3,5],[0,4,2,5],[0,1,2,3],[0,1,2,3]];
    return {opposite:this.nativeVertices[opposites[index]],base:squares[index].map(i=>this.nativeVertices[i])};
  }
  isNative(point: Pt): boolean { return this.nativeIds.has(point.id); }
  get regularBase():{center:Pt;vertices:Pt[];steps:SolutionStep[]}|null {
    const entry=this.baseCenters.entries().next().value as [string,Pt[]]|undefined;
    return entry?{center:this.point(entry[0]),vertices:entry[1],steps:this.centerDefinitions.get(entry[0])??[]}:null;
  }
  provedPoint(point:Pt,seen=new Set<string>()):boolean {
    if(this.isNative(point)||this.baseCenters.has(point.id))return true;
    if(seen.has(point.id))return false;seen.add(point.id);
    const alias=this.aliasOf(point);if(alias)return this.provedPoint(alias.point,seen);
    const d=this.divisionOf(point);return Boolean(d&&this.provedPoint(d.a,new Set(seen))&&this.provedPoint(d.b,new Set(seen)));
  }
  candidatesAt(position:V3):Pt[]{return this.points.filter(p=>vEq(p.position,position)&&this.provedPoint(p)).sort((a,b)=>Number(this.isNative(b))-Number(this.isNative(a))||Number(this.baseCenters.has(b.id))-Number(this.baseCenters.has(a.id))||a.id.localeCompare(b.id));}
  deriveLength(a:Pt,b:Pt,sq:Rad,steps:SolutionStep[]):LengthFact{return this.addFact(a,b,sq,steps);}
  certifyDivision(point:Pt,a:Pt,b:Pt,t:Rad,steps:SolutionStep[]):void{this.registerDivision(point,a,b,t,undefined,steps);}
  isTemplateRight(origin: Pt,a: Pt,b: Pt): boolean { return this.templateRightNote(origin,a,b)!==null; }
  /** The rings of a regular base: one for a pyramid, both bases for a prism. */
  private get baseRings(): Pt[][] {
    if(this.templateId!=='prism'&&this.templateId!=='pyramid')return [];
    const n=Number(this.source.template!.params.n);
    return this.templateId==='prism'?[this.nativeVertices.slice(0,n),this.nativeVertices.slice(n)]:[this.nativeVertices.slice(0,n)];
  }
  /** Two sides of a square base meeting at one of its vertices. */
  private isSquareBaseCorner(origin: Pt,a: Pt,b: Pt): boolean {
    return this.baseRings.some(ring=>{
      if(ring.length!==4)return false;
      const at=ring.findIndex(p=>p.id===origin.id),first=ring.findIndex(p=>p.id===a.id),second=ring.findIndex(p=>p.id===b.id);
      return at>=0&&first>=0&&second>=0&&first!==second&&[first,second].every(index=>(index-at+4)%2===1);
    });
  }
  /*
   * A right angle the figure's own definition gives, and the one sentence that says why.
   *
   * A foot of a perpendicular, the area of a face and the angle between two edges all ask
   * the same question, and before they shared this answer each of them rediscovered the
   * angle metrically — a face diagonal, then the converse Pythagorean theorem or the
   * cosine rule — to reach a fact the figure had already given. Test and reason are
   * decided together here so the two can never disagree, and the reason reads the same
   * wherever it is asked from: as a step of its own where the right angle is a premise
   * (`templateRight`), and as the opening sentence of a step that measures with it.
   */
  templateRightNote(origin: Pt,a: Pt,b: Pt): string|null {
    if(![origin,a,b].every(p=>this.nativeIds.has(p.id)))return null;
    const u=vSub(a.position,origin.position),v=vSub(b.position,origin.position);
    if(vIsZero(u)||vIsZero(v))return null;
    if(this.templateId==='cube'||this.templateId==='box') {
      if(!(['x','y','z'] as const).every(axis=>radIsZero(u[axis])||radIsZero(v[axis])))return null;
      const solid=this.templateId==='cube'?tr("куба"):tr("прямоугольного параллелепипеда");
      /*
       * One reason, the one that applies here.
       *
       * Both sentences used to be printed together, so a step about two edges out of a
       * vertex carried a sentence about a face plane it never used, and a step about a
       * face diagonal opened with a claim about edges that the diagonal is not one of.
       * A note describes the solution the class is looking at, not the figure in general.
       */
      const edge=(w:V3)=>(['x','y','z'] as const).filter(axis=>!radIsZero(w[axis])).length===1;
      return edge(u)&&edge(v)
        ?tr("Рёбра {{0}}, выходящие из одной вершины, попарно перпендикулярны.", [solid])
        :tr("Ребро {{0}} перпендикулярно плоскости грани, в которой оно не лежит, а значит, и любой прямой этой плоскости.", [solid]);
    }
    if(this.templateId==='prism'&&((radIsZero(u.x)&&radIsZero(u.y)&&radIsZero(v.z))||(radIsZero(v.x)&&radIsZero(v.y)&&radIsZero(u.z))))
      return tr("Боковое ребро прямой призмы перпендикулярно плоскости основания, а значит, и любой прямой этой плоскости.");
    if(this.isSquareBaseCorner(origin,a,b))
      return tr("Основание правильной четырёхугольной {{0}} — квадрат: все его стороны равны, а соседние стороны перпендикулярны.", [this.templateId==='prism'?tr("призмы"):tr("пирамиды")]);
    return null;
  }
  /**
   * Where the figure's own vertical through a vertex meets the base, and that base.
   *
   * Deliberately without the length of that vertical: a premise about the right angle it
   * makes needs the foot and the plane and nothing else, and measuring the height as well
   * would seed «Высота пирамиды» into a solution that never divides by it.
   */
  verticalFoot(point: Pt): {foot:Pt;base:Pt[];steps:SolutionStep[]}|null {
    let base:Pt[],foot:Pt|undefined;
    const index=this.vertices.findIndex(p=>p.id===point.id);
    if(index<0)return null;
    if(this.templateId==='cube'||this.templateId==='box'){base=this.vertices.slice(0,4);if(index>=4)foot=base[index-4];}
    else if(this.templateId==='prism'){const n=this.vertices.length/2;base=this.vertices.slice(0,n);if(index>=n)foot=base[index-n];}
    else if(this.templateId==='pyramid'&&index===this.vertices.length-1&&this.regularBase){base=this.regularBase.vertices;foot=this.regularBase.center;}
    else return null;
    if(!foot)return null;
    return {foot,base,steps:this.regularBase?.steps??[]};
  }
  /*
   * The right angle at `at` between two segments out of it, as the figure gives it.
   *
   * `templateRight` answers for two segments out of one native vertex, and that is the
   * whole answer for a cube or a box where both legs are edges. It cannot answer for a
   * regular pyramid: the right angle there stands at the foot of the height, between the
   * height and a line of the base plane, and both of those ends are usually constructed
   * points — the centre of the base, the foot of an apothem — which the premise rightly
   * refuses to take on trust. The second route proves them instead: the figure's own
   * vertical is perpendicular to the base plane by the definition of the figure, and
   * `planeMembership` is what puts the other end in that plane. A line of a plane is
   * perpendicular to every line perpendicular to that plane, which is what the step says.
   *
   * Every caller asks this before it would reach the same fact metrically, exactly as they
   * already ask `templateRight`: the converse Pythagorean theorem costs a face or a space
   * diagonal derived for no other purpose, and the cosine rule costs the third side.
   */
  figureRight(at: Pt,toward: Pt,other: Pt,lines: string[]=[]): SolutionStep[]|null {
    const premise=this.templateRight(at,toward,other,lines);
    if(premise)return [premise];
    for(const [top,inBase] of [[toward,other],[other,toward]] as [Pt,Pt][]) {
      /*
       * The vertical is a segment of the figure, but the point at its far end need not be
       * a vertex of it: the midpoint of a lateral edge is on the same perpendicular to the
       * base as the edge itself, and the right angle at the foot is the same right angle.
       */
      let vertical=this.verticalFoot(top),onVertical:SolutionStep[]=[],edge=top;
      if(!vertical||!vEq(vertical.foot.position,at.position)) {
        vertical=null;
        for(const vertex of this.vertices) {
          const candidate=this.verticalFoot(vertex);
          if(!candidate||!vEq(candidate.foot.position,at.position)||vEq(vertex.position,top.position))continue;
          const on=this.lineMembership(top,at,vertex);
          if(!on)continue;
          vertical=candidate;onVertical=on;edge=vertex;break;
        }
      }
      if(!vertical)continue;
      const membership=this.planeMembership(inBase,vertical.base.slice(0,3));
      if(!membership)continue;
      /*
       * One reason, the one that applies here, and it names its own objects.
       *
       * «Ребро куба перпендикулярно плоскости основания» is false as a general sentence —
       * `AB` is an edge of a cube and lies in that plane. What is perpendicular is this
       * segment, and the sentence says which: the vertical the figure gives, the base it
       * is perpendicular to, and — when the far end is a point of that vertical rather
       * than its vertex — where that point lies. Without the last clause the class reads a
       * claim about `CC₁` over a step that asserts something about `CM`.
       */
      const baseName=this.written(vertical.base).map(point=>displayName(point.name)).join('');
      const carrier=this.templateId==='pyramid'?[tr("Высота {{0}} правильной пирамиды", [segmentTitle(at,edge)]),tr("перпендикулярна")]
        :this.templateId==='prism'?[tr("Боковое ребро {{0}} прямой призмы", [segmentTitle(at,edge)]),tr("перпендикулярно")]
          :[tr("Ребро {{0}} {{1}}", [segmentTitle(at,edge), this.templateId==='cube'?tr("куба"):tr("прямоугольного параллелепипеда")]),tr("перпендикулярно")];
      const reason=tr("{{0}} {{1}} плоскости основания {{2}}, а значит, и любой прямой этой плоскости.", [carrier[0], carrier[1], baseName])
        +(edge.id===top.id?'':tr(" Точка {{0}} лежит на {{1}}, поэтому {{2}} — часть того же перпендикуляра.", [displayName(top.name), segmentTitle(at,edge), segmentTitle(at,top)]));
      const step=this.step(tr("{{0}} ⊥ {{1}} по определению фигуры", [segmentTitle(at,top), segmentTitle(at,inBase)]),
        [`${texSegment(at,top)}\\perp ${texSegment(at,inBase)}`,...lines],reason,[segmentCue(at,top),segmentCue(at,inBase)]);
      return combineSteps(vertical.steps,onVertical,membership,[step]);
    }
    return null;
  }
  /** The same reason as a step of its own; `lines` adds what the step states besides the angle. */
  templateRight(origin: Pt,a: Pt,b: Pt,lines: string[]=[]): SolutionStep|null {
    const note=this.templateRightNote(origin,a,b);
    if(!note)return null;
    return this.step(tr("{{0}} ⊥ {{1}} по определению фигуры", [segmentTitle(origin,a), segmentTitle(origin,b)]),[`${texSegment(origin,a)}\\perp ${texSegment(origin,b)}`,...lines],note,[segmentCue(origin,a),segmentCue(origin,b)]);
  }
  /**
   * The same premise when one side of the angle ends at a constructed point: an edge out
   * of `origin` against a line to a point proved to lie in the plane of a face the figure
   * makes that edge perpendicular to. The right angle of a section of a box through an
   * edge is then read off the figure, instead of being rediscovered by the cosine rule over
   * a space diagonal.
   */
  templateRightInFace(origin: Pt,a: Pt,b: Pt): SolutionStep[]|null {
    const id=this.templateId;
    const note=id==='cube'||id==='box'
      ?tr("Ребро {{0}} перпендикулярно плоскости грани, в которой оно не лежит, а значит, и любой прямой этой плоскости.", [id==='cube'?tr("куба"):tr("прямоугольного параллелепипеда")])
      :id==='prism'?tr("Боковое ребро прямой призмы перпендикулярно плоскости основания, а значит, и любой прямой этой плоскости."):null;
    if(!note)return null;
    for(const [edgeEnd,other] of [[a,b],[b,a]]) {
      if(!this.isNative(origin)||!this.isNative(edgeEnd)||this.isNative(other))continue;
      // Two vertices that span, with `origin`, a face plane the edge is perpendicular to.
      const across=this.nativeVertices.filter(q=>q.id!==origin.id&&q.id!==edgeEnd.id&&this.templateRightNote(origin,edgeEnd,q)!==null);
      for(const [i,first] of across.entries())for(const second of across.slice(i+1)) {
        if(vIsZero(vCross(vSub(first.position,origin.position),vSub(second.position,origin.position))))continue;
        const face=[origin,first,second];
        if(!this.isSimpleTemplatePlane(face))continue;
        const inFace=this.planeMembership(other,face);if(!inFace)continue;
        const step=this.step(tr("{{0}} ⊥ {{1}} по определению фигуры", [segmentTitle(origin,edgeEnd), segmentTitle(origin,other)]),[
          `${texSegment(origin,edgeEnd)}\\perp (${this.written(face).map(texPoint).join('')}),\\qquad ${texPoint(other)}\\in (${this.written(face).map(texPoint).join('')})`,
          `${texSegment(origin,edgeEnd)}\\perp ${texSegment(origin,other)}`,
        ],note,[{kind:'polygon',points:face.map(p=>p.position),color:'aux'},segmentCue(origin,edgeEnd),segmentCue(origin,other)]);
        return combineSteps(inFace,[step]);
      }
    }
    return null;
  }
  /**
   * The faces the figure's own definition already gives as rectangles, each as the cycle
   * of its vertices and the sentence that says why.
   *
   * Only these four: a face of a cube or a rectangular box, the square base of a regular
   * quadrilateral prism or pyramid, and a lateral face of a right prism. A diagonal
   * section, a base of three, six, eight or twelve sides and every constructed
   * quadrilateral are deliberately absent — there `nativeParallel` and the parallelogram
   * branch below it derive the shape, and that derivation is the proof, not a detour.
   */
  private templateRectangleFaces(): {ring:Pt[];note:string}[] {
    const id=this.templateId,box=id==='cube'||id==='box';
    if(!box&&id!=='prism'&&id!=='pyramid')return [];
    const vertices=this.nativeVertices,n=box?4:Number(this.source.template!.params.n);
    const faces:{ring:Pt[];note:string}[]=[];
    const baseNote=box
      ?id==='cube'
        ?tr("Все грани куба — равные квадраты: рёбра из одной вершины попарно перпендикулярны, а все рёбра равны.")
        :tr("Грани прямоугольного параллелепипеда — прямоугольники: рёбра из одной вершины попарно перпендикулярны, а противоположные рёбра грани равны и параллельны.")
      :tr("Основание правильной четырёхугольной {{0}} — квадрат: все его стороны равны, а соседние стороны перпендикулярны.", [id==='prism'?tr("призмы"):tr("пирамиды")]);
    if(box||n===4)faces.push({ring:vertices.slice(0,n),note:baseNote});
    if(id==='pyramid')return faces;
    const top=vertices.slice(n,2*n);
    if(box||n===4)faces.push({ring:top,note:baseNote});
    const lateralNote=box?baseNote:tr("Боковые грани прямой призмы — прямоугольники со стороной основания и боковым ребром: боковое ребро перпендикулярно плоскости основания, а основания равны и параллельны.");
    for(let i=0;i<n;i++)faces.push({ring:[vertices[i],vertices[(i+1)%n],top[(i+1)%n],top[i]],note:lateralNote});
    return faces;
  }
  /** The same cycle of points, up to where it starts and which way round it runs. */
  private sameCycle(points: readonly Pt[],ring: readonly Pt[]): boolean {
    if(points.length!==ring.length)return false;
    for(const order of [ring,[...ring].reverse()]) {
      const start=order.findIndex(p=>p.id===points[0].id);
      if(start>=0&&points.every((p,i)=>order[(start+i)%order.length].id===p.id))return true;
    }
    return false;
  }
  /** Why the figure's own definition makes these four points a rectangle; `null` if it does not. */
  templateRectangleNote(points: readonly Pt[]): string|null {
    if(points.length!==4||!points.every(p=>this.nativeIds.has(p.id)))return null;
    return this.templateRectangleFaces().find(face=>this.sameCycle(points,face.ring))?.note??null;
  }
  aliasOf(point:Pt):{point:Pt;steps:SolutionStep[]}|undefined{return this.aliases.get(point.id);}
  canonicalPoint(point:Pt):{point:Pt;steps:SolutionStep[]} {
    let current=point;const steps:SolutionStep[]=[],seen=new Set<string>();
    while(!seen.has(current.id)){seen.add(current.id);const alias=this.aliasOf(current);if(!alias)break;steps.push(...alias.steps);current=alias.point;}
    return {point:current,steps:combineSteps(steps)};
  }
  divisionOf(point: Pt): Division | undefined {
    const direct=this.divisions.get(point.id);if(direct)return direct;
    const alias=this.aliasOf(point);if(!alias)return undefined;
    const parent=this.divisionOf(alias.point);return parent?{...parent,steps:combineSteps(alias.steps,parent.steps)}:undefined;
  }
  divisionOptions(point:Pt):Division[]{const first=this.divisionOf(point);return [...(first?[first]:[]),...(this.alternatives.get(point.id)??[])];}
  isSimpleTemplatePlane(points:Pt[]):boolean {
    return points.every(p=>this.isNative(p))&&(['x','y','z'] as const).some(axis=>points.every(p=>radEq(p.position[axis],points[0].position[axis]))&&(['cube','box'].includes(this.templateId)||(axis==='z'&&['prism','pyramid'].includes(this.templateId))));
  }
  planeMembership(point:Pt,planePoints:Pt[],visiting=new Set<string>()):SolutionStep[]|null {
    const canonical=planePoints.map(p=>this.canonicalPoint(p));
    if(canonical.some((p,i)=>p.point.id!==planePoints[i].id)){
      const witness=this.planeMembership(point,canonical.map(p=>p.point),visiting);
      return witness?combineSteps(...canonical.map(p=>p.steps),witness):null;
    }
    if(planePoints.some(p=>p.id===point.id))return [];
    if(visiting.has(point.id))return null;visiting.add(point.id);
    const origin=planePoints[0].position,normal=vCross(vSub(planePoints[1].position,origin),vSub(planePoints[2].position,origin));
    if(!radIsZero(vDot(vSub(point.position,origin),normal)))return null;
    const centerBase=this.baseCenters.get(point.id);
    if((this.isSimpleTemplatePlane(planePoints)&&this.isNative(point))||(centerBase&&planePoints.every(p=>centerBase.some(q=>q.id===p.id))))return [this.step(tr("Точка {{0}} в плоскости {{1}}", [displayName(point.name), this.written(planePoints).map(q=>displayName(q.name)).join('')]),[`${texPoint(point)}\\in (${this.written(planePoints).map(texPoint).join('')})`],tr("Вершины одной грани и её центр лежат в плоскости этой грани по определению фигуры."),[{kind:'polygon',points:planePoints.map(p=>p.position),color:'aux'},{kind:'point',at:point.position,label:displayName(point.name),color:'result'}])];
    const alias=this.aliasOf(point);if(alias){const witness=this.planeMembership(alias.point,planePoints,visiting);return witness?combineSteps(alias.steps,witness):null;}
    const def=this.source.points.find(p=>p.id===point.id)?.def;
    if(def&&(def.kind==='foot-line'||def.kind==='on-line'||def.kind==='midpoint'||def.kind==='ratio')){
      const a=this.point(def.a),b=this.point(def.b),first=this.planeMembership(a,planePoints,new Set(visiting)),second=this.planeMembership(b,planePoints,new Set(visiting));
      if(first&&second){
        const step=this.step(tr("{{0}} в плоскости {{1}} по построению", [displayName(point.name), this.written(planePoints).map(q=>displayName(q.name)).join('')]),[`${texPoint(point)}\\in ${texSegment(a,b)}\\subset (${this.written(planePoints).map(texPoint).join('')})`],def.kind==='foot-line'?tr("Основание заданного перпендикуляра лежит на опорной прямой, в том числе на её продолжении. Две точки этой прямой принадлежат плоскости, поэтому вся прямая лежит в ней."):tr("По условию точка лежит на прямой через две точки плоскости. Вся эта прямая, включая продолжения, лежит в плоскости."),[{kind:'polygon',points:planePoints.map(p=>p.position),color:'aux'},segmentCue(a,b),{kind:'point',at:point.position,label:displayName(point.name),color:'result'}]);
        return combineSteps(first,second,[step]);
      }
    }
    for(const d of this.divisionOptions(point)){const a=this.planeMembership(d.a,planePoints,new Set(visiting)),b=this.planeMembership(d.b,planePoints,new Set(visiting));if(a&&b)return combineSteps(a,b,d.steps);}
    return null;
  }
  lineMembership(point:Pt,a:Pt,b:Pt):SolutionStep[]|null {
    const first=this.canonicalPoint(a),second=this.canonicalPoint(b);
    if(first.point.id!==a.id||second.point.id!==b.id){const witness=this.lineMembership(point,first.point,second.point);return witness?combineSteps(first.steps,second.steps,witness):null;}
    if(point.id===a.id||point.id===b.id)return [];
    const alias=this.aliasOf(point);if(alias){const witness=this.lineMembership(alias.point,a,b);return witness?combineSteps(alias.steps,witness):null;}
    const d=this.divisionOptions(point).find(d=>(d.a.id===a.id&&d.b.id===b.id)||(d.a.id===b.id&&d.b.id===a.id));return d?.steps??null;
  }
  similarityOf(p:Pt,q:Pt):{origin:Pt;a:Pt;b:Pt;t:Rad;steps:SolutionStep[]}|null {
    for(const first of this.divisionOptions(p))for(const second of this.divisionOptions(q))for(const d of [first,{a:first.b,b:first.a,t:radSub(ONE,first.t),steps:first.steps}])for(const e of [second,{a:second.b,b:second.a,t:radSub(ONE,second.t),steps:second.steps}]) {
      if(d.a.id!==e.a.id||!radEq(d.t,e.t)||radIsZero(d.t)||vIsZero(vCross(vSub(d.b.position,d.a.position),vSub(e.b.position,d.a.position))))continue;
      return {origin:d.a,a:d.b,b:e.b,t:d.t,steps:combineSteps(d.steps,e.steps)};
    }
    return null;
  }
  centerOfSymmetry():{point:Pt;steps:SolutionStep[]}|null {
    if(!['cube','box','prism','octahedron'].includes(this.templateId))return null;
    const position=vCentroid(this.nativeVertices.map(p=>p.position));
    if(!this.nativeVertices.every(p=>this.nativeVertices.some(q=>vEq(vMid(p.position,q.position),position))))return null;
    const a=this.nativeVertices[0],b=this.nativeVertices.find(q=>vEq(vMid(a.position,q.position),position))!;
    const point=this.divide(a,b,HALF,'O');
    const step=this.step(tr("Центр симметрии фигуры"),[`${texSegment(a,point)}=${texSegment(point,b)}`],tr("Центр симметрии лежит в середине отрезка между каждой парой противоположных вершин. Центральная симметрия переводит рёбра фигуры и их середины в противоположные рёбра и середины."),[{kind:'point',at:point.position,label:displayName(point.name),color:'aux'},segmentCue(a,b)],{defines:point});
    for(const u of this.nativeVertices){const v=this.nativeVertices.find(q=>vEq(vMid(u.position,q.position),position))!;this.registerDivision(point,u,v,HALF,undefined,[step],step);}
    return {point,steps:[step]};
  }
  private key(a: Pt, b: Pt): string { return [a.id, b.id].sort().join('|'); }
  private nextId(prefix: string): string {
    let id: string;
    do { id = `school-${prefix}-${++this.serial}`; } while (this.reservedIds.has(id));
    this.reservedIds.add(id);
    return id;
  }
  /**
   * `extra.defines` names the point whose position this step states — see
   * `SolutionStep.defines`. A step that builds a point declares it here rather than
   * leaving the finished solution to guess from the drawing: a bare construction and the
   * theorem that lands on the same point draw the same segments, and only the author of
   * the step knows which of the two says where the point is.
   */
  step(title: string, lines: string[], note: string, cues: Cue[], extra: { group?: SolutionStep['group']; defines?: Pt; dependsOn?: string[] } = {}): SolutionStep {
    const locations=cues.flatMap(cue=>cue.kind==='segment'?[cue.from,cue.to]:cue.kind==='angle'?[cue.at,cue.toward1,cue.toward2]:cue.kind==='polygon'?cue.points:[]);
    const stored=new Set(this.source.points.map(point=>point.id));
    for(const position of locations) {
      if(cues.some(cue=>cue.kind==='point'&&vEq(cue.at,position)))continue;
      const matching=this.points.filter(point=>vEq(point.position,position)&&cues.some(cue=>cue.kind==='segment'&&cue.label&&((vEq(cue.from,position)&&cue.label.startsWith(displayName(point.name)))||(vEq(cue.to,position)&&cue.label.endsWith(displayName(point.name)))))).sort((a,b)=>displayName(b.name).length-displayName(a.name).length);
      const point=matching[0]??this.candidatesAt(position)[0];
      if(!point||stored.has(point.id))continue;
      cues.push({kind:'point',at:point.position,label:displayName(point.name),color:'aux'});
    }
    return {
      id: this.nextId('step'), title, lines, note, cues,
      ...(extra.group ? { group: extra.group } : {}),
      ...(extra.defines ? { defines: displayName(extra.defines.name) } : {}),
      ...(extra.dependsOn?.length ? { dependsOn: extra.dependsOn } : {}),
    };
  }
  private addFact(a: Pt, b: Pt, sq: Rad, steps: SolutionStep[]): LengthFact {
    if (!radEq(sq, vLenSq(vSub(a.position, b.position)))) throw new SchoolProofError(tr("Школьный вывод длины не подтвердился в точной модели."));
    const result = { a, b, sq, steps };
    this.facts.set(this.key(a, b), result);
    return result;
  }
  /**
   * A length the figure's own definition gives: it enters the graph as a step of its own,
   * named by what it measures. Its group identifies an equal-value computation, and its
   * prerequisites prevent compaction from placing the result before its derivation.
   */
  private known(a: Pt, b: Pt, sq: Rad, dimension: Dimension, lines: string[], note: string, prereq: SolutionStep[] = []): void {
    const { code, title, plural } = dimension;
    this.addFact(a, b, sq, combineSteps(prereq, [this.step(title, lines, note, [segmentCue(a, b)], { group: { code, plural: plural ?? title, computation: radToTex(sq) }, dependsOn: prereq.map(step => step.id) })]));
  }
  private seed(vertices: Pt[]): void {
    const template = this.source.template!;
    const dimensions = resolveTemplateDimensions(template.id, template.params);
    const value = (key: string) => dimensions[key];
    const derived = regularTemplateDimensionSteps(template, vertices, dimensions);
    const side = value('a');
    const sideSq = square(side);
    const kind = template.id;
    if ((GENERAL_PROOF_TEMPLATES as readonly string[]).includes(kind)) return;
    if (kind === 'cube' || kind === 'box') {
      const dimensions = [side, kind === 'cube' ? side : value('b'), kind === 'cube' ? side : value('c')];
      // The canonical template's three parallel edge classes are mathematical givens.
      const corners = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
      const solid = kind === 'cube' ? tr("куба") : tr("параллелепипеда");
      const boxDimension = (axes: number): Dimension => axes === 1 ? { code: 'edge', title: tr("Ребро {{0}}", [solid]), plural: tr("Рёбра {{0}}", [solid]) }
        : axes === 2 ? { code: 'face-diagonal', title: tr("Диагональ грани"), plural: tr("Диагонали граней") }
        : { code: 'space-diagonal', title: tr("Диагональ {{0}}", [solid]), plural: tr("Диагонали {{0}}", [solid]) };
      for (let i = 0; i < vertices.length; i++) for (let j = i + 1; j < vertices.length; j++) {
        const changed = dimensions.filter((_, axis) => corners[i][axis] !== corners[j][axis]);
        const sq = changed.map(square).reduce(radAdd, RAD_ZERO);
        const name = texSegment(vertices[i], vertices[j]);
        this.known(vertices[i], vertices[j], sq, boxDimension(changed.length),
          changed.length === 1 ? [`${name}=${radToTex(changed[0])}`] : [`${name}^{2}=${changed.map((x) => `\\left(${radToTex(x)}\\right)^2`).join('+')}=${radToTex(sq)}`, `${name}=${rootValue(sq).tex}`],
          changed.length === 1 ? derived.sides.length ? tr("Все рёбра каждого направления равны. Используем длины рёбер, найденные из заданных диагоналей.") : kind==='cube'?tr("Все рёбра куба равны заданному ребру."):tr("Длины трёх рёбер, выходящих из одной вершины, заданы в условии. Каждое из остальных рёбер равно параллельному ему заданному ребру.") : changed.length === 2 ? tr("Грань — прямоугольник. По теореме Пифагора квадрат диагонали равен сумме квадратов её сторон.") : tr("Сначала находим диагональ прямоугольного основания по теореме Пифагора. Боковое ребро перпендикулярно основанию, поэтому ещё одно применение этой теоремы даёт квадрат пространственной диагонали."), derived.sides);
      }
      return;
    }
    if (kind === 'tetrahedron' || kind === 'octahedron') {
      for (let i = 0; i < vertices.length; i++) for (let j = i + 1; j < vertices.length; j++) {
        const actualSq = vLenSq(vSub(vertices[i].position, vertices[j].position));
        const edge = radEq(actualSq, sideSq);
        const sq = edge ? sideSq : radMul(radFromInt(2), sideSq);
        const solid = kind === 'tetrahedron' ? tr("тетраэдра") : tr("октаэдра");
        this.known(vertices[i], vertices[j], sq, edge ? { code: 'edge', title: tr("Ребро {{0}}", [solid]), plural: tr("Рёбра {{0}}", [solid]) } : { code: 'octahedron-diagonal', title: tr("Диагональ октаэдра"), plural: tr("Диагонали октаэдра") }, [`${texSegment(vertices[i], vertices[j])}=${rootValue(sq).tex}`], edge ? tr("Все рёбра правильного многогранника равны заданному ребру.") : tr("Противоположные вершины октаэдра соединяет диагональ его квадратного сечения; по теореме Пифагора её квадрат равен двум квадратам ребра."));
      }
      return;
    }
    const n = Number(template.params.n);
    const base = vertices.slice(0, n);
    const height = value('h');
    const centralCos = cosDeg(rat(BigInt(360 / n)));
    const radiusSq = radDiv(sideSq, radMul(radFromInt(2), radSub(ONE, centralCos)))!;
    const radius = rootValue(radiusSq);
    /*
     * A square base says its diagonal instead of the central angle.
     *
     * For n = 4 the general central-angle form degenerates to a²=2R²(1−cos 90°)=2R² —
     * true, but a heavy way to say that the diagonal of a square is a√2 and the centre is
     * its midpoint. Every other base keeps the cosine rule, which is where it is the
     * actual school argument.
     */
    const squareBase = n === 4;
    // The rule is stated in letters before the side goes into it: `R² = 4/2 = 2` printed a
    // division nobody could trace back to the base it divides, and the side of the base is
    // a length the argument has already named.
    const sideName = `${texSegment(base[0], base[1])}^2`;
    // The central cosine is a table value and goes in with the side: `2(1−cos 60°)` left
    // standing is the same rule-and-answer the substitution rule is about, one table
    // lookup further along.
    const centralTerm = `2\\left(1-${valueInContextTex(centralCos,'subtrahend')}\\right)`;
    const radiusFormula = squareBase
      ? [`R^2=\\dfrac{${sideName}}{2}=\\dfrac{${radToTex(sideSq)}}{2}=${radToTex(radiusSq)}`]
      : [
        `R^2=\\dfrac{${sideName}}{2(1-\\cos ${360/n}^\\circ)}`,
        `R^2=\\dfrac{${radToTex(sideSq)}}{${centralTerm}}=${radToTex(radiusSq)}`,
      ];
    const centerPosition=vCentroid(base.map((point)=>point.position));
    const namedCenter=this.source.points.find(point=>{
      const definition=point.def;
      if(['face-center','face-incenter','face-circumcenter','face-common-circle-center'].includes(definition.kind)&&'refs' in definition&&definition.refs.length===base.length&&base.every(p=>definition.refs.includes(p.id)))return true;
      if(definition.kind==='foot-plane'&&definition.form===undefined&&kind==='pyramid'&&definition.point===vertices[n].id&&definition.refs.every(id=>base.some(p=>p.id===id)))return true;
      if(definition.kind!=='midpoint')return false;
      const first=base.findIndex(p=>p.id===definition.a),second=base.findIndex(p=>p.id===definition.b);
      return first>=0&&second>=0&&n%2===0&&Math.abs(first-second)===n/2;
    });
    const center=namedCenter?this.point(namedCenter.id):this.addPoint(centerPosition,'O');
    this.baseCenters.set(center.id,base);
    if(namedCenter&&namedCenter.def.kind!=='coords'){const explanation=this.step(tr("Центр правильного основания {{0}}", [this.written(base).map(point=>displayName(point.name)).join('')]),[`${texPoint(center)}\\in (${this.written(base).map(texPoint).join('')})`],tr("В правильном многоугольнике центр вписанной окружности и центр описанной окружности совпадают. Высота правильной пирамиды проходит через этот центр. Заданное построение определяет именно его."),[{kind:'point',at:center.position,label:displayName(center.name),color:'aux'}]);this.centerDefinitions.set(center.id,[explanation]);}
    if(n%2===0)for(let i=0;i<n/2;i++)this.registerDivision(center,base[i],base[i+n/2],HALF,tr("Центр правильного основания"));
    /*
     * A base diagonal is named by the vertices it skips, because a base with eight or
     * twelve sides has several classes of them and a lone «Диагональ основания» would no
     * longer say which one a step is about. A square has one class and keeps the plain
     * name; from five sides up the one through the centre is the long diagonal.
     */
    const baseDiagonal = (k: number): Dimension => {
      if (2 * k === n) return n === 4
        ? { code: 'base-diagonal', title: tr("Диагональ основания"), plural: tr("Диагонали основания") }
        : { code: 'base-diagonal', title: tr("Большая диагональ основания"), plural: tr("Большие диагонали основания") };
      const skipped = k - 1 === 1 ? tr("одну вершину") : tr("{{0}} вершины", [k - 1]);
      return { code: `base-diagonal-${k}`, title: tr("Диагональ основания через {{0}}", [skipped]), plural: tr("Диагонали основания через {{0}}", [skipped]) };
    };
    const centerNote = squareBase
      ? tr("Центр квадрата — середина его диагонали, поэтому он равноудалён от вершин. По теореме Пифагора диагональ квадрата равна a√2, а радиус описанной окружности — её половина: R=a√2/2, то есть R²=a²/2.")
      : tr("Центр правильного основания равноудалён от вершин. Центральный угол между соседними вершинами равен 360°/n; теорема косинусов даёт a²=2R²(1−cos(360°/n)).");
    for (const p of base) this.known(center, p, radiusSq, { code: 'base-radius', title: tr("Радиус основания"), plural: tr("Радиусы основания") }, [...radiusFormula, `${texSegment(center,p)}=R=${radius.tex}`], centerNote, derived.sides);
    // Every dependent step below reuses this same R² instead of re-deriving it: `known`
    // threads it in as a prerequisite, and `combineSteps` keeps it a single printed step
    // even though several facts depend on it.
    const radiusSteps = this.facts.get(this.key(center, base[0]))!.steps;
    for (let i=0;i<n;i++) for(let j=i+1;j<n;j++) {
      const k=Math.min(j-i,n-(j-i));
      const chordSq=radMul(radMul(TWO_LOCAL,radiusSq),radSub(ONE,cosDeg(rat(BigInt(360*k/n)))));
      if(k===1)this.known(base[i],base[j],sideSq,{code:'base-side',title:tr("Сторона основания"),plural:tr("Стороны основания")},[`${texSegment(base[i],base[j])}=${radToTex(side)}`],derived.sides.length ? tr("Все стороны правильного основания равны найденной стороне.") : tr("Все стороны правильного основания равны заданной стороне."), derived.sides);
      else if(2*k===n)this.known(base[i],base[j],chordSq,baseDiagonal(k),[`${texSegment(base[i],base[j])}=2R=${rootValue(chordSq).tex}`],tr("Противоположные вершины правильного многоугольника — концы диаметра. Длина диаметра равна двум радиусам."),radiusSteps);
      else {
        const chordCos=cosDeg(rat(BigInt(360*k/n)));
        this.known(base[i],base[j],chordSq, baseDiagonal(k), [
          `${texSegment(base[i],base[j])}^2=2R^2(1-\\cos ${360*k/n}^\\circ)`,
          `${texSegment(base[i],base[j])}^2=2\\cdot ${valueInContextTex(radiusSq,'factor')}\\cdot\\left(1-${valueInContextTex(chordCos,'subtrahend')}\\right)=${radToTex(chordSq)}`,
          `${texSegment(base[i],base[j])}=${rootValue(chordSq).tex}`], tr("Дуга между вершинами состоит из равных дуг правильного многоугольника. Применяем теорему косинусов в невырожденном центральном равнобедренном треугольнике."),radiusSteps);
      }
    }
    if (kind === 'pyramid') {
      const apex=vertices[n];
      this.known(center,apex,square(height),{code:'apex-height',title:tr("Высота пирамиды")},[`${texSegment(center,apex)}=${radToTex(height)}`],tr("Высота правильной пирамиды проходит через центр основания и перпендикулярна его плоскости."), combineSteps(derived.sides, derived.height));
      for (const p of base) this.known(p,apex,radAdd(radiusSq,square(height)),{code:'lateral-edge',title:tr("Боковое ребро"),plural:tr("Боковые рёбра")},[`${texSegment(p,apex)}^2=R^2+h^2=${radToTex(radiusSq)}+${radToTex(square(height))}=${radToTex(radAdd(radiusSq,square(height)))}`,`${texSegment(p,apex)}=${rootValue(radAdd(radiusSq,square(height))).tex}`],tr("Боковое ребро — гипотенуза прямоугольного треугольника, катеты которого равны высоте пирамиды и радиусу описанной окружности основания."),combineSteps(radiusSteps, derived.height));
    } else {
      const top=vertices.slice(n);
      for(let i=0;i<n;i++) for(let j=0;j<n;j++) {
        const chord = i === j ? null : this.length(base[i],base[j]);
        const bottom = chord?.sq ?? RAD_ZERO;
        const sq=radAdd(bottom,square(height));
        const across=Math.min(Math.abs(i-j),n-Math.abs(i-j));
        const dimension:Dimension=i===j?{code:'lateral-edge',title:tr("Боковое ребро"),plural:tr("Боковые рёбра")}
          :across===1?{code:'lateral-face-diagonal',title:tr("Диагональ боковой грани"),plural:tr("Диагонали боковых граней")}
          :{code:'prism-diagonal',title:tr("Диагональ призмы"),plural:tr("Диагонали призмы")};
        this.known(base[i],top[j],sq,dimension,i===j?[`${texSegment(base[i],top[j])}=${radToTex(height)}`]:[`${texSegment(base[i],top[j])}^2=${radToTex(bottom)}+${radToTex(square(height))}=${radToTex(sq)}`,`${texSegment(base[i],top[j])}=${rootValue(sq).tex}`],i===j?tr("Боковое ребро правильной призмы равно заданной высоте."):tr("В правильной призме боковое ребро перпендикулярно основанию. По теореме Пифагора квадрат наклонной равен сумме квадрата хорды основания и квадрата высоты."),chord?.steps??[]);
      }
      for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) this.addFact(top[i],top[j],this.length(base[i],base[j]).sq,[...this.length(base[i],base[j]).steps,this.step(tr("Равные основания призмы"),[`${texSegment(top[i],top[j])}=${texSegment(base[i],base[j])}`],tr("Основания призмы равны и параллельны; соответствующие хорды равны."),[segmentCue(base[i],base[j]),segmentCue(top[i],top[j])])]);
    }
  }

  /**
   * A face of the figure, in the cycle the whole platform names it by.
   *
   * The inspector, the coordinate argument and the geometric one have to call one face
   * one thing: a teacher switches the method to compare two explanations on one drawing,
   * and `S_{ABB₁A₁}` against `S_{AA₁B₁B}` is the same face under two names. Points the
   * scene does not know keep the order they came in — the rule has no names for them.
   */
  displayCycle(points: readonly Pt[]): Pt[] {
    const named=this.writtenByTask(points);
    if(named)return named;
    if(points.length<3||!points.every(point=>this.reservedIds.has(point.id)))return [...points];
    const byId=new Map(points.map(point=>[point.id,point]));
    const ordered=faceRefsForDisplay(this.source,points.map(point=>point.id));
    return ordered.length===points.length&&ordered.every(id=>byId.has(id))?ordered.map(id=>byId.get(id)!):[...points];
  }
  /** The polygon's points in the order the task writes its name (`planeNames`), or `null` when the task does not name it. */
  private writtenByTask(points: readonly Pt[]): Pt[]|null {
    const named=namedPlane(points.map(point=>point.position),this.naming);
    return named?named.map(point=>points.find(candidate=>vEq(candidate.position,point.position))??point):null;
  }
  /** A face or plane as a sentence writes it: the task's own order where the task names it, otherwise the order given. */
  written(points: readonly Pt[]): Pt[] {
    return this.writtenByTask(points)??[...points];
  }
  addPoint(position: V3, preferred='H'): Pt {
    let name=preferred, suffix=1;
    while(this.reservedNames.has(plainName(name))) name=`${preferred}${suffix++}`;
    this.reservedNames.add(plainName(name));
    // Only an index this allocator chose is its own to renumber. A caller asking for `P₁`
    // is naming the corners of a section by the rule both arguments share (`labelPolygon`),
    // and closing a gap there would give one corner two names across the two methods.
    if(!/\d$/.test(plainName(preferred)))this.allocatedNames.push(plainName(name));
    const point={id:this.nextId('point'),name,position}; this.points.push(point); return point;
  }
  /**
   * Record where a point lies, and write the step that says so.
   *
   * `role` replaces the generic title where the construction has a name of its own — the
   * centre of a regular base, the intersection of medians, the foot of a perpendicular the
   * figure itself defines. `stated` is the other direction: a step the caller has already
   * written states this same position while doing something else, so it becomes the point's
   * definition and the bare construction step is dropped rather than repeated under a
   * second title.
   */
  private registerDivision(point: Pt,a: Pt,b: Pt,t: Rad,role?: string,premises: SolutionStep[]=[],stated?: SolutionStep): void {
    if(point.id===a.id||point.id===b.id) return;
    const first=this.canonicalPoint(a),second=this.canonicalPoint(b);
    const endpoint=radIsZero(t)?first:radEq(t,ONE)?second:null;
    const coincident=first.point.id===second.point.id;
    if(endpoint||coincident) {
      const target=(endpoint??first).point;
      const firstSteps=combineSteps(first.steps,this.divisions.get(first.point.id)?.steps??[],this.centerDefinitions.get(first.point.id)??[]);
      const secondSteps=combineSteps(second.steps,this.divisions.get(second.point.id)?.steps??[],this.centerDefinitions.get(second.point.id)??[]);
      const prerequisites=endpoint===first?firstSteps:endpoint===second?secondSteps:combineSteps(firstSteps,secondSteps);
      const step=this.step(tr("Совпадающие точки"),[`${texPoint(point)}=${texPoint(target)}`],tr("Заданная доля или совпадение концов отрезка определяет ту же точку."),[{kind:'point',at:point.position,label:displayName(point.name),color:'aux'}]);
      this.aliases.set(point.id,{point:target,steps:combineSteps(prerequisites,premises,[step])});return;
    }
    // Coincident coordinates certify a degeneracy, never an equality premise.
    // Keep this local construction unproved unless its endpoints have a semantic
    // equality witness; unrelated supported tasks must remain available.
    if(vEq(a.position,b.position))return;
    if(!vEq(point.position,vAdd(a.position,vScale(vSub(b.position,a.position),t)))) throw new SchoolProofError(tr("Деление отрезка не подтверждено точной моделью."));
    const existing=this.divisions.get(point.id);
    if(existing) {
      if((existing.a.id===a.id&&existing.b.id===b.id&&radEq(existing.t,t))||(existing.a.id===b.id&&existing.b.id===a.id&&radEq(existing.t,radSub(ONE,t)))) {
        const built=stated&&this.construction.get(point.id);
        if(built)this.construction.delete(point.id);
        existing.steps=combineSteps(premises,built?existing.steps.filter(step=>step.id!==built.id):existing.steps);
      }
      else {const alternatives=this.alternatives.get(point.id)??[];if(!alternatives.some(d=>d.a.id===a.id&&d.b.id===b.id&&radEq(d.t,t)))this.alternatives.set(point.id,[...alternatives,{a,b,t,steps:premises}]);}
      return;
    }
    const lines=[...(radEq(t,HALF)?[]:[`t=${radToTex(t)}`]),`${texSegment(a,point)}=${valueInContextTex(radAbs(t), 'factor')}\\,${texSegment(a,b)}`];
    const step=this.step(role??divisionTitle(a,b,t),lines,radEq(t,HALF)?tr("{{0}} — середина {{1}}{{2}}: она делит отрезок на две равные части.", [displayName(point.name), displayName(a.name), displayName(b.name)]):radSign(t)<0?tr("Отрицательная направленная доля задаёт точку на продолжении {{0}}{{1}} за {{2}}. Длина берётся с положительным коэффициентом.", [displayName(a.name), displayName(b.name), displayName(a.name)]):radSign(radSub(t,ONE))>0?tr("Направленная доля больше единицы: точка лежит за {{0}} на продолжении {{1}}{{2}}.", [displayName(b.name), displayName(a.name), displayName(b.name)]):tr("Доля отрезка отсчитывается от первой точки ко второй и задаёт точку внутри отрезка."),[segmentCue(a,b),{kind:'point',at:point.position,label:displayName(point.name),color:'result'}],{defines:point});
    this.divisions.set(point.id,{a,b,t,steps:combineSteps(first.steps,second.steps,this.divisions.get(first.point.id)?.steps??[],this.divisions.get(second.point.id)?.steps??[],premises,[step])});
  }
  divide(a: Pt,b: Pt,t: Rad,preferred='M',premises: SolutionStep[]=[]): Pt {
    if(radIsZero(t)||a.id===b.id)return a;
    if(radEq(t,ONE))return b;
    const existing=this.points.find(point=>{const d=this.divisions.get(point.id);return d&&((d.a.id===a.id&&d.b.id===b.id&&radEq(d.t,t))||(d.a.id===b.id&&d.b.id===a.id&&radEq(d.t,radSub(ONE,t))));});
    if(existing)return existing;
    const point=this.addPoint(vAdd(a.position,vScale(vSub(b.position,a.position),t)),preferred);
    this.registerDivision(point,a,b,t,undefined,premises);
    const built=this.divisions.get(point.id)?.steps.at(-1);
    if(built?.defines===displayName(point.name))this.construction.set(point.id,built);
    return point;
  }
  translate(point: Pt,from: Pt,to: Pt,preferred='K'): Pt {
    if(vEq(from.position,to.position))return point;
    if(point.id===from.id)return to;
    if([point,from,to].every(p=>this.nativeIds.has(p.id))) {
      const existing=this.points.find(p=>this.nativeIds.has(p.id)&&vEq(p.position,vAdd(point.position,vSub(to.position,from.position))));
      if(existing)return existing;
    }
    const middle=this.divide(point,to,HALF,'M');
    return this.divide(from,middle,radFromInt(2),preferred);
  }
  translationStep(point: Pt,from: Pt,to: Pt,target: Pt): SolutionStep[] {
    if(point.id===from.id||from.id===to.id)return [];
    const midpoint=vMid(point.position,to.position);
    const other=vMid(from.position,target.position);
    if(!vEq(midpoint,other))throw new SchoolProofError(tr("Параллельный перенос отрезка не подтвердился."));
    if([point,from,to,target].every(p=>this.nativeIds.has(p.id)))return [this.step(tr("Переносим прямую через вершину фигуры"),[`${texSegment(point,target)}\\parallel ${texSegment(from,to)},\\qquad ${texSegment(point,target)}=${texSegment(from,to)}`],this.templateId==='cube'||this.templateId==='box'?tr("В прямоугольном параллелепипеде соответствующие рёбра и диагонали равных параллельных граней параллельны и равны. Выбираем такой отрезок через нужную вершину."):this.templateId==='prism'?tr("Основания правильной призмы равны и параллельны, боковые грани — прямоугольники. Соответствующие отрезки этих граней параллельны и равны."):tr("Симметрия правильного многоугольника даёт равные параллельные отрезки через выбранные вершины."),[segmentCue(from,to,'b'),segmentCue(point,target,'b')])];
    const collinear=vIsZero(vCross(vSub(point.position,from.position),vSub(to.position,from.position)));
    /*
     * The step draws the parallelogram it argues from.
     *
     * Its whole content is a construction — two diagonals cut each other in half, so the
     * quadrilateral is a parallelogram and its opposite sides are equal and parallel — and
     * the drawing carried two segments lying apart in space, with neither diagonal, neither
     * remaining side and not the common midpoint on it. The class was asked to take the
     * figure on trust in the one step whose value is that it does not have to.
     */
    const centre=this.divisionOf(target);
    const middlePoint=centre&&vEq(centre.b.position,midpoint)?centre.b:null;
    const parallelogram: Cue[]=collinear?[]:[
      {kind:'polygon',points:[point,target,to,from].map(p=>p.position),color:'aux'},
      segmentCue(point,to),segmentCue(from,target),segmentCue(point,from),segmentCue(to,target),
      ...(middlePoint?[{kind:'point' as const,at:middlePoint.position,label:displayName(middlePoint.name),color:'aux' as const}]:[]),
    ];
    const step=this.step(collinear?tr("Перенос {{0}} на одной прямой", [segmentTitle(point,target)]):tr("Параллельное перенесение {{0}} в {{1}}", [segmentTitle(from,to), segmentTitle(point,target)]),[collinear?`${[point,target,from,to].map(texPoint).join(',')}\\in\\ell,\\qquad ${texSegment(point,target)}=${texSegment(from,to)}`:`${texSegment(point,target)}\\parallel ${texSegment(from,to)},\\qquad ${texSegment(point,target)}=${texSegment(from,to)}`],collinear?tr("По определению середины и удвоения направленного отрезка откладываем на той же прямой отрезок, равный исходному, в том же направлении."):tr("Соединяем середину одной диагонали с противоположной вершиной и продолжаем на равную длину. Диагонали четырёхугольника {{0}} делятся пополам, значит, это параллелограмм; его противоположные стороны равны и параллельны.", [[point,target,to,from].map(p=>displayName(p.name)).join('')]),[...parallelogram,segmentCue(from,to,'b'),segmentCue(point,target,'b')]);
    const steps=combineSteps(this.divisionOf(target)?.steps??[],[step]);
    this.transferredLengths.set(this.key(point,target),{a:from,b:to,steps});
    this.transferredLengths.set(this.key(target,to),{a:point,b:from,steps});
    return steps;
  }
  length(a: Pt,b: Pt): LengthFact {
    if(a.id===b.id)return {a,b,sq:RAD_ZERO,steps:[]};
    for(const [point,other] of [[a,b],[b,a]]){const alias=this.aliases.get(point.id);if(alias){const length=this.length(alias.point,other);return {a,b,sq:length.sq,steps:combineSteps(alias.steps,length.steps)};}}
    const key=this.key(a,b),cached=this.facts.get(key); if(cached)return cached;
    if(this.visiting.has(key))throw new SchoolProofError(tr("Для этой длины пока нет независимой цепочки школьных теорем."));
    this.visiting.add(key);
    try {
      const transfer=this.transferredLengths.get(key);
      if(transfer){const base=this.length(transfer.a,transfer.b);return this.addFact(a,b,base.sq,combineSteps(transfer.steps,base.steps));}
      const similarity=this.similarityOf(a,b);
      if(similarity) {
        const base=this.length(similarity.a,similarity.b),sq=radMul(square(similarity.t),base.sq);
        const step=this.step(tr("Подобие треугольников"),[`\\dfrac{${texSegment(similarity.origin,a)}}{${texSegment(similarity.origin,similarity.a)}}=\\dfrac{${texSegment(similarity.origin,b)}}{${texSegment(similarity.origin,similarity.b)}}=${radToTex(radAbs(similarity.t))}`,`${texSegment(a,b)}=${valueInContextTex(radAbs(similarity.t), 'factor')}\\,${texSegment(similarity.a,similarity.b)}=${productSubstitutionTex([radAbs(similarity.t),rootValue(base.sq)])}=${rootValue(sq).tex}`,`${texSegment(a,b)}\\parallel ${texSegment(similarity.a,similarity.b)}`],tr("Две стороны от общей вершины взяты с одинаковым ненулевым коэффициентом. {{0}}По двум сторонам и углу треугольники подобны.", [radSign(similarity.t)<0?tr("Оба луча обращены, и угол между ними сохраняется. "):'']),[segmentCue(similarity.a,similarity.b),segmentCue(a,b,'result')]);
        return this.addFact(a,b,sq,combineSteps(base.steps,similarity.steps,[step]));
      }
      for(const [point,other] of [[a,b],[b,a]]) {
        const division=this.divisions.get(point.id); if(!division)continue;
        try {
          const endpoint=other.id===division.a.id?ZERO_LOCAL:other.id===division.b.id?ONE:null;
          const otherDivision=this.divisions.get(other.id);
          const share=endpoint??(otherDivision&&otherDivision.a.id===division.a.id&&otherDivision.b.id===division.b.id?otherDivision.t:otherDivision&&otherDivision.a.id===division.b.id&&otherDivision.b.id===division.a.id?radSub(ONE,otherDivision.t):null);
          if(share!==null) {
            const base=this.length(division.a,division.b),factor=radAbs(radSub(division.t,share)),sq=radMul(square(factor),base.sq);
            // The title names the segment it measures: a solution can state several such
            // lengths and «Длина части отрезка» tells the class which one about none of them.
            const step=this.step(tr("Длина {{0}} на отрезке {{1}}", [segmentTitle(other,point), segmentTitle(division.a,division.b)]),[`${texSegment(other,point)}=${valueInContextTex(factor, 'factor')}\\,${texSegment(division.a,division.b)}=${productSubstitutionTex([factor,rootValue(base.sq)])}=${rootValue(sq).tex}`],tr("Вычитаем направленные доли на одной прямой и умножаем их модуль на длину всего отрезка."),[segmentCue(division.a,division.b),segmentCue(other,point,'result')]);
            return this.addFact(a,b,sq,combineSteps(base.steps,division.steps,otherDivision?.steps??[],[step]));
          }
          const first=this.length(other,division.a),second=this.length(other,division.b),base=this.length(division.a,division.b);
          if(vIsZero(vCross(vSub(other.position,division.a.position),vSub(division.b.position,division.a.position)))) {
            const share=radDiv(vDot(vSub(other.position,division.a.position),vSub(division.b.position,division.a.position)),base.sq);
            if(!share)throw new SchoolProofError(tr("Долю на прямой не удаётся выразить точно."));
            const factor=radAbs(radSub(division.t,share)),sq=radMul(square(factor),base.sq);
            const step=this.step(tr("Длины на одной прямой"),[`t=${radToTex(division.t)},\\quad q=${radToTex(share)}`,`${texSegment(other,point)}=|t-q|\\,${texSegment(division.a,division.b)}=${productSubstitutionTex([factor,rootValue(base.sq)])}=${rootValue(sq).tex}`],tr("Сумма двух известных расстояний равна третьему: точки лежат на одной прямой. Их порядок определяется этими длинами. Отсчитываем направленные доли от одного начала и берём модуль их разности."),[segmentCue(division.a,division.b),segmentCue(other,point,'result')]);
            return this.addFact(a,b,sq,combineSteps(first.steps,second.steps,base.steps,division.steps,[step]));
          }
          const complement=radSub(ONE,division.t);
          const sq=radSub(radAdd(radMul(complement,first.sq),radMul(division.t,second.sq)),radMul(radMul(division.t,complement),base.sq));
          const t=radToTex(division.t),name=texSegment(other,point);
          /*
           * Stewart's theorem is not in the grade 10-11 programme, and a title that sends
           * the class looking for a theorem it has not been taught says less than the
           * step's own reasoning does. What happens here is the cosine rule written twice
           * over a shared angle; the name survives inside the explanation, where it costs
           * nothing and places the formula for a teacher who recognizes it.
           */
          /*
           * Either shape states the formula in letters, substitutes the squares already
           * found, and only then prints the length. The three lengths the formula names
           * were derived several steps earlier and stand nowhere near this one, so without
           * the middle line the class is shown a formula and a result and cannot check the
           * step between them. The substituted sum is laid out by the same generator as
           * the symbolic one, so the two break their lines in the same place.
           */
          const substituted=[[first.sq,complement],[second.sq,division.t],[base.sq,radNeg(radMul(division.t,complement))]]
            .map(([value,weight])=>substitutedTerm(value,weight));
          /*
           * The directed share is substituted where it stands, not computed on the way in.
           *
           * With `t = 2` the weights are `1−t = −1` and `−t(1−t) = 2`, and the evaluated
           * line read `−73+2·25+2·25`: a minus where the formula wrote a factor and a plus
           * where it wrote a minus. Both moves happen in one unwritten step, in the
           * hardest line of the whole solution. So the share goes in first and the
           * arithmetic follows, and the class checks one transition at a time.
           */
          const weighted=[
            {tex:`\\left(1-${t}\\right)\\cdot ${valueInContextTex(first.sq,'factor')}`},
            {tex:`${valueInContextTex(division.t,'factor')}\\cdot ${valueInContextTex(second.sq,'factor')}`},
            {tex:`${valueInContextTex(division.t,'factor')}\\left(1-${t}\\right)\\cdot ${valueInContextTex(base.sq,'factor')}`,negative:true},
          ];
          const step=this.step(radEq(division.t,HALF)?tr("Теорема о медиане {{0}}", [segmentTitle(other,point)]):tr("Длина {{0}} через теорему косинусов", [segmentTitle(other,point)]),[
            ...(radEq(division.t,HALF)?[
              `${name}^{2}=\\dfrac{${texSegment(other,division.a)}^2+${texSegment(other,division.b)}^2}{2}-\\dfrac{${texSegment(division.a,division.b)}^2}{4}`,
              /*
               * Each half of the substitution divides without stacking one bar over
               * another: `first.sq` or `second.sq` coming out as a fraction (a ratio
               * point with denominator 3 does this routinely) used to sit inside the
               * outer `/2`, and `base.sq` inside the `/4`, three storeys of fraction
               * either way. `quotientSubstitutionTex` (`./helpers`) makes the same
               * `\dfrac`-or-colon choice `ratioSubstitutionTex` already makes elsewhere.
               */
              ...substitutionLines(`${name}^{2}`,[
                {tex:quotientSubstitutionTex([substitutedTerm(first.sq),substitutedTerm(second.sq)],['2'])},
                {tex:quotientSubstitutionTex([{tex:radToTex(base.sq)}],['4']),negative:true},
              ],radToTex(sq)),
              `${name}=${rootValue(sq).tex}`,
            ]:[
              `t=${t}`,
              alignedSumTex(`${name}^{2}`,[
                {tex:`(1-t)\\,${texSegment(other,division.a)}^2`},
                {tex:`t\\,${texSegment(other,division.b)}^2`},
                {tex:`t(1-t)\\,${texSegment(division.a,division.b)}^2`,negative:true},
              ]),
              alignedSumTex(`${name}^{2}`,weighted),
              alignedSumTex(`${name}^{2}`,substituted),
              `${name}^{2}=${radToTex(sq)},\\qquad ${name}=${rootValue(sq).tex}`,
            ]),
          ],radEq(division.t,HALF)?tr("Квадрат медианы равен половине суммы квадратов двух сторон минус четверть квадрата третьей стороны. Это следует из теоремы косинусов для двух треугольников у основания медианы."):tr("Применяем теорему косинусов к двум треугольникам с общей вершиной и исключаем косинус — получается формула Стюарта.{{0}}", [radSign(division.t)<0||radSign(radSub(division.t,ONE))>0?tr(" Для точки на продолжении стороны доля t берётся направленной."):'']),[segmentCue(other,division.a),segmentCue(other,division.b),segmentCue(division.a,division.b),segmentCue(other,point,'result')]);
          return this.addFact(a,b,sq,combineSteps(first.steps,second.steps,base.steps,division.steps,[step]));
        }catch(error){if(!(error instanceof SchoolProofError))throw error;}
      }
      throw new SchoolProofError(tr("Одну из необходимых вспомогательных длин пока не удалось вывести из размеров фигуры и заданных отношений. Уточните определение точек или выберите другой метод."));
    } finally {this.visiting.delete(key);}
  }

  private footPosition(a:Pt,b:Pt,foot:Pt,t:Rad,formula:string,substituted:string,note:string,cues:Cue[]):SolutionStep {
    const location=radSign(t)<0?tr("{{0}} лежит на продолжении {{1}}{{2}} за {{3}}.", [displayName(foot.name), displayName(a.name), displayName(b.name), displayName(a.name)]):radSign(radSub(t,ONE))>0?tr("{{0}} лежит на продолжении {{1}}{{2}} за {{3}}.", [displayName(foot.name), displayName(a.name), displayName(b.name), displayName(b.name)]):tr("{{0}} лежит между {{1}} и {{2}}.", [displayName(foot.name), displayName(a.name), displayName(b.name)]);
    /*
     * A quotient of two lengths already found substitutes into a number outright, and the
     * number is then the value of `t` itself: writing it twice over says nothing.
     */
    const collapsed=substituted===radToTex(t);
    return this.step(tr("Положение основания высоты"),[
      ...(collapsed?[`t=${formula}=${radToTex(t)}`]:[`t=${formula}`,`t=${substituted}=${radToTex(t)}`]),
      `\\dfrac{${texSegment(a,foot)}}{${texSegment(a,b)}}=|t|=${radToTex(radAbs(t))}`,
    ],tr("{{0}} Направленная доля t отсчитывается от {{1}} к {{2}}. {{3}} Отношение длин равно модулю этой доли.", [note, displayName(a.name), displayName(b.name), location]),cues,{defines:foot});
  }

  footLine(point: Pt,a: Pt,b: Pt): {foot:Pt;height:LengthFact;steps:SolutionStep[];positionSteps?:SolutionStep[]} {
    /*
     * Whether `a`–`b` already has a proven length before this call, resolved through
     * aliases the same way `length` itself resolves them. The "hypotenuse through area"
     * branch below reads this: a caller sometimes takes only the foot from one `footLine`
     * call and feeds it into a second one on the same segment — the segment is then
     * already proven, and re-deriving its square from `pa`/`pb` would restate a value the
     * class has already seen, under the letters swapped.
     */
    const baseKnown=this.facts.has(this.key(this.canonicalPoint(a).point,this.canonicalPoint(b).point));
    const base=this.length(a,b); if(radIsZero(base.sq))throw new SchoolProofError(tr("Точки прямой совпадают."));
    if(point.id===a.id)return {foot:a,height:{a:point,b:a,sq:RAD_ZERO,steps:[]},steps:base.steps};
    if(point.id===b.id)return {foot:b,height:{a:point,b:b,sq:RAD_ZERO,steps:[]},steps:base.steps};
    /*
     * The foot is an end of the line and the figure already gives the angle there.
     *
     * Reaching that conclusion through the converse Pythagorean theorem costs a
     * hypotenuse — a face or space diagonal derived for no other purpose — to reprove
     * what the template states. Asking before `pb` is derived is what keeps that step
     * out of the solution.
     */
    for(const [foot,other] of [[a,b],[b,a]] as [Pt,Pt][]) {
      if(!this.figureRight(foot,point,other))continue;
      const height=this.length(point,foot);
      const premise=this.figureRight(foot,point,other,[`${texSegment(foot,point)}=${rootValue(height.sq).tex}`])!;
      const steps=combineSteps(height.steps,premise);
      return {foot,height:{a:point,b:foot,sq:height.sq,steps},steps};
    }
    const pa=this.length(point,a),pb=this.length(point,b);
    const numerator=radSub(radAdd(pa.sq,base.sq),pb.sq);
    const t=radDiv(numerator,radMul(radFromInt(2),base.sq));
    if(!t)throw new SchoolProofError(tr("Основание перпендикуляра не выражается в поддерживаемых точных числах."));
    const sq=radSub(pa.sq,radMul(square(t),base.sq));
    if(radIsZero(sq)) {
      const step=this.step(tr("Точка {{0}} на прямой {{1}}", [displayName(point.name), segmentTitle(a,b)]),[`${texSegment(point,a)}=${rootValue(pa.sq).tex},\\quad ${texSegment(point,b)}=${rootValue(pb.sq).tex},\\quad ${texSegment(a,b)}=${rootValue(base.sq).tex}`,`${texPoint(point)}\\in ${texSegment(a,b)}`],tr("Из найденных длин следует, что сумма двух расстояний равна третьему. Значит, точка лежит на прямой и расстояние до неё равно нулю."),[segmentCue(a,b),{kind:'point',at:point.position,label:displayName(point.name),color:'result'}]);
      const steps=combineSteps(pa.steps,pb.steps,base.steps,[step]);
      return {foot:point,height:{a:point,b:point,sq,steps},steps};
    }
    const foot=radIsZero(t)?a:radEq(t,ONE)?b:this.divide(a,b,t,'H');
    const cues:Cue[]=[segmentCue(a,b),segmentCue(point,a),segmentCue(point,b),segmentCue(point,foot,'result')];
    if(radEq(pa.sq,pb.sq)) {
      const step=this.step(tr("Высота равнобедренного треугольника"),[
        `${texSegment(point,a)}=${texSegment(point,b)},\\qquad ${texSegment(a,foot)}=${texSegment(foot,b)}=\\dfrac12 ${texSegment(a,b)}`,
        `${texSegment(point,foot)}^2=${texSegment(point,a)}^2-\\dfrac14${texSegment(a,b)}^2`,
        ...substitutionLines(`${texSegment(point,foot)}^2`,[substitutedTerm(pa.sq),substitutedTerm(base.sq,radNeg(QUARTER))],radToTex(sq)),
        `${texSegment(point,foot)}=${rootValue(sq).tex}`,
      ],tr("В равнобедренном треугольнике медиана к основанию является высотой. Делим основание пополам и применяем теорему Пифагора: подставляем квадрат боковой стороны и четверть квадрата основания."),cues,{defines:foot});
      const steps=combineSteps(pa.steps,pb.steps,base.steps,[step]);
      this.registerDivision(foot,a,b,HALF,undefined,steps,step);
      return {foot,height:this.addFact(point,foot,sq,steps),steps};
    }
    if(radIsZero(t)||radEq(t,ONE)) {
      const step=this.step(tr("Прямой угол у основания {{0}} к {{1}}", [segmentTitle(point,foot), segmentTitle(a,b)]),[`${texSegment(point,foot)}\\perp ${texSegment(a,b)},\\qquad ${texSegment(point,foot)}=${rootValue(sq).tex}`],tr("Из трёх найденных сторон по обратной теореме Пифагора следует, что угол у основания прямой. Нужный перпендикуляр уже является стороной треугольника."),cues);
      const steps=combineSteps(pa.steps,pb.steps,base.steps,[step]);
      return {foot,height:this.addFact(point,foot,sq,steps),steps};
    }
    if(radEq(radAdd(pa.sq,pb.sq),base.sq)) {
      const step=this.step(tr("Высота {{0}} к гипотенузе {{1}} через площадь", [segmentTitle(point,foot), segmentTitle(a,b)]),[
        // The premise carries its numbers, like every other converse-Pythagorean step: the
        // two squares stood in letters and the hypotenuse then appeared as a radical in the
        // denominator below, with nothing in between saying what it was. The named square
        // leads so the rule, the substitution and the value take a line each — the shape
        // every other formula of the platform is written in, and each line fits the column.
        //
        // When the hypotenuse is already a proven length (`baseKnown`), that derivation
        // already stands as its own step elsewhere in the solution — under the same two
        // points, only spelled in the other order. Restating it here would prove the same
        // square a second time by a second route; the line below reads it as a check
        // against the known value instead of solving for it again.
        ...(baseKnown?[
          `${texSegment(point,a)}^2+${texSegment(point,b)}^2=${texSegment(a,b)}^2`,
          // The check closes on its own line: four equalities in one — the named sum, the
          // substitution, the value and the known square — ran past the 309 px column.
          ...substitutionLines(`${texSegment(point,a)}^2+${texSegment(point,b)}^2`,[substitutedTerm(pa.sq),substitutedTerm(pb.sq)],radToTex(base.sq)),
          `${radToTex(base.sq)}=${texSegment(a,b)}^2`,
        ]:[
          `${texSegment(a,b)}^2=${texSegment(point,a)}^2+${texSegment(point,b)}^2`,
          ...substitutionLines(`${texSegment(a,b)}^2`,[substitutedTerm(pa.sq),substitutedTerm(pb.sq)],radToTex(base.sq)),
          `${texSegment(a,b)}=${rootValue(base.sq).tex}`,
        ]),
        `\\dfrac12${texSegment(point,a)}\\cdot ${texSegment(point,b)}=\\dfrac12${texSegment(a,b)}\\cdot ${texSegment(point,foot)}`,
        `${texSegment(point,foot)}=${ratioSubstitutionTex([rootValue(pa.sq),rootValue(pb.sq)],rootValue(base.sq))}=${rootValue(sq).tex}`,
      ],baseKnown
        ?tr("Сумма квадратов двух других сторон равна квадрату уже найденной стороны {{0}}, значит, угол при вершине {{1}} прямой. Выражаем площадь этого прямоугольного треугольника двумя способами: через катеты и через гипотенузу с искомой высотой.", [texSegment(a,b), texPoint(point)])
        :tr("По обратной теореме Пифагора треугольник прямоугольный. Выражаем его площадь двумя способами: через катеты и через гипотенузу с высотой."),cues);
      const steps=combineSteps(pa.steps,pb.steps,base.steps,[step]);
      const position=this.footPosition(a,b,foot,t,`\\dfrac{${texSegment(point,a)}^2}{${texSegment(a,b)}^2}`,quotientSubstitutionTex([substitutedTerm(pa.sq)],[radToTex(base.sq)]),tr("В прямоугольном треугольнике квадрат катета равен произведению гипотенузы на проекцию катета. Это следует из подобия треугольников, полученных высотой."),cues);
      this.registerDivision(foot,a,b,t,undefined,combineSteps(steps,[position]),position);
      const positionSteps=combineSteps(pa.steps,pb.steps,base.steps,[position]);
      return {foot,height:this.addFact(point,foot,sq,combineSteps(positionSteps,steps)),steps,positionSteps};
    }
    if(radEq(pa.sq,base.sq)||radEq(pb.sq,base.sq)) {
      const equalAtA=radEq(pa.sq,base.sq),other=equalAtA?b:a,apex=equalAtA?a:b;
      const short=equalAtA?pb:pa,middle=this.divide(point,other,HALF,'M');
      const altitudeSq=radSub(base.sq,radMul(radMulRatLocal(1,4),short.sq));
      // The base midpoint and a segment label occupy the same place. Its named
      // endpoints already identify the base; reserve that location for the midpoint.
      const areaCues:Cue[]=[...cues.map(cue=>cue.kind==='segment'&&((vEq(cue.from,point.position)&&vEq(cue.to,other.position))||(vEq(cue.to,point.position)&&vEq(cue.from,other.position)))?{...cue,label:undefined}:cue),segmentCue(apex,middle),{kind:'point',at:middle.position,label:displayName(middle.name),color:'aux'}];
      const step=this.step(tr("Высота через площадь равнобедренного треугольника"),[
        `${texSegment(apex,point)}=${texSegment(apex,other)},\\qquad ${texSegment(point,middle)}=${texSegment(middle,other)}=\\dfrac12${texSegment(point,other)}`,
        // Same rule as everywhere: the two squares are substituted before the altitude is
        // answered, because they were derived several steps back and stand nowhere near.
        `${texSegment(apex,middle)}^2=${texSegment(apex,point)}^2-\\dfrac14${texSegment(point,other)}^2`,
        ...substitutionLines(`${texSegment(apex,middle)}^2`,[substitutedTerm(base.sq),substitutedTerm(short.sq,radNeg(QUARTER))],radToTex(altitudeSq)),
        `S=\\dfrac12${texSegment(point,other)}\\cdot ${texSegment(apex,middle)}=\\dfrac12${texSegment(a,b)}\\cdot ${texSegment(point,foot)}`,
        `${texSegment(point,foot)}=${ratioSubstitutionTex([rootValue(short.sq),rootValue(altitudeSq)],rootValue(base.sq))}=${rootValue(sq).tex}`,
      ],tr("Сначала проводим медиану к основанию равнобедренного треугольника: она является высотой. По теореме Пифагора находим её длину. Затем выражаем площадь через эту высоту и через искомую высоту к другой стороне."),areaCues);
      const steps=combineSteps(pa.steps,pb.steps,base.steps,[step]);
      const position=this.footPosition(a,b,foot,t,`\\dfrac{${texSegment(point,a)}^2+${texSegment(a,b)}^2-${texSegment(point,b)}^2}{2\\,${texSegment(a,b)}^2}`,quotientSubstitutionTex([substitutedTerm(pa.sq),substitutedTerm(base.sq),substitutedTerm(pb.sq,MINUS_ONE)],['2',radToTex(base.sq)]),tr("По теореме косинусов вычисляем проекцию стороны на опорную прямую."),cues);
      const positionSteps=combineSteps(pa.steps,pb.steps,base.steps,[position]);
      this.registerDivision(foot,a,b,t,undefined,positionSteps,position);
      return {foot,height:this.addFact(point,foot,sq,combineSteps(positionSteps,steps)),steps,positionSteps};
    }
    const step=this.footPosition(a,b,foot,t,`\\dfrac{${texSegment(point,a)}^2+${texSegment(a,b)}^2-${texSegment(point,b)}^2}{2\\,${texSegment(a,b)}^2}`,quotientSubstitutionTex([substitutedTerm(pa.sq),substitutedTerm(base.sq),substitutedTerm(pb.sq,MINUS_ONE)],['2',radToTex(base.sq)]),tr("По теореме косинусов вычисляем проекцию стороны на опорную прямую."),cues);
    const premises=combineSteps(pa.steps,pb.steps,base.steps,[step]);
    this.registerDivision(foot,a,b,t,undefined,premises,step);
    const heightStep=this.step(tr("Теорема Пифагора"),[
      `${texSegment(point,foot)}^2=${texSegment(point,a)}^2-${texSegment(a,foot)}^2`,
      ...substitutionLines(`${texSegment(point,foot)}^2`,[substitutedTerm(pa.sq),substitutedTerm(radMul(square(t),base.sq),MINUS_ONE)],radToTex(sq)),
      `${texSegment(point,foot)}=${rootValue(sq).tex}`,
    ],tr("Перпендикуляр и проекция образуют катеты прямоугольного треугольника."),[segmentCue(point,a),segmentCue(a,foot),segmentCue(point,foot,'result')]);
    const height=this.addFact(point,foot,sq,combineSteps(premises,[heightStep]));
    return {foot,height,steps:height.steps};
  }
}
