/** Complete classroom stages over checked regular-pyramid section proofs. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { displayName, radToPlain } from '../../math/format';
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { factKey } from '../claim/identity';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';
import type { SectionTeachingModel, TeachingRow } from './teachingModel';
import { affineRows, footRows, areaRows } from './generalParallelFaceAreaTeaching';
const NATIVE_PRODUCERS: readonly RuleBinding['kind'][] = [
  'regular.centre',
  'regular.radius',
  'regular.central-angle',
  'regular.chord',
  'regular.parallel-chords',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'section.area-homothety',
  'section.area-rectangle',
  'area.equilateral',
  'area.regular-fan',
];
const sameCycle = (a: readonly string[], b: readonly string[]) =>
  factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
function trapezoid(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot),
    f = snapshot.figure;
  if (
    cap?.family !== 'parallel-face-section' ||
    cap.orbit !== 'pyramid-edge-level' ||
    f?.kind !== 'regular-pyramid' ||
    f.base.length !== 4 ||
    f.mode !== 'side-height'
  )
    return null;
  const { A, B, C, D, S, K } = cap.roles,
    b = checkedTraceTeaching(snapshot, proof, NATIVE_PRODUCERS),
    { one, row, literal, root, length, inputLength } = b;
  const boundary = one('section.boundary'),
    meet = one('construction.parallel-intersection'),
    L = meet.binding.point,
    scale = one('section.scale-length'),
    thales = one('section.thales');
  if (
    meet.binding.through !== K ||
    !sameLine(meet.binding.carrier, [S, D]) ||
    !sameLine(meet.binding.direction, [C, D]) ||
    !sameLine(scale.binding.first, [K, L]) ||
    !sameLine(scale.binding.second, [C, D]) ||
    !sameCycle(boundary.binding.cycle, [A, B, K, L])
  )
    return null;
  const t = b.division(K, [S, C]).t;
  b.stage(
    'native-pyramid-boundary',
    'Параллельные основания трапеции',
    'Противоположные стороны квадратного основания параллельны. Через заданную точку проводим параллель в боковой грани. Теорема Фалеса даёт ту же долю на соседнем ребре и длину верхнего основания. Четыре полных отрезка на гранях замыкают всё сечение.',
    280,
    [boundary, scale],
    [
      b.intro(meet),
      row(thales, (n) => `${b.share(n, K, [S, C])},\\quad ${b.share(n, L, [S, D])}`),
      row(
        scale,
        (n) =>
          `${n.line([K, L])}=${literal(t)}\\cdot ${n.line([C, D])}=${literal(t)}\\cdot ${root(inputLength(scale, [C, D]))}=${root(length(scale, [K, L]))}`,
      ),
      row(boundary, (n) => `\\Sigma=${[A, B, K, L].map(n.tex).join('')}`),
    ],
  );
  const mid = one('construction.midpoint'),
    O = mid.binding.point,
    height = one('pyramid.stated-height'),
    centre = one('regular.centre');
  if (
    !sameLine([mid.binding.a, mid.binding.b], [f.base[0], f.base[2]]) ||
    centre.binding.centre !== O ||
    height.binding.apex !== S ||
    height.binding.centre !== O ||
    height.binding.base !== f.basePlane
  )
    return null;
  const radii = [A, B, C].map((p) => one('regular.radius', (a) => a.binding.vertex === p));
  const lateral = [A, B, C].map((p) => one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [S, p])));
  const side: [string, string] = [f.base[0], f.base[1]];
  if (radii.some((a) => a.binding.centre !== O || !sameCycle(a.binding.cycle, f.base)) || lateral.some((a) => a.binding.at !== O))
    return null;
  b.stage(
    'native-pyramid-laterals',
    'Центр основания и боковые рёбра',
    'Центр квадрата — середина диагонали. По теореме Пифагора квадрат диагонали вдвое больше квадрата стороны, поэтому квадрат радиуса равен половине квадрата стороны. Высота пирамиды перпендикулярна основанию. В трёх прямоугольных треугольниках применяем теорему Пифагора.',
    310,
    [height, ...radii, ...lateral],
    [
      b.intro(mid),
      row(height, (n) => `${n.line([S, O])}=${root(length(height, [S, O]))},\\quad ${n.line([S, O])}\\perp(${n.plane(f.basePlane)})`),
      ...radii.map((a) =>
        row(
          a,
          (n) =>
            `${n.line([O, a.binding.vertex])}^{2}=\\dfrac{${n.line(side)}^{2}}2=\\dfrac{1}{2}\\cdot ${literal(inputLength(a, side))}=${literal(length(a, [O, a.binding.vertex]))}`,
        ),
      ),
      ...lateral.map(b.pythagorasRow),
    ],
  );
  const chord = one('regular.chord'),
    angle = one('regular.central-angle'),
    ak = one('metric.affine-length', (a) => a.binding.point === K && a.binding.vertex === A),
    bk = one('metric.affine-length', (a) => a.binding.point === K && a.binding.vertex === B),
    foot = one('construction.foot-line');
  if (
    !sameLine([chord.binding.first, chord.binding.second], [A, C]) ||
    chord.binding.centre !== O ||
    !sameLine([angle.binding.first, angle.binding.second], [A, C]) ||
    angle.binding.centre !== O ||
    foot.binding.point !== K ||
    !sameLine(foot.binding.line, [A, B])
  )
    return null;
  const radial = b.inputs(chord).find((c) => c.kind === 'length-sq');
  if (radial?.kind !== 'length-sq' || !radial.segment.includes(O)) return null;
  const av = radial.segment.find((p) => p !== O)!;
  const givenName = (id: string) => {
    const name = snapshot.points[id]?.name;
    if (!name) throw Error('A named given point is required for the median explanation');
    return displayName(name);
  };
  const medianNote = radEq(t, radDiv(RAD_ONE, radFromInt(2))!)
    ? tr(
        'Диагональ квадрата — диаметр окружности. {{0}} — середина {{1}}. В треугольниках {{2}} и {{3}} применяем теорему о длине медианы. Затем опускаем перпендикуляр на прямую нижнего основания.',
        [givenName(K), [S, C].map(givenName).join(''), [A, S, C].map(givenName).join(''), [B, S, C].map(givenName).join('')],
      )
    : tr(
        'Диагональ квадрата — диаметр окружности. В треугольниках {{0}} и {{1}} применяем обобщённую формулу медианы с доказанной долей {{2}}. Затем опускаем перпендикуляр на прямую нижнего основания.',
        [
          [A, S, C].map(givenName).join(''),
          [B, S, C].map(givenName).join(''),
          `${givenName(S)}${givenName(K)}/${givenName(S)}${givenName(C)}=${radToPlain(t)}`,
        ],
      );
  b.stage(
    'native-pyramid-distances',
    'Расстояния до точки сечения',
    medianNote,
    300,
    [chord, ak, bk, foot],
    [
      row(angle, (n) => `\\angle ${n.tex(A)}${n.tex(O)}${n.tex(C)}=180^\\circ`),
      row(
        chord,
        (n) => `${n.line([A, C])}^{2}=4\\cdot ${n.line([O, av])}^{2}=4\\cdot ${literal(radial.value)}=${literal(length(chord, [A, C]))}`,
      ),
      ...affineRows(b, ak),
      ...affineRows(b, bk),
      b.intro(foot),
    ],
  );
  const metric = one('metric.foot-line-lengths'),
    area = one('section.area-parallel-bases'),
    goal = one('section.area-goal');
  if (
    metric.binding.point !== K ||
    metric.binding.foot !== foot.binding.foot ||
    !sameLine([metric.binding.a, metric.binding.b], [A, B]) ||
    area.binding.vertex !== K ||
    area.binding.foot !== foot.binding.foot
  )
    return null;
  b.stage(
    'native-pyramid-area',
    'Высота и площадь трапеции',
    'Вычитаем равенства Пифагора для двух треугольников с общей высотой: получаем направленную проекцию на основание. Второе равенство даёт квадрат высоты. Площадь трапеции равна произведению полусуммы параллельных оснований на высоту.',
    280,
    [goal],
    [...footRows(b, metric), ...areaRows(b, area, goal)],
  );
  return b.finish(5);
}
function homothetic(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot),
    f = snapshot.figure;
  if (
    cap?.family !== 'homothetic-section' ||
    cap.orbit !== 'pyramid-base-level' ||
    f?.kind !== 'regular-pyramid' ||
    ![4, 6].includes(f.base.length) ||
    !sameCycle(cap.reference, f.base)
  )
    return null;
  const b = checkedTraceTeaching(snapshot, proof, NATIVE_PRODUCERS),
    { one, row, root, literal, inputLength } = b,
    boundary = one('section.boundary'),
    area = one('section.area-homothety'),
    goal = one('section.area-goal');
  if (area.binding.apex !== f.apex || !sameCycle(area.binding.second, f.base) || !sameCycle(area.binding.first, boundary.binding.cycle))
    return null;
  const pairs = area.binding.first.map((p, i) => [p, area.binding.second[i]] as const),
    t = b.division(pairs[0][0], [f.apex, pairs[0][1]]).t;
  if (pairs.some(([p, v]) => !radEq(b.division(p, [f.apex, v]).t, t))) return null;
  const meetings = b
    .topological()
    .filter(
      (a): a is Application & { binding: Extract<RuleBinding, { kind: 'construction.parallel-intersection' }> } =>
        a.binding.kind === 'construction.parallel-intersection',
    );
  if (
    meetings.length !== snapshot.section!.goalCorners.length ||
    meetings.some((a) => !snapshot.section!.goalCorners.some((g) => g.point === a.binding.point))
  )
    return null;
  const rows: TeachingRow[] = [];
  for (const meet of meetings) {
    const pair = pairs.find(([p]) => p === meet.binding.point);
    if (!pair) return null;
    const thales = one('section.thales', (a) => a.binding.second[1] === pair[0]);
    rows.push(
      b.intro(meet),
      row(thales, (n) => b.share(n, pair[0], [f.apex, pair[1]])),
    );
  }
  rows.push(row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`));
  b.stage(
    'native-pyramid-level',
    'Сечение параллельно основанию',
    'Данные точки делят боковые рёбра в одинаковой доле от вершины. Обратная теорема Фалеса даёт параллельные стороны в первых гранях. Продолжаем параллельные следы по соседним граням; теорема Фалеса сохраняет ту же долю. Все полные отрезки на гранях замыкают контур сечения.',
    310,
    [boundary],
    rows,
  );
  const nativeArea = f.base.length === 4 ? one('section.area-rectangle') : one('area.regular-fan');
  if (f.base.length === 4) {
    b.stage(
      'native-pyramid-square-area',
      'Площадь сечения по подобию',
      'Гомотетия с центром в вершине переводит каждую вершину основания в соответствующую вершину сечения. Коэффициент равен доказанной доле на боковых рёбрах. Площади подобных фигур относятся как квадрат коэффициента; площадь квадратного основания равна квадрату его стороны.',
      310,
      [goal],
      [
        row(
          nativeArea,
          (n) =>
            `S_{0}=${n.line([f.base[0], f.base[1]])}\\cdot ${n.line([f.base[1], f.base[2]])}=${root(inputLength(nativeArea, [f.base[0], f.base[1]]))}\\cdot ${root(inputLength(nativeArea, [f.base[1], f.base[2]]))}=${root(b.claim(nativeArea, 'polygon-area-sq').value)}`,
        ),
        row(
          area,
          (n) => `k=\\dfrac{\\overline{${n.line([f.apex, pairs[0][0]])}}}{\\overline{${n.line([f.apex, pairs[0][1]])}}}=${literal(t)}`,
        ),
        row(
          area,
          () =>
            `S=k^{2}\\cdot S_{0}=\\left(${literal(t)}\\right)^{2}\\cdot ${root(b.claim(nativeArea, 'polygon-area-sq').value)}=${root(b.claim(area, 'polygon-area-sq').value)}`,
        ),
        row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
      ],
    );
  } else {
    const mid = one('construction.midpoint'),
      O = mid.binding.point,
      centre = one('regular.centre'),
      radii = b
        .topological()
        .filter(
          (a): a is Application & { binding: Extract<RuleBinding, { kind: 'regular.radius' }> } => a.binding.kind === 'regular.radius',
        ),
      triangle = one('area.equilateral');
    if (
      centre.binding.centre !== O ||
      radii.length !== 2 ||
      radii.some((a) => a.binding.centre !== O) ||
      !triangle.binding.triangle.includes(O)
    )
      return null;
    const side: [string, string] = [f.base[0], f.base[1]],
      sideSquared = inputLength(radii[0], side);
    b.stage(
      'native-pyramid-hexagon-base',
      'Площадь правильного основания',
      'Центр правильного шестиугольника — середина диагонали между противоположными вершинами. Его радиус равен стороне, поэтому треугольники, соединяющие центр с соседними вершинами, равносторонние. Их шесть, они не перекрываются и заполняют основание.',
      290,
      [nativeArea],
      [
        b.intro(mid),
        ...radii.map((a) => row(a, (n) => `${n.line([O, a.binding.vertex])}=${n.line(side)}=${root(b.length(a, [O, a.binding.vertex]))}`)),
        row(triangle, (n) => `S_{\\triangle}=\\dfrac{${n.line(side)}^{2}\\cdot\\sqrt3}4`),
        row(
          triangle,
          () =>
            `S_{\\triangle}=\\dfrac{1}{4}\\cdot ${literal(sideSquared)}\\cdot\\sqrt3=${root(b.claim(triangle, 'triangle-area-sq').value)}`,
        ),
        row(
          nativeArea,
          () =>
            `S_{0}=6\\cdot S_{\\triangle}=6\\cdot ${root(b.claim(triangle, 'triangle-area-sq').value)}=${root(b.claim(nativeArea, 'polygon-area-sq').value)}`,
        ),
      ],
    );
    b.stage(
      'native-pyramid-hexagon-area',
      'Площадь подобного сечения',
      'Гомотетия с центром в вершине переводит основание в сечение: соответствующие точки лежат на одних лучах и имеют одинаковую доказанную долю. Площадь умножается на квадрат коэффициента гомотетии. Используем положительную площадь всего замкнутого контура.',
      290,
      [goal],
      [
        row(
          area,
          (n) => `k=\\dfrac{\\overline{${n.line([f.apex, pairs[0][0]])}}}{\\overline{${n.line([f.apex, pairs[0][1]])}}}=${literal(t)}`,
        ),
        row(
          area,
          () =>
            `S=k^{2}\\cdot S_{0}=\\left(${literal(t)}\\right)^{2}\\cdot ${root(b.claim(nativeArea, 'polygon-area-sq').value)}=${root(b.claim(area, 'polygon-area-sq').value)}`,
        ),
        row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
      ],
    );
  }
  return b.finish(f.base.length === 4 ? 3 : 4);
}
export function nativePyramidAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (snapshot.id !== proof.snapshot || !SECTION_AUTHORITY.validate(snapshot)) return null;
  try {
    return trapezoid(snapshot, proof) ?? homothetic(snapshot, proof);
  } catch {
    return null;
  }
}
