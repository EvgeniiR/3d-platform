import { tr } from '../i18n/messages';
/** Independent school solutions, with coordinates used only to certify constructions. */
import {sectionInNamedOrder} from './planeNames';
import { crossSection, footOnLine, footOnPlane, planeFromPoints, polygonArea, type Plane } from '../geometry/section';
import { displayName, escapeName, exactValue, lengthAnswer, plainName, radToTex, rootSumValue, rootValue, valueInContextTex, type RootSumTerm } from '../math/format';
import { type Rad, radToNumber, radAbs, radAdd, radDiv, radEq, radFromInt, radIsZero, radMul, radMulRat, radNeg, radSign, radSqrt, radSub } from '../math/rad';
import { rat, ratCmp } from '../math/rational';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { vAdd, vCross, vDot, vEq, vIsZero, vMid, vParallel, vScale, vSub } from '../math/vec3';
import { parallelFaceIndices, parallelSegmentsPremise, readFigure } from './figureParallels';
import { equalityChainTex, abbreviatedName, angleFromValue, type ExactOrApprox, divideByRoot, divideRoots, labelPolygon, productSubstitutionTex, quotientSubstitutionTex, ratioAnswerTex, ratioSubstitutionTex, relationChain, signedSumTex, substitutedTerm, substitutionLines, sumLines, sumOfPieces } from './helpers';
import { GENERAL_PROOF_TEMPLATES, SchoolProof, SchoolProofError, combineSteps, segmentCue, segmentTitle, texPoint, texSegment, type LengthFact } from './schoolProof';
import type { SolveInput } from './solvers';
import { parallelPlaneSlot, planeOfSlot } from './givenPlane';
import { KIND_METHODS, hasOriginalRefusals, offersOnlyAnswering, otherMethodsSentence } from './methodSupport';
import { linesPositionSolution } from './linesPositionSchool';
import { concurrencySolution } from './concurrencySchool';
import { meetingRatio, type MeetingRatio } from './meetingRatioSchool';
import { projectionRatio } from './projectionRatioSchool';
import { solveSegmentPlaneSchool } from './segmentPlaneSchool';
import { claimProof, isParallelClaimKind, ParallelEngine } from './parallelProof';
import { similarityBodySolution } from './similarityBodySchool';
import { trapezoidPrismSchoolSolution } from './trapezoidPrismSchool';
import { traceConstruction } from './traces';
import { planarRatio, type CarrierRef, type KnownPoint, type PointHow } from './planarRatio';
import { syntheticSectionKind } from './syntheticSectionKind';
import { octahedronVolumeSolution } from './regularOctahedronSchool';
import { pointBodyContext, pointBodyKind, pointBodySurface, pointBodyVolume } from './pointBodySchool';
import { FIGURE_TARGET, getTaskSpec, isPolyhedronId, usesBodyFormulas, type Cue, type Pt, type Solution, type SolutionMethod, type SolutionStep, type SolveOutcome, type TaskKind } from './types';

const ZERO = radFromInt(0), TWO = radFromInt(2), MINUS_ONE = radFromInt(-1);
const QUARTER = rat(1n, 4n), HALF_RAD = radMulRat(radFromInt(1), rat(1n, 2n)), QUARTER_RAD = radMulRat(radFromInt(1), QUARTER);
const square = (x: Rad): Rad => radMul(x, x);
interface Projection { point: Pt; height: LengthFact; steps: SolutionStep[] }
interface Area { sq: Rad; steps: SolutionStep[]; cues: Cue[] }
/**
 * `supportingHeightSq` is the height the volume was actually measured with, when it was
 * measured from a base of its own: the quantity D-091 requires to have been obtained
 * independently of the one being asked for. A caller that divides this volume by a base
 * area to recover a height compares the two, because in a figure symmetric enough — a
 * regular tetrahedron — «another base» is the same measurement under another name.
 */
interface Volume { sq: Rad; steps: SolutionStep[]; cues: Cue[]; supportingHeightSq?: Rad; others?: Volume[] }

function planeOf(points: Pt[]): Plane {
  const plane=planeFromPoints(points[0].position,points[1].position,points[2].position);
  if(!plane)throw new SchoolProofError(tr("Три точки плоскости лежат на одной прямой."));
  return plane;
}
function planeCue(points: Pt[],color: Cue['color']='b'): Cue {
  return {kind:'plane',plane:planeOf(points),outline:points.map(p=>p.position),label:polygonPlain(points),color};
}
function certifyPerpendicular(point: Pt,foot: Pt,plane: Plane): void {
  const exact=footOnPlane(point.position,plane);
  if(!exact||!vEq(exact,foot.position))throw new SchoolProofError(tr("Построенный перпендикуляр не подтвердился в точной модели."));
}

function verticalHeight(proof:SchoolProof,point:Pt):{foot:Pt;base:Pt[];height:LengthFact;steps:SolutionStep[]}|null {
  const vertical=proof.verticalFoot(point);
  if(!vertical)return null;
  const {foot,base}=vertical;
  const height=proof.length(point,foot);
  const step=proof.step(tr("Перпендикуляр к основанию"),[`${texSegment(point,foot)}\\perp (${texPlane(base)})`],tr("Боковое ребро прямой призмы или высота правильной пирамиды перпендикулярны основанию по определению. Основание этого перпендикуляра является ортогональной проекцией вершины."),[planeCue(base.slice(0,3)),segmentCue(point,foot)]);
  return {foot,base,height,steps:combineSteps(vertical.steps,height.steps,[step])};
}
function basePerpendicular(proof:SchoolProof,origin:Pt,a:Pt,b:Pt):SolutionStep[]|null {
  if(vEq(origin.position,a.position)||vEq(origin.position,b.position)||!radIsZero(vDot(vSub(a.position,origin.position),vSub(b.position,origin.position))))return null;
  const templateRight=proof.templateRight(origin,a,b);if(templateRight)return [templateRight];
  const base=proof.regularBase;
  if(!base||![origin,a,b].every(p=>base.vertices.some(q=>q.id===p.id)))return null;
  const i=base.vertices.findIndex(p=>p.id===a.id),j=base.vertices.findIndex(p=>p.id===b.id);
  if(base.vertices.length%2||Math.abs(i-j)!==base.vertices.length/2)return null;
  return [proof.step(tr("Вписанный угол опирается на диаметр"),[`${texSegment(a,b)}=2R,\\qquad\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(b)}=90^\\circ`],tr("Противоположные вершины правильного основания — концы диаметра описанной окружности. Вписанный угол, опирающийся на диаметр, прямой."),[segmentCue(a,b),segmentCue(origin,a),segmentCue(origin,b)])];
}
function threePerpendicularDistance(proof:SchoolProof,point:Pt,a:Pt,b:Pt):ReturnType<SchoolProof['footLine']>|null {
  const vertical=verticalHeight(proof,point);if(!vertical||![a,b].every(p=>proof.planeMembership(p,vertical.base.slice(0,3))!==null))return null;
  let planar:ReturnType<SchoolProof['footLine']>|null=null;
  for(const [foot,other] of [[a,b],[b,a]]) {
    const perpendicular=basePerpendicular(proof,foot,vertical.foot,other);if(!perpendicular)continue;
    const height=proof.length(vertical.foot,foot);planar={foot,height,steps:combineSteps(height.steps,perpendicular)};break;
  }
  if(!planar)planar=proof.footLine(vertical.foot,a,b);
  const sq=radAdd(vertical.height.sq,planar.height.sq);
  const step=proof.step(radIsZero(planar.height.sq)?tr("Перпендикуляр к прямой основания"):tr("Теорема о трёх перпендикулярах"),[
    `${texSegment(point,planar.foot)}\\perp ${texSegment(a,b)}`,
    `${texSegment(point,planar.foot)}^2=${texSegment(point,vertical.foot)}^2+${texSegment(vertical.foot,planar.foot)}^2=${signedSumTex([substitutedTerm(vertical.height.sq),substitutedTerm(planar.height.sq)])}=${radToTex(sq)}`,
    `${texSegment(point,planar.foot)}=${rootValue(sq).tex}`,
  ],radIsZero(planar.height.sq)?tr("Основание высоты лежит на заданной прямой. Высота перпендикулярна всей плоскости основания, значит, и этой прямой."):tr("Прямая основания перпендикулярна проекции наклонной, поэтому по теореме о трёх перпендикулярах она перпендикулярна и наклонной. Высота фигуры и проекция наклонной — катеты прямоугольного треугольника; применяем теорему Пифагора."),[segmentCue(a,b,'b'),segmentCue(point,vertical.foot),segmentCue(vertical.foot,planar.foot),segmentCue(point,planar.foot,'result')]);
  const steps=combineSteps(vertical.steps,planar.steps,[step]);
  return {foot:planar.foot,height:proof.deriveLength(point,planar.foot,sq,steps),steps};
}

function orthogonalSectionProjection(proof:SchoolProof,point:Pt,planePoints:Pt[]):Projection|null {
  const priority=(i:number)=>{const a=planePoints[i],b=planePoints[(i+1)%3],c=planePoints[(i+2)%3],foot=footOnLine(c.position,a.position,b.position);return !foot?3:vEq(foot,a.position)||vEq(foot,b.position)?0:vEq(foot,vMid(a.position,b.position))?1:2;};
  for(const i of [0,1,2].sort((a,b)=>priority(a)-priority(b))) {
    const a=planePoints[i],b=planePoints[(i+1)%3],c=planePoints[(i+2)%3];
    const e=footOnLine(c.position,a.position,b.position),f=footOnLine(point.position,a.position,b.position);
    if(!e||!f||!vEq(e,f))continue;
    try {
      const first=proof.footLine(c,a,b),second=proof.footLine(point,a,b);
      const height=proof.footLine(point,first.foot,c);
      const step=proof.step(radIsZero(height.height.sq)?tr("Точка в заданной плоскости"):tr("Перпендикулярное сечение"),radIsZero(height.height.sq)?[
        `${texPoint(point)}\\in ${texSegment(first.foot,c)}\\subset (${texPlane(planePoints)})`,
      ]:[
        `${texSegment(c,first.foot)}\\perp ${texSegment(a,b)},\\qquad ${texSegment(point,first.foot)}\\perp ${texSegment(a,b)}`,
        `${texSegment(point,height.foot)}\\perp ${texSegment(first.foot,c)},\\qquad ${texSegment(point,height.foot)}\\perp (${texPlane(planePoints)})`,
      ],radIsZero(height.height.sq)?tr("Найденные длины показывают, что точка лежит на прямой внутри заданной плоскости."):tr("Два перпендикуляра к опорной прямой имеют общее основание. Их плоскость перпендикулярна этой прямой. Опускаем в ней высоту к следу заданной плоскости: высота перпендикулярна и следу, и опорной прямой, значит, всей заданной плоскости."),[planeCue(planePoints),segmentCue(a,b),segmentCue(point,height.foot,'result'),segmentCue(first.foot,c)]);
      certifyPerpendicular(point,height.foot,planeOf(planePoints));
      return {point:height.foot,height:height.height,steps:combineSteps(first.positionSteps??[],first.steps,second.positionSteps??[],second.steps,height.steps,[step])};
    }catch(error){if(!(error instanceof SchoolProofError))throw error;}
  }
  return null;
}

function divisionProjection(proof:SchoolProof,point:Pt,planePoints:Pt[]):Projection|null {
  const plane=planeOf(planePoints);
  const division=proof.divisionOf(point);
  if(division)for(const ray of [{anchor:division.a,other:division.b,t:division.t},{anchor:division.b,other:division.a,t:radSub(radFromInt(1),division.t)}]) {
    const sameNativeFace=proof.isNative(ray.anchor)&&planePoints.every(p=>proof.isNative(p))&&(['x','y','z'] as const).some(axis=>planePoints.every(p=>radEq(p.position[axis],ray.anchor.position[axis]))&&(proof.templateId==='cube'||proof.templateId==='box'||axis==='z'&&(proof.templateId==='prism'||proof.templateId==='pyramid')));
    if(!planePoints.some(p=>p.id===ray.anchor.id)&&!sameNativeFace)continue;
    const previous=projection(proof,ray.other,planePoints);
    if(radIsZero(previous.height.sq)) {
      const step=proof.step(tr("Вся прямая лежит в плоскости"),[`${texPoint(point)}\\in (${texPlane(planePoints)}),\\qquad d=0`],tr("Оба конца определяющего отрезка лежат в плоскости. Поэтому вся прямая, включая её продолжения и заданную точку, лежит в этой плоскости."),[planeCue(planePoints),segmentCue(ray.anchor,ray.other),{kind:'point',at:point.position,label:displayName(point.name),color:'result'}]);
      return {point,height:{a:point,b:point,sq:ZERO,steps:[]},steps:combineSteps(previous.steps,division.steps,[step])};
    }
    const foot=proof.divide(ray.anchor,previous.point,ray.t,'H');
    const sq=radMul(square(ray.t),previous.height.sq);
    const onPerpendicular=vEq(ray.anchor.position,previous.point.position);
    const step=proof.step(onPerpendicular?tr("Доля перпендикуляра"):tr("Высоты в подобных треугольниках"),[
      `\\dfrac{${texSegment(point,foot)}}{${texSegment(ray.other,previous.point)}}=\\left|\\dfrac{${texSegment(ray.anchor,point)}}{${texSegment(ray.anchor,ray.other)}}\\right|=${radToTex(radAbs(ray.t))}`,
      `${texSegment(point,foot)}=${valueInContextTex(radAbs(ray.t), 'factor')}\\cdot ${valueInContextTex(rootValue(previous.height.sq), 'factor')}=${rootValue(sq).tex}`,
    ],onPerpendicular?tr("Точка лежит на том же перпендикуляре к плоскости, что и другой конец отрезка. Расстояние равно длине части этого перпендикуляра; для продолжения берём модуль доли."):tr("Один конец исходного отрезка лежит в плоскости. Перпендикуляры к плоскости параллельны, поэтому два невырожденных прямоугольных треугольника имеют равные острые углы (на продолжении прямой используем вертикальные углы) и подобны. Их высоты относятся как заданные отрезки; для продолжения прямой берём модуль отношения."),[planeCue(planePoints),segmentCue(ray.other,previous.point),segmentCue(point,foot,'result')]);
    certifyPerpendicular(point,foot,plane);
    return {point:foot,height:{a:point,b:foot,sq,steps:combineSteps(previous.steps,division.steps,[step])},steps:combineSteps(previous.steps,division.steps,[step])};
  }
  return null;
}

/*
 * A perpendicular the figure's own definition gives states its length in the same line as
 * the right angle, and the dimension it rests on is a single seeded step saying exactly
 * that. Keeping both would put «Высота пирамиды: OS=4» in front of «Высота к основанию:
 * SO⊥(ABCD), h=4» — one claim read out twice, in two steps of the counter. A derived
 * length keeps its derivation: only a dimension of the figure itself is dropped here.
 */
function givenLength(height:LengthFact):SolutionStep[] {
  return height.steps.length===1&&height.steps[0].group?[]:height.steps;
}
const LETTER_ORDER=new Intl.Collator('ru-RU',{numeric:true,sensitivity:'base'});
/** The pairs of parallel faces the figure's own definition gives (`parallelFaceIndices`), as points. */
function parallelFacePairs(proof:SchoolProof,lateral=false):Pt[][][] {
  return parallelFaceIndices(proof.templateId,proof.vertices.length,lateral).map(pair=>pair.map(face=>face.map(index=>proof.vertices[index])));
}
/*
 * Two parallel planes cut by a third meet it in two parallel lines.
 *
 * This is how a section is built at the board, and it is the one route to the parallel
 * trace that costs no lengths at all. Without it the proof of `P₁P₂ ∥ AE₁` ran through
 * `lineAngle`: the median-length formula for every segment from a vertex to a constructed
 * point, the cosine rule on top of them, and a collinearity read off the angle — eighteen
 * such steps in the section of a hexagonal prism through `A`, `D₁` and the midpoint of
 * `AB`, which is why that solution reached sixty-nine steps.
 */
function parallelByFaces(proof:SchoolProof,...given:[Pt,Pt,Pt,Pt]):SolutionStep[]|null {
  // One fact, one wording: each segment is written in the order of its letters, so the
  // trace step and the area step that both need «A₁P₁ ∥ D₁K» say it once, not also as «P₁A₁ ∥ D₁K».
  const letters=(p:Pt,q:Pt):[Pt,Pt]=>LETTER_ORDER.compare(plainName(p.name),plainName(q.name))<=0?[p,q]:[q,p];
  const [a,b]=letters(given[0],given[1]),[c,d]=letters(given[2],given[3]);
  for(const pair of parallelFacePairs(proof,true))for(const [first,second] of [pair,[pair[1],pair[0]]]) {
    const near=[a,b].map(point=>proof.planeMembership(point,first.slice(0,3)));
    if(near.some(witness=>witness===null))continue;
    const far=[c,d].map(point=>proof.planeMembership(point,second.slice(0,3)));
    if(far.some(witness=>witness===null))continue;
    const step=proof.step(tr("{{0}} ∥ {{1}} по параллельным граням", [segmentTitle(a,b), segmentTitle(c,d)]),[
      `(${first.map(texPoint).join('')})\\parallel (${second.map(texPoint).join('')})`,
      lineRelation(a,b,c,d),
    ],tr("Противоположные грани прямоугольного параллелепипеда или основания прямой призмы параллельны. Секущая плоскость пересекает две параллельные плоскости по параллельным прямым."),
      [planeCue(first.slice(0,3),'a'),planeCue(second.slice(0,3),'b'),segmentCue(a,b),segmentCue(c,d,'result')]);
    return combineSteps(...near as SolutionStep[][],...far as SolutionStep[][],[step]);
  }
  return null;
}
function parallelTemplateProjection(proof:SchoolProof,point:Pt,planePoints:Pt[]):Projection|null {
  const pairs=parallelFacePairs(proof);
  for(const pair of pairs)for(const [source,target] of [pair,[pair[1],pair[0]]]){
    const targetMembership=planePoints.map(p=>proof.planeMembership(p,target.slice(0,3)));
    if(targetMembership.some(w=>w===null))continue;
    const membership=proof.planeMembership(point,source.slice(0,3));if(!membership)continue;
    const nativeIndex=source.findIndex(p=>p.id===point.id);
    if(nativeIndex>=0){
      const foot=target[nativeIndex],height=proof.length(point,foot);
      const step=proof.step(tr("Высота к основанию"),[
        `${texSegment(point,foot)}\\perp (${texPlane(planePoints)}),\\qquad ${texSegment(point,foot)}=${rootValue(height.sq).tex}`,
      ],proof.templateId==='prism'?tr("Боковое ребро прямой призмы перпендикулярно основанию и равно заданной высоте."):tr("Ребро прямоугольного параллелепипеда перпендикулярно двум пересекающимся рёбрам противоположной грани, поэтому перпендикулярно всей её плоскости."),[planeCue(planePoints),segmentCue(point,foot,'result')]);
      return {point:foot,height,steps:combineSteps(...targetMembership as SolutionStep[][],givenLength(height),[step])};
    }
    const from=source[0],to=target[0],height=proof.length(from,to),exact=footOnPlane(point.position,planeOf(planePoints));
    if(!exact)continue;
    const foot=proof.candidatesAt(exact)[0]??proof.addPoint(exact,'H');
    const cues:Cue[]=[planeCue(source.slice(0,3),'a'),planeCue(target.slice(0,3),'b'),segmentCue(from,to),segmentCue(point,foot,'result'),{kind:'point',at:foot.position,label:displayName(foot.name),color:'result'}];
    const step=proof.step(tr("Расстояние между параллельными плоскостями"),[
      `(${source.map(texPoint).join('')})\\parallel (${target.map(texPoint).join('')})`,
      `${texSegment(point,foot)}\\parallel ${texSegment(from,to)},\\qquad ${texSegment(point,foot)}\\perp (${texPlane(planePoints)})`,
      `${texSegment(point,foot)}=${texSegment(from,to)}=${rootValue(height.sq).tex}`,
    ],tr("Противоположные грани прямоугольного параллелепипеда или основания прямой призмы параллельны. Через заданную точку проводим прямую, параллельную известному перпендикуляру, до второй плоскости. Перпендикуляры между двумя параллельными плоскостями равны: они образуют противоположные стороны прямоугольника. Это верно и вне самих граней."),cues);
    const steps=combineSteps(membership,...targetMembership as SolutionStep[][],height.steps,[step]);
    certifyPerpendicular(point,foot,planeOf(planePoints));
    return {point:foot,height:proof.deriveLength(point,foot,height.sq,steps),steps};
  }
  return null;
}

/** The circumcentre argument supplies perpendicularity independently of a metric foot. */
function tetrahedronCentreProjection(proof:SchoolProof,point:Pt,base:Pt[]):Projection|null {
  if(proof.templateId!=='tetrahedron'||new Set([point,...base].map(p=>p.id)).size!==4||![point,...base].every(p=>proof.isNative(p)))return null;
  const [b,c,a]=base;
  const ab=proof.length(a,b),bc=proof.length(b,c),ca=proof.length(c,a);
  const da=proof.length(point,a),db=proof.length(point,b),dc=proof.length(point,c);
  const middle=proof.divide(b,c,radMulRat(radFromInt(1),rat(1n,2n)),'M');
  const center=proof.divide(a,middle,radMulRat(radFromInt(2),rat(1n,3n)),'O');
  const medianSq=radMulRat(ab.sq,rat(3n,4n)),radiusSq=radMulRat(ab.sq,rat(1n,3n)),heightSq=radSub(da.sq,radiusSq);
  const construction=proof.step(tr("Центр равностороннего основания"),[
    `${texSegment(a,b)}=${texSegment(b,c)}=${texSegment(c,a)},\\qquad ${texSegment(b,middle)}=${texSegment(middle,c)}`,
    `${texSegment(a,middle)}\\perp ${texSegment(b,c)},\\qquad ${texSegment(center,a)}=${texSegment(center,b)}=${texSegment(center,c)}`,
    `${texSegment(a,center)}=\\dfrac23${texSegment(a,middle)}`,
  ],tr("{{0}} — середина стороны {{1}}{{2}}. В равностороннем треугольнике медианы являются высотами и серединными перпендикулярами. Их точка пересечения {{3}} — центр описанной окружности; она делит медиану в отношении 2:1 от вершины.", [displayName(middle.name), displayName(b.name), displayName(c.name), displayName(center.name)]),[planeCue(base),segmentCue(b,c),segmentCue(a,middle),{kind:'point',at:center.position,label:displayName(center.name),color:'aux'}]);
  const perpendicular=proof.step(tr("Высота проходит через центр основания"),[
    `${texSegment(point,a)}=${texSegment(point,b)}=${texSegment(point,c)},\\qquad ${texSegment(point,center)}\\perp (${texPlane(base)})`,
  ],tr("Вершина равноудалена от трёх вершин основания. Её ортогональная проекция на основание тоже равноудалена от них: по теореме Пифагора из равных квадратов наклонных вычитается один квадрат высоты. Такая точка единственна — это центр описанной окружности основания. Поэтому перпендикуляр проходит через построенный центр."),[planeCue(base),segmentCue(point,center,'result'),{kind:'point',at:center.position,label:displayName(center.name),color:'aux'}]);
  const radius=proof.step(tr("Радиус основания по медиане"),[
    `${texSegment(a,middle)}^2=${texSegment(a,b)}^2-\\left(\\dfrac{${texSegment(b,c)}}2\\right)^2`,
    substitutionLines(`${texSegment(a,middle)}^2`,[substitutedTerm(ab.sq),substitutedTerm(bc.sq,radNeg(QUARTER_RAD))],radToTex(medianSq))[0],
    `${texSegment(a,center)}=\\dfrac23${texSegment(a,middle)}=${productSubstitutionTex([radMulRat(radFromInt(2),rat(1n,3n)),rootValue(medianSq)])}=${rootValue(radiusSq).tex}`,
  ],tr("Высота равностороннего основания — катет прямоугольного треугольника с гипотенузой, равной ребру, и другим катетом, равным половине ребра. Радиус описанной окружности равен двум третям этой высоты."),[segmentCue(a,b),segmentCue(a,middle),segmentCue(b,middle),segmentCue(a,center,'result')]);
  const height=proof.step(tr("Теорема Пифагора для высоты тетраэдра"),[
    `${texSegment(point,center)}^2=${texSegment(point,a)}^2-${texSegment(a,center)}^2=${radToTex(da.sq)}-${valueInContextTex(radiusSq, 'subtrahend')}=${radToTex(heightSq)}`,
    `${texSegment(point,center)}=${rootValue(heightSq).tex}`,
  ],tr("Высота тетраэдра перпендикулярна основанию, поэтому высота и радиус основания — катеты прямоугольного треугольника с боковым ребром в качестве гипотенузы."),[segmentCue(point,a),segmentCue(a,center),segmentCue(point,center,'result')]);
  const steps=combineSteps(ab.steps,bc.steps,ca.steps,da.steps,db.steps,dc.steps,[construction,perpendicular,radius,height]);
  certifyPerpendicular(point,center,planeOf(base));
  return {point:center,height:proof.deriveLength(point,center,heightSq,steps),steps};
}

