import { tr } from '../i18n/messages';
/**
 * The geometric method on the stage-4 bodies: three bounded similarity patterns.
 *
 * The general bodies (a parallelepiped, an arbitrary prism, a pyramid over a parallelogram or a
 * triangle) have no school argument in general: their oblique edges are not numbers of the
 * statement (D-091). Three questions the textbook's chapter on similarity asks on them are
 * answered all the same, because each needs the given sides, the given angle and the given
 * height only:
 *
 * 1. the triangle on the centres of the lateral faces of a prism — every side is a midline of a
 *    triangle with a vertex of the prism at the far end of the face diagonals, so the triangle
 *    is similar to the base with ratio 1/2 and its area is a quarter of the base's;
 * 2. the tetrahedron on the centroids of the four faces of a tetrahedron — two faces share an
 *    edge, and the medians of the two faces to its midpoint are cut in the ratio 1 : 2, so each
 *    edge is a third of the opposite one, the bodies are similar with ratio 1/3 and the volume
 *    is 1/27 of the volume;
 * 3. the tetrahedron ACB₁D₁ of a parallelepiped — the volume with the four corner tetrahedra
 *    cut off, each a sixth of it: V − 4·V/6 = V/3.
 *
 * The lemmas are the planar ratio engine's (`planarRatio.ts`), reached through P's midline
 * helper (`pointBodySchool.ts`); what is stated here is only what the given sides give. Every
 * length, ratio and volume is certified against the exact coordinates before it is printed, and
 * a disagreement is a refusal (D-069). Anything else on these bodies keeps its refusal.
 */

import { displayName, exactValue, lengthAnswer, radToTex, valueInContextTex } from '../math/format';
import { cosDeg, parseExact, sinDeg } from '../math/parse';
import { type Rad, radAbs, radAdd, radDiv, radEq, radFromInt, radMul, radNeg, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vLenSq, vParallel, vSub, vTriple } from '../math/vec3';
import { rootValue } from '../math/format';
import { midlineSegment, placementStep, pointBodyContext, type PointBodyContext } from './pointBodySchool';
import { planarRatio, type KnownPoint } from './planarRatio';
import { SchoolProof, SchoolProofError, combineSteps, segmentCue, texPoint, texSegment } from './schoolProof';
import type { SolveInput } from './solvers';
import { otherMethodsSentence } from './methodSupport';
import type { Cue, Pt, Solution, SolutionStep, TaskKind } from './types';

const ONE = radFromInt(1);
const HALF = radDiv(ONE, radFromInt(2))!;
const THIRD = radDiv(ONE, radFromInt(3))!;
const TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;

const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');
const plain = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const square = (x: Rad): Rad => radMul(x, x);
const tripleVolume = (a: V3, b: V3, c: V3, d: V3): Rad => radDiv(radAbs(vTriple(vSub(b, a), vSub(c, a), vSub(d, a))), radFromInt(6))!;
const triangleArea = (a: V3, b: V3, c: V3): Rad => {
  const u = vSub(b, a), v = vSub(c, a);
  const sq = radSub(radMul(vLenSq(u), vLenSq(v)), square(dot(u, v)));
  const root = rootValue(radDiv(sq, radFromInt(4))!).exact;
  if (!root) throw new SchoolProofError(tr("Площадь треугольника не выражается точно."));
  return root;
};
const dot = (u: V3, v: V3): Rad => radAdd(radAdd(radMul(u.x, v.x), radMul(u.y, v.y)), radMul(u.z, v.z));

/** The given sides, the given angle and the height of a general body. */
interface Givens { a: Rad; b: Rad; h: Rad; angle: string; sin: Rad; cos: Rad }

function givensOf(input: SolveInput): Givens {
  const params = input.scene?.template?.params ?? {};
  const angle = params.angle;
  if (!angle) throw new SchoolProofError(tr("Угол основания не задан условием."));
  const angleRat = rat(BigInt(angle));
  return { a: parseExact(params.a), b: parseExact(params.b), h: parseExact(params.h), angle, sin: sinDeg(angleRat), cos: cosDeg(angleRat) };
}

/**
 * The angle of a triangle by its vertex alone: the three-letter spelling of an angle is also a
 * cyclic order of the letters of a face, and a task that names that face has one order only.
 */
