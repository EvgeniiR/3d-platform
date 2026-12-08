/** Source-bound determinant reductions for tetrahedral volume. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import {
  RAD_ONE,
  radAbs,
  radCmp,
  radEq,
  radFromInt,
  radFromRat,
  radMul,
  radMulRat,
  radSign,
  radSqrtRat,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import { v3, vAdd, vCentroid, vEq, vScale, vSub, vTriple } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate, templateBuildContext } from '../model/templates';
import { equalityChainTex, scaleExact, sumLines, valueAnswerTex, vectorTex } from './helpers';
import { authoredDivision, selectedDefinitionClosure } from './rules/figureSources';
import type { Cue, Pt, SolutionStep, SolveInput, SolveOutcome } from './types';

const name = (p: Pt) => escapeName(p.name);
const label = (p: Pt) => displayName(p.name);
const polygon = (points: readonly Pt[]): string => points.map(name).join('');
const volumeOf = (points: readonly Pt[]) => `V_{${polygon(points)}}`;
const absoluteTripleProduct = ([a, b, c, d]: readonly Pt[]) =>
  radAbs(vTriple(vSub(b.position, a.position), vSub(c.position, a.position), vSub(d.position, a.position)));

function faces([a, b, c, d]: readonly Pt[], color: Cue['color']): Cue[] {
  return [
    [a, b, c],
    [a, b, d],
    [a, c, d],
    [b, c, d],
  ].map((points) => ({
    kind: 'polygon',
    points: points.map((point) => point.position),
    color,
    filled: true,
  }));
}

const arrow = (a: Pt, b: Pt, color: Cue['color']): Cue => ({
  kind: 'vector',
  from: a.position,
  to: b.position,
  color,
  label: label(a) + label(b),
});

const mark = (p: Pt, color: Cue['color']): Cue => ({
  kind: 'point',
  at: p.position,
  label: label(p),
  color,
});

/** A checked original base and height give the determinant of the three source directions. */
export function coordinateTetrahedronFraction(input: SolveInput): SolveOutcome | null {
  const { scene } = input;
  const state = scene?.template;
  if (
    !scene ||
    !state ||
    !['parallelepiped', 'general-tetrahedron', 'general-triangular-pyramid'].includes(state.id) ||
    new Set(scene.points.map(({ id }) => id)).size !== scene.points.length
  )
    return null;
  const template = getTemplate(state.id);
  if (!template || !figureFollowsTemplate(scene)) return null;
  const native = templateNativeSlots(template, scene);
  if (!native?.complete || native.points.some((point) => point?.def.kind !== 'coords')) return null;
  const selected = input.slots.tetra;
  if (selected.length !== 4 || new Set(selected.map((point) => point.id)).size !== 4) return null;
  const resolved = resolveScene(scene);
  const positions = new Map((input.allPoints ?? []).map((point) => [point.id, point]));
  const authentic = (p: Pt) => {
    const match = resolved.byId.get(p.id);
    return match?.position && scene.points.find((q) => q.id === p.id)?.name === p.name && vEq(match.position, p.position);
  };
  const vertices = native.points.map((point) => positions.get(point!.id));
  if (vertices.some((point, i) => !point || !authentic(point) || !vEq(point.position, native.built.points[i].position))) return null;
  if (!selected.every(authentic)) return null;

  const givens = templateBuildContext(template, state.params);
  if (givens.choice('baseMode') !== 'sas' || givens.choice('verticalMode') !== 'height') return null;
  const angle = givens.choice('angle');
  if (angle !== '60' && angle !== '90') return null;
  const a = givens.value('a'),
    b = givens.value('b'),
    height = givens.value('h');
  if ([a, b, height].some((value) => radSign(value) <= 0)) return null;
  const sine = angle === '90' ? radFromInt(1) : radSqrtRat(rat(3n, 4n));
  const magnitude = radMul(radMul(radMul(a, b), sine), height);
  const points = vertices as Pt[];
  const [p, q, r] = points;
  const isPrism = state.id === 'parallelepiped';
  const end = points[3],
    upper = points[4];
  const base = isPrism ? [p, q, r, end] : [p, q, r];
  const apex = isPrism ? upper : end;
  const foot = v3(apex.position.x, apex.position.y, p.position.z);
  const whole = volumeOf(points);
  const theta = `\\angle ${polygon([q, p, base.at(-1)!])}`;
  const area = `S_{${polygon(base)}}`;
  const lengths = `${polygon([p, q])}\\cdot ${polygon([p, base.at(-1)!])}`;
  const areaValue = radMul(radMul(a, b), sine);
  const baseArea = isPrism ? areaValue : radMulRat(areaValue, rat(1n, 2n));
  const solidVolume = isPrism ? magnitude : radMulRat(magnitude, rat(1n, 6n));
  const product = (values: Rad[]) => values.map((value) => valueInContextTex(value, 'factor')).join('\\cdot');
  const areaFactor = isPrism ? '' : '\\dfrac12\\cdot ';
  const volumeFactor = isPrism ? '' : '\\dfrac13\\cdot ';
  const measure: SolutionStep = {
    id: 'source-volume',
    title: isPrism ? tr('Объём параллелепипеда') : tr('Объём исходного тетраэдра'),
    lines: [
      equalityChainTex([
        area,
        `${areaFactor}${lengths}${angle === '90' ? '' : `\\cdot\\sin${theta}`}`,
        `${areaFactor}${product(angle === '90' ? [a, b] : [a, b, sine])}`,
        radToTex(baseArea),
      ]),
      equalityChainTex([whole, `${volumeFactor}${area}\\cdot h`, `${volumeFactor}${product([baseArea, height])}`, radToTex(solidVolume)]),
    ],
    note: isPrism
      ? tr('В формулу объёма входят только площадь основания и данная высота. Перемножаем их.')
      : tr('Площадь треугольного основания умножаем на данную высоту и делим на три.'),
    cues: [
      { kind: 'polygon', points: base.map((point) => point.position), color: 'a', filled: true },
      ...base.map((point) => mark(point, 'a')),
      mark(apex, 'b'),
      { kind: 'segment', from: apex.position, to: foot, color: 'b', label: 'h' },
    ],
  };

  const chosen = new Set(selected.map((point) => point.id));
  const answerCues = faces(selected, 'result');
  const steps: SolutionStep[] = [];
  let fraction: Rad;
  if (isPrism) {
    const parity = [
      [0, 2, 5, 7],
      [1, 3, 4, 6],
    ].find((indices) => indices.every((i) => chosen.has(points[i].id)));
    if (!parity) return null;
    // Anchor the three native directions at one selected corner, also for the other parity class.
    const anchor = parity[0],
      near = (anchor + 1) % 4,
      far = (anchor + 3) % 4;
    const origin = points[anchor],
      x = points[near],
      y = points[far],
      z = points[anchor + 4];
    const across = points[(anchor + 2) % 4],
      aboveX = points[near + 4],
      aboveY = points[far + 4];
    if (!radEq(absoluteTripleProduct([origin, x, y, z]), magnitude)) return null;
    const [u, v, w] = [x, y, z].map((point) => vSub(point.position, origin.position));
    if (![across, aboveX, aboveY].every((point, i) => vEq(vSub(point.position, origin.position), [vAdd(u, v), vAdd(u, w), vAdd(v, w)][i])))
      return null;
    fraction = radFromRat(rat(1n, 3n));
    const det = '\\begin{vmatrix}1&1&0\\\\1&0&1\\\\0&1&1\\end{vmatrix}';
    steps.push(
      {
        id: 'alternating-corner-vectors',
        title: tr('Диагонали граней в базисе рёбер'),
        lines: [
          `\\vec u=${vectorTex(origin, x)},\\quad\\vec v=${vectorTex(origin, y)},\\quad\\vec w=${vectorTex(origin, z)}`,
          `${vectorTex(origin, across)}=\\vec u+\\vec v`,
          `${vectorTex(origin, aboveX)}=\\vec u+\\vec w`,
          `${vectorTex(origin, aboveY)}=\\vec v+\\vec w`,
        ],
        note: tr(
          'Три ребра выбранного тетраэдра из вершины {{0}} — диагонали граней. Каждая диагональ равна сумме двух рёбер параллелепипеда из той же вершины.',
          [label(origin)],
        ),
        cues: [
          arrow(origin, x, 'a'),
          arrow(origin, y, 'a'),
          arrow(origin, z, 'a'),
          ...[across, aboveX, aboveY].map((point) => arrow(origin, point, 'b')),
        ],
      },
      {
        id: 'alternating-corner-fraction',
        title: tr('Доля объёма параллелепипеда'),
        lines: [`${det}=-1-1=-2`, `\\dfrac{${volumeOf(selected)}}{${whole}}=\\dfrac{|-2|}{6}=\\dfrac13`],
        note: tr(
          'Столбцы определителя — координаты трёх диагоналей в базисе рёбер. Раскрываем по первой строке. Модуль определителя даёт отношение объёмов параллелепипедов, затем делим на 6 для тетраэдра.',
        ),
        cues: answerCues,
      },
    );
  } else {
    if (!radEq(absoluteTripleProduct(points), magnitude)) return null;
    const closure = selectedDefinitionClosure(
      scene,
      selected.map(({ id }) => id),
    );
    if (!closure) return null;
    const opposite = points.map((vertex) => {
      const face = points.filter((point) => point.id !== vertex.id);
      return [...positions.values()].find((center) => {
        const def = scene.points.find((record) => record.id === center.id)?.def;
        return (
          closure.has(center.id) &&
          authentic(center) &&
          def?.kind === 'face-center' &&
          def.definition === 'triangle-medians' &&
          def.refs.length === 3 &&
          face.every((point) => def.refs.includes(point.id)) &&
          vEq(center.position, vCentroid(face.map((point) => point.position)))
        );
      });
    });
    if (!opposite.every((point): point is Pt => !!point) || new Set(opposite).size !== 4) return null;
    const missing = opposite.filter((point) => !chosen.has(point.id));
    const inserted = selected.filter((point) => !opposite.some(({ id }) => id === point.id));
    let from = opposite[0];
    let changed: { point: Pt; share: Rad } | null = null;
    if (missing.length !== 0) {
      if (missing.length !== 1 || inserted.length !== 1) return null;
      const point = inserted[0];
      const division = authoredDivision(scene, closure, point.id);
      if (!division) return null;
      const other = division.a === missing[0].id ? division.b : division.b === missing[0].id ? division.a : null;
      const anchor = opposite.find(({ id }) => id === other && chosen.has(id));
      if (!anchor) return null;
      const share = division.a === anchor.id ? division.t : radSub(RAD_ONE, division.t);
      if (
        radSign(share) <= 0 ||
        radCmp(share, RAD_ONE) >= 0 ||
        !vEq(point.position, vAdd(anchor.position, vScale(vSub(missing[0].position, anchor.position), share)))
      )
        return null;
      from = anchor;
      changed = { point, share };
    }

    const k = from;
    const targets = changed ? [missing[0], ...opposite.filter((point) => point !== k && point !== missing[0])] : opposite.slice(1);
    const [l, m, n] = targets;
    const source = (centroid: Pt) => points[opposite.indexOf(centroid)];
    const fromVertex = source(k);
    const radiusVector = (point: Pt) => vectorTex(fromVertex, point);
    const centroidSum = (centroid: Pt) => {
      const oppositeVertex = source(centroid);
      const terms = points.filter((point) => point !== oppositeVertex && point !== fromVertex).map(radiusVector);
      return sumLines(`3${radiusVector(centroid)}`, terms, null);
    };
    const scale = radFromRat(rat(-1n, 3n));
    if (
      ![l, m, n].every((center) =>
        vEq(vSub(center.position, k.position), vScale(vSub(source(center).position, fromVertex.position), scale)),
      )
    )
      return null;
    fraction = radMul(radFromRat(rat(1n, 27n)), changed?.share ?? RAD_ONE);
    steps.push(
      {
        id: 'centroid-edge-vectors',
        title: tr('Векторы между центрами граней'),
        lines: [
          ...centroidSum(k),
          ...centroidSum(l),
          `${vectorTex(k, l)}=${radiusVector(l)}-${radiusVector(k)}`,
          ...targets.map((centre) => `${vectorTex(k, centre)}=-\\dfrac13${radiusVector(source(centre))}`),
        ],
        note: tr(
          'Возьмём вершину {{0}} за начало отсчёта. Центр грани делит медиану в отношении 2 : 1 от вершины, поэтому его радиус-вектор — среднее радиус-векторов трёх вершин. Радиус-вектор начала равен нулю. При вычитании слагаемые от двух общих вершин сокращаются.',
          [label(fromVertex)],
        ),
        cues: [
          ...targets.map((point) => arrow(fromVertex, source(point), 'a')),
          arrow(k, l, 'b'),
          arrow(k, m, 'b'),
          arrow(k, n, 'b'),
          ...[k, l, m, n].map((point) => mark(point, 'b')),
        ],
      },
      {
        id: 'centroid-volume-fraction',
        title: tr('Доля объёма исходного тетраэдра'),
        lines: changed
          ? [
              `${vectorTex(k, changed.point)}=${valueInContextTex(changed.share, 'factor')}${vectorTex(k, l)}`,
              `\\dfrac{${volumeOf(selected)}}{${whole}}=\\left|-\\dfrac13\\right|^3\\cdot${valueInContextTex(changed.share, 'factor')}=${radToTex(fraction)}`,
            ]
          : [`\\dfrac{${volumeOf(selected)}}{${whole}}=\\left|-\\dfrac13\\right|^3=\\dfrac1{27}`],
        note: changed
          ? tr(
              'В отношении объёмов делители 6 сокращаются. Три вектора между центрами граней дают множитель (−1/3)³ в смешанном произведении. Деление ребра умножает один из этих векторов на соответствующую долю. Берём модуль.',
            )
          : tr(
              'Объём каждого тетраэдра равен модулю смешанного произведения его трёх рёбер из одной вершины, делённому на 6. В отношении объёмов делители 6 сокращаются, а каждый вектор даёт множитель −1/3.',
            ),
        cues: changed
          ? [...answerCues, arrow(k, l, 'aux'), arrow(k, changed.point, 'result'), arrow(k, m, 'result'), arrow(k, n, 'result')]
          : answerCues,
      },
    );
  }
  const selectedVolume = radMul(solidVolume, fraction);
  if (!radEq(absoluteTripleProduct(selected), radMul(radFromInt(6), selectedVolume))) return null;
  const volume = scaleExact(selectedVolume, rat(1n));
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Объём тетраэдра {{0}}{{1}}{{2}}{{3}}', selected.map(label)),
      steps: [
        ...steps,
        measure,
        {
          id: 'volume',
          title: tr('Объём'),
          lines: [`${volumeOf(selected)}=${radToTex(fraction)}\\cdot ${whole}=${product([fraction, solidVolume])}=${volume.tex}`],
          note: tr('Найденную долю умножаем на объём исходного тела.'),
          cues: answerCues,
        },
      ],
      answerTex: `V = ${valueAnswerTex(volume)}`,
      cues: answerCues,
      warnings: [],
    },
  };
}
