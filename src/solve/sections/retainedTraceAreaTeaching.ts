/** Complete compact school write-ups for retained, independently replayed trace-area DAGs. */
import { RAD_ONE, radAbs, radAdd, radMul, radEq, radMulRat, radSqrt, radSquare, radSub } from '../../math/rad';
import { parallelBasesAreaSubstitution } from '../templates/sectionAreaRelations';
import { rat } from '../../math/rational';
import { factKey } from '../claim/identity';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { sectionCapability, SECTION_AUTHORITY } from '../rules/sectionSources';
import type { SectionTeachingModel } from './teachingModel';
import { retainedBoundaryTeaching } from './retainedTraceBoundaryTeaching';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';

function prism(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'trace-section' || cap.orbit !== 'prism-two-parallel-lines') return null;
  const { A, B, C, A1, B1, C1, M, N } = cap.roles,
    goal = snapshot.section!.goalCorners.find((g) => sameLine(g.edge, [B, C]));
  if (!goal || snapshot.section!.goalCorners.length !== 1) return null;
  const P = goal.point,
    b = checkedTraceTeaching(snapshot, proof),
    { one, row, literal, root, inputLength, length } = b;
  const meet = one('construction.parallel-intersection', (a) => a.binding.point === P),
    thales = one('section.thales'),
    translation = one('parallel.midpoint-transfer'),
    shape = one('section.parallelogram'),
    boundary = one('section.boundary'),
    finish = one('section.area-goal');
  if (
    meet.binding.through !== N ||
    !sameLine(meet.binding.direction, [B, C1]) ||
    !sameLine(meet.binding.carrier, [B, C]) ||
    thales.binding.apex !== C ||
    !sameLine(thales.binding.first, [B, C1]) ||
    !sameLine(thales.binding.second, [N, P]) ||
    translation.binding.h !== P ||
    translation.binding.m !== M ||
    !sameLine([translation.binding.a, translation.binding.b], [B, C]) ||
    !sameLine([translation.binding.p, translation.binding.q], [B1, C1]) ||
    !radEq(b.division(P, [B, C]).t, radMulRat(RAD_ONE, rat(1, 2)))
  )
    throw Error('Unexpected prism trace correspondence');
  if (new Set(proof.applications.flatMap((a) => a.introduces)).size !== 1 || !shape.binding.cycle.every((p) => [A, A1, M, P].includes(p)))
    throw Error('Unexpected prism trace construction');
  b.stage(
    'trace-midpoints',
    'Сечение по средним линиям',
    'Теорема о средней линии даёт середину ребра основания. Равные боковые рёбра переносят её в заданную середину верхнего ребра. Полученный параллелограмм доказывает второе направление секущей плоскости; полные отрезки на трёх гранях замыкают всё сечение.',
    257,
    [boundary],
    [
      b.intro(meet),
      row(thales, (n) => `${b.share(n, P, [C, B])},\\quad ${b.share(n, N, [C, C1])}`),
      row(translation, (n) => `${n.line([P, M])}\\parallel ${n.line([B, B1])},\\quad ${n.line([P, M])}=${n.line([B, B1])}`),
      row(shape, (n) => `${n.line([A, P])}\\parallel ${n.line([A1, M])},\\quad ${n.tex(A)}\\in\\alpha`),
      row(boundary, (n) => `\\Sigma=${[A, P, N].map(n.tex).join('')}`),
    ],
  );
  const altitude = one('metric.isosceles-altitude'),
    cn = one('metric.division-length', (a) => a.binding.point === N),
    cp = one('metric.division-length', (a) => a.binding.point === P),
    pn = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [P, N])),
    normal = one('perpendicular.two-directions', (a) => sameLine(a.binding.line, [A, P])),
    perpendicular = one('perpendicular.plane-direction', (a) => sameLine(a.binding.line, [P, N]) && sameLine(a.binding.normal, [A, P]));
  if (
    altitude.binding.vertex !== A ||
    altitude.binding.midpoint !== P ||
    !sameLine([altitude.binding.a, altitude.binding.b], [B, C]) ||
    pn.binding.at !== C ||
    !sameLine([normal.binding.first[0], normal.binding.first[1]], [B, C]) ||
    !sameLine(normal.binding.second, [C, C1]) ||
    normal.binding.intersection !== C
  )
    throw Error('Unexpected prism height argument');
  const side = inputLength(altitude, [A, B]),
    base = inputLength(altitude, [B, C]),
    quarter = radMulRat(base, rat(1, 4));
  b.stage(
    'trace-right-triangle',
    'Перпендикулярные стороны сечения',
    'Медиана равнобедренного основания является высотой. Боковое ребро перпендикулярно основанию. Поэтому высота основания перпендикулярна двум пересекающимся прямым боковой грани, а значит, её плоскости и лежащей в ней стороне сечения. Длину этой стороны находим по теореме Пифагора.',
    279,
    [altitude, cn, cp, pn, normal, perpendicular],
    [
      row(
        altitude,
        (n) =>
          `${n.line([A, P])}\\perp ${n.line([B, C])},\\quad ${n.line([A, P])}^{2}=${n.line([A, B])}^{2}-\\dfrac{${n.line([B, C])}^{2}}4`,
        [b.claim(altitude, 'orthogonal-directions')],
      ),
      row(altitude, (n) => `${n.line([A, P])}^{2}=${literal(side)}-${literal(quarter)}=${literal(length(altitude, [A, P]))}`, [
        b.claim(altitude, 'length-sq'),
      ]),
      ...b.divisionRows(cn),
      ...b.divisionRows(cp),
      row(
        normal,
        (n) =>
          `${n.line([A, P])}\\perp ${n.line([C, C1])}\\quad\\Longrightarrow\\quad ${n.line([A, P])}\\perp (${n.plane(normal.binding.plane)})`,
      ),
      b.pythagorasRow(pn),
      row(perpendicular, (n) => `${n.line([A, P])}\\perp ${n.line([P, N])}`),
    ],
  );
  const area = one('area.right-triangle'),
    fan = one('section.area-fan'),
    answer = b.claim(finish, 'section-area-sq');
  if (
    area.binding.rightVertex !== P ||
    !area.binding.triangle.every((p) => [A, P, N].includes(p)) ||
    fan.binding.triangles.length !== 1 ||
    factKey({ kind: 'convex-polygon', cycle: finish.binding.cycle }) !== factKey({ kind: 'convex-polygon', cycle: [A, P, N] })
  )
    throw Error('Unexpected prism area argument');
  b.stage(
    'trace-area',
    'Площадь прямоугольного сечения',
    'Две доказанные перпендикулярные стороны являются катетами треугольника. Его площадь равна половине их произведения; доказанный замкнутый контур определяет всё сечение.',
    167,
    [finish],
    [
      row(area, (n) => `S=\\dfrac{${n.line([A, P])}\\cdot ${n.line([P, N])}}2`),
      row(
        area,
        () =>
          `S=\\dfrac{${root(inputLength(area, [A, P]))}\\cdot ${root(inputLength(area, [P, N]))}}2=${root(b.claim(area, 'triangle-area-sq').value)}`,
      ),
      row(fan, (n) => `S_{\\Sigma}=S_{${[A, P, N].map(n.tex).join('')}}=${root(b.claim(fan, 'polygon-area-sq').value)}`),
      row(finish, () => `S=${root(answer.value)}`),
    ],
  );
  return b.finish(5);
}

