/** Complete bounded classroom arguments over independently replayed general-solid sections. */
import { RAD_ONE, radAbs, radAdd, radMul, radSqrt, radSquare, radSub } from '../../math/rad';
import type { LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionTeachingModel } from './teachingModel';
import { checkedTraceTeaching, sameLine, type AppOf, type TraceTeaching } from './retainedTraceTeachingCore';

function equalRow(b: TraceTeaching, app: AppOf<'metric.equal-segment'>) {
  return b.row(app, (n) => `${n.line(app.binding.second)}=${n.line(app.binding.first)}=${b.root(b.length(app, app.binding.second))}`);
}
function cosineRows(b: TraceTeaching, app: AppOf<'length.cosine'>) {
  const d = app.binding,
    u: LineRef = [d.at, d.first],
    v: LineRef = [d.at, d.second],
    w: LineRef = [d.first, d.second];
  const angle = b.input(app, 'angle').value,
    cosine = radSqrt(angle.cosSquared);
  if (!cosine) throw Error('Nonordinary source angle');
  const signed = angle.cosSign === -1 ? `(-${b.literal(cosine)})` : b.literal(cosine);
  return [
    b.row(
      app,
      (n) =>
        `${n.line(w)}^{2}+2\\cdot ${n.line(u)}\\cdot ${n.line(v)}\\cdot \\cos\\angle ${n.tex(d.first)}${n.tex(d.at)}${n.tex(d.second)}=${n.line(u)}^{2}+${n.line(v)}^{2}`,
    ),
    b.row(
      app,
      (n) =>
        `${n.line(w)}^{2}+2\\cdot ${b.root(b.inputLength(app, u))}\\cdot ${b.root(b.inputLength(app, v))}\\cdot ${signed}=${b.literal(b.inputLength(app, u))}+${b.literal(b.inputLength(app, v))}=${b.literal(radAdd(b.inputLength(app, u), b.inputLength(app, v)))}`,
    ),
    b.row(app, (n) => `${n.line(w)}^{2}=${b.literal(b.length(app, w))}`),
  ];
}
export function affineRows(b: TraceTeaching, app: AppOf<'metric.affine-length'>) {
  const d = app.binding,
    t = b.division(d.point, [d.a, d.b]).t,
    c = radSub(RAD_ONE, t),
    tc = radMul(t, c);
  return [
    b.row(
      app,
      (n) =>
        `${n.line([d.vertex, d.point])}^{2}+${b.literal(tc)}\\cdot ${n.line([d.a, d.b])}^{2}=${b.literal(c)}\\cdot ${n.line([d.vertex, d.a])}^{2}+${b.literal(t)}\\cdot ${n.line([d.vertex, d.b])}^{2}`,
    ),
    b.row(
      app,
      (n) =>
        `${n.line([d.vertex, d.point])}^{2}+${b.literal(tc)}\\cdot ${b.literal(b.inputLength(app, [d.a, d.b]))}=${b.literal(c)}\\cdot ${b.literal(b.inputLength(app, [d.vertex, d.a]))}+${b.literal(t)}\\cdot ${b.literal(b.inputLength(app, [d.vertex, d.b]))}=${b.literal(radAdd(radMul(c, b.inputLength(app, [d.vertex, d.a])), radMul(t, b.inputLength(app, [d.vertex, d.b]))))}`,
    ),
    b.row(app, (n) => `${n.line([d.vertex, d.point])}^{2}=${b.literal(b.length(app, [d.vertex, d.point]))}`),
  ];
}
function pythRows(b: TraceTeaching, app: AppOf<'metric.pythagoras'>) {
  const d = app.binding;
  return [
    b.row(app, (n) => `${n.line([d.a, d.b])}^{2}=${n.line([d.at, d.a])}^{2}+${n.line([d.at, d.b])}^{2}`),
    b.row(
      app,
      (n) =>
        `${n.line([d.a, d.b])}^{2}=${b.literal(b.inputLength(app, [d.at, d.a]))}+${b.literal(b.inputLength(app, [d.at, d.b]))}=${b.literal(b.length(app, [d.a, d.b]))}`,
    ),
  ];
}
export function footRows(b: TraceTeaching, app: AppOf<'metric.foot-line-lengths'>) {
  const d = app.binding,
    ab: LineRef = [d.a, d.b],
    af: LineRef = [d.a, d.foot],
    pf: LineRef = [d.point, d.foot],
    pa: LineRef = [d.point, d.a],
    pb: LineRef = [d.point, d.b];
  const share = b.division(d.foot, ab).t,
    afSquared = radMul(radSquare(share), b.inputLength(app, ab));
  return [
    b.row(app, (n) => `2\\cdot ${n.line(ab)}\\cdot \\overline{${n.line(af)}}+${n.line(pb)}^{2}=${n.line(pa)}^{2}+${n.line(ab)}^{2}`),
    b.row(
      app,
      (n) =>
        `2\\cdot ${b.root(b.inputLength(app, ab))}\\cdot \\overline{${n.line(af)}}+${b.literal(b.inputLength(app, pb))}=${b.literal(b.inputLength(app, pa))}+${b.literal(b.inputLength(app, ab))}=${b.literal(radAdd(b.inputLength(app, pa), b.inputLength(app, ab)))}`,
    ),
    b.row(app, (n) => `\\overline{${n.line(af)}}=${b.literal(radMul(share, radSqrt(b.inputLength(app, ab))!))}`, [
      b.claim(app, 'division'),
    ]),
    b.row(app, (n) => `${n.line(pf)}^{2}+${n.line(af)}^{2}=${n.line(pa)}^{2}`),
    b.row(app, (n) => `${n.line(pf)}^{2}+${b.literal(afSquared)}=${b.literal(b.inputLength(app, pa))}`),
    b.row(app, (n) => `${n.line(pf)}^{2}=${b.literal(b.length(app, pf))}`, [b.claim(app, 'length-sq', (c) => sameLine(c.segment, pf))]),
  ];
}
export function areaRows(b: TraceTeaching, app: AppOf<'section.area-parallel-bases'>, goal: AppOf<'section.area-goal'>) {
  const { bases, vertex, foot } = app.binding;
  return [
    b.row(app, (n) => `S=\\dfrac{(${n.line(bases[0])}+${n.line(bases[1])})\\cdot ${n.line([vertex, foot])}}2`),
    b.row(
      app,
      () =>
        `S=\\dfrac12\\cdot (${b.root(b.inputLength(app, bases[0]))}+${b.root(b.inputLength(app, bases[1]))})\\cdot ${b.root(b.inputLength(app, [vertex, foot]))}`,
    ),
    b.row(goal, () => `S=${b.root(b.claim(goal, 'section-area-sq').value)}`),
  ];
}
function metricOn(b: TraceTeaching, line: LineRef) {
  return b.one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], line));
}
function scaleRow(b: TraceTeaching, app: AppOf<'section.scale-length'>) {
  const d = app.binding,
    scale = b.input(app, 'directed-scale'),
    value = directedScaleValue(scale, d.first, d.second);
  if (!value) throw Error('Unexpected directed length correspondence');
  return b.row(
    app,
    (n) =>
      `${n.line(d.first)}=${b.literal(radAbs(value))}\\cdot ${n.line(d.second)}=${b.literal(radAbs(value))}\\cdot ${b.root(b.inputLength(app, d.second))}=${b.root(b.length(app, d.first))}`,
  );
}
/** The premise the section stands on, written with the base's own names before any line of it is used. */
function baseRow(b: TraceTeaching, app: AppOf<'definition.general-base'>) {
  return b.row(app, (n) => {
    const base = app.outputs.find((claim) => claim.kind === 'shape');
    if (base?.kind !== 'shape') throw Error('Unexpected general base');
    const [a, v, c, d] = base.cycle;
    return `${n.tex(a)}${n.tex(v)}${n.tex(c)}${n.tex(d)}:\\quad ${n.line([a, v])}\\parallel ${n.line([d, c])},\\quad ${n.line([a, d])}\\parallel ${n.line([v, c])}`;
  });
}
function supplementRow(b: TraceTeaching, app: AppOf<'angle.parallelogram-supplement'>) {
  const [a, v, c, d] = app.binding.cycle;
  return b.row(app, (n) => `\\angle ${n.tex(a)}${n.tex(v)}${n.tex(c)}=180^{\\circ}-\\angle ${n.tex(v)}${n.tex(a)}${n.tex(d)}`);
}
function pyramid(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'parallel-face-section' || cap.orbit !== 'pyramid-edge-level' || snapshot.figure?.kind !== 'general-pyramid')
    return null;
  const { A, B, C, D, S, K } = cap.roles,
    b = checkedTraceTeaching(snapshot, proof),
    { one, row } = b;
  const meet = one('construction.parallel-intersection'),
    L = meet.binding.point,
    boundary = one('section.boundary'),
    scale = one('section.scale-length');
  if (
    meet.binding.through !== K ||
    !sameLine(meet.binding.carrier, [D, S]) ||
    !sameLine(meet.binding.direction, [C, D]) ||
    !sameLine(scale.binding.first, [K, L])
  )
    throw Error('Unexpected pyramid source correspondence');
  const thales = one('section.thales'),
    cd = one('metric.equal-segment', (a) => sameLine(a.binding.second, [C, D])),
    definition = one('definition.general-base');
  b.stage(
    'general-section',
    'Параллельные основания сечения',
    'Основание — параллелограмм, поэтому его противоположные стороны параллельны. Через данную точку проводим параллель в боковой грани; теорема Фалеса даёт долю на втором ребре и длину отрезка. Полные отрезки на пересечённых гранях образуют весь замкнутый контур сечения.',
    300,
    [boundary, scale],
    [
      baseRow(b, definition),
      b.intro(meet),
      row(thales, (n) => `${b.share(n, K, [S, C])},\\quad ${b.share(n, L, [S, D])}`),
      row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
      equalRow(b, cd),
      scaleRow(b, scale),
    ],
  );
  const supplement = one('angle.parallelogram-supplement'),
    ac = one('length.cosine'),
    bc = one('metric.equal-segment', (a) => sameLine(a.binding.second, [B, C])),
    mid = one('construction.midpoint'),
    O = mid.binding.point,
    div = one('metric.division-length'),
    height = one('definition.general-height');
  if (
    !sameLine([ac.binding.first, ac.binding.second], [A, C]) ||
    !sameLine([mid.binding.a, mid.binding.b], [A, C]) ||
    height.binding.foot !== O ||
    height.binding.apex !== S
  )
    throw Error('Unexpected pyramid centre');
  b.stage(
    'general-base',
    'Диагональ и центр основания',
    'Соседние углы параллелограмма в сумме равны развёрнутому углу. Теорема косинусов даёт диагональ. Диагонали делятся пополам, поэтому их точка пересечения — середина диагонали. Высота пирамиды дана в условии и перпендикулярна плоскости основания.',
    300,
    [ac, mid, div, height],
    [
      equalRow(b, bc),
      supplementRow(b, supplement),
      ...cosineRows(b, ac),
      b.intro(mid),
      ...b.divisionRows(div),
      row(
        height,
        (n) => `${n.line([S, O])}=${b.root(b.length(height, [S, O]))},\\quad ${n.line([S, O])}\\perp (${n.plane(height.binding.base)})`,
      ),
    ],
  );
  const sc = metricOn(b, [S, C]),
    sa = metricOn(b, [S, A]),
    sb = metricOn(b, [S, B]),
    bo = one('metric.affine-length', (a) => a.binding.point === O);
  b.stage(
    'general-edges',
    'Боковые рёбра пирамиды',
    'Высота перпендикулярна прямым основания через её основание; применяем теорему Пифагора. Квадрат медианы находим, исключая общий косинус из двух треугольников. Полученные расстояния до центра затем дают оставшиеся боковые рёбра.',
    280,
    [sc, sa, sb, bo],
    [...pythRows(b, sc), ...affineRows(b, bo), ...pythRows(b, sb), ...pythRows(b, sa)],
  );
  const ak = one('metric.affine-length', (a) => a.binding.point === K && a.binding.vertex === A),
    bk = one('metric.affine-length', (a) => a.binding.point === K && a.binding.vertex === B),
    foot = one('construction.foot-line');
  b.stage(
    'general-triangles',
    'Расстояния до точки сечения',
    'В каждой паре треугольников с общей вершиной исключаем общий косинус; доказанная доля на ребре даёт квадрат расстояния до точки деления. Затем опускаем перпендикуляр на прямую основания трапеции.',
    250,
    [ak, bk, foot],
    [...affineRows(b, ak), ...affineRows(b, bk), b.intro(foot)],
  );
  const fm = one('metric.foot-line-lengths'),
    area = one('section.area-parallel-bases'),
    goal = one('section.area-goal');
  b.stage(
    'general-area',
    'Высота и площадь трапеции',
    'Вычитаем равенства Пифагора для двух треугольников с общей высотой: получаем направленную проекцию на основание. Второе равенство даёт высоту. Площадь трапеции равна произведению полусуммы параллельных оснований на высоту.',
    280,
    [goal],
    [...footRows(b, fm), ...areaRows(b, area, goal)],
  );
  return b.finish(5);
}
function parallelepiped(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'parallel-face-section' || cap.orbit !== 'box-opposite-face' || snapshot.figure?.kind !== 'general-prism')
    return null;
  const { B, C, D, A1, B1, C1, D1, K } = cap.roles,
    b = checkedTraceTeaching(snapshot, proof),
    { one, row } = b;
  const meet = one('construction.parallel-intersection'),
    L = meet.binding.point,
    boundary = one('section.boundary'),
    intercept = one('section.parallel-intercept'),
    scale = one('section.scale-length', (a) => !sameLine(a.binding.first, [B, C]));
  if (!sameLine(meet.binding.carrier, [B, B1]) || meet.binding.through !== K || !sameLine(meet.binding.direction, [B1, C1]))
    throw Error('Unexpected parallelepiped source correspondence');
  const eq = (line: LineRef) => one('metric.equal-segment', (a) => sameLine(a.binding.second, line));
  const base = eq([A1, D1]),
    // The opposite base edge follows from the proved directed scale of the parallelogram as a scaled length.
    bc = one('section.scale-length', (a) => sameLine(a.binding.first, [B, C]) && sameLine(a.binding.second, [A1, D1])),
    cc = eq([C, C1]),
    dd = eq([D, D1]);
  b.stage(
    'general-section',
    'Контур и равные основания',
    'В боковой грани проводим параллель через данную середину. Параллельное проектирование между равными боковыми рёбрами сохраняет долю. Параллельные рёбра параллелепипеда равны; сечение имеет два равных параллельных основания. Полные отрезки на гранях замыкают весь контур.',
    330,
    [boundary, scale, base, bc, cc, dd],
    [
      b.intro(meet),
      row(intercept, (n) => `${b.share(n, L, [B, B1])},\\quad ${b.share(n, K, [C, C1])}`),
      row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
      equalRow(b, base),
      scaleRow(b, scale),
      scaleRow(b, bc),
      equalRow(b, cc),
      equalRow(b, dd),
    ],
  );
  const supplement = one('angle.parallelogram-supplement'),
    ac = one('length.cosine'),
    a1c = metricOn(b, [A1, C]),
    a1c1 = eq([A1, C1]),
    cd = eq([C, D]),
    c1d1 = eq([C1, D1]);
  b.stage(
    'general-diagonals',
    'Диагонали основания и грани',
    'Соседние углы параллелограмма дополняют друг друга до развёрнутого угла; по теореме косинусов находим диагональ. Боковое ребро перпендикулярно основанию, поэтому пространственную диагональ находим по теореме Пифагора. Параллельные рёбра и диагонали оснований равны.',
    320,
    [ac, a1c, a1c1, cd, c1d1],
    [supplementRow(b, supplement), ...cosineRows(b, ac), ...pythRows(b, a1c), equalRow(b, a1c1), equalRow(b, cd), equalRow(b, c1d1)],
  );
  const cd1 = metricOn(b, [C, D1]),
    a1k = one('metric.affine-length', (a) => a.binding.vertex === A1),
    d1k = one('metric.affine-length', (a) => a.binding.vertex === D1),
    foot = one('construction.foot-line');
  b.stage(
    'general-triangles',
    'Расстояния до середины ребра',
    'Применяем теорему Пифагора в боковой грани. Исключение общего косинуса из двух треугольников даёт расстояния до точки деления ребра. Перпендикуляр опускаем на всю прямую основания: его основание может лежать за концом отрезка.',
    290,
    [cd1, a1k, d1k, foot],
    [...pythRows(b, cd1), ...affineRows(b, a1k), ...affineRows(b, d1k), b.intro(foot)],
  );
  const fm = one('metric.foot-line-lengths'),
    area = one('section.area-parallel-bases'),
    goal = one('section.area-goal');
  b.stage(
    'general-area',
    'Высота и площадь сечения',
    'Разность равенств Пифагора определяет направленную проекцию на прямую основания; затем находим высоту. Формула площади трапеции применяется и к равным основаниям параллелограмма, превращаясь в произведение основания на высоту.',
    280,
    [goal],
    [...footRows(b, fm), ...areaRows(b, area, goal)],
  );
  return b.finish(4);
}