function projection(proof: SchoolProof,point: Pt,planePoints: Pt[]): Projection {
  const canonical=planePoints.map(p=>proof.canonicalPoint(p));
  if(canonical.some((p,i)=>p.point.id!==planePoints[i].id)){const result=projection(proof,point,canonical.map(p=>p.point));return {...result,steps:combineSteps(...canonical.map(p=>p.steps),result.steps)};}
  const plane=planeOf(planePoints);
  const alias=proof.aliasOf(point);
  if(alias){const result=projection(proof,alias.point,planePoints);return {...result,steps:combineSteps(alias.steps,result.steps)};}
  if(planePoints.some(p=>p.id===point.id))return {point,height:{a:point,b:point,sq:ZERO,steps:[]},steps:[]};
  const incidence=proof.planeMembership(point,planePoints);
  if(incidence)return {point,height:{a:point,b:point,sq:ZERO,steps:incidence},steps:incidence};
  const parallel=parallelTemplateProjection(proof,point,planePoints);if(parallel)return parallel;
  const tetrahedron=tetrahedronCentreProjection(proof,point,planePoints);if(tetrahedron)return tetrahedron;
  const exactFoot=footOnPlane(point.position,plane);
  if(!exactFoot)throw new SchoolProofError(tr("Основание перпендикуляра не выражается в поддерживаемых точных числах."));
  let candidate=!vEq(point.position,exactFoot)?proof.candidatesAt(exactFoot)[0]:undefined;
  const original=proof.points.filter(p=>proof.provedPoint(p));
  if(!candidate&&!vEq(point.position,exactFoot)) {
    for(let i=0;i<original.length&&!candidate;i++)for(let j=i+1;j<original.length&&!candidate;j++) {
      if(vEq(vMid(original[i].position,original[j].position),exactFoot))candidate=proof.divide(original[i],original[j],radMulRat(radFromInt(1),rat(1n,2n)),'H');
    }
  }
  // A regular triangular face's centroid is a school construction: medians, 2:1.
  if(!candidate&&!vEq(point.position,exactFoot)) {
    const [a,b,c]=planePoints;
    const midpoint=vMid(a.position,b.position);
    const centroid=vScale(vAdd(vAdd(a.position,b.position),c.position),radMulRat(radFromInt(1),rat(1n,3n)));
    if(vEq(centroid,exactFoot)) {
      const middle=proof.divide(a,b,radMulRat(radFromInt(1),rat(1n,2n)),'M');
      candidate=proof.divide(c,middle,radMulRat(radFromInt(2),rat(1n,3n)),'H');
    }
    void midpoint;
  }
  if(candidate&&planePoints.every(p=>proof.isNative(p))) {
    const axis=(['x','y','z'] as const).find(key=>planePoints.every(p=>radEq(p.position[key],planePoints[0].position[key])));
    const isBox=proof.templateId==='cube'||proof.templateId==='box';
    const isBase=(proof.templateId==='prism'||proof.templateId==='pyramid')&&axis==='z';
    if(axis&&(isBox||isBase)&&proof.isNative(point)) {
      const height=proof.length(point,candidate);
      const step=proof.step(tr("Высота к основанию"),[`${texSegment(point,candidate)}\\perp (${texPlane(planePoints)}),\\qquad h=${rootValue(height.sq).tex}`],isBox?tr("В прямоугольном параллелепипеде рёбра, выходящие из вершины, попарно перпендикулярны. Ребро, не лежащее в грани, перпендикулярно двум её пересекающимся рёбрам и всей плоскости грани."):proof.templateId==='pyramid'?tr("Высота правильной пирамиды перпендикулярна плоскости основания и проходит через его центр по определению фигуры."):tr("Боковые рёбра правильной призмы перпендикулярны плоскости основания по определению фигуры."),[planeCue(planePoints),segmentCue(point,candidate,'result')]);
      return {point:candidate,height,steps:combineSteps(givenLength(height),[step])};
    }
  }
  if(proof.isSimpleTemplatePlane(planePoints)){const divided=divisionProjection(proof,point,planePoints);if(divided)return divided;}
  const section=orthogonalSectionProjection(proof,point,planePoints);
  if(section)return section;
  const divided=divisionProjection(proof,point,planePoints);if(divided)return divided;
  if(candidate) {
    try {
      const height=proof.length(point,candidate);
      const lengths=planePoints.filter(p=>!vEq(p.position,candidate!.position)).map(p=>({p,from:proof.length(point,p),to:proof.length(candidate!,p)}));
      if(!radIsZero(height.sq)&&lengths.every(f=>radEq(radAdd(height.sq,f.to.sq),f.from.sq))) {
        const step=proof.step(tr("{{0}}{{1}} ⊥ плоскости {{2}}", [texPointName(point), texPointName(candidate!), polygonPlain(planePoints)]),lengths.map(f=>`${texSegment(point,candidate!)}^2+${texSegment(candidate!,f.p)}^2=${radToTex(height.sq)}+${radToTex(f.to.sq)}=${radToTex(f.from.sq)}=${texSegment(point,f.p)}^2`),tr("По обратной теореме Пифагора отрезок перпендикулярен прямым из его основания к точкам плоскости. Среди них есть две пересекающиеся прямые, поэтому отрезок перпендикулярен всей плоскости."),[planeCue(planePoints),segmentCue(point,candidate,'result')]);
        certifyPerpendicular(point,candidate,plane);
        return {point:candidate,height,steps:combineSteps(height.steps,...lengths.flatMap(f=>[f.from.steps,f.to.steps]),[step])};
      }
    }catch(error){if(!(error instanceof SchoolProofError))throw error;}
  }
  const [a,b,c]=planePoints;
  const first=proof.footLine(c,a,b),second=proof.footLine(point,a,b);
  if(radIsZero(second.height.sq))return {point,height:second.height,steps:second.steps};
  // Translate the in-plane perpendicular to the foot of the other perpendicular.
  const translated=proof.translate(second.foot,first.foot,c,'K');
  const transfer=proof.translationStep(second.foot,first.foot,c,translated);
  const last=proof.footLine(point,second.foot,translated);
  certifyPerpendicular(point,last.foot,plane);
  if(radIsZero(last.height.sq)) {
    const step=proof.step(tr("Точка лежит в плоскости"),[`${texPoint(point)}\\in (${texPlane(planePoints)}),\\qquad d=0`],tr("Последнее построение показало, что точка лежит на проведённой в заданной плоскости прямой. Поэтому расстояние до плоскости равно нулю."),[planeCue(planePoints),{kind:'point',at:point.position,label:displayName(point.name),color:'result'}]);
    return {point,height:last.height,steps:combineSteps(first.steps,second.steps,transfer,last.steps,[step])};
  }
  const step=proof.step(tr("Два перпендикуляра к плоскости"),[
    `${texSegment(second.foot,translated)}\\parallel ${texSegment(first.foot,c)},\\quad ${texSegment(second.foot,translated)}\\perp ${texSegment(a,b)}`,
    `${texSegment(point,last.foot)}\\perp ${texSegment(second.foot,translated)},\\quad ${texSegment(point,last.foot)}\\perp (${texPlane(planePoints)})`,
  ],tr("Через основание первого перпендикуляра проводим в заданной плоскости прямую, перпендикулярную её опорной прямой. Полученная плоскость двух перпендикуляров перпендикулярна опорной прямой. В ней опускаем второй перпендикуляр: он перпендикулярен двум пересекающимся прямым заданной плоскости, значит, является искомой высотой."),[planeCue(planePoints),segmentCue(a,b),segmentCue(second.foot,translated),segmentCue(point,last.foot,'result')]);
  return {point:last.foot,height:last.height,steps:combineSteps(first.steps,second.steps,transfer,last.steps,[step])};
}

/**
 * What the measured polygon is to the figure: the words its explanation calls it by.
 *
 * One area machinery serves a section, a face and a base, and until it was told which, its
 * steps said «сечение» about the base of a pyramid a class was finding the volume of.
 */
interface AreaSubject { nominative:string; genitive:string }
const SECTION:AreaSubject={nominative:tr("сечение"),genitive:tr("сечения")};
const FACE:AreaSubject={nominative:tr("грань"),genitive:tr("грани")};
const BASE:AreaSubject={nominative:tr("основание"),genitive:tr("основания")};
/**
 * The polygon's name for a step title.
 *
 * A surface is found face by face, so «Площадь прямоугольника» stands three times in one
 * box, and in the walkthrough the counter shows the title alone. Plain letters, shortened
 * the way a formula's name is; a segment is named the same way by `segmentTitle`.
 */
const polygonTitle=(points:readonly Pt[]):string=>{
  const names=points.map(p=>displayName(p.name));
  return names.length<=6?names.join(''):`${names[0]}${names[1]}…${names[names.length-1]}`;
};
function pyramidTriangleArea(proof:SchoolProof,triangle:Pt[]):Area|null {
  if(proof.templateId!=='pyramid')return null;
  const apex=proof.vertices.at(-1)!,base=proof.regularBase;if(!base||!triangle.some(p=>p.id===apex.id))return null;
  const ends=triangle.filter(p=>p.id!==apex.id);if(ends.length!==2)return null;
  const membership=proof.lineMembership(base.center,ends[0],ends[1]);if(!membership)return null;
  if(!ends.every(p=>proof.planeMembership(p,base.vertices.slice(0,3))!==null))return null;
  const length=proof.length(ends[0],ends[1]),height=proof.length(apex,base.center),sq=radMulRat(radMul(length.sq,height.sq),rat(1n,4n));
  const cues:Cue[]=[{kind:'polygon',points:triangle.map(p=>p.position),color:'result',filled:true},segmentCue(apex,base.center,'result'),segmentCue(ends[0],ends[1])];
  const step=proof.step(tr("Площадь через высоту пирамиды"),[
    `${texSegment(apex,base.center)}\\perp ${texSegment(ends[0],ends[1])},\\qquad S=\\dfrac12${texSegment(ends[0],ends[1])}\\cdot ${texSegment(apex,base.center)}`,
    `S=${productSubstitutionTex([HALF_RAD,rootValue(length.sq),rootValue(height.sq)])}=${rootValue(sq).tex}`,
  ],tr("Прямая основания проходит через основание высоты пирамиды. Высота перпендикулярна всей плоскости основания, поэтому является высотой данного треугольника; применяем формулу S=bh/2."),cues);
  return {sq,steps:combineSteps(base.steps,membership,length.steps,height.steps,[step]),cues};
}

/**
 * Heron's four factors, multiplied out in pairs, so that the substitution is two numbers.
 *
 * `p(p−x)` is `((y+z)²−x²)/4` and `(p−y)(p−z)` is `(x²−(y−z)²)/4`, so both follow from the
 * three squared sides and one product of two of them: they are `(2yz ± (y²+z²−x²))/4`.
 * Writing the four factors themselves would spread three half-sums of radicals across the
 * explanation column and give the class nothing to check; two numbers whose product is the
 * area squared is the multiplication a person actually carries out.
 *
 * The pair taken is the first whose side product is an exact number — with all three sides
 * exact that is always the first, which keeps the written order of the two factors the same
 * as the order the formula above them named the sides in. A triangle whose sides multiply
 * into a root that does not come out gets no substituted line rather than an inexact one.
 */
interface HeronPairs {factors:[Rad,Rad];apart:number;together:[number,number]}
function heronFactors(squares:readonly Rad[],areaSq:Rad):HeronPairs|null {
  for(const [x,y,z] of [[0,1,2],[1,2,0],[2,0,1]]) {
    const product=rootValue(radMul(squares[y],squares[z])); if(!product.exact)continue;
    const twice=radMul(TWO,product.exact),difference=radSub(radAdd(squares[y],squares[z]),squares[x]);
    const first=radMulRat(radAdd(twice,difference),QUARTER),second=radMulRat(radSub(twice,difference),QUARTER);
    if(radEq(radMul(first,second),areaSq))return {factors:[first,second],apart:x,together:[y,z]};
  }
  return null;
}
function triangleArea(proof: SchoolProof,written: Pt[]): Area {
  const triangle=proof.written(written);
  const axial=pyramidTriangleArea(proof,triangle);if(axial)return axial;
  const [a,b,c]=triangle,named=polygonTitle(triangle);
  const cues: Cue[]=[{kind:'polygon',points:triangle.map(p=>p.position),color:'result',filled:true}];
  for(let i=0;i<3;i++) {
    const origin=triangle[i],u=triangle[(i+1)%3],v=triangle[(i+2)%3];
    if(!proof.isTemplateRight(origin,u,v))continue;
    const first=proof.length(origin,u),second=proof.length(origin,v),sq=radMulRat(radMul(first.sq,second.sq),rat(1n,4n));
    const step=proof.step(tr("Площадь прямоугольного треугольника {{0}}", [named]),[`S_{${triangle.map(texPoint).join('')}}=\\dfrac12 ${texSegment(origin,u)}\\cdot ${texSegment(origin,v)}`,`S_{${triangle.map(texPoint).join('')}}=\\dfrac12\\cdot ${valueInContextTex(rootValue(first.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(second.sq), 'factor')}=${rootValue(sq).tex}`],tr("{{0}} Площадь прямоугольного треугольника равна половине произведения катетов.", [proof.templateRightNote(origin,u,v)]),cues);
    return {sq,steps:combineSteps(first.steps,second.steps,[step]),cues};
  }
  const ab=proof.length(a,b),bc=proof.length(b,c),ca=proof.length(c,a),facts=[ab,bc,ca];
  if(vIsZero(vCross(vSub(b.position,a.position),vSub(c.position,a.position)))) {
    const step=proof.step(tr("Вырожденный треугольник {{0}}", [named]),[`S=0`],tr("Одна из сторон равна нулю либо сумма двух найденных длин равна третьей. Точки совпадают или лежат на одной прямой; площадь равна нулю."),cues);
    return {sq:ZERO,steps:combineSteps(...facts.map(f=>f.steps),[step]),cues};
  }
  for(const [first,second,hypotenuse,origin,u,v] of [[ab,ca,bc,a,b,c],[ab,bc,ca,b,a,c],[ca,bc,ab,c,a,b]] as [LengthFact,LengthFact,LengthFact,Pt,Pt,Pt][]){
    if(!radEq(radAdd(first.sq,second.sq),hypotenuse.sq))continue;
    const sq=radMulRat(radMul(first.sq,second.sq),rat(1n,4n));
    const right=proof.step(tr("Обратная теорема Пифагора"),[
      `${texSegment(origin,u)}^2+${texSegment(origin,v)}^2=${radToTex(first.sq)}+${radToTex(second.sq)}=${radToTex(hypotenuse.sq)}=${texSegment(u,v)}^2`,
      `${texSegment(origin,u)}\\perp ${texSegment(origin,v)}`,
      `S=\\dfrac12${texSegment(origin,u)}\\cdot ${texSegment(origin,v)}=${rootValue(sq).tex}`,
    ],tr("Три стороны найдены независимо. Сумма квадратов двух сторон равна квадрату третьей, поэтому по обратной теореме Пифагора угол между первыми двумя сторонами прямой. Площадь равна половине произведения катетов."),[...cues,segmentCue(origin,u),segmentCue(origin,v)]);
    return {sq,steps:combineSteps(...facts.map(f=>f.steps),[right]),cues:right.cues};
  }
  if(radEq(ab.sq,bc.sq)&&radEq(bc.sq,ca.sq)) {
    const sq=radMulRat(square(ab.sq),rat(3n,16n));
    const step=proof.step(tr("Площадь равностороннего треугольника {{0}}", [named]),[`S_{${triangle.map(texPoint).join('')}}=\\dfrac{\\sqrt3}{4}\\,${texSegment(a,b)}^2=\\dfrac{\\sqrt3}{4}\\cdot ${valueInContextTex(ab.sq, 'factor')}=${rootValue(sq).tex}`],tr("Все три найденные стороны равны. Высота равностороннего треугольника равна половине стороны, умноженной на √3; отсюда формула площади."),cues);
    return {sq,steps:combineSteps(...facts.map(f=>f.steps),[step]),cues};
  }
  /*
   * Two equal sides: the median to the base is the altitude.
   *
   * A lateral face of a regular pyramid is isosceles always, and so is most of what a
   * section or a fan of radii cuts out of a regular figure. Heron's formula answers such
   * a triangle with a semiperimeter of three radicals where the school move is one
   * altitude, so the isosceles case is taken before it — and after the equilateral case,
   * which is its own special case and reads better as one.
   */
  for(const [apex,left,right,leg,other,base] of [[a,b,c,ab,ca,bc],[b,c,a,bc,ab,ca],[c,a,b,ca,bc,ab]] as [Pt,Pt,Pt,LengthFact,LengthFact,LengthFact][]) {
    if(!radEq(leg.sq,other.sq))continue;
    const altitudeSq=radSub(leg.sq,radMulRat(base.sq,rat(1n,4n)));
    const sq=radMulRat(radMul(base.sq,altitudeSq),rat(1n,4n));
    const step=proof.step(tr("Площадь равнобедренного треугольника {{0}}", [named]),[
      `${texSegment(apex,left)}=${texSegment(apex,right)},\\qquad h^2=${texSegment(apex,left)}^2-\\dfrac14${texSegment(left,right)}^2`,
      `${substitutionLines('h^2',[substitutedTerm(leg.sq),substitutedTerm(base.sq,radNeg(QUARTER_RAD))],radToTex(altitudeSq))[0]},\\qquad h=${rootValue(altitudeSq).tex}`,
      `S_{${triangle.map(texPoint).join('')}}=\\dfrac12\\,${texSegment(left,right)}\\cdot h`,
      `S_{${triangle.map(texPoint).join('')}}=${productSubstitutionTex([HALF_RAD,rootValue(base.sq),rootValue(altitudeSq)])}=${rootValue(sq).tex}`,
    ],tr("Две стороны треугольника равны, поэтому он равнобедренный с основанием {{0}}. Медиана к основанию равнобедренного треугольника является его высотой: она делит основание пополам, и теорема Пифагора даёт её длину h. Площадь равна половине произведения основания на высоту.", [segmentTitle(left,right)]),[...cues,segmentCue(left,right)]);
    return {sq,steps:combineSteps(...facts.map(f=>f.steps),[step]),cues:step.cues};
  }
  const sum=radAdd(radAdd(radMul(ab.sq,bc.sq),radMul(bc.sq,ca.sq)),radMul(ca.sq,ab.sq));
  const sq=radMulRat(radSub(radMul(TWO,sum),radAdd(radAdd(square(ab.sq),square(bc.sq)),square(ca.sq))),rat(1n,16n));
  const sides=[rootValue(ab.sq),rootValue(bc.sq),rootValue(ca.sq)];
  /*
   * The semiperimeter is written as the number it is whenever the three sides have one.
   *
   * `radToTex` puts a sum of radicals over its own common denominator, so a triangle of
   * radical sides keeps the very same half-sum the letters would have produced, while
   * rational sides collapse to `p = 6` instead of standing as `(3+4+5)/2` above a formula
   * the class then has to substitute into twice.
   */
  const exactPerimeter=sides.every(side=>side.exact)?radMulRat(radAdd(radAdd(sides[0].exact!,sides[1].exact!),sides[2].exact!),rat(1n,2n)):null;
  const perimeterTex=exactPerimeter?radToTex(exactPerimeter):`\\dfrac{${sides.map(side=>side.tex).join('+')}}{2}`;
  const heronSides:[Pt,Pt][]=[[a,b],[b,c],[c,a]],heronName=(at:number):string=>segmentTitle(...heronSides[at]);
  const heronSubstitution=heronFactors([ab.sq,bc.sq,ca.sq],sq);
  const underRoot=`\\sqrt{${radToTex(sq)}}`,areaTex=rootValue(sq).tex;
  const step=proof.step(tr("Площадь треугольника {{0}} по формуле Герона", [named]),[
    `p=${perimeterTex}`,
    `S=\\sqrt{p(p-${texSegment(a,b)})(p-${texSegment(b,c)})(p-${texSegment(c,a)})}`,
    ...(heronSubstitution?[`S=\\sqrt{${heronSubstitution.factors.map(factor=>valueInContextTex(factor,'factor')).join('\\cdot ')}}`]:[]),
    `S_{${triangle.map(texPoint).join('')}}=${underRoot}${areaTex===underRoot?'':`=${areaTex}`}`,
  ],tr("Три стороны уже найдены из размеров фигуры и школьных теорем. Полупериметр и формула Герона дают площадь без введения координат.{{0}}", [heronSubstitution?tr(" Четыре множителя перемножаем попарно: p(p−{{0}}) и (p−{{1}})(p−{{2}}) — два числа, произведение которых и стоит под корнем.", [heronName(heronSubstitution.apart), heronName(heronSubstitution.together[0]), heronName(heronSubstitution.together[1])]):'']),cues);
  return {sq,steps:combineSteps(ab.steps,bc.steps,ca.steps,[step]),cues};
}