function rhombus(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'trace-section' || cap.orbit !== 'box-vertex-parallel-diagonal') return null;
  const { A, B, C, A1, D1, C1, M } = cap.roles,
    P = snapshot.section!.goalCorners.find((g) => sameLine(g.edge, [A, B]))?.point;
  if (!P) return null;
  const b = checkedTraceTeaching(snapshot, proof),
    { one, row, literal, root } = b;
  retainedBoundaryTeaching(snapshot, cap, b);
  const metrics = b.topological().filter((a) => a.rule.startsWith('metric.'));
  const allowed = [
    [A1, M],
    [A1, P],
    [A1, B],
    [A1, C],
    [A, D1],
  ] as const;
  const rows = metrics.flatMap((app) => {
    const d = app.binding;
    if (d.kind === 'metric.division-length') {
      if (!((d.point === M && sameLine([d.a, d.b], [D1, C1])) || (d.point === P && sameLine([d.a, d.b], [A, B]))))
        throw Error('Unexpected rhombus side division');
      return b.divisionRows(app as Parameters<typeof b.divisionRows>[0]);
    }
    if (d.kind === 'metric.pythagoras') {
      if (!allowed.some((l) => sameLine(l, [d.a, d.b]))) throw Error('Unexpected rhombus Pythagorean triangle');
      return [b.pythagorasRow(app as Parameters<typeof b.pythagorasRow>[0])];
    }
    if (d.kind === 'metric.congruent-right-triangles')
      return [row(app, (n) => `\\triangle ${d.first.map(n.tex).join('')}\\cong\\triangle ${d.second.map(n.tex).join('')}`)];
    if (d.kind === 'metric.equal-segment')
      return [row(app, (n) => `${n.line(d.second)}=${n.line(d.first)}=${root(b.length(app, d.second))}`)];
    throw Error('Unexpected rhombus metric theorem');
  });
  if (rows.length > 9) throw Error('Rhombus metrics need ordinary rendering');
  b.stage(
    'trace-rhombus-lengths',
    'Стороны и диагонали сечения',
    'Доли рёбер задают длины их частей. Применяем теорему Пифагора в прямоугольных треугольниках граней, затем ещё раз для пространственной диагонали. Середины двух равных параллельных рёбер соединены отрезком, равным соответствующей диагонали грани.',
    280,
    metrics,
    rows,
  );
  const shape = one('section.shape', (a) => a.binding.property === 'rhombus'),
    diagonals = one('section.rhombus-diagonals'),
    area = one('section.area-perpendicular-diagonals'),
    finish = one('section.area-goal'),
    answer = b.claim(finish, 'section-area-sq'),
    first = b.inputLength(area, [A1, C]),
    second = b.inputLength(area, [M, P]);
  if (
    !shape.binding.cycle.every((p) => [A1, M, C, P].includes(p)) ||
    !diagonals.binding.cycle.every((p) => [A1, M, C, P].includes(p)) ||
    !area.binding.cycle.every((p) => [A1, M, C, P].includes(p)) ||
    !radEq(b.inputLength(shape, [A1, M]), b.inputLength(shape, [A1, P]))
  )
    throw Error('Unexpected rhombus area correspondence');
  b.stage(
    'trace-rhombus-area',
    'Площадь ромба по диагоналям',
    'Противоположные стороны параллельны; равные соседние стороны делают сечение ромбом. Его диагонали делятся пополам. В равнобедренном треугольнике медиана к основанию является высотой, поэтому диагонали перпендикулярны. Площадь равна половине произведения диагоналей.',
    280,
    [finish],
    [
      row(shape, (n) => `${n.line([A1, M])}^{2}=${n.line([A1, P])}^{2}=${literal(b.inputLength(shape, [A1, M]))}`),
      row(diagonals, (n) => `${n.line([A1, C])}\\perp ${n.line([M, P])}`),
      row(area, (n) => `S=\\dfrac{${n.line([A1, C])}\\cdot ${n.line([M, P])}}2`),
      row(area, () => `S^{2}=\\dfrac{${literal(first)}\\cdot ${literal(second)}}4=${literal(answer.value)}`),
      row(finish, () => `S=${root(answer.value)}`),
    ],
  );
  return b.finish(5);
}