const displayAngle = (vertex: Pt): string => texPoint(vertex);

const refusal = (kind: TaskKind, what: string): SchoolProofError =>
  new SchoolProofError(tr("Геометрический метод решает на этой фигуре три задачи: площадь треугольника на центрах боковых граней призмы, объём тетраэдра на центрах граней тетраэдра и объём тетраэдра ACB₁D₁ в параллелепипеде. {{0}} {{1}}", [what, otherMethodsSentence(kind, 'synthetic')]));

/** The faces of a point defined as a face centre, by the vertex ids; null for any other definition. */
function centreRefs(input: SolveInput, point: Pt): string[] | null {
  const def = input.scene?.points.find((candidate) => candidate.id === point.id)?.def;
  return def?.kind === 'face-center' ? [...def.refs] : null;
}

/** The base triangle's area from the given sides: `½·AB·AC·sin∠BAC`, with the step that says so. */
function baseArea(proof: SchoolProof, vertices: readonly Pt[], g: Givens, name: string): { value: Rad; step: SolutionStep } {
  const [a, b, c] = vertices;
  const value = radMul(radMul(radMul(g.a, g.b), g.sin), HALF);
  const base = tex([a, b, c]);
  const step = proof.step(tr("Площадь основания {{0}}", [name]), [
    `S_{${base}}=\\dfrac12\\,${texSegment(a, b)}\\cdot ${texSegment(a, c)}\\cdot\\sin\\angle ${displayAngle(a)}`,
    `S_{${base}}=\\dfrac12\\cdot ${valueInContextTex(g.a, 'factor')}\\cdot ${valueInContextTex(g.b, 'factor')}\\cdot ${valueInContextTex(g.sin, 'factor')}`,
    `S_{${base}}=${radToTex(value)}`,
  ], tr("Площадь треугольника равна половине произведения двух сторон на синус угла между ними."), [{ kind: 'polygon', points: [a, b, c].map((p) => p.position), color: 'a', filled: true }]);
  if (!radEq(value, triangleArea(a.position, b.position, c.position))) throw new SchoolProofError(tr("Площадь основания не подтвердилась в точной модели."));
  return { value, step };
}

// ───────────────────────────── 1. the triangle on the centres of the lateral faces ─────────────────────────────