function volume(proof: SchoolProof,tetra: Pt[],forbiddenBase?: Pt[],depth=0): Volume {
  for(let i=0;i<tetra.length;i++)for(let j=i+1;j<tetra.length;j++)if(vEq(tetra[i].position,tetra[j].position)) {
    const equality=proof.length(tetra[i],tetra[j]);
    const step=proof.step(tr("Вырожденный тетраэдр"),[`${texPoint(tetra[i])}=${texPoint(tetra[j])},\\qquad V=0`],tr("Две вершины совпадают, поэтому невырожденный тетраэдр не образуется и его объём равен нулю."),tetra.map(p=>({kind:'point',at:p.position,label:displayName(p.name),color:'aux'})));
    return {sq:ZERO,steps:combineSteps(equality.steps,[step]),cues:step.cues};
  }
  const canonical=tetra.map(p=>proof.canonicalPoint(p));
  if(canonical.some((p,i)=>p.point.id!==tetra[i].id)){const result=volume(proof,canonical.map(p=>p.point),forbiddenBase?.map(p=>proof.canonicalPoint(p).point),depth+1);return {...result,steps:combineSteps(...canonical.map(p=>p.steps),result.steps)};}
  const forbiddenNative=new Set(forbiddenBase?.map(p=>p.id)??[]);
  for(const apex of tetra){
    const base=tetra.filter(p=>p.id!==apex.id);
    if(forbiddenNative.size===3&&base.every(p=>forbiddenNative.has(p.id)))continue;
    const centralSquare=proof.octahedralBase(apex)?.base;
    const octaPartition=Boolean(centralSquare?.length===4&&base.every(p=>centralSquare.some(q=>q.id===p.id)));
    if(!proof.isNative(apex)||(!proof.isSimpleTemplatePlane(base)&&!octaPartition))continue;
    const height=projection(proof,apex,base);
    // A flat tetrahedron says the fourth vertex is in the plane of the other three, rather
    // than measuring `AA`, a height whose two ends are one point, and multiplying by it.
    if(radIsZero(height.height.sq)) {
      const step=proof.step(tr("Вершина {{0}} в плоскости {{1}}", [displayName(apex.name), polygonPlain(base)]),['V=0'],
        tr("Четвёртая вершина лежит в плоскости основания: высота к нему равна нулю, тетраэдр вырождается в плоскую фигуру и его объём равен нулю."),
        [polygonCue(base,'a'),{kind:'point',at:apex.position,label:displayName(apex.name),color:'result'}]);
      return {sq:ZERO,steps:combineSteps(height.steps,[step]),cues:step.cues};
    }
    const area=triangleArea(proof,base),sq=radMulRat(radMul(area.sq,height.height.sq),rat(1n,9n));
    const wholePrism=proof.templateId==='prism'&&proof.vertices.length===6;
    const cues:Cue[]=[...area.cues,segmentCue(apex,height.point,'result')];
    const partition=octaPartition?[proof.step(tr("Разбиение октаэдра"),[
      `S_{${texPlane(base)}}=\\dfrac12S_{${centralSquare!.map(texPoint).join('')}}`,
      'V=\\dfrac12V_1=\\dfrac14V_0',
    ],tr("Квадратное сечение через четыре вершины делит правильный октаэдр объёма V₀ на две равные квадратные пирамиды объёма V₁, а диагональ квадрата делит основание каждой пополам. При общей высоте объёмы относятся как площади оснований."),[...cues,{kind:'polygon',points:centralSquare!.map(p=>p.position),color:'aux'}])]:[];
    const step=proof.step(wholePrism?tr("Призма и пирамида с общим основанием"):tr("Объём через основание фигуры"),[
      ...(wholePrism?[`V_0=S_{${texPlane(base)}}\\cdot ${texSegment(apex,height.point)}`]:[]),
      `V=\\dfrac13 S_{${texPlane(base)}}\\cdot ${texSegment(apex,height.point)}`,
      `V=\\dfrac13\\cdot ${valueInContextTex(rootValue(area.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(height.height.sq), 'factor')}=${rootValue(sq).tex}`,
      ...(wholePrism?['V=\\dfrac13V_0']:[]),
    ],wholePrism?tr("Обозначим объём призмы через V₀. Основание тетраэдра совпадает с основанием треугольной призмы. Их высоты равны расстоянию между основаниями призмы. Объём призмы равен Sh, а пирамиды с тем же основанием и высотой — Sh/3."):octaPartition?tr("Основание выбранного тетраэдра — половина центрального квадратного сечения октаэдра. Используем уже найденную перпендикулярную высоту; объём равен трети произведения площади этого основания на высоту."):tr("Берём основание в плоскости грани фигуры и уже известную перпендикулярную высоту. Объём пирамиды равен трети произведения площади основания на эту высоту."),cues);
    return {sq,steps:combineSteps(area.steps,height.steps,partition,[step]),cues};
  }
  if(depth<12)for(const apex of tetra) {
    const rays=tetra.filter(p=>p.id!==apex.id).map(point=>{
      const division=proof.divisionOf(point);if(!division)return {point,base:point,t:radFromInt(1),steps:[]};
      if(division.a.id===apex.id)return {point,base:division.b,t:division.t,steps:division.steps};
      if(division.b.id===apex.id)return {point,base:division.a,t:radSub(radFromInt(1),division.t),steps:division.steps};
      return {point,base:point,t:radFromInt(1),steps:[]};
    });
    if(rays.length!==3||rays.some(ray=>!ray))continue;
    const defined=rays as {point:Pt;base:Pt;t:Rad;steps:SolutionStep[]}[];
    if(new Set(defined.map(ray=>ray.base.id)).size!==3||defined.every(ray=>ray.point.id===ray.base.id))continue;
    const original=volume(proof,[apex,...defined.map(ray=>ray.base)],undefined,depth+1);
    const factor=defined.map(ray=>ray.t).reduce(radMul,radFromInt(1));
    const sq=radMul(square(factor),original.sq);
    if(radIsZero(original.sq)) {
      const step=proof.step(tr("Точки остаются в одной плоскости"),['V=0'],tr("Исходный тетраэдр имеет доказанную нулевую высоту. Его вершины лежат в одной плоскости; каждая новая точка лежит на прямой через две из этих вершин. Поэтому все новые вершины также лежат в этой плоскости и объём равен нулю."),defined.map(ray=>segmentCue(apex,ray.point)));
      return {sq:ZERO,steps:combineSteps(original.steps,...defined.map(ray=>ray.steps),[step]),cues:step.cues};
    }
    const same=defined.every(ray=>radEq(ray.t,defined[0].t));
    const step=proof.step(same?tr("Объёмы подобных пирамид"):tr("Отношения объёмов по трём рёбрам"),[
      ...defined.filter(ray=>ray.point.id!==ray.base.id).map(ray=>`\\dfrac{${texSegment(apex,ray.point)}}{${texSegment(apex,ray.base)}}=${radToTex(radAbs(ray.t))}`),
      `V=${defined.map(ray=>valueInContextTex(radAbs(ray.t), 'factor')).join('\\cdot')}\\cdot V_0`,
      `V=${productSubstitutionTex([...defined.map(ray=>radAbs(ray.t)),rootValue(original.sq)])}=${rootValue(sq).tex}`,
    ],same?tr("Три ребра от общей вершины взяты с одним ненулевым коэффициентом{{0}}: пирамиды подобны. Объёмы подобных тел относятся как куб коэффициента подобия.", [radSign(defined[0].t)<0?tr(" на противоположных лучах"):'']):tr("По очереди заменяем конец каждого из трёх рёбер точкой на нём. На каждом шаге тетраэдры имеют общее противоположное основание, а их высоты относятся как отрезки на пересекающей основание прямой. Поэтому объём умножается на соответствующую долю. Общего подобия при разных долях не утверждаем."),[{kind:'polygon',points:defined.map(ray=>ray.point.position),color:'result',filled:true},...defined.map(ray=>segmentCue(apex,ray.point,'result'))]);
    return {sq,steps:combineSteps(original.steps,...defined.map(ray=>ray.steps),[step]),cues:step.cues};
  }
  let best:Volume|undefined;
  const candidates:Volume[]=[];
  const forbidden=new Set(forbiddenBase?.map(p=>p.id)??[]);
  for(let index=0;index<4;index++) {
    const apex=tetra[index],base=tetra.filter((_,i)=>i!==index);
    if(forbidden.size===3&&base.every(p=>forbidden.has(p.id)))continue;
    try {
      if(!planeFromPoints(base[0].position,base[1].position,base[2].position))continue;
      const flat=projection(proof,apex,base);
      /*
       * A degenerate tetrahedron says so, instead of measuring a height from a point to
       * itself. `V = ⅓·S_{CBD}·AA = ⅓·8·0 = 0` printed a segment whose two ends are one
       * point, under a title about the volume of a pyramid that is not there; what the
       * class needs to read is that the fourth vertex lies in the plane of the other three.
       */
      if(radIsZero(flat.height.sq)) {
        const named=polygonPlain(base);
        const step=proof.step(tr("Вершина {{0}} в плоскости {{1}}", [displayName(apex.name), named]),['V=0'],
          tr("Четвёртая вершина лежит в плоскости основания: высота к нему равна нулю, тетраэдр вырождается в плоскую фигуру и его объём равен нулю."),
          [polygonCue(base,'a'),{kind:'point',at:apex.position,label:displayName(apex.name),color:'result'}]);
        const degenerate={sq:ZERO,steps:combineSteps(flat.steps,[step]),cues:step.cues};
        if(!best||degenerate.steps.length<best.steps.length)best=degenerate;
        continue;
      }
      const area=triangleArea(proof,base),height=flat;
      const sq=radMulRat(radMul(area.sq,height.height.sq),rat(1n,9n));
      const cues:Cue[]=[...area.cues,segmentCue(apex,height.point,'result')];
      // The step names the pyramid it measures and the base it measures it from: «Объём
      // через известную высоту» stands over one of two volume steps of the same solution
      // and says which neither of them is about.
      const step=proof.step(tr("Объём пирамиды {{0}}{{1}} через основание {{2}}", [texPointName(apex), polygonPlain(base), polygonPlain(base)]),[
        `V=\\dfrac13 S_{${texPlane(base)}}\\cdot ${texSegment(apex,height.point)}`,
      `V=\\dfrac13\\cdot ${valueInContextTex(rootValue(area.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(height.height.sq), 'factor')}=${rootValue(sq).tex}`,
      ],forbiddenBase?tr("Выбрано другое основание тетраэдра. Его площадь и соответствующая высота найдены независимо от искомого расстояния; поэтому объём не использует искомую величину."):tr("Объём тетраэдра равен трети произведения площади основания на перпендикулярную этому основанию высоту."),cues);
      const result={sq,steps:combineSteps(area.steps,height.steps,[step]),cues,supportingHeightSq:height.height.sq};
      candidates.push(result);
      if(!best||result.steps.length<best.steps.length)best=result;
    }catch(error){if(!(error instanceof SchoolProofError))throw error;}
  }
  if(!best)throw new SchoolProofError(tr("Не удалось независимо вывести площадь другого основания и его высоту школьными теоремами. Метод объёмов для этих данных недоступен."));
  /*
   * The shortest chain wins, but the caller may have to refuse it: a base whose height is
   * the very distance being asked for proves nothing (D-091), and which base is shortest is
   * decided here, before that question is asked. The others travel with it so the caller
   * can take the next one instead of losing the method over an accident of brevity.
   */
  return {...best,others:candidates.filter(candidate=>candidate!==best)};
}

interface AngleResult {answer:string;steps:SolutionStep[];cosSq:Rad|null;cues:Cue[];setupSteps?:SolutionStep[];supplementary?:boolean;rays?:[Pt,Pt]}
/*
 * The angle at `origin` when the figure gives a right angle at one of the other two
 * vertices: a ratio of two sides instead of the cosine rule over three.
 *
 * «Двугранный угол при основании правильной пирамиды» ended on
 * `cos φ = (OH² + SH² − OS²)/(2·OH·SH)` although the same solution had already stated
 * `SO ⊥ (ABC)` — and in a right triangle a teacher writes `cos φ = OH/SH`. The third side
 * is not merely redundant there: it is the one length the shorter argument never needs, so
 * it is asked for only after this route has been refused. The leg written out follows
 * «Угол прямой с её проекцией» — the substitution is shown unless one of the two lengths
 * is a fraction of its own, which would stack one bar over another, or unless it already
 * coincides with the answer and has nothing to show between the letters and it.
 */
function rightTriangleAngle(proof:SchoolProof,origin:Pt,a:Pt,b:Pt,first:LengthFact,second:LengthFact):AngleResult|null {
  for(const [vertex,adjacent,hypotenuse,far] of [[a,first,second,b],[b,second,first,a]] as const) {
    // The hypotenuse is the longest side: a premise that says otherwise is about another
    // configuration than the one these three lengths describe.
    if(radSign(radSub(hypotenuse.sq,adjacent.sq))<=0)continue;
    const premise=proof.figureRight(vertex,origin,far);
    if(!premise)continue;
    const leg=rootValue(adjacent.sq),hypotenuseValue=rootValue(hypotenuse.sq);
    const cosine=divideRoots(leg,hypotenuseValue);
    const ratio=`\\dfrac{${leg.tex}}{${hypotenuseValue.tex}}`;
    const written=[leg.tex,hypotenuseValue.tex].every(part=>!part.includes('\\dfrac'))&&ratio!==cosine.tex;
    const cues:Cue[]=[segmentCue(origin,a,'a'),segmentCue(origin,b,'b'),{kind:'point',at:origin.position,label:displayName(origin.name),color:'aux'},{kind:'angle',at:origin.position,toward1:a.position,toward2:b.position,color:'result',label:'φ'}];
    const step=proof.step(tr("Косинус угла в прямоугольном треугольнике {{0}}", [polygonTitle([a,origin,b])]),[
      `\\cos\\varphi=\\dfrac{${texSegment(origin,vertex)}}{${texSegment(origin,far)}}${written?`=${ratio}`:''}=${cosine.tex}`,
    ],tr("Прямой угол стоит при вершине {{0}}, поэтому треугольник прямоугольный. Косинус острого угла в нём — отношение прилежащего катета к гипотенузе.", [displayName(vertex.name)]),cues);
    return {answer:`\\varphi = ${angleFromValue('arccos',cosine).tex}`,cosSq:radDiv(adjacent.sq,hypotenuse.sq),cues,
      steps:combineSteps(first.steps,second.steps,premise,[step])};
  }
  return null;
}
function triangleAngle(proof: SchoolProof,origin: Pt,a: Pt,b: Pt,acute: boolean):AngleResult {
  if((a.id===b.id||proof.canonicalPoint(a).point.id===proof.canonicalPoint(b).point.id)&&!vEq(origin.position,a.position)) {
    const alias=a.id===b.id?[]:combineSteps(proof.canonicalPoint(a).steps,proof.canonicalPoint(b).steps);
    return {answer:'\\varphi = 0^\\circ',steps:alias,cosSq:radFromInt(1),cues:[segmentCue(origin,a,'result')],setupSteps:[],supplementary:false,rays:[a,b]};
  }
  const first=proof.length(origin,a),second=proof.length(origin,b);
  if(radIsZero(first.sq)||radIsZero(second.sq))throw new SchoolProofError(tr("Одна из сторон угла выродилась в точку."));
  const right=rightTriangleAngle(proof,origin,a,b,first,second);
  if(right)return right;
  const opposite=proof.length(a,b);
  const raw=radSub(radAdd(first.sq,second.sq),opposite.sq);
  const denominator=radMul(radFromInt(4),radMul(first.sq,second.sq));
  const cosine=divideByRoot(acute?radAbs(raw):raw,rootValue(denominator));
  const originalCosine=divideByRoot(raw,rootValue(denominator));
  const collinear=radEq(square(raw),denominator);
  /*
   * Collinear rays make no angle to mark and no acute angle to look for: the lines are
   * parallel or one line, whichever way the rays point. The opposite ray of a straight
   * angle is the first ray itself — built, it landed on a vertex under a second name and
   * «the acute angle» between a ray and itself was labelled φ on the drawing.
   */
  const supplementary=acute&&radSign(raw)<0&&!collinear;
  // The angle between the rays is θ wherever it is not the answer φ itself.
  const angleName=supplementary||(acute&&radSign(raw)<0)?'\\theta':'\\varphi';
  const originalCues:Cue[]=[segmentCue(origin,a,'a'),segmentCue(origin,b,'b'),{kind:'point',at:origin.position,label:displayName(origin.name),color:'aux'},
    ...(collinear?[]:[{kind:'angle',at:origin.position,toward1:a.position,toward2:b.position,color:'result',label:supplementary?'θ':'φ'} as Cue])];
  const step=proof.step(collinear?tr("Коллинеарные лучи {{0}} и {{1}}", [segmentTitle(origin,a), segmentTitle(origin,b)]):tr("Теорема косинусов в треугольнике {{0}}", [polygonTitle([a,origin,b])]),[
    `\\cos${angleName}=\\dfrac{${texSegment(origin,a)}^2+${texSegment(origin,b)}^2-${texSegment(a,b)}^2}{2\\,${texSegment(origin,a)}\\cdot ${texSegment(origin,b)}}`,
    `\\cos${angleName}=${quotientSubstitutionTex(
      [substitutedTerm(first.sq),substitutedTerm(second.sq),substitutedTerm(opposite.sq,MINUS_ONE)],
      ['2',valueInContextTex(rootValue(first.sq),'factor'),valueInContextTex(rootValue(second.sq),'factor')],
    )}`,
    `\\cos${angleName}=${originalCosine.tex}`,
  ],collinear?tr("Найденные длины дают равенство в неравенстве треугольника, поэтому лучи лежат на одной прямой. Угол между лучами равен нулю или 180°, а прямые, на которых они лежат, параллельны или совпадают: угол между ними равен нулю."):tr("По теореме косинусов находим косинус угла между двумя сторонами треугольника. Положительный косинус означает острый угол, нулевой — прямой, отрицательный — тупой."),originalCues);
  let rays:[Pt,Pt]=[a,b],cues=originalCues,setupSteps:SolutionStep[]=[],conclusion:SolutionStep[]=[];
  if(supplementary) {
    const other=proof.divide(b,origin,TWO,'K');rays=[a,other];
    const setup=proof.step(tr("Противоположный луч"),[
      `${texPoint(b)},${texPoint(origin)},${texPoint(other)}\\in\\ell,\\qquad ${texSegment(origin,other)}=${texSegment(origin,b)}`,
    ],tr("Продолжаем второй луч за общую вершину и откладываем на противоположном луче равный отрезок. Полученные углы смежные."),[segmentCue(b,other,'b'),{kind:'point',at:other.position,label:displayName(other.name),color:'aux'}]);
    setupSteps=[setup];
    cues=[segmentCue(origin,a,'a'),segmentCue(origin,other,'b'),{kind:'point',at:origin.position,label:displayName(origin.name),color:'aux'},{kind:'angle',at:origin.position,toward1:a.position,toward2:other.position,color:'result',label:'φ'}];
    conclusion=[proof.step(tr("Острый угол между {{0}} и {{1}}", [segmentTitle(origin,a), segmentTitle(origin,other)]),[
      `\\varphi=\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(other)}=180^\\circ-\\theta`,
      `\\cos\\varphi=-\\cos\\theta=${cosine.tex}`,
    ],tr("Угол между прямыми или плоскостями выбирают не больше 90°. Найденный линейный угол тупой, поэтому берём смежный угол на построенном противоположном луче. Именно он отмечен на чертеже буквой φ."),cues)];
  }
  return {answer:`\\varphi = ${angleFromValue('arccos',cosine).tex}`,steps:combineSteps(first.steps,second.steps,opposite.steps,[step],setupSteps,conclusion),cosSq:radDiv(square(raw),denominator),cues,setupSteps,supplementary,rays};
}

function equilateralMedianAngle(proof:SchoolProof,origin:Pt,first:Pt,second:Pt):{answer:string;steps:SolutionStep[];cosSq:Rad;cues:Cue[]}|null {
  for(const [middle,endpoint] of [[first,second],[second,first]])for(const division of proof.divisionOptions(middle)){
    if(!radEq(division.t,radMulRat(radFromInt(1),rat(1n,2n))))continue;
    const a=proof.canonicalPoint(division.a),b=proof.canonicalPoint(division.b);
    if(a.point.id!==endpoint.id&&b.point.id!==endpoint.id)continue;
    if(new Set([origin,a.point,b.point].map(p=>p.id)).size!==3)continue;
    try {
      const oa=proof.length(origin,a.point),ob=proof.length(origin,b.point),ab=proof.length(a.point,b.point);
      if(radIsZero(ab.sq)||!radEq(oa.sq,ob.sq)||!radEq(oa.sq,ab.sq))continue;
      const cues:Cue[]=[segmentCue(origin,first,'a'),segmentCue(origin,second,'b'),segmentCue(a.point,b.point),{kind:'point',at:middle.position,label:displayName(middle.name),color:'aux'},{kind:'angle',at:origin.position,toward1:first.position,toward2:second.position,color:'result',label:'φ'}];
      const step=proof.step(tr("Медиана, высота и биссектриса"),[
        `${texSegment(origin,a.point)}=${texSegment(origin,b.point)}=${texSegment(a.point,b.point)},\\qquad ${texSegment(a.point,middle)}=${texSegment(middle,b.point)}`,
        `${texSegment(origin,middle)}\\perp ${texSegment(a.point,b.point)},\\qquad\\varphi=\\dfrac{60^\\circ}2=30^\\circ`,
      ],tr("Треугольник равносторонний: все его углы равны 60°. Его медиана одновременно является высотой и биссектрисой: два треугольника по сторонам медианы равны по трём сторонам. Поэтому она делит угол при вершине пополам."),cues);
      return {answer:'\\varphi = 30^\\circ',cosSq:radMulRat(radFromInt(3),rat(1n,4n)),cues,steps:combineSteps(a.steps,b.steps,oa.steps,ob.steps,ab.steps,division.steps,[step])};
    }catch(error){if(!(error instanceof SchoolProofError))throw error;}
  }
  return null;
}

function lineAngle(proof: SchoolProof,first: Pt[],second: Pt[]): {answer:string;steps:SolutionStep[];cosSq:Rad|null;cues:Cue[]} {
  const canonical=[...first,...second].map(p=>proof.canonicalPoint(p));
  if(canonical.some((p,i)=>p.point.id!==[...first,...second][i].id)){const result=lineAngle(proof,canonical.slice(0,2).map(p=>p.point),canonical.slice(2).map(p=>p.point));return {...result,steps:combineSteps(...canonical.map(p=>p.steps),result.steps)};}
  let [a,b]=first; let [c,d]=second;
  if(vIsZero(vSub(a.position,b.position))||vIsZero(vSub(c.position,d.position)))throw new SchoolProofError(tr("Точки прямой совпадают."));
  if(b.id===c.id||b.id===d.id)[a,b]=[b,a];
  if(a.id===d.id)[c,d]=[d,c];
  if(a.id===c.id){const median=equilateralMedianAngle(proof,a,b,d);if(median)return median;}
  if(a.id!==c.id) {
    for(const point of proof.points) {
      const firstWitness=proof.lineMembership(point,a,b),secondWitness=proof.lineMembership(point,c,d);
      if(!firstWitness||!secondWitness||vEq(point.position,a.position)||vEq(point.position,c.position))continue;
      const angle=triangleAngle(proof,point,a,c,true);
      return {...angle,steps:combineSteps(firstWitness,secondWitness,angle.steps)};
    }
    const firstFoot=footOnLine(c.position,a.position,b.position),secondFoot=footOnLine(d.position,a.position,b.position);
    if(firstFoot&&secondFoot&&vEq(firstFoot,secondFoot)&&!vIsZero(vCross(vSub(c.position,firstFoot),vSub(d.position,firstFoot)))) {
      const p=proof.footLine(c,a,b),q=proof.footLine(d,a,b);
      const cues=[segmentCue(a,b,'a'),segmentCue(c,d,'b'),segmentCue(p.foot,c),segmentCue(p.foot,d)];
      const step=proof.step(tr("Прямая перпендикулярна плоскости"),[
        `${texSegment(p.foot,c)}\\perp ${texSegment(a,b)},\\qquad ${texSegment(p.foot,d)}\\perp ${texSegment(a,b)}`, `\\varphi=90^\\circ`,
      ],tr("Первая прямая перпендикулярна двум пересекающимся прямым одной плоскости. Поэтому она перпендикулярна этой плоскости и лежащей в ней второй прямой."),cues);
      return {answer:'\\varphi = 90^\\circ',steps:combineSteps(p.positionSteps??[],p.steps,q.positionSteps??[],q.steps,[step]),cosSq:ZERO,cues};
    }
  }
  if(a.id===c.id)for(const [top,basePoint] of [[b,d],[d,b]]) {
    const vertical=verticalHeight(proof,top);if(!vertical)continue;
    // The theorem speaks about a line of the base plane: it concludes nothing about a line
    // that leaves it. Without this the lateral edge AA₁ and the face diagonal AB₁ came out
    // perpendicular — AA₁⊥AB is true, AA₁⊥AB₁ is false, and the angle is 45°.
    if(![a,basePoint].every(p=>proof.planeMembership(p,vertical.base.slice(0,3))!==null))continue;
    const perpendicular=basePerpendicular(proof,a,vertical.foot,basePoint);if(!perpendicular)continue;
    const cues:Cue[]=[segmentCue(a,top,'a'),segmentCue(a,basePoint,'b'),segmentCue(top,vertical.foot),segmentCue(a,vertical.foot),{kind:'angle',at:a.position,toward1:top.position,toward2:basePoint.position,color:'result',label:'φ'}];
    const step=proof.step(tr("Теорема о трёх перпендикулярах"),[`${texSegment(a,basePoint)}\\perp ${texSegment(a,vertical.foot)},\\qquad ${texSegment(a,basePoint)}\\perp ${texSegment(a,top)}`,'\\varphi=90^\\circ'],tr("Прямая в плоскости основания перпендикулярна проекции наклонной. По теореме о трёх перпендикулярах она перпендикулярна и самой наклонной."),cues);
    return {answer:'\\varphi = 90^\\circ',cosSq:ZERO,cues,steps:combineSteps(vertical.steps,perpendicular,[step])};
  }
  /*
   * A parallel of the second line that the figure already draws through a point of the
   * first: the angle is realised there, and nothing is carried anywhere.
   *
   * Over `AM` and `BB₁` of a cube, with `M` the midpoint of `CC₁`, the translation put an
   * auxiliary `K` beside `A` and then measured the triangle `ABK` with the median-length
   * formula twice. But `BB₁ ∥ CC₁` is the figure's own definition and `M` lies on `CC₁`,
   * so the angle stands at `M` between `MA` and `MC` with no construction at all. The
   * search runs over the figure's own segments — the direction is checked first, which is
   * cheap, and only a parallel that survives that is asked to prove itself.
   */
  let realisation:{answer:string;steps:SolutionStep[];cosSq:Rad|null;cues:Cue[]}|undefined;
  // Only for lines that do not already meet: where they share a vertex the angle is
  // realised there by the branches above, and there is nothing to carry anywhere.
  if(a.id!==c.id)for(const vertex of [a,b]) {
    const other=vertex.id===a.id?b:a;
    for(const p of proof.vertices)for(const q of proof.vertices) {
      if(p.id===q.id||!vParallel(vSub(q.position,p.position),vSub(d.position,c.position)))continue;
      const toward=vertex.id===p.id?q:p;
      if(vEq(toward.position,vertex.position)||vEq(toward.position,other.position))continue;
      const on=vertex.id===p.id||vertex.id===q.id?[]:proof.lineMembership(vertex,p,q);
      if(!on)continue;
      const parallel=nativeParallel(proof,p,q,c,d);
      if(!parallel)continue;
      try {
        const angle=triangleAngle(proof,vertex,other,toward,true);
        const candidate={...angle,steps:combineSteps(parallel,on,angle.steps)};
        // The shortest of the realisations wins, the way `volume` chooses its base: which
        // vertex of the first line the parallel happens to pass through decides whether the
        // triangle is right or needs the median-length formula twice.
        if(!realisation||candidate.steps.length<realisation.steps.length)realisation=candidate;
      }catch(error){if(!(error instanceof SchoolProofError))throw error;}
    }
  }
  if(realisation)return realisation;
  let transfer:SolutionStep[]=[];
  let translated=d;
  if(a.id!==c.id) {
    translated=proof.translate(a,c,d,'K');
    transfer=proof.translationStep(a,c,d,translated);
  }
  const result=triangleAngle(proof,a,b,translated,true);
  return {...result,steps:combineSteps(transfer,result.steps)};
}

