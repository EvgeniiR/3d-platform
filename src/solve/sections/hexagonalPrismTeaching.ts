/** At most ten classroom stages cover every replayed construction and metric application. */
import { RAD_ONE, radEq, radFromInt, radMul } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { factKey } from '../claim/identity';
import { sectionCapability } from '../rules/sectionSources';
import { checkedTraceTeaching, sameLine, type AppOf } from './retainedTraceTeachingCore';
import type { SectionTeachingModel } from './teachingModel';

export function hexagonalPrismTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  try {
    const { b, cap, A1, B1, O, T, P, Q } = hexagonalPrismContour(snapshot, proof);
    if (snapshot.section?.kind === 'section-kind') {
      const half = b.one('metric.division-length');
      b.stage(
        'hexagonal-prism-half-edge',
        'Половина бокового ребра',
        'Построенная середина делит боковое ребро на две равные части. Его длина дана, поэтому длина каждой половины равна половине данного бокового ребра.',
        210,
        [half],
        b.divisionRows(half),
      );
      const pyth = b.one('metric.pythagoras');
      b.stage(
        'hexagonal-prism-unequal-side',
        'Длина наклонной стороны сечения',
        'Боковое ребро прямой призмы перпендикулярно основанию. Наклонная сторона сечения является гипотенузой прямоугольного треугольника с горизонтальным катетом, равным стороне основания, и вертикальным катетом, равным половине бокового ребра.',
        300,
        [pyth],
        [b.pythagorasRow(pyth)],
      );
      const goal = b.one('section.kind-goal');
      b.stage(
        'hexagonal-prism-kind',
        'Почему шестиугольник не является правильным',
        'Полный контур содержит шесть вершин. Квадрат наклонной стороны больше квадрата стороны основания на квадрат половины положительного бокового ребра. Поэтому две стороны не равны: сечение — шестиугольник, который не является правильным.',
        290,
        [goal],
        [
          b.row(goal, (n) => `${n.line([B1, P])}^{2}>${n.line([A1, B1])}^{2}`),
          b.row(goal, () => `${b.literal(b.inputLength(goal, [B1, P]))}>${b.literal(b.inputLength(goal, [A1, B1]))}`),
        ],
      );
      return b.finish(6);
    }
    const topVertices = [cap.roles.A1, cap.roles.B1, cap.roles.C1, cap.roles.D1, cap.roles.E1, cap.roles.F1];
    const native = b
      .topological()
      .filter(
        (app) =>
          ['regular.side-altitude', 'regular.radius', 'regular.central-angle', 'regular.chord', 'metric.division-length'].includes(
            app.binding.kind,
          ) ||
          (app.binding.kind === 'construction.midpoint' && ![O, T, P, Q].includes(app.binding.point)) ||
          (app.binding.kind === 'metric.pythagoras' && topVertices.includes(app.binding.a) && topVertices.includes(app.binding.b)),
      );
    const nativeRows = (app: Application) => {
      if (app.binding.kind === 'construction.midpoint') return [b.intro(app as AppOf<'construction.midpoint'>)];
      if (app.binding.kind === 'metric.division-length') return b.divisionRows(app as AppOf<'metric.division-length'>);
      if (app.binding.kind === 'metric.pythagoras') return [b.pythagorasRow(app as AppOf<'metric.pythagoras'>)];
      if (app.binding.kind === 'regular.central-angle') {
        const binding = app.binding,
          angle = b.claim(app, 'angle');
        const cosine = `${angle.value.cosSign === -1 ? '-' : ''}${angle.value.cosSign === 0 ? '0' : b.root(angle.value.cosSquared)}`;
        const gap = Math.abs(binding.cycle.indexOf(binding.first) - binding.cycle.indexOf(binding.second));
        return [
          b.row(
            app,
            (n) =>
              `\\angle ${n.tex(binding.first)}${n.tex(binding.centre)}${n.tex(binding.second)}=${Math.min(gap, 6 - gap) * 60}^\\circ,\\quad \\cos \\angle ${n.tex(binding.first)}${n.tex(binding.centre)}${n.tex(binding.second)}=${cosine}`,
            b.consumed(app),
          ),
        ];
      }
      const lengths = b.consumed(app).filter((claim) => claim.kind === 'length-sq');
      if (app.binding.kind === 'regular.radius') {
        const side = b.input(app, 'length-sq');
        return lengths.map((out) =>
          b.row(app, (n) => `${n.line(out.segment)}^{2}=${n.line(side.segment)}^{2}=${b.literal(out.value)}`, [out]),
        );
      }
      if (app.binding.kind === 'regular.chord') {
        const binding = app.binding,
          angle = b.input(app, 'angle'),
          radius = b.input(app, 'length-sq');
        const cosine = `${angle.value.cosSign === -1 ? '-' : ''}${angle.value.cosSign === 0 ? '0' : b.root(angle.value.cosSquared)}`;
        return lengths.map((out) =>
          b.row(
            app,
            (n) =>
              `${n.line(out.segment)}^{2}=2${n.line(radius.segment)}^{2}(1-\\cos\\angle ${n.tex(binding.first)}${n.tex(binding.centre)}${n.tex(binding.second)})=2\\cdot ${b.literal(radius.value)}\\cdot(1-(${cosine}))=${b.literal(out.value)}`,
            [out],
          ),
        );
      }
      if (app.binding.kind !== 'regular.side-altitude' || lengths.length !== 1) throw Error('Unexpected hexagon chord metric');
      const out = lengths[0],
        side = app.binding.side;
      return [
        b.row(
          app,
          (n) =>
            `${n.line(out.segment)}^{2}=3\\cdot ${n.line(side)}^{2}=3\\cdot ${b.literal(b.inputLength(app, side))}=${b.literal(out.value)}`,
          b.consumed(app),
        ),
      ];
    };
    let group: Application[] = [],
      rows: ReturnType<typeof nativeRows> = [],
      chunk = 0;
    const flush = () => {
      if (!rows.length) return;
      b.stage(
        `hexagonal-prism-base-metrics-${chunk++}`,
        'Диагонали основания и половины рёбер',
        'Центральные треугольники правильного шестиугольника равносторонние, поэтому радиус равен стороне. Центральный угол кратен 60°. Хорды находим по теореме косинусов; короткая диагональ равна двум высотам центрального треугольника. Середины делят боковые рёбра пополам.',
        330,
        group,
        rows,
      );
      group = [];
      rows = [];
    };
    for (const app of native) {
      const next = nativeRows(app);
      if (rows.length + next.length > 9) flush();
      group.push(app);
      rows.push(...next);
    }
    flush();
    if (chunk > 2) return null;
    const cross = b
      .topological()
      .filter((app) => ['metric.pythagoras', 'metric.affine-length'].includes(app.binding.kind) && !native.includes(app));
    for (let start = 0; start < cross.length; start += 9) {
      const batch = cross.slice(start, start + 9);
      b.stage(
        `hexagonal-prism-section-lengths-${start}`,
        'Длины сторон и диагоналей сечения',
        'Боковые рёбра прямой призмы перпендикулярны основанию: применяем теорему Пифагора в вертикальных плоскостях. Для отрезка к середине используем формулу медианы: квадрат медианы равен полусумме квадратов двух сторон минус четверть квадрата третьей стороны.',
        340,
        batch,
        batch.map((app) => {
          if (app.binding.kind === 'metric.pythagoras') return b.pythagorasRow(app as AppOf<'metric.pythagoras'>);
          if (app.binding.kind !== 'metric.affine-length') throw Error('Unexpected cross metric');
          const { point, a, b: end, vertex } = app.binding;
          const division = b.division(point, [a, end]);
          if (!radEq(radMul(division.t, radFromInt(2)), RAD_ONE)) throw Error('Expected midpoint metric');
          const out = b.claim(app, 'length-sq');
          return b.row(
            app,
            (n) =>
              `${n.line([vertex, point])}^{2}=\\dfrac{${n.line([vertex, a])}^{2}+${n.line([vertex, end])}^{2}}2-\\dfrac{${n.line([a, end])}^{2}}4=${b.literal(out.value)}`,
          );
        }),
      );
    }
    const areas = proof.applications.filter(
      (app): app is AppOf<'area.heron' | 'area.right-triangle'> =>
        app.binding.kind === 'area.heron' || app.binding.kind === 'area.right-triangle',
    );
    if (areas.length !== 4) return null;
    for (let start = 0; start < areas.length; start += 2) {
      const batch = areas.slice(start, start + 2);
      const rows = batch.flatMap((app, offset) => {
        const at = start + offset,
          triangle = app.binding.triangle;
        const value = b.claim(app, 'triangle-area-sq').value;
        if (app.binding.kind === 'area.right-triangle') {
          const right = app.binding.rightVertex,
            ends = triangle.filter((point) => point !== right);
          return [
            b.row(app, (n) => `S_{${at + 1}}=\\dfrac12\\cdot ${n.line([right, ends[0]])}\\cdot ${n.line([right, ends[1]])}`),
            b.row(
              app,
              () =>
                `S_{${at + 1}}=\\dfrac12\\cdot ${b.root(b.inputLength(app, [right, ends[0]]))}\\cdot ${b.root(b.inputLength(app, [right, ends[1]]))}=${b.root(value)}`,
            ),
          ];
        }
        const values = triangle.map((point, i) => b.inputLength(app, [point, triangle[(i + 1) % 3]]));
        return [
          b.row(
            app,
            (n) =>
              `x=${n.line([triangle[0], triangle[1]])}^{2}=${b.literal(values[0])},\\quad y=${n.line([triangle[1], triangle[2]])}^{2}=${b.literal(values[1])}`,
          ),
          b.row(app, (n) => `z=${n.line([triangle[2], triangle[0]])}^{2}=${b.literal(values[2])}`),
          b.row(app, () => `16S_{${at + 1}}^{2}=2xy+2yz+2zx-x^{2}-y^{2}-z^{2}=${b.literal(radMul(radFromInt(16), value))}`),
          b.row(app, () => `S_{${at + 1}}=${b.root(value)}`),
        ];
      });
      b.stage(
        `hexagonal-prism-triangles-${start}`,
        'Площади треугольников сечения',
        'Для каждого указанного треугольника x, y и z — найденные квадраты сторон. Формула Герона даёт 16S² = 2xy + 2yz + 2zx − x² − y² − z². В прямоугольном треугольнике используем половину произведения катетов. Подставляем найденные длины.',
        300,
        batch,
        rows,
      );
    }
    const fan = b.one('section.area-fan'),
      goal = b.one('section.area-goal');
    b.stage(
      'hexagonal-prism-area',
      'Площадь всего сечения',
      'Диагонали из одной вершины разбивают выпуклый шестиугольник на четыре треугольника без наложений. Складываем найденные площади; полный контур гарантирует, что получаем площадь всего сечения.',
      280,
      [fan, goal],
      [
        b.row(fan, () => `S_{12}=S_1+S_2`),
        b.row(
          fan,
          () => `S_{12}=${b.root(b.claim(areas[0], 'triangle-area-sq').value)}+${b.root(b.claim(areas[1], 'triangle-area-sq').value)}`,
        ),
        b.row(fan, () => `S_{34}=S_3+S_4`),
        b.row(
          fan,
          () => `S_{34}=${b.root(b.claim(areas[2], 'triangle-area-sq').value)}+${b.root(b.claim(areas[3], 'triangle-area-sq').value)}`,
        ),
        b.row(fan, () => `S=S_{12}+S_{34}`),
        b.row(goal, () => `S=${b.root(b.claim(goal, 'section-area-sq').value)}`),
      ],
    );
    return b.finish(10);
  } catch {
    return null;
  }
}