function prismCentres(proof: SchoolProof, context: PointBodyContext, input: SolveInput, g: Givens): Solution {
  const tri = input.slots.tri;
  const v = proof.vertices as Pt[];
  if (tri?.length !== 3 || v.length !== 6) throw refusal('triangle-area', tr("Треугольник не составлен из центров трёх боковых граней треугольной призмы."));
  const lateral = [0, 1, 2].map((i) => [v[i], v[(i + 1) % 3], v[3 + ((i + 1) % 3)], v[3 + i]]);
  const key = (ids: readonly string[]) => [...ids].sort().join('|');
  const faces = tri.map((p) => lateral.findIndex((face) => { const refs = centreRefs(input, p); return refs !== null && key(refs) === key(face.map((q) => q.id)); }));
  if (faces.some((f) => f < 0) || new Set(faces).size !== 3) throw refusal('triangle-area', tr("Треугольник не составлен из центров трёх боковых граней треугольной призмы."));
  const [a, b, c] = v;
  // The bases are equal triangles (a translation), so one statement of the sides serves both rings.
  const third = radAdd(radAdd(square(g.a), square(g.b)), radNeg(radMul(radMul(radFromInt(2), radMul(g.a, g.b)), g.cos)));
  const sides = proof.step(tr("Стороны оснований"), [
    `${texSegment(a, b)}=${valueInContextTex(g.a, 'factor')}`,
    `${texSegment(a, c)}=${valueInContextTex(g.b, 'factor')}`,
    `${texSegment(b, c)}^2=${texSegment(a, b)}^2+${texSegment(a, c)}^2`,
    `{}-2\\cdot ${texSegment(a, b)}\\cdot ${texSegment(a, c)}\\cos\\angle ${displayAngle(a)}`,
    `${texSegment(b, c)}^2=${valueInContextTex(g.a, 'factor')}^2+${valueInContextTex(g.b, 'factor')}^2-2\\cdot ${valueInContextTex(g.a, 'factor')}\\cdot ${valueInContextTex(g.b, 'factor')}\\cdot ${valueInContextTex(g.cos, 'factor')}`,
    `${texSegment(b, c)}^2=${radToTex(third)}`,
  ], tr("Третья сторона основания следует из теоремы косинусов. Основания призмы равны (параллельный перенос), поэтому соответствующие стороны верхнего основания равны им."), [segmentCue(a, b, 'a'), segmentCue(a, c, 'a'), segmentCue(b, c, 'b')]);
  const sq = [square(g.a), square(g.b), third];
  [[0, 1], [0, 2], [1, 2]].forEach(([i, j], n) => {
    proof.deriveLength(v[i], v[j], sq[n], [sides]);
    proof.deriveLength(v[3 + i], v[3 + j], sq[n], [sides]);
  });
  const area = baseArea(proof, [a, b, c], g, plain([a, b, c]));
  const pairs: [Pt, Pt][] = [[tri[0], tri[1]], [tri[1], tri[2]], [tri[0], tri[2]]];
  const facts = pairs.map(([p, q]) => {
    const fact = midlineSegment(context, p, q);
    if (!fact || !radEq(fact.factor, HALF)) throw refusal('triangle-area', tr("Сторона треугольника не оказалась средней линией."));
    return fact;
  });
  const base = (p: Pt): Pt => v[v.findIndex((q) => q.id === p.id) % 3];
  const over = facts.map((f) => f.over.map(base) as [Pt, Pt]);
  // The corner of the base each corner of the triangle answers to: the vertex its two sides' bases share.
  const corner = (first: number, second: number): Pt | undefined => over[first].find((p) => over[second].some((q) => q.id === p.id));
  const match = [corner(0, 2), corner(0, 1), corner(1, 2)];
  if (match.some((p) => p === undefined) || new Set(match.map((p) => p!.id)).size !== 3) throw refusal('triangle-area', tr("Стороны треугольника не соответствуют сторонам основания."));
  const name = tex(tri), image = tex(match as Pt[]);
  const ratio = pairs.map(([p, q], i) => `\\dfrac{${texSegment(p, q)}}{${texSegment(over[i][0], over[i][1])}}`).join('=');
  const value = radMul(area.value, radMul(HALF, HALF));
  if (!radEq(value, triangleArea(tri[0].position, tri[1].position, tri[2].position))) throw new SchoolProofError(tr("Площадь треугольника не подтвердилась в точной модели."));
  const cues: Cue[] = [{ kind: 'polygon', points: tri.map((p) => p.position), color: 'result', filled: true }];
  const similar = proof.step(tr("Подобие треугольников {{0}} и {{1}}", [plain(tri), plain(match as Pt[])]), [
    `${ratio}=\\dfrac12`,
    `\\triangle ${name}\\sim\\triangle ${image},\\qquad k=\\dfrac12`,
  ], tr("Все три стороны треугольника относятся к сторонам основания как 1 : 2, значит, треугольники подобны. Площади подобных фигур относятся как квадрат коэффициента подобия."), cues);
  const result = proof.step(tr("Площадь треугольника"), [
    `S_{${name}}=k^2\\cdot S_{${image}}=\\dfrac14\\cdot ${valueInContextTex(exactValue(area.value), 'factor')}=${radToTex(value)}`,
  ], tr("Площадь треугольника на центрах боковых граней — четверть площади основания."), cues);
  const middle = facts.flatMap((f) => combineSteps(f.premises, f.lemma));
  return {
    question: tr("Площадь треугольника {{0}}", [plain(tri)]),
    steps: combineSteps([sides], [area.step], placementStep(context, facts.flatMap((f) => f.placed)), middle, [similar, result]),
    answerTex: `S = ${lengthAnswer(exactValue(value))}`,
    cues,
    warnings: [],
  };
}

// ───────────────────────────── 2. the tetrahedron on the centroids of the faces ─────────────────────────────