function homothetyDirection(proof:SchoolProof,p:Pt,q:Pt):{a:Pt;b:Pt;steps:SolutionStep[]}|null {
  const witness=proof.similarityOf(p,q);if(!witness)return null;
  const length=proof.length(p,q);
  if(length.steps.some(step=>step.lines.some(line=>line.includes(`${texSegment(p,q)}\\parallel ${texSegment(witness.a,witness.b)}`))))return {a:witness.a,b:witness.b,steps:length.steps};
  const step=proof.step(tr("Параллельность по подобию"),[
    `\\dfrac{${texSegment(witness.origin,p)}}{${texSegment(witness.origin,witness.a)}}=\\dfrac{${texSegment(witness.origin,q)}}{${texSegment(witness.origin,witness.b)}}=${radToTex(radAbs(witness.t))},\\qquad ${texSegment(p,q)}\\parallel ${texSegment(witness.a,witness.b)}`,
  ],radEq(witness.t,radMulRat(radFromInt(1),rat(1n,2n)))?tr("По теореме о средней линии отрезок, соединяющий середины двух сторон треугольника, параллелен третьей стороне."):tr("Равные ненулевые коэффициенты на двух лучах дают подобные треугольники и параллельные третьи стороны. Отношения длин положительны; при отрицательном коэффициенте оба луча обращены."),[segmentCue(witness.a,witness.b),segmentCue(p,q,'result')]);
  return {a:witness.a,b:witness.b,steps:combineSteps(witness.steps,[step])};
}

function sameLine(a:Pt,b:Pt,c:Pt,d:Pt):boolean {
  const direction=vSub(b.position,a.position);
  return vParallel(direction,vSub(d.position,c.position))&&vIsZero(vCross(direction,vSub(c.position,a.position)));
}
function lineRelation(a:Pt,b:Pt,c:Pt,d:Pt):string {
  return sameLine(a,b,c,d)?`${[...new Map([a,b,c,d].map(p=>[p.id,p])).values()].map(texPoint).join(',')}\\in\\ell`:`${texSegment(a,b)}\\parallel ${texSegment(c,d)}`;
}
function nativeParallel(proof:SchoolProof,a:Pt,b:Pt,c:Pt,d:Pt):SolutionStep[]|null {
  if(![a,b,c,d].every(p=>proof.isNative(p))||!vParallel(vSub(b.position,a.position),vSub(d.position,c.position)))return null;
  if(a.id===c.id&&b.id===d.id||a.id===d.id&&b.id===c.id)return [];
  const id=proof.templateId,vertices=proof.vertices;
  const index=(p:Pt)=>vertices.findIndex(q=>q.id===p.id);
  const premise=parallelSegmentsPremise({templateId:id as 'cube'|'box'|'prism'|'pyramid'|'tetrahedron'|'octahedron',n:id==='prism'?vertices.length/2:id==='pyramid'?vertices.length-1:0,vertices:vertices.map(p=>p.position)},[index(a),index(b)],[index(c),index(d)],i=>displayName(vertices[i].name));
  if(premise) {
    const note=id==='octahedron'?tr("Диагонали между двумя парами противоположных вершин правильного октаэдра проходят через его центр и задают одну плоскость. Их концы образуют квадрат; его противоположные стороны параллельны."):
      premise.kind==='same-polygon'||premise.kind==='mixed-bases'
      ?tr("Хорды правильного основания, симметричные относительно одной оси, параллельны. Параллельный перенос между основаниями призмы сохраняет это направление.")
      :tr("Параллельность следует из определения фигуры: {{0}}.",[premise.text]);
    return [proof.step(tr("{{0}} ∥ {{1}} по определению фигуры",[segmentTitle(a,b),segmentTitle(c,d)]),[lineRelation(a,b,c,d)],note,[segmentCue(a,b),segmentCue(c,d)])];
  }
  // Corresponding diagonals of translated box faces are also parallel; the shared
  // premise registry intentionally lists edges only for general proof searches.
  if(id==='cube'||id==='box')return [proof.step(tr("{{0}} ∥ {{1}} по определению фигуры",[segmentTitle(a,b),segmentTitle(c,d)]),[lineRelation(a,b,c,d)],tr("Соответствующие рёбра прямоугольного параллелепипеда параллельны. Параллельный перенос между равными гранями переводит также их соответствующие диагонали друг в друга."),[segmentCue(a,b),segmentCue(c,d)])];
  return null;
}

function parallelProof(proof:SchoolProof,a:Pt,b:Pt,c:Pt,d:Pt,coplanar=true):SolutionStep[] {
  const first=homothetyDirection(proof,a,b),second=homothetyDirection(proof,c,d);
  const u=first??{a,b,steps:[]},v=second??{a:c,b:d,steps:[]};
  if((u.a.id===v.a.id&&u.b.id===v.b.id)||(u.a.id===v.b.id&&u.b.id===v.a.id))return combineSteps(u.steps,v.steps);
  const native=nativeParallel(proof,u.a,u.b,v.a,v.b);if(native)return combineSteps(u.steps,v.steps,native);
  // Two traces of one plane on two parallel faces: the theorem gives the parallelism with no
  // length at all, where the metric route below translates a segment, measures it and reads
  // a straight angle off the cosine rule.
  const byFaces=coplanar?parallelByFaces(proof,a,b,c,d):null;if(byFaces)return byFaces;
  const angle=lineAngle(proof,[u.a,u.b],[v.a,v.b]);
  if(!angle.cosSq||!radEq(angle.cosSq,radFromInt(1)))throw new SchoolProofError(tr("Параллельность следов сечения не подтвердилась."));
  return combineSteps(u.steps,v.steps,angle.steps);
}
/*
 * A finished solution states each homogeneous dimension computation once.
 *
 * Seeded lengths enter the proof lazily, each where the reasoning first needs it, so the
 * base sides, the lateral edges and the height of one pyramid arrive at four different
 * points of the same argument. Steps that share a group code and computation are the same measurement of
 * the same figure for different segments. Safe groups collapse into the first step,
 * with prerequisite identities preserved for the final topological ordering, its id, and — once it holds more than one segment —
 * takes the plural title.
 */
export function compactSchoolSteps(steps:SolutionStep[]):SolutionStep[] {
  const order:SolutionStep[][]=[],groups=new Map<string,SolutionStep[][]>();
  const byId=new Map(steps.map(step=>[step.id,step]));
  const reaches=(from:string,target:Set<string>,seen=new Set<string>()):boolean=>{
    if(target.has(from))return true;
    if(seen.has(from))return false;
    seen.add(from);
    return (byId.get(from)?.dependsOn??[]).some(id=>reaches(id,target,seen));
  };
  const contractionIsAcyclic=(candidate:SolutionStep[],added:SolutionStep):boolean=>{
    const representative=new Map(steps.map(step=>[step.id,step.id]));
    for(const group of order)for(const step of group)representative.set(step.id,group[0].id);
    representative.set(added.id,candidate[0].id);
    const graph=new Map<string,Set<string>>();
    for(const step of steps) {
      const id=representative.get(step.id)!;
      const edges=graph.get(id)??new Set<string>();
      for(const dependency of step.dependsOn??[]) {
        const target=representative.get(dependency)??dependency;
        if(target!==id)edges.add(target);
      }
      graph.set(id,edges);
    }
    const active=new Set<string>(),done=new Set<string>();
    const visit=(id:string):boolean=>{
      if(active.has(id))return false;if(done.has(id))return true;
      active.add(id);for(const target of graph.get(id)??[])if(!visit(target))return false;
      active.delete(id);done.add(id);return true;
    };
    return [...graph.keys()].every(visit);
  };
  for(const step of steps) {
    const key=step.group&&`${step.group.code}|${step.group.computation??step.lines.at(-1)?.split('=').at(-1)}`;
    const candidates=key?groups.get(key)??[]:[];
    // Contracting a dependency path into one step would make its premises circular.
    const group=candidates.find(candidate=>!candidate.some(member=>reaches(step.id,new Set([member.id]))||reaches(member.id,new Set([step.id])))&&contractionIsAcyclic(candidate,step));
    if(group){group.push(step);continue;}
    const created=[step];order.push(created);
    if(key)groups.set(key,[...candidates,created]);
  }
  const remapped=new Map(order.flatMap(group=>group.map(step=>[step.id,group[0].id] as const)));
  return order.map(group=>{
    const merged=group.length===1?group[0]:mergeDimensionSteps(group);
    const dependsOn=[...new Set(group.flatMap(step=>step.dependsOn??[]).map(id=>remapped.get(id)??id))].filter(id=>id!==merged.id);
    return {...merged,...(dependsOn.length?{dependsOn}:{})};
  });
}
/*
 * The same claim is not made twice.
 *
 * Two independent branches of one argument can both derive the base area — the volume
 * method computes a volume for each of its two bases — and each derivation builds its own
 * step, so identity by step id does not catch it. A step whose title, formulas and
 * explanation repeat an earlier one adds nothing to read.
 */
function dropRepeatedSteps(steps:SolutionStep[]):SolutionStep[] {
  const seen=new Map<string,string>(),answered=new Map<string,string>(),aliases=new Map<string,string>();
  const kept=steps.filter(step=>{
    const said=[step.title,...step.lines,step.note??''].join('\n');
    const result=`${step.title}\n${step.lines.at(-1)??''}`;
    const existing=seen.get(said)??answered.get(result);
    if(existing){aliases.set(step.id,existing);return false;}
    seen.set(said,step.id);answered.set(result,step.id);return true;
  });
  return kept.map(step=>{
    const dependsOn=[...new Set((step.dependsOn??[]).map(id=>aliases.get(id)??id))].filter(id=>id!==step.id);
    return {...step,...(step.dependsOn?{dependsOn}:{})};
  });
}
/*
 * A point is defined before the class first reads its name.
 *
 * Premises enter a school proof lazily: the step that says where a point lies is written
 * when the point is built and then pulled into the solution by the first length or
 * membership that happens to need it. That is not where the class first meets the name.
 * In the hexagonal section of a cube the opposite vertices were named three times over —
 * «KO = OP», «NO = OP₁», «(MNK) ∩ 𝒫 = NMPP₁P₂K» — and only after the polygon was closed
 * did the solution say that P is the midpoint of AA₁.
 *
 * The rule is over the finished list rather than at any one construction: every step
 * declares the point it builds (`SolutionStep.defines`) and every step draws the points it
 * is about, so the order follows from the steps themselves. Emitting a step means emitting
 * the definitions of the points it names first, recursively; `seen` guards the walk, since
 * a definition names the ends of the segment it divides and those are defined before it.
 */
/**
 * The auxiliary points are numbered by the ones the class actually sees.
 *
 * A name is reserved when a point is built, and a construction the proof tries and then
 * abandons keeps its reservation: a solution that introduces a single auxiliary point
 * called it `H₃`, and one showing `M`, `M₂` and `M₃` never showed an `M₁`. In the walkthrough
 * the step counter is the class's only navigation, and a gap in the numbering reads
 * as a step somebody skipped.
 *
 * The finished steps are renumbered rather than the allocator being asked to guess which
 * branch will survive. Only an indexed name is ever searched for — `M₂`, `M_{2}` — so a
 * bare letter of the figure and a TeX command that happens to contain one are never
 * touched; a bare survivor keeps its name, the indexed ones close up behind it in the
 * order they were allocated, and an index the scene itself uses is skipped.
 */
function closeNameGaps(steps:SolutionStep[],allocated:readonly string[],scene:ReadonlySet<string>):SolutionStep[] {
  const written=(step:SolutionStep):string=>[step.title,...step.lines,step.note??'',step.defines??'',
    ...step.cues.map(cue=>('label' in cue&&cue.label)?cue.label:'')].join('\u0001');
  const text=steps.map(written).join('\u0001');
  // A whole name, not a prefix of one: `H` is a substring of every `H₃` on the page, and
  // reading it as an occurrence would keep a name alive that no step ever writes.
  const whole=(token:string,after:string)=>new RegExp(`${token.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&')}(?![${after}])`);
  const shown=(name:string)=>whole(displayName(name),'\u2080-\u2089').test(text)||whole(escapeName(name),'_0-9').test(text);
  const base=(name:string)=>name.replace(/\d+$/,'');
  const index=(name:string)=>Number(/\d+$/.exec(name)?.[0]??'0');
  const groups=new Map<string,string[]>();
  for(const name of allocated) {
    if(!shown(name))continue;
    const list=groups.get(base(name))??[];
    if(!list.includes(name))list.push(name);
    groups.set(base(name),list);
  }
  const renames:[string,string][]=[];
  for(const [letter,names] of groups) {
    // A bare name stays put — renaming it would mean searching for a lone letter, which is
    // also the first letter of half the TeX commands a formula is made of.
    const ordered=[...names].sort((one,other)=>index(one)-index(other));
    let next=0;
    for(const name of ordered) {
      let candidate=next===0?letter:`${letter}${next}`;
      while(scene.has(candidate)){next+=1;candidate=`${letter}${next}`;}
      next+=1;
      if(candidate!==name&&index(name)>0)renames.push([name,candidate]);
    }
  }
  if(renames.length===0)return steps;
  // Longest first, then through placeholders: `M₂` must not be found again as the `M` of
  // a name that has just become `M₂`.
  const pairs=renames.flatMap(([from,to],at)=>[
    [displayName(from),`\u0000${at}d\u0000`,displayName(to)] as const,
    [escapeName(from),`\u0000${at}t\u0000`,escapeName(to)] as const,
  ]).sort((one,other)=>other[0].length-one[0].length);
  const rewrite=(value:string):string=>{
    let out=value;
    for(const [from,hole] of pairs)out=out.split(from).join(hole);
    for(const [,hole,to] of pairs)out=out.split(hole).join(to);
    return out;
  };
  return steps.map(step=>({
    ...step,
    title:rewrite(step.title),
    lines:step.lines.map(rewrite),
    ...(step.note===undefined?{}:{note:rewrite(step.note)}),
    ...(step.defines===undefined?{}:{defines:rewrite(step.defines)}),
    cues:step.cues.map(cue=>('label' in cue&&cue.label!==undefined?{...cue,label:rewrite(cue.label)}:cue)),
  }));
}

/** A point's name as a title reads it. */
const texPointName=(p:Pt):string=>displayName(p.name);
function defineBeforeUse(steps:SolutionStep[]):SolutionStep[] {
  const definition=new Map<string,number>();
  steps.forEach((step,index)=>{if(step.defines!==undefined&&!definition.has(step.defines))definition.set(step.defines,index);});
  const byId=new Map(steps.map((step,index)=>[step.id,index]));
  const ordered:SolutionStep[]=[],placed=new Set<number>();
  const emit=(index:number,seen:Set<number>):void=>{
    if(placed.has(index)||seen.has(index))return;
    seen.add(index);
    for(const id of steps[index].dependsOn??[]) {
      const at=byId.get(id);if(at!==undefined)emit(at,seen);
    }
    for(const cue of steps[index].cues) {
      if(cue.kind!=='point'||cue.label===undefined||cue.label===steps[index].defines)continue;
      const at=definition.get(cue.label);
      if(at!==undefined&&at!==index)emit(at,seen);
    }
    if(placed.has(index))return;
    placed.add(index);ordered.push(steps[index]);
  };
  steps.forEach((_,index)=>emit(index,new Set()));
  return ordered;
}
/*
 * No two steps of one solution carry the same title.
 *
 * In the walkthrough the counter is the class's only navigation, and «шаг 10 из 14»
 * under a title that already stood at step 7 says nothing about where the argument is. Most
 * steps name the object they are about; a step that repeats a title is about a second
 * triangle, perpendicular or section, and what tells the two apart is the object each one
 * produces — the result its own drawing cue highlights beside it.
 */
function distinguishRepeatedTitles(steps:SolutionStep[]):SolutionStep[] {
  const seen=new Map<string,number>();
  for(const step of steps)seen.set(step.title,(seen.get(step.title)??0)+1);
  return steps.map(step=>{
    if((seen.get(step.title)??0)<2)return step;
    const labelled=step.cues.flatMap(cue=>'label' in cue&&cue.label?[{color:cue.color,label:cue.label}]:[]);
    const label=labelled.find(cue=>cue.color==='result')?.label??labelled[0]?.label;
    return label?{...step,title:`${step.title} — ${label}`}:step;
  });
}
/** One step out of several statements of the same dimension, in the order they were made. */
function mergeDimensionSteps(group:SolutionStep[]):SolutionStep {
  const merged={...group[0],title:group[0].group!.plural,cues:group.flatMap(s=>s.cues)};
  // Equal lengths are written out as one chain — AB=BC=CD=DA=a — four names to a line.
  const stated=group.map(s=>{const line=s.lines.at(-1)!,at=line.indexOf('=');return {name:line.slice(0,at),value:line.slice(at+1)};});
  const values:string[]=[],named=new Map<string,string[]>();
  for(const {name,value} of stated) {
    if(!named.has(value)){values.push(value);named.set(value,[]);}
    named.get(value)!.push(name);
  }
  const chains=(value:string):string[]=>{const names=named.get(value)!;return Array.from({length:Math.ceil(names.length/4)},(_,index)=>`${names.slice(index*4,index*4+4).join('=')}=${value}`);};
  // A one-line statement carries nothing but the length, so unequal lengths still chain.
  if(group.every(s=>s.lines.length===1))return {...merged,lines:values.flatMap(chains)};
  // With a derivation above it, the chain holds only while the derivation is the one shown.
  if(values.length===1)return {...merged,lines:[...group[0].lines.slice(0,-1),...chains(values[0])]};
  return {...merged,lines:[...new Set(group.flatMap(s=>s.lines))]};
}

/*
 * A face the figure's own definition already hands over as a rectangle.
 *
 * Read through the general machinery, such a face costs a chain of premises before its
 * one multiplication: the opposite sides proved parallel, the second pair of sides
 * measured to match, and the corner proved right — three or four steps to reach what a
 * teacher states in one sentence, «грани прямоугольного параллелепипеда —
 * прямоугольники». The same order as the right angle before it: the derivation first,
 * then the premise that made the derivation unnecessary. So the question is asked once,
 * up front, and only for the faces `templateRectangleNote` recognizes; everything else —
 * a diagonal section, a base of three, six, eight or twelve sides, any constructed
 * quadrilateral — falls through to the parallelogram and trapezoid branches, where the
 * derivation is the proof.
 */
function templateRectangleArea(proof:SchoolProof,points:Pt[],named:string):{value:Rad;steps:SolutionStep[];cues:Cue[]}|null {
  const note=proof.templateRectangleNote(points);
  if(!note)return null;
  /*
   * Either corner of the rectangle measures it; the cheaper one is taken.
   *
   * A face is named by the cycle the whole platform names it by, and for a lateral face
   * of a prism that cycle opens `AA₁B₁B`. Measuring the first two sides of it then asks
   * for the side of the *upper* base and drags in a step equating the two bases, where
   * the neighbouring corner gives the same rectangle out of an edge and a base side the
   * figure has already stated. The sides are the same four either way — only which pair
   * the formula names differs, and with it the length of the argument. All four corners
   * are tried because two adjacent ones share a side: only the opposite pair can differ
   * in both of their lengths.
   */
  const corner=(start:number)=>{
    const [a,b,c,d]=[0,1,2,3].map(i=>points[(start+i)%4]);
    // A corner whose sides this proof cannot reach is simply not a candidate: asking for
    // all four may not turn a rectangle it could measure from one of them into a refusal.
    try {
      const ab=proof.length(a,b),bc=proof.length(b,c);
      return {a,b,c,d,ab,bc,cost:combineSteps(ab.steps,bc.steps).length};
    } catch(error) {
      if(!(error instanceof SchoolProofError))throw error;
      return null;
    }
  };
  const corners=[0,1,2,3].map(corner).filter(one=>one!==null);
  if(corners.length===0)return null;
  const {a,b,c,d,ab,bc}=corners.reduce((best,one)=>one.cost<best.cost?one:best);
  const value=radSqrt(radMul(ab.sq,bc.sq));
  if(!value)return null;
  const isSquare=radEq(ab.sq,bc.sq);
  const outline:Cue={kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true};
  const given=proof.step(tr("{{0}} — {{1}} по определению фигуры", [named, isSquare?tr("квадрат"):tr("прямоугольник")]),[
    `${texSegment(a,b)}\\parallel ${texSegment(d,c)},\\qquad ${texSegment(a,b)}\\perp ${texSegment(b,c)}`,
  ],note,[outline,segmentCue(a,b),segmentCue(b,c)]);
  const step=proof.step(tr("Площадь {{0}} {{1}}", [isSquare?tr("квадрата"):tr("прямоугольника"), named]),[
    `S_{${polygonName(points)}}=${isSquare?`${texSegment(a,b)}^2`:`${texSegment(a,b)}\\cdot ${texSegment(b,c)}`}`,
    `S_{${polygonName(points)}}=${isSquare?`${valueInContextTex(rootValue(ab.sq),'power-base')}^2`:productSubstitutionTex([rootValue(ab.sq),rootValue(bc.sq)])}=${radToTex(value)}`,
  ],isSquare?tr("Площадь квадрата равна квадрату его стороны."):tr("Площадь прямоугольника равна произведению соседних сторон."),[outline]);
  return {value,steps:combineSteps(ab.steps,bc.steps,[given,step]),cues:step.cues};
}

