/** Compare a tetrahedron and the hull left by disjoint cuts parallel to its opposite faces. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, RAD_ZERO, radAdd, radCmp, radDiv, radEq, radMul, radSign, radSub, type Rad } from '../math/rad';
import { vAdd, vEq, vScale, vSub, type V3 } from '../math/vec3';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { equalityChainTex, sumLines } from './helpers';
import { authoredDivision, selectedDefinitionClosure } from './rules/figureSources';
import type { Cue, CueColor, Pt, SolveInput, SolveOutcome } from './types';

interface Body {
  readonly id: string;
  readonly faces: readonly (readonly V3[])[];
  readonly vertices: readonly Pt[];
  readonly volumeTex: string;
}

interface Cut {
  readonly apex: Pt;
  readonly index: number;
  readonly share: Rad;
  readonly edges: readonly { point: Pt; end: Pt }[];
}

function spansBody({ vertices, faces }: Body): boolean {
  const corners = faces.flat();
  return (
    vertices.every(({ position }) => corners.some((corner) => vEq(corner, position))) &&
    corners.every((corner) => vertices.some(({ position }) => vEq(corner, position)))
  );
}

function readCuts(input: SolveInput, whole: Body, retained: Body) {
  const { scene } = input;
  if (!scene || retained.vertices.length < 6 || retained.vertices.length > 12 || !spansBody(whole) || !spansBody(retained)) return null;
  const kept = whole.vertices.filter(({ id, position }) =>
    retained.vertices.some((point) => point.id === id && vEq(point.position, position)),
  );
  if (retained.vertices.length !== kept.length + 3 * (4 - kept.length)) return null;
  const edgePoints = retained.vertices.filter((point) => !kept.some(({ id }) => point.id === id));
  const closure = selectedDefinitionClosure(
    scene,
    edgePoints.map(({ id }) => id),
  );
  if (!closure) return null;

  const divisions: { from: Pt; end: Pt; point: Pt; share: Rad }[] = [];
  for (const point of edgePoints) {
    const division = authoredDivision(scene, closure, point.id);
    if (!division || radSign(division.t) <= 0 || radCmp(division.t, RAD_ONE) >= 0) return null;
    const a = whole.vertices.find(({ id }) => id === division.a);
    const b = whole.vertices.find(({ id }) => id === division.b);
    if (!a || !b || a === b || !vEq(point.position, vAdd(a.position, vScale(vSub(b.position, a.position), division.t)))) return null;
    divisions.push({ from: a, end: b, point, share: division.t }, { from: b, end: a, point, share: radSub(RAD_ONE, division.t) });
  }

  const cuts: Cut[] = [];
  for (const [index, apex] of whole.vertices.entries()) {
    if (kept.includes(apex)) continue;
    // At each end of an edge, the cut point on that side must be encountered first.
    const edges = whole.vertices
      .filter((end) => end !== apex)
      .map(
        (end) => divisions.filter((division) => division.from === apex && division.end === end).sort((a, b) => radCmp(a.share, b.share))[0],
      );
    const share = edges[0]?.share;
    if (!share || !edges.every((edge) => edge && radEq(edge.share, share))) return null;
    cuts.push({ apex, index: index + 1, share, edges });
  }
  if (new Set(cuts.flatMap(({ edges }) => edges.map(({ point }) => point.id))).size !== edgePoints.length) return null;
  const [largest, next] = cuts.map(({ share }) => share).sort((a, b) => radCmp(b, a));
  const pair = next ? { largest, next, total: radAdd(largest, next) } : null;
  if (pair && radCmp(pair.total, RAD_ONE) >= 0) return null;
  return { cuts, kept, pair };
}

const name = (point: Pt) => escapeName(point.name);
const pointCue = (point: Pt, color: CueColor): Cue => ({
  kind: 'point',
  at: point.position,
  label: displayName(point.name),
  color,
});

export function coordinateTetrahedronCutRatio(input: SolveInput, first: Body, second: Body): SolveOutcome | null {
  const retainedFirst = first.vertices.length > second.vertices.length;
  const [whole, retained] = retainedFirst ? [second, first] : [first, second];
  if (whole.vertices.length !== 4 || whole.faces.length !== 4 || whole.faces.some((face) => face.length !== 3)) return null;
  const partition = readCuts(input, whole, retained);
  if (!partition) return null;
  const { cuts, kept, pair } = partition;

  const shares: { share: Rad; count: number }[] = [];
  for (const { share } of cuts) {
    const same = shares.find((group) => radEq(group.share, share));
    if (same) same.count += 1;
    else shares.push({ share, count: 1 });
  }
  const removedFraction = cuts.reduce((sum, { share }) => radAdd(sum, radMul(radMul(share, share), share)), RAD_ZERO);
  const fraction = radSub(RAD_ONE, removedFraction);
  // The retained-hull calculation independently checks the exact fraction.
  const wholeVolume = measuresOfPolyhedron(whole.faces)?.volume;
  const retainedVolume = measuresOfPolyhedron(retained.faces)?.volume;
  if (!wholeVolume || !retainedVolume || !radEq(retainedVolume, radMul(fraction, wholeVolume))) return null;
  const ratio = retainedFirst ? fraction : radDiv(RAD_ONE, fraction);
  if (!ratio) return null;

  const wholeCue: Cue = { kind: 'body', id: whole.id, color: retainedFirst ? 'b' : 'a' };
  const retainedCue: Cue = { kind: 'body', id: retained.id, color: retainedFirst ? 'a' : 'b' };
  const cues = retained.faces.map((face): Cue => ({ kind: 'polygon', points: [...face], color: 'result', filled: true }));
  const cutPlanes = cuts.map(({ edges }): Cue => ({
    kind: 'polygon',
    points: edges.map(({ point }) => point.position),
    label: edges.map(({ point }) => displayName(point.name)).join(''),
    color: 'aux',
    filled: true,
  }));
  const [example] = cuts;
  const edgeFraction = (apex: Pt, point: Pt, end: Pt) => '\\dfrac{' + name(apex) + name(point) + '}{' + name(apex) + name(end) + '}';
  const quotient = '\\dfrac{' + first.volumeTex + '}{' + second.volumeTex + '}';
  const retainedFraction = '\\dfrac{' + retained.volumeTex + '}{' + whole.volumeTex + '}';
  const answerTex = quotient + '=' + radToTex(ratio);
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Отношение объёмов'),
      steps: [
        {
          id: 'tetrahedron-cut-shares',
          title: tr('Доли рёбер в отсечениях'),
          lines: [
            `(U_1,U_2,U_3,U_4)=(${whole.vertices.map(name).join(',')})`,
            `I=\\{${cuts.map(({ index }) => index).join(',')}\\}`,
            ...cuts.map(({ apex, index, share, edges }) =>
              equalityChainTex([`s_${index}`, ...edges.map(({ point, end }) => edgeFraction(apex, point, end)), radToTex(share)]),
            ),
          ],
          note: tr(
            'Множество I содержит номера отсекаемых вершин. По заданным делениям рёбер при каждой такой вершине Uᵢ одна и та же доля sᵢ. Обозначим через Pᵢⱼ точку отсечения на ребре UᵢUⱼ со стороны Uᵢ.',
          ),
          cues: [
            wholeCue,
            ...cuts.flatMap(({ apex, edges }) => [pointCue(apex, 'aux'), ...edges.map(({ point }) => pointCue(point, 'result'))]),
          ],
        },
        {
          id: 'tetrahedron-cut-half-spaces',
          title: tr('Полупространства оставшейся части'),
          lines: [
            'X=\\sum_{i=1}^4\\lambda_i U_i,\\qquad\\sum_{i=1}^4\\lambda_i=1',
            '\\lambda_i\\ge 0\\quad(i=1,2,3,4)',
            'P_{ij}=(1-s_i)U_i+s_i U_j',
            '\\lambda_i\\le 1-s_i\\quad(i\\in I)',
            ...(pair
              ? [`s_i+s_j\\le ${radToTex(pair.largest)}+${radToTex(pair.next)}=${radToTex(pair.total)}<1\\quad(i\\ne j,\\ i,j\\in I)`]
              : []),
          ],
          note:
            tr(
              'Коэффициенты аффинной комбинации однозначны. Неотрицательные коэффициенты задают исходный тетраэдр. Три точки Pᵢⱼ задают плоскость λᵢ = 1 − sᵢ. Сторона меньших λᵢ сохраняется.',
            ) + (pair ? ' ' + tr('Сумма двух верхних границ больше единицы, поэтому отсечённые части не пересекаются.') : ''),
          cues: [wholeCue, ...cutPlanes],
        },
        {
          id: 'tetrahedron-cut-vertices',
          title: tr('Вершины оставшегося многогранника'),
          lines: [
            '\\{i,j,k,l\\}=\\{1,2,3,4\\}',
            kept.length ? '\\lambda_i=1,\\quad\\lambda_j=\\lambda_k=\\lambda_l=0\\quad(i\\notin I)' : '\\lambda_i=1>1-s_i\\quad(i\\in I)',
            '\\lambda_i=1-s_i,\\quad\\lambda_j=s_i,\\quad\\lambda_k=\\lambda_l=0\\quad(i\\in I)',
            ...(pair ? ['s_i<1-s_j\\quad(i,j\\in I,\\ i\\ne j)'] : []),
          ],
          note: tr(
            'В вершине хотя бы три координаты на границах, иначе две свободные можно менять в разные стороны. Две верхние границы в сумме больше 1. Три нуля дают 1, допустимую только у неотсечённой вершины. Два нуля и верхняя граница дают отмеченную точку ребра. Выпуклая оболочка допустимых точек даёт остаток.',
          ),
          cues: [retainedCue, ...cutPlanes, ...kept.map((point) => pointCue(point, 'result'))],
        },
        {
          id: 'tetrahedron-cut-determinants',
          title: tr('Определители для отсечённых тетраэдров'),
          lines: [
            '\\vec u=\\overrightarrow{U_iU_j},\\quad\\vec v=\\overrightarrow{U_iU_k},\\quad\\vec w=\\overrightarrow{U_iU_l}',
            '\\Delta_i=\\det(\\vec u,\\vec v,\\vec w)',
            '\\delta_i=\\det(s_i\\vec u,s_i\\vec v,s_i\\vec w)=s_i^3\\Delta_i',
            '\\dfrac{V_i}{V}=\\dfrac{|\\delta_i|}{|\\Delta_i|}=s_i^3',
          ],
          note: tr(
            'Плоскость отсекает тетраэдр с вершиной Uᵢ и тремя отмеченными точками. Его объём Vᵢ и исходный объём V равны модулям определителей, делённым на 6. В малом определителе выносим sᵢ из каждого столбца.',
          ),
          cues: [
            cutPlanes[0],
            pointCue(example.apex, 'aux'),
            ...example.edges.map(({ end }): Cue => ({ kind: 'vector', from: example.apex.position, to: end.position, color: 'a' })),
            ...example.edges.map(({ point }) => pointCue(point, 'result')),
          ],
        },
        {
          id: 'volume-ratio',
          title: tr('Отношение объёмов'),
          lines: [
            'q=\\sum_{i\\in I}s_i^3',
            ...sumLines(
              'q',
              shares.map(({ share, count }) => (count === 1 ? '' : count + '\\cdot ') + '\\left(' + radToTex(share) + '\\right)^3'),
              radToTex(removedFraction),
            ),
            retainedFraction + '=1-q=1-' + valueInContextTex(removedFraction, 'subtrahend') + '=' + radToTex(fraction),
            ...(!retainedFirst ? [answerTex] : []),
          ],
          note: tr(
            'Складываем доли непересекающихся отсечённых частей и вычитаем их сумму из единицы. Записываем отношение объёмов в заданном порядке.',
          ),
          cues,
        },
      ],
      answerTex,
      cues,
      warnings: [],
    },
  };
}