function tetrahedronCentroids(proof: SchoolProof, input: SolveInput, g: Givens): Solution {
  const tetra = input.slots.tetra;
  const v = proof.vertices as Pt[];
  if (tetra?.length !== 4 || v.length !== 4) throw refusal('tetrahedron-volume', tr("Тетраэдр не составлен из точек пересечения медиан четырёх граней."));
  // Each centroid answers to the vertex its face lies opposite.
  const opposite = tetra.map((p) => {
    const refs = centreRefs(input, p);
    const missing = refs?.length === 3 ? v.filter((q) => !refs.includes(q.id)) : [];
    return missing.length === 1 ? missing[0] : null;
  });
  if (opposite.some((q) => q === null) || new Set(opposite.map((q) => q!.id)).size !== 4) throw refusal('tetrahedron-volume', tr("Тетраэдр не составлен из точек пересечения медиан четырёх граней."));
  const apex = v[3], [a, b, c] = v;
  const area = baseArea(proof, [a, b, c], g, plain([a, b, c]));
  const volume = radMul(radMul(radMul(area.value, g.h), THIRD), ONE);
  if (!radEq(volume, tripleVolume(a.position, b.position, c.position, apex.position))) throw new SchoolProofError(tr("Объём тетраэдра не подтвердился в точной модели."));
  const whole = tex(v);
  const volumeStep = proof.step(tr("Объём тетраэдра {{0}}", [plain(v)]), [
    `V_{${whole}}=\\dfrac13\\,S_{${tex([a, b, c])}}\\cdot h=\\dfrac13\\cdot ${valueInContextTex(exactValue(area.value), 'factor')}\\cdot ${valueInContextTex(g.h, 'factor')}`,
    `V_{${whole}}=${radToTex(volume)}`,
  ], tr("Объём пирамиды равен трети произведения площади основания на высоту; высота из вершины {{0}} задана условием.", [plain([apex])]), [{ kind: 'polygon', points: [a, b, c].map((p) => p.position), color: 'a', filled: true }, { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'aux' }]);
  // One pair of faces in full: the median plane through their common edge's midpoint.
  const [kp, kq] = tetra, p = opposite[0]!, q = opposite[1]!;
  const [r, t] = v.filter((w) => w.id !== p.id && w.id !== q.id);
  const e = proof.divide(r, t, HALF, 'E');
  const ends = `${plain([r, t])}`;
  const medians = proof.step(tr("Медианы граней {{0}} и {{1}}", [plain([q, r, t]), plain([p, r, t])]), [
    `${texSegment(e, r)}=${texSegment(e, t)}`,
    `${texSegment(e, kp)}=\\dfrac13\\,${texSegment(e, q)},\\qquad ${texSegment(e, kq)}=\\dfrac13\\,${texSegment(e, p)}`,
  ], tr("{{0}} — середина общего ребра {{1}}, {{2}}{{3}} и {{4}}{{5}} — медианы граней. Точка пересечения медиан делит медиану в отношении 2 : 1, считая от вершины.", [displayName(e.name), ends, displayName(q.name), displayName(e.name), displayName(p.name), displayName(e.name)]), [
    segmentCue(q, e, 'a'), segmentCue(p, e, 'a'), { kind: 'point', at: kp.position, label: displayName(kp.name), color: 'result' }, { kind: 'point', at: kq.position, label: displayName(kq.name), color: 'result' },
  ]);
  proof.certifyDivision(kp, q, e, TWO_THIRDS, [medians]);
  proof.certifyDivision(kq, p, e, TWO_THIRDS, [medians]);
  const known: KnownPoint[] = [
    ...v.map((point): KnownPoint => ({ point, how: { kind: 'vertex' } })),
    { point: e, how: { kind: 'given', on: [r, t], share: HALF } },
    { point: kp, how: { kind: 'given', on: [q, e], share: TWO_THIRDS } },
    { point: kq, how: { kind: 'given', on: [p, e], share: TWO_THIRDS } },
  ];
  const result = planarRatio({
    carrier: { kind: 'median', points: [p, q, e] }, points: known, figure: pointBodyContext(proof, input).figure, names: proof.points,
    target: { kind: 'parallel-segments', first: [kp, kq], second: [p, q] },
  });
  if (!result.ok || !radEq(result.derivations[0].value, THIRD)) throw refusal('tetrahedron-volume', tr("Отрезок между центрами двух граней не оказался третью ребра."));
  const derivation = result.derivations[0];
  // The other five edges the same way: two faces share an edge, and the medians to its midpoint are cut 1 : 2.
  const edges: string[] = [];
  for (let i = 0; i < 4; i += 1) for (let j = i + 1; j < 4; j += 1) {
    const from = tetra[i].position, to = tetra[j].position, first = opposite[i]!.position, second = opposite[j]!.position;
    if (!radEq(vLenSq(vSub(to, from)), radMul(vLenSq(vSub(second, first)), square(THIRD))) || !vParallel(vSub(to, from), vSub(second, first))) {
      throw new SchoolProofError(tr("Ребро тетраэдра на центрах граней не оказалось третью ребра исходного тетраэдра."));
    }
    edges.push(`${texSegment(tetra[i], tetra[j])}=\\dfrac13\\,${texSegment(opposite[i]!, opposite[j]!)}`);
  }
  const cues: Cue[] = [{ kind: 'polygon', points: tetra.map((k) => k.position), color: 'result' }];
  const similar = proof.step(tr("Подобие тетраэдров {{0}} и {{1}}", [plain(tetra), plain(v)]), [
    ...edges,
    `${tex(tetra)}\\sim ${whole},\\qquad k=\\dfrac13`,
  ], tr("Каждые две грани имеют общее ребро, и к его середине их медианы делятся в отношении 1 : 2 — рассуждение, выше записанное для одной пары. Все шесть рёбер относятся как 1 : 3, значит, тетраэдры подобны."), cues);
  const answer = radMul(volume, radMul(radMul(THIRD, THIRD), THIRD));
  if (!radEq(answer, tripleVolume(tetra[0].position, tetra[1].position, tetra[2].position, tetra[3].position))) throw new SchoolProofError(tr("Объём тетраэдра на центрах граней не подтвердился в точной модели."));
  const conclusion = proof.step(tr("Объём тетраэдра {{0}}", [plain(tetra)]), [
    `V_{${tex(tetra)}}=k^3\\cdot V_{${whole}}=\\dfrac1{27}\\cdot ${valueInContextTex(exactValue(volume), 'factor')}=${radToTex(answer)}`,
  ], tr("Объёмы подобных тел относятся как куб коэффициента подобия."), cues);
  return {
    question: tr("Объём тетраэдра {{0}}", [plain(tetra)]),
    steps: combineSteps([area.step, volumeStep], proof.divisionOf(e)?.steps ?? [], [medians], derivation.steps, [similar, conclusion]),
    answerTex: `V = ${lengthAnswer(exactValue(answer))}`,
    cues,
    warnings: [],
  };
}