/** The checked midpoint/parallelogram contour is shared by independent area motifs. */
export function hexagonalPrismContour(snapshot: ProofSnapshot, proof: ReplayedProof, reviewed: readonly RuleBinding['kind'][] = []) {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'midpoint-section' || cap.orbit !== 'prism6-opposite-edge-hexagon' || !snapshot.section)
    throw Error('Unsupported prism contour');
  // The native definition may retain opposite-edge parallelism through the
  // general regular-polygon theorem. It supplies exactly the same contour fact.
  for (const app of proof.applications) {
    if (app.binding.kind !== 'regular.parallel-chords') continue;
    const { cycle, first, second } = app.binding;
    const native =
      snapshot.figure?.kind === 'regular-prism' &&
      [snapshot.figure.bottom, snapshot.figure.top].some(
        (face) => factKey({ kind: 'convex-polygon', cycle: face }) === factKey({ kind: 'convex-polygon', cycle }),
      );
    if (
      !native ||
      cycle.length !== 6 ||
      !cycle.some(
        (point, at) => sameLine(first, [point, cycle[(at + 1) % 6]]) && sameLine(second, [cycle[(at + 3) % 6], cycle[(at + 4) % 6]]),
      )
    )
      throw Error('The compact prism contour requires native opposite-edge parallelism');
  }
  const b = checkedTraceTeaching(snapshot, proof, [
    'regular.parallel-chords',
    'regular.hexagon-directions',
    'regular.hexagon-centre-directions',
    'regular.centre',
    'regular.side-altitude',
    'regular.radius',
    'regular.central-angle',
    'regular.chord',
    'section.kind-goal',
    ...reviewed,
  ]);
  const { A, B, C, D, E, F, A1, B1, C1, F1 } = cap.roles;
  const centre = b.one('regular.hexagon-centre-directions'),
    O = centre.binding.centre;
  const t = b.one('construction.midpoint', (app) => sameLine([app.binding.a, app.binding.b], [A1, D])),
    T = t.binding.point;
  const o = b.one('construction.midpoint', (app) => app.binding.point === O);
  const p = b.one('construction.midpoint', (app) => sameLine([app.binding.a, app.binding.b], [C, C1])),
    P = p.binding.point;
  const q = b.one('construction.midpoint', (app) => sameLine([app.binding.a, app.binding.b], [F, F1])),
    Q = q.binding.point;
  const midline = b.one('section.thales-converse');
  const reaches = [E, P, Q].map((point) => b.one('section.parallel-membership', (app) => app.binding.point === point));
  const tInPlane = b.one(
    'incidence.affine',
    (app) => app.binding.point === T && app.binding.carrier.kind === 'plane' && app.binding.carrier.plane === snapshot.section!.plane,
  );
  b.stage(
    'hexagonal-prism-centre',
    'Центр и средняя линия',
    'Параллельность противоположных сторон даёт второе ребро в секущей плоскости. Строим центр основания, середину диагонали и середину первого пересечённого бокового ребра. Средняя линия треугольника равна и параллельна половине ребра. Параллелограмм переносит направление радиуса в секущую плоскость.',
    340,
    [centre, midline, reaches[0], tInPlane, reaches[1]],
    [
      b.row(reaches[0], (n) => `${n.line([A1, B1])}\\parallel ${n.line([D, E])},\\quad ${n.tex(E)}\\in\\alpha`),
      b.intro(o),
      b.intro(t),
      b.row(centre, (n) => `${n.line([O, C])}=${n.line([A, B])},\\quad ${n.line([O, F])}=${n.line([D, E])}`),
      b.row(midline, (n) => `${n.line([O, T])}\\parallel ${n.line([A, A1])},\\quad ${n.line([O, T])}=\\dfrac{${n.line([A, A1])}}2`),
      b.row(tInPlane, (n) => `${n.tex(T)}\\in\\alpha`),
      b.intro(p),
      b.row(
        reaches[1],
        (n) => `${n.line([C, P])}=${n.line([O, T])},\\quad ${n.line([T, P])}\\parallel ${n.line([O, C])}\\parallel ${n.line([A, B])}`,
      ),
      b.row(reaches[1], (n) => `${n.tex(P)}\\in\\alpha`),
    ],
  );
  const boundary = b.one('section.boundary');
  const areaTask = snapshot.section.kind !== 'section-kind';
  b.stage(
    'hexagonal-prism-midpoints',
    areaTask ? 'Последняя вершина и контур сечения' : 'Последняя вершина сечения',
    areaTask
      ? 'Параллелограмм переносит направление второго радиуса: последняя середина лежит в секущей плоскости. На каждой пересечённой грани соединяем две найденные точки. Шесть полных следов замыкаются; выпуклость призмы гарантирует, что это весь контур сечения.'
      : 'Аналогично строим середину второго пересечённого бокового ребра. Параллелограмм переносит направление второго радиуса основания в секущую плоскость. Поэтому последняя середина лежит в секущей плоскости.',
    340,
    areaTask ? [reaches[2], boundary] : [reaches[2]],
    [
      b.intro(q),
      b.row(
        reaches[2],
        (n) => `${n.line([F, Q])}=${n.line([O, T])},\\quad ${n.line([T, Q])}\\parallel ${n.line([O, F])}\\parallel ${n.line([D, E])}`,
      ),
      b.row(reaches[2], (n) => `${n.tex(Q)}\\in\\alpha`),
      ...(areaTask
        ? boundary.binding.faces.map((face, i) =>
            b.row(
              boundary,
              (n) => `${n.line([boundary.binding.cycle[i], boundary.binding.cycle[(i + 1) % 6]])}\\subset (${face.map(n.tex).join('')})`,
            ),
          )
        : []),
    ],
  );
  if (!areaTask)
    b.stage(
      'hexagonal-prism-boundary',
      'Полный контур сечения',
      'На каждой пересечённой грани соединяем две найденные точки. Каждый отрезок является полным следом секущей плоскости на грани. Шесть отрезков замыкаются; выпуклость призмы гарантирует, что это весь контур сечения.',
      280,
      [boundary],
      [
        ...boundary.binding.faces.map((face, i) =>
          b.row(
            boundary,
            (n) => `${n.line([boundary.binding.cycle[i], boundary.binding.cycle[(i + 1) % 6]])}\\subset (${face.map(n.tex).join('')})`,
          ),
        ),
        b.row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
      ],
    );
  return { b, cap, A, B, C, D, E, F, A1, B1, C1, F1, O, T, P, Q };
}

/** The checked contour keeps the same explanation when a different area continuation consumes it. */
export function hexagonalPrismContourTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  try {
    const boundary = proof.applications.find((app) => app.binding.kind === 'section.boundary');
    if (!boundary) return null;
    const archive = new Map(proof.applications.map((app) => [app.id, app]));
    const used = new Set<string>();
    const visit = (app: Application) => {
      if (used.has(app.id)) return;
      used.add(app.id);
      app.premises.forEach((ref) => visit(archive.get(ref.app)!));
    };
    visit(boundary);
    const output = boundary.outputs.findIndex((claim) => claim.kind === 'section-boundary');
    if (output < 0) return null;
    const prefix = {
      ...proof,
      root: { app: boundary.id, output, fact: factKey(boundary.outputs[output]) },
      applications: proof.applications.filter((app) => used.has(app.id)),
    };
    return hexagonalPrismContour(snapshot, prefix).b.finish(2);
  } catch {
    return null;
  }
}