function prism(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'parallel-face-section' || cap.orbit !== 'prism-edge-level' || snapshot.figure?.kind !== 'general-prism') return null;
  const { A, B, C, B1, C1, K } = cap.roles,
    b = checkedTraceTeaching(snapshot, proof),
    { one, row } = b;
  const meet = one('construction.parallel-intersection'),
    L = meet.binding.point,
    boundary = one('section.boundary'),
    thales = one('section.thales');
  if (meet.binding.through !== K || !sameLine(meet.binding.carrier, [A, C]) || !sameLine(meet.binding.direction, [B, C]))
    throw Error('Unexpected prism section');
  b.stage(
    'general-section',
    'Контур трапециевидного сечения',
    'В основании проводим через данную точку прямую, параллельную противоположной стороне. Параллельные рёбра оснований призмы задают направление секущей плоскости. Теорема Фалеса даёт долю на втором ребре; полные отрезки на гранях замыкают весь контур.',
    300,
    [boundary],
    [
      b.intro(meet),
      row(thales, (n) => `${b.share(n, K, [A, B])},\\quad ${b.share(n, L, [A, C])}`),
      row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
    ],
  );
  const cosine = one('length.cosine'),
    scale = one('section.scale-length'),
    equal = one('metric.equal-segment', (a) => sameLine(a.binding.second, [B1, C1])),
    converse = one('metric.pythagoras-converse');
  if (
    cosine.binding.at !== A ||
    !sameLine([cosine.binding.first, cosine.binding.second], [B, C]) ||
    converse.binding.at !== B ||
    !sameLine([converse.binding.a, converse.binding.b], [A, C])
  )
    throw Error('Unexpected right base triangle');
  b.stage(
    'general-base',
    'Прямой угол основания и длины оснований',
    'По теореме косинусов находим третью сторону основания. Квадрат длиннейшей стороны равен сумме квадратов двух других, поэтому угол между ними прямой. Равные параллельные рёбра призмы и подобные треугольники дают длины двух оснований трапеции.',
    300,
    [converse, scale, equal],
    [
      ...cosineRows(b, cosine),
      row(
        converse,
        (n) =>
          `${n.line([A, B])}^{2}+${n.line([B, C])}^{2}=${b.literal(b.inputLength(converse, [A, B]))}+${b.literal(b.inputLength(converse, [B, C]))}=${b.literal(b.inputLength(converse, [A, C]))}`,
      ),
      row(converse, (n) => `${n.line([A, B])}\\perp ${n.line([B, C])}`),
      equalRow(b, equal),
      scaleRow(b, scale),
    ],
  );
  const normal = one('perpendicular.two-directions'),
    perp = one('parallel.perpendicular-transfer'),
    height = one('definition.general-height'),
    vertical = one('metric.equal-segment', (a) => sameLine(a.binding.second, [B, B1])),
    division = one('metric.division-length'),
    pyth = metricOn(b, [K, B1]);
  if (
    !sameLine(normal.binding.line, [B, C]) ||
    !sameLine(perp.binding.normal, [K, B1]) ||
    !sameLine(perp.binding.second, [K, L]) ||
    pyth.binding.at !== B
  )
    throw Error('Unexpected direct section height');
  b.stage(
    'general-height',
    'Сторона сечения как высота трапеции',
    'Боковое ребро перпендикулярно основанию. Сторона основания перпендикулярна двум пересекающимся прямым боковой грани, значит, всей её плоскости и лежащей в ней стороне сечения. Параллельность оснований переносит перпендикулярность; теорема Пифагора даёт высоту.',
    320,
    [normal, perp, height, vertical, division, pyth],
    [
      row(height, (n) => `${n.line([height.binding.apex, height.binding.foot])}\\perp (${n.plane(height.binding.base)})`),
      equalRow(b, vertical),
      ...b.divisionRows(division),
      row(normal, (n) => `${n.line([B, C])}\\perp ${n.line([B, B1])},\\quad ${n.line([B, C])}\\perp (${n.plane(normal.binding.plane)})`),
      row(perp, (n) => `${n.line([K, B1])}\\perp ${n.line([K, L])}`),
      ...pythRows(b, pyth),
    ],
  );
  const area = one('section.area-parallel-bases'),
    goal = one('section.area-goal');
  if (area.binding.foot !== K || area.binding.vertex !== B1) throw Error('A section height must retain its proved native foot');
  b.stage(
    'general-area',
    'Площадь трапециевидного сечения',
    'Параллельные основания и перпендикулярная им сторона сечения уже доказаны. Площадь трапеции равна произведению полусуммы оснований на высоту; замкнутый контур определяет всё сечение.',
    230,
    [goal],
    areaRows(b, area, goal),
  );
  return b.finish(5);
}

/** Unsupported source correspondences and unknown theorem producers use the general renderer. */
export function generalParallelFaceAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (!SECTION_AUTHORITY.validate(snapshot) || proof.applications.find((a) => a.id === proof.root.app)?.rule !== 'section.area-goal')
    return null;
  try {
    return pyramid(snapshot, proof) ?? parallelepiped(snapshot, proof) ?? prism(snapshot, proof);
  } catch {
    return null;
  }
}
