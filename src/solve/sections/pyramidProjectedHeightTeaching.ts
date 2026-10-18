/** Classroom stages with one new ordinary point at a time and complete geometric witnesses. */
import { RAD_ONE, radSub } from '../../math/rad';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { NamedWitnesses } from '../templates/witnesses';
import { areaRows } from './generalParallelFaceAreaTeaching';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';
import type { SectionTeachingModel } from './teachingModel';

export function pyramidProjectedHeightTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot),
    f = snapshot.figure;
  if (
    cap?.family !== 'parallel-face-section' ||
    cap.orbit !== 'pyramid-edge-level' ||
    f?.kind !== 'regular-pyramid' ||
    f.base.length !== 4 ||
    !SECTION_AUTHORITY.validate(snapshot) ||
    !proof.applications.some((app) => app.rule === 'perpendicular.three')
  )
    return null;
  try {
    const { A, B, C, D, S, K: M } = cap.roles,
      b = checkedTraceTeaching(snapshot, proof, [
        'regular.parallel-chords',
        'regular.centre',
        'pyramid.height-direction',
        'pyramid.stated-height',
      ]),
      { one, row, literal, root, length, inputLength } = b,
      boundary = one('section.boundary'),
      top = one('construction.parallel-intersection', (a) => a.binding.through === M),
      N = top.binding.point,
      topScale = one('section.scale-length', (a) => sameLine(a.binding.first, [M, N])),
      contourThales = one('section.thales', (a) => a.binding.apex === S),
      t = b.division(M, [S, C]).t;
    if (!sameLine(top.binding.carrier, [S, D]) || !sameLine(top.binding.direction, [C, D])) return null;
    b.stage(
      'projected-pyramid-contour',
      'Параллельные основания трапеции',
      'Противоположные стороны квадрата параллельны. Проводим параллель в боковой грани; теорема Фалеса даёт четвёртую вершину и верхнее основание. Четыре полных отрезка на гранях замыкают всё сечение.',
      280,
      [boundary, topScale],
      [
        b.intro(top),
        row(contourThales, (n) => `${b.share(n, M, [S, C])},\\quad ${b.share(n, N, [S, D])}`),
        row(
          topScale,
          (n) =>
            `${n.line([M, N])}=${literal(t)}\\cdot ${n.line([C, D])}=${literal(t)}\\cdot ${root(inputLength(topScale, [C, D]))}=${root(length(topScale, [M, N]))}`,
        ),
        row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
      ],
    );
    const centre = one('regular.centre'),
      O = centre.binding.centre,
      mid = one('construction.midpoint', (a) => a.binding.point === O),
      height = one('pyramid.stated-height'),
      divide = one('construction.division'),
      T = divide.binding.point,
      similarity = one('section.thales-converse'),
      projection = one('projection.foot-plane'),
      vertical = one('section.scale-length', (a) => sameLine(a.binding.first, [M, T]));
    if (
      !sameLine([mid.binding.a, mid.binding.b], [A, C]) ||
      divide.binding.a !== O ||
      divide.binding.b !== C ||
      projection.binding.point !== M ||
      projection.binding.foot !== T ||
      projection.binding.plane !== f.basePlane ||
      similarity.binding.apex !== C
    )
      return null;
    b.stage(
      'projected-pyramid-centre',
      'Центр основания',
      'Центр квадрата — середина диагонали. Высота правильной пирамиды проходит через центр основания и перпендикулярна его плоскости.',
      190,
      [height, one('pyramid.height-direction')],
      [
        b.intro(mid),
        row(height, (n) => `${n.line([S, O])}=${root(length(height, [S, O]))},\\quad ${n.line([S, O])}\\perp(${n.plane(f.basePlane)})`),
      ],
    );
    b.stage(
      'projected-pyramid-projection',
      'Проекция точки сечения на основание',
      'На отрезке от центра к вершине основания откладываем ту же долю. Обратная теорема Фалеса даёт параллель высоте пирамиды: это перпендикуляр к основанию и искомая проекция.',
      290,
      [projection, vertical],
      [
        row(divide, (n) => `${n.tex(T)}\\in ${n.line([O, C])},\\quad ${b.share(n, T, [O, C])}`),
        row(
          similarity,
          (n) =>
            `\\triangle ${[C, M, T].map(n.tex).join('')}\\sim\\triangle ${[C, S, O].map(n.tex).join('')},\\quad ${n.line([M, T])}\\parallel ${n.line([S, O])}`,
        ),
        row(
          vertical,
          (n) =>
            `${n.line([M, T])}=${literal(radSub(RAD_ONE, t))}\\cdot ${n.line([S, O])}=${literal(radSub(RAD_ONE, t))}\\cdot ${root(inputLength(vertical, [S, O]))}=${root(length(vertical, [M, T]))}`,
        ),
      ],
    );
    const compose = one('section.division-solve'),
      baseMeet = one('construction.parallel-intersection', (a) => a.binding.through === T),
      H = baseMeet.binding.point,
      baseSimilarity = one('section.thales', (a) => a.binding.apex === A),
      across = one('section.scale-length', (a) => sameLine(a.binding.first, [T, H])),
      baseFoot = one('projection.foot-line');
    if (
      !sameLine(baseMeet.binding.carrier, [A, B]) ||
      !sameLine(baseMeet.binding.direction, [B, C]) ||
      compose.binding.target.point !== T ||
      baseFoot.binding.point !== T ||
      baseFoot.binding.foot !== H
    )
      return null;
    b.stage(
      'projected-pyramid-base-distance',
      'Расстояние от проекции до основания трапеции',
      'На диагонали складываем отрезки от вершины до центра и от центра до проекции. В основании проводим параллель стороне квадрата до нижнего основания трапеции. Подобие треугольников даёт её длину и положение основания перпендикуляра внутри стороны.',
      300,
      [across, baseFoot],
      [
        row(compose, (n) => `${n.line([A, T])}=${n.line([A, O])}+${n.line([O, T])}`),
        row(compose, (n) => `${b.share(n, T, [A, C])}`),
        b.intro(baseMeet),
        row(
          baseSimilarity,
          (n) =>
            `\\triangle ${[A, T, H].map(n.tex).join('')}\\sim\\triangle ${[A, C, B].map(n.tex).join('')},\\quad ${b.share(n, H, [A, B])}`,
        ),
        row(
          across,
          (n) =>
            `${n.line([T, H])}=${literal(b.division(T, [A, C]).t)}\\cdot ${n.line([C, B])}=${literal(b.division(T, [A, C]).t)}\\cdot ${root(inputLength(across, [C, B]))}=${root(length(across, [T, H]))}`,
        ),
        row(baseFoot, (n) => `${n.line([T, H])}\\perp ${n.line([A, B])}`),
      ],
    );
    const three = one('perpendicular.three'),
      pythagoras = one('metric.pythagoras'),
      area = one('section.area-parallel-bases'),
      goal = one('section.area-goal');
    if (
      three.binding.point !== M ||
      three.binding.projection !== T ||
      three.binding.foot !== H ||
      pythagoras.binding.at !== T ||
      !sameLine([pythagoras.binding.a, pythagoras.binding.b], [M, H]) ||
      area.binding.vertex !== M ||
      area.binding.foot !== H
    )
      return null;
    b.stage(
      'projected-pyramid-height-area',
      'Высота и площадь трапеции',
      'По теореме о трёх перпендикулярах наклонная перпендикулярна нижнему основанию трапеции. Это её высота. Перпендикуляр к плоскости основания образует прямой угол с отрезком в этой плоскости. Применяем теорему Пифагора и формулу площади трапеции.',
      310,
      [goal],
      [
        row(three, (n) => `${n.line([M, H])}\\perp ${n.line([A, B])}`),
        b.pythagorasRow(pythagoras),
        row(pythagoras, (n) => `${n.line([M, H])}=${root(length(pythagoras, [M, H]))}`),
        ...areaRows(b, area, goal),
      ],
    );
    const witnesses: readonly NamedWitnesses[] = [
      {
        polygons: [{ cycle: boundary.binding.cycle, color: 'a', filled: false }],
        segments: [
          { line: [M, N], color: 'b' },
          { line: [C, D], color: 'b' },
          { line: [S, C], color: 'aux' },
          { line: [S, D], color: 'aux' },
        ],
      },
      {
        polygons: [{ cycle: [A, B, C, D], color: 'a', filled: false }],
        segments: [
          { line: [A, C], color: 'aux' },
          { line: [S, O], color: 'b' },
        ],
      },
      {
        polygons: [
          { cycle: [C, S, O], color: 'a', filled: false },
          { cycle: [C, M, T], color: 'b', filled: false },
        ],
        segments: [
          { line: [S, O], color: 'a' },
          { line: [M, T], color: 'b' },
          { line: [A, C], color: 'aux' },
        ],
      },
      {
        polygons: [
          { cycle: [A, C, B], color: 'a', filled: false },
          { cycle: [A, T, H], color: 'b', filled: false },
        ],
        segments: [
          { line: [O, T], color: 'aux' },
          { line: [T, H], color: 'b' },
        ],
        angles: [{ at: H, first: A, second: T, color: 'b' }],
      },
      {
        polygons: [{ cycle: boundary.binding.cycle, color: 'a', filled: false }],
        segments: [
          { line: [M, H], color: 'b' },
          { line: [M, T], color: 'aux' },
          { line: [T, H], color: 'aux' },
        ],
        angles: [
          { at: T, first: M, second: H, color: 'aux' },
          { at: H, first: A, second: M, color: 'b' },
        ],
      },
    ];
    const model = b.finish(5);
    return { ...model, stages: model.stages.map((stage, i) => ({ ...stage, witnesses: witnesses[i] })) };
  } catch {
    return null;
  }
}