function trapezoid(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'trace-section' || cap.orbit !== 'box-three-edge-trapezoid') return null;
  const { A, D, A1, D1, K, L, M } = cap.roles,
    P = snapshot.section!.goalCorners.find((g) => sameLine(g.edge, [A, D]))?.point;
  if (!P) return null;
  const b = checkedTraceTeaching(snapshot, proof),
    { one, row, literal, root } = b;
  retainedBoundaryTeaching(snapshot, cap, b);
  const kl = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [K, L])),
    pm = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [P, M]));
  if (kl.binding.at !== D1 || pm.binding.at !== D) throw Error('Unexpected trapezoid base triangles');
  const divisions = b
    .topological()
    .filter(
      (a): a is Parameters<typeof b.divisionRows>[0] =>
        a.binding.kind === 'metric.division-length' && [K, L, M, P].includes(a.binding.point),
    );
  if (divisions.length !== 4) throw Error('Unexpected trapezoid side metric');
  b.stage(
    'trace-trapezoid-bases',
    'Длины параллельных оснований',
    'Заданные и доказанные доли рёбер определяют длины катетов. Стороны грани куба перпендикулярны. Две теоремы Пифагора дают длины параллельных оснований сечения.',
    195,
    [kl, pm],
    [...divisions.flatMap(b.divisionRows), b.pythagorasRow(kl), b.pythagorasRow(pm)],
  );
  const projection = one('construction.division'),
    K0 = projection.binding.point,
    foot = one('construction.foot-line'),
    H = foot.binding.foot,
    offset = one('metric.right-triangle-offset-altitude'),
    equalVertical = one('metric.equal-segment', (a) => sameLine(a.binding.second, [K, K0])),
    normal = one('perpendicular.three'),
    height = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [K, H])),
    part = one('metric.division-length', (a) => a.binding.point === K0),
    ratio = one('section.division-solve', (a) => a.binding.target.point === K0);
  if (
    !sameLine([projection.binding.a, projection.binding.b], [A, D]) ||
    foot.binding.point !== K0 ||
    !sameLine(foot.binding.line, [M, P]) ||
    offset.binding.point !== K0 ||
    offset.binding.foot !== H ||
    offset.binding.right !== D ||
    offset.binding.a !== P ||
    offset.binding.b !== M ||
    height.binding.at !== K0 ||
    normal.binding.point !== K ||
    normal.binding.projection !== K0 ||
    normal.binding.foot !== H ||
    !sameLine(normal.binding.line, [P, M])
  )
    throw Error('Unexpected trapezoid altitude construction');
  const dp = b.division(P, [D, A]).t,
    fromA = b.division(K0, [A, D]).t,
    share = b.division(K0, [D, P]).t,
    small = b.inputLength(offset, [K0, P]),
    leg = b.inputLength(offset, [D, M]),
    base = b.inputLength(offset, [P, M]),
    square = b.length(offset, [K0, H]);
  const verticalNormal = one('perpendicular.parallel-normal', (a) => sameLine(a.binding.line, [K, K0]));
  b.stage(
    'trace-trapezoid-projection',
    'Проекция вершины на основание',
    'Переносим заданную долю на параллельное ребро основания. Соединяющий точки отрезок равен боковому ребру и параллелен ему, поэтому перпендикулярен основанию. Доли на одной прямой определяют расстояние между проекцией и вершиной сечения.',
    280,
    [part, equalVertical, verticalNormal],
    [
      row(projection, (n) => `${n.tex(K0)}\\in ${n.line([A, D])},\\quad ${b.share(n, K0, [A, D])}`),
      row(
        ratio,
        (n) =>
          `\\dfrac{\\overline{${n.line([D, K0])}}}{\\overline{${n.line([D, P])}}}=${literal(radSub(RAD_ONE, fromA))}:\\left(${literal(dp)}\\right)=${literal(share)}`,
      ),
      ...b.divisionRows(part),
      row(equalVertical, (n) => `${n.line([K, K0])}=${n.line([A, A1])}=${root(b.length(equalVertical, [K, K0]))}`),
      row(verticalNormal, (n) => `${n.line([K, K0])}\\perp (${n.plane(verticalNormal.binding.plane)})`),
    ],
  );
  b.stage(
    'trace-trapezoid-height',
    'Высота наклонного сечения',
    'Опускаем перпендикуляр из проекции к прямой нижнего основания. Подобие прямоугольных треугольников даёт плоскую высоту. Теорема о трёх перпендикулярах доказывает высоту сечения, а теорема Пифагора определяет её длину.',
    260,
    [height, normal],
    [
      b.intro(foot),
      row(offset, (n) => `\\dfrac{${n.line([K0, H])}}{${n.line([K0, P])}}=\\dfrac{${n.line([D, M])}}{${n.line([P, M])}}`),
      row(
        offset,
        (n) => `${n.line([K0, H])}^{2}=${literal(small)}\\cdot ${literal(leg)}:\\left(${literal(base)}\\right)=${literal(square)}`,
      ),
      b.pythagorasRow(height),
      row(normal, (n) => `${n.line([K, H])}\\perp ${n.line([P, M])}`),
    ],
  );
  const area = one('section.area-parallel-bases'),
    finish = one('section.area-goal'),
    answer = b.claim(finish, 'section-area-sq'),
    first = b.inputLength(area, [K, L]),
    second = b.inputLength(area, [P, M]),
    altitude = b.inputLength(area, [K, H]),
    r1 = radSqrt(first),
    r2 = radSqrt(second);
  if (!r1 || !r2) throw Error('Trapezoid bases need ordinary root arithmetic');
  const sum = radAdd(r1, r2);
  if (
    area.binding.vertex !== K ||
    area.binding.foot !== H ||
    !area.binding.bases.some((l) => sameLine(l, [K, L])) ||
    !area.binding.bases.some((l) => sameLine(l, [P, M]))
  )
    throw Error('Unexpected trapezoid area correspondence');
  b.stage(
    'trace-trapezoid-area',
    'Площадь трапеции сечения',
    'Доказанная высота перпендикулярна двум параллельным основаниям. Площадь трапеции равна произведению полусуммы оснований на высоту; используем положительные длины.',
    190,
    [finish],
    [
      row(area, (n) => `b=${n.line([K, L])}+${n.line([P, M])}=${root(first)}+${root(second)}=${literal(sum)}`),
      row(area, (n) => `h=${n.line([K, H])}=${root(altitude)},\\quad S=\\dfrac{b\\cdot h}2`),
      row(area, () => `S=${parallelBasesAreaSubstitution(first, second, altitude)}`),
      row(finish, () => `S=${root(answer.value)}`),
    ],
  );
  return b.finish(5);
}