function quadrilateralArea(proof:SchoolProof,points:Pt[],subject:AreaSubject=SECTION):{value:Rad;steps:SolutionStep[];cues:Cue[]}|null {
  if(points.length!==4)return null;
  const named=polygonTitle(points);
  const rectangle=templateRectangleArea(proof,points,named);
  if(rectangle)return rectangle;
  for(let start=0;start<2;start++) {
    const [a,b,c,d]=[0,1,2,3].map(i=>points[(start+i)%4]);
    if(!vParallel(vSub(b.position,a.position),vSub(d.position,c.position)))continue;
    const ab=proof.length(a,b),cd=proof.length(c,d);
    const parallels=parallelProof(proof,a,b,c,d);
    if(radEq(ab.sq,cd.sq)) {
      const bc=proof.length(b,c);
      /*
       * The angle at B, from the figure when the figure gives it.
       *
       * A face of a cube or a right prism carries its right angle by definition, and
       * asking `lineAngle` for it built a diagonal and applied the cosine rule to
       * rediscover a premise the step above had already stated in words.
       */
      const premise=proof.templateRight(b,a,c);
      const given=premise?[premise]:proof.templateRightInFace(b,a,c);
      const first=given?null:homothetyDirection(proof,a,b),second=given?null:homothetyDirection(proof,b,c);
      const angle=given?null:lineAngle(proof,first?[first.a,first.b]:[a,b],second?[second.a,second.b]:[b,c]);
      const cosSq=given?ZERO:angle!.cosSq;
      if(!cosSq)continue;
      const sq=radMul(radMul(ab.sq,bc.sq),radSub(radFromInt(1),cosSq)),value=radSqrt(sq);if(!value)continue;
      const right=radIsZero(cosSq),isSquare=right&&radEq(ab.sq,bc.sq);
      const step=proof.step(tr("Площадь {{0}} {{1}}", [isSquare?tr("квадрата"):right?tr("прямоугольника"):tr("параллелограмма"), named]),[
        `S_{${polygonName(points)}}=${isSquare?`${texSegment(a,b)}^2`:`${texSegment(a,b)}\\cdot ${texSegment(b,c)}${right?'':'\\sin\\varphi'}`}`,
        `S_{${polygonName(points)}}=${isSquare?`${valueInContextTex(rootValue(ab.sq),'power-base')}^2`:productSubstitutionTex([rootValue(ab.sq),rootValue(bc.sq),...(right?[]:[rootValue(radSub(radFromInt(1),cosSq))])])}=${radToTex(value)}`,
      ],tr("Две противоположные стороны равны и параллельны, поэтому {{0}} — параллелограмм. ", [subject.nominative])+(isSquare?tr("Соседние стороны равны, а доказанный угол прямой: это квадрат, и площадь равна квадрату стороны."):right?tr("Доказанный прямой угол делает его прямоугольником; площадь равна произведению соседних сторон."):tr("Площадь параллелограмма равна произведению соседних сторон на синус угла между ними.")),[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true}]);
      return {value,steps:combineSteps(parallels,ab.steps,cd.steps,bc.steps,first?.steps??[],second?.steps??[],angle?.steps??[],given??[],[step]),cues:step.cues};
    }
    const ad=proof.length(a,d),bc=proof.length(b,c);if(!radEq(ad.sq,bc.sq))continue;
    const first=radSqrt(ab.sq),second=radSqrt(cd.sq);if(!first||!second)continue;
    const difference=radSub(first,second),heightSq=radSub(ad.sq,radMulRat(square(difference),rat(1n,4n)));
    const areaSq=radMulRat(radMul(square(radAdd(first,second)),heightSq),rat(1n,4n)),value=radSqrt(areaSq);if(!value)continue;
    const step=proof.step(tr("Площадь равнобедренной трапеции {{0}}", [named]),[
      `h^2=${texSegment(a,d)}^2-\\left(\\dfrac{${texSegment(a,b)}-${texSegment(c,d)}}2\\right)^2`,
      substitutionLines('h^2',[substitutedTerm(ad.sq),substitutedTerm(square(difference),radNeg(QUARTER_RAD))],radToTex(heightSq))[0],
      `S_{${polygonName(points)}}=\\dfrac{${texSegment(a,b)}+${texSegment(c,d)}}2\\,h`,
      `S_{${polygonName(points)}}=${productSubstitutionTex([radMulRat(radAdd(first,second),rat(1n,2n)),rootValue(heightSq)])}=${radToTex(value)}`,
    ],tr("Основания параллельны, а найденные боковые стороны равны: {{0}} — равнобедренная трапеция. Высоты от концов меньшего основания отсекают равные прямоугольные треугольники. Их горизонтальный катет равен половине разности оснований; по теореме Пифагора находим высоту и применяем формулу площади трапеции.", [subject.nominative]),[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true}]);
    return {value,steps:combineSteps(parallels,ab.steps,cd.steps,ad.steps,bc.steps,[step]),cues:step.cues};
  }
  return null;
}

/** Reflection needs vertex opposites or matching proven shares on opposite supports. */
function reflectedPoint(proof:SchoolProof,first:Pt,second:Pt,center:Pt):SolutionStep[]|null {
  const a=proof.canonicalPoint(first),b=proof.canonicalPoint(second);
  const opposite=(p:Pt,q:Pt)=>proof.isNative(p)&&proof.isNative(q)&&vEq(vMid(p.position,q.position),center.position);
  if(opposite(a.point,b.point))return combineSteps(a.steps,b.steps);
  for(const one of proof.divisionOptions(a.point))for(const two of proof.divisionOptions(b.point)) {
    const same=opposite(one.a,two.a)&&opposite(one.b,two.b)&&radEq(one.t,two.t);
    const reversed=opposite(one.a,two.b)&&opposite(one.b,two.a)&&radEq(one.t,radSub(radFromInt(1),two.t));
    if(!same&&!reversed)continue;
    return combineSteps(a.steps,b.steps,one.steps,two.steps);
  }
  return null;
}

function polygonByTriangles(proof:SchoolProof,points:Pt[],center?:Pt,subject:AreaSubject=SECTION):{value:Rad;steps:SolutionStep[];cues:Cue[]} {
  const base=proof.regularBase;
  if(base&&points.length===6&&base.vertices.length===6&&points.every(p=>base.vertices.some(q=>q.id===p.id))) {
    const side=proof.length(points[0],points[1]);
    const sq=radMulRat(square(side.sq),rat(27n,4n)),value=radSqrt(sq);if(!value)throw new SchoolProofError(tr("Площадь правильного шестиугольника не выражается точно."));
    const step=proof.step(tr("Шесть равносторонних треугольников"),[
      `360^\\circ/6=60^\\circ,\\qquad R=${texSegment(points[0],points[1])}`,
      `S_{${polygonName(points)}}=6\\cdot\\dfrac{\\sqrt3}{4}\\,${texSegment(points[0],points[1])}^2`,
      `S_{${polygonName(points)}}=6\\cdot\\dfrac{\\sqrt3}{4}\\cdot ${valueInContextTex(side.sq,'factor')}=${radToTex(value)}`,
    ],tr("Радиусы к соседним вершинам правильного шестиугольника образуют равнобедренный треугольник с углом 60° при вершине, поэтому он равносторонний. Шесть таких треугольников без наложений составляют всё основание."),[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true},...points.map(p=>segmentCue(base.center,p))]);
    return {value,steps:combineSteps(base.steps,side.steps,[step]),cues:step.cues};
  }
  const quadrilateral=quadrilateralArea(proof,points,subject);if(quadrilateral)return quadrilateral;
  /*
   * A regular polygon of more than four sides: the radii cut it into equal isosceles
   * triangles and the apothem is their height.
   *
   * The triangle, the quadrilateral and the regular hexagon already have shorter school
   * arguments above, so this branch only takes what is left — an octagon or a twelve-gon,
   * where the fan of diagonals below would cost ten Heron derivations and a sum ten
   * summands wide. The perpendicular from the centre to a side is not assumed: `footLine`
   * proves it, and over two equal radii it is the isosceles-triangle altitude.
   */
  if(base&&points.length>4&&points.length===base.vertices.length&&points.every(p=>base.vertices.some(q=>q.id===p.id))) {
    const n=points.length;
    const radius=proof.length(base.center,points[0]),side=proof.length(points[0],points[1]);
    const apothem=proof.footLine(base.center,points[0],points[1]);
    const sq=radMulRat(radMul(side.sq,apothem.height.sq),rat(BigInt(n*n),4n)),value=radSqrt(sq);
    if(value) {
      const step=proof.step(tr("Правильный многоугольник по радиусам"),[
        `S_{${polygonName(points)}}=${n}\\cdot\\dfrac12\\,${texSegment(points[0],points[1])}\\cdot ${texSegment(base.center,apothem.foot)}`,
        equalityChainTex([`S_{${polygonName(points)}}`, `${n}\\cdot\\dfrac12\\cdot ${valueInContextTex(rootValue(side.sq),'factor')}\\cdot ${valueInContextTex(rootValue(apothem.height.sq),'factor')}`, radToTex(value)]),
      ],tr("Радиусы к вершинам делят правильный {{0}}-угольник на {{1}} треугольников без наложений. Их боковые стороны — равные радиусы описанной окружности, основания — равные стороны многоугольника, поэтому треугольники равны по трём сторонам. Апофема {{2}}{{3}} — высота такого треугольника, а его площадь равна половине произведения стороны на апофему.", [n, n, displayName(base.center.name), displayName(apothem.foot.name)]),
        [{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true},...points.map(p=>segmentCue(base.center,p)),segmentCue(base.center,apothem.foot,'a')]);
      return {value,steps:combineSteps(base.steps,radius.steps,side.steps,apothem.steps,[step]),cues:step.cues};
    }
  }
  if(center) {
    const pairs:[Pt,Pt][]=[...points.map((p):[Pt,Pt]=>[center,p]),...points.map((p,i):[Pt,Pt]=>[p,points[(i+1)%points.length]])];
    const witnesses=pairs.map(([a,b])=>proof.similarityOf(a,b));
    if(witnesses.every(w=>w)) {
      const complete=witnesses as NonNullable<ReturnType<SchoolProof['similarityOf']>>[];
      const bases=complete.map(w=>proof.length(w.a,w.b));
      const lengthSq=radMul(square(complete[0].t),bases[0].sq);
      if(complete.every((w,i)=>radEq(radMul(square(w.t),bases[i].sq),lengthSq))) {
        const areaSq=radMulRat(square(lengthSq),rat(BigInt(3*points.length*points.length),16n));
        const exact=radSqrt(areaSq);if(!exact)throw new SchoolProofError(tr("Площадь равносторонних треугольников не выражается в поддерживаемых числах."));
        const dimensions=proof.step(tr("Равные средние линии"),[
          ...Array.from({length:Math.ceil(pairs.length/4)},(_,i)=>`${pairs.slice(i*4,i*4+4).map(([a,b])=>texSegment(a,b)).join('=')}=${rootValue(lengthSq).tex}`),
        ],tr("Каждый радиус и каждая сторона сечения соединяет точки с одинаковой долей на двух сторонах треугольника. По подобию их длины равны этой доле соответствующей третьей стороны. Найденные третьи стороны равны, поэтому все перечисленные отрезки равны."),pairs.map(([a,b])=>segmentCue(a,b)));
        const step=proof.step(tr("Площадь через равносторонние треугольники"),[
          // The rule first, then the side squared, then the answer: `S = 6·(√3/4)·8`
          // printed a factor of 8 that is the square of a side stated two lines above and
          // nowhere in this one, so the class was shown a result and no way to check it.
          `S=${points.length}\\cdot\\dfrac{\\sqrt3}{4}\\,${texSegment(center,points[0])}^2`,
          `S=${points.length}\\cdot\\dfrac{\\sqrt3}{4}\\cdot ${valueInContextTex(lengthSq, 'factor')}=${radToTex(exact)}`,
        ],tr("Центр симметрии лежит внутри выпуклого сечения. Отрезки из центра к вершинам делят его на равносторонние треугольники без наложений; складываем их площади."),[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true}]);
        return {value:exact,steps:combineSteps(...bases.map(f=>f.steps),...complete.map(w=>w.steps),[dimensions,step]),cues:step.cues};
      }
    }
  }
  // In a hexagon a central rectangle and its two attached triangles often expose
  // the geometry more directly than a four-triangle fan from one corner.
  if(points.length===6) {
    for(let omitted=0;omitted<3;omitted++) {
      const opposite=(omitted+3)%6;
      const rectangle=points.filter((_,index)=>index!==omitted&&index!==opposite);
      const edges=rectangle.map((p,index)=>vSub(rectangle[(index+1)%4].position,p.position));
      if(!vParallel(edges[0],edges[2])||!vParallel(edges[1],edges[3])||!radIsZero(vDot(edges[0],edges[1])))continue;
      const core=quadrilateralArea(proof,rectangle,{nominative:tr("четырёхугольник {{0}}",[polygonTitle(rectangle)]),genitive:tr("четырёхугольника")});if(!core)continue;
      const triangle=(index:number)=>[points[(index+5)%6],points[index],points[(index+1)%6]];
      const symmetry=proof.centerOfSymmetry();
      const mappings=symmetry?triangle(omitted).map(point=>{
        for(const other of triangle(opposite)) {
          const steps=reflectedPoint(proof,point,other,symmetry.point);
          if(steps)return {point,other,steps};
        }
        return null;
      }):[];
      const paired=mappings.length===3&&mappings.every(mapping=>mapping!==null);
      const first=triangleArea(proof,triangle(omitted));
      const pieces=paired?[first]:[first,triangleArea(proof,triangle(opposite))];
      const measured=paired?[radSqrt(first.sq),radSqrt(first.sq)]:pieces.map(piece=>radSqrt(piece.sq));
      const equal=paired?[proof.step(tr("Равные треугольники сечения"),[
        ...mappings.map(mapping=>`${texSegment(mapping!.point,symmetry!.point)}=${texSegment(symmetry!.point,mapping!.other)}`),
        `${texPoint(symmetry!.point)}\\in ${texSegment(mappings[0]!.point,mappings[0]!.other)}\\subset\\alpha`,
        `S_{${polygonName(triangle(omitted))}}=S_{${polygonName(triangle(opposite))}}`,
      ],tr("Пары вершин фигуры противоположны относительно её центра. Точки делят соответствующие противоположные отрезки в одинаковых долях, поэтому тоже симметричны. Центр лежит на отрезке между двумя вершинами сечения, а значит, в его плоскости. Симметрия сохраняет эту плоскость и переводит один треугольник в другой."),[polygonCue(triangle(omitted),'a'),polygonCue(triangle(opposite),'b'),{kind:'point',at:symmetry!.point.position,label:displayName(symmetry!.point.name),color:'aux'}],{dependsOn:mappings.flatMap(mapping=>mapping!.steps.map(step=>step.id))})]:[];if(measured.some(area=>!area))continue;
      const value=measured.reduce<Rad>((total,area)=>radAdd(total,area!),core.value);
      const cues:Cue[]=[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true}];
      const sum=proof.step(tr("Прямоугольник и два треугольника"),[
        `S=S_{${polygonName(rectangle)}}+${[omitted,opposite].map(index=>`S_{${polygonName([points[(index+5)%6],points[index],points[(index+1)%6]])}}`).join('+')}`,
        `S=${[core.value,...measured as Rad[]].map(radToTex).join('+')}=${radToTex(value)}`,
      ],tr("Две диагонали отсекают от выпуклого шестиугольника два треугольника. Оставшаяся часть — доказанный прямоугольник; эти три части не перекрываются и заполняют всё сечение."),cues);
      return {value,steps:combineSteps(core.steps,...pieces.map(piece=>piece.steps),paired?combineSteps(symmetry!.steps,...mappings.map(mapping=>mapping!.steps)):[],equal,[sum]),cues};
    }
  }
  let value=ZERO;
  const areas:Area[]=[];
  for(let i=1;i+1<points.length;i++) {
    const area=triangleArea(proof,[points[0],points[i],points[i+1]]),exact=radSqrt(area.sq);
    if(!exact)throw new SchoolProofError(tr("Площади треугольников этого сечения пока не удаётся сложить в поддерживаемых точных числах."));
    areas.push(area);value=radAdd(value,exact);
  }
  const cues:Cue[]=[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true}];
  /*
   * A triangle is not a sum of triangles.
   *
   * The fan below leaves one piece when the polygon has three corners, and the closing
   * step then printed `S_{DBA₁} = 6√26 = 6√26` under a sentence about diagonals cutting
   * the figure into triangles — a decomposition that did not happen, a sum of one summand
   * and an equality between a number and itself. The triangle's own step has already
   * measured it under its own name, so there is nothing left to add up.
   */
  if(areas.length===1)return {value,steps:combineSteps(...areas.map(area=>area.steps)),cues:areas[0].cues};
  const sum=proof.step(tr("Площадь {{0}} {{1}}", [subject.genitive, polygonTitle(points)]),[`S=${areas.map(area=>rootValue(area.sq).tex).join('+')}`,`S_{${polygonName(points)}}=${radToTex(value)}`],tr("Диагонали из одной вершины делят многоугольник на треугольники без наложений. Складываем их площади."),cues);
  return {value,steps:combineSteps(...areas.map(area=>area.steps),[sum]),cues};
}

function axialPyramidSection(proof:SchoolProof,selected:Pt[],points:Pt[]):Solution|null {
  const base=proof.regularBase;if(proof.templateId!=='pyramid'||!base||base.vertices.length%2||points.length!==3)return null;
  const apex=proof.vertices.at(-1)!,centerWitness=proof.planeMembership(base.center,selected),apexWitness=proof.planeMembership(apex,selected);
  if(!centerWitness||!apexWitness||!points.some(p=>p.id===apex.id))return null;
  const ends=points.filter(p=>p.id!==apex.id);if(ends.length!==2||!vEq(vMid(ends[0].position,ends[1].position),base.center.position))return null;
  const anchor=ends.find(p=>proof.planeMembership(p,selected)!==null);if(!anchor)return null;
  const other=ends.find(p=>p.id!==anchor.id)!;
  const native=base.vertices.some(p=>p.id===anchor.id)&&base.vertices.some(p=>p.id===other.id);
  const first=proof.divisionOf(anchor),second=proof.divisionOf(other);
  if(!native) {
    if(!first||!second||![first.a,first.b,second.a,second.b].every(p=>base.vertices.some(q=>q.id===p.id)))return null;
    const same=(vEq(vMid(first.a.position,second.a.position),base.center.position)&&vEq(vMid(first.b.position,second.b.position),base.center.position)&&radEq(first.t,second.t))||(vEq(vMid(first.a.position,second.b.position),base.center.position)&&vEq(vMid(first.b.position,second.a.position),base.center.position)&&radEq(first.t,radSub(radFromInt(1),second.t)));
    if(!same)return null;
  }
  const step=proof.step(tr("Осевое сечение пирамиды"),[
    `${texPoint(anchor)},${texPoint(base.center)},${texPoint(other)}\\in\\ell,\\qquad ${texSegment(anchor,base.center)}=${texSegment(base.center,other)}`,
    `(${selected.map(texPoint).join('')})\\cap\\mathcal P=${[apex,anchor,other].map(texPoint).join('')}`,
  ],tr("Правильное основание с чётным числом сторон симметрично относительно своего центра. Противоположные вершины и точки с равными долями на противоположных рёбрах переходят друг в друга. Прямая через заданную точку и центр встречает границу во второй такой точке. Вместе с вершиной пирамиды этот отрезок образует всё осевое сечение."),[{kind:'polygon',points:points.map(p=>p.position),color:'result',filled:true},segmentCue(anchor,other),segmentCue(apex,base.center)]);
  const construction=combineSteps(base.steps,centerWitness,apexWitness,proof.planeMembership(anchor,selected)??[],first?.steps??[],second?.steps??[],[step]);
  proof.certifyDivision(base.center,anchor,other,radMulRat(radFromInt(1),rat(1n,2n)),construction);
  if(!native) {
    const half=proof.length(base.center,anchor),sq=radMul(radFromInt(4),half.sq);
    const width=proof.step(tr("Основание осевого сечения"),[`${texSegment(anchor,other)}=2\\,${texSegment(base.center,anchor)}=${rootValue(sq).tex}`],tr("Центр делит найденный отрезок пополам; его полная длина вдвое больше найденной половины."),[segmentCue(anchor,other)]);
    proof.deriveLength(anchor,other,sq,combineSteps(construction,half.steps,[width]));
  }
  const area=pyramidTriangleArea(proof,[apex,...ends]);if(!area)return null;
  return solution(getTaskSpec('section').title,combineSteps(construction,area.steps),`S = ${lengthAnswer(rootValue(area.sq))}`,area.cues);
}

/** An exterior triangle of a regular hexagon fixes the ratio on an extended side. */
function hexagonContinuation(proof:SchoolProof,point:Pt):{how:PointHow;steps:SolutionStep[]}|null {
  const base=proof.regularBase;if(!base||base.vertices.length!==6)return null;
  for(let start=0;start<6;start++)for(const direction of [1,-1]) {
    const ring=Array.from({length:4},(_,index)=>base.vertices[(start+index*direction+12)%6]);
    const [a,b,c,d]=ring;
    if(!vEq(point.position,vAdd(a.position,vScale(vSub(b.position,a.position),TWO)))||!sameLine(c,d,c,point))continue;
    const step=proof.step(tr("Равносторонний треугольник за стороной основания"),[
      `\\angle ${texPoint(c)}${texPoint(b)}${texPoint(point)}=\\angle ${texPoint(b)}${texPoint(c)}${texPoint(point)}=180^\\circ-120^\\circ=60^\\circ`,
      `${texSegment(b,point)}=${texSegment(b,c)}=${texSegment(a,b)},\\qquad ${texSegment(a,point)}=2${texSegment(a,b)}`,
    ],tr("Внутренние углы правильного шестиугольника равны 120°. Продолжения двух сторон образуют с промежуточной стороной треугольник с двумя углами по 60°, поэтому он равносторонний. Точка на продолжении отсекает ещё одну сторону основания."),[polygonCue([b,c,point],'aux'),segmentCue(a,point)]);
    return {how:{kind:'given',on:[a,b],share:TWO},steps:[step]};
  }
  return null;
}