// ───────────────────────────── 3. the tetrahedron ACB₁D₁ in a parallelepiped ─────────────────────────────

function parallelepipedTetrahedron(proof: SchoolProof, input: SolveInput, g: Givens): Solution {
  const tetra = input.slots.tetra;
  const v = proof.vertices as Pt[];
  if (tetra?.length !== 4 || v.length !== 8) throw refusal('tetrahedron-volume', tr("Тетраэдр не составлен из четырёх вершин параллелепипеда, никакие две из которых не соединены ребром."));
  const index = tetra.map((p) => v.findIndex((q) => q.id === p.id));
  // An edge of the parallelepiped: a side of a base ring, or a lateral edge between the rings.
  const adjacent = (i: number, j: number): boolean => (i < 4) === (j < 4) ? ((i - j + 4) % 4) % 2 === 1 : i % 4 === j % 4;
  if (index.some((i) => i < 0) || index.some((i) => index.some((j) => i !== j && adjacent(i, j)))) throw refusal('tetrahedron-volume', tr("Тетраэдр не составлен из четырёх вершин параллелепипеда, никакие две из которых не соединены ребром."));
  const [a, b, , d] = v;
  const baseArea4 = radMul(radMul(g.a, g.b), g.sin);
  const base = proof.step(tr("Площадь основания"), [
    `S_{${tex(v.slice(0, 4))}}=${texSegment(a, b)}\\cdot ${texSegment(a, d)}\\cdot\\sin\\angle ${tex([b, a, d])}`,
    `S_{${tex(v.slice(0, 4))}}=${valueInContextTex(g.a, 'factor')}\\cdot ${valueInContextTex(g.b, 'factor')}\\cdot ${valueInContextTex(g.sin, 'factor')}=${radToTex(baseArea4)}`,
  ], tr("Площадь параллелограмма равна произведению двух соседних сторон на синус угла между ними."), [{ kind: 'polygon', points: v.slice(0, 4).map((p) => p.position), color: 'a', filled: true }]);
  const whole = radMul(baseArea4, g.h);
  const volumeStep = proof.step(tr("Объём параллелепипеда"), [
    `V=S_{${tex(v.slice(0, 4))}}\\cdot h=${valueInContextTex(exactValue(baseArea4), 'factor')}\\cdot ${valueInContextTex(g.h, 'factor')}=${radToTex(whole)}`,
  ], tr("Объём призмы, в том числе параллелепипеда, равен произведению площади основания на высоту; высота задана условием."), [{ kind: 'polygon', points: v.slice(0, 4).map((p) => p.position), color: 'a' }]);
  // The four vertices left out each cut off a corner: its three neighbours are all in the tetrahedron.
  const sixth = radDiv(whole, radFromInt(6))!;
  const corners = v.map((w, i) => ({ w, i })).filter(({ i }) => !index.includes(i)).map(({ w, i }) => {
    const around = v.filter((_, j) => adjacent(i, j) && j !== i);
    if (around.length !== 3 || !radEq(tripleVolume(w.position, around[0].position, around[1].position, around[2].position), sixth)) {
      throw new SchoolProofError(tr("Угловой тетраэдр не оказался шестой частью объёма параллелепипеда."));
    }
    return [w, ...around];
  });
  const cornerStep = proof.step(tr("Четыре угловых тетраэдра"), [
    ...corners.map((corner) => `V_{${tex(corner)}}=\\dfrac13\\cdot\\dfrac12\\,S_{${tex(v.slice(0, 4))}}\\cdot h=\\dfrac16\\,V`),
  ], tr("Диагональ делит параллелограмм-грань на два равных треугольника; высота от третьего ребра — высота параллелепипеда. Объём пирамиды — треть произведения площади основания на высоту."), corners.flatMap((corner): Cue[] => [{ kind: 'polygon', points: corner.map((p) => p.position), color: 'aux' }]));
  const answer = radSub(whole, radMul(radFromInt(4), sixth));
  if (!radEq(answer, tripleVolume(tetra[0].position, tetra[1].position, tetra[2].position, tetra[3].position))) throw new SchoolProofError(tr("Объём тетраэдра не подтвердился в точной модели."));
  const cues: Cue[] = [{ kind: 'polygon', points: tetra.map((p) => p.position), color: 'result' }];
  const result = proof.step(tr("Объём тетраэдра {{0}}", [plain(tetra)]), [
    `V_{${tex(tetra)}}=V-4\\cdot\\dfrac{V}{6}=\\dfrac{V}{3}`,
    `V_{${tex(tetra)}}=\\dfrac13\\cdot ${valueInContextTex(exactValue(whole), 'factor')}=${radToTex(answer)}`,
  ], tr("Тетраэдр — то, что остаётся от параллелепипеда после отсечения четырёх угловых тетраэдров."), cues);
  return { question: tr("Объём тетраэдра {{0}}", [plain(tetra)]), steps: [base, volumeStep, cornerStep, result], answerTex: `V = ${lengthAnswer(exactValue(answer))}`, cues, warnings: [] };
}

/**
 * The geometric solution of a question on a stage-4 body, or a refusal that says which three
 * the method answers there.
 */
export function similarityBodySolution(kind: TaskKind, input: SolveInput): { solution: Solution; proof: SchoolProof } {
  const id = input.scene?.template?.id;
  const inPattern = (kind === 'triangle-area' && id === 'general-prism')
    || (kind === 'tetrahedron-volume' && (id === 'general-tetrahedron' || id === 'general-triangular-pyramid' || id === 'parallelepiped'));
  if (!inPattern) throw refusal(kind, tr("Этот вопрос на этой фигуре в них не входит."));
  const proof = new SchoolProof(input.scene, input.allPoints, undefined, input.planeNames, true);
  const g = givensOf(input);
  const solution = kind === 'triangle-area' ? prismCentres(proof, pointBodyContext(proof, input), input, g)
    : id === 'parallelepiped' ? parallelepipedTetrahedron(proof, input, g) : tetrahedronCentroids(proof, input, g);
  return { solution, proof };
}