function parallelogram(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'trace-section' || cap.orbit !== 'box-vertex-parallel-plane') return null;
  const { A1, B, C, C1, D1 } = cap.roles;
  const goal = (edge: readonly [string, string]) => snapshot.section!.goalCorners.find((g) => sameLine(g.edge, edge))!.point;
  const R = goal([C, C1]),
    P = goal([B, cap.roles.B1]),
    Q = goal([cap.roles.A, A1]);
  const b = checkedTraceTeaching(snapshot, proof),
    { one, row, literal, root } = b;
  const facePyth = b.topological().filter((app): app is Parameters<typeof b.pythagorasRow>[0] => {
    const d = app.binding;
    return (
      d.kind === 'metric.pythagoras' &&
      [
        [cap.roles.B1, D1],
        [D1, P],
        [D1, R],
      ].some((l) => sameLine(l as [string, string], [d.a, d.b]))
    );
  });
  const faceParts = [
    one('metric.division-length', (a) => a.binding.point === P),
    one('metric.division-length', (a) => a.binding.point === R),
  ];
  if (facePyth.length !== 3 || facePyth.some((a) => ![A1, cap.roles.B1, C1].includes(a.binding.at)))
    throw Error('Unexpected section face triangles');
  retainedBoundaryTeaching(snapshot, cap, b, {
    roots: [...faceParts, ...facePyth],
    rows: [...faceParts.flatMap(b.divisionRows), ...facePyth.map(b.pythagorasRow)],
  });
  const level = one('construction.division'),
    U = level.binding.point,
    transfer = one('section.parallel-division-transfer', (a) => a.binding.m === U),
    equal = one('metric.equal-segment', (a) => sameLine(a.binding.second, [P, U])),
    pair = one('metric.division-pair'),
    normal = one('parallel.perpendicular-transfer', (a) => sameLine(a.binding.normal, [P, U]) && sameLine(a.binding.second, [R, U])),
    side = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [P, R]));
  if (
    !sameLine([level.binding.a, level.binding.b], [C, C1]) ||
    !sameLine(equal.binding.first, [B, C]) ||
    side.binding.at !== U ||
    !sameLine([pair.binding.first, pair.binding.second], [U, R]) ||
    !sameLine([pair.binding.a, pair.binding.b], [C, C1])
  )
    throw Error('Unexpected section level triangle');
  const ur = radAbs(radSub(b.division(R, [C, C1]).t, b.division(U, [C, C1]).t));
  b.stage(
    'trace-level-side',
    'Длина второй стороны сечения',
    'На соседнем боковом ребре отмечаем ту же долю. Теорема Фалеса даёт отрезок, параллельный ребру основания и равный ему. Разность долей определяет вертикальный катет. Боковое ребро перпендикулярно основанию, поэтому треугольник прямоугольный; применяем теорему Пифагора.',
    320,
    [side],
    [
      row(level, (n) => `${n.tex(U)}\\in ${n.line([C, C1])},\\quad ${b.share(n, U, [C, C1])}`),
      row(transfer, (n) => `${n.line([P, U])}\\parallel ${n.line([B, C])},\\quad ${n.line([P, U])}=${n.line([B, C])}`),
      row(equal, (n) => `${n.line([P, U])}=${n.line([B, C])}=${root(b.length(equal, [P, U]))}`),
      row(
        pair,
        (n) =>
          `${n.line([R, U])}=\\left|${literal(b.division(R, [C, C1]).t)}-${literal(b.division(U, [C, C1]).t)}\\right|\\cdot ${n.line([C, C1])}=${literal(ur)}\\cdot ${root(b.inputLength(pair, [C, C1]))}=${root(b.length(pair, [R, U]))}`,
      ),
      row(normal, (n) => `${n.line([P, U])}\\perp ${n.line([R, U])}`),
      b.pythagorasRow(side),
    ],
  );
  const shape = one('section.parallelogram', (a) => a.binding.cycle.every((p) => [D1, R, P, Q].includes(p))),
    area = one('section.area-parallelogram'),
    finish = one('section.area-goal'),
    answer = b.claim(finish, 'section-area-sq');
  if (!area.binding.cycle.every((p) => [D1, R, P, Q].includes(p))) throw Error('Unexpected parallelogram cycle');
  const a = b.inputLength(area, [D1, R]),
    c = b.inputLength(area, [R, P]),
    d = b.inputLength(area, [D1, P]),
    adjacentSum = radAdd(a, c),
    twiceDot = radSub(adjacentSum, d),
    product = radMul(a, c),
    correction = radMulRat(radSquare(twiceDot), rat(1, 4));
  b.stage(
    'trace-parallelogram-area',
    'Площадь параллелограмма сечения',
    'Одна пара противоположных сторон параллельна заданному направлению, вторая пара параллельна как следы на параллельных гранях. По теореме косинусов находим косинус угла между соседними сторонами. Площадь параллелограмма равна произведению этих сторон на синус угла.',
    320,
    [finish],
    [
      row(shape, (n) => `${n.line([D1, R])}\\parallel ${n.line([P, Q])},\\quad ${n.line([R, P])}\\parallel ${n.line([D1, Q])}`),
      row(area, (n) => `a=${n.line([D1, R])},\\quad b=${n.line([R, P])},\\quad d=${n.line([D1, P])}`),
      row(area, (n) => `\\varphi=\\angle ${[D1, R, P].map(n.tex).join('')}`),
      row(area, () => `\\delta=a^2+b^2=${literal(a)}+${literal(c)}=${literal(adjacentSum)}`),
      row(area, () => `\\cos\\varphi=\\dfrac{\\delta-d^2}{2\\cdot a\\cdot b}`),
      row(area, () => `2\\cdot a\\cdot b\\cdot\\cos\\varphi=\\delta-d^2=${literal(adjacentSum)}-${literal(d)}=${literal(twiceDot)}`),
      row(area, () => `S=a\\cdot b\\cdot\\sin\\varphi,\\quad S^2=a^2\\cdot b^2-(\\delta-d^2)^2:\\left(4\\right)`),
      row(
        area,
        () =>
          `S^2=${literal(a)}\\cdot ${literal(c)}-(${literal(twiceDot)})^2:\\left(4\\right)=${literal(product)}-${literal(correction)}=${literal(answer.value)}`,
      ),
      row(finish, () => `S=${root(answer.value)}`),
    ],
  );
  return b.finish(6);
}

/** Unknown producers and changed geometric correspondences retain the ordinary theorem templates. */
export function retainedTraceAreaTeachingModel(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  onReject?: (error: unknown) => void,
): SectionTeachingModel | null {
  if (!SECTION_AUTHORITY.validate(snapshot) || proof.applications.find((a) => a.id === proof.root.app)?.rule !== 'section.area-goal')
    return null;
  try {
    return prism(snapshot, proof) ?? rhombus(snapshot, proof) ?? trapezoid(snapshot, proof) ?? parallelogram(snapshot, proof);
  } catch (error) {
    onReject?.(error);
    return null;
  }
}