/** Reuse a trace construction only after deriving every newly needed edge ratio. */
function geometricTraceConstruction(proof:SchoolProof,input:SolveInput,points:Pt[]):SolutionStep[]|null {
  if(!parallelPlaneSlot(input,'plane')&&points.every(point=>proof.isNative(point)||input.slots.plane.some(selected=>vEq(point.position,selected.position))))return null;
  const constructed=traceConstruction(input,points.map(point=>({at:point.position,name:point.name})));
  if(!constructed.ok)return null;
  const named=(point:Pt):Pt=>proof.points.find(known=>vEq(known.position,point.position))??point;
  const carrier=(value:CarrierRef):CarrierRef=>({...value,points:value.points.map(named)});
  const provenance=(how:PointHow):PointHow=>{
    if(how.kind==='vertex')return how;
    if(how.kind==='given')return {...how,on:how.on.map(named) as [Pt,Pt]};
    if(how.kind==='join')return {...how,through:how.through.map(named) as [Pt,Pt],on:how.on.map(named) as [Pt,Pt],carrier:carrier(how.carrier)};
    return {...how,through:named(how.through),along:how.along.map(named) as [Pt,Pt],on:how.on.map(named) as [Pt,Pt],carrier:carrier(how.carrier)};
  };
  const known:KnownPoint[]=[...proof.vertices.map(point=>({point,how:{kind:'vertex'} as PointHow})),...constructed.built.map(built=>({point:named({id:`trace-${built.label.display}`,name:plainName(built.label.display),position:built.at}),how:provenance(built.how)}))];
  // Definitions of original selected midpoints remain premises of the condition.
  for(const point of input.slots.plane) {
    if(known.some(entry=>entry.point.id===point.id))continue;
    const division=proof.divisionOf(point);
    if(division)known.push({point,how:{kind:'given',on:[division.a,division.b],share:division.t}});
  }
  const continuationSteps:SolutionStep[]=[];
  for(const entry of known)if(!proof.isNative(entry.point)) {
    const extension=hexagonContinuation(proof,entry.point);
    if(extension){entry.how=extension.how;continuationSteps.push(...extension.steps);}
  }
  const figure=readFigure(input.scene,input.faces??[]),ratios:{point:Pt;division:NonNullable<ReturnType<SchoolProof['divisionOf']>>;steps:SolutionStep[]}[]=[];
  for(const point of points) {
    if(proof.isNative(point)||input.slots.plane.some(selected=>vEq(selected.position,point.position)))continue;
    const division=proof.divisionOf(point),built=known.find(entry=>vEq(entry.point.position,point.position));
    if(!division||!built||built.how.kind==='vertex'||built.how.kind==='given')return null;
    const result=planarRatio({carrier:built.how.carrier,points:[...new Map(known.map(entry=>[entry.point.id,entry])).values()],figure,names:proof.points,target:{kind:'division',from:division.a,point,to:division.b}});
    if(!result.ok) {
      const symmetry=proof.centerOfSymmetry();
      const given=planeOfSlot(input,'plane');if(typeof given==='string')return null;
      const selected=given.through;
      const pair=symmetry&&selected.flatMap((a,index)=>selected.slice(index+1).filter(b=>vEq(vMid(a.position,b.position),symmetry.point.position)).map(b=>[a,b] as [Pt,Pt]))[0];
      const opposite=symmetry&&ratios.find(previous=>vEq(vMid(previous.point.position,point.position),symmetry.point.position));
      if(!symmetry||!pair||!opposite)return null;
      const first=opposite.division;
      const reversed=vEq(vMid(first.a.position,division.b.position),symmetry.point.position)&&vEq(vMid(first.b.position,division.a.position),symmetry.point.position)&&radEq(division.t,radSub(radFromInt(1),first.t));
      const same=vEq(vMid(first.a.position,division.a.position),symmetry.point.position)&&vEq(vMid(first.b.position,division.b.position),symmetry.point.position)&&radEq(division.t,first.t);
      if(!reversed&&!same)return null;
      const step=proof.step(tr("Противоположные вершины сечения"),[
        `${texPoint(symmetry.point)}\\in ${texSegment(pair[0],pair[1])}\\subset\\alpha`,
        `${texSegment(division.a,point)}=${texSegment(reversed?first.b:first.a,opposite.point)},\\qquad ${texSegment(point,division.b)}=${texSegment(opposite.point,reversed?first.a:first.b)}`,
      ],tr("Центр фигуры — середина отрезка между заданными противоположными вершинами, поэтому лежит в секущей плоскости. Центральная симметрия сохраняет эту плоскость, переводит одно боковое ребро в противоположное и сохраняет отношения его частей."),[segmentCue(pair[0],symmetry.point),segmentCue(symmetry.point,pair[1]),segmentCue(opposite.point,symmetry.point,'result'),segmentCue(symmetry.point,point,'result'),{kind:'point',at:symmetry.point.position,label:displayName(symmetry.point.name),color:'aux'}],{dependsOn:opposite.steps.map(step=>step.id)});
      ratios.push({point,division,steps:combineSteps(symmetry.steps,[step])});continue;
    }
    const expected=radDiv(division.t,radSub(radFromInt(1),division.t));
    const derivation=result.derivations.find(derivation=>expected&&radEq(derivation.value,expected));
    if(!derivation)return null;
    const closing=proof.step(tr("Отношение на ребре {{0}}",[segmentTitle(division.a,division.b)]),derivation.closing,tr("Подобие и доказанные параллельности определяют отношение частей ребра. Так получаем положение найденной вершины сечения без координат."),[segmentCue(division.a,division.b),{kind:'point',at:point.position,label:displayName(point.name),color:'result'}],{dependsOn:[...constructed.steps,...derivation.steps].map(step=>step.id)});
    ratios.push({point,division,steps:[...derivation.steps,closing]});
  }
  if(!ratios.length)return parallelPlaneSlot(input,'plane')?constructed.steps:null;
  for(const {point,division,steps} of ratios)proof.certifyDivision(point,division.a,division.b,division.t,steps);
  return combineSteps(constructed.steps,continuationSteps,...ratios.map(ratio=>ratio.steps));
}

// A round-body field is refused in `schoolSolution`, before the proof is built: one gate
// for the three kinds that accept a body, rather than a second copy of the rule here.
function sectionSolution(proof:SchoolProof,input:SolveInput,kind:'section'|'section-kind'='section'):Solution {
  if(input.surfaceError)throw new SchoolProofError(input.surfaceError);
  const given=planeOfSlot(input,'plane');if(typeof given==='string')throw new SchoolProofError(given);
  const selected=given.through,plane=given.plane;
  if(selected.some(point=>!proof.provedPoint(point)))throw new SchoolProofError(tr("Не удалось доказать положение всех новых вершин этого сечения школьными теоремами. Выберите координатно-векторный метод."));
  const cut=crossSection(input.faces??[],plane);
  if(!cut.ok)throw new SchoolProofError(cut.error);
  if(cut.section.kind!=='polygon')throw new SchoolProofError(tr("Плоскость касается многогранника {{0}}: невырожденного многоугольника нет. Для объяснения этого случая выберите координатно-векторный метод.", [cut.section.kind==='point'?tr("в точке"):tr("по ребру")]));
  const polygon=sectionInNamedOrder(cut.section.polygon,input.planeNames);
  const vertices=proof.vertices;
  const ratios=[radMulRat(radFromInt(1),rat(1n,2n)),...selected.flatMap(p=>{const d=proof.divisionOf(p);return d?[d.t,radSub(radFromInt(1),d.t)]:[];})];
  /*
   * The vertices are named by the rule the coordinate argument uses, not by the order in
   * which this construction happens to reach them: `labelPolygon` walks the same polygon
   * and hands out the same `P₁, P₂, …`. A teacher switches the method to compare two
   * explanations of one task on one drawing, and a drawing whose labels change under the
   * switch — with `P₁` standing for a different corner in each — is the one thing that
   * comparison may not do.
   */
  const reserved=new Set([...(input.allPoints??[]),...(input.scene?.points??[]),...proof.points].map(p=>plainName(p.name)));
  const labels=labelPolygon(polygon,position=>proof.candidatesAt(position)[0]?.name??null,reserved);
  const points=polygon.map((position,index)=>{
    const existing=proof.candidatesAt(position)[0];if(existing)return existing;
    for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++)for(const t of ratios) {
      if(vEq(position,vAdd(vertices[i].position,vScale(vSub(vertices[j].position,vertices[i].position),t))))return proof.divide(vertices[i],vertices[j],t,plainName(labels[index].display));
    }
    throw new SchoolProofError(tr("Новая вершина сечения требует самостоятельного вывода отношения на ребре. Для этих данных он пока не построен; выберите координатно-векторный метод."));
  });
  const axial=kind==='section'?axialPyramidSection(proof,selected,points):null;if(axial)return axial;
  const construction:SolutionStep[]=[];
  let known=[...selected];
  const template=input.scene!.template!;
  if(template.id==='pyramid'&&kind==='section') {
    const apex=vertices[Number(template.params.n)];
    const fromApex=(p:Pt)=>{const d=proof.divisionOf(p);return !d?null:d.a.id===apex.id?{base:d.b,t:d.t}:d.b.id===apex.id?{base:d.a,t:radSub(radFromInt(1),d.t)}:null;};
    const divisions=selected.map(fromApex);
    if(divisions.every(d=>d&&radEq(d.t,divisions[0]!.t))) {
      const t=divisions[0]!.t;
      if(points.every(p=>{const d=fromApex(p);return d&&radEq(d.t,t);})){
        const base=points.map(p=>fromApex(p)!.base),area=polygonByTriangles(proof,base,undefined,BASE);
        const result=radMul(square(t),area.value);
        const step=proof.step(tr("Параллельное сечение пирамиды"),[
          ...points.map(p=>`\\dfrac{${texSegment(apex,p)}}{${texSegment(apex,fromApex(p)!.base)}}=${radToTex(t)}`),
          `S_{${points.map(texPoint).join('')}}=${valueInContextTex(square(t), 'factor')}\\,S_{${texPlane(base)}}`,
          `S_{${points.map(texPoint).join('')}}=${productSubstitutionTex([square(t),area.value])}=${radToTex(result)}`,
        ],tr("На всех боковых рёбрах откладываем одну долю от вершины. По обратной теореме о пропорциональных отрезках стороны сечения параллельны сторонам основания; две пересекающиеся из них задают плоскость, параллельную основанию. Сечение подобно основанию, площади — как квадрат коэффициента подобия."),[{kind:'polygon',points:base.map(p=>p.position),color:'aux'},{kind:'polygon',points:polygon,color:'result',filled:true}]);
        return solution(getTaskSpec('section').title,combineSteps(area.steps,[step]),`S = ${lengthAnswer(rootValue(square(result)))}`,[{kind:'polygon',points:polygon,color:'result',filled:true}]);
      }
    }
  }
  const traceConstructionSteps=geometricTraceConstruction(proof,input,points);
  if(traceConstructionSteps){construction.push(...traceConstructionSteps);known=[...points];}
  else if(parallelPlaneSlot(input,'plane'))throw new SchoolProofError(tr("Не удалось доказать положение всех новых вершин этого сечения школьными теоремами. Выберите координатно-векторный метод."));
  let sectionCenter:Pt|undefined;
  const symmetry=proof.centerOfSymmetry();
  if(symmetry&&given.form==='points'&&radIsZero(vDot(vSub(symmetry.point.position,plane.point),plane.normal))) {
    for(const anchor of known)for(let i=0;i<known.length&&!sectionCenter;i++)for(let j=i+1;j<known.length&&!sectionCenter;j++) {
      if(vEq(anchor.position,symmetry.point.position)||!vParallel(vSub(symmetry.point.position,anchor.position),vSub(known[j].position,known[i].position)))continue;
      const first=homothetyDirection(proof,anchor,symmetry.point),second=homothetyDirection(proof,known[i],known[j]);
      if(!first||!second)continue;
      if(!((first.a.id===second.a.id&&first.b.id===second.b.id)||(first.a.id===second.b.id&&first.b.id===second.a.id)))continue;
      const step=proof.step(tr("Центр фигуры лежит в сечении"),[`${lineRelation(anchor,symmetry.point,known[i],known[j])},\\qquad ${texPoint(symmetry.point)}\\in (${selected.map(texPoint).join('')})`],tr("Две средние линии параллельны одной стороне треугольников. Поэтому прямая через заданную точку к центру параллельна прямой секущей плоскости и целиком лежит в этой плоскости."),[{kind:'point',at:symmetry.point.position,label:displayName(symmetry.point.name),color:'aux'},segmentCue(anchor,symmetry.point)]);
      construction.push(...combineSteps(symmetry.steps,first.steps,second.steps,[step]));sectionCenter=symmetry.point;
    }
    if(sectionCenter)for(const candidate of points.filter(p=>!known.some(q=>q.id===p.id))) {
      const counterpart=known.find(p=>vEq(vMid(p.position,candidate.position),sectionCenter!.position));if(!counterpart)continue;
      const first=proof.divisionOf(candidate),second=proof.divisionOf(counterpart);if(!first||!second)continue;
      const mirrored=(vEq(vMid(first.a.position,second.a.position),sectionCenter.position)&&vEq(vMid(first.b.position,second.b.position),sectionCenter.position)&&radEq(first.t,second.t))||(vEq(vMid(first.a.position,second.b.position),sectionCenter.position)&&vEq(vMid(first.b.position,second.a.position),sectionCenter.position)&&radEq(first.t,radSub(radFromInt(1),second.t)));
      if(!mirrored)continue;
      const step=proof.step(tr("Противоположные вершины сечения"),[`${texSegment(counterpart,sectionCenter)}=${texSegment(sectionCenter,candidate)},\\qquad ${texPoint(candidate)}\\in (${selected.map(texPoint).join('')})`],tr("Центральная симметрия переводит противоположные рёбра фигуры друг в друга и сохраняет доли на них. Плоскость через центр при этой симметрии переходит в себя. Значит, симметричная заданной точка является следующей вершиной сечения."),[segmentCue(counterpart,candidate),{kind:'point',at:candidate.position,label:displayName(candidate.name),color:'result'}]);
      construction.push(step);known.push(candidate);
    }
  }
  // Search every geometric witness before falling back to a metric proof. A theorem
  // about parallel traces cannot prove a new point coplanar: it presupposes that fact.
  const parallelEngine=new ParallelEngine(proof,new Set(points.map(point=>point.id)));
  const cost=(steps:SolutionStep[])=>steps.reduce((total,step)=>total+1+step.lines.length,0);
  for(let pass=0;pass<points.length;pass++) {
    let progressed=false;
    for(const candidate of points.filter(p=>!known.some(q=>q.id===p.id))) {
      const options:{anchor:Pt;u:Pt;v:Pt;collinear:boolean;steps:SolutionStep[]}[]=[],fallback:{anchor:Pt;u:Pt;v:Pt;collinear:boolean}[]=[];
      for(const anchor of known)for(let i=0;i<known.length;i++)for(let j=i+1;j<known.length;j++) {
        const u=known[i],v=known[j];
        if(vEq(anchor.position,candidate.position)||!vParallel(vSub(candidate.position,anchor.position),vSub(v.position,u.position)))continue;
        const collinear=sameLine(anchor,candidate,u,v);
        const shortcut=collinear
          ?proof.lineMembership(candidate,u,v)??proof.lineMembership(candidate,anchor,u)
          :nativeParallel(proof,anchor,candidate,u,v)??parallelEngine.parallel(anchor,candidate,u,v)?.proof.steps??null;
        const option={anchor,u,v,collinear};
        if(shortcut)options.push({...option,steps:shortcut});else fallback.push(option);
      }
      options.sort((a,b)=>cost(a.steps)-cost(b.steps));
      let witness=options[0];
      if(!witness)for(const option of fallback) {
        try {witness={...option,steps:parallelProof(proof,option.anchor,candidate,option.u,option.v,false)};break;}
        catch(error){if(!(error instanceof SchoolProofError))throw error;}
      }
      if(!witness)continue;
      const {anchor,u,v,collinear,steps}=witness;
      const step=proof.step(collinear?tr("Продолжаем след сечения по той же прямой"):tr("Продолжаем сечение по параллельной прямой"),[
        `${lineRelation(anchor,candidate,u,v)},\\qquad ${texPoint(candidate)}\\in (${selected.map(texPoint).join('')})`,
      ],collinear?tr("Через общую точку проходит единственная прямая данного направления. Доказанные сонаправленные отрезки лежат на одной прямой секущей плоскости, поэтому новая точка также лежит в сечении."):tr("Параллельность уже доказана свойствами фигуры и школьными теоремами. Через точку секущей плоскости прямая, параллельная лежащей в ней прямой, также лежит в этой плоскости. Поэтому построенная точка на ребре — следующая вершина сечения."),[segmentCue(u,v,'a'),segmentCue(anchor,candidate,'result'),{kind:'point',at:candidate.position,label:displayName(candidate.name),color:'result'}],{dependsOn:steps.map(step=>step.id)});
      construction.push(...combineSteps(steps,[step]));known.push(candidate);progressed=true;
    }
    if(!progressed)break;
  }
  if(points.some(p=>!known.some(q=>q.id===p.id)))throw new SchoolProofError(tr("Не удалось доказать положение всех новых вершин этого сечения школьными теоремами. Выберите координатно-векторный метод."));
  /*
   * The note says what this section's construction actually did.
   *
   * «Соединяем две найденные точки» opened a solution in which nothing had been found:
   * the plane of a box through B, D and A₁ cuts three faces at three vertices the
   * statement already gave, and the step that closes the contour was the first step of
   * the whole argument. A sentence naming steps that do not exist is worse than none —
   * the class looks back for them.
   */
  const trace=proof.step(tr("Замыкаем многоугольник сечения"),[`(${selected.map(texPoint).join('')})\\cap\\mathcal P=${points.map(texPoint).join('')}`],
    construction.length>0
      ?tr("На каждой пересекаемой грани соединяем две найденные точки. Все стороны лежат и на поверхности, и в секущей плоскости. Для выпуклого многогранника их замкнутый контур является всем сечением.")
      :tr("Все вершины сечения заданы условием: строить нечего. На каждой пересекаемой грани соединяем две из них — сторона лежит и на поверхности, и в секущей плоскости. Для выпуклого многогранника их замкнутый контур является всем сечением."),
    [{kind:'polygon',points:polygon,color:'result',filled:true}]);
  if(kind==='section-kind') {
    const classified=syntheticSectionKind(proof,points,input);
    return {...solution(getTaskSpec(kind).title,combineSteps(construction,traceConstructionSteps?[]:[trace],classified.steps),classified.answerTex,classified.cues),answerText:classified.answerText};
  }
  const area=polygonByTriangles(proof,points,sectionCenter);
  return solution(getTaskSpec('section').title,combineSteps(construction,traceConstructionSteps?[]:[trace],area.steps),`S = ${lengthAnswer(rootValue(square(area.value)))}`,area.cues);
}

/* ─────────────── volume and total surface of the figure itself ─────────────── */

/**
 * The figure read as a prism or as a pyramid, with its base already chosen.
 *
 * Reading the figure is part of the argument, not a precondition the solver may assume:
 * the document stores vertices, and «this is a prism» is a claim about them that the
 * steps have to make. `SchoolProof` has already certified that the vertices are exactly
 * the template's, so what the recognition rests on is the figure's own definition — two
 * equal parallel bases joined by equal parallel lateral edges, or a face and one vertex
 * off its plane — and never the coordinates of the moment. A figure whose vertices were
 * moved by hand never reaches here: the proof refuses it at construction, so an oblique
 * prism can never be answered with its lateral edge in place of its height.
 *
 * Which face is the base is decided here too, once and deterministically. A box has three
 * candidate pairs and a teacher says out loud which one the lesson takes; the camera never
 * enters into it.
 *
 * A total surface does not come through here. It needs the faces and the equalities the
 * figure proves between them, not a base and an apex, and `readSolidFaces` is its
 * narrower entry. A regular octahedron uses its eight equal faces here and a separate
 * decomposition into two square pyramids for volume.
 *
 * `purpose` is why the figure is being read, and it decides which premises the recognition
 * is allowed to bring with it. A prism's equal parallel lateral edges are its definition
 * and its height at once, so they belong to both arguments. A regular pyramid's equal
 * lateral edges are neither: the height is perpendicular to the base through its centre by
 * the figure's own definition, not because the edges are equal. That equality earns its
 * place only where the equal lateral faces rest on it, so it travels with the face groups
 * rather than opening a volume that never uses it.
 */
interface FaceGroup {
  /** Faces the figure's own premises prove equal. The first of them is the one measured. */
  members: Pt[][];
  /** Why they are equal, in the words the step will use. */
  reason: string;
}
/**
 * Everything a total surface needs from the figure: its faces, grouped by the equalities
 * the figure's own definition proves, and the premise each grouping rests on.
 *
 * A sum of face areas needs neither two parallel bases nor a vertex off a plane, so this
 * is deliberately less than a prism or a pyramid reading. The regular octahedron has no
 * such reading and eight equal equilateral faces. Its volume uses a separate
 * decomposition into two equal square pyramids.
 */
interface SolidFaces {
  groups: FaceGroup[];
  steps: SolutionStep[];
  /** A premise the equal-face claim rests on, shown in that step rather than before it. */
  equalFaces: { lines: string[]; steps: SolutionStep[] };
}
/** What the volume formulas additionally need: the reading as a prism or as a pyramid. */
interface SolidReading extends SolidFaces {
  kind: 'prism' | 'pyramid';
  base: Pt[];
  /** The second base of a prism, vertex for corresponding vertex. A pyramid has none. */
  top: Pt[] | null;
  /** The vertex the height is dropped from: a pyramid's apex, a prism's opposite corner. */
  apex: Pt;
}

// A polygon is written in the order the task names it when it names it (`SchoolProof.written`); `lastProof` is the solution in progress.
const polygonName=(points:Pt[]):string=>abbreviatedName((lastProof?.written(points)??points).map(texPoint));
const texPlane=(points:Pt[]):string=>(lastProof?.written(points)??points).map(texPoint).join('');
const polygonPlain=(points:Pt[]):string=>(lastProof?.written(points)??points).map(p=>displayName(p.name)).join('');
const polygonCue=(points:Pt[],color:Cue['color']='a'):Cue=>({kind:'polygon',points:points.map(p=>p.position),color});
const faceCount=(shape:SolidFaces):number=>shape.groups.reduce((count,group)=>count+group.members.length,0);

function readSolid(proof:SchoolProof,purpose:'volume'|'surface'):SolidReading {
  const v=proof.vertices as Pt[];
  const box=proof.templateId==='cube'||proof.templateId==='box',cube=proof.templateId==='cube';
  if(box||proof.templateId==='prism') {
    const n=box?4:v.length/2;
    const base=v.slice(0,n),top=v.slice(n);
    const edges=base.map((p,i)=>texSegment(p,top[i]));
    const lateral=proof.length(base[0],top[0]);
    const recognition=proof.step(tr("Фигура — призма"),[
      `(${polygonName(base)})\\parallel (${polygonName(top)})`,
      relationChain(edges,'\\parallel '),
      `${relationChain(edges,'=')}=${rootValue(lateral.sq).tex}`,
    ],tr("{{0}}, а соответственные вершины соединены равными параллельными боковыми рёбрами: по определению это призма. За основание берём {{1}}{{2}}.", [box?tr("Противоположные грани прямоугольного параллелепипеда равны и лежат в параллельных плоскостях"):tr("Основания правильной призмы — равные правильные многоугольники в параллельных плоскостях"), polygonPlain(base), box?cube?tr("; у куба все грани — равные квадраты, поэтому годится любая пара противоположных граней"):tr("; у прямоугольного параллелепипеда три пары противоположных граней, и любая из них годится за основания"):'']),
      [polygonCue(base,'a'),polygonCue(top,'b'),...base.map((p,i)=>segmentCue(p,top[i]))]);
    const faces=(indices:number[][]):Pt[][]=>indices.map(face=>face.map(i=>v[i]));
    const groups:FaceGroup[]=cube
      ?[{members:faces([[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]),
        reason:tr("Все шесть граней куба — квадраты со стороной, равной ребру, поэтому они равны.")}]
      :box
        ?[{members:faces([[0,1,2,3],[4,5,6,7]]),reason:tr("Основания — равные прямоугольники.")},
          {members:faces([[0,1,5,4],[3,2,6,7]]),reason:tr("Противоположные боковые грани прямоугольного параллелепипеда равны.")},
          {members:faces([[1,2,6,5],[0,3,7,4]]),reason:tr("Вторая пара противоположных боковых граней равна по той же причине.")}]
        :[{members:[base,top],reason:tr("Основания призмы равны.")},
          {members:base.map((p,i)=>[p,base[(i+1)%n],top[(i+1)%n],top[i]]),
            reason:tr("Боковые грани прямой призмы — прямоугольники со стороной основания и боковым ребром; у правильной призмы все стороны основания равны, поэтому эти прямоугольники равны.")}];
    return {kind:'prism',base,top,apex:top[0],groups,steps:combineSteps(lateral.steps,[recognition]),equalFaces:{lines:[],steps:[]}};
  }
  if(proof.templateId==='pyramid'||proof.templateId==='tetrahedron') {
    const tetrahedron=proof.templateId==='tetrahedron';
    const n=tetrahedron?3:v.length-1;
    const base=v.slice(0,n),apex=v[n];
    const recognition=proof.step(tr("Фигура — пирамида"),[
      `${texPoint(apex)}\\notin (${polygonName(base)})`,
    ],tr("Вершины {{0}} лежат в одной плоскости, а вершина {{1}} ей не принадлежит: фигура — пирамида с основанием {{2}} и вершиной {{3}}.{{4}}", [polygonPlain(base), displayName(apex.name), polygonPlain(base), displayName(apex.name), tetrahedron?tr(" Все четыре грани правильного тетраэдра — равные равносторонние треугольники, поэтому за основание годится любая из них."):'']),
      [polygonCue(base,'a'),{kind:'point',at:apex.position,label:displayName(apex.name),color:'b'},...base.map(p=>segmentCue(apex,p))]);
    // The equal lateral edges belong to the equal-face claim, not to the recognition: the
    // height of a regular pyramid does not rest on them, so a volume never has to see them.
    const lateral=purpose==='surface'&&!tetrahedron?proof.length(apex,base[0]):null;
    const groups:FaceGroup[]=tetrahedron
      ?[{members:[[0,1,2],[0,1,3],[1,2,3],[2,0,3]].map(face=>face.map(i=>v[i])),
        reason:tr("Все четыре грани правильного тетраэдра — равносторонние треугольники с тем же ребром, поэтому они равны.")}]
      :[{members:[base],reason:''},
        {members:base.map((p,i)=>[p,base[(i+1)%n],apex]),
          reason:tr("Боковые грани правильной пирамиды — треугольники, стороны которых равны боковым рёбрам и сторонам основания, поэтому все они равны по трём сторонам.")}];
    return {kind:'pyramid',base,top:null,apex,groups,steps:[recognition],
      equalFaces:lateral?{lines:[`${relationChain(base.map(p=>texSegment(apex,p)),'=')}=${rootValue(lateral.sq).tex}`],steps:lateral.steps}:{lines:[],steps:[]}};
  }
  // Callers handle octahedra separately: this reader requires a prism or pyramid.
  throw new SchoolProofError(tr("Не удалось распознать фигуру как призму или пирамиду для школьной формулы объёма. Выберите координатно-векторный метод."));
}

/**
 * The eight faces of a regular octahedron, and the premise that makes them equal.
 *
 * `SchoolProof` has certified that the vertices are exactly the template's, so the twelve
 * equal edges are the figure's own definition: every face is an equilateral triangle on
 * that edge, and all eight are equal by three sides. Nothing here reads the figure as a
 * prism or as a pyramid, because a sum of face areas never needed that reading.
 */
function readOctahedron(proof:SchoolProof):SolidFaces {
  const v=proof.vertices as Pt[];
  // 0..3 are the equatorial square; 4 and 5 are the two opposite vertices.
  const faces=[[0,1,4],[1,2,4],[2,3,4],[3,0,4],[0,1,5],[1,2,5],[2,3,5],[3,0,5]].map(face=>face.map(i=>v[i]));
  const rim=[0,1,2,3].map(i=>texSegment(v[i],v[(i+1)%4]));
  const spokes=[4,5].flatMap(apex=>[0,1,2,3].map(i=>texSegment(v[i],v[apex])));
  const edge=proof.length(v[0],v[1]);
  return {
    groups:[{members:faces,reason:tr("Все двенадцать рёбер правильного октаэдра равны, поэтому его восемь граней — равносторонние треугольники с тем же ребром и равны по трём сторонам.")}],
    steps:[],
    equalFaces:{lines:[`${relationChain([...rim,...spokes],'=')}=${rootValue(edge.sq).tex}`],steps:edge.steps},
  };
}

/** The faces a total surface sums, from whichever reading the figure supports. */
function readSolidFaces(proof:SchoolProof):SolidFaces {
  return proof.templateId==='octahedron'?readOctahedron(proof):readSolid(proof,'surface');
}

/** One face's area, by the same school machinery a section's area uses. */
function faceArea(proof:SchoolProof,points:Pt[],subject:AreaSubject):{sq:Rad;value:Rad|null;steps:SolutionStep[];cues:Cue[]} {
  const area=points.length===3?triangleArea(proof,points):null;
  const polygon=area?null:polygonByTriangles(proof,points,undefined,subject);
  const sq=area?area.sq:radMul(polygon!.value,polygon!.value);
  // Coordinates certify a school derivation here as everywhere; they never replace it.
  if(!radEq(polygonArea(points.map(p=>p.position)).underRoot,sq))throw new SchoolProofError(tr("Школьный вывод площади грани не подтвердился в точной модели."));
  return {sq,value:radSqrt(sq),steps:(area??polygon!).steps,cues:(area??polygon!).cues};
}

/** No school number may disagree with the exact model the other method reads (D-069). */
function certifySolid(input:SolveInput,faces:number,volume:Rad|null,terms:RootSumTerm[]|null):void {
  const hull=input.faces;
  if(!hull||hull.length===0)return;
  if(hull.length!==faces)throw new SchoolProofError(tr("Число граней фигуры не совпадает с числом граней призмы или пирамиды. Выберите координатно-векторный метод."));
  const measures=measuresOfPolyhedron(hull);
  if(!measures)return;
  if(volume&&!radEq(volume,measures.volume))throw new SchoolProofError(tr("Школьный вывод объёма не совпал с точной моделью."));
  if(terms&&!(terms.length===measures.surfaceTerms.length&&terms.every(term=>measures.surfaceTerms.some(
    other=>ratCmp(term.coefficient,other.coefficient)===0&&radEq(term.radicand,other.radicand)))))
    throw new SchoolProofError(tr("Школьный вывод площади полной поверхности не совпал с точной моделью."));
}

function solidVolumeSolution(proof:SchoolProof,input:SolveInput):Solution {
  if(proof.templateId==='octahedron')return octahedronVolumeSolution(proof,input);
  const shape=readSolid(proof,'volume');
  const base=faceArea(proof,shape.base,BASE);
  if(!base.value)throw new SchoolProofError(tr("Площадь основания не выражается в поддерживаемых точных числах, поэтому формулу V = S·h здесь не записать. Выберите координатно-векторный метод."));
  const height=projection(proof,shape.apex,shape.base.slice(0,3));
  const exact=radSqrt(height.height.sq);
  if(!exact||radIsZero(height.height.sq))throw new SchoolProofError(tr("Высота фигуры не выражается в поддерживаемых точных числах, поэтому формулу объёма здесь не записать. Выберите координатно-векторный метод."));
  const prism=shape.kind==='prism';
  const value=prism?radMul(base.value,exact):radMulRat(radMul(base.value,exact),rat(1n,3n));
  certifySolid(input,faceCount(shape),value,null);
  const name=polygonName(shape.base),segment=texSegment(shape.apex,height.point);
  const cues:Cue[]=[polygonCue(shape.base,'a'),segmentCue(shape.apex,height.point,'result')];
  const heightStep=prism?[proof.step(tr("Высота призмы"),[
    `(${polygonName(shape.top!)})\\parallel (${name})`,
    `h=${segment}=${rootValue(height.height.sq).tex}`,
  ],tr("Высота призмы — расстояние между плоскостями её оснований. Доказанный перпендикуляр опущен из вершины {{0}} второго основания на плоскость первого, поэтому его длина и есть это расстояние. У наклонной призмы боковое ребро высотой не было бы; здесь перпендикулярность доказана, а не взята с чертежа.", [displayName(shape.apex.name)]),cues)]:[];
  const step=proof.step(prism?tr("Объём призмы"):tr("Объём пирамиды"),[
    `V=${prism?'':'\\dfrac13\\,'}S_{${name}}\\cdot ${segment}`,
    `V=${prism?'':'\\dfrac13\\cdot '}${valueInContextTex(exactValue(base.value),'factor')}\\cdot ${valueInContextTex(rootValue(height.height.sq),'factor')}=${radToTex(value)}`,
  ],prism?tr("Объём призмы равен произведению площади основания на высоту."):tr("Объём пирамиды равен трети произведения площади основания на высоту."),cues);
  return solution(tr("Объём многогранника {{0}}", [polygonPlain(proof.vertices as Pt[])]),
    combineSteps(shape.steps,base.steps,height.steps,heightStep,[step]),`V = ${lengthAnswer(exactValue(value))}`,cues);
}

function solidSurfaceSolution(proof:SchoolProof,input:SolveInput):Solution {
  const shape=readSolidFaces(proof);
  const measured=shape.groups.map(group=>({group,area:faceArea(proof,proof.displayCycle(group.members[0]),FACE)}));
  for(const {group,area} of measured)for(const face of group.members.slice(1)) {
    if(!radEq(polygonArea(face.map(p=>p.position)).underRoot,area.sq))throw new SchoolProofError(tr("Грани, равные по свойствам фигуры, разошлись по площади в точной модели."));
  }
  const terms:RootSumTerm[]=measured.map(({group,area})=>({coefficient:rat(BigInt(group.members.length)),radicand:area.sq}));
  const total=rootSumValue(terms);
  certifySolid(input,faceCount(shape),null,terms);
  const cues:Cue[]=shape.groups.flatMap(group=>group.members.map(face=>polygonCue(face,'result')));
  // A face is named the way the coordinate argument and the object inspector name it, so
  // the teacher comparing the two explanations of one task sees one name per face.
  const faceName=(face:Pt[]):string=>polygonName(proof.displayCycle(face));
  const named=measured.map(({group})=>(group.members.length===1?'':String(group.members.length))+`S_{${faceName(group.members[0])}}`);
  const equalities=measured.filter(({group})=>group.members.length>1)
    .map(({group})=>relationChain(group.members.map(face=>`S_{${faceName(face)}}`),'='));
  /*
   * The step that tells the kinds of face apart draws them apart.
   *
   * Painting all fourteen faces of a prism one colour under two symbols said nothing
   * about which symbol meant which face. Faces of one area share a colour — they are one
   * line of the step — and the face a line is written for carries the name it is written
   * under. The total keeps the whole surface in the answer's colour: there the figure is
   * the answer.
   */
  const groupedCues:Cue[]=measured.flatMap(({group},index)=>group.members.map((face,at):Cue=>({
    kind:'polygon',points:face.map(p=>p.position),color:index%2===0?'a':'b',
    ...(at===0?{label:polygonPlain(proof.displayCycle(face))}:{}),
  })));
  const equal=proof.step(tr("Равные грани"),[...shape.equalFaces.lines,...equalities],
    tr("Полная поверхность многогранника — сумма площадей всех его граней. {{0}} Поэтому достаточно найти площадь одной грани каждого вида.", [measured.map(({group})=>group.reason).filter(Boolean).join(' ')]),groupedCues);
  const step=proof.step(tr("Полная поверхность"),[
    ...sumLines('S',named,null),
    ...sumOfPieces('S',measured.flatMap(({group,area})=>group.members.map(()=>rootValue(area.sq))),total.tex),
  ],tr("Складываем площади всех граней; равные грани собраны в кратные."),cues);
  return solution(tr("Площадь полной поверхности многогранника {{0}}", [polygonPlain(proof.vertices as Pt[])]),
    combineSteps(shape.steps,shape.equalFaces.steps,[equal],...measured.map(({area})=>area.steps),[step]),`S = ${lengthAnswer(total)}`,cues);
}

function solution(question:string,steps:SolutionStep[],answerTex:string,cues:Cue[]):Solution {
  return {question,steps,answerTex,cues,warnings:[]};
}

/**
 * `6V = a·b·d·sinφ` derived in steps the class can follow, not asserted in one sentence.
 *
 * The second line has already been carried to the first vertex, so `AK ∥ CD` and `AK = CD`.
 * That makes `AKDC` a parallelogram, hence `KD ∥ AC`: the apexes `K` and `D` stand at one
 * height over the base `ABC`, and the tetrahedron `ABCK` carries the volume found from a
 * base of the figure — nothing here uses the distance being sought. Read from the other
 * base `ABK`, the plane through the first line parallel to the second, that same volume has
 * the sought distance as its height, and the base area is `½·AB·CD·sinφ`. Dividing closes
 * the identity instead of opening with it.
 *
 * Each claim gets its own step, its own drawing and the foot `P` of the perpendicular gets
 * a name: the parallelepiped the old single sentence described was never on the figure, and
 * the triangle it named as the common base was in no step of the solution.
 */
function skewVolumeSteps(proof:SchoolProof,line1:[Pt,Pt],line2:[Pt,Pt],translated:Pt,volumeSq:Rad,sinSq:Rad,abSq:Rad,cdSq:Rad,squared:Rad):{steps:SolutionStep[];cues:Cue[]} {
  const [a,b]=line1,[c,d]=line2;
  const base=[a,b,c],face=[a,b,translated],plane=planeOf(face);
  const perpendicular=footOnPlane(c.position,plane);
  if(!perpendicular)throw new SchoolProofError(tr("Перпендикуляр к построенной плоскости не определён."));
  const foot=proof.addPoint(perpendicular,'P');
  certifyPerpendicular(c,foot,plane);
  const baseTex=texPlane(base),faceTex=face.map(texPoint).join('');
  const basePlain=polygonPlain(base),facePlain=polygonPlain(face);
  const height:Cue[]=[{kind:'segment',from:c.position,to:foot.position,color:'result',label:'d'},{kind:'point',at:foot.position,label:displayName(foot.name),color:'aux'}];
  const sine=rootValue(sinSq),area=rootValue(radMulRat(radMul(radMul(abSq,cdSq),sinSq),rat(1n,4n)));
  const perpendicularLines=radIsZero(radSub(sinSq,radFromInt(1)));
  const equalVolumes=proof.step(tr("Равные объёмы с общим основанием {{0}}", [basePlain]),[
    `${texSegment(translated,d)}\\parallel ${texSegment(a,c)},\\qquad ${texSegment(translated,d)}\\parallel (${baseTex})`,
    `V_{${[...base,translated].map(texPoint).join('')}}=V=${rootValue(volumeSq).tex}`,
  ],tr("{{0}} — параллелограмм: {{1}} и {{2}} равны и параллельны по построению. Значит, {{3}} ∥ {{4}}, а эта прямая лежит в плоскости {{5}}: точки {{6}} и {{7}} равноудалены от неё. Тетраэдры с общим основанием {{8}} и равными высотами равны по объёму.", [[a,translated,d,c].map(p=>displayName(p.name)).join(''), segmentTitle(a,translated), segmentTitle(c,d), segmentTitle(translated,d), segmentTitle(a,c), basePlain, displayName(translated.name), displayName(d.name), basePlain]),
    [polygonCue(base,'a'),segmentCue(a,c),segmentCue(c,d,'b'),segmentCue(a,translated,'b'),segmentCue(translated,d,'result')]);
  const parallelPlane=proof.step(tr("Вторая прямая параллельна плоскости {{0}}", [facePlain]),[
    `${texSegment(a,translated)}\\parallel ${texSegment(c,d)},\\qquad ${texSegment(c,d)}\\parallel (${faceTex})`,
    `${texSegment(c,foot)}\\perp (${faceTex}),\\qquad ${texSegment(c,foot)}=d`,
  ],tr("Плоскость {{0}} проходит через первую прямую и содержит {{1}} ∥ {{2}}, поэтому вторая прямая параллельна плоскости и все её точки равноудалены от неё. Общий перпендикуляр исходных прямых перпендикулярен {{3}} и {{4}}, то есть всей плоскости, и равен {{5}}.", [facePlain, segmentTitle(a,translated), segmentTitle(c,d), segmentTitle(a,b), segmentTitle(a,translated), segmentTitle(c,foot)]),
    [planeCue(face),segmentCue(a,b,'a'),segmentCue(c,d,'b'),segmentCue(a,translated,'b'),...height]);
  const faceArea=proof.step(tr("Площадь треугольника {{0}} по синусу угла", [facePlain]),[
    ...(perpendicularLines?['\\sin\\varphi=\\sin 90^\\circ=1']:[`\\sin^{2}\\varphi=1-\\cos^{2}\\varphi=${radToTex(sinSq)}`,`\\sin\\varphi=${sine.tex}`]),
    `S_{${faceTex}}=\\dfrac12\\,${texSegment(a,b)}\\cdot ${texSegment(a,translated)}\\sin\\varphi`,
    `S_{${faceTex}}=\\dfrac12\\cdot ${valueInContextTex(rootValue(abSq),'factor')}\\cdot ${valueInContextTex(rootValue(cdSq),'factor')}${perpendicularLines?'':`\\cdot ${valueInContextTex(sine,'factor')}`}=${area.tex}`,
  ],tr("Площадь треугольника равна половине произведения двух сторон на синус угла между ними. Стороны {{0}} и {{1}} уже найдены, причём {{2}}={{3}} по построению, а φ — угол между исходными прямыми.", [segmentTitle(a,b), segmentTitle(a,translated), segmentTitle(a,translated), segmentTitle(c,d)]),
    [polygonCue(face,'result'),segmentCue(a,b,'a'),segmentCue(a,translated,'b'),segmentCue(c,d,'b'),{kind:'angle',at:a.position,toward1:b.position,toward2:translated.position,color:'result',label:'φ'}]);
  const conclusion=proof.step(tr("Тот же объём с основанием {{0}}", [facePlain]),[
    `V=\\dfrac13 S_{${faceTex}}\\,d,\\qquad d=\\dfrac{3V}{S_{${faceTex}}}`,
    // Through the shared generator, so a volume or an area that is itself a fraction is
    // divided with a colon rather than stacked into a third storey.
    `d=${ratioSubstitutionTex([radFromInt(3),rootValue(volumeSq)],area)}=${rootValue(squared).tex}`,
    `6V=${texSegment(a,b)}\\cdot ${texSegment(c,d)}\\cdot d\\sin\\varphi`,
  ],tr("Объём тетраэдра не зависит от выбора основания. Тот же тетраэдр читаем от основания {{0}}: высота к нему — искомое расстояние, а объём найден выше независимо от него. Подстановка площади даёт привычное тождество метода объёмов.", [facePlain]),
    [polygonCue(face,'a'),segmentCue(c,d,'b'),...height]);
  return {steps:[equalVolumes,parallelPlane,faceArea,conclusion],
    cues:[planeCue(face),segmentCue(a,b,'a'),segmentCue(c,d,'b'),segmentCue(a,translated,'b'),...height]};
}

/**
 * The proof the last attempt built.
 *
 * `closeNameGaps` needs the names the proof handed out and the ones the scene already
 * owned, and the argument itself is assembled through two dozen return points — carrying
 * a pair back through every one of them would say nothing about the mathematics. The
 * caller reads it immediately after the call that set it.
 */
let lastProof: SchoolProof | null = null;
function schoolSolution(kind:TaskKind,input:SolveInput,method:Exclude<SolutionMethod,'coordinate'>,allCandidates=false):Solution {
  if(kind==='plane-equation')throw new SchoolProofError(tr("Уравнение плоскости записывается в системе координат. Для этой задачи выберите координатно-векторный метод."));
  if(kind==='construct-section'||kind==='construct-parallel-sections'||kind==='construct-parallel-line'||kind==='construct-projection')throw new SchoolProofError(tr("Геометрический метод не решает задачи на построение: он находит длины и углы. ")+otherMethodsSentence(kind,'synthetic'));
  /*
   * A polyhedron on chosen points is argued on the figure its points are built on
   * (`pointBodySchool.ts`): the hull is stated, the edges are segments, parts and midlines of
   * the figure. The figure's own kind is its definition, and the volume argument answers two
   * kinds of distance only; both are refused before anything is built.
   */
  if(kind==='polyhedron-kind'||kind==='solid-volume'||kind==='solid-surface-area') {
    const target=input.targets?.[kind];
    const onPoints=target!==undefined&&isPolyhedronId(target);
    if(kind==='polyhedron-kind'&&(method==='volume'||!onPoints))throw new SchoolProofError((method==='volume'?tr("Метод объёмов"):tr("Геометрический метод"))+(method==='volume'?tr(" не определяет вид многогранника: его находят по координатам вершин. "):tr(" определяет вид многогранника на выбранных точках, а вид самой фигуры задан её построением. "))+otherMethodsSentence(kind,method));
    if(onPoints&&method==='volume')throw new SchoolProofError(tr("Этот метод не находит объём и площадь многогранника на выбранных точках: их считают по координатам вершин. Выберите координатно-векторный метод."));
    if(onPoints)return pointBodySolution(kind,input,target);
  }
  /*
   * A round body wears the same task kind and is answered by its own formula: there is
   * nothing for a school proof to add, and saying so is not the polyhedron's limit (D-069).
   *
   * The gate covers every kind `usesBodyFormulas` names, section included, and stands
   * before `SchoolProof`. The proof's own constructor would otherwise refuse a cylinder
   * for having no cube, box, prism, pyramid, tetrahedron or octahedron in it — a figure
   * the statement never mentioned — and the accurate refusal written inside
   * `sectionSolution` would never be reached.
   */
  if(usesBodyFormulas(kind,input.targets?.[kind]??FIGURE_TARGET))
    throw new SchoolProofError(kind==='section'
      ?tr("Площадь сечения круглого тела находится по формулам самого тела: школьное построение сечения здесь поддерживает только многогранники. Выберите доступный метод в списке.")
      :tr("Для круглого тела используется его формула объёма или площади поверхности. Выберите доступный метод в списке."));
  if(method==='volume'&&!KIND_METHODS[kind].includes('volume'))throw new SchoolProofError(tr("Метод объёмов здесь предназначен для расстояния до плоскости и между скрещивающимися прямыми: один объём связывает известную и искомую высоты. ")+(hasOriginalRefusals(kind)&&!KIND_METHODS[kind].includes('traces')&&!offersOnlyAnswering()?tr("Для этой задачи выберите геометрический или координатно-векторный метод."):otherMethodsSentence(kind,'volume')));
  // This bounded family proof supplies no regular-polygon facts to other tasks.
  if(method==='synthetic'&&(kind==='solid-volume'||kind==='solid-surface-area')&&input.scene?.template?.id==='trapezoid-prism') {
    lastProof=null;
    return trapezoidPrismSchoolSolution(kind,input);
  }
  /*
   * The synthetic section argument proves each new corner coplanar with three given points
   * by ratios on edges; a premise «α ∥ SC» needs the line–plane criterion and another corner
   * derivation (D-091). The trace method is the school construction of such a section, and
   * the area it adds the other two methods already give.
   */
  if(kind==='section'&&parallelPlaneSlot(input,'plane'))throw new SchoolProofError(tr("Геометрический метод строит сечение по трём точкам. Для плоскости, заданной параллельностью, выберите метод следов или координатно-векторный."));
  /*
   * The stage-4 bodies have no school argument in general (D-091); three bounded similarity
   * patterns are answered on them (`similarityBodySchool.ts`), the rest keeps its refusal.
   */
  if((kind==='triangle-area'||kind==='tetrahedron-volume')&&input.scene?.template&&(GENERAL_PROOF_TEMPLATES as readonly string[]).includes(input.scene.template.id)) {
    const built=similarityBodySolution(kind,input);
    lastProof=built.proof;
    return built.solution;
  }
  const proof=new SchoolProof(input.scene,input.allPoints,allCandidates?undefined:new Set(Object.values(input.slots).flat().map(p=>p.id)),input.planeNames);
  lastProof=proof;
  const s=input.slots;
  if(kind==='segment-plane-ratio'||kind==='segment-plane-length')return solveSegmentPlaneSchool(kind,proof,input);
  if(isParallelClaimKind(kind))return claimProof(kind,proof,input).solution;
  if(kind==='lines-position')return linesPositionSolution(proof,input);
  if(kind==='prove-segments-concurrent')return concurrencySolution(proof,input);
  if(kind==='solid-volume')return solidVolumeSolution(proof,input);
  if(kind==='solid-surface-area')return solidSurfaceSolution(proof,input);
  if(kind==='angle-lines') {
    const result=lineAngle(proof,s.l1,s.l2);
    return solution(getTaskSpec(kind).title,result.steps,result.answer,result.cues);
  }
  if(kind==='segment-length') {
    const [a,b]=s.segment,fact=proof.length(a,b),cues=[segmentCue(a,b,'result')];
    const conclusion=proof.step(tr("Длина отрезка {{0}}", [segmentTitle(a,b)]),[`${texSegment(a,b)}=${rootValue(fact.sq).tex}`],tr("Длина отрезка найдена из условия и доказанных выше равенств и подобий."),cues);
    return solution(getTaskSpec(kind).title,combineSteps(fact.steps,[conclusion]),`${texSegment(a,b)} = ${lengthAnswer(rootValue(fact.sq))}`,cues);
  }
  if(kind==='segment-ratio') {
    const [p,q]=s.s1,[c,m]=s.s2;
    let one:ReturnType<typeof proof.length>,two:ReturnType<typeof proof.length>;
    try{one=proof.length(p,q);two=proof.length(c,m);}
    catch(error){
      // A ratio over a point a construction built has no length the figure gives: the textbook argues it in a plane.
      if(!(error instanceof SchoolProofError))throw error;
      let meeting:MeetingRatio;
      try{meeting=meetingRatio(proof,input,[p,q],[c,m]);}
      catch(refusal){
        if(!(refusal instanceof SchoolProofError))throw refusal;
        // Two parallel segments on lines a construction built: the textbook projects one onto the other's face (§8 пр. 5).
        const projected=projectionRatio(proof,input,[p,q],[c,m]);
        if(projected)return projected;
        throw error;
      }
      const value:ExactOrApprox={exact:meeting.value,tex:radToTex(meeting.value),approx:radToNumber(meeting.value)};
      return solution(getTaskSpec(kind).title,meeting.steps,ratioAnswerTex(texSegment(p,q),texSegment(c,m),value),meeting.cues);
    }
    const value=divideRoots(rootValue(one.sq),rootValue(two.sq)),cues=[segmentCue(p,q,'a'),segmentCue(c,m,'b')];
    const conclusion=proof.step(tr("Отношение длин"),[`\\dfrac{${texSegment(p,q)}}{${texSegment(c,m)}}=\\dfrac{${rootValue(one.sq).tex}}{${rootValue(two.sq).tex}}=${value.tex}`],tr("Обе длины найдены школьными теоремами; отношение — их частное."),cues);
    return solution(getTaskSpec(kind).title,combineSteps(one.steps,two.steps,[conclusion]),ratioAnswerTex(texSegment(p,q),texSegment(c,m),value),cues);
  }
  if(kind==='triangle-area') {
    const result=triangleArea(proof,s.tri);
    return solution(getTaskSpec(kind).title,result.steps,`S = ${lengthAnswer(rootValue(result.sq))}`,result.cues);
  }
  if(kind==='tetrahedron-volume') {
    const result=volume(proof,s.tetra);
    return solution(getTaskSpec(kind).title,result.steps,`V = ${lengthAnswer(rootValue(result.sq))}`,result.cues);
  }
  if(kind==='distance-point-line') {
    const result=threePerpendicularDistance(proof,s.point[0],s.line[0],s.line[1])??proof.footLine(s.point[0],s.line[0],s.line[1]);
    const cues=[segmentCue(s.line[0],s.line[1],'b'),segmentCue(s.point[0],result.foot,'result')];
    const conclusion=proof.step(tr("Расстояние до прямой"),[`d=${texSegment(s.point[0],result.foot)}=${rootValue(result.height.sq).tex}`],tr("Расстояние от точки до прямой равно длине перпендикуляра, включая случай, когда его основание лежит на продолжении выбранного отрезка."),cues);
    return solution(getTaskSpec(kind).title,combineSteps(result.steps,[conclusion]),`d = ${lengthAnswer(rootValue(result.height.sq))}`,cues);
  }
  if(kind==='distance-point-plane') {
    const point=s.point[0],base=s.plane;
    if(method==='volume') {
      const v=volume(proof,[point,...base],base),area=triangleArea(proof,base);
      const squared=radDiv(radMul(radFromInt(9),v.sq),area.sq);
      if(!squared)throw new SchoolProofError(tr("Площадь основания равна нулю или деление не представимо точно."));
      /*
       * The volume has to be independent of the height it is then divided back into (D-091).
       * Choosing another base of the tetrahedron is what usually makes it so — but in a
       * regular tetrahedron every face is at the same distance from the opposite vertex, so
       * «another base» measures the very thing being asked for: the answer appears three
       * steps early, and the volume, having been built out of it, adds nothing to the proof.
       * The method says so by name instead of printing the same number by a longer route.
       * A zero distance is excluded: the point is in the plane, both heights are zero
       * because the figure is flat there, and showing that is the whole of what the
       * method has to say — it is not an answer restated.
       */
      const independent=v.supportingHeightSq&&!radIsZero(squared)&&radEq(v.supportingHeightSq,squared)
        ?(v.others??[]).find(candidate=>candidate.supportingHeightSq&&!radEq(candidate.supportingHeightSq,squared))
        :v;
      if(!independent)throw new SchoolProofError(tr("Высота, на которой держится объём, равна искомому расстоянию: ответ стоял бы в решении раньше, чем метод его выводит, и независимости, ради которой берут другое основание, здесь нет. Выберите геометрический метод."));
      const foot=footOnPlane(point.position,planeOf(base));
      const cues:Cue[]=[planeCue(base),...(foot?[{kind:'segment' as const,from:point.position,to:foot,color:'result' as const,label:'d'}]:[])];
      const step=proof.step(tr("Тот же объём с основанием {{0}}", [polygonPlain(base)]),[
        `V=\\dfrac13 S_{${texPlane(base)}}\\,d,\\qquad d=\\dfrac{3V}{S_{${texPlane(base)}}}`,
        `d=${ratioSubstitutionTex([radFromInt(3),rootValue(v.sq)],rootValue(area.sq))}=${rootValue(squared).tex}`,
      ],tr("Объём одного и того же тетраэдра не зависит от выбора основания. Теперь берём основание в заданной плоскости и выражаем искомую высоту."),cues);
      const strategy=proof.step(tr("Идея метода объёмов"),[`V=V_{${[point,...base].map(texPoint).join('')}},\\qquad d=\\dfrac{3V}{S_{${texPlane(base)}}}`],tr("Сначала найдём объём тетраэдра {{0}}, используя другое основание и известную высоту. Затем возьмём основание {{1}} в заданной плоскости: высота к нему равна искомому расстоянию.",[[point,...base].map(p=>displayName(p.name)).join(''),polygonPlain(base)]),[polygonCue(base,'a'),...base.map(vertex=>segmentCue(point,vertex,'b'))]);
      return solution(getTaskSpec(kind).title,combineSteps([strategy],independent.steps,area.steps,[step]),`d = ${lengthAnswer(rootValue(squared))}`,cues);
    }
    const result=projection(proof,point,base);
    const cues=[planeCue(base),segmentCue(point,result.point,'result')];
    const step=proof.step(tr("Расстояние до плоскости"),[`d=${texSegment(point,result.point)}=${rootValue(result.height.sq).tex}`],tr("Расстояние до плоскости — длина доказанного перпендикуляра."),cues);
    return solution(getTaskSpec(kind).title,combineSteps(result.steps,[step]),`d = ${lengthAnswer(rootValue(result.height.sq))}`,cues);
  }
  if(kind==='angle-line-plane') {
    let [a,b]=s.line;
    const base=s.plane,plane=planeOf(base);
    let setup:SolutionStep[]=[];
    if(base.some(p=>p.id===b.id))[a,b]=[b,a];
    if(!base.some(p=>p.id===a.id)) {
      const origin=base[0],translated=proof.translate(origin,a,b,'K');
      setup=proof.translationStep(origin,a,b,translated); a=origin;b=translated;
    }
    const length=proof.length(a,b),height=projection(proof,b,base);
    const sine=divideRoots(rootValue(height.height.sq),rootValue(length.sq));
    const cues:Cue[]=[planeCue(base),segmentCue(a,b,'a'),segmentCue(a,height.point),segmentCue(b,height.point,'result')];
    if(!vEq(a.position,height.point.position))cues.push({kind:'angle',at:a.position,toward1:b.position,toward2:height.point.position,color:'result',label:'φ'});
    /*
     * The ratio of the two lengths, where writing it out is worth a reading.
     *
     * A length that prints as a fraction of its own would leave a fraction inside a
     * fraction — two bars stacked over one another, which is not how the quotient is
     * written on a board — and a ratio that already coincides with the answer has nothing
     * to show between the letters and it.
     */
    const opposite=rootValue(height.height.sq),hypotenuse=rootValue(length.sq);
    const ratio=`\\dfrac{${opposite.tex}}{${hypotenuse.tex}}`;
    const written=[opposite.tex,hypotenuse.tex].every(part=>!part.includes('\\dfrac'))&&ratio!==sine.tex;
    const step=proof.step(tr("Угол прямой с её проекцией"),[
      `\\sin\\varphi=\\dfrac{${texSegment(b,height.point)}}{${texSegment(a,b)}}${written?`=${ratio}`:''}=${sine.tex}`,
    ],radIsZero(height.height.sq)?tr("Проведённая через точку плоскости прямая целиком лежит в этой плоскости, поэтому угол равен нулю."):radEq(height.height.sq,length.sq)?tr("Проекция прямой выродилась в точку: прямая перпендикулярна плоскости, угол равен 90°."):tr("Угол между прямой и плоскостью равен углу прямой с её ортогональной проекцией. Синус в прямоугольном треугольнике — отношение противолежащего катета к гипотенузе."),cues);
    void plane;
    return solution(getTaskSpec(kind).title,combineSteps(setup,length.steps,height.steps,[step]),`\\varphi = ${angleFromValue('arcsin',sine).tex}`,cues);
  }
  if(kind==='angle-planes'||kind==='dihedral-edge') {
    let edge:Pt[],first:Pt,second:Pt,planes:Pt[][];
    let membership:SolutionStep[]=[];
    if(kind==='dihedral-edge') {edge=s.edge;first=s.p1[0];second=s.p2[0];planes=[[...edge,first],[...edge,second]];}
    else {
      planes=[s.plane1,s.plane2];const p=planeOf(planes[0]),q=planeOf(planes[1]);
      if(vParallel(p.normal,q.normal)) {
        // A zero angle still needs a school derivation, so retain the explicit limit.
        throw new SchoolProofError(tr("Для параллельных или совпадающих плоскостей используйте координатно-векторный метод: геометрическое доказательство их параллельности пока не построено."));
      }
      const common=proof.points.filter(point=>proof.planeMembership(point,planes[0])!==null&&proof.planeMembership(point,planes[1])!==null);
      if(common.length<2)throw new SchoolProofError(tr("Для линейного угла нужны две заданные точки линии пересечения плоскостей. Постройте их в сцене или выберите координатно-векторный метод."));
      edge=[common[0],common.find(point=>!vEq(point.position,common[0].position))!];
      if(!edge[1])throw new SchoolProofError(tr("Не удалось задать линию пересечения плоскостей двумя различными точками."));
      membership=combineSteps(...edge.flatMap(point=>[proof.planeMembership(point,planes[0])??[],proof.planeMembership(point,planes[1])??[]]));
      first=planes[0].find(point=>!vParallel(vSub(point.position,edge[0].position),vSub(edge[1].position,edge[0].position)))!;
      second=planes[1].find(point=>!vParallel(vSub(point.position,edge[0].position),vSub(edge[1].position,edge[0].position)))!;
    }
    planeOf(planes[0]);planeOf(planes[1]);
    const direction=vSub(edge[1].position,edge[0].position);
    const candidates=(original:Pt,plane:Pt[])=>proof.points.filter(point=>{
      if(vIsZero(vCross(vSub(point.position,edge[0].position),direction)))return false;
      if(kind==='dihedral-edge'&&radSign(vDot(vCross(direction,vSub(point.position,edge[0].position)),vCross(direction,vSub(original.position,edge[0].position))))<=0)return false;
      return proof.planeMembership(point,plane)!==null;
    });
    const originalFeet=[footOnLine(first.position,edge[0].position,edge[1].position),footOnLine(second.position,edge[0].position,edge[1].position)];
    const obtuse=kind==='angle-planes'&&originalFeet[0]&&originalFeet[1]&&radSign(vDot(vSub(first.position,originalFeet[0]),vSub(second.position,originalFeet[1])))<0;
    if(!originalFeet[0]||!originalFeet[1]||!vEq(originalFeet[0],originalFeet[1])||obtuse) {
      let chosen=false;
      for(const a of candidates(first,planes[0]))for(const b of candidates(second,planes[1])) {
        if(chosen)continue;
        const fa=footOnLine(a.position,edge[0].position,edge[1].position),fb=footOnLine(b.position,edge[0].position,edge[1].position);
        if(!fa||!fb||!vEq(fa,fb))continue;
        if(kind==='angle-planes'&&radSign(vDot(vSub(a.position,fa),vSub(b.position,fb)))<0)continue;
        membership=combineSteps(membership,proof.planeMembership(a,planes[0])??[],proof.planeMembership(b,planes[1])??[]);
        first=a;second=b;chosen=true;
      }
    }
    const p=proof.footLine(first,edge[0],edge[1]),q=proof.footLine(second,edge[0],edge[1]);
    const translated=proof.translate(p.foot,q.foot,second,'K');
    const transfer=proof.translationStep(p.foot,q.foot,second,translated);
    const angle=triangleAngle(proof,p.foot,first,translated,kind==='angle-planes');
    /*
     * The sentence says what this solution did, not what the construction can involve.
     *
     * Most of the time the two perpendiculars already meet the edge at one point and
     * `translationStep` returned nothing; a sentence about carrying one of them across
     * then describes a construction the class never saw. And the non-obtuse choice
     * belongs to the angle between planes alone: an oriented dihedral angle at an edge
     * keeps the angle of the half-planes it was given, obtuse included, which is exactly
     * the 109°28′ that `school-octahedron-obtuse-dihedral` answers with.
     */
    const drawn=transfer.length>0
      ?tr("В каждой плоскости проводим перпендикуляр к общему ребру и параллельным перенесением совмещаем их основания.")
      :tr("В каждой плоскости проводим перпендикуляр к общему ребру из одной его точки.");
    const chosen=kind==='angle-planes'
      ?tr(" Угол между плоскостями — не больший из двух смежных линейных углов.")
      :tr(" Он и есть двугранный угол между заданными полуплоскостями: смежным его не заменяют, даже если он тупой.");
    const linear=proof.step(tr("Линейный угол двугранного угла"),[
      `${texSegment(p.foot,first)}\\perp ${texSegment(edge[0],edge[1])},\\qquad ${texSegment(p.foot,translated)}\\perp ${texSegment(edge[0],edge[1])}`,
      `${angle.supplementary?'\\theta':'\\varphi'}=\\angle ${texPoint(first)}${texPoint(p.foot)}${texPoint(translated)}`,
    ],tr("{{0}} Угол этих перпендикуляров — линейный угол двугранного угла.{{1}}", [drawn, chosen]),[planeCue(planes[0],'a'),planeCue(planes[1],'b'),...angle.cues]);
    return solution(getTaskSpec(kind).title,combineSteps(membership,p.positionSteps??[],p.steps,q.positionSteps??[],q.steps,transfer,angle.setupSteps??[],[linear],angle.steps),angle.answer,angle.cues);
  }
  if(kind==='distance-skew-lines') {
    const [a,b]=s.l1,[c,d]=s.l2;
    const first=vSub(b.position,a.position),second=vSub(d.position,c.position);
    if(vIsZero(first)||vIsZero(second))throw new SchoolProofError(tr("Точки прямой совпадают."));
    if(vParallel(first,second)) {
      if(method==='volume')throw new SchoolProofError(tr("Прямые параллельны: тетраэдр на них вырождается, и тождество 6V = AB·CD·d·sinφ не определяет расстояние. Расстояние между параллельными прямыми находит геометрический метод."));
      const foot=proof.footLine(c,a,b);
      const step=proof.step(tr("Параллельные прямые"),[`d=${texSegment(c,foot.foot)}=${rootValue(foot.height.sq).tex}`],tr("Расстояние между параллельными прямыми равно расстоянию от любой точки одной прямой до другой."),[segmentCue(a,b,'a'),segmentCue(c,d,'b'),segmentCue(c,foot.foot,'result')]);
      // The figure's own parallel is one step; the cosine-rule chain that proved φ = 0 from
      // three lengths is what `parallelProof` falls back to only when it has to.
      let parallel:SolutionStep[];
      try{parallel=parallelProof(proof,a,b,c,d);}catch(error){if(!(error instanceof SchoolProofError))throw error;parallel=lineAngle(proof,s.l1,s.l2).steps;}
      return solution(getTaskSpec(kind).title,combineSteps(parallel,foot.steps,[step]),`d = ${lengthAnswer(rootValue(foot.height.sq))}`,step.cues);
    }
    const coplanar=radIsZero(vDot(vCross(first,second),vSub(c.position,a.position)));
    if(coplanar) {
      /*
       * The non-parallel case above has already been taken, so nothing here needs the angle
       * between the lines — and it used to be derived in full, a dozen steps of cosine rule
       * whose result the conclusion never reads. What the answer rests on is that the four
       * points are coplanar, which the degenerate tetrahedron states in one step.
       */
      /*
       * Coplanarity, proved once. Going through `volume` said it three times over — the
       * fourth point is in the plane of the other three, therefore the height is zero,
       * therefore the volume is zero, therefore the distance is zero — where the first of
       * those sentences is already the whole of the argument.
       */
      let coplanarSteps:SolutionStep[]|undefined;
      for(const [point,plane] of [[d,[a,b,c]],[c,[a,b,d]],[b,[a,c,d]],[a,[b,c,d]]] as [Pt,Pt[]][]) {
        if(!planeFromPoints(plane[0].position,plane[1].position,plane[2].position))continue;
        const membership=proof.planeMembership(point,plane);
        if(!membership)continue;
        if(!coplanarSteps||membership.length<coplanarSteps.length)coplanarSteps=membership;
      }
      const tetra=coplanarSteps?{steps:coplanarSteps}:volume(proof,[a,b,c,d]);
      const step=proof.step(tr("Пересекающиеся прямые"),['d=0'],tr("Нулевой объём тетраэдра на четырёх точках означает, что все они лежат в одной плоскости. Прямые этой плоскости не параллельны, поэтому пересекаются, и расстояние между ними равно нулю."),[segmentCue(a,b,'a'),segmentCue(c,d,'b')]);
      return solution(getTaskSpec(kind).title,combineSteps(tetra.steps,[step]),'d = 0',step.cues);
    }
    if(method==='synthetic')for(const [u,v,p,q] of [[a,b,c,d],[c,d,a,b]]) {
      const fp=footOnLine(p.position,u.position,v.position),fq=footOnLine(q.position,u.position,v.position);
      if(!fp||!fq||!vEq(fp,fq))continue;
      const firstHeight=proof.footLine(p,u,v),secondHeight=proof.footLine(q,u,v),common=proof.footLine(firstHeight.foot,p,q);
      const step=proof.step(tr("Общий перпендикуляр в плоском сечении"),[
        `${texSegment(p,firstHeight.foot)}\\perp ${texSegment(u,v)},\\qquad ${texSegment(q,firstHeight.foot)}\\perp ${texSegment(u,v)}`,
        `${texSegment(firstHeight.foot,common.foot)}\\perp ${texSegment(p,q)},\\qquad d=${rootValue(common.height.sq).tex}`,
      ],tr("Два доказанных перпендикуляра с общим основанием задают плоскость, перпендикулярную первой прямой. Вторая прямая лежит в этой плоскости. Высота из общего основания ко второй прямой лежит в той же плоскости, поэтому перпендикулярна обеим исходным прямым."),[segmentCue(u,v,'a'),segmentCue(p,q,'b'),segmentCue(firstHeight.foot,common.foot,'result'),{kind:'polygon',points:[firstHeight.foot.position,p.position,q.position],color:'aux'}]);
      return solution(getTaskSpec(kind).title,combineSteps(firstHeight.positionSteps??[],firstHeight.steps,secondHeight.positionSteps??[],secondHeight.steps,common.steps,[step]),`d = ${lengthAnswer(rootValue(common.height.sq))}`,step.cues);
    }
    if(method==='volume') {
      /*
       * The angle is the one between the lines the task names, asked of that pair rather
       * than of the carried segment. They are equal by construction, but only the original
       * question reaches the perpendicularity a figure hands over: `AB ⊥ (CHD)` answers
       * `φ = 90°` in one step, where the carried segment ends on a constructed point and
       * leaves the metric chain — two median formulas, Stewart and the cosine rule — to
       * arrive at the same zero five steps later.
       */
      const transferred=proof.translate(a,c,d,'K');
      const transfer=proof.translationStep(a,c,d,transferred);
      const v=volume(proof,[a,b,c,d]),angle=lineAngle(proof,s.l1,s.l2),ab=proof.length(a,b),cd=proof.length(c,d);
      if(!angle.cosSq)throw new SchoolProofError(tr("Тригонометрическое отношение не выражается точно."));
      const sinSq=radSub(radFromInt(1),angle.cosSq);
      const squared=radDiv(radMul(radFromInt(36),v.sq),radMul(radMul(ab.sq,cd.sq),sinSq));
      if(!squared)throw new SchoolProofError(tr("Метод объёмов требует непараллельные прямые."));
      const identity=skewVolumeSteps(proof,[a,b],[c,d],transferred,v.sq,sinSq,ab.sq,cd.sq,squared);
      /*
       * The carrying step stands before the angle that rests on it, and says more than the
       * parallel that angle may have realised on the very same segment: where `lineAngle`
       * picked this parallel out of the figure, its sentence is dropped rather than printed
       * beside the one that also states the equality the identity substitutes.
       */
      const carried=new Set([[a,transferred],[transferred,a]].flatMap(([p,q])=>[lineRelation(p,q,c,d),lineRelation(p,q,d,c)]));
      const angleSteps=angle.steps.filter(step=>!(step.lines.length===1&&carried.has(step.lines[0])));
      const strategy=proof.step(tr("Идея метода объёмов"),[`V=V_{${[a,b,c,d].map(texPoint).join('')}}`],tr("Найдём объём тетраэдра {{0}} независимо от искомого расстояния. Затем через {{1}} проведём плоскость, параллельную {{2}}, и перенесём в неё равный объём. Высота нового тетраэдра будет равна искомому расстоянию.",[[a,b,c,d].map(p=>displayName(p.name)).join(''),segmentTitle(a,b),segmentTitle(c,d)]),[segmentCue(a,b,'a'),segmentCue(c,d,'b'),segmentCue(a,c),segmentCue(a,d),segmentCue(b,c),segmentCue(b,d)]);
      return solution(getTaskSpec(kind).title,combineSteps([strategy],v.steps,transfer,angleSteps,ab.steps,cd.steps,identity.steps),`d = ${lengthAnswer(rootValue(squared))}`,identity.cues);
    }
    const translated=proof.translate(a,c,d,'K'),transfer=proof.translationStep(a,c,d,translated);
    const base=[a,b,translated],height=projection(proof,c,base);
    const step=proof.step(tr("Плоскость, параллельная второй прямой"),[
      `${texSegment(c,d)}\\parallel (${texPlane(base)}),\\qquad d=${rootValue(height.height.sq).tex}`,
    ],tr("Плоскость содержит первую прямую и прямую, параллельную второй. Проекция второй прямой пересекает первую, поскольку их направления не параллельны. Через точку пересечения проходит общий перпендикуляр исходных прямых. Его длина равна расстоянию от второй прямой до построенной плоскости."),[planeCue(base),segmentCue(a,b,'a'),segmentCue(c,d,'b'),segmentCue(c,height.point,'result')]);
    return solution(getTaskSpec(kind).title,combineSteps(transfer,height.steps,[step]),`d = ${lengthAnswer(rootValue(height.height.sq))}`,step.cues);
  }
  if(kind==='section'||kind==='section-kind')return sectionSolution(proof,input,kind);
  throw new SchoolProofError(tr("Для этого вида задачи выбранный школьный метод пока недоступен."));
}

/** The kind, the volume or the surface of the polyhedron on points `id`, argued on its figure. */
function pointBodySolution(kind:'polyhedron-kind'|'solid-volume'|'solid-surface-area',input:SolveInput,id:string):Solution {
  const found=input.polyhedra?.find(candidate=>candidate.id===id);
  if(!found)throw new SchoolProofError(tr("Выбранный многогранник больше не существует"));
  if(found.error!==null)throw new SchoolProofError(found.error);
  const proof=new SchoolProof(input.scene,input.allPoints,new Set(found.refs),input.planeNames);
  lastProof=proof;
  const context=pointBodyContext(proof,input);
  if(kind==='polyhedron-kind')return pointBodyKind(context,input,found);
  return kind==='solid-volume'?pointBodyVolume(context,input,found):pointBodySurface(context,input,found);
}

export function solveSchool(kind:TaskKind,input:SolveInput,method:Exclude<SolutionMethod,'coordinate'>):SolveOutcome {
  try {
    let result:Solution;
    try{result=schoolSolution(kind,input,method);}catch(error){if(!(error instanceof SchoolProofError))throw error;result=schoolSolution(kind,input,method,true);}
    const proof=lastProof;
    const ordered=distinguishRepeatedTitles(defineBeforeUse(dropRepeatedSteps(compactSchoolSteps(result.steps))));
    return {ok:true,solution:{...result,steps:proof?closeNameGaps(ordered,proof.allocatedNames,proof.sceneNames):ordered}};
  }
  catch(error) {
    if(error instanceof SchoolProofError)return {ok:false,error:error.message};
    return {ok:false,error:tr("Не удалось завершить точное школьное доказательство для этих данных. Выберите другой метод или уточните построение.")};
  }
}
